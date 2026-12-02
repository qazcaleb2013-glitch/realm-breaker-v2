import { describe, expect, it } from "vitest";
import { listTopSets } from "@/lib/coach/videos";
import { cycleForWeek, deleteCycle, saveCycle } from "@/lib/cycles";
import type { Database } from "@/lib/domain";
import { checkWeekPlan, loadWeekPlan } from "@/lib/week-plan";
import { applyWeekSchedule } from "@/lib/week-schedule";

function db(): Database {
  return {
    users: [],
    students: [{ id: "s1", name: "小呂", coachId: "c1", trainingAgeMonths: 12, bodyweightKgBaseline: 80, progressionRule: "B", active: true }],
    coaches: [{ id: "c1", name: "King" }],
    days: [], prescriptions: [], setLogs: [], readiness: [], decisions: [], notifications: [],
  };
}

describe("訓練週期", () => {
  it("開始日對齊週一，算得出第幾週，超出範圍就不屬於", () => {
    const d = db();
    const cycle = saveCycle(d, { studentId: "s1", name: "高容量", phase: "high_volume", startWeek: "2026-11-18", weeks: 4 });
    expect(cycle.startWeek).toBe("2026-11-16");
    expect(cycleForWeek(d, "s1", "2026-11-16")?.weekInCycle).toBe(1);
    expect(cycleForWeek(d, "s1", "2026-12-09")?.weekInCycle).toBe(4); // 週三也算那一週
    expect(cycleForWeek(d, "s1", "2026-12-14")).toBeNull();
    expect(cycleForWeek(d, "s1", "2026-11-09")).toBeNull();
    expect(cycleForWeek(d, "s1", "2026-11-30")?.lastWeek).toBe("2026-12-07");
  });

  it("重疊時以較晚開始的週期為準；刪除後回到原本的", () => {
    const d = db();
    saveCycle(d, { studentId: "s1", name: "A", phase: "high_volume", startWeek: "2026-11-02", weeks: 8 });
    const b = saveCycle(d, { studentId: "s1", name: "B", phase: "peak", startWeek: "2026-11-30", weeks: 2 });
    expect(cycleForWeek(d, "s1", "2026-11-30")?.cycle.name).toBe("B");
    deleteCycle(d, "s1", b.id);
    expect(cycleForWeek(d, "s1", "2026-11-30")?.cycle.name).toBe("A");
    expect(cycleForWeek(d, "s1", "2026-11-30")?.weekInCycle).toBe(5);
  });

  it("輸入不合理就擋下", () => {
    const d = db();
    expect(() => saveCycle(d, { studentId: "s1", name: "", phase: "peak", startWeek: "2026-11-30", weeks: 4 })).toThrow("名稱");
    expect(() => saveCycle(d, { studentId: "s1", name: "x", phase: "nope", startWeek: "2026-11-30", weeks: 4 })).toThrow("時期");
    expect(() => saveCycle(d, { studentId: "s1", name: "x", phase: "peak", startWeek: "2026-11-30", weeks: 0 })).toThrow("1 到 26");
  });

  it("排課：空白週的第幾週跟著週期；存檔時課標上週期的時期", () => {
    const d = db();
    saveCycle(d, { studentId: "s1", name: "高容量", phase: "high_volume", startWeek: "2026-11-16", weeks: 6 });
    const loaded = loadWeekPlan(d, "s1", "2026-11-30");
    expect(loaded.plan.weekNo).toBe(3);
    expect(loaded.cycle?.weekInCycle).toBe(3);
    const sessions = checkWeekPlan({ weekNo: 3, days: [{ dayNo: 1, title: "", exercises: [{ name: "深蹲", sets: "3", reps: "5", rpe: "7", load: "", note: "" }] }] }).sessions;
    applyWeekSchedule(d, "s1", sessions, { weekStart: "2026-11-30", today: "2026-12-02", phase: "high_volume" });
    expect(d.days[0].phase).toBe("high_volume");
  });
});

describe("上週頂組", () => {
  it("只列指定日期內、有影片或速度自評的組", () => {
    const d = db();
    const sessions = checkWeekPlan({ weekNo: 1, days: [
      { dayNo: 1, title: "", exercises: [{ name: "低槓深蹲", sets: "3", reps: "5", rpe: "8", load: "180", note: "" }] },
    ] }).sessions;
    applyWeekSchedule(d, "s1", sessions, { weekStart: "2026-11-23", today: "2026-11-23" });
    const rxId = d.prescriptions[0].id;
    const base = { prescriptionId: rxId, studentId: "s1", isWorkingSet: true, qualityOk: null, note: "", completedAt: "2026-11-23T01:00:00Z" };
    d.setLogs.push(
      { ...base, id: "a", setNo: 1, loadKg: 180, reps: 5, rpe: 8, topCheck: { speed: "slow", rir: "1", consistent: false, message: "RPE 8 但只剩 1 下" } },
      { ...base, id: "b", setNo: 2, loadKg: 180, reps: 5, rpe: 8 },
    );
    const rows = listTopSets(d, "s1", "2026-11-23", "2026-11-29");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ setId: "a", speed: "slow", rir: "1", mismatch: "RPE 8 但只剩 1 下", hasVideo: false, targetRpe: 8 });
    expect(listTopSets(d, "s1", "2026-11-30", "2026-12-06")).toEqual([]);
  });
});
