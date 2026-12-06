import { describe, expect, it } from "vitest";
import { buildCycleSheet, summarize } from "./cycle-sheet";
import type { Database } from "./types";

const empty = (): Database => ({ users: [], coaches: [], students: [], days: [], prescriptions: [], sets: [], adjustments: [], readiness: [], threads: [], cycles: [], videos: [] });

function addDay(db: Database, id: string, date: string, title: string, items: [string, boolean, number, number, number, number][]) {
  db.days.push({ id, studentId: "s", date, title, weekNo: 1, isD2: false });
  items.forEach(([exercise, isMain, sets, reps, targetRpe, plannedKg], order) =>
    db.prescriptions.push({ id: `${id}-${order}`, dayId: id, studentId: "s", order, exercise, isMain, sets, reps, targetRpe, loadMinKg: plannedKg - 5, loadMaxKg: plannedKg + 5, plannedKg, volumeMode: "anchored", maxExtraSets: 0, note: "" }));
}

function seed() {
  const db = empty();
  db.cycles.push({ id: "c", studentId: "s", name: "基礎期", startWeek: "2026-11-23", weeks: 3 });
  addDay(db, "a1", "2026-11-23", "下肢", [["背蹲", true, 4, 5, 7.5, 100], ["腿推", false, 3, 10, 8, 150]]);
  addDay(db, "a2", "2026-11-25", "上肢", [["槓鈴臥推", true, 5, 3, 7.5, 80]]);
  addDay(db, "b1", "2026-11-30", "下肢", [["背蹲", true, 4, 5, 7.5, 105], ["腿推", false, 4, 10, 8, 150], ["弓步", false, 3, 8, 7, 20]]);
  addDay(db, "b2", "2026-12-02", "上肢", [["槓鈴臥推", true, 5, 3, 7.5, 82.5]]);
  return db;
}

describe("buildCycleSheet", () => {
  it("用今天所在的週期，每週一欄，缺的週是空的", () => {
    const s = buildCycleSheet(seed(), "s", "2026-12-02");
    expect(s.cycle).toMatchObject({ name: "基礎期", weeks: 3, currentWeek: 2 });
    expect(s.weeks.map((w) => w.days.length)).toEqual([2, 2, 0]);
  });
  it("第 N 天的列：各週動作的聯集，依第一次出現的順序", () => {
    const s = buildCycleSheet(seed(), "s", "2026-12-02");
    expect(s.rows[0].title).toBe("下肢");
    expect(s.rows[0].exercises.map((e) => e.name)).toEqual(["背蹲", "腿推", "弓步"]);
    expect(s.rows[1].exercises.map((e) => e.name)).toEqual(["槓鈴臥推"]);
  });
  it("沒有週期時列最近 8 週", () => {
    const db = seed(); db.cycles = [];
    const s = buildCycleSheet(db, "s", "2026-12-02");
    expect(s.cycle).toBeNull();
    expect(s.weeks).toHaveLength(8);
    expect(s.weeks[7].weekStart).toBe("2026-11-30");
  });
});

describe("summarize", () => {
  it("蹲臥硬主項與輔助項分開計算頂組、組數、噸位", () => {
    const w = buildCycleSheet(seed(), "s", "2026-12-02").weeks[1].summary;
    expect(w.lifts.squat).toEqual({ topKg: 105, sets: 4, tonnage: 105 * 5 * 4, actualTonnage: 0 });
    expect(w.lifts.bench).toEqual({ topKg: 82.5, sets: 5, tonnage: Math.round(82.5 * 3 * 5), actualTonnage: 0 });
    expect(w.lifts.deadlift).toEqual({ topKg: null, sets: 0, tonnage: 0, actualTonnage: 0 });
    expect(w.accessory).toEqual({ sets: 7, reps: 4 * 10 + 3 * 8, tonnage: 150 * 10 * 4 + 20 * 8 * 3, actualTonnage: 0 });
    expect(w.totalTonnage).toBe(w.lifts.squat.tonnage + w.lifts.bench.tonnage + w.accessory.tonnage);
  });
  it("變化式（羅馬尼亞硬舉）與沒勾主項的動作算輔助", () => {
    const s = summarize([{ title: "x", items: [
      { exercise: "羅馬尼亞硬舉", isMain: true, sets: 3, reps: 8, targetRpe: 7, effort: "rpe", targetRir: null, plannedKg: 80, loadMinKg: 70, loadMaxKg: 90 },
      { exercise: "背蹲", isMain: false, sets: 2, reps: 5, targetRpe: 7, effort: "rpe", targetRir: null, plannedKg: 60, loadMinKg: 50, loadMaxKg: 70 },
    ] }]);
    expect(s.lifts.deadlift.sets).toBe(0);
    expect(s.lifts.squat.sets).toBe(0);
    expect(s.accessory.sets).toBe(5);
  });
});

describe("輔助項實際噸位", () => {
  it("只算學員實際記錄的正式組（重量 × 次數），主項不算", () => {
    const db = seed();
    const rx = db.prescriptions.find((p) => p.exercise === "腿推" && p.dayId === "b1")!;
    const main = db.prescriptions.find((p) => p.exercise === "背蹲" && p.dayId === "b1")!;
    const set = (id: string, rxId: string, kg: number, reps: number, working = true) =>
      db.sets.push({ id, prescriptionId: rxId, studentId: "s", setNo: 1, isWorking: working, loadKg: kg, reps, rpe: 8, note: "", at: "" });
    set("t1", rx.id, 150, 10); set("t2", rx.id, 150, 10); set("t3", rx.id, 60, 10, false); set("t4", main.id, 105, 5);
    const w = buildCycleSheet(db, "s", "2026-12-02").weeks[1].summary;
    expect(w.accessory.actualTonnage).toBe(150 * 10 * 2);
    expect(buildCycleSheet(db, "s", "2026-12-02").weeks[0].summary.accessory.actualTonnage).toBe(0);
  });
});

describe("Top set 的計畫總量", () => {
  it("Top ＋ 回拉分開算", async () => {
    const { tonnageOf } = await import("./cycle-sheet");
    // 計畫 100kg：Top 3 下 = 300；回拉 3 組 × 6 下 × 85kg = 1530 → 合計 1830
    const item = { exercise: "背蹲", isMain: true, sets: 4, reps: 6, targetRpe: 8, effort: "rpe" as const, targetRir: null, plannedKg: 100, loadMinKg: 95, loadMaxKg: 105, scheme: "topset" as const, topSetReps: 3, backoffPct: 85 };
    expect(tonnageOf(item)).toBeCloseTo(1830, 6);
    expect(tonnageOf({ ...item, scheme: "straight" })).toBe(2400);
  });
});
