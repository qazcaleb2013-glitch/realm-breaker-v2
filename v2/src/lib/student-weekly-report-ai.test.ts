import { afterEach, describe, expect, it, vi } from "vitest";
import { noDashes, numbersIn, onlyAllowedNumbers } from "@/lib/ai-text";
import { DEFAULT_GEMINI_MODEL, geminiJson, resetGeminiCooldown } from "@/lib/gemini";
import { buildStudentWeeklyReport } from "@/lib/student-weekly-report";
import {
  buildWeeklyReportAiPayload,
  generateWeeklyReportAiSummary,
  resetWeeklyReportAiFailures,
  validateWeeklyAiSummary,
} from "@/lib/student-weekly-report-ai";
import type { Database } from "@/lib/types";

function privacyDb(): Database {
  return {
    users: [{ id: "u-secret-99", email: "caleb.secret@example.com", passwordHash: "x", name: "王大明", role: "student", profileId: "stu-secret-id" }],
    coaches: [{ id: "coach-secret-id", name: "簡迦勒" }],
    students: [{ id: "stu-secret-id", coachId: "coach-secret-id", name: "王大明", active: true, coachNote: "私人教練備註不可外洩" }],
    cycles: [{ id: "cyc-secret-id", studentId: "stu-secret-id", name: "全國賽祕密備賽期", startWeek: "2026-12-21", weeks: 6 }],
    days: [
      {
        id: "day-secret-id",
        studentId: "stu-secret-id",
        date: "2026-12-21",
        title: "私人標題",
        weekNo: 1,
        isD2: false,
        completedAt: "2026-12-21T10:30:00Z",
        studentNote: "昨晚跟家人吵架失眠頭痛",
      },
    ],
    prescriptions: [
      {
        id: "rx-secret-id",
        dayId: "day-secret-id",
        studentId: "stu-secret-id",
        order: 0,
        exercise: "低槓深蹲",
        isMain: true,
        sets: 3,
        reps: 5,
        targetRpe: 8,
        loadMinKg: 140,
        loadMaxKg: 140,
        plannedKg: 140,
        volumeMode: "anchored",
        maxExtraSets: 0,
        note: "處方私密提醒",
      },
    ],
    sets: [
      { id: "s1", prescriptionId: "rx-secret-id", studentId: "stu-secret-id", setNo: 1, isWorking: true, loadKg: 140, reps: 5, rpe: 8.5, rpeSource: "picked", note: "組備註隱私", at: "2026-12-21T10:00:00Z" },
    ],
    adjustments: [],
    readiness: [],
    threads: [],
    videos: [],
    pains: [
      { id: "p1", studentId: "stu-secret-id", date: "2026-12-21", area: "knee", side: "L", level: 5, note: "車禍舊傷隱私說明", createdAt: "2026-12-21T12:00:00Z" },
    ],
  };
}

describe("Gemini 預設設定、去識別化與文字數字校驗", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    resetGeminiCooldown();
    resetWeeklyReportAiFailures();
  });

  it("預設模型為 gemini-3.5-flash-lite", () => {
    expect(DEFAULT_GEMINI_MODEL).toBe("gemini-3.5-flash-lite");
  });

  it("送給 Gemini 的 payload 不含真實姓名、Email、內部 ID、週期名稱與任何自由文字備註", () => {
    const report = buildStudentWeeklyReport(privacyDb(), "stu-secret-id", "2026-12-21", "2026-12-25");
    const payload = buildWeeklyReportAiPayload(report);
    const raw = JSON.stringify(payload);

    expect(payload.subject).toBe("學員A");
    expect(raw).not.toContain("王大明");
    expect(raw).not.toContain("簡迦勒");
    expect(raw).not.toContain("caleb.secret");
    expect(raw).not.toContain("stu-secret-id");
    expect(raw).not.toContain("day-secret-id");
    expect(raw).not.toContain("cyc-secret-id");
    expect(raw).not.toContain("全國賽祕密備賽期");
    expect(raw).not.toContain("私人教練備註");
    expect(raw).not.toContain("吵架失眠頭痛");
    expect(raw).not.toContain("車禍舊傷");
    expect(raw).not.toContain("組備註隱私");
  });

  it("驗證 AI 摘要：允許報告內數字並自動清除破折號，拒絕捏造數字或句數不符", () => {
    const report = buildStudentWeeklyReport(privacyDb(), "stu-secret-id", "2026-12-21", "2026-12-25");
    const payload = buildWeeklyReportAiPayload(report);

    const good = validateWeeklyAiSummary(
      "學員A本週深蹲頂組 140 kg 完成，平均 RPE 8.5 略高於目標 8 — 整體負荷仍可吸收。考量左膝蓋不適達 5 分，下週建議先維持頂組重量並加強水平拉訓練量。",
      payload,
    );
    expect(good).not.toBeNull();
    expect(good).not.toContain("學員A");
    expect(good).not.toMatch(/[—–―─]/);

    // 捏造報告裡沒有的 999 kg -> 拒絕
    const hallucinated = validateWeeklyAiSummary(
      "本週深蹲頂組 999 kg 完成。下週建議維持重量。",
      payload,
    );
    expect(hallucinated).toBeNull();

    // 只有 1 句 -> 拒絕
    expect(validateWeeklyAiSummary("本週深蹲頂組 140 kg 表現穩定。", payload)).toBeNull();
  });

  it("ai-text 工具可清理各種破折號並阻擋未授權的中文或阿拉伯數字", () => {
    expect(noDashes("深蹲 140–150 kg — 吸收穩定")).toBe("深蹲 140 至 150 kg，吸收穩定");
    const allowed = numbersIn({ a: 140, b: 3 });
    expect(onlyAllowedNumbers("深蹲 140 kg 共三組", allowed)).toBe(true);
    expect(onlyAllowedNumbers("深蹲 140 kg 加五公斤", allowed)).toBe(false);
  });

  it("未設定 GEMINI_API_KEY 或遇 429 限流時靜默退回 null", async () => {
    const prev = process.env.GEMINI_API_KEY;
    try {
      delete process.env.GEMINI_API_KEY;
      const report = buildStudentWeeklyReport(privacyDb(), "stu-secret-id", "2026-12-21", "2026-12-25");
      expect(await generateWeeklyReportAiSummary(report, "h1")).toBeNull();

      process.env.GEMINI_API_KEY = "fake-test-key-do-not-print";
      const fetchMock = vi.fn(async () => new Response("rate limited", { status: 429 }));
      vi.stubGlobal("fetch", fetchMock);
      expect(await geminiJson("sys", { x: 1 })).toBeNull();
      // 冷卻期間再次呼叫不會重打 fetch
      expect(await geminiJson("sys", { x: 1 })).toBeNull();
      expect(fetchMock).toHaveBeenCalledTimes(1);
    } finally {
      if (prev === undefined) delete process.env.GEMINI_API_KEY;
      else process.env.GEMINI_API_KEY = prev;
    }
  });
});
