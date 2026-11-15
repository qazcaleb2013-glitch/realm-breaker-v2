/**
 * 教練端的完整數據評估：把一位學員的出席、強度、成績、訓練量、恢復整理成一份報告，
 * 並用固定規則產生「發現」。純函式、可解釋，不靠模型判斷。
 */
import { dayComplete } from "@/lib/coach/dashboard";
import { average } from "@/lib/coach/status";
import { addDays, isoWeekStart } from "@/lib/date-utils";
import { unansweredCount } from "@/lib/discussion";
import type { Database, MainLift } from "@/lib/domain";
import {
  LIFT_LABEL,
  MAIN_LIFTS,
  flattenSets,
  weeklyBestE1rm,
  type FlatSet,
} from "@/lib/progress/analytics";

export const EVAL_THRESHOLDS = {
  /** 評估回看幾週 */
  weeks: 8,
  /** 出席率（近 4 週） */
  adherenceAlert: 0.7,
  adherenceWatch: 0.85,
  /** RPE 與目標的平均差（近 2 週） */
  rpeHighAlert: 1,
  rpeHighWatch: 0.5,
  rpeLowWatch: -1,
  /** e1RM 比近 8 週最佳低多少算退步 */
  e1rmDropAlert: 0.05,
  /** 近幾週都沒有超過先前最佳算停滯 */
  stallWeeks: 3,
  /** 週噸位比上週高多少算突增 */
  tonnageJump: 0.3,
  /** HRV 7 天平均比 28 天基準低多少 */
  hrvDrop: 0.1,
  sleepLowHours: 6.5,
} as const;

export type FindingLevel = "alert" | "watch" | "good";

export interface Finding {
  level: FindingLevel;
  title: string;
  detail: string;
}

export interface EvalWeek {
  weekStart: string;
  planned: number;
  done: number;
  setsPlanned: number;
  setsDone: number;
  rpeBias: number | null;
  tonnageKg: number;
}

export interface EvalLift {
  lift: MainLift;
  label: string;
  e1rmKg: number | null;
  /** 近 8 週內最佳 e1RM */
  bestE1rmKg: number | null;
  /** 最新一週相對 8 週前（或最早一週）的差 */
  deltaKg: number | null;
  samples: number;
  topSet: { loadKg: number; reps: number; date: string } | null;
}

export interface EvalRecovery {
  hrv7: number | null;
  hrvBase: number | null;
  sleep7: number | null;
  weightChangePct: number | null;
  entries: number;
}

export interface StudentEvaluation {
  studentId: string;
  today: string;
  weeks: EvalWeek[];
  adherence: { recentPct: number | null; recentPlanned: number; recentDone: number };
  lifts: EvalLift[];
  recovery: EvalRecovery;
  findings: Finding[];
}

const round1 = (value: number) => Math.round(value * 10) / 10;
const pct = (value: number) => Math.round(value * 100);

function positive(value: number | undefined | null): number | null {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : null;
}

function weekRows(db: Database, studentId: string, today: string): EvalWeek[] {
  const thisWeek = isoWeekStart(today);
  const starts = Array.from({ length: EVAL_THRESHOLDS.weeks }, (_, index) => addDays(thisWeek, (index - (EVAL_THRESHOLDS.weeks - 1)) * 7));
  return starts.map((weekStart) => {
    const weekEnd = addDays(weekStart, 6);
    // 只算已經到期（今天以前）的課，還沒到的不算缺課。
    const days = db.days.filter((day) => day.studentId === studentId && day.date >= weekStart && day.date <= weekEnd && day.date <= today);
    let setsPlanned = 0;
    let setsDone = 0;
    const pairs: { rpe: number; target: number }[] = [];
    let tonnage = 0;
    for (const day of days) {
      for (const prescription of db.prescriptions.filter((item) => item.dayId === day.id)) {
        setsPlanned += prescription.defaultSets;
        for (const set of db.setLogs.filter((item) => item.prescriptionId === prescription.id && item.isWorkingSet)) {
          setsDone += 1;
          tonnage += set.loadKg * set.reps;
          if (set.rpe > 0) pairs.push({ rpe: set.rpe, target: prescription.targetRpe });
        }
      }
    }
    return {
      weekStart,
      planned: days.length,
      done: days.filter((day) => dayComplete(db, day)).length,
      setsPlanned,
      setsDone,
      rpeBias: pairs.length ? round1(pairs.reduce((sum, pair) => sum + (pair.rpe - pair.target), 0) / pairs.length) : null,
      tonnageKg: Math.round(tonnage),
    };
  });
}

function liftRows(sets: FlatSet[], today: string): EvalLift[] {
  const from = addDays(isoWeekStart(today), -7 * (EVAL_THRESHOLDS.weeks - 1));
  const window = sets.filter((set) => set.date >= from && set.date <= today);
  const weekly = weeklyBestE1rm(window);
  return MAIN_LIFTS.map((lift) => {
    const series = weekly.map((week) => week[lift]).filter((value): value is number => value != null);
    const heavy = window
      .filter((set) => set.isWorkingSet && set.lift === lift && set.loadKg > 0)
      .sort((a, b) => b.loadKg - a.loadKg || b.reps - a.reps)[0];
    return {
      lift,
      label: LIFT_LABEL[lift],
      e1rmKg: series.length ? series[series.length - 1] : null,
      bestE1rmKg: series.length ? Math.max(...series) : null,
      deltaKg: series.length >= 2 ? round1(series[series.length - 1] - series[0]) : null,
      samples: series.length,
      topSet: heavy ? { loadKg: heavy.loadKg, reps: heavy.reps, date: heavy.date } : null,
    };
  });
}

function recoveryOf(db: Database, studentId: string, today: string): EvalRecovery {
  const rows = db.readiness.filter((row) => row.studentId === studentId && row.date <= today).sort((a, b) => a.date.localeCompare(b.date));
  const within = (days: number) => rows.filter((row) => row.date > addDays(today, -days));
  const last7 = within(7);
  const last28 = within(28);
  const weights = last28.map((row) => positive(row.bodyweightKg)).filter((value): value is number => value != null);
  return {
    hrv7: average(last7.map((row) => positive(row.hrvMs)).filter((value): value is number => value != null)),
    hrvBase: average(last28.map((row) => positive(row.hrvMs)).filter((value): value is number => value != null)),
    sleep7: average(last7.map((row) => positive(row.sleepHours)).filter((value): value is number => value != null)),
    weightChangePct: weights.length >= 2 ? round1(((weights[weights.length - 1] - weights[0]) / weights[0]) * 100) : null,
    entries: last28.length,
  };
}

function findingsOf(
  weeks: EvalWeek[],
  lifts: EvalLift[],
  recovery: EvalRecovery,
  sets: FlatSet[],
  unanswered: number,
  adherence: StudentEvaluation["adherence"],
): Finding[] {
  const T = EVAL_THRESHOLDS;
  const out: Finding[] = [];

  if (unanswered > 0) out.push({ level: "alert", title: `有 ${unanswered} 則提問還沒回覆`, detail: "學員問的問題等你回覆，請到下方「問題討論」。" });

  if (adherence.recentPct != null) {
    const text = `近 4 週排了 ${adherence.recentPlanned} 堂、完成 ${adherence.recentDone} 堂（${pct(adherence.recentPct)}%）。`;
    if (adherence.recentPct < T.adherenceAlert) out.push({ level: "alert", title: "完成率偏低", detail: `${text}先確認是課表太滿、受傷還是生活因素。` });
    else if (adherence.recentPct < T.adherenceWatch) out.push({ level: "watch", title: "完成率略低", detail: text });
    else out.push({ level: "good", title: "出席穩定", detail: text });
  }

  const recentBias = weeks.slice(-2).map((week) => week.rpeBias).filter((value): value is number => value != null);
  if (recentBias.length) {
    const bias = round1(recentBias.reduce((sum, value) => sum + value, 0) / recentBias.length);
    if (bias >= T.rpeHighAlert) out.push({ level: "alert", title: "RPE 明顯高於目標", detail: `近 2 週平均高 ${bias}。重量可能偏重或疲勞累積，考慮降重或減量。` });
    else if (bias >= T.rpeHighWatch) out.push({ level: "watch", title: "RPE 偏高", detail: `近 2 週平均高 ${bias}，持續觀察。` });
    else if (bias <= T.rpeLowWatch) out.push({ level: "watch", title: "RPE 偏低", detail: `近 2 週平均低 ${Math.abs(bias)}，重量可能還有空間。` });
  }

  for (const lift of lifts) {
    if (lift.samples < 2 || lift.e1rmKg == null || lift.bestE1rmKg == null) continue;
    if (lift.e1rmKg < lift.bestE1rmKg * (1 - T.e1rmDropAlert)) {
      out.push({ level: "alert", title: `${lift.label} e1RM 退步`, detail: `最新 ${lift.e1rmKg} kg，比近 8 週最佳 ${lift.bestE1rmKg} kg 低 ${round1(lift.bestE1rmKg - lift.e1rmKg)} kg。` });
    }
  }
  for (const lift of lifts) {
    const series = weeklyBestE1rm(sets.filter((set) => set.lift === lift.lift)).map((week) => week[lift.lift]).filter((value): value is number => value != null);
    if (series.length > T.stallWeeks) {
      const recent = series.slice(-T.stallWeeks);
      const before = Math.max(...series.slice(0, -T.stallWeeks));
      if (recent.every((value) => value <= before)) {
        out.push({ level: "watch", title: `${lift.label} 近 ${T.stallWeeks} 週沒有進步`, detail: `e1RM 沒有超過之前的最佳 ${before} kg。` });
      }
    } else if (lift.deltaKg != null && lift.deltaKg > 0 && lift.samples >= 3) {
      out.push({ level: "good", title: `${lift.label} 進步中`, detail: `e1RM 近 8 週 +${lift.deltaKg} kg。` });
    }
  }

  const volumes = weeks.filter((week) => week.tonnageKg > 0);
  if (volumes.length >= 2) {
    const last = volumes[volumes.length - 1];
    const prev = volumes[volumes.length - 2];
    if (last.tonnageKg > prev.tonnageKg * (1 + T.tonnageJump)) {
      out.push({ level: "watch", title: "訓練量突然增加", detail: `週噸位 ${prev.tonnageKg} → ${last.tonnageKg} kg（+${pct(last.tonnageKg / prev.tonnageKg - 1)}%）。注意恢復。` });
    }
  }

  if (recovery.hrv7 != null && recovery.hrvBase != null && recovery.hrv7 < recovery.hrvBase * (1 - T.hrvDrop)) {
    out.push({ level: "watch", title: "HRV 低於基準", detail: `近 7 天平均 ${round1(recovery.hrv7)} ms，28 天基準 ${round1(recovery.hrvBase)} ms。` });
  }
  if (recovery.sleep7 != null && recovery.sleep7 < T.sleepLowHours) {
    out.push({ level: "watch", title: "睡眠偏少", detail: `近 7 天平均 ${round1(recovery.sleep7)} 小時。` });
  }
  // 完全沒有課表與紀錄時，只說資料不足，不再逐項抱怨缺哪一種數據。
  const hasTraining = weeks.some((week) => week.planned > 0 || week.setsDone > 0);
  if (!hasTraining) {
    out.push({ level: "watch", title: "資料不足", detail: "近 8 週沒有課表或訓練紀錄，還沒辦法評估。" });
  } else if (recovery.entries === 0) {
    out.push({ level: "watch", title: "沒有晨間數據", detail: "近 28 天沒有 HRV、睡眠或體重紀錄，恢復狀況無法評估。" });
  }
  const rank: Record<FindingLevel, number> = { alert: 0, watch: 1, good: 2 };
  return out.sort((a, b) => rank[a.level] - rank[b.level]);
}

export function buildStudentEvaluation(db: Database, studentId: string, today: string): StudentEvaluation {
  const weeks = weekRows(db, studentId, today);
  const sets = flattenSets(db, studentId);
  const recent = weeks.slice(-4);
  const recentPlanned = recent.reduce((sum, week) => sum + week.planned, 0);
  const recentDone = recent.reduce((sum, week) => sum + week.done, 0);
  const adherence = { recentPct: recentPlanned > 0 ? recentDone / recentPlanned : null, recentPlanned, recentDone };
  const lifts = liftRows(sets, today);
  const recovery = recoveryOf(db, studentId, today);
  return {
    studentId,
    today,
    weeks,
    adherence,
    lifts,
    recovery,
    findings: findingsOf(weeks, lifts, recovery, sets, unansweredCount(db, studentId), adherence),
  };
}
