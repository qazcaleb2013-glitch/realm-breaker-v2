import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deepFreeze } from "@/lib/db";
import type { Database } from "@/lib/types";

const hoisted = vi.hoisted(() => ({
  db: null as unknown as Database,
}));

vi.mock("@/lib/db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db")>();
  return {
    ...actual,
    readDb: vi.fn(async (fn: (db: Database) => unknown) => fn(deepFreeze(structuredClone(hoisted.db)))),
    mutateDb: vi.fn(async (fn: (db: Database) => unknown) => fn(hoisted.db)),
    newId: (prefix: string) => `${prefix}-mock-${Math.random().toString(36).slice(2, 6)}`,
  };
});

import { GET as getWeeklyContext } from "@/app/api/agent/weekly-context/route";
import { POST as postWeeklyEvaluation } from "@/app/api/agent/weekly-evaluation/route";

function buildFixtureDb(): Database {
  return {
    users: [],
    coaches: [{ id: "c1", name: "King" }],
    students: [
      {
        id: "s1",
        coachId: "c1",
        name: "林測試",
        active: true,
        coachNote: "專注底部張力",
        sex: "M",
        targetWeightKg: 83,
        profile: {
          birthDate: "1998-05-10",
          heightCm: 175,
          bodyweightKg: 84,
          trainingSinceYear: 2021,
          updatedAt: "2026-12-01T00:00:00Z",
        },
      },
    ],
    cycles: [{ id: "cy1", studentId: "s1", name: "賽前力量期", startWeek: "2026-12-07", weeks: 4 }],
    days: [
      {
        id: "d-prev",
        studentId: "s1",
        date: "2026-12-14",
        title: "下肢日",
        weekNo: 2,
        isD2: false,
        completedAt: "2026-12-14T11:00:00Z",
        sessionRpe: 7.5,
        sessionMinutes: 70,
      },
      {
        id: "d-cur",
        studentId: "s1",
        date: "2026-12-21",
        title: "深蹲臥推",
        weekNo: 3,
        isD2: false,
        completedAt: "2026-12-21T11:10:00Z",
        sessionRpe: 8,
        sessionMinutes: 75,
      },
      {
        id: "d-next",
        studentId: "s1",
        date: "2026-12-28",
        title: "減載深蹲",
        weekNo: 4,
        isD2: false,
      },
    ],
    prescriptions: [
      {
        id: "rx-prev",
        dayId: "d-prev",
        studentId: "s1",
        order: 0,
        exercise: "低槓深蹲",
        isMain: true,
        sets: 3,
        reps: 5,
        targetRpe: 8,
        loadMinKg: 140,
        loadMaxKg: 145,
        plannedKg: 142.5,
        volumeMode: "anchored",
        maxExtraSets: 0,
        note: "",
      },
      {
        id: "rx-cur-sq",
        dayId: "d-cur",
        studentId: "s1",
        order: 0,
        exercise: "低槓深蹲",
        isMain: true,
        sets: 3,
        reps: 5,
        targetRpe: 8,
        loadMinKg: 145,
        loadMaxKg: 150,
        plannedKg: 147.5,
        volumeMode: "anchored",
        maxExtraSets: 0,
        note: "",
      },
      {
        id: "rx-cur-row",
        dayId: "d-cur",
        studentId: "s1",
        order: 1,
        exercise: "槓鈴划船",
        isMain: false,
        sets: 3,
        reps: 8,
        targetRpe: 8,
        loadMinKg: 0,
        loadMaxKg: 0,
        plannedKg: 0,
        volumeMode: "anchored",
        maxExtraSets: 0,
        note: "",
      },
      {
        id: "rx-next-sq",
        dayId: "d-next",
        studentId: "s1",
        order: 0,
        exercise: "低槓深蹲",
        isMain: true,
        sets: 2,
        reps: 5,
        targetRpe: 7,
        loadMinKg: 130,
        loadMaxKg: 135,
        plannedKg: 132.5,
        volumeMode: "anchored",
        maxExtraSets: 0,
        note: "減載週",
      },
    ],
    sets: [
      {
        id: "s-prev-1",
        prescriptionId: "rx-prev",
        studentId: "s1",
        setNo: 1,
        isWorking: true,
        loadKg: 142.5,
        reps: 5,
        rpe: 8,
        rpeSource: "picked",
        note: "",
        at: "2026-12-14T10:15:00Z",
      },
      {
        id: "s-cur-1",
        prescriptionId: "rx-cur-sq",
        studentId: "s1",
        setNo: 1,
        isWorking: true,
        loadKg: 147.5,
        reps: 5,
        rpe: 8,
        rpeSource: "picked",
        note: "",
        at: "2026-12-21T10:15:00Z",
      },
      {
        id: "s-cur-row-1",
        prescriptionId: "rx-cur-row",
        studentId: "s1",
        setNo: 1,
        isWorking: true,
        loadKg: 80,
        reps: 8,
        rpe: 8,
        rpeSource: "picked",
        note: "",
        at: "2026-12-21T10:40:00Z",
      },
    ],
    adjustments: [],
    readiness: [
      {
        id: "rd-1",
        studentId: "s1",
        date: "2026-12-21",
        sleepHours: 7.5,
        hrv: 64,
        restingHr: 56,
        gripKg: 52,
        steps: 8000,
        bodyweightKg: 83.4,
        soreness: 2,
        stress: 2,
        mood: 4,
        bodyFeel: 4,
      },
    ],
    threads: [],
    videos: [],
    competitions: [
      {
        id: "comp-1",
        studentId: "s1",
        name: "春季菁英盃",
        date: "2027-02-14",
        weightClass: "83",
        note: "",
        createdBy: "coach",
        updatedAt: "2026-12-01T00:00:00Z",
        goal: { squat: 185, bench: 120, deadlift: 220 },
      },
    ],
  };
}

describe("Agent API 認證（RB_AGENT_TOKEN）、weekly-context 資料包與 weekly-evaluation 寫入", () => {
  const prevToken = process.env.RB_AGENT_TOKEN;
  const TEST_TOKEN = "unit-test-agent-bearer-token-32chars";

  beforeEach(() => {
    hoisted.db = buildFixtureDb();
    process.env.RB_AGENT_TOKEN = TEST_TOKEN;
  });

  afterEach(() => {
    if (prevToken === undefined) delete process.env.RB_AGENT_TOKEN;
    else process.env.RB_AGENT_TOKEN = prevToken;
  });

  it("未設定 RB_AGENT_TOKEN 回傳 503；未帶或帶錯 Bearer Token（含不同長度）一律回傳 401", async () => {
    delete process.env.RB_AGENT_TOKEN;
    const r503 = await getWeeklyContext(
      new Request("http://localhost/api/agent/weekly-context?studentId=s1", {
        headers: { Authorization: `Bearer ${TEST_TOKEN}` },
      }),
    );
    expect(r503.status).toBe(503);

    process.env.RB_AGENT_TOKEN = TEST_TOKEN;

    for (const badHeader of [
      undefined,
      "",
      "Basic abcdef",
      "Bearer short",
      `Bearer ${"x".repeat(TEST_TOKEN.length)}`,
    ]) {
      const headers: Record<string, string> = badHeader ? { Authorization: badHeader } : {};
      const r1 = await getWeeklyContext(
        new Request("http://localhost/api/agent/weekly-context?studentId=s1", { headers }),
      );
      expect(r1.status).toBe(401);

      const r2 = await postWeeklyEvaluation(
        new Request("http://localhost/api/agent/weekly-evaluation", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...headers },
          body: JSON.stringify({
            studentId: "s1",
            week: "2026-12-21",
            event: "weekly_report_ready",
            model: "gemini-pro",
            markdown: "## 評估",
          }),
        }),
      );
      expect(r2.status).toBe(401);
    }
  });

  it("GET /api/agent/weekly-context 回傳完整週評估資料包（含前週報表、近8週訓練、e1RM、晨檢、體重、比賽量級與本／下週課表）", async () => {
    // 不帶 studentId 時回傳學員索引
    const dirRes = await getWeeklyContext(
      new Request("http://localhost/api/agent/weekly-context", {
        headers: { Authorization: `Bearer ${TEST_TOKEN}` },
      }),
    );
    expect(dirRes.status).toBe(200);
    const dirJson = await dirRes.json();
    expect(dirJson.students).toEqual([
      expect.objectContaining({ id: "s1", name: "林測試", active: true }),
    ]);

    // 帶 studentId 與 week 時回傳完整資料包
    const res = await getWeeklyContext(
      new Request("http://localhost/api/agent/weekly-context?studentId=s1&week=2026-12-21&event=weekly_report_ready", {
        headers: { Authorization: `Bearer ${TEST_TOKEN}` },
      }),
    );
    expect(res.status).toBe(200);
    const bundle = await res.json();

    expect(bundle.student.name).toBe("林測試");
    expect(bundle.week).toBe("2026-12-21");
    expect(bundle.cycle).toMatchObject({ id: "cy1", weekNo: 3, weeks: 4, isLastWeek: false });
    expect(bundle.thisWeekReport.report.loadProgression.totalTonnageKg).toBeGreaterThan(0);
    expect(bundle.previousReports).toHaveLength(1);
    expect(bundle.previousReports[0].week).toBe("2026-12-14");
    expect(bundle.sessionsLast8Weeks).toHaveLength(2);
    expect(bundle.sessionsLast8Weeks[1]).toMatchObject({
      date: "2026-12-21",
      sessionRpe: 8,
      minutes: 75,
    });
    expect(bundle.e1rmHistory.squat.history.length).toBe(2);
    expect(bundle.readinessRecovery.dailyLogs).toHaveLength(1);
    expect(bundle.accessories.items[0].exercise).toBe("槓鈴划船");
    expect(bundle.sixPatternRatios.patterns.length).toBe(6);
    expect(bundle.bodyweightHistory).toMatchObject({
      targetWeightKg: 83,
      entries: [{ date: "2026-12-21", bodyweightKg: 83.4 }],
    });
    expect(bundle.competitions.upcoming).toMatchObject({
      name: "春季菁英盃",
      date: "2027-02-14",
      weightClass: "83",
    });
    expect(bundle.program.currentWeek.days).toHaveLength(1);
    expect(bundle.program.nextWeek.days).toHaveLength(1);
    expect(bundle.program.nextWeek.days[0].prescriptions[0].note).toBe("減載週");
  });

  it("POST /api/agent/weekly-evaluation 驗證必填欄位，並對同一 student+week+event 原地覆蓋", async () => {
    const headers = {
      Authorization: `Bearer ${TEST_TOKEN}`,
      "Content-Type": "application/json",
    };

    // 缺 markdown -> 400
    const bad = await postWeeklyEvaluation(
      new Request("http://localhost/api/agent/weekly-evaluation", {
        method: "POST",
        headers,
        body: JSON.stringify({
          studentId: "s1",
          week: "2026-12-21",
          event: "weekly_report_ready",
          model: "antigravity-eval-v1",
          markdown: "   ",
        }),
      }),
    );
    expect(bad.status).toBe(400);

    // 首次寫入 weekly_report_ready
    const first = await postWeeklyEvaluation(
      new Request("http://localhost/api/agent/weekly-evaluation", {
        method: "POST",
        headers,
        body: JSON.stringify({
          studentId: "s1",
          week: "2026-12-23", // 自動對齊週一 2026-12-21
          event: "weekly_report_ready",
          model: "antigravity-eval-v1",
          markdown: "## 本週重點\n- 深蹲穩定推進",
        }),
      }),
    );
    expect(first.status).toBe(200);
    expect(hoisted.db.studentWeeklyEvaluations).toHaveLength(1);
    const firstId = hoisted.db.studentWeeklyEvaluations![0].id;
    expect(hoisted.db.studentWeeklyEvaluations![0].week).toBe("2026-12-21");

    // 同一 student+week+event 重送 -> 原地覆蓋不新增第二筆
    const second = await postWeeklyEvaluation(
      new Request("http://localhost/api/agent/weekly-evaluation", {
        method: "POST",
        headers,
        body: JSON.stringify({
          studentId: "s1",
          week: "2026-12-21",
          event: "weekly_report_ready",
          model: "antigravity-eval-v2",
          markdown: "## 更新評估\n- 下週進入減載週",
        }),
      }),
    );
    expect(second.status).toBe(200);
    expect(hoisted.db.studentWeeklyEvaluations).toHaveLength(1);
    expect(hoisted.db.studentWeeklyEvaluations![0]).toMatchObject({
      id: firstId,
      model: "antigravity-eval-v2",
      markdown: "## 更新評估\n- 下週進入減載週",
    });

    // 不同 event（cycle_complete）則獨立存一筆
    const cycleRes = await postWeeklyEvaluation(
      new Request("http://localhost/api/agent/weekly-evaluation", {
        method: "POST",
        headers,
        body: JSON.stringify({
          studentId: "s1",
          week: "2026-12-21",
          event: "cycle_complete",
          model: "antigravity-eval-v2",
          markdown: "## 週期總結\n- 四週深蹲推進達標",
        }),
      }),
    );
    expect(cycleRes.status).toBe(200);
    expect(hoisted.db.studentWeeklyEvaluations).toHaveLength(2);
  });
});
