import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Database } from "@/lib/types";

const hoisted = vi.hoisted(() => ({
  db: null as unknown as Database,
  skippedWrite: false,
}));

vi.mock("@/lib/auth", () => ({
  requireRole: vi.fn(async () => ({
    user: { id: "u-s1", role: "student", profileId: "s1" },
  })),
}));

vi.mock("@/lib/db", () => ({
  mutateDb: vi.fn(async (fn: (db: Database) => unknown, opts?: { skipWrite?: (r: unknown) => boolean }) => {
    const res = fn(hoisted.db);
    hoisted.skippedWrite = opts?.skipWrite?.(res) ?? false;
    return res;
  }),
  newId: (prefix: string) => `${prefix}-test`,
}));

vi.mock("@/lib/service", () => ({
  syncAdjustments: vi.fn(() => []),
}));

import { POST as postSets } from "@/app/api/student/sets/route";
import { POST as postDayStatus } from "./route";

function makeDb(): Database {
  return {
    users: [
      { id: "u-c1", email: "c@example.com", passwordHash: "x", name: "King", role: "coach", profileId: "c1" },
      { id: "u-s1", email: "s@example.com", passwordHash: "x", name: "學員甲", role: "student", profileId: "s1" },
    ],
    coaches: [{ id: "c1", name: "King" }],
    students: [{ id: "s1", coachId: "c1", name: "學員甲", active: true, coachNote: "" }],
    days: [
      {
        id: "d1",
        studentId: "s1",
        date: "2026-12-21",
        title: "D1",
        weekNo: 1,
        isD2: false,
        completedAt: "2026-12-21T10:30:00Z",
        sessionRpe: 7,
        sessionMinutes: 60,
      },
      {
        id: "d2",
        studentId: "s1",
        date: "2026-12-24",
        title: "D2",
        weekNo: 1,
        isD2: false,
      },
    ],
    prescriptions: [
      {
        id: "p2",
        dayId: "d2",
        studentId: "s1",
        order: 0,
        exercise: "低槓深蹲",
        isMain: true,
        sets: 2,
        reps: 5,
        targetRpe: 8,
        loadMinKg: 120,
        loadMaxKg: 130,
        plannedKg: 125,
        volumeMode: "anchored",
        maxExtraSets: 0,
        note: "",
      },
    ],
    sets: [],
    adjustments: [],
    readiness: [],
    threads: [],
    cycles: [],
    videos: [],
    prs: [],
  };
}

const statusReq = (body: Record<string, unknown>) =>
  new Request("http://localhost/api/student/day-status", {
    method: "POST",
    body: JSON.stringify(body),
  });

const setReq = (body: Record<string, unknown>) =>
  new Request("http://localhost/api/student/sets", {
    method: "POST",
    body: JSON.stringify(body),
  });

describe("POST /api/student/day-status「完成課表」驗證與週報觸發", () => {
  beforeEach(() => {
    hoisted.db = makeDb();
    hoisted.skippedWrite = false;
  });

  it("未提供單次 RPE 或超出 0 與 4 至 10 範圍時伺服器拒絕完成課表，不寫入 completedAt 亦不觸發週報", async () => {
    const missing = await postDayStatus(statusReq({ dayId: "d2", action: "complete", sessionMinutes: 60 }));
    expect(missing.status).toBe(400);
    expect((await missing.json()).error).toBe("請選擇單次 RPE（0 或 4 至 10）");

    for (const invalidRpe of [-1, 0.5, 1, 2.5, 3.5, 11, 7.3, "abc", true]) {
      const r = await postDayStatus(
        statusReq({ dayId: "d2", action: "complete", sessionRpe: invalidRpe, sessionMinutes: 60 }),
      );
      expect(r.status).toBe(400);
    }

    const d2 = hoisted.db.days.find((d) => d.id === "d2")!;
    expect(d2.completedAt).toBeUndefined();
    expect(hoisted.db.studentWeeklyReports ?? []).toHaveLength(0);
  });

  it("單次 RPE 選擇 0（低於 4 / 極輕鬆）時允許完成課表並正確計算 sRPE 為 0 AU", async () => {
    const res = await postDayStatus(
      statusReq({ dayId: "d2", action: "complete", sessionRpe: 0, sessionMinutes: 45 }),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.weekTriggered).toBe(true);

    const d2 = hoisted.db.days.find((d) => d.id === "d2")!;
    expect(d2.completedAt).toBeTruthy();
    expect(d2.sessionRpe).toBe(0);
    expect(d2.sessionMinutes).toBe(45);
    // D1: 7 * 60 = 420, D2: 0 * 45 = 0 => 420 AU, avgSessionRpe = (7 + 0) / 2 = 3.5
    const report = hoisted.db.studentWeeklyReports![0].report;
    expect(report.srpe.recordedDays).toBe(2);
    expect(report.srpe.weeklyLoadAu).toBe(420);
    expect(report.srpe.avgSessionRpe).toBe(3.5);
  });

  it("無組間實測時長（例如未記組或同時間一次補登 < 5 分鐘）且未填訓練時長時，伺服器拒絕完成", async () => {
    // 僅一次補登兩組（間隔 1 分鐘 < 5 分鐘）
    hoisted.db.sets.push(
      { id: "s1", prescriptionId: "p2", studentId: "s1", setNo: 1, isWorking: true, loadKg: 125, reps: 5, rpe: 8, note: "", at: "2026-12-24T10:00:00Z" },
      { id: "s2", prescriptionId: "p2", studentId: "s1", setNo: 2, isWorking: true, loadKg: 125, reps: 5, rpe: 8, note: "", at: "2026-12-24T10:01:00Z" },
    );

    const noMins = await postDayStatus(statusReq({ dayId: "d2", action: "complete", sessionRpe: 8 }));
    expect(noMins.status).toBe(400);
    expect((await noMins.json()).error).toBe("請輸入訓練時長（1 至 600 分鐘）");
    expect(hoisted.skippedWrite).toBe(true);

    const badMins = await postDayStatus(
      statusReq({ dayId: "d2", action: "complete", sessionRpe: 8, sessionMinutes: 650 }),
    );
    expect(badMins.status).toBe(400);
    expect((await badMins.json()).error).toBe("訓練時長需在 1 至 600 分鐘之間");

    expect(hoisted.db.days.find((d) => d.id === "d2")?.completedAt).toBeUndefined();
  });

  it("有合理組間實測時長（dayTiming >= 5 分鐘）且未手動傳入 sessionMinutes 時，自動採用實測時長完課", async () => {
    hoisted.db.sets.push(
      { id: "s1", prescriptionId: "p2", studentId: "s1", setNo: 1, isWorking: true, loadKg: 125, reps: 5, rpe: 7.5, note: "", at: "2026-12-24T10:00:00Z" },
      { id: "s2", prescriptionId: "p2", studentId: "s1", setNo: 2, isWorking: true, loadKg: 125, reps: 5, rpe: 8, note: "", at: "2026-12-24T10:14:00Z" },
      { id: "s3", prescriptionId: "p2", studentId: "s1", setNo: 3, isWorking: true, loadKg: 125, reps: 5, rpe: 8, note: "", at: "2026-12-24T10:28:00Z" },
      { id: "s4", prescriptionId: "p2", studentId: "s1", setNo: 4, isWorking: true, loadKg: 125, reps: 5, rpe: 8.5, note: "", at: "2026-12-24T10:42:00Z" },
    );

    const res = await postDayStatus(statusReq({ dayId: "d2", action: "complete", sessionRpe: 8.5, feeling: 4 }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.weekTriggered).toBe(true);

    const d2 = hoisted.db.days.find((d) => d.id === "d2")!;
    expect(d2.completedAt).toBeTruthy();
    expect(d2.sessionRpe).toBe(8.5);
    expect(d2.sessionMinutes).toBe(42);
    expect(d2.feeling).toBe(4);
    expect(hoisted.db.studentWeeklyReports).toHaveLength(1);
    // D1: 7 * 60 = 420, D2: 8.5 * 42 = 357 => 777 AU
    expect(hoisted.db.studentWeeklyReports![0].report.srpe.weeklyLoadAu).toBe(777);
  });

  it("逐組記滿所有處方正式組數時不會自動觸發週報，必須按下「完成課表」才觸發", async () => {
    const r1 = await postSets(setReq({ prescriptionId: "p2", loadKg: 125, reps: 5, rpe: 8, rpeSource: "picked" }));
    const r2 = await postSets(setReq({ prescriptionId: "p2", loadKg: 125, reps: 5, rpe: 8.5, rpeSource: "picked" }));
    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);

    // 兩組都已記錄，但尚未按「完成課表」：不寫入 completedAt、也不自動產生週報
    const d2Before = hoisted.db.days.find((d) => d.id === "d2")!;
    expect(d2Before.completedAt).toBeUndefined();
    expect(hoisted.db.studentWeeklyReports ?? []).toHaveLength(0);

    // 按下「完成課表」送出單次 RPE 與時長後，才完成該日並觸發當週週報
    const doneRes = await postDayStatus(
      statusReq({ dayId: "d2", action: "complete", sessionRpe: 8, sessionMinutes: 75 }),
    );
    expect(doneRes.status).toBe(200);
    expect((await doneRes.json()).weekTriggered).toBe(true);
    expect(d2Before.completedAt).toBeTruthy();
    expect(hoisted.db.studentWeeklyReports).toHaveLength(1);
  });

  it("按「這天沒練」不強制要求單次 RPE，且當同週其餘訓練日皆已按「完成課表」時照常觸發週報", async () => {
    const res = await postDayStatus(statusReq({ dayId: "d2", action: "skip" }));
    expect(res.status).toBe(200);
    expect((await res.json()).weekTriggered).toBe(true);
    const d2 = hoisted.db.days.find((d) => d.id === "d2")!;
    expect(d2.skipped).toBe(true);
    expect(d2.completedAt).toBeNull();
    expect(hoisted.db.studentWeeklyReports).toHaveLength(1);
  });
});
