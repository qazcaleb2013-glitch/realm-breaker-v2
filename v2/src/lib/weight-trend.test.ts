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
  day("d1", "2026-11-24"); day("d2", "2026-12-01");
  rx("a", "d1", "背蹲", true, 100, 110); rx("b", "d2", "背蹲", true, 105, 115);
  rx("c", "d1", "腿推", false, 140, 160);
  set("a", 60, 5, false); set("a", 100, 5); set("a", 105, 5); set("a", 105, 4);   // d1：熱身不算
  set("b", 107.5, 5); set("b", 110, 5);                                          // d2
  set("c", 150, 10);
  return db;
}

describe("weightTrend", () => {
  it("每個動作每天一筆：最重一組與正式組平均，熱身不算", () => {
    const t = weightTrend(seed(), "s").find((e) => e.name === "背蹲")!;
    expect(t.sessions).toHaveLength(2);
    expect(t.sessions[0]).toMatchObject({ date: "2026-11-24", topKg: 105, avgKg: 103.33, sets: 3, rangeMin: 100, rangeMax: 110 });
    expect(t.sessions[1]).toMatchObject({ date: "2026-12-01", topKg: 110, avgKg: 108.75, sets: 2, rangeMin: 105, rangeMax: 115 });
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
