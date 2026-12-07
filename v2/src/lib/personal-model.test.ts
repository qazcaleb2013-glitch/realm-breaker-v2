import { describe, expect, it } from "vitest";
import { genericPct, loadFor, personalModel } from "./personal-model";
import { addDays } from "./dates";
import type { Database } from "./types";

const today = "2026-12-09";
/** 模擬一位「耐力型」學員：同樣 % 能做比通用表更多下（%1RM = 1/(1+n/40)），1RM 200。 */
function athlete(opts: { todaySets?: [number, number, number][]; rpeCreep?: number } = {}): Database {
  const prescriptions: unknown[] = [], sets: unknown[] = [], days: unknown[] = [];
  let id = 0;
  for (let d = 56; d >= 1; d -= 3) {
    const date = addDays(today, -d), dayId = `d${d}`;
    days.push({ id: dayId, studentId: "s", date });
    const rx = { id: `rx${d}`, dayId, studentId: "s", exercise: "低槓深蹲", isMain: true, effort: "rpe", targetRpe: 8, reps: 5, sets: 4 };
    prescriptions.push(rx);
    for (const [reps, rpe] of [[3, 7], [5, 8], [5, 8.5], [5, 9], [2, 8]] as const) {
      const n = reps + 10 - rpe;
      const kg = Math.round((200 / (1 + n / 40)) / 2.5) * 2.5;
      sets.push({ id: `x${id++}`, prescriptionId: rx.id, studentId: "s", setNo: id, isWorking: true, loadKg: kg, reps, rpe: rpe + (opts.rpeCreep ?? 0) * (56 - d) / 7, at: `${date}T10:00:00Z`, note: "" });
    }
  }
  if (opts.todaySets) {
    days.push({ id: "dt", studentId: "s", date: today });
    prescriptions.push({ id: "rxt", dayId: "dt", studentId: "s", exercise: "低槓深蹲", isMain: true, effort: "rpe", targetRpe: 8, reps: 3, sets: 3 });
    for (const [kg, reps, rpe] of opts.todaySets) sets.push({ id: `t${id++}`, prescriptionId: "rxt", studentId: "s", setNo: id, isWorking: false, loadKg: kg, reps, rpe, at: `${today}T10:00:00Z`, note: "" });
  }
  return { prescriptions, sets, days, exercises: [], students: [] } as unknown as Database;
}

describe("personalModel", () => {
  it("learns that this athlete holds a higher % at the same effort than the generic table", () => {
    const m = personalModel(athlete(), "s", today).lifts[0];
    expect(m.lift).toBe("squat");
    expect(m.pct[6]).toBeGreaterThan(genericPct(7)); // 有效次數 7
    expect(m.pct.every((p, i) => i === 0 || p < m.pct[i - 1])).toBe(true);
  });
  it("narrows today's 1RM as sets are logged and moves toward today's data", () => {
    const base = personalModel(athlete(), "s", today).lifts[0].today!;
    const strong = personalModel(athlete({ todaySets: [[160, 3, 6], [185, 3, 7], [200, 2, 8]] }), "s", today).lifts[0].today!;
    expect(strong.sd).toBeLessThan(base.sd);
    expect(strong.mean).toBeGreaterThan(base.mean);
  });
  it("detects weekly RPE drift", () => {
    const m = personalModel(athlete({ rpeCreep: 0.15 }), "s", today).lifts[0];
    expect(m.rpeDriftPerWeek).toBeGreaterThan(0.05);
  });
  it("loadFor rounds to 2.5", () => {
    expect(loadFor([1, 0.95, 0.92, 0.89, 0.86, 0.84, 0.81, 0.79, 0.76, 0.74, 0.72, 0.7], 200, 3, 8) ! % 2.5).toBe(0);
  });
});
