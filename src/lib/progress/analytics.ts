import { isoWeekStart } from "@/lib/date-utils";
import type { Database, LiftBaseline, MainLift, Phase } from "@/lib/domain";
import { PHASE_LABEL } from "@/lib/labels";

export const MAIN_LIFTS: MainLift[] = ["squat", "bench", "deadlift"];

export const LIFT_LABEL: Record<MainLift, string> = {
  squat: "蹲舉",
  bench: "臥推",
  deadlift: "硬舉",
};

const ALIASES: Record<MainLift, string[]> = {
  squat: ["背蹲", "蹲舉", "高槓背蹲", "低槓背蹲", "深蹲", "低槓深蹲", "低槓蹲", "低背槓深蹲", "高槓深蹲", "安全槓深蹲"],
  bench: ["槓鈴臥推", "臥推", "賽推", "競賽臥推"],
  deadlift: ["硬舉", "傳統硬舉", "相撲硬舉", "相撲", "赤字傳統硬舉", "赤字硬舉", "暫停相撲硬舉", "暫停硬舉"],
};

/** 只認三大項本體；羅馬尼亞硬舉等變化式不算。 */
export function mainLiftOf(exercise: string): MainLift | null {
  const name = exercise.trim();
  for (const lift of MAIN_LIFTS) {
    if (ALIASES[lift].includes(name)) return lift;
  }
  return null;
}

/**
 * e1RM：Epley 公式，並把 RPE 換成保留次數（RIR = 10 − RPE）加進次數，再乘 0.95 修正（Epley 在低 RPE 時偏高）。
 * e1RM = 重量 × (1 + (次數 + RIR) / 30) × 0.95。單次 RPE 10 即為重量本身。
 * 超過 12 次或缺 RPE 時精度很差，回傳 null。
 */
/** 教練設定的 e1RM 修正係數 */
export const E1RM_CORRECTION = 0.95;

export function estimateE1rm(loadKg: number, reps: number, rpe?: number | null): number | null {
  if (!(loadKg > 0) || !(reps >= 1) || reps > 12) return null;
  const rir = typeof rpe === "number" && rpe >= 5 && rpe <= 10 ? 10 - rpe : 0;
  const total = reps + rir;
  if (total <= 1) return loadKg;
  return Math.round(loadKg * (1 + total / 30) * E1RM_CORRECTION * 10) / 10;
}

export interface FlatSet {
  date: string;
  dayId: string;
  phase: Phase;
  weekNo: number;
  blockName: string;
  exercise: string;
  lift: MainLift | null;
  loadKg: number;
  reps: number;
  rpe: number;
  isWorkingSet: boolean;
}

export function flattenSets(db: Database, studentId: string): FlatSet[] {
  const days = new Map(db.days.filter((d) => d.studentId === studentId).map((d) => [d.id, d]));
  const rx = new Map(db.prescriptions.map((p) => [p.id, p]));
  const out: FlatSet[] = [];
  for (const set of db.setLogs) {
    if (set.studentId !== studentId) continue;
    const p = rx.get(set.prescriptionId);
    const day = p ? days.get(p.dayId) : undefined;
    if (!p || !day) continue;
    out.push({
      date: day.date,
      dayId: day.id,
      phase: day.phase,
      weekNo: day.weekNo,
      blockName: day.blockName,
      exercise: p.exercise,
      lift: mainLiftOf(p.exercise),
      loadKg: set.loadKg,
      reps: set.reps,
      rpe: set.rpe,
      isWorkingSet: set.isWorkingSet,
    });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

export interface WeeklyVolume {
  weekStart: string;
  tonnageKg: number;
  workingSets: number;
  /** 正式組 RPE ≥ 7 */
  hardSets: number;
  sessions: number;
}

/** 每 ISO 週：正式組噸位（重量 × 次數）、正式組數、硬組數、課數。 */
export function weeklyVolume(sets: FlatSet[]): WeeklyVolume[] {
  const map = new Map<string, WeeklyVolume & { days: Set<string> }>();
  for (const set of sets) {
    if (!set.isWorkingSet) continue;
    const key = isoWeekStart(set.date);
    const row =
      map.get(key) ??
      { weekStart: key, tonnageKg: 0, workingSets: 0, hardSets: 0, sessions: 0, days: new Set<string>() };
    row.tonnageKg += set.loadKg * set.reps;
    row.workingSets += 1;
    if (set.rpe >= 7) row.hardSets += 1;
    row.days.add(set.dayId);
    map.set(key, row);
  }
  return [...map.values()]
    .sort((a, b) => a.weekStart.localeCompare(b.weekStart))
    .map(({ days, ...row }) => ({ ...row, tonnageKg: Math.round(row.tonnageKg), sessions: days.size }));
}

export interface SessionLoad {
  date: string;
  tonnageKg: number;
  avgRpe: number | null;
  phase: Phase;
}

export function sessionLoads(sets: FlatSet[]): SessionLoad[] {
  const map = new Map<string, { date: string; phase: Phase; t: number; r: number; n: number }>();
  for (const set of sets) {
    if (!set.isWorkingSet) continue;
    const row = map.get(set.dayId) ?? { date: set.date, phase: set.phase, t: 0, r: 0, n: 0 };
    row.t += set.loadKg * set.reps;
    // 匯入舊紀錄可能沒有 RPE（存成 0），不列入平均
    if (set.rpe > 0) {
      row.r += set.rpe;
      row.n += 1;
    }
    map.set(set.dayId, row);
  }
  return [...map.values()]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((row) => ({
      date: row.date,
      phase: row.phase,
      tonnageKg: Math.round(row.t),
      avgRpe: row.n ? Math.round((row.r / row.n) * 10) / 10 : null,
    }));
}

export type LiftNumbers = Record<MainLift, number | null>;

export interface WeeklyE1rm extends LiftNumbers {
  weekStart: string;
}

/** 每週每項最佳 e1RM（只看正式組）。 */
export function weeklyBestE1rm(sets: FlatSet[]): WeeklyE1rm[] {
  const map = new Map<string, WeeklyE1rm>();
  for (const set of sets) {
    if (!set.isWorkingSet || !set.lift) continue;
    const e = estimateE1rm(set.loadKg, set.reps, set.rpe);
    if (e === null) continue;
    const key = isoWeekStart(set.date);
    const row = map.get(key) ?? { weekStart: key, squat: null, bench: null, deadlift: null };
    row[set.lift] = Math.max(row[set.lift] ?? 0, e);
    map.set(key, row);
  }
  return [...map.values()].sort((a, b) => a.weekStart.localeCompare(b.weekStart));
}

export interface PhaseScore {
  key: string;
  phase: Phase;
  phaseLabel: string;
  blockName: string;
  from: string;
  to: string;
  weeks: number;
  bestE1rm: LiftNumbers;
  /** 最重正式組（重量 × 次數） */
  topSet: Record<MainLift, { loadKg: number; reps: number } | null>;
  total: number | null;
}

/** 依連續的區塊＋時期分段，取各期最佳 e1RM 與最重正式組。 */
export function phaseScores(sets: FlatSet[]): PhaseScore[] {
  const out: PhaseScore[] = [];
  const weeksSeen = new Map<string, Set<number>>();
  for (const set of sets) {
    const key = `${set.blockName}|${set.phase}`;
    let row = out[out.length - 1];
    if (!row || row.key !== key) {
      row = {
        key,
        phase: set.phase,
        phaseLabel: PHASE_LABEL[set.phase],
        blockName: set.blockName,
        from: set.date,
        to: set.date,
        weeks: 0,
        bestE1rm: { squat: null, bench: null, deadlift: null },
        topSet: { squat: null, bench: null, deadlift: null },
        total: null,
      };
      out.push(row);
      weeksSeen.set(`${out.length}`, new Set());
    }
    row.to = set.date;
    weeksSeen.get(`${out.length}`)!.add(set.weekNo);
    row.weeks = weeksSeen.get(`${out.length}`)!.size;
    if (!set.isWorkingSet || !set.lift) continue;
    const e = estimateE1rm(set.loadKg, set.reps, set.rpe);
    if (e !== null) row.bestE1rm[set.lift] = Math.max(row.bestE1rm[set.lift] ?? 0, e);
    const top = row.topSet[set.lift];
    if (!top || set.loadKg > top.loadKg || (set.loadKg === top.loadKg && set.reps > top.reps)) {
      row.topSet[set.lift] = { loadKg: set.loadKg, reps: set.reps };
    }
  }
  for (const row of out) row.total = sumTotal(row.bestE1rm);
  return out;
}

export function sumTotal(values: LiftNumbers): number | null {
  if (MAIN_LIFTS.some((lift) => values[lift] === null)) return null;
  return Math.round(MAIN_LIFTS.reduce((s, lift) => s + (values[lift] ?? 0), 0) * 10) / 10;
}

export type Trend = "rising" | "flat" | "dipping" | "unknown";

export interface LiftTrend {
  lift: MainLift;
  label: string;
  trend: Trend;
  recentBest: number | null;
  priorBest: number | null;
  changePct: number | null;
  allTimeBest: number | null;
  isPr: boolean;
}

export interface SteadyStateAssessment {
  phase: Phase;
  phaseLabel: string;
  weekInPhase: number;
  typicalMaxWeeks: number;
  weeksLeft: number;
  lifts: LiftTrend[];
  status: string;
  detail: string;
}

export const TREND_LABEL: Record<Trend, string> = {
  rising: "上升",
  flat: "持平",
  dipping: "下滑",
  unknown: "資料不足",
};

/**
 * 力量穩態評估（純函式）：
 * 近 2 週最佳 e1RM 對比前 2 週最佳。≥ +1% 上升、≤ −2% 下滑，其餘持平。
 * PR：近 2 週最佳 > 更早所有紀錄與初始成績。
 */
export function assessSteadyState({
  weekly,
  baselines,
  phase,
  weekInPhase,
  window = 2,
}: {
  weekly: WeeklyE1rm[];
  baselines: LiftBaseline[];
  phase: Phase;
  weekInPhase: number;
  window?: number;
}): SteadyStateAssessment {
  const typicalMaxWeeks = phase === "base_strength" ? 12 : 6;
  const recent = weekly.slice(-window);
  const prior = weekly.slice(-window * 2, -window);
  const older = weekly.slice(0, -window);

  const lifts: LiftTrend[] = MAIN_LIFTS.map((lift) => {
    const best = (rows: WeeklyE1rm[]) => {
      const values = rows.map((r) => r[lift]).filter((v): v is number => v !== null);
      return values.length ? Math.max(...values) : null;
    };
    const recentBest = best(recent);
    const priorBest = best(prior);
    const baseline = baselines.find((b) => b.lift === lift)?.kg ?? null;
    const olderBest = [best(older), baseline].filter((v): v is number => v !== null);
    const previousMax = olderBest.length ? Math.max(...olderBest) : null;
    let trend: Trend = "unknown";
    let changePct: number | null = null;
    if (recentBest !== null && priorBest !== null) {
      changePct = Math.round(((recentBest - priorBest) / priorBest) * 1000) / 10;
      trend = changePct >= 1 ? "rising" : changePct <= -2 ? "dipping" : "flat";
    }
    const allValues = [recentBest, previousMax].filter((v): v is number => v !== null);
    return {
      lift,
      label: LIFT_LABEL[lift],
      trend,
      recentBest,
      priorBest,
      changePct,
      allTimeBest: allValues.length ? Math.max(...allValues) : null,
      isPr: recentBest !== null && (previousMax === null || recentBest > previousMax),
    };
  });

  const prLifts = lifts.filter((l) => l.isPr).map((l) => l.label);
  const dipping = lifts.filter((l) => l.trend === "dipping").map((l) => l.label);
  const weeksLeft = Math.max(0, typicalMaxWeeks - weekInPhase);
  const prefix = phase === "base_strength" ? "穩態中" : PHASE_LABEL[phase];

  let status: string;
  if (lifts.every((l) => l.trend === "unknown")) status = `${prefix} · 紀錄還不夠判斷`;
  else if (dipping.length) status = `${prefix} · ${dipping.join("、")} e1RM 下滑，留意疲勞`;
  else if (prLifts.length) status = `${prefix} · ${prLifts.join("、")}仍在破 PR`;
  else status = `${prefix} · 三項持平，可能接近平台`;

  const detail =
    phase === "base_strength"
      ? `基礎力量穩態第 ${weekInPhase} 週。PR 持續就延續循環，通常不超過 ${typicalMaxWeeks} 週（還剩約 ${weeksLeft} 週）。`
      : `${PHASE_LABEL[phase]}第 ${weekInPhase} 週。`;

  return {
    phase,
    phaseLabel: PHASE_LABEL[phase],
    weekInPhase,
    typicalMaxWeeks,
    weeksLeft,
    lifts,
    status,
    detail,
  };
}
