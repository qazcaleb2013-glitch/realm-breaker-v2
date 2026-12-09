import { describe, expect, it } from "vitest";
import { recovery, steadyState, weight } from "./insights";
import type { Database, Readiness } from "./types";

const TODAY = "2026-12-02";
const empty = (): Database => ({ users: [], coaches: [], students: [], days: [], prescriptions: [], sets: [], adjustments: [], readiness: [], threads: [], cycles: [], videos: [] });

function addSquat(db: Database, date: string, kg: number, reps: number, rpe: number) {
  const n = db.days.length;
  db.days.push({ id: `d${n}`, studentId: "s", date, title: "", weekNo: 1, isD2: false });
  db.prescriptions.push({ id: `p${n}`, dayId: `d${n}`, studentId: "s", order: 0, exercise: "背蹲", isMain: true, sets: 1, reps, targetRpe: 8, loadMinKg: 0, loadMaxKg: 300, plannedKg: kg, volumeMode: "anchored", maxExtraSets: 0, note: "" });
  db.sets.push({ id: `s${n}`, prescriptionId: `p${n}`, studentId: "s", setNo: 1, isWorking: true, loadKg: kg, reps, rpe, note: "", at: "" });
}

describe("steadyState", () => {
  it("近 14 天對比前 14 天：上升", () => {
    const db = empty();
    addSquat(db, "2026-11-10", 100, 5, 8); // 前段
    addSquat(db, "2026-11-28", 105, 5, 8); // 近段 +5%
    const sq = steadyState(db, "s", TODAY)[0];
    expect(sq.trend).toBe("rising");
    expect(sq.deltaPct).toBe(5);
    expect(sq.isPr).toBe(true);
  });
  it("變化在 −2%～+1% 之間是持平", () => {
    const db = empty();
    addSquat(db, "2026-11-10", 100, 5, 8);
    addSquat(db, "2026-11-28", 100, 5, 8);
    expect(steadyState(db, "s", TODAY)[0].trend).toBe("flat");
  });
  it("下滑", () => {
    const db = empty();
    addSquat(db, "2026-11-10", 100, 5, 8);
    addSquat(db, "2026-11-28", 95, 5, 8);
    expect(steadyState(db, "s", TODAY)[0].trend).toBe("dipping");
  });
  it("只有一段資料就是資料不足", () => {
    const db = empty();
    addSquat(db, "2026-11-28", 100, 5, 8);
    const r = steadyState(db, "s", TODAY);
    expect(r[0].trend).toBe("unknown");
    expect(r[1].trend).toBe("unknown");
  });
});

const row = (date: string, over: Partial<Readiness>): Readiness => ({
  id: date, studentId: "s", date, sleepHours: null, hrv: null, restingHr: null, gripKg: null, steps: null, bodyweightKg: null, soreness: null, stress: null, mood: null, ...over,
});

describe("recovery", () => {
  it("HRV 近 7 天低於基準 5% 以上要留意", () => {
    const rows = [
      ...["2026-11-06", "2026-11-10", "2026-11-14", "2026-11-18", "2026-11-22"].map((d) => row(d, { hrv: 70 })),
      ...["2026-11-27", "2026-11-29", "2026-12-01"].map((d) => row(d, { hrv: 55 })),
    ];
    const hrv = recovery(rows, TODAY).metrics.find((m) => m.key === "hrv")!;
    expect(hrv.flag).toBe("watch");
  });
  it("睡眠平均少於 7 小時要留意；沒有資料是未知", () => {
    const r = recovery([row("2026-12-01", { sleepHours: 6 })], TODAY).metrics;
    expect(r.find((m) => m.key === "sleepHours")!.flag).toBe("watch");
    expect(r.find((m) => m.key === "restingHr")!.flag).toBe("unknown");
  });
});

describe("weight", () => {
  it("4 週變化、每週速率與目標差距", () => {
    const rows = [row("2026-11-01", { bodyweightKg: 80 }), row("2026-12-01", { bodyweightKg: 78 })];
    const w = weight(rows, TODAY, 76);
    expect(w.change4w).toBe(-2);
    expect(w.weeklyRatePct).toBe(-0.6);
    expect(w.toTarget).toBe(2);
    expect(w.latest).toBe(78);
  });
  it("腰圍變化與近 7 天蛋白質／碳水平均", () => {
    const rows = [
      row("2026-11-01", { bodyweightKg: 80, waistCm: 90 }),
      row("2026-11-30", { bodyweightKg: 78, waistCm: 88, proteinG: 150, carbsG: 250 }),
      row("2026-12-01", { bodyweightKg: 78, waistCm: 88.4, proteinG: 170, carbsG: 300 }),
    ];
    const w = weight(rows, TODAY, null);
    expect(w.waist.latest).toBe(88.4);
    expect(w.waist.change4w).toBe(-1.8);
    expect(w.intake).toMatchObject({ protein7: 160, carbs7: 275, days: 2 });
    expect(w.intake.proteinPerKg).toBe(2.1);
  });
  it("沒有填腰圍和飲食就是空值", () => {
    const w = weight([row("2026-12-01", { bodyweightKg: 78 })], TODAY, null);
    expect(w.waist).toMatchObject({ latest: null, change4w: null });
    expect(w.intake).toMatchObject({ protein7: null, carbs7: null, proteinPerKg: null, days: 0 });
  });
});
