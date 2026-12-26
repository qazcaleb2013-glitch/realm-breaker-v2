import { LIFT_LABEL, liftOf, type Lift } from "@/lib/analytics";
import { studentE1rm } from "@/lib/rpe-table";
import { addDays } from "@/lib/dates";
import type { Database, Readiness } from "@/lib/types";
import { byId } from "@/lib/set-index";

/**
 * 學員數據摘要：訓練穩態、恢復、體重。全部是固定規則，數字都能追溯。
 * 只做呈現，不會自動改重量。
 */

// ---------- 訓練穩態 ----------
export type Trend = "rising" | "flat" | "dipping" | "unknown";
export const TREND_LABEL: Record<Trend, string> = {
  rising: "上升", flat: "持平（穩態）", dipping: "下滑", unknown: "資料不足",
};
/** 近 14 天最佳 e1RM 對比前 14 天：≥ +1% 上升、≤ −2% 下滑，其餘持平。 */
export const STEADY_RULE = { windowDays: 14, risePct: 1, dipPct: -2 } as const;

export interface LiftSteady {
  lift: Lift;
  label: string;
  recent: number | null;
  prior: number | null;
  deltaPct: number | null;
  trend: Trend;
  /** 近 14 天的最佳 e1RM 超過之前所有紀錄 */
  isPr: boolean;
}

interface Point { date: string; lift: Lift; est: number }

function liftPoints(db: Database, studentId: string): Point[] {
  const out: Point[] = [];
  const est1rm = studentE1rm(db, studentId);
  const rxById = byId(db.prescriptions);
  const dayById = byId(db.days);
  for (const s of db.sets) {
    if (s.studentId !== studentId || !s.isWorking) continue;
    const rx = rxById.get(s.prescriptionId);
    const day = rx && dayById.get(rx.dayId);
    const lift = rx ? liftOf(rx.exercise) : null;
    if (!rx || !day || !lift) continue;
    const est = est1rm.byLift(lift, s.loadKg, s.reps, s.rpe);
    if (est !== null) out.push({ date: day.date, lift, est });
  }
  return out;
}

const round1 = (n: number) => Math.round(n * 10) / 10;
const maxOf = (xs: number[]) => (xs.length ? Math.max(...xs) : null);

export function steadyState(db: Database, studentId: string, today: string): LiftSteady[] {
  const pts = liftPoints(db, studentId);
  const recentFrom = addDays(today, -(STEADY_RULE.windowDays - 1));
  const priorFrom = addDays(today, -(STEADY_RULE.windowDays * 2 - 1));
  return (["squat", "bench", "deadlift"] as Lift[]).map((lift) => {
    const mine = pts.filter((p) => p.lift === lift && p.date <= today);
    const recent = maxOf(mine.filter((p) => p.date >= recentFrom).map((p) => p.est));
    const prior = maxOf(mine.filter((p) => p.date >= priorFrom && p.date < recentFrom).map((p) => p.est));
    const before = maxOf(mine.filter((p) => p.date < recentFrom).map((p) => p.est));
    let trend: Trend = "unknown";
    let deltaPct: number | null = null;
    if (recent !== null && prior !== null) {
      deltaPct = round1(((recent - prior) / prior) * 100);
      trend = deltaPct >= STEADY_RULE.risePct ? "rising" : deltaPct <= STEADY_RULE.dipPct ? "dipping" : "flat";
    }
    return {
      lift, label: LIFT_LABEL[lift], recent, prior, deltaPct, trend,
      isPr: recent !== null && before !== null && recent > before,
    };
  });
}

// ---------- 恢復 ----------
export type RecoveryFlag = "ok" | "watch" | "unknown";
/** 近 7 天平均對比近 28 天基準。HRV 低於基準 5% 以上、靜態心跳高 3 bpm 以上、睡眠平均少於 7 小時，標示「留意」。 */
export const RECOVERY_RULE = { shortDays: 7, baseDays: 28, hrvDropPct: 5, rhrRiseBpm: 3, sleepMinHours: 7 } as const;

export interface RecoveryMetric {
  key: "hrv" | "restingHr" | "sleepHours" | "steps";
  label: string;
  unit: string;
  avg7: number | null;
  avg28: number | null;
  flag: RecoveryFlag;
  note: string;
}

function avg(rows: Readiness[], key: keyof Readiness): number | null {
  const xs = rows.map((r) => r[key]).filter((v): v is number => typeof v === "number");
  return xs.length ? round1(xs.reduce((a, b) => a + b, 0) / xs.length) : null;
}

export function recovery(rows: Readiness[], today: string): { metrics: RecoveryMetric[]; series: Readiness[] } {
  const base = rows.filter((r) => r.date <= today && r.date >= addDays(today, -(RECOVERY_RULE.baseDays - 1)));
  const short = base.filter((r) => r.date >= addDays(today, -(RECOVERY_RULE.shortDays - 1)));
  const hrv7 = avg(short, "hrv"), hrv28 = avg(base, "hrv");
  const rhr7 = avg(short, "restingHr"), rhr28 = avg(base, "restingHr");
  const sl7 = avg(short, "sleepHours"), sl28 = avg(base, "sleepHours");
  const st7 = avg(short, "steps"), st28 = avg(base, "steps");

  const hrvFlag: RecoveryFlag = hrv7 === null || hrv28 === null ? "unknown"
    : hrv7 < hrv28 * (1 - RECOVERY_RULE.hrvDropPct / 100) ? "watch" : "ok";
  const rhrFlag: RecoveryFlag = rhr7 === null || rhr28 === null ? "unknown"
    : rhr7 >= rhr28 + RECOVERY_RULE.rhrRiseBpm ? "watch" : "ok";
  const slFlag: RecoveryFlag = sl7 === null ? "unknown" : sl7 < RECOVERY_RULE.sleepMinHours ? "watch" : "ok";

  return {
    metrics: [
      { key: "hrv", label: "HRV", unit: "ms", avg7: hrv7, avg28: hrv28, flag: hrvFlag,
        note: hrvFlag === "watch" ? `近 7 天低於 28 天基準 ${RECOVERY_RULE.hrvDropPct}% 以上` : "" },
      { key: "restingHr", label: "靜態心跳", unit: "bpm", avg7: rhr7, avg28: rhr28, flag: rhrFlag,
        note: rhrFlag === "watch" ? `近 7 天比基準高 ${RECOVERY_RULE.rhrRiseBpm} bpm 以上` : "" },
      { key: "sleepHours", label: "睡眠", unit: "小時", avg7: sl7, avg28: sl28, flag: slFlag,
        note: slFlag === "watch" ? `近 7 天平均少於 ${RECOVERY_RULE.sleepMinHours} 小時` : "" },
      // 步數只呈現，不設警示門檻（活動量高低要由教練結合訓練安排判斷）
      { key: "steps", label: "步數", unit: "步", avg7: st7 === null ? null : Math.round(st7), avg28: st28 === null ? null : Math.round(st28), flag: "unknown", note: "" },
    ],
    series: [...base].sort((a, b) => a.date.localeCompare(b.date)),
  };
}

// ---------- 體重 ----------
export interface WeightSummary {
  latest: number | null;
  avg7: number | null;
  /** 4 週前那一週的 7 天平均 */
  avg7FourWeeksAgo: number | null;
  change4w: number | null;
  /** 每週變化佔體重的百分比 */
  weeklyRatePct: number | null;
  target: number | null;
  toTarget: number | null;
  series: { date: string; kg: number }[];
  /** 腰圍（cm）：最新一筆、4 週變化（近 7 天平均 − 4 週前那週平均）、走勢 */
  waist: { latest: number | null; avg7: number | null; change4w: number | null; series: { date: string; cm: number }[] };
  /** 近 7 天的蛋白質／碳水攝取（g，平均每天，只算有填的日子）；蛋白質 g／kg 用 7 天平均體重算 */
  intake: { protein7: number | null; carbs7: number | null; proteinPerKg: number | null; days: number };
}

export function weight(rows: Readiness[], today: string, target: number | null | undefined): WeightSummary {
  const all = rows.filter((r) => r.bodyweightKg !== null && r.date <= today).sort((a, b) => a.date.localeCompare(b.date));
  const inRange = (from: string, to: string) => all.filter((r) => r.date >= from && r.date <= to);
  const a7 = avg(inRange(addDays(today, -6), today), "bodyweightKg");
  const old = avg(inRange(addDays(today, -34), addDays(today, -28)), "bodyweightKg");
  const change = a7 !== null && old !== null ? round1(a7 - old) : null;
  const latest = all.length ? (all[all.length - 1].bodyweightKg as number) : null;
  const t = typeof target === "number" ? target : null;

  const waistAll = rows.filter((r) => typeof r.waistCm === "number" && r.date <= today).sort((a, b) => a.date.localeCompare(b.date));
  const wIn = (from: string, to: string) => waistAll.filter((r) => r.date >= from && r.date <= to);
  const w7 = avg(wIn(addDays(today, -6), today), "waistCm");
  const wOld = avg(wIn(addDays(today, -34), addDays(today, -28)), "waistCm");
  const last7 = rows.filter((r) => r.date >= addDays(today, -6) && r.date <= today);
  const gramsAvg = (key: "proteinG" | "carbsG") => {
    const v = avg(last7, key);
    return v === null ? null : Math.round(v);
  };
  const protein7 = gramsAvg("proteinG");

  return {
    waist: {
      latest: waistAll.length ? (waistAll[waistAll.length - 1].waistCm as number) : null,
      avg7: w7,
      change4w: w7 !== null && wOld !== null ? round1(w7 - wOld) : null,
      series: waistAll.filter((r) => r.date >= addDays(today, -55)).map((r) => ({ date: r.date, cm: r.waistCm as number })),
    },
    intake: {
      protein7, carbs7: gramsAvg("carbsG"),
      proteinPerKg: protein7 !== null && a7 ? round1(protein7 / a7) : null,
      days: last7.filter((r) => typeof r.proteinG === "number" || typeof r.carbsG === "number").length,
    },
    latest, avg7: a7, avg7FourWeeksAgo: old, change4w: change,
    weeklyRatePct: change !== null && old ? round1((change / 4 / old) * 100) : null,
    target: t, toTarget: t !== null && a7 !== null ? round1(a7 - t) : null,
    series: all.filter((r) => r.date >= addDays(today, -55)).map((r) => ({ date: r.date, kg: r.bodyweightKg as number })),
  };
}

export function buildInsights(db: Database, studentId: string, today: string) {
  const rows = db.readiness.filter((r) => r.studentId === studentId);
  const student = db.students.find((s) => s.id === studentId);
  return {
    today,
    steady: steadyState(db, studentId, today),
    recovery: recovery(rows, today),
    weight: weight(rows, today, student?.targetWeightKg),
  };
}
export type Insights = ReturnType<typeof buildInsights>;
