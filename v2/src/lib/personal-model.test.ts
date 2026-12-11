import { describe, expect, it } from "vitest";
import { personalModel, prescribeKg } from "./personal-model";
import { addDays } from "./dates";
import { defaultGrid, LIFT_PRIOR_P5 } from "./rpe-table";
import type { Database } from "./types";

const today = "2026-12-09";
/** 模擬一位「耐力型」學員：同樣 % 能做比預設表更多下（%1RM = 1/(1+n/40)），1RM 200。 */
function athlete(opts: { todaySets?: [number, number, number][]; rpeCreep?: number; source?: "default" | "picked" } = {}): Database {
  const prescriptions: unknown[] = [], sets: unknown[] = [], days: unknown[] = [];
  let id = 0;
  for (let d = 56; d >= 1; d -= 3) {
    const date = addDays(today, -d), dayId = `d${d}`;
    days.push({ id: dayId, studentId: "s", date });
    const rx = { id: `rx${d}`, dayId, studentId: "s", exercise: "低槓深蹲", isMain: true, effort: "rpe", targetRpe: 8, reps: 5, sets: 4 };
    prescriptions.push(rx);
    for (const [reps, rpe] of [[3, 7], [5, 8], [5, 8.5], [5, 9], [2, 8], [3, 9.5]] as const) {
      const n = reps + 10 - rpe;
      const kg = Math.round((200 / (1 + n / 40)) / 2.5) * 2.5;
      sets.push({ id: `x${id++}`, prescriptionId: rx.id, studentId: "s", setNo: id, isWorking: true, loadKg: kg, reps, rpe: rpe + (opts.rpeCreep ?? 0) * (56 - d) / 7, at: `${date}T10:00:00Z`, note: "", ...(opts.source ? { rpeSource: opts.source } : {}) });
    }
  }
  if (opts.todaySets) {
    days.push({ id: "dt", studentId: "s", date: today });
    prescriptions.push({ id: "rxt", dayId: "dt", studentId: "s", exercise: "低槓深蹲", isMain: true, effort: "rpe", targetRpe: 8, reps: 3, sets: 3 });
    for (const [kg, reps, rpe] of opts.todaySets) sets.push({ id: `t${id++}`, prescriptionId: "rxt", studentId: "s", setNo: id, isWorking: true, loadKg: kg, reps, rpe, at: `${today}T10:00:00Z`, note: "" });
  }
  return { prescriptions, sets, days, exercises: [], students: [{ id: "s", name: "x" }] } as unknown as Database;
}
const squat = (db: Database) => personalModel(db, "s", today).lifts.find((l) => l.lift === "squat")!;

describe("personalModel：每人一張表", () => {
  it("三項都會回傳，沒資料也有預設表", () => {
    const m = personalModel(athlete(), "s", today);
    expect(m.lifts.map((l) => l.lift)).toEqual(["squat", "bench", "deadlift"]);
    const bench = m.lifts.find((l) => l.lift === "bench")!;
    expect(bench.source).toBe("default");
    expect(bench.grid).toEqual(defaultGrid(LIFT_PRIOR_P5.bench));
    expect(m.defaultLoadStep).toBe(2.5);
  });

  it("只用 RPE 8 以上的組提出修正建議，RPE 7 那欄不動", () => {
    const m = squat(athlete());
    expect(m.suggestions.length).toBeGreaterThan(0);
    expect(m.suggestions.every((s) => s.rpe >= 8)).toBe(true);
    expect(m.suggestedGrid).not.toBeNull();
    // 建議後的表仍然合理：次數越多 % 越低
    const g = m.suggestedGrid!;
    for (let r = 1; r < g.length; r++) for (let c = 0; c < g[r].length; c++) expect(g[r][c]).toBeLessThan(g[r - 1][c]);
  });

  it("沿用預設的 RPE 不拿來學表格", () => {
    const m = squat(athlete({ source: "default" }));
    expect(m.samples).toBe(0);
    expect(m.suggestions).toEqual([]);
  });

  it("教練存過的表會被採用", () => {
    const db = athlete();
    const grid = defaultGrid(0.9);
    (db.students[0] as { rpeTables?: object }).rpeTables = { squat: { grid, updatedAt: "2026-12-01T00:00:00Z" } };
    const m = squat(db);
    expect(m.source).toBe("coach");
    expect(m.grid[4][8]).toBeCloseTo(0.9, 2); // 5 下 @RPE10
  });
});

describe("今日 1RM 與建議重量", () => {
  it("今天記了 RPE 8 以上的組，範圍變窄並往今天的資料靠", () => {
    const base = squat(athlete()).today!;
    const strong = squat(athlete({ todaySets: [[190, 3, 8], [200, 2, 8.5], [205, 2, 9]] })).today!;
    expect(strong.sd).toBeLessThan(base.sd);
    expect(strong.mean).toBeGreaterThan(base.mean);
  });

  it("RPE 7 以下的組不影響今日 1RM", () => {
    const base = squat(athlete()).today!;
    const light = squat(athlete({ todaySets: [[160, 3, 6], [185, 3, 7]] })).today!;
    expect(light.mean).toBe(base.mean);
    expect(light.sets).toEqual([]);
  });

  it("建議重量取到學員的級距", () => {
    const db = athlete();
    (db.students[0] as { loadSteps?: object }).loadSteps = { squat: 5 };
    const m = squat(db);
    expect(m.loadStep).toBe(5);
    const p = prescribeKg(m, 3, 8)!;
    expect(p.kg % 5).toBe(0);
    expect(p.step).toBe(5);
  });

  it("偵測每週 RPE 漂移", () => {
    expect(squat(athlete({ rpeCreep: 0.15 })).rpeDriftPerWeek).toBeGreaterThan(0.05);
  });
});

describe("三項各自的起點表", () => {
  it("預設起點三項不同：臥推同 % 做得多、硬舉做得少", () => {
    const m = personalModel(athlete(), "s", today);
    const by = Object.fromEntries(m.lifts.map((l) => [l.lift, l]));
    expect(by.squat.priorP5).toBe(LIFT_PRIOR_P5.squat);
    expect(by.bench.defaultGrid[4][8]).toBeGreaterThan(by.squat.defaultGrid[4][8]);
    expect(by.deadlift.defaultGrid[4][8]).toBeLessThan(by.squat.defaultGrid[4][8]);
    expect(by.squat.priorSource).toBe("default");
  });

  it("教練調整的起點會被採用，超出範圍的不採用", () => {
    const db = athlete();
    (db.students[0] as { rpePriors?: object }).rpePriors = { deadlift: 0.82, bench: 0.99 };
    const m = personalModel(db, "s", today);
    const dl = m.lifts.find((l) => l.lift === "deadlift")!, b = m.lifts.find((l) => l.lift === "bench")!;
    expect(dl.priorP5).toBe(0.82);
    expect(dl.priorSource).toBe("coach");
    expect(b.priorSource).toBe("default");
  });
});
