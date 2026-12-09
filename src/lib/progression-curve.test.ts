import { describe, expect, it } from "vitest";
import type { Database } from "@/lib/domain";
import { buildCurveReport, trendOf } from "@/lib/progression-curve";

/** 要排的週：2026-12-14（週一）。被評估的是 12/07 那一週。 */
const PLAN_WEEK = "2026-12-14";

function emptyDb(): Database {
  return { users: [], students: [], coaches: [], days: [], prescriptions: [], setLogs: [], readiness: [], decisions: [], notifications: [] };
}

/** 加一堂深蹲：sets 組 load×reps @rpe，目標 RPE target，處方 rxSets 組。 */
function addSession(
  db: Database,
  date: string,
  opts: { load: number; reps?: number; rpe: number; target?: number; sets?: number; rxSets?: number; exercise?: string; note?: string },
) {
  const id = `day-${date}-${opts.exercise ?? "sq"}`;
  db.days.push({
    id, studentId: "s1", coachId: "c1", date, blockName: "b", phase: "base_strength", weekNo: 1, dayNo: 1, isD2Day: false, earlyStopAcceptedIds: [],
    studentNote: opts.note,
  });
  const rxId = `rx-${id}`;
  db.prescriptions.push({
    id: rxId, dayId: id, studentId: "s1", exercise: opts.exercise ?? "低槓深蹲", cue: "", order: 1, isMainLift: true, defaultSets: opts.rxSets ?? 3,
    reps: opts.reps ?? 5, loadRangeMinKg: 0, loadRangeMaxKg: 0, maxExtraSets: 0, volumeMode: "anchored", scheme: "standard",
    targetRpe: opts.target ?? 8, plannedLoadKg: 0, previousLoadKg: null,
  });
  const n = opts.sets ?? 3;
  for (let i = 0; i < n; i += 1) {
    db.setLogs.push({
      id: `set-${id}-${i}`, prescriptionId: rxId, studentId: "s1", setNo: i + 1, isWorkingSet: true,
      // 第一組是頂組，後面是降組（−10%）
      loadKg: i === 0 ? opts.load : Math.round(opts.load * 0.9), reps: opts.reps ?? 5, rpe: i === 0 ? opts.rpe : opts.rpe - 1,
      qualityOk: null, note: "", completedAt: `${date}T01:00:00Z`,
    });
  }
}

const squat = (db: Database) => buildCurveReport(db, "s1", PLAN_WEEK).lifts.find((lift) => lift.lift === "squat")!;

describe("trendOf", () => {
  it("每週 +2% 的序列估出約 +2%、幾乎沒有波動", () => {
    const fit = trendOf([0, 1, 2, 3].map((x) => ({ x, kg: 100 * 1.02 ** x })));
    expect(fit?.ratePct).toBe(2);
    expect(fit?.noisePct).toBe(0);
  });
});

describe("推進曲線", () => {
  it("穩定推進、頂組在目標 → 在曲線上，下週照個人速率", () => {
    const db = emptyDb();
    ["2026-11-16", "2026-11-23", "2026-11-30", "2026-12-07"].forEach((date, i) => addSession(db, date, { load: 160 + i * 3.75, rpe: 8 }));
    const curve = squat(db);
    expect(curve.status).toBe("on_track");
    expect(curve.trend?.ratePct).toBeGreaterThan(2);
    expect(curve.suggestion?.ratePct).toBe(curve.trend?.ratePct);
    expect(curve.suggestion?.loadKg).toBeGreaterThan(171.25);
    expect(curve.responses.some((item) => item.text.includes("吸收良好"))).toBe(true);
  });

  it("頂組低於目標 → 還有空間，推進加大（有上限）", () => {
    const db = emptyDb();
    addSession(db, "2026-11-30", { load: 160, rpe: 8 });
    addSession(db, "2026-12-07", { load: 162.5, rpe: 6.5 });
    const curve = squat(db);
    expect(curve.status).toBe("room");
    expect(curve.suggestion?.ratePct).toBe(3.8);
  });

  it("頂組超出目標 → 維持重量", () => {
    const db = emptyDb();
    addSession(db, "2026-11-30", { load: 160, rpe: 8 });
    addSession(db, "2026-12-07", { load: 167.5, rpe: 9 });
    const curve = squat(db);
    expect(curve.status).toBe("over");
    expect(curve.suggestion).toMatchObject({ ratePct: 0, loadKg: 167.5 });
  });

  it("重量沒加、RPE 卻升 → 疲勞訊號", () => {
    const db = emptyDb();
    addSession(db, "2026-11-30", { load: 165, rpe: 7.5 });
    addSession(db, "2026-12-07", { load: 165, rpe: 8.5, target: 8 });
    expect(squat(db).status).toBe("fatigue");
  });

  it("連 3 週沒上升 → 停滯", () => {
    const db = emptyDb();
    ["2026-11-23", "2026-11-30", "2026-12-07"].forEach((date) => addSession(db, date, { load: 165, rpe: 8 }));
    expect(squat(db).status).toBe("stall");
  });

  it("反應：沒做完、恢復變差、備註；兩項以上警示時推進減半", () => {
    const db = emptyDb();
    addSession(db, "2026-11-30", { load: 160, rpe: 8 });
    addSession(db, "2026-12-07", { load: 162.5, rpe: 8, sets: 2, rxSets: 4, note: "膝蓋有點緊" });
    const reading = (date: string, hrvMs: number) =>
      db.readiness.push({ id: date, studentId: "s1", date, hrvMs, restingHrBpm: 0, bodyweightKg: 0, sleepHours: 0, waistCm: 0, gripKg: 0, note: "" });
    ["2026-11-20", "2026-11-25", "2026-12-01"].forEach((date) => reading(date, 60));
    reading("2026-12-08", 50);
    const report = buildCurveReport(db, "s1", PLAN_WEEK);
    const curve = squat(db);
    const texts = curve.responses.map((item) => item.text).join("｜");
    expect(texts).toContain("只完成 2／4 組");
    expect(report.recovery.map((item) => item.text).join()).toContain("HRV 比前 3 週平均低");
    expect(texts).toContain("膝蓋有點緊");
    expect(curve.suggestion?.ratePct).toBe(1.3);
    expect(curve.suggestion?.basis).toContain("減半");
  });

  it("只追蹤最常做的動作名稱；次數改變會註明；上週沒練就不給建議", () => {
    const db = emptyDb();
    addSession(db, "2026-11-30", { load: 160, rpe: 8 });
    addSession(db, "2026-12-07", { load: 170, reps: 3, rpe: 8 });
    addSession(db, "2026-12-08", { load: 120, rpe: 7, sets: 1, exercise: "暫停蹲" });
    const curve = squat(db);
    expect(curve.exercise).toBe("低槓深蹲");
    expect(curve.reasons.join()).toContain("次數不同");
    // 備註只跟著有練這一項的那天
    addSession(db, "2026-12-09", { load: 100, rpe: 7, exercise: "臥推", note: "右肩緊" });
    expect(squat(db).responses.map((item) => item.text).join()).not.toContain("右肩");

    const empty = emptyDb();
    addSession(empty, "2026-11-30", { load: 160, rpe: 8 });
    expect(squat(empty).status).toBe("no_data");
    expect(squat(empty).suggestion).toBeNull();
  });
});
