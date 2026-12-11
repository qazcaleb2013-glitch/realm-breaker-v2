import { describe, expect, it } from "vitest";
import { addDays } from "./dates";
import { historyInsights, historyRateFor } from "./history-insights";
import { buildCurveReport } from "./progression-curve";
import type { Database } from "./types";

const emptyDb = (): Database => ({ users: [], coaches: [], students: [{ id: "s1", coachId: "c1", name: "小明", active: true, coachNote: "" }], days: [], prescriptions: [], sets: [], adjustments: [], readiness: [], threads: [], cycles: [], videos: [] }) as unknown as Database;

let n = 0;
/** 一堂課：同一個動作 sets 組 load×reps，rpe 0 = 沒記（舊課表） */
function session(db: Database, o: { id: string; date: string; exercise?: string; load: number; reps: number; sets: number; rpe?: number }) {
  const dayId = `${o.id}-${n++}`;
  db.days.push({ id: dayId, studentId: "s1", date: o.date, title: "", weekNo: 1, isD2: false } as never);
  const rxId = `${dayId}-rx`;
  db.prescriptions.push({ id: rxId, dayId, studentId: "s1", order: 1, exercise: o.exercise ?? "深蹲", isMain: true, sets: o.sets, reps: o.reps, targetRpe: 8, loadMinKg: 0, loadMaxKg: 0, plannedKg: 0, volumeMode: "anchored", maxExtraSets: 0, note: "" } as never);
  for (let i = 0; i < o.sets; i += 1) {
    db.sets.push({ id: `${rxId}-s${i}`, prescriptionId: rxId, studentId: "s1", setNo: i + 1, isWorking: true, loadKg: o.load, reps: o.reps, rpe: o.rpe ?? 0, rpeSource: o.rpe ? "picked" : "default", note: "", at: `${o.date}T02:00:00Z` } as never);
  }
}

/** 舊課表：A、C 週期（每週 3 次、5 組，每週 +2.5kg），中間的 B 週期（每週 1 次、2 組，重量不動、比 A 輕） */
function seeded() {
  const db = emptyDb();
  db.cycles.push({ id: "hist-t-A", studentId: "s1", name: "歷史｜A", startWeek: "2026-01-05", weeks: 4 });
  db.cycles.push({ id: "hist-t-B", studentId: "s1", name: "歷史｜B", startWeek: "2026-03-02", weeks: 4 });
  db.cycles.push({ id: "hist-t-C", studentId: "s1", name: "歷史｜C", startWeek: "2026-05-04", weeks: 4 });
  for (let w = 0; w < 4; w += 1) {
    for (let d = 0; d < 3; d += 1) session(db, { id: "hist-t", date: addDays("2026-01-05", w * 7 + d * 2), load: 100 + w * 2.5, reps: 5, sets: 5 });
    session(db, { id: "hist-t", date: addDays("2026-03-02", w * 7), load: 105, reps: 5, sets: 2 });
    for (let d = 0; d < 3; d += 1) session(db, { id: "hist-t", date: addDays("2026-05-04", w * 7 + d * 2), load: 110 + w * 2.5, reps: 5, sets: 5 });
  }
  session(db, { id: "hist-t", date: "2026-04-10", load: 120, reps: 1, sets: 1 });
  return db;
}

const squat = (db: Database) => historyInsights(db, "s1").lifts.find((l) => l.lift === "squat")!;

describe("historyInsights", () => {
  it("過去紀錄包含舊課表：各次數最重的一組與日期", () => {
    const x = squat(seeded());
    expect(historyInsights(seeded(), "s1").hasHistory).toBe(true);
    const by = Object.fromEntries(x.bests.map((b) => [b.reps, b]));
    expect(by[1]).toMatchObject({ kg: 120, actualReps: 1, date: "2026-04-10", fromHistory: true });
    expect(by[5]).toMatchObject({ kg: 117.5, actualReps: 5, fromHistory: true });
    expect(by[8]).toBeUndefined();
    expect(x.bestE1rm?.fromHistory).toBe(true);
  });

  it("成長曲線按月排、從最早的紀錄接到網站紀錄", () => {
    const db = seeded();
    session(db, { id: "web", date: "2026-12-07", load: 130, reps: 3, sets: 3, rpe: 8 });
    const x = squat(db);
    expect(x.curve.map((p) => p.month)).toEqual(["2026-01", "2026-03", "2026-04", "2026-05", "2026-12"]);
    expect(x.curve[0].fromHistory).toBe(true);
    expect(x.curve.at(-1)!.fromHistory).toBe(false);
    expect(x.latestE1rm).toBe(x.curve.at(-1)!.e1rm);
  });

  it("比較每個週期：找出進步的週期樣子、給排課參考", () => {
    const x = squat(seeded());
    const [a, b, c] = x.blocks;
    expect(a).toMatchObject({ name: "A", fromHistory: true, weeks: 4, sessionsPerWeek: 3, setsPerWeek: 15, topReps: 5, gainPct: null });
    expect(a.ratePct).toBeGreaterThan(1.5);
    expect(b).toMatchObject({ name: "B", sessionsPerWeek: 1, setsPerWeek: 2, prevPeakE1rm: a.peakE1rm });
    expect(b.gainPct).toBeLessThan(0);
    expect(c.name).toBe("C");
    expect(c.gainPct).toBeGreaterThan(1);
    expect(x.productive?.setsPerWeek).toBe(15);
    expect(x.stalled?.setsPerWeek).toBe(2);
    expect(x.advice.some((t) => t.includes("「C」"))).toBe(true);
    expect(x.advice.some((t) => t.includes("量給足"))).toBe(true);
    expect(x.historyRatePct).toBeGreaterThan(0);
  });

  it("只有一個週期時不估歷史推進速率；別的學員看不到", () => {
    const db = seeded();
    db.cycles = db.cycles.filter((c) => c.id === "hist-t-A");
    expect(historyRateFor(db, "s1", "squat")).toBeNull();
    expect(historyInsights(seeded(), "s2").lifts).toEqual([]);
  });
});

describe("推進曲線用他自己過去的 MAV 推進", () => {
  it("同一個重量的組數還沒到他過去換重量的組數 → 擴容，重量不動", () => {
    const db = seeded();
    session(db, { id: "web", date: "2026-12-07", exercise: "低槓深蹲", load: 140, reps: 5, sets: 3, rpe: 8 });
    const c = buildCurveReport(db, "s1", "2026-12-14").lifts.find((l) => l.lift === "squat")!;
    expect(c.status).toBe("on_track");
    expect(c.profile.basedOn).toBe("history");
    expect(c.profile.mav).toEqual({ start: 5, ceiling: 5 });
    expect(c.mode.kind).toBe("volume");
    expect(c.mode.sets).toEqual({ now: 3, min: 3, max: 5 });
    expect(c.suggestion).toMatchObject({ ratePct: 0, loadKg: 140 });
  });
  it("組數到了他過去換重量的組數 → 換重量，幅度用他過去換重量的典型幅度，組數回到起點", () => {
    const db = seeded();
    session(db, { id: "web", date: "2026-12-07", exercise: "低槓深蹲", load: 140, reps: 5, sets: 5, rpe: 8 });
    const c = buildCurveReport(db, "s1", "2026-12-14").lifts.find((l) => l.lift === "squat")!;
    expect(c.mode.kind).toBe("intensity");
    expect(c.mode.ratePct).toBe(c.profile.weightStep!.typical);
    expect(c.profile.weightStep!.typical).toBeGreaterThan(2);
    expect(c.profile.weightStep!.typical).toBeLessThan(2.5);
    expect(c.mode.sets).toMatchObject({ min: 5, max: 5 });
    expect(c.suggestion!.loadKg).toBeGreaterThan(140);
  });
  it("沒有舊課表：照錨定 RPE 擴容，什麼時候換重量由教練決定，不套一般人的數字", () => {
    const db = emptyDb();
    session(db, { id: "web", date: "2026-12-07", exercise: "低槓深蹲", load: 140, reps: 5, sets: 3, rpe: 8 });
    const c = buildCurveReport(db, "s1", "2026-12-14").lifts.find((l) => l.lift === "squat")!;
    expect(c.profile.basedOn).toBe("none");
    expect(c.mode.kind).toBe("volume");
    expect(c.mode.sets).toEqual({ now: 3, min: 3, max: null });
    expect(c.suggestion).toMatchObject({ ratePct: 0, loadKg: 140 });
    expect(c.suggestion?.basis).toContain("由你決定");
  });
});
