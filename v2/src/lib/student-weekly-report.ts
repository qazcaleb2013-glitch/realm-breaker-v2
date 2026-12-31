import { LIFT_LABEL, liftOf, type Lift } from "@/lib/analytics";
import { cycleWeekOf } from "@/lib/cycles";
import { addDays, isDateKey, todayTaipei, weekStart } from "@/lib/dates";
import { libraryFor, memoCompetitionKg } from "@/lib/exercise-library";
import { newId } from "@/lib/db";
import { PAIN_AREAS, areaLabel, persistentPains } from "@/lib/pain";
import { dayStatus, displayDayTitle, sameWeekDays, weekLabelOf } from "@/lib/program";
import { CURVE_STATUS_LABEL, buildCurveReport, trendOf, type CurveStatus } from "@/lib/progression-curve";
import { MODE_LABEL, setsText, type ModeKind } from "@/lib/progression-mode";
import { studentE1rm } from "@/lib/rpe-table";
import { rpeIsPicked, targetRpeResolver } from "@/lib/rpe-target";
import { dayTiming, restStat } from "@/lib/session-timing";
import { buildSetIndex, type SetIndex } from "@/lib/set-index";
import { buildSixPatternsReport, type ReportFlag, type SixPatternsReport } from "@/lib/six-patterns";
import type { Database, Day, Readiness } from "@/lib/types";

export type { ReportFlag };

/** 單堂訓練時長超過基準多少百分比視為「明顯超時」（預設 20%）。 */
export const DEFAULT_OVERRUN_THRESHOLD_PCT = 20;
const LIFTS: readonly Lift[] = ["squat", "bench", "deadlift"];
const BASELINE_DAYS_PRIMARY = 28;
const BASELINE_DAYS_FALLBACK = 56;
const MIN_BASELINE_POINTS = 3;

const r1 = (n: number) => Math.round(n * 10) / 10;
const r2 = (n: number) => Math.round(n * 100) / 100;
const pctChange = (now: number, base: number): number | null =>
  base > 0 ? r1(((now - base) / base) * 100) : null;
const signed = (n: number) => `${n > 0 ? "+" : ""}${n}`;
const md = (d: string) => d.slice(5).replace("-", "/");

function mean(xs: readonly number[]): number | null {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
}

function median(xs: readonly number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function stddev(xs: readonly number[]): number | null {
  if (xs.length < 2) return null;
  const avg = xs.reduce((a, b) => a + b, 0) / xs.length;
  const variance = xs.reduce((a, x) => a + (x - avg) ** 2, 0) / xs.length;
  return r2(Math.sqrt(variance));
}

export interface MainLiftRpeSummary {
  lift: Lift;
  label: string;
  sets: number;
  totalWorkingSets: number;
  targetAvg: number | null;
  reportedAvg: number | null;
  drift: number | null;
  topRpe: number | null;
  topTargetRpe: number | null;
  topGap: number | null;
  lastWeekDrift: number | null;
  avg4Drift: number | null;
  flag: ReportFlag;
}

export interface RpeSection {
  flag: ReportFlag;
  sets: number;
  totalWorkingSets: number;
  targetAvg: number | null;
  reportedAvg: number | null;
  drift: number | null;
  lastWeekDrift: number | null;
  avg4Drift: number | null;
  /** 同動作正式組後段比前段 RPE 飄升多少（正值代表組間疲勞上升） */
  withinSessionDrift: number | null;
  lifts: MainLiftRpeSummary[];
  summary: string;
}

export interface SleepSection {
  flag: ReportFlag;
  daysLogged: number;
  avgHours: number | null;
  minHours: number | null;
  maxHours: number | null;
  sdHours: number | null;
  shortNights: number;
  lastWeekAvg: number | null;
  baselineAvg: number | null;
  baselineDays: number;
  deltaVsBaseline: number | null;
  daily: { date: string; label: string; hours: number | null }[];
  summary: string;
}

export interface LiftProgressionItem {
  lift: Lift;
  label: string;
  flag: ReportFlag;
  trained: boolean;
  topKg: number | null;
  topReps: number | null;
  topRpe: number | null;
  avgKg: number | null;
  workingSets: number;
  prescribedSets: number;
  tonnageKg: number;
  lastWeekTopKg: number | null;
  lastWeekAvgKg: number | null;
  prevTrainedWeek: string | null;
  topDeltaKg: number | null;
  topDeltaPct: number | null;
  avgDeltaKg: number | null;
  avgDeltaPct: number | null;
  avg4TopKg: number | null;
  topVsAvg4Pct: number | null;
  avg4AvgKg: number | null;
  avgVsAvg4Pct: number | null;
  curveStatus: CurveStatus;
  curveStatusLabel: string;
  modeKind: ModeKind | null;
  modeLabel: string | null;
  nextWeek: {
    loadKg: number;
    ratePct: number;
    reps: number;
    targetRpe: number | null;
    setsText: string | null;
    basis: string;
  } | null;
  sources: string[];
}

export interface LoadProgressionSection {
  flag: ReportFlag;
  totalTonnageKg: number;
  lastWeekTonnageKg: number;
  tonnageChangePct: number | null;
  avg4TonnageKg: number | null;
  tonnageVsAvg4Pct: number | null;
  lifts: LiftProgressionItem[];
  summary: string;
}

export interface LiftE1rmItem {
  lift: Lift;
  label: string;
  flag: ReportFlag;
  currentKg: number | null;
  sourceText: string | null;
  topSetE1rmKg: number | null;
  lastWeekKg: number | null;
  deltaKg: number | null;
  deltaPct: number | null;
  avg4Kg: number | null;
  vsAvg4Pct: number | null;
  weeklyRatePct: number | null;
  series: { week: string; label: string; e1rmKg: number | null }[];
  prs: string[];
}

export interface E1rmSection {
  flag: ReportFlag;
  lifts: LiftE1rmItem[];
  summary: string;
}

export interface SrpeSessionRow {
  dayId: string;
  dayNo: number;
  label: string;
  status: "done" | "skipped" | "todo";
  sessionRpe: number | null;
  minutes: number | null;
  durationSource: "manual" | "timing" | null;
  loadAu: number | null;
}

export interface SrpeSection {
  flag: ReportFlag;
  completedDays: number;
  recordedDays: number;
  weeklyLoadAu: number | null;
  avgSessionRpe: number | null;
  totalMinutes: number | null;
  lastWeekLoadAu: number | null;
  chronicLoadAu: number | null;
  chronicWeeksCount: number;
  acwr: number | null;
  sessions: SrpeSessionRow[];
  history8Weeks: { week: string; label: string; loadAu: number }[];
  summary: string;
}

export interface DurationSessionRow {
  dayId: string;
  dayNo: number;
  label: string;
  status: "done" | "skipped" | "todo";
  actualMinutes: number | null;
  source: "manual" | "timing" | null;
  hasBreak: boolean;
  batchLogged: boolean;
  referenceMinutes: number | null;
  referenceKind: "typical" | null;
  overrunPct: number | null;
  isOver: boolean;
  longRestAccessories: string[];
}

export interface DurationSection {
  flag: ReportFlag;
  overrunThresholdPct: number;
  completedSessions: number;
  recordedSessions: number;
  totalActualMinutes: number | null;
  avgActualMinutes: number | null;
  typicalMinutes: number | null;
  priorSessionsCount: number;
  overrunCount: number;
  sessions: DurationSessionRow[];
  summary: string;
}

export interface RecoveryMetricItem {
  key: "restingHr" | "hrv" | "sleepHours" | "soreness" | "gripKg" | "bodyFeel";
  label: string;
  unit: string;
  recorded: boolean;
  daysLogged: number;
  currentAvg: number | null;
  baselineMedian: number | null;
  baselineCount: number;
  delta: number | null;
  deltaPct: number | null;
  flag: ReportFlag;
  verdict: string;
}

export interface PainSummaryItem {
  area: string;
  label: string;
  days: number;
  maxLevel: number;
  latestLevel: number;
  trend: "better" | "worse" | "same";
  relatedLifts: string[];
}

export interface RecoverySection {
  flag: ReportFlag;
  statusLabel: string;
  readinessDaysLogged: number;
  avgSessionFeeling: number | null;
  metrics: RecoveryMetricItem[];
  pains: PainSummaryItem[];
  persistentCount: number;
  missingMetrics: string[];
  reasons: string[];
  summary: string;
}

export interface AccessoryItemProgress {
  exercise: string;
  isBodyweight: boolean;
  sets: number;
  prescribedSets: number;
  topKg: number;
  topReps: number;
  tonnageKg: number;
  totalReps: number;
  prevWeek: string | null;
  prevTopKg: number | null;
  prevTopReps: number | null;
  prevTonnageKg: number | null;
  prevTotalReps: number | null;
  volumeChangePct: number | null;
  trend: "up" | "same" | "down" | "first";
  detail: string;
}

export interface AccessoriesSection {
  flag: ReportFlag;
  workingSets: number;
  prescribedSets: number;
  tonnageKg: number;
  lastWeekTonnageKg: number;
  tonnageChangePct: number | null;
  avg4TonnageKg: number | null;
  tonnageVsAvg4Pct: number | null;
  counts: { up: number; same: number; down: number; first: number };
  items: AccessoryItemProgress[];
  summary: string;
}

export interface StudentWeeklyReport {
  studentId: string;
  studentName: string;
  week: string;
  end: string;
  weekLabel: string;
  cycle: { id: string; name: string; weekNo: number; weeks: number } | null;
  completion: {
    plannedDays: number;
    doneDays: number;
    skippedDays: number;
    todoDays: number;
    isComplete: boolean;
    plannedSets: number;
    doneSets: number;
  };
  prs: string[];
  studentNotes: { date: string; dayLabel: string; text: string }[];
  overall: {
    flag: ReportFlag;
    headline: string;
    highlights: string[];
    nextWeekActions: string[];
    dataGaps: string[];
  };
  rpe: RpeSection;
  sleep: SleepSection;
  loadProgression: LoadProgressionSection;
  e1rm: E1rmSection;
  srpe: SrpeSection;
  duration: DurationSection;
  recovery: RecoverySection;
  accessories: AccessoriesSection;
  sixPatterns: SixPatternsReport;
}

export interface CachedWeeklyAiSummary {
  text: string;
  model: string;
  generatedAt: string;
  inputHash: string;
}

export interface StudentWeeklyReportRecord {
  id: string;
  studentId: string;
  week: string;
  /** 每次教練手動重新產生時 +1；系統同週補齊課後摘要時原地更新快照 */
  version: number;
  trigger: "auto" | "manual";
  /** 該週所有排定訓練日首次全部處理完（至少 1 天完成、0 天待做）的時間 */
  firstCompletedAt: string | null;
  generatedAt: string;
  inputHash: string;
  report: StudentWeeklyReport;
  aiSummary?: CachedWeeklyAiSummary | null;
  /** 最近一次發送 weekly_report_ready 評估 webhook 的時間（供介面判斷「等待 AI 評估」與避免重複自動發送） */
  evalWebhookSentAt?: string | null;
  /** 最近一次發送 cycle_complete 週期評估 webhook 的時間 */
  evalCycleWebhookSentAt?: string | null;
}

export interface BuildReportOptions {
  overrunThresholdPct?: number;
}

/** 決定一天的有效訓練時長：優先採用學員填寫的 sessionMinutes，其次採用合理的組間時間差（至少 5 分鐘且未封頂）。 */
function resolveDayDuration(
  db: Database,
  day: Day,
  idx: SetIndex,
): { minutes: number | null; source: "manual" | "timing" | null; hasBreak: boolean; batchLogged: boolean } {
  if (typeof day.sessionMinutes === "number" && day.sessionMinutes > 0) {
    return { minutes: Math.round(day.sessionMinutes), source: "manual", hasBreak: false, batchLogged: false };
  }
  const timing = dayTiming(db, day.id, idx);
  if (!timing) return { minutes: null, source: null, hasBreak: false, batchLogged: false };
  if (timing.capped) return { minutes: null, source: null, hasBreak: timing.hasBreak, batchLogged: false };
  if (timing.minutes < 5) return { minutes: null, source: null, hasBreak: timing.hasBreak, batchLogged: true };
  return { minutes: timing.minutes, source: "timing", hasBreak: timing.hasBreak, batchLogged: false };
}

/**
 * 判斷學員在某週（週一 week）是否已完成該週排定訓練（供歷史週次、週選單與舊資料相容顯示）：
 * 1. 該週至少排有 1 個訓練日；
 * 2. 該週所有訓練日的 dayStatus 皆非 "todo"（含按下「完成課表」、舊資料記滿正式組數或「這天沒練」）；
 * 3. 至少有 1 天實際完成（"done"）。
 */
export function isStudentWeekComplete(db: Database, studentId: string, week: string): boolean {
  const ws = weekStart(week);
  const days = sameWeekDays(db, studentId, ws);
  if (days.length === 0) return false;
  const idx = buildSetIndex(db);
  let doneCount = 0;
  for (const d of days) {
    const st = dayStatus(db, d, idx).status;
    if (st === "todo") return false;
    if (st === "done") doneCount += 1;
  }
  return doneCount >= 1;
}

/**
 * 判斷學員在某週（週一 week）是否已達「自動觸發完課週報」條件：
 * 1. 該週至少排有 1 個訓練日；
 * 2. 該週所有排定訓練日皆由學員明確按下「完成課表」（Boolean(d.completedAt)）或「這天沒練」（Boolean(d.skipped)）；
 *    僅逐組記滿組數但尚未按「完成課表」的訓練日，不會自動觸發完課週報；
 * 3. 至少有 1 天實際按下「完成課表」（Boolean(d.completedAt)）；整週全部標記沒練時不自動觸發。
 */
export function isStudentWeekTriggerComplete(db: Database, studentId: string, week: string): boolean {
  const ws = weekStart(week);
  const days = sameWeekDays(db, studentId, ws);
  if (days.length === 0) return false;
  let confirmedDone = 0;
  for (const d of days) {
    if (d.skipped) continue;
    if (d.completedAt) {
      confirmedDone += 1;
      continue;
    }
    return false;
  }
  return confirmedDone >= 1;
}

/** 列出這位學員有排課、有紀錄或已存有週報的所有週（週一 YYYY-MM-DD，由新到舊）。 */
export function availableReportWeeks(db: Database, studentId: string, today = todayTaipei()): string[] {
  const set = new Set<string>();
  for (const d of db.days) if (d.studentId === studentId) set.add(weekStart(d.date));
  for (const r of db.studentWeeklyReports ?? []) if (r.studentId === studentId) set.add(r.week);
  if (set.size === 0) set.add(weekStart(today));
  return [...set].sort((a, b) => b.localeCompare(a));
}

/** 預設開啟哪一週：優先選最近一週已完課或已存週報的週；都沒有就選目前這週（或最近有排課的週）。 */
export function defaultReportWeek(db: Database, studentId: string, today = todayTaipei()): string {
  const curWeek = weekStart(today);
  const stored = [...(db.studentWeeklyReports ?? [])]
    .filter((r) => r.studentId === studentId && r.report.completion.isComplete)
    .sort((a, b) => b.week.localeCompare(a.week))[0];
  const weeks = availableReportWeeks(db, studentId, today).filter((w) => w <= addDays(curWeek, 7));
  const latestComplete = weeks.find((w) => w <= curWeek && isStudentWeekComplete(db, studentId, w));
  if (latestComplete && (!stored || latestComplete >= stored.week)) return latestComplete;
  if (stored) return stored.week;
  return weeks.find((w) => w <= curWeek) ?? weeks[0] ?? curWeek;
}

/** 產生決定性的指紋，供 AI 摘要快取判斷數值是否有變動。 */
export function reportInputHash(report: StudentWeeklyReport): string {
  const core = {
    week: report.week,
    comp: report.completion,
    rpe: [report.rpe.drift, report.rpe.withinSessionDrift, report.rpe.lifts.map((l) => [l.lift, l.reportedAvg, l.drift])],
    sleep: [report.sleep.avgHours, report.sleep.sdHours, report.sleep.deltaVsBaseline],
    load: [
      report.loadProgression.totalTonnageKg,
      report.loadProgression.lifts.map((l) => [l.lift, l.topKg, l.avgKg, l.workingSets, l.curveStatus]),
    ],
    e1rm: report.e1rm.lifts.map((l) => [l.lift, l.currentKg, l.deltaPct]),
    srpe: [report.srpe.weeklyLoadAu, report.srpe.acwr, report.srpe.recordedDays],
    dur: [report.duration.avgActualMinutes, report.duration.overrunCount],
    rec: [report.recovery.flag, report.recovery.metrics.map((m) => [m.key, m.currentAvg, m.flag]), report.recovery.pains.length],
    acc: [report.accessories.tonnageKg, report.accessories.counts],
    six: [report.sixPatterns.balance.flag, report.sixPatterns.developmentFlag, report.sixPatterns.patterns.map((p) => [p.pattern, p.hardSets, p.e1rmKg])],
  };
  const str = JSON.stringify(core);
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `h${(h >>> 0).toString(16)}`;
}

function worstFlag(flags: readonly ReportFlag[]): ReportFlag {
  if (flags.includes("red")) return "red";
  if (flags.includes("yellow")) return "yellow";
  if (flags.includes("green")) return "green";
  return "none";
}

function baselineRows(allRows: readonly Readiness[], week: string): { rows: Readiness[]; windowDays: number } {
  const r28 = allRows.filter((r) => r.date >= addDays(week, -BASELINE_DAYS_PRIMARY) && r.date < week);
  if (r28.length >= MIN_BASELINE_POINTS) return { rows: r28, windowDays: BASELINE_DAYS_PRIMARY };
  const r56 = allRows.filter((r) => r.date >= addDays(week, -BASELINE_DAYS_FALLBACK) && r.date < week);
  return { rows: r56, windowDays: BASELINE_DAYS_FALLBACK };
}

/**
 * 純函式：由資料庫完整計算指定學員在指定週（週一 week）的週報。
 * 所有比較皆以該週結束為基準，與前一週及前 4 週平均／個人基準對照，絕不修改傳入的 db。
 */
export function buildStudentWeeklyReport(
  db: Database,
  studentId: string,
  rawWeek: string,
  today = todayTaipei(),
  opts: BuildReportOptions = {},
): StudentWeeklyReport {
  const week = isDateKey(rawWeek) ? weekStart(rawWeek) : weekStart(today);
  const end = addDays(week, 6);
  const prevWeek = addDays(week, -7);
  const overrunThresholdPct =
    typeof opts.overrunThresholdPct === "number" && opts.overrunThresholdPct > 0
      ? Math.round(opts.overrunThresholdPct)
      : DEFAULT_OVERRUN_THRESHOLD_PCT;

  const student = db.students.find((s) => s.id === studentId);
  const studentName = student?.name ?? "學員";
  const cycHit = cycleWeekOf(db.cycles, studentId, week);
  const cycle = cycHit
    ? { id: cycHit.cycle.id, name: cycHit.cycle.name, weekNo: cycHit.weekNo, weeks: cycHit.cycle.weeks }
    : null;
  const wLabel = weekLabelOf(db, studentId, week);
  const weekLabel = cycle ? `${cycle.name} 第 ${cycle.weekNo}/${cycle.weeks} 週` : wLabel ? `${wLabel}（${md(week)} 至 ${md(end)}）` : `${md(week)} 至 ${md(end)}`;

  const idx = buildSetIndex(db);
  const lib = libraryFor(db, studentId);
  const toComp = memoCompetitionKg(lib);
  const targetOf = targetRpeResolver(db);
  const est = studentE1rm(db, studentId);

  // 預先取出該學員的課表與組數，避免全表重複掃描
  const myDays = db.days.filter((d) => d.studentId === studentId).sort((a, b) => a.date.localeCompare(b.date));
  const dayById = new Map(myDays.map((d) => [d.id, d]));
  const myRxs = db.prescriptions.filter((p) => p.studentId === studentId && dayById.has(p.dayId));
  const rxById = new Map(myRxs.map((p) => [p.id, p]));
  const mySets = db.sets.filter((s) => s.studentId === studentId && rxById.has(s.prescriptionId));

  const weekDays = myDays.filter((d) => d.date >= week && d.date <= end);
  const dayStatuses = weekDays.map((d) => ({ day: d, st: dayStatus(db, d, idx).status }));
  const plannedDays = weekDays.length;
  const doneDays = dayStatuses.filter((x) => x.st === "done").length;
  const skippedDays = dayStatuses.filter((x) => x.st === "skipped").length;
  const todoDays = dayStatuses.filter((x) => x.st === "todo").length;
  const isComplete = plannedDays > 0 && todoDays === 0 && doneDays >= 1;

  const weekDayIds = new Set(weekDays.map((d) => d.id));
  const weekRxs = myRxs.filter((p) => weekDayIds.has(p.dayId));
  const plannedSets = weekRxs.reduce((a, p) => a + p.sets, 0);
  const doneSets = weekRxs.reduce(
    (a, p) => a + Math.min(p.sets, mySets.filter((s) => s.prescriptionId === p.id && s.isWorking).length),
    0,
  );

  const prs = (db.prs ?? [])
    .filter((p) => p.studentId === studentId && p.at.slice(0, 10) >= week && p.at.slice(0, 10) <= end)
    .map((p) => `${p.exercise} ${p.kg} kg × ${p.reps}`);

  const studentNotes = weekDays
    .filter((d) => d.studentNote?.trim())
    .map((d, i) => ({
      date: d.date,
      dayLabel: `D${i + 1}${displayDayTitle(d.title) ? ` ${displayDayTitle(d.title)}` : ""}`,
      text: d.studentNote!.trim().slice(0, 200),
    }));

  // =========================================================================
  // 1. 整體與主項 RPE
  // =========================================================================
  const liftOfRx = (exercise: string, kg: number): Lift | null =>
    toComp(exercise, kg > 0 ? kg : 100)?.lift ?? liftOf(exercise);

  interface RpeRow {
    week: string;
    lift: Lift;
    rxId: string;
    setNo: number;
    kg: number;
    rpe: number | null;
    target: number;
  }
  const rpeRows: RpeRow[] = [];
  for (const s of mySets) {
    if (!s.isWorking || s.isTest || s.substitute) continue;
    const rx = rxById.get(s.prescriptionId);
    const day = rx && dayById.get(rx.dayId);
    if (!rx || !day || !rx.isMain || (rx.effort ?? "rpe") !== "rpe") continue;
    const ws = weekStart(day.date);
    if (ws < addDays(week, -28) || ws > week) continue;
    const lift = liftOfRx(rx.exercise, s.loadKg);
    if (!lift) continue;
    const target = targetOf(rx, s);
    const picked = rpeIsPicked(s) && s.rpe > 0 ? s.rpe : null;
    rpeRows.push({ week: ws, lift, rxId: rx.id, setNo: s.setNo, kg: s.loadKg, rpe: picked, target });
  }

  const driftFor = (rows: RpeRow[]): { sets: number; total: number; targetAvg: number | null; reportedAvg: number | null; drift: number | null } => {
    const valid = rows.filter((r) => r.rpe !== null && r.target > 0);
    if (!valid.length) return { sets: 0, total: rows.length, targetAvg: null, reportedAvg: null, drift: null };
    const tAvg = mean(valid.map((r) => r.target))!;
    const rAvg = mean(valid.map((r) => r.rpe as number))!;
    return { sets: valid.length, total: rows.length, targetAvg: r1(tAvg), reportedAvg: r1(rAvg), drift: r1(rAvg - tAvg) };
  };

  const rpeFlagOf = (drift: number | null): ReportFlag => {
    if (drift === null) return "none";
    if (drift >= 1.0) return "red";
    if (drift >= 0.5 || drift <= -1.0) return "yellow";
    return "green";
  };

  const past4Weeks = [1, 2, 3, 4].map((i) => addDays(week, -7 * i));
  const curRpeRows = rpeRows.filter((r) => r.week === week);
  const overallCurRpe = driftFor(curRpeRows);
  const overallLastRpe = driftFor(rpeRows.filter((r) => r.week === prevWeek));
  const past4Drifts = past4Weeks
    .map((w) => driftFor(rpeRows.filter((r) => r.week === w)))
    .filter((d) => d.sets >= 2 && d.drift !== null)
    .map((d) => d.drift as number);
  const overallAvg4Drift = past4Drifts.length >= 2 ? r1(mean(past4Drifts)!) : null;

  // 組間飄移：同處方比較同性質正式組的尾組 − 首組 RPE（topset 課表只比較回拉組）
  const sessionDrifts: number[] = [];
  for (const rx of weekRxs) {
    if (!rx.isMain || (rx.effort ?? "rpe") !== "rpe") continue;
    const sets = curRpeRows
      .filter((r) => r.rxId === rx.id && r.rpe !== null)
      .sort((a, b) => a.setNo - b.setNo);
    const comparable = rx.scheme === "topset" ? sets.slice(1) : sets;
    if (comparable.length >= 2) {
      const first = comparable[0].rpe!;
      const last = comparable[comparable.length - 1].rpe!;
      sessionDrifts.push(last - first);
    }
  }
  const withinSessionDrift = sessionDrifts.length ? r1(mean(sessionDrifts)!) : null;

  const liftRpeSummaries: MainLiftRpeSummary[] = LIFTS.map((lift) => {
    const cur = curRpeRows.filter((r) => r.lift === lift);
    const stat = driftFor(cur);
    const prev = driftFor(rpeRows.filter((r) => r.week === prevWeek && r.lift === lift));
    const p4 = past4Weeks
      .map((w) => driftFor(rpeRows.filter((r) => r.week === w && r.lift === lift)))
      .filter((d) => d.sets >= 1 && d.drift !== null)
      .map((d) => d.drift as number);
    const validCur = cur.filter((r) => r.rpe !== null);
    const top = validCur.length
      ? validCur.reduce((b, r) => (r.kg > b.kg || (r.kg === b.kg && (r.rpe ?? 0) > (b.rpe ?? 0)) ? r : b))
      : null;
    const topGap = top && top.rpe !== null && top.target > 0 ? r1(top.rpe - top.target) : null;
    return {
      lift,
      label: LIFT_LABEL[lift],
      sets: stat.sets,
      totalWorkingSets: stat.total,
      targetAvg: stat.targetAvg,
      reportedAvg: stat.reportedAvg,
      drift: stat.drift,
      topRpe: top?.rpe ?? null,
      topTargetRpe: top && top.target > 0 ? top.target : null,
      topGap,
      lastWeekDrift: prev.drift,
      avg4Drift: p4.length >= 2 ? r1(mean(p4)!) : null,
      flag: rpeFlagOf(stat.drift),
    };
  });

  const overallRpeFlag: ReportFlag =
    overallCurRpe.drift === null
      ? "none"
      : worstFlag([
          rpeFlagOf(overallCurRpe.drift),
          ...liftRpeSummaries.filter((l) => l.flag === "red").map((l) => l.flag),
        ]);

  const rpeSummaryText =
    overallCurRpe.drift === null
      ? "本週尚無已勾選的主項 RPE 紀錄。"
      : `主項共 ${overallCurRpe.sets} 組有效 RPE，平均 ${overallCurRpe.reportedAvg}（目標 ${overallCurRpe.targetAvg}，偏差 ${signed(overallCurRpe.drift)}）${withinSessionDrift !== null ? `；組間疲勞飄移 ${signed(withinSessionDrift)}` : ""}。`;

  const rpeSection: RpeSection = {
    flag: overallRpeFlag,
    sets: overallCurRpe.sets,
    totalWorkingSets: overallCurRpe.total,
    targetAvg: overallCurRpe.targetAvg,
    reportedAvg: overallCurRpe.reportedAvg,
    drift: overallCurRpe.drift,
    lastWeekDrift: overallLastRpe.drift,
    avg4Drift: overallAvg4Drift,
    withinSessionDrift,
    lifts: liftRpeSummaries,
    summary: rpeSummaryText,
  };

  // =========================================================================
  // 2. 睡眠評估
  // =========================================================================
  const myReadiness = db.readiness.filter((r) => r.studentId === studentId);
  const weekReadiness = myReadiness.filter((r) => r.date >= week && r.date <= end);
  const lastWeekReadiness = myReadiness.filter((r) => r.date >= prevWeek && r.date <= addDays(prevWeek, 6));
  const baseWindow = baselineRows(myReadiness, week);

  const weekSleepVals = weekReadiness.map((r) => r.sleepHours).filter((v): v is number => typeof v === "number" && v > 0);
  const lastSleepVals = lastWeekReadiness.map((r) => r.sleepHours).filter((v): v is number => typeof v === "number" && v > 0);
  const baseSleepVals = baseWindow.rows.map((r) => r.sleepHours).filter((v): v is number => typeof v === "number" && v > 0);

  const sleepAvg = weekSleepVals.length ? r1(mean(weekSleepVals)!) : null;
  const sleepMin = weekSleepVals.length ? r1(Math.min(...weekSleepVals)) : null;
  const sleepMax = weekSleepVals.length ? r1(Math.max(...weekSleepVals)) : null;
  const sleepSd = stddev(weekSleepVals);
  const shortNights = weekSleepVals.filter((h) => h < 6).length;
  const lastWeekSleepAvg = lastSleepVals.length ? r1(mean(lastSleepVals)!) : null;
  const baselineSleepAvg = baseSleepVals.length >= MIN_BASELINE_POINTS ? r1(mean(baseSleepVals)!) : null;
  const sleepDeltaVsBase = sleepAvg !== null && baselineSleepAvg !== null ? r1(sleepAvg - baselineSleepAvg) : null;

  const WEEKDAY_SHORT = ["一", "二", "三", "四", "五", "六", "日"];
  const sleepDaily = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(week, i);
    const hit = weekReadiness.find((r) => r.date === d);
    return {
      date: d,
      label: `週${WEEKDAY_SHORT[i]}`,
      hours: typeof hit?.sleepHours === "number" && hit.sleepHours > 0 ? hit.sleepHours : null,
    };
  });

  let sleepFlag: ReportFlag = "none";
  if (sleepAvg !== null) {
    if (
      sleepAvg < 6 ||
      (sleepDeltaVsBase !== null && sleepDeltaVsBase <= -1.0) ||
      (sleepSd !== null && sleepSd >= 1.5)
    ) {
      sleepFlag = "red";
    } else if (
      sleepAvg < 6.75 ||
      (sleepDeltaVsBase !== null && sleepDeltaVsBase <= -0.5) ||
      (sleepSd !== null && sleepSd >= 1.0) ||
      shortNights >= 2
    ) {
      sleepFlag = "yellow";
    } else {
      sleepFlag = "green";
    }
  }

  const sleepSummary =
    sleepAvg === null
      ? "本週睡眠時數未記錄。"
      : `本週記錄 ${weekSleepVals.length} 天，平均 ${sleepAvg} 小時${sleepSd !== null ? `（波動 ±${sleepSd} 小時）` : "（僅 1 天無波動值）"}${sleepDeltaVsBase !== null ? `，較個人基準 ${signed(sleepDeltaVsBase)} 小時` : ""}。`;

  const sleepSection: SleepSection = {
    flag: sleepFlag,
    daysLogged: weekSleepVals.length,
    avgHours: sleepAvg,
    minHours: sleepMin,
    maxHours: sleepMax,
    sdHours: sleepSd,
    shortNights,
    lastWeekAvg: lastWeekSleepAvg,
    baselineAvg: baselineSleepAvg,
    baselineDays: baseSleepVals.length,
    deltaVsBaseline: sleepDeltaVsBase,
    daily: sleepDaily,
    summary: sleepSummary,
  };

  // =========================================================================
  // 3. 主項負荷推進 & 4. 主項 e1RM 趨勢
  // =========================================================================
  const curve = buildCurveReport(db, studentId, addDays(week, 7));

  const weekTonnageOf = (ws: string): number => {
    const we = addDays(ws, 6);
    let total = 0;
    for (const s of mySets) {
      if (!s.isWorking || s.isTest || !(s.loadKg > 0) || !(s.reps >= 1)) continue;
      const rx = rxById.get(s.prescriptionId);
      const day = rx && dayById.get(rx.dayId);
      if (!rx || !day || day.date < ws || day.date > we) continue;
      total += s.loadKg * s.reps;
    }
    return Math.round(total);
  };

  const totalTonnageKg = weekTonnageOf(week);
  const lastWeekTonnageKg = weekTonnageOf(prevWeek);
  const past4Tonnages = past4Weeks.map(weekTonnageOf).filter((t) => t > 0);
  const avg4TonnageKg = past4Tonnages.length >= 2 ? Math.round(mean(past4Tonnages)!) : null;

  // 各大項每週最佳 e1RM 與噸位（往回看 6 週）
  const sixWeekStarts = Array.from({ length: 6 }, (_, i) => addDays(week, -7 * (5 - i)));
  const liftWeekStats = new Map<
    Lift,
    Map<string, { bestE1rm: number | null; bestSource: string | null; tonnageKg: number; sources: Set<string> }>
  >(LIFTS.map((l) => [l, new Map()]));

  for (const s of mySets) {
    if (!s.isWorking || s.isTest || s.substitute || !(s.loadKg > 0) || !(s.reps >= 1)) continue;
    const rx = rxById.get(s.prescriptionId);
    const day = rx && dayById.get(rx.dayId);
    if (!rx || !day) continue;
    const ws = weekStart(day.date);
    if (ws < sixWeekStarts[0] || ws > week) continue;
    const conv = toComp(rx.exercise, s.loadKg);
    const lift = conv?.lift ?? liftOf(rx.exercise);
    if (!lift) continue;
    const compKg = conv ? conv.kg : s.loadKg;
    const byWeek = liftWeekStats.get(lift)!;
    const cell = byWeek.get(ws) ?? { bestE1rm: null, bestSource: null, tonnageKg: 0, sources: new Set<string>() };
    if (rx.isMain) {
      cell.tonnageKg += compKg * s.reps;
      cell.sources.add(conv?.def.kind === "variant" ? `${rx.exercise}（折算）` : rx.exercise);
    }
    if ((rx.effort ?? "rpe") !== "mrs" && rpeIsPicked(s) && s.rpe > 0) {
      const e = est.byLift(lift, compKg, s.reps, s.rpe);
      if (e !== null && (cell.bestE1rm === null || e > cell.bestE1rm)) {
        cell.bestE1rm = r1(e);
        cell.bestSource = `${rx.exercise} ${s.loadKg} kg × ${s.reps} @${s.rpe}`;
      }
    }
    byWeek.set(ws, cell);
  }

  const thisWeekWording = (text: string) => text.replaceAll("上週", "本週");

  const liftProgressionItems: LiftProgressionItem[] = LIFTS.map((lift) => {
    const curveLift = curve.lifts.find((l) => l.lift === lift);
    const curW = curveLift?.weeks.find((w) => w.weekStart === week) ?? null;
    const exactPrevW = curveLift?.weeks.find((w) => w.weekStart === prevWeek) ?? null;
    const anyPrevW = curveLift ? [...curveLift.weeks].reverse().find((w) => w.weekStart < week) ?? null : null;
    const refPrevW = exactPrevW ?? anyPrevW;
    const past4CurveWeeks = (curveLift?.weeks ?? []).filter((w) => w.weekStart < week && w.weekStart >= addDays(week, -28));
    const avg4Top = past4CurveWeeks.length >= 2 ? r1(mean(past4CurveWeeks.map((w) => w.maxKg))!) : null;
    const avg4Avg = past4CurveWeeks.length >= 2 ? r1(mean(past4CurveWeeks.map((w) => w.avgKg))!) : null;

    const status: CurveStatus = curW ? curveLift?.status ?? "on_track" : "no_data";
    let flag: ReportFlag = "none";
    if (curW) {
      const lowCompletion = curW.prescribedSets > 0 && curW.workingSets / curW.prescribedSets < 0.8;
      if (status === "fatigue" || status === "over" || lowCompletion) flag = "red";
      else if (status === "stall") flag = "yellow";
      else flag = "green";
    }

    const sug = curW && curveLift?.suggestion ? curveLift.suggestion : null;
    const wStat = liftWeekStats.get(lift)?.get(week);

    return {
      lift,
      label: LIFT_LABEL[lift],
      flag,
      trained: curW !== null,
      topKg: curW?.maxKg ?? null,
      topReps: curW?.topReps ?? null,
      topRpe: curW?.topRpe ?? null,
      avgKg: curW?.avgKg ?? null,
      workingSets: curW?.workingSets ?? 0,
      prescribedSets: curW?.prescribedSets ?? 0,
      tonnageKg: Math.round(wStat?.tonnageKg ?? 0),
      lastWeekTopKg: refPrevW?.maxKg ?? null,
      lastWeekAvgKg: refPrevW?.avgKg ?? null,
      prevTrainedWeek: refPrevW?.weekStart ?? null,
      topDeltaKg: curW && refPrevW ? r1(curW.maxKg - refPrevW.maxKg) : null,
      topDeltaPct: curW && refPrevW ? pctChange(curW.maxKg, refPrevW.maxKg) : null,
      avgDeltaKg: curW && refPrevW ? r1(curW.avgKg - refPrevW.avgKg) : null,
      avgDeltaPct: curW && refPrevW ? pctChange(curW.avgKg, refPrevW.avgKg) : null,
      avg4TopKg: avg4Top,
      topVsAvg4Pct: curW && avg4Top ? pctChange(curW.maxKg, avg4Top) : null,
      avg4AvgKg: avg4Avg,
      avgVsAvg4Pct: curW && avg4Avg ? pctChange(curW.avgKg, avg4Avg) : null,
      curveStatus: status,
      curveStatusLabel: status === "no_data" ? "本週沒有紀錄" : CURVE_STATUS_LABEL[status],
      modeKind: curW && curveLift ? curveLift.mode.kind : null,
      modeLabel: curW && curveLift ? MODE_LABEL[curveLift.mode.kind] : null,
      nextWeek: sug && curveLift
        ? {
            loadKg: sug.loadKg,
            ratePct: sug.ratePct,
            reps: sug.reps,
            targetRpe: sug.targetRpe,
            setsText: thisWeekWording(setsText(curveLift.mode) ?? "") || null,
            basis: thisWeekWording(sug.basis),
          }
        : null,
      sources: [...(wStat?.sources ?? [])],
    };
  });

  const trainedLifts = liftProgressionItems.filter((l) => l.trained);
  const loadFlag: ReportFlag = trainedLifts.length === 0 ? "none" : worstFlag(trainedLifts.map((l) => l.flag));
  const tonnageChangePct = lastWeekTonnageKg > 0 ? pctChange(totalTonnageKg, lastWeekTonnageKg) : null;
  const tonnageVsAvg4Pct = avg4TonnageKg && avg4TonnageKg > 0 ? pctChange(totalTonnageKg, avg4TonnageKg) : null;

  const loadProgression: LoadProgressionSection = {
    flag: loadFlag,
    totalTonnageKg,
    lastWeekTonnageKg,
    tonnageChangePct,
    avg4TonnageKg,
    tonnageVsAvg4Pct,
    lifts: liftProgressionItems,
    summary:
      trainedLifts.length === 0
        ? "本週尚無三大項正式組負荷紀錄。"
        : trainedLifts
            .map(
              (l) =>
                `${l.label}頂組 ${l.topKg} kg${l.topDeltaPct !== null ? `（${signed(l.topDeltaPct)}%）` : ""}・${l.curveStatusLabel}`,
            )
            .join("；") + "。",
  };

  // Section 4: e1RM
  const liftE1rmItems: LiftE1rmItem[] = LIFTS.map((lift) => {
    const byWeek = liftWeekStats.get(lift)!;
    const curCell = byWeek.get(week);
    const curKg = curCell?.bestE1rm ?? null;
    const curveLift = curve.lifts.find((l) => l.lift === lift);
    const topSetE1rmKg = curveLift?.weeks.find((w) => w.weekStart === week)?.topE1rm ?? null;

    const prevWeeksWithE1rm = [...sixWeekStarts]
      .filter((w) => w < week && (byWeek.get(w)?.bestE1rm ?? null) !== null)
      .reverse();
    const lastKg = byWeek.get(prevWeek)?.bestE1rm ?? (prevWeeksWithE1rm[0] ? byWeek.get(prevWeeksWithE1rm[0])!.bestE1rm : null);
    const p4Vals = past4Weeks
      .map((w) => byWeek.get(w)?.bestE1rm ?? null)
      .filter((v): v is number => v !== null);
    const avg4Kg = p4Vals.length >= 2 ? r1(mean(p4Vals)!) : null;

    const deltaKg = curKg !== null && lastKg !== null ? r1(curKg - lastKg) : null;
    const deltaPct = curKg !== null && lastKg !== null ? pctChange(curKg, lastKg) : null;
    const vsAvg4Pct = curKg !== null && avg4Kg !== null ? pctChange(curKg, avg4Kg) : null;

    const series = sixWeekStarts.map((ws, idxWeek) => ({
      week: ws,
      label: weekLabelOf(db, studentId, ws) ?? `W-${5 - idxWeek}`,
      e1rmKg: byWeek.get(ws)?.bestE1rm ?? null,
    }));

    const pts = series
      .map((pt, i) => (pt.e1rmKg !== null ? { x: i, kg: pt.e1rmKg } : null))
      .filter((x): x is { x: number; kg: number } => x !== null);
    const slope = pts.length >= 3 ? trendOf(pts)?.ratePct ?? null : null;

    const liftPrs = (db.prs ?? [])
      .filter((p) => {
        const d = p.at.slice(0, 10);
        return p.studentId === studentId && d >= week && d <= end && liftOfRx(p.exercise, p.kg) === lift;
      })
      .map((p) => `${p.exercise} ${p.kg}×${p.reps}`);

    let flag: ReportFlag = "none";
    if (curKg !== null) {
      if (deltaPct !== null && deltaPct <= -3.0) flag = "red";
      else if (deltaPct !== null && deltaPct < -0.5) flag = "yellow";
      else flag = "green";
    }

    return {
      lift,
      label: LIFT_LABEL[lift],
      flag,
      currentKg: curKg,
      sourceText: curCell?.bestSource ?? null,
      topSetE1rmKg,
      lastWeekKg: lastKg,
      deltaKg,
      deltaPct,
      avg4Kg,
      vsAvg4Pct,
      weeklyRatePct: slope,
      series,
      prs: liftPrs,
    };
  });

  const activeE1rms = liftE1rmItems.filter((l) => l.currentKg !== null);
  const e1rmSection: E1rmSection = {
    flag: activeE1rms.length === 0 ? "none" : worstFlag(activeE1rms.map((l) => l.flag)),
    lifts: liftE1rmItems,
    summary:
      activeE1rms.length === 0
        ? "本週尚無可換算 e1RM 的正式組（需勾選實際 RPE）。"
        : activeE1rms
            .map((l) => `${l.label} ${l.currentKg} kg${l.deltaPct !== null ? `（${signed(l.deltaPct)}%）` : ""}`)
            .join("、") + "。",
  };

  // =========================================================================
  // 5. sRPE 與急慢性負荷比（ACWR） & 6. 訓練時長超時檢查
  // =========================================================================
  // 先計算過去 8 週（w-8..w-1）的有效單堂時長以取得個人平常時長基準
  const priorValidMinutes: number[] = [];
  for (const d of myDays) {
    if (d.date < addDays(week, -56) || d.date >= week) continue;
    if (dayStatus(db, d, idx).status !== "done") continue;
    const dur = resolveDayDuration(db, d, idx);
    if (dur.minutes !== null) priorValidMinutes.push(dur.minutes);
  }
  const typicalMinutes = priorValidMinutes.length >= 2 ? Math.round(median(priorValidMinutes)!) : null;

  const srpeSessions: SrpeSessionRow[] = [];
  const durationSessions: DurationSessionRow[] = [];

  weekDays.forEach((d, i) => {
    const dayNo = i + 1;
    const st = dayStatus(db, d, idx).status;
    const isDone = st === "done";
    const title = displayDayTitle(d.title);
    const label = `D${dayNo}${title ? ` ${title}` : ""}`;
    const dur = resolveDayDuration(db, d, idx);
    const effMinutes = isDone ? dur.minutes : null;
    const effSource = isDone ? dur.source : null;
    const srpeVal = isDone && typeof d.sessionRpe === "number" && d.sessionRpe >= 0 ? d.sessionRpe : null;
    const loadAu = srpeVal !== null && effMinutes !== null ? Math.round(srpeVal * effMinutes) : null;

    srpeSessions.push({
      dayId: d.id,
      dayNo,
      label,
      status: st,
      sessionRpe: srpeVal,
      minutes: effMinutes,
      durationSource: effSource,
      loadAu,
    });

    const refMin = typicalMinutes;
    const overrunPct =
      effMinutes !== null && refMin !== null && refMin > 0
        ? r1(((effMinutes - refMin) / refMin) * 100)
        : null;
    const isOver = overrunPct !== null && overrunPct > overrunThresholdPct;

    const dayRxs = weekRxs.filter((p) => p.dayId === d.id);
    const longRestAccessories = isDone
      ? dayRxs.filter((p) => !p.isMain && restStat(db, p.id, false, idx)?.long).map((p) => p.exercise)
      : [];

    durationSessions.push({
      dayId: d.id,
      dayNo,
      label,
      status: st,
      actualMinutes: effMinutes,
      source: effSource,
      hasBreak: isDone ? dur.hasBreak : false,
      batchLogged: isDone ? dur.batchLogged : false,
      referenceMinutes: refMin,
      referenceKind: refMin !== null ? "typical" : null,
      overrunPct,
      isOver,
      longRestAccessories,
    });
  });

  // 8 週 sRPE 歷史（使用一致的 sessionRpe × 有效時長，僅計已完成訓練日）
  const weekSrpeLoad = (ws: string): number => {
    const we = addDays(ws, 6);
    let sum = 0;
    for (const d of myDays) {
      if (d.date < ws || d.date > we) continue;
      if (dayStatus(db, d, idx).status !== "done") continue;
      if (!(typeof d.sessionRpe === "number" && d.sessionRpe >= 0)) continue;
      const dur = resolveDayDuration(db, d, idx);
      if (dur.minutes !== null) sum += d.sessionRpe * dur.minutes;
    }
    return Math.round(sum);
  };

  const history8Weeks = Array.from({ length: 8 }, (_, i) => {
    const ws = addDays(week, -7 * (7 - i));
    return {
      week: ws,
      label: weekLabelOf(db, studentId, ws) ?? md(ws),
      loadAu: weekSrpeLoad(ws),
    };
  });

  const recordedSrpe = srpeSessions.filter((s) => s.loadAu !== null);
  const weeklyLoadAu = recordedSrpe.length > 0 ? recordedSrpe.reduce((a, s) => a + (s.loadAu ?? 0), 0) : null;
  const rpeOnlySessions = srpeSessions.filter((s) => s.sessionRpe !== null);
  const avgSessionRpe = rpeOnlySessions.length ? r1(mean(rpeOnlySessions.map((s) => s.sessionRpe!))!) : null;
  const minsSessions = durationSessions.filter((s) => s.actualMinutes !== null);
  const totalMinutes = minsSessions.length ? minsSessions.reduce((a, s) => a + (s.actualMinutes ?? 0), 0) : null;

  const prior4Srpe = history8Weeks.slice(3, 7).filter((w) => w.loadAu > 0);
  const chronicLoadAu = prior4Srpe.length >= 2 ? Math.round(mean(prior4Srpe.map((w) => w.loadAu))!) : null;
  const lastWeekLoadAu = history8Weeks[6].loadAu > 0 ? history8Weeks[6].loadAu : null;
  const acwr =
    weeklyLoadAu !== null && chronicLoadAu !== null && chronicLoadAu > 0
      ? r2(weeklyLoadAu / chronicLoadAu)
      : null;

  let srpeFlag: ReportFlag = "none";
  if (recordedSrpe.length > 0) {
    if (acwr !== null && (acwr > 1.5 || acwr < 0.6)) srpeFlag = "red";
    else if (
      (acwr !== null && (acwr > 1.3 || acwr < 0.8)) ||
      (doneDays > 0 && recordedSrpe.length < doneDays)
    ) {
      srpeFlag = "yellow";
    } else {
      srpeFlag = "green";
    }
  }

  let srpeSummary = "本週未記錄單次 RPE 與對應時長，無法計算 sRPE 負荷。";
  if (weeklyLoadAu !== null) {
    const partial = doneDays > recordedSrpe.length ? `（僅 ${recordedSrpe.length}/${doneDays} 堂有完整紀錄）` : "";
    const acwrText =
      acwr !== null
        ? `，急慢性負荷比（ACWR）${acwr}（慢性基準 ${chronicLoadAu} AU）`
        : "，歷史 sRPE 不足 2 週暫不計算 ACWR";
    srpeSummary = `本週總負荷 ${weeklyLoadAu} AU${partial}，平均整堂課 RPE ${avgSessionRpe}${acwrText}。`;
  }

  const srpeSection: SrpeSection = {
    flag: srpeFlag,
    completedDays: doneDays,
    recordedDays: recordedSrpe.length,
    weeklyLoadAu,
    avgSessionRpe,
    totalMinutes,
    lastWeekLoadAu,
    chronicLoadAu,
    chronicWeeksCount: prior4Srpe.length,
    acwr,
    sessions: srpeSessions,
    history8Weeks,
    summary: srpeSummary,
  };

  // Section 6: Duration
  const avgActualMinutes = minsSessions.length ? Math.round(mean(minsSessions.map((s) => s.actualMinutes!))!) : null;
  const overrunSessions = durationSessions.filter((s) => s.isOver);
  const severeOverrun = durationSessions.some(
    (s) => s.overrunPct !== null && s.overrunPct >= overrunThresholdPct * 2,
  );

  let durationFlag: ReportFlag = "none";
  if (minsSessions.length > 0) {
    if (severeOverrun || overrunSessions.length >= 2) durationFlag = "red";
    else if (overrunSessions.length === 1 || typicalMinutes === null) durationFlag = "yellow";
    else durationFlag = "green";
  }

  let durationSummary = "本週無有效單堂時長紀錄（未填課後時長，或組數為同時間批次補登）。";
  if (minsSessions.length > 0) {
    if (typicalMinutes === null) {
      durationSummary = `本週已記錄 ${minsSessions.length} 堂課，平均 ${avgActualMinutes} 分鐘（共 ${totalMinutes} 分鐘）；過往時長紀錄未滿 2 堂，尚無個人平常時長基準可對照超時。`;
    } else if (overrunSessions.length === 0) {
      durationSummary = `本週平均每堂 ${avgActualMinutes} 分鐘（平常基準 ${typicalMinutes} 分鐘），皆在超時門檻 +${overrunThresholdPct}% 以內。`;
    } else {
      durationSummary = `本週有 ${overrunSessions.length} 堂課超過平常基準（${typicalMinutes} 分鐘）達 +${overrunThresholdPct}% 以上：${overrunSessions.map((s) => `${s.label} ${s.actualMinutes} 分（+${s.overrunPct}%）`).join("、")}。`;
    }
  }

  const durationSection: DurationSection = {
    flag: durationFlag,
    overrunThresholdPct,
    completedSessions: doneDays,
    recordedSessions: minsSessions.length,
    totalActualMinutes: totalMinutes,
    avgActualMinutes,
    typicalMinutes,
    priorSessionsCount: priorValidMinutes.length,
    overrunCount: overrunSessions.length,
    sessions: durationSessions,
    summary: durationSummary,
  };

  // =========================================================================
  // 7. 恢復整合（靜態心跳、HRV、睡眠、痠痛與疼痛、握力基準、晨檢體感）
  // =========================================================================
  const buildRecoveryMetric = (
    key: RecoveryMetricItem["key"],
    label: string,
    unit: string,
    evalFlag: (cur: number, base: number | null, delta: number | null, deltaPct: number | null) => {
      flag: ReportFlag;
      verdict: string;
    },
  ): RecoveryMetricItem => {
    const curVals = weekReadiness.map((r) => r[key]).filter((v): v is number => typeof v === "number" && v > 0);
    const baseVals = baseWindow.rows.map((r) => r[key]).filter((v): v is number => typeof v === "number" && v > 0);
    const baseMed = baseVals.length >= MIN_BASELINE_POINTS ? r1(median(baseVals)!) : null;
    if (!curVals.length) {
      return {
        key,
        label,
        unit,
        recorded: false,
        daysLogged: 0,
        currentAvg: null,
        baselineMedian: baseMed,
        baselineCount: baseVals.length,
        delta: null,
        deltaPct: null,
        flag: "none",
        verdict: baseMed !== null ? `本週未記錄（個人基準 ${baseMed} ${unit}）` : "本週未記錄，且尚無個人基準",
      };
    }
    const curAvg = r1(mean(curVals)!);
    const delta = baseMed !== null ? r1(curAvg - baseMed) : null;
    const dPct = baseMed !== null ? pctChange(curAvg, baseMed) : null;
    const { flag, verdict } = evalFlag(curAvg, baseMed, delta, dPct);
    return {
      key,
      label,
      unit,
      recorded: true,
      daysLogged: curVals.length,
      currentAvg: curAvg,
      baselineMedian: baseMed,
      baselineCount: baseVals.length,
      delta,
      deltaPct: dPct,
      flag,
      verdict,
    };
  };

  const rhrMetric = buildRecoveryMetric("restingHr", "靜態心跳", "bpm", (cur, base, delta) => {
    if (base === null || delta === null) return { flag: "green", verdict: `本週平均 ${cur} bpm（基準累積中）` };
    if (delta >= 5) return { flag: "red", verdict: `比個人基準高 ${signed(delta)} bpm，交感神經負荷偏高` };
    if (delta >= 3) return { flag: "yellow", verdict: `比個人基準略高 ${signed(delta)} bpm，留意疲勞` };
    return { flag: "green", verdict: `與個人基準（${base} bpm）相近或更佳` };
  });

  const hrvMetric = buildRecoveryMetric("hrv", "HRV", "ms", (cur, base, _delta, dPct) => {
    if (base === null || dPct === null) return { flag: "green", verdict: `本週平均 ${cur} ms（基準累積中）` };
    if (dPct <= -12) return { flag: "red", verdict: `比個人基準低 ${Math.abs(dPct)}%，恢復明顯受壓` };
    if (dPct <= -7) return { flag: "yellow", verdict: `比個人基準低 ${Math.abs(dPct)}%，建議留意恢復` };
    return { flag: "green", verdict: `維持在個人基準（${base} ms）正常範圍` };
  });

  const sleepRecMetric = buildRecoveryMetric("sleepHours", "睡眠", "小時", (cur, base, delta) => {
    if (cur < 6 || (delta !== null && delta <= -1.0)) {
      return { flag: "red", verdict: `平均 ${cur} 小時${delta !== null ? `（較基準 ${signed(delta)} 小時）` : ""}，睡眠明顯不足` };
    }
    if (cur < 6.75 || (delta !== null && delta <= -0.75)) {
      return { flag: "yellow", verdict: `平均 ${cur} 小時${delta !== null ? `（較基準 ${signed(delta)} 小時）` : ""}，略偏少` };
    }
    return { flag: "green", verdict: base !== null ? `平均 ${cur} 小時（基準 ${base} 小時），充足` : `平均 ${cur} 小時，充足` };
  });

  const soreMetric = buildRecoveryMetric("soreness", "肌肉痠痛", "/5", (cur, _base, delta) => {
    if (cur >= 4.2 || (delta !== null && delta >= 1.5)) return { flag: "red", verdict: `平均 ${cur}/5，全身痠痛感偏高` };
    if (cur >= 3.5 || (delta !== null && delta >= 1.0)) return { flag: "yellow", verdict: `平均 ${cur}/5，有一定累積痠痛` };
    return { flag: "green", verdict: `平均 ${cur}/5，痠痛可控` };
  });

  const gripMetric = buildRecoveryMetric("gripKg", "握力基準", "kg", (cur, base, _delta, dPct) => {
    if (base === null || dPct === null) return { flag: "green", verdict: `本週平均 ${cur} kg（需滿 3 次歷史紀錄建立基準）` };
    if (dPct <= -10) return { flag: "red", verdict: `較個人基準（${base} kg）下降 ${Math.abs(dPct)}%，中樞神經疲勞訊號` };
    if (dPct <= -5) return { flag: "yellow", verdict: `較個人基準（${base} kg）略降 ${Math.abs(dPct)}%` };
    return { flag: "green", verdict: `維持在個人基準（${base} kg，${signed(dPct)}%）` };
  });

  const bodyFeelMetric = buildRecoveryMetric("bodyFeel", "晨檢體感", "/5", (cur) => {
    if (cur <= 2.0) return { flag: "red", verdict: `平均 ${cur}/5，主觀體感偏低` };
    if (cur < 3.0) return { flag: "yellow", verdict: `平均 ${cur}/5，體感普通偏累` };
    return { flag: "green", verdict: `平均 ${cur}/5，主觀精神與體感良好` };
  });

  const coreMetrics: RecoveryMetricItem[] = [rhrMetric, hrvMetric, sleepRecMetric, soreMetric, gripMetric];
  const recoveryMetrics: RecoveryMetricItem[] = bodyFeelMetric.recorded
    ? [...coreMetrics, bodyFeelMetric]
    : coreMetrics;

  // 疼痛整合
  const weekPains = (db.pains ?? [])
    .filter((p) => p.studentId === studentId && p.date >= week && p.date <= end)
    .sort((a, b) => a.date.localeCompare(b.date));
  const painGroups = new Map<string, typeof weekPains>();
  for (const p of weekPains) {
    const k = `${p.area}|${p.side ?? ""}`;
    painGroups.set(k, [...(painGroups.get(k) ?? []), p]);
  }
  const painItems: PainSummaryItem[] = [...painGroups.values()]
    .map((rows) => {
      const first = rows[0];
      const last = rows[rows.length - 1];
      const areaMeta = PAIN_AREAS.find((a) => a.key === last.area);
      const prevRows = (db.pains ?? []).filter(
        (p) =>
          p.studentId === studentId &&
          p.area === last.area &&
          p.side === last.side &&
          p.date >= prevWeek &&
          p.date < week,
      );
      const refFirstLevel = prevRows.length ? prevRows[prevRows.length - 1].level : first.level;
      return {
        area: last.area,
        label: areaLabel(last.area, last.side),
        days: new Set(rows.map((r) => r.date)).size,
        maxLevel: Math.max(...rows.map((r) => r.level)),
        latestLevel: last.level,
        trend: last.level < refFirstLevel ? ("better" as const) : last.level > refFirstLevel ? ("worse" as const) : ("same" as const),
        relatedLifts: (areaMeta?.lifts ?? []).map((l) => LIFT_LABEL[l]),
      };
    })
    .sort((a, b) => b.maxLevel - a.maxLevel);

  const persistent = persistentPains(db, studentId, end);
  let painFlag: ReportFlag = "green";
  if (painItems.some((p) => p.maxLevel >= 6) || persistent.some((p) => p.trend === "worse" || p.lastLevel >= 5)) {
    painFlag = "red";
  } else if (painItems.some((p) => p.maxLevel >= 3 || p.days >= 2) || persistent.length > 0) {
    painFlag = "yellow";
  }

  const missingMetrics = coreMetrics.filter((m) => !m.recorded).map((m) => m.label);
  const recordedCoreCount = coreMetrics.filter((m) => m.recorded).length;
  const feelingVals = weekDays.map((d) => d.feeling).filter((f): f is number => typeof f === "number" && f >= 1);
  const avgSessionFeeling = feelingVals.length ? r1(mean(feelingVals)!) : null;

  const recReasons: string[] = [];
  for (const m of recoveryMetrics) {
    if (m.flag === "red" || m.flag === "yellow") recReasons.push(`${m.label}：${m.verdict}`);
  }
  for (const p of painItems) {
    const tLabel = p.trend === "better" ? "好轉中" : p.trend === "worse" ? "加劇" : "持平";
    recReasons.push(`${p.label}不適最高 ${p.maxLevel}/10（${p.days} 天，${tLabel}）`);
  }
  if (avgSessionFeeling !== null && avgSessionFeeling <= 2.2) {
    recReasons.push(`課後整體感覺偏低（平均 ${avgSessionFeeling}/5）`);
  }

  let recoveryFlag: ReportFlag = "none";
  let recoveryStatusLabel = "尚無恢復紀錄";
  if (recordedCoreCount > 0 || painItems.length > 0 || bodyFeelMetric.recorded) {
    const redCount =
      recoveryMetrics.filter((m) => m.flag === "red").length + (painFlag === "red" ? 1 : 0);
    const warnCount =
      recoveryMetrics.filter((m) => m.flag === "yellow").length +
      (painFlag === "yellow" ? 1 : 0) +
      (avgSessionFeeling !== null && avgSessionFeeling <= 2.2 ? 1 : 0);

    if (redCount >= 1 || warnCount >= 2) {
      recoveryFlag = "red";
      recoveryStatusLabel = "疲勞累積，需優先處理恢復";
    } else if (warnCount === 1) {
      recoveryFlag = "yellow";
      recoveryStatusLabel = "局部指標需留意";
    } else {
      recoveryFlag = "green";
      recoveryStatusLabel = "整體恢復良好";
    }
  }

  const recoverySection: RecoverySection = {
    flag: recoveryFlag,
    statusLabel: recoveryStatusLabel,
    readinessDaysLogged: weekReadiness.length,
    avgSessionFeeling,
    metrics: recoveryMetrics,
    pains: painItems,
    persistentCount: persistent.length,
    missingMetrics,
    reasons: recReasons,
    summary:
      recoveryFlag === "none"
        ? "本週晨檢與疼痛回報皆未記錄。"
        : `${recoveryStatusLabel}${recReasons.length ? `（${recReasons.slice(0, 3).join("；")}）` : ""}。`,
  };

  // =========================================================================
  // 8. 輔助項整體進步
  // =========================================================================
  interface AccBucket {
    sets: number;
    topKg: number;
    topReps: number;
    tonnageKg: number;
    totalReps: number;
  }
  const accByExWeek = new Map<string, Map<string, AccBucket>>();
  const accWeekTonnage = (ws: string): number => {
    const we = addDays(ws, 6);
    let ton = 0;
    for (const s of mySets) {
      if (!s.isWorking || s.isTest || !(s.reps >= 1)) continue;
      const rx = rxById.get(s.prescriptionId);
      const day = rx && dayById.get(rx.dayId);
      if (!rx || !day || rx.isMain || day.date < ws || day.date > we) continue;
      if (s.loadKg > 0) ton += s.loadKg * s.reps;
    }
    return Math.round(ton);
  };

  for (const s of mySets) {
    if (!s.isWorking || s.isTest || s.substitute || !(s.reps >= 1)) continue;
    const rx = rxById.get(s.prescriptionId);
    const day = rx && dayById.get(rx.dayId);
    if (!rx || !day || rx.isMain) continue;
    const ws = weekStart(day.date);
    if (ws < addDays(week, -28) || ws > week) continue;
    const name = rx.exercise.trim();
    const byW = accByExWeek.get(name) ?? new Map<string, AccBucket>();
    const b = byW.get(ws) ?? { sets: 0, topKg: 0, topReps: 0, tonnageKg: 0, totalReps: 0 };
    b.sets += 1;
    b.totalReps += s.reps;
    if (s.loadKg > 0) b.tonnageKg += s.loadKg * s.reps;
    if (s.loadKg > b.topKg || (s.loadKg === b.topKg && s.reps > b.topReps)) {
      b.topKg = s.loadKg;
      b.topReps = s.reps;
    }
    byW.set(ws, b);
    accByExWeek.set(name, byW);
  }

  const weekAccRxs = weekRxs.filter((p) => !p.isMain);
  const accPrescribedSets = weekAccRxs.reduce((a, p) => a + p.sets, 0);
  const accNamesThisWeek = new Set<string>([
    ...weekAccRxs.map((p) => p.exercise.trim()),
    ...[...accByExWeek.entries()].filter(([, m]) => m.has(week)).map(([name]) => name),
  ]);

  const accItems: AccessoryItemProgress[] = [];
  const accCounts = { up: 0, same: 0, down: 0, first: 0 };
  let accWorkingSets = 0;

  for (const name of accNamesThisWeek) {
    const byW = accByExWeek.get(name);
    const cur = byW?.get(week);
    const prescribedForEx = weekAccRxs.filter((p) => p.exercise.trim() === name).reduce((a, p) => a + p.sets, 0);
    if (!cur) continue;
    accWorkingSets += cur.sets;
    const prevEntry = byW
      ? [...byW.entries()]
          .filter(([ws]) => ws < week)
          .sort(([a], [b]) => b.localeCompare(a))[0] ?? null
      : null;
    const prevWs = prevEntry?.[0] ?? null;
    const prev = prevEntry?.[1] ?? null;
    const isBw = cur.topKg === 0 && (!prev || prev.topKg === 0);

    let trend: AccessoryItemProgress["trend"] = "first";
    let volPct: number | null = null;
    let detail = "";

    if (!prev) {
      trend = "first";
      detail = isBw ? `首次記錄：最重組自重 × ${cur.topReps} 下（共 ${cur.totalReps} 下）` : `首次記錄：${cur.topKg} kg × ${cur.topReps}（容量 ${Math.round(cur.tonnageKg)} kg）`;
    } else if (isBw) {
      volPct = pctChange(cur.totalReps, prev.totalReps);
      if (cur.topReps > prev.topReps || (cur.topReps === prev.topReps && cur.totalReps > prev.totalReps)) {
        trend = "up";
      } else if (cur.topReps < prev.topReps || cur.totalReps < prev.totalReps * 0.95) {
        trend = "down";
      } else {
        trend = "same";
      }
      detail = `自重單組最高 ${cur.topReps} 下（前次 ${prev.topReps} 下），總次數 ${cur.totalReps} 下${volPct !== null ? `（${signed(volPct)}%）` : ""}`;
    } else {
      volPct = prev.tonnageKg > 0 ? pctChange(cur.tonnageKg, prev.tonnageKg) : null;
      if (
        cur.topKg > prev.topKg ||
        (cur.topKg === prev.topKg && cur.topReps > prev.topReps) ||
        (cur.topKg === prev.topKg && cur.topReps === prev.topReps && (volPct ?? 0) >= 5)
      ) {
        trend = "up";
      } else if (cur.topKg < prev.topKg || (cur.topKg === prev.topKg && cur.topReps < prev.topReps && (volPct ?? 0) <= -5)) {
        trend = "down";
      } else {
        trend = "same";
      }
      detail = `頂組 ${cur.topKg} kg × ${cur.topReps}（前次 ${prev.topKg} kg × ${prev.topReps}）${volPct !== null ? `，容量 ${signed(volPct)}%` : ""}`;
    }
    accCounts[trend] += 1;
    accItems.push({
      exercise: name,
      isBodyweight: isBw,
      sets: cur.sets,
      prescribedSets: prescribedForEx,
      topKg: cur.topKg,
      topReps: cur.topReps,
      tonnageKg: Math.round(cur.tonnageKg),
      totalReps: cur.totalReps,
      prevWeek: prevWs,
      prevTopKg: prev?.topKg ?? null,
      prevTopReps: prev?.topReps ?? null,
      prevTonnageKg: prev ? Math.round(prev.tonnageKg) : null,
      prevTotalReps: prev?.totalReps ?? null,
      volumeChangePct: volPct,
      trend,
      detail,
    });
  }

  const accTonnageKg = accWeekTonnage(week);
  const accLastWeekTonnageKg = accWeekTonnage(prevWeek);
  const accPast4 = past4Weeks.map(accWeekTonnage).filter((t) => t > 0);
  const accAvg4TonnageKg = accPast4.length >= 2 ? Math.round(mean(accPast4)!) : null;
  const accTonnageChangePct = accLastWeekTonnageKg > 0 ? pctChange(accTonnageKg, accLastWeekTonnageKg) : null;
  const accTonnageVsAvg4Pct = accAvg4TonnageKg && accAvg4TonnageKg > 0 ? pctChange(accTonnageKg, accAvg4TonnageKg) : null;

  let accFlag: ReportFlag = "none";
  if (accItems.length > 0) {
    const lowCompletion = accPrescribedSets > 0 && accWorkingSets / accPrescribedSets < 0.8;
    if (accCounts.down > accCounts.up && accCounts.down >= 2) accFlag = "red";
    else if (accCounts.down > 0 || lowCompletion) accFlag = "yellow";
    else accFlag = "green";
  }

  const accSummary =
    accItems.length === 0
      ? "本週尚無輔助項正式組紀錄。"
      : `共執行 ${accItems.length} 項輔助動作（${accWorkingSets}${accPrescribedSets ? `/${accPrescribedSets}` : ""} 組）：進步 ${accCounts.up} 項、持平 ${accCounts.same} 項、下滑 ${accCounts.down} 項${accCounts.first ? `、首次記錄 ${accCounts.first} 項` : ""}${accTonnageChangePct !== null ? `；負重總容量較上週 ${signed(accTonnageChangePct)}%` : ""}。`;

  const accessoriesSection: AccessoriesSection = {
    flag: accFlag,
    workingSets: accWorkingSets,
    prescribedSets: accPrescribedSets,
    tonnageKg: accTonnageKg,
    lastWeekTonnageKg: accLastWeekTonnageKg,
    tonnageChangePct: accTonnageChangePct,
    avg4TonnageKg: accAvg4TonnageKg,
    tonnageVsAvg4Pct: accTonnageVsAvg4Pct,
    counts: accCounts,
    items: accItems,
    summary: accSummary,
  };

  // =========================================================================
  // 9. 六大動作模式發展比例與容量平衡
  // =========================================================================
  const sixPatterns = buildSixPatternsReport(db, studentId, week);

  // =========================================================================
  // 整體總結、下週重點調整建議與缺漏資料清單
  // =========================================================================
  const dataGaps: string[] = [];
  if (rpeSection.sets === 0) dataGaps.push("主項實際 RPE（未勾選或無主項紀錄）");
  if (sleepSection.daysLogged === 0) dataGaps.push("睡眠時數（未記錄）");
  if (srpeSection.recordedDays === 0) dataGaps.push("單次 sRPE（未記錄單次 RPE 0 或 4 至 10）");
  else if (doneDays > srpeSection.recordedDays) dataGaps.push(`部分訓練日缺少單次 sRPE（僅記錄 ${srpeSection.recordedDays}/${doneDays} 堂）`);
  if (srpeSection.recordedDays > 0 && srpeSection.acwr === null) dataGaps.push("急慢性負荷比 ACWR（歷史 sRPE 未滿 2 週）");
  if (durationSection.recordedSessions === 0) dataGaps.push("單堂訓練時長（未記錄分鐘數，或組數為同時間批次補登）");
  else if (durationSection.typicalMinutes === null) dataGaps.push("個人平常訓練時長基準（歷史時長未滿 2 堂，且系統未強制填寫計畫時長）");
  for (const m of recoverySection.missingMetrics) {
    if (m !== "睡眠") dataGaps.push(`晨檢${m}（未記錄）`);
  }

  const highlights: string[] = [];
  if (prs.length > 0) highlights.push(`本週突破紀錄：${prs.join("、")}`);
  for (const l of trainedLifts) {
    if (l.topDeltaPct !== null && l.topDeltaPct > 0 && l.flag === "green") {
      highlights.push(`${l.label}頂組推進至 ${l.topKg} kg（${signed(l.topDeltaPct)}%），${l.curveStatusLabel}`);
    }
  }
  if (accCounts.up > 0 && accCounts.up >= accCounts.down) {
    highlights.push(`輔助項整體有 ${accCounts.up} 項負荷或次數進步`);
  }
  if (recoverySection.flag === "green" && recoverySection.readinessDaysLogged >= 3) {
    highlights.push("晨檢恢復指標穩定維持在個人基準範圍");
  }

  const nextWeekActions: string[] = [];
  for (const l of trainedLifts) {
    if (l.curveStatus === "fatigue" || l.curveStatus === "over") {
      nextWeekActions.push(`${l.label}本週${l.curveStatusLabel}，下週建議先穩住重量${l.nextWeek ? `（參考頂組 ${l.nextWeek.loadKg} kg）` : ""}，不急著加組或加重`);
    } else if (l.curveStatus === "stall") {
      nextWeekActions.push(`${l.label}連續持平停滯，下週可考慮轉換次數區間、組數或變化式刺激`);
    } else if (l.nextWeek && l.nextWeek.ratePct > 0) {
      nextWeekActions.push(`${l.label}吸收良好，下週頂組可參考推進至 ${l.nextWeek.loadKg} kg（${signed(l.nextWeek.ratePct)}%）`);
    }
  }
  if (recoverySection.flag === "red") {
    nextWeekActions.push(`優先處理恢復警訊（${recoverySection.reasons.slice(0, 2).join("、")}），必要時將主項控制在重量區間下緣`);
  } else if (sleepSection.flag === "red") {
    nextWeekActions.push(`督促改善睡眠（本週平均 ${sleepSection.avgHours} 小時），避免高強度推進期恢復跟不上`);
  }
  if (srpeSection.acwr !== null && srpeSection.acwr > 1.3) {
    nextWeekActions.push(`本週 sRPE 急慢性比達 ${srpeSection.acwr}，下週總容量建議先不再往上疊加`);
  }
  if (durationSection.overrunCount > 0) {
    nextWeekActions.push(`留意訓練節奏，本週有 ${durationSection.overrunCount} 堂課時長超過平常基準 +${overrunThresholdPct}%，可檢查輔助項組間休息`);
  }
  if (sixPatterns.balance.flag === "red" || sixPatterns.balance.flag === "yellow") {
    const firstNote = sixPatterns.balance.notes[0];
    if (firstNote) nextWeekActions.push(firstNote);
  }
  if (nextWeekActions.length === 0) {
    nextWeekActions.push("各項負荷與恢復指標平穩，下週可依既定週期節奏推進。");
  }

  const sectionFlags: ReportFlag[] = [
    rpeSection.flag,
    sleepSection.flag,
    loadProgression.flag,
    e1rmSection.flag,
    srpeSection.flag,
    durationSection.flag,
    recoverySection.flag,
    accessoriesSection.flag,
    sixPatterns.balance.flag,
    sixPatterns.developmentFlag,
  ];
  const overallFlag = worstFlag(sectionFlags);

  const compText =
    plannedDays === 0
      ? "本週尚未排定訓練日"
      : `完成 ${doneDays}/${plannedDays} 天訓練${skippedDays > 0 ? `（${skippedDays} 天標記沒練）` : ""}${todoDays > 0 ? `，尚有 ${todoDays} 天待完成` : ""}`;

  const verdictText =
    overallFlag === "red"
      ? "有明顯疲勞、超標或失衡訊號需下週調整"
      : overallFlag === "yellow"
        ? "整體推進穩定，有局部指標需留意"
        : overallFlag === "green"
          ? "負荷吸收與恢復狀態良好"
          : "資料紀錄尚不完整";

  return {
    studentId,
    studentName,
    week,
    end,
    weekLabel,
    cycle,
    completion: {
      plannedDays,
      doneDays,
      skippedDays,
      todoDays,
      isComplete,
      plannedSets,
      doneSets,
    },
    prs,
    studentNotes,
    overall: {
      flag: overallFlag,
      headline: `${compText}，${verdictText}。`,
      highlights: highlights.slice(0, 4),
      nextWeekActions: nextWeekActions.slice(0, 4),
      dataGaps,
    },
    rpe: rpeSection,
    sleep: sleepSection,
    loadProgression,
    e1rm: e1rmSection,
    srpe: srpeSection,
    duration: durationSection,
    recovery: recoverySection,
    accessories: accessoriesSection,
    sixPatterns,
  };
}

/**
 * 在學員按下「完成課表」或「這天沒練」時觸發（allowTrigger 預設 true），
 * 或在記錄／修改組數與修改課後摘要時僅刷新已存在的週報快照（allowTrigger = false）：
 * - 只有當該週所有排定訓練日皆已按下「完成課表」或「這天沒練」（且至少 1 天按「完成課表」）時，才自動建立週報並通知教練；
 * - 僅逐組記滿組數不會自動觸發建立週報；
 * - 若該週先前已建立週報，後續修改組數或課後紀錄會原地刷新快照，不重複發送通知。
 */
export function syncStudentWeeklyReport(
  db: Database,
  studentId: string,
  dayId: string,
  opts: { today?: string; now?: Date; allowTrigger?: boolean } = {},
): { triggered: boolean; record: StudentWeeklyReportRecord | null } {
  const day = db.days.find((d) => d.id === dayId && d.studentId === studentId);
  if (!day) return { triggered: false, record: null };
  const week = weekStart(day.date);
  const now = opts.now ?? new Date();
  const nowIso = now.toISOString();
  const today = opts.today ?? todayTaipei(now);
  const allowTrigger = opts.allowTrigger !== false;
  const triggerReady = allowTrigger && isStudentWeekTriggerComplete(db, studentId, week);

  const list = db.studentWeeklyReports ?? (db.studentWeeklyReports = []);
  const existing = list.find((r) => r.studentId === studentId && r.week === week) ?? null;

  if (!triggerReady) {
    if (existing) {
      const report = buildStudentWeeklyReport(db, studentId, week, today);
      const hash = reportInputHash(report);
      existing.report = report;
      existing.generatedAt = nowIso;
      if (existing.inputHash !== hash) {
        existing.inputHash = hash;
        existing.aiSummary = null;
      }
    }
    return { triggered: false, record: existing };
  }

  const report = buildStudentWeeklyReport(db, studentId, week, today);
  const hash = reportInputHash(report);

  if (!existing) {
    const created: StudentWeeklyReportRecord = {
      id: newId("swr"),
      studentId,
      week,
      version: 1,
      trigger: "auto",
      firstCompletedAt: nowIso,
      generatedAt: nowIso,
      inputHash: hash,
      report,
      aiSummary: null,
    };
    list.push(created);
    return { triggered: true, record: created };
  }

  const firstTimeComplete = existing.firstCompletedAt === null;
  existing.report = report;
  existing.generatedAt = nowIso;
  if (existing.inputHash !== hash) {
    existing.inputHash = hash;
    existing.aiSummary = null;
  }
  if (firstTimeComplete) {
    existing.firstCompletedAt = nowIso;
    existing.trigger = "auto";
  }
  return { triggered: firstTimeComplete, record: existing };
}

/**
 * 教練手動產生或重新產生某位學員任一週的週報：
 * 每位學員每週固定存一筆（原地替換並將 version + 1，同時清除舊 AI 快取以便重算）。
 */
export function saveManualStudentWeeklyReport(
  db: Database,
  studentId: string,
  rawWeek: string,
  opts: { today?: string; now?: Date; overrunThresholdPct?: number } = {},
): StudentWeeklyReportRecord | null {
  if (!db.students.some((s) => s.id === studentId)) return null;
  const now = opts.now ?? new Date();
  const nowIso = now.toISOString();
  const today = opts.today ?? todayTaipei(now);
  const week = isDateKey(rawWeek) ? weekStart(rawWeek) : defaultReportWeek(db, studentId, today);
  const report = buildStudentWeeklyReport(db, studentId, week, today, {
    overrunThresholdPct: opts.overrunThresholdPct,
  });
  const hash = reportInputHash(report);

  const list = db.studentWeeklyReports ?? (db.studentWeeklyReports = []);
  const existing = list.find((r) => r.studentId === studentId && r.week === week);
  if (existing) {
    existing.version += 1;
    existing.trigger = "manual";
    existing.generatedAt = nowIso;
    existing.inputHash = hash;
    existing.report = report;
    existing.aiSummary = null;
    if (!existing.firstCompletedAt && report.completion.isComplete) {
      existing.firstCompletedAt = nowIso;
    }
    return existing;
  }

  const created: StudentWeeklyReportRecord = {
    id: newId("swr"),
    studentId,
    week,
    version: 1,
    trigger: "manual",
    firstCompletedAt: report.completion.isComplete ? nowIso : null,
    generatedAt: nowIso,
    inputHash: hash,
    report,
    aiSummary: null,
  };
  list.push(created);
  return created;
}
