import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Database } from "@/lib/types";

const hoisted = vi.hoisted(() => ({
  db: null as unknown as Database,
  today: "2027-01-01",
}));

vi.mock("@/lib/auth", () => ({
  requireRole: vi.fn(async () => ({
    user: { id: "u-s1", role: "student", profileId: "s1" },
  })),
}));

vi.mock("@/lib/db", () => ({
  readDb: vi.fn(async (fn: (db: Database) => unknown) => fn(hoisted.db)),
}));

vi.mock("@/lib/dates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/dates")>();
  return {
    ...actual,
    todayTaipei: () => hoisted.today,
  };
});

import { GET } from "./route";

function makeCrossYearDb(): Database {
  const db: Database = {
    users: [
      { id: "u-c1", email: "c@example.com", passwordHash: "x", name: "教練", role: "coach", profileId: "c1" },
      { id: "u-s1", email: "s@example.com", passwordHash: "x", name: "小呂", role: "student", profileId: "s1" },
      { id: "u-s2", email: "s2@example.com", passwordHash: "x", name: "他人", role: "student", profileId: "s2" },
    ],
    coaches: [{ id: "c1", name: "教練" }],
    students: [
      { id: "s1", coachId: "c1", name: "小呂", active: true, coachNote: "" },
      { id: "s2", coachId: "c1", name: "他人", active: true, coachNote: "" },
    ],
    days: [
      // 上一週 2026-12-21（W3）：含 D5 紀錄供跨年對照
      { id: "w3-d1", studentId: "s1", date: "2026-12-21", title: "W3 D1", weekNo: 3, isD2: false, completedAt: "2026-12-21T10:00:00Z" },
      { id: "w3-d2", studentId: "s1", date: "2026-12-22", title: "W3 D2", weekNo: 3, isD2: true, completedAt: "2026-12-22T10:00:00Z" },
      { id: "w3-d3", studentId: "s1", date: "2026-12-23", title: "W3 D3", weekNo: 3, isD2: false, completedAt: "2026-12-23T10:00:00Z" },
      { id: "w3-d4", studentId: "s1", date: "2026-12-24", title: "W3 D4", weekNo: 3, isD2: false, completedAt: "2026-12-24T10:00:00Z" },
      { id: "w3-d5", studentId: "s1", date: "2026-12-25", title: "W3 D5", weekNo: 3, isD2: false, completedAt: "2026-12-25T10:00:00Z" },
      // 跨年本週 2026-12-28..2027-01-03（W4，6 天）：D1-D3 完成，D4-D6 未完成（含未來 1/2、1/3）
      { id: "w4-d1", studentId: "s1", date: "2026-12-28", title: "下肢代謝", weekNo: 4, isD2: false, completedAt: "2026-12-28T10:00:00Z" },
      { id: "w4-d2", studentId: "s1", date: "2026-12-29", title: "上肢 技術", weekNo: 4, isD2: true, completedAt: "2026-12-29T10:00:00Z" },
      { id: "w4-d3", studentId: "s1", date: "2026-12-30", title: "蹲恢復", weekNo: 4, isD2: false, completedAt: "2026-12-30T10:00:00Z" },
      { id: "w4-d4", studentId: "s1", date: "2026-12-31", title: "推", weekNo: 4, isD2: false },
      { id: "w4-d5", studentId: "s1", date: "2027-01-02", title: "一小時內無限蹲", weekNo: 4, isD2: false },
      { id: "w4-d6", studentId: "s1", date: "2027-01-03", title: "拉與輔助", weekNo: 4, isD2: false },
      // 下一週 2027-01-04（W5）
      { id: "w5-d1", studentId: "s1", date: "2027-01-04", title: "新年第一堂", weekNo: 5, isD2: false },
      // 其他學員的課（應隔離）
      { id: "other-d1", studentId: "s2", date: "2027-01-02", title: "別人的課", weekNo: 1, isD2: false },
    ],
    prescriptions: [
      {
        id: "rx-w3-d5-1",
        dayId: "w3-d5",
        studentId: "s1",
        order: 0,
        exercise: "低槓深蹲",
        isMain: true,
        sets: 4,
        reps: 5,
        effort: "rpe",
        targetRpe: 8,
        scheme: "topset",
        topSetReps: 5,
        backoffPct: 90,
        backoffRpe: 8,
        loadMinKg: 217.5,
        loadMaxKg: 225,
        plannedKg: 220,
        volumeMode: "unlimited",
        maxExtraSets: 0,
        note: "",
      },
      {
        id: "rx-w4-d4-1",
        dayId: "w4-d4",
        studentId: "s1",
        order: 0,
        exercise: "賽推（機械張力）",
        isMain: true,
        sets: 5,
        reps: 5,
        effort: "rpe",
        targetRpe: 7,
        loadMinKg: 132.5,
        loadMaxKg: 137.5,
        plannedKg: 135,
        volumeMode: "unlimited",
        maxExtraSets: 0,
        note: "",
      },
      {
        id: "rx-w4-d5-1",
        dayId: "w4-d5",
        studentId: "s1",
        order: 0,
        exercise: "低槓深蹲",
        isMain: true,
        sets: 4,
        reps: 5,
        effort: "rpe",
        targetRpe: 8,
        scheme: "topset",
        topSetReps: 5,
        backoffPct: 90,
        backoffRpe: 7.5,
        loadMinKg: 225,
        loadMaxKg: 232.5,
        plannedKg: 227.5,
        volumeMode: "unlimited",
        maxExtraSets: 0,
        note: "60分內完成，組間不超過5分鐘",
      },
      {
        id: "rx-w4-d6-1",
        dayId: "w4-d6",
        studentId: "s1",
        order: 0,
        exercise: "傳統硬舉",
        isMain: true,
        sets: 3,
        reps: 5,
        effort: "rpe",
        targetRpe: 7,
        loadMinKg: 180,
        loadMaxKg: 190,
        plannedKg: 185,
        volumeMode: "anchored",
        maxExtraSets: 0,
        note: "",
      },
      {
        id: "rx-w5-d1-1",
        dayId: "w5-d1",
        studentId: "s1",
        order: 0,
        exercise: "低槓深蹲",
        isMain: true,
        sets: 4,
        reps: 4,
        effort: "rpe",
        targetRpe: 8.5,
        loadMinKg: 230,
        loadMaxKg: 237.5,
        plannedKg: 232.5,
        volumeMode: "anchored",
        maxExtraSets: 0,
        note: "",
      },
    ],
    sets: [
      {
        id: "set-w3-d5-1",
        prescriptionId: "rx-w3-d5-1",
        studentId: "s1",
        setNo: 1,
        isWorking: true,
        loadKg: 220,
        reps: 5,
        rpe: 8,
        rpeSource: "picked",
        note: "",
        at: "2026-12-25T09:15:00Z",
      },
    ],
    adjustments: [],
    readiness: [],
    threads: [],
    cycles: [
      { id: "cyc-1", studentId: "s1", name: "過渡週期", startWeek: "2026-12-07", weeks: 12 },
    ],
    videos: [],
  };
  return db;
}

describe("GET /api/student/day 跨年週界與未來日子切換", () => {
  beforeEach(() => {
    hoisted.today = "2027-01-01";
    hoisted.db = makeCrossYearDb();
  });

  it("今天 2027-01-01 預設開啟跨年本週第一個未完課日 D4，並附上本週 6 天與上下週指標", async () => {
    const res = await GET(new Request("http://localhost/api/student/day"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.day.id).toBe("w4-d4");
    expect(body.dayNo).toBe(4);
    expect(body.isCurrent).toBe(true);
    expect(body.cycle).toEqual({ name: "過渡週期", weekNo: 4, weeks: 12 });
    expect(body.weekDays.map((d: { dayNo: number }) => d.dayNo)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(body.prevWeekDayId).toBe("w3-d1");
    expect(body.nextWeekDayId).toBe("w5-d1");
  });

  it("點擊未來日子（D5 2027-01-02 與 D6 2027-01-03）都能開啟，且回傳完整處方、目標 RPE、回拉 RPE 與跨年上週提醒", async () => {
    const resD5 = await GET(new Request("http://localhost/api/student/day?dayId=w4-d5"));
    expect(resD5.status).toBe(200);
    const d5 = await resD5.json();
    expect(d5.day.id).toBe("w4-d5");
    expect(d5.dayNo).toBe(5);
    expect(d5.isCurrent).toBe(false);
    expect(d5.prescriptions[0]).toMatchObject({
      exercise: "低槓深蹲",
      sets: 4,
      reps: 5,
      scheme: "topset",
      targetRpe: 8,
      backoffRpe: 7.5,
      loadMinKg: 225,
      loadMaxKg: 232.5,
    });
    expect(d5.weekPlan[4].items[0]).toMatchObject({
      exercise: "低槓深蹲",
      targetRpe: 8,
      backoffRpe: 7.5,
      loadMinKg: 225,
      loadMaxKg: 232.5,
    });
    // 跨年上週同 D（2026-12-25）提醒仍能正確對應
    expect(d5.lastTime["rx-w4-d5-1"]).toMatchObject({
      kind: "same-day",
      dayNo: 5,
      date: "2026-12-25",
    });

    const resD6 = await GET(new Request("http://localhost/api/student/day?dayId=w4-d6"));
    expect(resD6.status).toBe(200);
    const d6 = await resD6.json();
    expect(d6.day.id).toBe("w4-d6");
    expect(d6.dayNo).toBe(6);
    expect(d6.prescriptions[0]).toMatchObject({
      exercise: "傳統硬舉",
      sets: 3,
      reps: 5,
      targetRpe: 7,
    });
  });

  it("跨年週切換箭頭可正常進入 2027-01-04 下一週（W5）並能切回 2026-12-28 本週（W4）", async () => {
    const resNext = await GET(new Request("http://localhost/api/student/day?dayId=w5-d1"));
    expect(resNext.status).toBe(200);
    const next = await resNext.json();
    expect(next.day.id).toBe("w5-d1");
    expect(next.cycle).toEqual({ name: "過渡週期", weekNo: 5, weeks: 12 });
    expect(next.prevWeekDayId).toBe("w4-d1");
    expect(next.nextWeekDayId).toBeNull();
    expect(next.prescriptions[0].targetRpe).toBe(8.5);

    const resPrev = await GET(new Request("http://localhost/api/student/day?dayId=w3-d1"));
    expect(resPrev.status).toBe(200);
    const prev = await resPrev.json();
    expect(prev.cycle).toEqual({ name: "過渡週期", weekNo: 3, weeks: 12 });
    expect(prev.nextWeekDayId).toBe("w4-d1");
  });

  it("查詢其他學員的 dayId 回傳 404", async () => {
    const res = await GET(new Request("http://localhost/api/student/day?dayId=other-d1"));
    expect(res.status).toBe(404);
  });
});
