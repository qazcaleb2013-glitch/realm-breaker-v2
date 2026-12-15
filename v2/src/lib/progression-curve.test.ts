import { describe, expect, it } from "vitest";
import { buildCurveReport, trendOf } from "./progression-curve";
import type { Database } from "./types";

/** 要排的週：2026-12-14（週一）。被評估的是 12/07 那一週。 */
const PLAN_WEEK = "2026-12-14";

function emptyDb(): Database {
  return { users: [], coaches: [], students: [{ id: "s1", coachId: "c1", name: "學員", active: true, coachNote: "" }], days: [], prescriptions: [], sets: [], adjustments: [], readiness: [], threads: [], cycles: [], videos: [] } as unknown as Database;
}

interface Opts { load: number; reps?: number; rpe: number; target?: number; sets?: number; rxSets?: number; exercise?: string; note?: string; topset?: boolean }

/** 加一堂課：第 1 組是頂組（load×reps @rpe），其餘是回拉組（−10%、RPE −1）。 */
function addSession(db: Database, date: string, o: Opts) {
  const ex = o.exercise ?? "低槓深蹲";
  const id = `day-${date}-${ex}`;
  db.days.push({ id, studentId: "s1", date, title: "", weekNo: 1, isD2: false, studentNote: o.note });
  const rxId = `rx-${id}`;
  db.prescriptions.push({
    id: rxId, dayId: id, studentId: "s1", order: 1, exercise: ex, isMain: true, sets: o.rxSets ?? 3, reps: o.reps ?? 5, targetRpe: o.target ?? 8,
    loadMinKg: 0, loadMaxKg: 0, plannedKg: 0, volumeMode: "anchored", maxExtraSets: 0, note: "", ...(o.topset ? { scheme: "topset", backoffRpe: (o.target ?? 8) - 1 } : {}),
  } as never);
  const n = o.sets ?? 3;
  for (let i = 0; i < n; i += 1) {
    db.sets.push({ id: `set-${id}-${i}`, prescriptionId: rxId, studentId: "s1", setNo: i + 1, isWorking: true, loadKg: i === 0 ? o.load : Math.round(o.load * 0.9), reps: o.reps ?? 5, rpe: i === 0 ? o.rpe : o.rpe - 1, note: "", at: `${date}T02:00:00Z` });
  }
}

const squat = (db: Database) => buildCurveReport(db, "s1", PLAN_WEEK).lifts.find((l) => l.lift === "squat")!;

describe("trendOf", () => {
  it("每週 +2% 的序列估出約 +2%、幾乎沒有波動", () => {
    const fit = trendOf([0, 1, 2, 3].map((x) => ({ x, kg: 100 * 1.02 ** x })));
    expect(fit?.ratePct).toBe(2);
    expect(fit?.noisePct).toBe(0);
  });
});

describe("推進曲線", () => {
  it("穩定推進、頂組在目標 → 在曲線上，沒有教練區間時照個人速率", () => {
    const db = emptyDb();
    ["2026-11-16", "2026-11-23", "2026-11-30", "2026-12-07"].forEach((d, i) => addSession(db, d, { load: 160 + i * 3.75, rpe: 8 }));
    const c = squat(db);
    expect(c.status).toBe("on_track");
    expect(c.trend?.ratePct).toBeGreaterThan(2);
    expect(c.coachRange).toBeNull();
    expect(c.suggestion?.loadKg).toBeGreaterThan(171.25);
    expect(c.responses.some((r) => r.text.includes("吸收良好"))).toBe(true);
  });

  it("頂組低於目標 → 還有空間；有教練區間時取上緣", () => {
    const db = emptyDb();
    db.cycles.push({ id: "c", studentId: "s1", name: "週期", startWeek: "2026-11-02", weeks: 12, progression: { stepRangePct: { squat: [0, 2.5], bench: [0, 2.5], deadlift: [0, 2.5] } } });
    addSession(db, "2026-11-30", { load: 160, rpe: 8 });
    addSession(db, "2026-12-07", { load: 162.5, rpe: 6.5 });
    const c = squat(db);
    expect(c.status).toBe("room");
    expect(c.coachRange).toEqual([0, 2.5]);
    expect(c.suggestion?.ratePct).toBe(2.5);
    expect(c.suggestion?.loadKg).toBe(167.5); // 沒設級距的學員取到 2.5 kg
    expect(c.reasons.join()).toContain("你設的推進區間");
  });

  it("頂組超出目標 → 維持重量；教練區間下限大於 0 時註明", () => {
    const db = emptyDb();
    db.cycles.push({ id: "c", studentId: "s1", name: "週期", startWeek: "2026-11-02", weeks: 12, progression: { stepRangePct: { squat: [1, 2.5], bench: [0, 2.5], deadlift: [0, 2.5] } } });
    addSession(db, "2026-11-30", { load: 160, rpe: 8 });
    addSession(db, "2026-12-07", { load: 167.5, rpe: 9 });
    const c = squat(db);
    expect(c.status).toBe("over");
    expect(c.suggestion?.ratePct).toBe(1);
    expect(c.suggestion?.basis).toContain("下限");
  });

  it("沒有教練區間：超出目標 → 維持重量", () => {
    const db = emptyDb();
    addSession(db, "2026-11-30", { load: 160, rpe: 8 });
    addSession(db, "2026-12-07", { load: 167.5, rpe: 9 });
    expect(squat(db).suggestion).toMatchObject({ ratePct: 0, loadKg: 167.5 });
  });

  it("重量沒加、RPE 卻升 → 疲勞訊號；連 3 週沒上升 → 停滯", () => {
    const a = emptyDb();
    addSession(a, "2026-11-30", { load: 165, rpe: 7.5 });
    addSession(a, "2026-12-07", { load: 165, rpe: 8.5 });
    expect(squat(a).status).toBe("fatigue");
    const b = emptyDb();
    ["2026-11-23", "2026-11-30", "2026-12-07"].forEach((d) => addSession(b, d, { load: 165, rpe: 8 }));
    expect(squat(b).status).toBe("stall");
  });

  it("Top set 課：回拉組用回拉目標 RPE 比，不會被誤判成偏低", () => {
    const db = emptyDb();
    addSession(db, "2026-11-30", { load: 160, rpe: 8, topset: true });
    addSession(db, "2026-12-07", { load: 163.75, rpe: 8, topset: true });
    const w = squat(db).weeks.at(-1)!;
    expect(w.avgRpeGap).toBe(0);
    expect(squat(db).status).toBe("on_track");
  });

  it("反應：沒做完、恢復變差、備註；兩項以上警示時這週穩住，備註只跟著有練這一項的那天", () => {
    const db = emptyDb();
    addSession(db, "2026-11-30", { load: 160, rpe: 8 });
    addSession(db, "2026-12-07", { load: 162.5, rpe: 8, sets: 2, rxSets: 4, note: "膝蓋有點緊" });
    addSession(db, "2026-12-09", { load: 100, rpe: 7, exercise: "臥推", note: "右肩緊" });
    const reading = (date: string, hrv: number) => db.readiness.push({ id: date, studentId: "s1", date, sleepHours: null, hrv, restingHr: null, gripKg: null, steps: null, bodyweightKg: null, soreness: null, stress: null, mood: null });
    ["2026-11-20", "2026-11-25", "2026-12-01"].forEach((d) => reading(d, 60));
    reading("2026-12-08", 50);
    const report = buildCurveReport(db, "s1", PLAN_WEEK);
    const c = report.lifts.find((l) => l.lift === "squat")!;
    const texts = c.responses.map((r) => r.text).join("｜");
    expect(texts).toContain("只完成 2／4 組");
    expect(texts).toContain("膝蓋有點緊");
    expect(texts).not.toContain("右肩");
    expect(report.recovery.map((r) => r.text).join()).toContain("HRV 比前 3 週平均低");
    expect(c.mode.kind).toBe("hold");
    expect(c.suggestion?.ratePct).toBe(0);
    expect(c.suggestion?.basis).toContain("警示");
    // 有教練區間時照舊在區間裡減半
    db.cycles.push({ id: "c", studentId: "s1", name: "週期", startWeek: "2026-11-02", weeks: 12, progression: { stepRangePct: { squat: [0, 2.5], bench: [0, 2.5], deadlift: [0, 2.5] } } });
    const ranged = buildCurveReport(db, "s1", PLAN_WEEK).lifts.find((l) => l.lift === "squat")!;
    expect(ranged.suggestion!.ratePct).toBeGreaterThan(0);
    expect(ranged.suggestion!.ratePct).toBeLessThan(1.25);
    expect(ranged.suggestion?.basis).toContain("減半");
  });

  it("學員拒絕的調整、替代動作與測試組不算；上週沒練就不給建議", () => {
    const db = emptyDb();
    addSession(db, "2026-12-07", { load: 160, rpe: 8 });
    db.adjustments.push({ id: "a", studentId: "s1", dayId: "x", prescriptionId: "rx-day-2026-12-07-低槓深蹲", status: "rejected", createdAt: "", coachReply: "", draft: {} } as never);
    db.sets.push({ id: "t", prescriptionId: "rx-day-2026-12-07-低槓深蹲", studentId: "s1", setNo: 9, isWorking: true, isTest: true, loadKg: 250, reps: 1, rpe: 10, note: "", at: "2026-12-07T05:00:00Z" });
    const c = squat(db);
    expect(c.weeks.at(-1)?.maxKg).toBe(160);
    expect(c.responses.map((r) => r.text).join()).toContain("拒絕了 1 次");
    const empty = emptyDb();
    addSession(empty, "2026-11-30", { load: 160, rpe: 8 });
    expect(squat(empty).status).toBe("no_data");
    expect(squat(empty).suggestion).toBeNull();
  });
});

describe("降組調強度", () => {
  it("上週整體比目標輕兩格 → 預設照舊擴容，另外給降組調強度：用他的 RPE 表換算重量、少組數", () => {
    const db = emptyDb();
    addSession(db, "2026-11-30", { load: 150, rpe: 6.5, sets: 4, rxSets: 4 });
    addSession(db, "2026-12-07", { load: 150, rpe: 6.5, sets: 5, rxSets: 5 });
    // 讓 5 組都是同一個重量、同一個 RPE（太輕鬆）
    db.sets.forEach((set) => { set.loadKg = 150; set.rpe = 6; });
    const c = squat(db);
    expect(c.status).toBe("room");
    expect(c.mode.kind).toBe("volume");
    expect(c.suggestion?.loadKg).toBe(150);
    expect(c.concentrate).toMatchObject({ loadKg: 157.5, sets: { now: 5, to: 4, drop: 1 } });
    expect(c.concentrate?.reasons[1]).toContain("RPE 表換算");
  });

  it("頂組在目標附近就不給", () => {
    const db = emptyDb();
    addSession(db, "2026-11-30", { load: 150, rpe: 8 });
    addSession(db, "2026-12-07", { load: 152.5, rpe: 8 });
    expect(squat(db).concentrate).toBeNull();
  });
});
