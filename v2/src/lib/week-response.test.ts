import { describe, expect, it } from "vitest";
import { dayIntensity, responseWeekFor, sameDayLastWeek, weekResponse } from "./week-response";
import type { Database, Prescription, Readiness, SetLog } from "./types";

const db = (): Database => ({
  users: [], coaches: [], students: [{ id: "s", coachId: "c", name: "維軒", active: true, coachNote: "" }],
  days: [
    // 上週：週一、週四；這週：週二、週五（日期不同，但都是第 1、第 2 個練習日）
    { id: "p1", studentId: "s", date: "2026-12-07", title: "", weekNo: 1, isD2: false },
    { id: "p2", studentId: "s", date: "2026-12-10", title: "", weekNo: 1, isD2: false },
    { id: "n1", studentId: "s", date: "2026-12-15", title: "", weekNo: 2, isD2: false },
    { id: "n2", studentId: "s", date: "2026-12-18", title: "", weekNo: 2, isD2: false },
  ],
  prescriptions: [], sets: [], adjustments: [], readiness: [], threads: [], cycles: [], videos: [],
});
const rx = (id: string, dayId: string, exercise: string, extra: Partial<Prescription> = {}): Prescription => ({
  id, dayId, studentId: "s", order: 0, exercise, isMain: true, sets: 3, reps: 5, targetRpe: 8,
  loadMinKg: 0, loadMaxKg: 0, plannedKg: 0, volumeMode: "anchored", maxExtraSets: 0, note: "", ...extra,
});
const set = (rxId: string, n: number, kg: number, reps: number, rpe: number, extra: Partial<SetLog> = {}): SetLog => ({
  id: `${rxId}-${n}`, prescriptionId: rxId, studentId: "s", setNo: n, isWorking: true, loadKg: kg, reps, rpe, rpeSource: "picked", note: "", at: "", ...extra,
});
const rd = (date: string, v: Partial<Readiness>): Readiness => ({
  id: date, studentId: "s", date, sleepHours: null, hrv: null, restingHr: null, gripKg: null, steps: null, bodyweightKg: null, soreness: null, stress: null, mood: null, ...v,
});

describe("dayIntensity", () => {
  it("平均、頂組、RPE 偏差只算學員自己點的 RPE；MRS 不算偏差", () => {
    const d = db();
    d.prescriptions.push(rx("a", "p1", "低槓深蹲"), rx("m", "p1", "腿推", { isMain: false, effort: "mrs", targetRpe: 10 }));
    d.sets.push(
      set("a", 1, 150, 5, 8.5), set("a", 2, 140, 5, 8), set("a", 3, 140, 5, 8, { rpeSource: "default" }),
      set("a", 0, 100, 5, 5, { isWorking: false }),
      set("m", 1, 200, 12, 0),
    );
    const x = dayIntensity(d, "s", "p1");
    const sq = x.get("低槓深蹲")!;
    expect(sq.sets).toBe(3);
    expect(sq.avgKg).toBe(143.3);
    expect(sq.top).toEqual({ kg: 150, reps: 5, rpe: 8.5, targetRpe: 8 });
    expect(sq.rpeGap).toBe(0.3); // (0.5 + 0) / 2，沿用預設的那組不算
    expect(sq.e1rm).toBeGreaterThan(150);
    const lp = x.get("腿推")!;
    expect(lp.rpeGap).toBeNull();
    expect(lp.e1rm).toBeNull();
  });
});

describe("sameDayLastWeek", () => {
  it("這週第 n 個練習日對上週第 n 個練習日", () => {
    const d = db();
    d.prescriptions.push(rx("a", "p1", "低槓深蹲"), rx("b", "p2", "臥推"));
    d.sets.push(set("a", 1, 150, 5, 8), set("b", 1, 100, 5, 8));
    const m = sameDayLastWeek(d, "s", "2026-12-14");
    expect(m["2026-12-15"].date).toBe("2026-12-07");
    expect(m["2026-12-15"].items["低槓深蹲"].top.kg).toBe(150);
    expect(m["2026-12-18"].date).toBe("2026-12-10");
    expect(m["2026-12-18"].items["臥推"].top.kg).toBe(100);
    expect(m["2026-12-15"].dayNo).toBe(1);
    expect(m["2026-12-15"].planned).toEqual(["低槓深蹲"]);
  });
});

describe("responseWeekFor", () => {
  it("排未來的週看這週；看這週或以前看那週", () => {
    expect(responseWeekFor("2026-12-21", "2026-12-18")).toBe("2026-12-14");
    expect(responseWeekFor("2026-12-14", "2026-12-18")).toBe("2026-12-14");
    expect(responseWeekFor("2026-11-30", "2026-12-18")).toBe("2026-11-30");
  });
});

describe("weekResponse 恢復", () => {
  it("靜態心跳高 3 bpm 以上、HRV 低 7% 以上標警示，附前 3 週平均", () => {
    const d = db();
    for (const date of ["2026-11-24", "2026-12-01", "2026-12-08"]) d.readiness.push(rd(date, { restingHr: 55, hrv: 70, sleepHours: 7.5, soreness: 2 }));
    d.readiness.push(rd("2026-12-15", { restingHr: 59, hrv: 62, sleepHours: 7.4, soreness: 2 }), rd("2026-12-16", { restingHr: 58, hrv: 64 }));
    const r = weekResponse(d, "s", "2026-12-14", "2026-12-18");
    expect(r.inProgress).toBe(true);
    const by = Object.fromEntries(r.recovery.map((m) => [m.key, m]));
    expect(by.restingHr).toMatchObject({ now: 58.5, base: 55, diff: 3.5, tone: "warn", days: 2 });
    expect(by.hrv).toMatchObject({ now: 63, base: 70, diff: -10, tone: "warn" });
    expect(by.sleepHours.tone).toBe("good");
    expect(by.soreness.tone).toBe("good");
  });

  it("這週沒填就沒有恢復項目", () => {
    expect(weekResponse(db(), "s", "2026-12-14", "2026-12-18").recovery).toEqual([]);
  });
});
