import { describe, expect, it } from "vitest";
import { cycleOverview } from "./cycle-overview";
import type { Database } from "./types";

const empty = (): Database => ({ users: [], coaches: [], students: [], days: [], prescriptions: [], sets: [], adjustments: [], readiness: [], threads: [], cycles: [], videos: [] });

function seed() {
  const db = empty();
  db.cycles.push({ id: "c", studentId: "s", name: "基礎期", startWeek: "2026-11-23", weeks: 3 });
  // 第 2 週（11/30 起）：背蹲 4×5 @8 計畫 100kg；學員做了 3 組
  db.days.push({ id: "d1", studentId: "s", date: "2026-11-30", title: "下肢", weekNo: 2, isD2: false, studentNote: "底部有點不穩" });
  db.prescriptions.push({ id: "p1", dayId: "d1", studentId: "s", order: 0, exercise: "背蹲", isMain: true, sets: 4, reps: 5, targetRpe: 8, loadMinKg: 95, loadMaxKg: 105, plannedKg: 100, volumeMode: "anchored", maxExtraSets: 0, note: "" });
  db.prescriptions.push({ id: "p2", dayId: "d1", studentId: "s", order: 1, exercise: "腿推", isMain: false, sets: 3, reps: 10, targetRpe: 8, loadMinKg: 140, loadMaxKg: 160, plannedKg: 150, volumeMode: "capacity", maxExtraSets: 1, note: "" });
  const set = (id: string, rx: string, kg: number, rpe: number, working = true) =>
    db.sets.push({ id, prescriptionId: rx, studentId: "s", setNo: 1, isWorking: working, loadKg: kg, reps: rx === "p1" ? 5 : 10, rpe, note: "", at: "" });
  set("a", "p1", 100, 7.5); set("b", "p1", 102.5, 8); set("c", "p1", 102.5, 9); set("w", "p1", 60, 5, false);
  set("e", "p2", 150, 8);
  db.readiness.push({ id: "r", studentId: "s", date: "2026-12-01", sleepHours: 7, hrv: 60, restingHr: 52, gripKg: null, steps: 8200, bodyweightKg: 80, soreness: null, stress: null, mood: null });
  return db;
}

describe("cycleOverview", () => {
  it("可以指定看過去的週期（例如匯入的歷史週期）；別人的週期不理會", () => {
    const db = seed();
    db.cycles.push({ id: "hist-x-cycle-1", studentId: "s", name: "歷史｜A", startWeek: "2026-10-05", weeks: 2 });
    db.cycles.push({ id: "other", studentId: "s2", name: "別人", startWeek: "2026-01-05", weeks: 2 });
    const o = cycleOverview(db, "s", "2026-12-02", "hist-x-cycle-1");
    expect(o.cycle).toMatchObject({ id: "hist-x-cycle-1", name: "歷史｜A", currentWeek: null });
    expect(o.weeks.map((w) => w.weekStart)).toEqual(["2026-10-05", "2026-10-12"]);
    expect(o.cycles.map((c) => c.name)).toEqual(["基礎期", "歷史｜A"]);
    expect(cycleOverview(db, "s", "2026-12-02", "other").cycle?.name).toBe("基礎期");
  });
  it("用今天所在的週期，列出每一週", () => {
    const o = cycleOverview(seed(), "s", "2026-12-02");
    expect(o.cycle).toMatchObject({ name: "基礎期", weeks: 3, currentWeek: 2 });
    expect(o.weeks.map((w) => w.weekStart)).toEqual(["2026-11-23", "2026-11-30", "2026-12-07"]);
  });
  it("計畫與實際並列；熱身組不算；只有本體算主項", () => {
    const w = cycleOverview(seed(), "s", "2026-12-02").weeks[1];
    expect(w.lifts.squat).toMatchObject({ plannedTopKg: 100, actualTopKg: 102.5, targetRpe: 8, actualRpe: 8.2, plannedSets: 4, doneSets: 3 });
    expect(w.lifts.bench.doneSets).toBe(0);
    expect(w.plannedSets).toBe(7);
    expect(w.doneSets).toBe(4);
    expect(w.tonnageKg).toBe(100 * 5 + 102.5 * 5 * 2 + 150 * 10);
  });
  it("帶出恢復、體重與學員筆記", () => {
    const w = cycleOverview(seed(), "s", "2026-12-02").weeks[1];
    expect(w).toMatchObject({ hrv: 60, sleepHours: 7, steps: 8200, bodyweightKg: 80 });
    expect(w.notes).toEqual([{ date: "2026-11-30", label: "W2 D1", title: "下肢", text: "底部有點不穩" }]);
  });
  it("沒有週期時列最近 6 週", () => {
    const db = seed();
    db.cycles = [];
    const o = cycleOverview(db, "s", "2026-12-02");
    expect(o.cycle).toBeNull();
    expect(o.weeks).toHaveLength(6);
    expect(o.weeks[5].weekStart).toBe("2026-11-30");
  });
});
