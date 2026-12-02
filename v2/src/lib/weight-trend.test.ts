import { describe, expect, it } from "vitest";
import { weightTrend } from "./weight-trend";
import type { Database } from "./types";

const empty = (): Database => ({ users: [], coaches: [], students: [], days: [], prescriptions: [], sets: [], adjustments: [], readiness: [], threads: [], cycles: [], videos: [] });

function seed() {
  const db = empty();
  const day = (id: string, date: string) => db.days.push({ id, studentId: "s", date, title: "", weekNo: 1, isD2: false });
  const rx = (id: string, dayId: string, exercise: string, isMain: boolean, min: number, max: number) =>
    db.prescriptions.push({ id, dayId, studentId: "s", order: 0, exercise, isMain, sets: 4, reps: 5, targetRpe: 8, loadMinKg: min, loadMaxKg: max, plannedKg: (min + max) / 2, volumeMode: "anchored", maxExtraSets: 0, note: "" });
  let n = 0;
  const set = (rxId: string, kg: number, reps: number, working = true) =>
    db.sets.push({ id: `x${n++}`, prescriptionId: rxId, studentId: "s", setNo: n, isWorking: working, loadKg: kg, reps, rpe: 8, note: "", at: "" });
  // 第 1 週（11/23 週一起）：週一、週四各練一次背蹲；第 2 週（11/30）一次
  day("d1", "2026-11-23"); day("d2", "2026-11-26"); day("d3", "2026-12-01");
  rx("a", "d1", "背蹲", true, 100, 110); rx("b", "d2", "背蹲", true, 100, 110); rx("c", "d3", "背蹲", true, 105, 115);
  rx("e", "d1", "腿推", false, 0, 0);
  set("a", 60, 5, false); set("a", 100, 5); set("a", 105, 5);   // 熱身不算
  set("b", 102.5, 5); set("b", 107.5, 5);
  set("c", 110, 5); set("c", 110, 4);
  set("e", 150, 10);
  return db;
}

describe("weightTrend（每週）", () => {
  it("每個動作每週一筆：這週最重的一組與正式組平均，熱身不算", () => {
    const t = weightTrend(seed(), "s").find((e) => e.name === "背蹲")!;
    expect(t.weeks).toHaveLength(2);
    // W1：100、105、102.5、107.5 → top 107.5、平均 103.75、2 個訓練日
    expect(t.weeks[0]).toMatchObject({ weekStart: "2026-11-23", label: "", topKg: 107.5, avgKg: 103.75, sets: 4, days: 2, rangeMin: 100, rangeMax: 110 });
    expect(t.weeks[1]).toMatchObject({ weekStart: "2026-11-30", topKg: 110, avgKg: 110, sets: 2, days: 1, rangeMin: 105, rangeMax: 115 });
  });
  it("輔助項沒有重量區間（為 0）", () => {
    const t = weightTrend(seed(), "s").find((e) => e.name === "腿推")!;
    expect(t.weeks[0]).toMatchObject({ topKg: 150, rangeMin: 0, rangeMax: 0 });
  });
  it("蹲臥硬本體排前面，輔助在後；主項標記正確", () => {
    const t = weightTrend(seed(), "s");
    expect(t.map((e) => e.name)).toEqual(["背蹲", "腿推"]);
    expect(t.map((e) => e.isMain)).toEqual([true, false]);
  });
  it("別的學員的紀錄不會混進來", () => {
    expect(weightTrend(seed(), "other")).toEqual([]);
  });
});
