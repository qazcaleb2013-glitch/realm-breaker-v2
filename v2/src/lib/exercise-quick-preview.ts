import { e1rm as genericE1rm, liftOf, type Lift } from "@/lib/analytics";
import { cycleWeekOf, pickCycle } from "@/lib/cycles";
import { addDays, weekStart } from "@/lib/dates";
import { targetLabel } from "@/lib/effort";
import { libraryFor, toCompetitionKg } from "@/lib/exercise-library";
import { displayDayTitle, dayNoAmong } from "@/lib/program";
import { roundPlate } from "@/lib/progression";
import { studentE1rm } from "@/lib/rpe-table";
import { rpeIsPicked } from "@/lib/rpe-target";
import { buildSetIndex, setsOfRxIds } from "@/lib/set-index";
import type { Database, Effort, Prescription, PrescriptionScheme, SetLog } from "@/lib/types";

export interface ExerciseQuickSet {
  id: string;
  /** 該週第幾個訓練日（1 起算） */
  dayNo: number;
  date: string;
  /** 正式組序號（從 1 起算，不含熱身組） */
  workingSetNo: number;
  loadKg: number;
  reps: number;
  rpe: number;
  rpePicked: boolean;
  rir?: number | null;
  mrs?: boolean | null;
  effort: Effort;
  isTopSet: boolean;
  e1rm: number | null;
}

export interface ExerciseTrendPoint {
  weekStart: string;
  /** 週期內為 "W1" 到 "W12"；無週期退回模式為 "MM/DD" */
  label: string;
  weekNo: number | null;
  /** 該週最高估計 1RM；未完成週次為 null（不填 0） */
  e1rm: number | null;
  /** 該週頂組重量（kg）；未完成週次為 null（不填 0） */
  topKg: number | null;
  topReps: number | null;
  /** 與 topKg 同一組（頂組）的實際自覺 RPE；未選 RPE 或 RPE 為 0 時為 null（不填 0、不借用他組） */
  topRpe: number | null;
  /** 該週處方目標 RPE（RPE 制且有效時有值，否則為 null） */
  targetRpe: number | null;
  /** 該週實際完成正式組數；未完成週次為 null（留白，不畫 0） */
  sets: number | null;
  /** 該週實際完成總噸位（kg）；未完成週次為 null（留白，不畫 0） */
  tonnageKg: number | null;
  isCurrent: boolean;
  isLastWeek: boolean;
  isPrevWeek: boolean;
  hasPlan: boolean;
  hasData: boolean;
}

export interface ExerciseCurrentPrescription {
  dayNo: number;
  date: string;
  dayTitle: string;
  isMain: boolean;
  sets: number;
  reps: number;
  effort: Effort;
  targetRpe: number;
  targetRir?: number;
  loadMinKg: number;
  loadMaxKg: number;
  plannedKg: number;
  scheme?: PrescriptionScheme;
  topSetReps?: number;
  backoffPct?: number;
  backoffRpe?: number;
  note: string;
  warmup?: string;
}

export type DaySlotStatus =
  | "ok"
  | "missing-day"
  | "skipped-day"
  | "no-exercise"
  | "substituted"
  | "no-logs";

export interface DaySlotSet {
  workingSetNo: number;
  /** 實際重量（kg）；自重或無負重時為 null，不畫假 0 */
  loadKg: number | null;
  reps: number;
  /** 有效實際 RPE（排除 0、default 與 MRS）；無效時為 null */
  rpe: number | null;
  effort: Effort;
  /** 該組所屬處方的目標 RPE（含 topset 與回拉組各自目標）；非 RPE 制為 null */
  targetRpe: number | null;
  /** 實際 RPE 減去處方目標 RPE；皆有效時有值 */
  rpeDeviation: number | null;
  isTopSet: boolean;
}

export interface DaySlotSummary {
  weekStart: string;
  weekLabel: string;
  dayNo: number;
  /** 例如 "W5 D1" */
  dayLabel: string;
  date: string | null;
  dayTitle: string | null;
  status: DaySlotStatus;
  substituteNames: string[];
  excludedSubstituteCount: number;
  /** 缺少訓練日／替代動作／無紀錄時的清楚說明（不含破折號） */
  statusMessage: string | null;
  sets: DaySlotSet[];
}

export interface PrescribedSetTarget {
  setNo: number;
  reps: number;
  effort: Effort;
  /** 處方重量中點（kg）；無指定重量（輔助項）為 null */
  plannedKg: number | null;
  loadMinKg: number | null;
  loadMaxKg: number | null;
  /** RPE 制目標 RPE（含 topset 與回拉組各自目標）；非 RPE 制為 null */
  targetRpe: number | null;
  isBackoff: boolean;
}

export interface SameDaySetComparisonRow {
  setNo: number;
  label: string;
  /**
   * 依模式對應：
   * - plan-day: primary = 上週同日 W(k-1) Dn 實做；targetRx = 本週 Wk Dn 處方；ref = 前週同日 W(k-2) Dn 實做
   * - latest-day: primary = 最近有紀錄日實做；compare = 前一週同日實做；ref = 前兩週同日實做
   */
  primary: DaySlotSet | null;
  compare: DaySlotSet | null;
  targetRx: PrescribedSetTarget | null;
  ref: DaySlotSet | null;
  /** 重量差異（kg），方向明示於 loadDeltaFormula */
  loadDeltaKg: number | null;
  /** RPE 差異，方向明示於 rpeDeltaFormula */
  rpeDelta: number | null;
  /** 該組不存在或缺少紀錄時的簡短說明 */
  missingNote: string | null;
}

export interface SameDayComparison {
  mode: "plan-day" | "latest-day";
  dayNo: number;
  /** 圖表標題，明確寫出比較的是哪兩天 */
  title: string;
  /** 明確標示重量差異是「誰減誰」 */
  loadDeltaFormula: string;
  /** 明確標示 RPE 差異是「誰減誰」 */
  rpeDeltaFormula: string;
  /** 本週處方是否包含排課頁未儲存的草稿調整 */
  isDraftPrescription: boolean;
  targetDayLabel: string | null;
  targetRxSets: PrescribedSetTarget[];
  targetRxSummary: string | null;
  targetRxRangeText: string | null;
  primaryDay: DaySlotSummary;
  compareDay: DaySlotSummary | null;
  refDay: DaySlotSummary | null;
  sets: SameDaySetComparisonRow[];
  summaryDelta: {
    avgLoadDeltaKg: number | null;
    avgRpeDelta: number | null;
    comparableLoadSets: number;
    comparableRpeSets: number;
  };
  notices: string[];
}

export interface RpeDeviationSetItem {
  workingSetNo: number;
  actualRpe: number | null;
  targetRpe: number | null;
  /** 實際 RPE 減去處方目標 RPE */
  deviation: number | null;
}

export interface ExerciseKeyMetrics {
  /** 明確標示這些數據屬於哪一週或哪一天，例如 "W5 D1"、"W6 D1"、"W5 全週" */
  scopeLabel: string;
  /** 相對強度：重量佔估計 1RM／最佳成績的百分比 */
  relativeIntensity: {
    /** 平均重量 ÷ 基準 1RM × 100（%） */
    avgPct: number | null;
    /** 頂組重量 ÷ 基準 1RM × 100（%） */
    topPct: number | null;
    /** 計算基準 1RM（kg） */
    reference1rmKg: number | null;
    /** 明確的計算基準名稱，例如 "本週期最佳估計 1RM"、"歷史最佳估計 1RM"、"手動最佳 1RM" */
    basisLabel: string | null;
    basisWeekLabel: string | null;
  };
  /** RPE 偏差：實際 RPE 減去處方目標 RPE（提供每組偏差與平均偏差） */
  rpeDeviation: {
    avg: number | null;
    validSets: number;
    perSet: RpeDeviationSetItem[];
  };
  /** 平均重量：總噸位除以總次數 */
  averageWeight: {
    avgKg: number | null;
    tonnageKg: number;
    totalReps: number;
  };
}

export interface ExerciseQuickPreview {
  studentId: string;
  studentName: string;
  exercise: string;
  matchedExercise: string;
  week: string;
  lastWeekStart: string;
  lastWeekLabel: string;
  prevWeekLabel: string;
  currentWeekLabel: string;
  cycle: {
    id: string;
    name: string;
    startWeek: string;
    weeks: number;
    currentWeekNo: number | null;
  } | null;
  /** 頂部主要圖表：同一訓練日逐組比較 */
  sameDayComparison: SameDayComparison | null;
  /** 三項關鍵強度數據：相對強度、RPE 偏差、平均重量 */
  keyMetrics: ExerciseKeyMetrics;
  lastWeekSets: ExerciseQuickSet[];
  /** 上週頂組（重量與同組 RPE）及與前一週的差異 */
  lastWeekTop: {
    loadKg: number | null;
    reps: number | null;
    rpe: number | null;
    prevLoadKg: number | null;
    prevReps: number | null;
    prevRpe: number | null;
    loadDeltaKg: number | null;
    rpeDelta: number | null;
    targetRpe: number | null;
  };
  lastWeekTotals: {
    sets: number;
    tonnageKg: number;
    prevSets: number | null;
    prevTonnageKg: number | null;
    setsDelta: number | null;
    tonnageDeltaKg: number | null;
    tonnageDeltaPct: number | null;
  };
  bestE1rm: {
    value: number | null;
    weekLabel: string | null;
    lastWeekValue: number | null;
    prevWeekValue: number | null;
    deltaKg: number | null;
  };
  trend: {
    mode: "cycle" | "all-available";
    points: ExerciseTrendPoint[];
    completedWeeks: number;
    plannedWeeks: number;
    /** 雙線圖目標 RPE 參考線數值（優先本週處方，其次上週，再其次最近有效 RPE 處方） */
    referenceTargetRpe: number | null;
  };
  currentPrescriptions: ExerciseCurrentPrescription[];
  hasAnyHistory: boolean;
}

export interface LivePrescriptionInput {
  dayNo: number;
  date: string;
  dayTitle: string;
  isMain: boolean;
  sets: number;
  reps: number;
  effort?: Effort;
  targetRpe: number;
  targetRir?: number;
  loadMinKg: number;
  loadMaxKg: number;
  plannedKg: number;
  scheme?: PrescriptionScheme;
  topSetReps?: number;
  backoffPct?: number;
  backoffRpe?: number;
  note: string;
  warmup?: string;
}

const r1 = (n: number) => Math.round(n * 10) / 10;
const r2 = (n: number) => Math.round(n * 100) / 100;
const mdLabel = (date: string) => `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`;
const normName = (s: string) => s.trim().replace(/\s+/g, "").toLowerCase();

function fmtKgRaw(n: number): string {
  const rounded = r2(n);
  return Number.isInteger(rounded) ? rounded.toLocaleString() : rounded.toString();
}

function validRpeTarget(effort: Effort, rpe: number): number | null {
  return effort === "rpe" && rpe > 0 && rpe <= 10 ? rpe : null;
}

interface TopSetCandidate {
  set: Pick<SetLog, "loadKg" | "reps" | "rpe">;
  rpePicked: boolean;
}

/**
 * 選出單週／單日頂組：重量最重優先，同重取次數較高，同重同次優先有選填有效 RPE 的組（再比 RPE 高低）。
 * 確保頂組重量與同組 RPE 永遠來自完全相同的那一組。
 */
function isBetterTopSet(a: TopSetCandidate, b: TopSetCandidate): boolean {
  if (a.set.loadKg !== b.set.loadKg) return a.set.loadKg > b.set.loadKg;
  if (a.set.reps !== b.set.reps) return a.set.reps > b.set.reps;
  if (a.rpePicked !== b.rpePicked) return a.rpePicked;
  return a.set.rpe > b.set.rpe;
}

function pickTopSet<T extends TopSetCandidate>(list: T[]): T | null {
  let best: T | null = null;
  for (const item of list) {
    if (!(item.set.loadKg > 0)) continue;
    if (!best || isBetterTopSet(item, best)) {
      best = item;
    }
  }
  return best;
}

/** 將單一處方展開為逐組目標（支援直排與 Top set 加回拉組）。 */
export function buildPrescribedSetTargets(
  rx: Pick<
    Prescription,
    | "isMain"
    | "sets"
    | "reps"
    | "effort"
    | "targetRpe"
    | "targetRir"
    | "loadMinKg"
    | "loadMaxKg"
    | "plannedKg"
    | "scheme"
    | "topSetReps"
    | "backoffPct"
    | "backoffRpe"
  >,
): PrescribedSetTarget[] {
  const count = Math.max(0, Math.round(rx.sets));
  if (count === 0) return [];
  const effort: Effort = rx.effort ?? "rpe";
  const isTop = rx.isMain && rx.scheme === "topset";
  const hasWeight = rx.isMain && (rx.loadMinKg > 0 || rx.loadMaxKg > 0 || rx.plannedKg > 0);
  const baseMin = hasWeight ? (rx.loadMinKg > 0 ? rx.loadMinKg : rx.plannedKg) : null;
  const baseMax = hasWeight ? (rx.loadMaxKg > 0 ? rx.loadMaxKg : rx.plannedKg) : null;
  const baseMid = hasWeight
    ? rx.plannedKg > 0
      ? r2(rx.plannedKg)
      : r2(((baseMin ?? 0) + (baseMax ?? 0)) / 2)
    : null;
  const pct = (rx.backoffPct ?? 85) / 100;

  return Array.from({ length: count }, (_, idx) => {
    const setNo = idx + 1;
    const isBackoff = isTop && setNo > 1;
    const reps = isTop && setNo === 1 ? rx.topSetReps ?? rx.reps : rx.reps;
    const rawRpe = isBackoff ? rx.backoffRpe ?? rx.targetRpe : rx.targetRpe;
    return {
      setNo,
      reps,
      effort,
      plannedKg:
        baseMid === null ? null : isBackoff ? roundPlate(baseMid * pct) : baseMid,
      loadMinKg:
        baseMin === null ? null : isBackoff ? roundPlate(baseMin * pct) : baseMin,
      loadMaxKg:
        baseMax === null ? null : isBackoff ? roundPlate(baseMax * pct) : baseMax,
      targetRpe: validRpeTarget(effort, rawRpe),
      isBackoff,
    };
  });
}

function summarizePrescriptionText(
  rx: Pick<
    Prescription,
    | "isMain"
    | "sets"
    | "reps"
    | "effort"
    | "targetRpe"
    | "targetRir"
    | "scheme"
    | "topSetReps"
    | "backoffPct"
    | "backoffRpe"
  >,
): string {
  if (rx.isMain && rx.scheme === "topset") {
    const backoffCount = Math.max(0, rx.sets - 1);
    const backoffRpe = rx.backoffRpe ?? rx.targetRpe;
    return `Top ${rx.topSetReps ?? 3} 下 @${rx.targetRpe} ＋ 回拉 ${backoffCount}×${rx.reps}（${rx.backoffPct ?? 85}% · @${backoffRpe}）`;
  }
  return `${rx.sets} 組 × ${rx.reps} 下 · ${targetLabel(rx.effort, rx.targetRpe, rx.targetRir)}`;
}

function formatRxRangeText(
  rx: Pick<Prescription, "isMain" | "loadMinKg" | "loadMaxKg" | "plannedKg">,
): string | null {
  if (!rx.isMain) return null;
  if (rx.loadMinKg > 0 || rx.loadMaxKg > 0) {
    const lo = rx.loadMinKg > 0 ? rx.loadMinKg : rx.loadMaxKg;
    const hi = rx.loadMaxKg > 0 ? rx.loadMaxKg : rx.loadMinKg;
    return lo === hi ? `${fmtKgRaw(lo)} kg` : `${fmtKgRaw(lo)} 至 ${fmtKgRaw(hi)} kg`;
  }
  if (rx.plannedKg > 0) return `${fmtKgRaw(rx.plannedKg)} kg`;
  return null;
}

/** 組合「從特定訓練日 Wk Dn 開啟」的同日逐組比較結果（亦供排課草稿即時套用）。 */
function composePlanDayComparison(params: {
  dayNo: number;
  targetDayLabel: string;
  targetRxSets: PrescribedSetTarget[];
  targetRxSummary: string | null;
  targetRxRangeText: string | null;
  primaryDay: DaySlotSummary;
  refDay: DaySlotSummary | null;
  isDraftPrescription: boolean;
}): SameDayComparison {
  const {
    dayNo,
    targetDayLabel,
    targetRxSets,
    targetRxSummary,
    targetRxRangeText,
    primaryDay,
    refDay,
    isDraftPrescription,
  } = params;

  const hasTargetWeight = targetRxSets.some((t) => t.plannedKg !== null);
  const hasTargetRpe = targetRxSets.some((t) => t.targetRpe !== null);
  const hasRef = Boolean(refDay && refDay.sets.length > 0);

  const loadDeltaFormula = hasTargetWeight
    ? `${targetDayLabel} 處方中點 − ${primaryDay.dayLabel} 實做`
    : hasRef && refDay
      ? `${primaryDay.dayLabel} 實做 − ${refDay.dayLabel} 實做`
      : `${targetDayLabel} 處方 − ${primaryDay.dayLabel} 實做`;

  const rpeDeltaFormula = hasTargetRpe
    ? `${targetDayLabel} 目標 RPE − ${primaryDay.dayLabel} 實做`
    : hasRef && refDay
      ? `${primaryDay.dayLabel} 實做 − ${refDay.dayLabel} 實做`
      : `${targetDayLabel} 目標 RPE − ${primaryDay.dayLabel} 實做`;

  const maxSetNo = Math.max(
    primaryDay.sets.length,
    targetRxSets.length,
    hasRef && refDay ? refDay.sets.length : 0,
  );

  const rows: SameDaySetComparisonRow[] = [];
  let loadDiffSum = 0;
  let loadDiffCount = 0;
  let rpeDiffSum = 0;
  let rpeDiffCount = 0;

  for (let n = 1; n <= maxSetNo; n++) {
    const p = primaryDay.sets.find((s) => s.workingSetNo === n) ?? null;
    const t = targetRxSets.find((s) => s.setNo === n) ?? null;
    const r = refDay?.sets.find((s) => s.workingSetNo === n) ?? null;

    let loadDeltaKg: number | null = null;
    if (hasTargetWeight) {
      if (t?.plannedKg != null && p?.loadKg != null) {
        loadDeltaKg = r2(t.plannedKg - p.loadKg);
      }
    } else if (hasRef && p?.loadKg != null && r?.loadKg != null) {
      loadDeltaKg = r2(p.loadKg - r.loadKg);
    }

    let rpeDelta: number | null = null;
    if (hasTargetRpe) {
      if (t?.targetRpe != null && p?.rpe != null) {
        rpeDelta = r1(t.targetRpe - p.rpe);
      }
    } else if (hasRef && p?.rpe != null && r?.rpe != null) {
      rpeDelta = r1(p.rpe - r.rpe);
    }

    if (loadDeltaKg !== null) {
      loadDiffSum += loadDeltaKg;
      loadDiffCount += 1;
    }
    if (rpeDelta !== null) {
      rpeDiffSum += rpeDelta;
      rpeDiffCount += 1;
    }

    let missingNote: string | null = null;
    if (!p && t) {
      missingNote =
        primaryDay.status === "ok"
          ? `${primaryDay.dayLabel} 無第 ${n} 組`
          : `${primaryDay.dayLabel} 無實做紀錄`;
    } else if (p && !t && targetRxSets.length > 0) {
      missingNote = `${targetDayLabel} 處方無第 ${n} 組`;
    } else if (!p && !t && r && refDay) {
      missingNote = `僅 ${refDay.dayLabel} 有第 ${n} 組`;
    }

    rows.push({
      setNo: n,
      label: `#${n}`,
      primary: p,
      compare: null,
      targetRx: t,
      ref: r,
      loadDeltaKg,
      rpeDelta,
      missingNote,
    });
  }

  const notices: string[] = [];
  if (primaryDay.statusMessage) notices.push(primaryDay.statusMessage);
  if (targetRxSets.length === 0) {
    notices.push(`${targetDayLabel} 尚未排定此動作處方`);
  }
  if (refDay && refDay.status === "substituted" && refDay.statusMessage) {
    notices.push(refDay.statusMessage);
  }

  return {
    mode: "plan-day",
    dayNo,
    title: `${primaryDay.dayLabel} 實做 vs ${targetDayLabel} 處方`,
    loadDeltaFormula,
    rpeDeltaFormula,
    isDraftPrescription,
    targetDayLabel,
    targetRxSets,
    targetRxSummary,
    targetRxRangeText,
    primaryDay,
    compareDay: null,
    refDay: refDay && refDay.sets.length > 0 ? refDay : refDay?.status === "substituted" ? refDay : null,
    sets: rows,
    summaryDelta: {
      avgLoadDeltaKg: loadDiffCount > 0 ? r1(loadDiffSum / loadDiffCount) : null,
      avgRpeDelta: rpeDiffCount > 0 ? r1(rpeDiffSum / rpeDiffCount) : null,
      comparableLoadSets: loadDiffCount,
      comparableRpeSets: rpeDiffCount,
    },
    notices,
  };
}

/**
 * 排課頁編輯中開啟面板時，將畫面尚未儲存的草稿處方（例如 +/-2.5 微調、組數或目標 RPE 修改）
 * 即時套用到頂部「同日逐組比較」圖表與差異計算。
 */
export function applyLivePrescriptionToSameDay(
  base: SameDayComparison | null,
  live: LivePrescriptionInput | undefined,
): SameDayComparison | null {
  if (!base || !live || base.mode !== "plan-day") return base;
  const nextTargets = buildPrescribedSetTargets(live);
  const changed = JSON.stringify(nextTargets) !== JSON.stringify(base.targetRxSets);
  return composePlanDayComparison({
    dayNo: base.dayNo,
    targetDayLabel: base.targetDayLabel ?? `D${live.dayNo}`,
    targetRxSets: nextTargets,
    targetRxSummary: summarizePrescriptionText(live),
    targetRxRangeText: formatRxRangeText(live),
    primaryDay: base.primaryDay,
    refDay: base.refDay,
    isDraftPrescription: changed,
  });
}

/** 找出符合指定動作的處方；若傳入 lift（由學員頁主項列帶入）且精確名稱無紀錄，退回比對該大項的比賽主項。 */
function matchPrescriptions(
  rxs: Prescription[],
  exercise: string,
  lift?: Lift | null,
): { matched: Prescription[]; matchedExercise: string } {
  const target = normName(exercise);
  const exact = rxs.filter((p) => normName(p.exercise) === target);
  if (exact.length > 0 || !lift) {
    return { matched: exact, matchedExercise: exact[0]?.exercise.trim() || exercise.trim() };
  }
  const byLift = rxs.filter((p) => p.isMain && liftOf(p.exercise) === lift);
  if (byLift.length > 0) {
    const latest = byLift[byLift.length - 1];
    return { matched: byLift, matchedExercise: latest.exercise.trim() };
  }
  return { matched: [], matchedExercise: exercise.trim() };
}

/**
 * 教練端長按動作的快速參考摘要（唯讀計算，不修改資料）：
 * - 面板最上方：同一訓練日（依 day index）逐組比較（上週同日實做 vs 本週處方，或最近有紀錄日 vs 前一週同日；附前週參考）
 * - 三項關鍵強度數據：相對強度（明示計算基準）、RPE 偏差（每組與平均）、平均重量（總噸位 ÷ 總次數），標明資料範圍
 * - 目前週期（W1 到 W{weeks}）頂組重量 × 同組 RPE 雙線趨勢（未完成或未選 RPE 為 null，不填 0）
 * - 整個週期逐週總組數與總噸位比較（未完成週次為 null 留白）
 * - 上週每一組（重量 × 次數 @RPE）並標示頂組；最佳估計 1RM 維持次要參考；本週處方對照
 */
export function buildExerciseQuickPreview(
  db: Database,
  studentId: string,
  exercise: string,
  opts: {
    week?: string;
    dayNo?: number | null;
    dayDate?: string | null;
    lift?: Lift | null;
    today?: string;
  } = {},
): ExerciseQuickPreview | null {
  const student = db.students.find((s) => s.id === studentId);
  if (!student) return null;

  const cleanExercise = exercise.trim();
  const today = opts.today ?? new Date().toISOString().slice(0, 10);
  const viewedWeek = weekStart(opts.week || opts.dayDate || today);
  const lastWeekStart = addDays(viewedWeek, -7);
  const prevPrevWeekStart = addDays(viewedWeek, -14);

  const idx = buildSetIndex(db);
  const est = studentE1rm(db, studentId);
  const lib = libraryFor(db, studentId);

  /** 該動作本身的估計 1RM（不將變化式折回比賽主項，避免相對強度被壓低）。 */
  const ownE1rmOf = (exName: string, loadKg: number, reps: number, rpe: number): number | null => {
    if (!(loadKg > 0 && rpe > 0)) return null;
    const conv = toCompetitionKg(lib, exName, loadKg);
    const lift = conv?.lift ?? liftOf(exName);
    return lift ? est.byLift(lift, loadKg, reps, rpe) : genericE1rm(loadKg, reps, rpe);
  };

  // 嚴格限定目前學員的訓練日與處方
  const studentDays = db.days
    .filter((d) => d.studentId === studentId)
    .sort((a, b) => a.date.localeCompare(b.date));
  const dayById = new Map(studentDays.map((d) => [d.id, d]));
  const daysByWeek = new Map<string, typeof studentDays>();
  const datesByWeek = new Map<string, string[]>();
  for (const d of studentDays) {
    const ws = weekStart(d.date);
    const dayList = daysByWeek.get(ws) ?? [];
    dayList.push(d);
    daysByWeek.set(ws, dayList);
    const dateList = datesByWeek.get(ws) ?? [];
    dateList.push(d.date);
    datesByWeek.set(ws, dateList);
  }
  const dayNoOf = (date: string) => dayNoAmong(datesByWeek.get(weekStart(date)) ?? [date], date);

  const studentRxs = db.prescriptions.filter((p) => p.studentId === studentId && dayById.has(p.dayId));
  const { matched: matchedRxs, matchedExercise } = matchPrescriptions(studentRxs, cleanExercise, opts.lift);
  const rxById = new Map(matchedRxs.map((p) => [p.id, p]));
  const matchedRxsByDayId = new Map<string, Prescription[]>();
  for (const p of matchedRxs) {
    const list = matchedRxsByDayId.get(p.dayId) ?? [];
    list.push(p);
    matchedRxsByDayId.set(p.dayId, list);
  }
  for (const list of matchedRxsByDayId.values()) {
    list.sort((a, b) => a.order - b.order);
  }

  // 每個處方的「第一組正式組 setNo」（供 topset / backoffRpe 判定，避開熱身組）
  const firstWorkingSetNoByRx = new Map<string, number>();
  for (const s of setsOfRxIds(db, idx, rxById.keys())) {
    if (s.studentId !== studentId || !s.isWorking || s.isTest) continue;
    const cur = firstWorkingSetNoByRx.get(s.prescriptionId);
    if (cur === undefined || s.setNo < cur) firstWorkingSetNoByRx.set(s.prescriptionId, s.setNo);
  }

  const setTargetRpeOf = (rx: Prescription, setNo: number): number | null => {
    const effort: Effort = rx.effort ?? "rpe";
    if (effort !== "rpe") return null;
    const raw =
      rx.scheme === "topset" && setNo !== firstWorkingSetNoByRx.get(rx.id)
        ? rx.backoffRpe ?? rx.targetRpe
        : rx.targetRpe;
    return raw > 0 && raw <= 10 ? raw : null;
  };

  // 依週分桶：已規劃的週次與實際完成的正式組
  const plannedWeeksSet = new Set<string>();
  const rxsByWeek = new Map<string, Prescription[]>();
  for (const p of matchedRxs) {
    const day = dayById.get(p.dayId);
    if (!day) continue;
    const ws = weekStart(day.date);
    plannedWeeksSet.add(ws);
    const list = rxsByWeek.get(ws) ?? [];
    list.push(p);
    rxsByWeek.set(ws, list);
  }

  const weekTargetRpe = (ws: string): number | null => {
    const rxs = rxsByWeek.get(ws) ?? [];
    const valid = rxs.filter(
      (p) => (p.effort ?? "rpe") === "rpe" && p.targetRpe > 0 && p.targetRpe <= 10,
    );
    if (valid.length === 0) return null;
    const primary = valid.find((p) => p.isMain) ?? valid[0];
    return primary.targetRpe;
  };

  interface EnrichedSet {
    set: SetLog;
    rx: Prescription;
    date: string;
    dayNo: number;
    week: string;
    effort: Effort;
    rpePicked: boolean;
    targetRpe: number | null;
    e1rm: number | null;
    ownE1rm: number | null;
  }

  const allSets = setsOfRxIds(db, idx, rxById.keys())
    .filter((s) => s.studentId === studentId && s.isWorking && !s.isTest && !s.substitute && s.reps >= 1);

  const setsByWeek = new Map<string, EnrichedSet[]>();
  const setsByDayId = new Map<string, EnrichedSet[]>();
  for (const s of allSets) {
    const rx = rxById.get(s.prescriptionId);
    const day = rx ? dayById.get(rx.dayId) : undefined;
    if (!rx || !day) continue;
    const ws = weekStart(day.date);
    const effort: Effort = rx.effort ?? "rpe";
    // RPE 0 或未點選（rpeSource === "default"）與 MRS 皆不視為有效 RPE
    const picked = effort !== "mrs" && rpeIsPicked(s) && s.rpe > 0 && s.rpe <= 10;
    const calcE1rm =
      picked && s.loadKg > 0
        ? est.forExercise(rx.exercise, s.loadKg, s.reps, s.rpe).e1rm
        : null;
    const calcOwnE1rm = picked ? ownE1rmOf(rx.exercise, s.loadKg, s.reps, s.rpe) : null;
    const entry: EnrichedSet = {
      set: s,
      rx,
      date: day.date,
      dayNo: dayNoOf(day.date),
      week: ws,
      effort,
      rpePicked: picked,
      targetRpe: setTargetRpeOf(rx, s.setNo),
      e1rm: calcE1rm,
      ownE1rm: calcOwnE1rm,
    };
    const wList = setsByWeek.get(ws) ?? [];
    wList.push(entry);
    setsByWeek.set(ws, wList);
    const dList = setsByDayId.get(day.id) ?? [];
    dList.push(entry);
    setsByDayId.set(day.id, dList);
  }

  // 每週／每日內的組依日期、處方順序與組序穩定排序
  const sortEnriched = (a: EnrichedSet, b: EnrichedSet) =>
    a.date.localeCompare(b.date) || a.rx.order - b.rx.order || a.set.setNo - b.set.setNo;
  for (const list of setsByWeek.values()) list.sort(sortEnriched);
  for (const list of setsByDayId.values()) list.sort(sortEnriched);

  // 週期判定：優先用檢視週所屬週期；若未指定週才退回目前週期；無定義週期時為 null
  const viewedCycleHit = cycleWeekOf(db.cycles, studentId, viewedWeek);
  const pickedCycle =
    viewedCycleHit?.cycle ?? (!opts.week && !opts.dayDate ? pickCycle(db.cycles, studentId, today) : undefined) ?? null;

  const weekLabel = (ws: string): string => {
    const hit = cycleWeekOf(db.cycles, studentId, ws);
    if (hit) return `W${hit.weekNo}`;
    return `${mdLabel(ws)} 週`;
  };

  // 檢查指定週次的「第 targetDayNo 個訓練日（day index）」
  const inspectDaySlot = (ws: string, targetDayNo: number): { slot: DaySlotSummary; enriched: EnrichedSet[] } => {
    const wLabel = weekLabel(ws);
    const dayLabel = `${wLabel} D${targetDayNo}`;
    const weekDays = daysByWeek.get(ws) ?? [];
    const day = targetDayNo >= 1 && targetDayNo <= weekDays.length ? weekDays[targetDayNo - 1] : null;
    if (!day) {
      return {
        slot: {
          weekStart: ws,
          weekLabel: wLabel,
          dayNo: targetDayNo,
          dayLabel,
          date: null,
          dayTitle: null,
          status: "missing-day",
          substituteNames: [],
          excludedSubstituteCount: 0,
          statusMessage: `${wLabel} 缺少 D${targetDayNo} 訓練日`,
          sets: [],
        },
        enriched: [],
      };
    }

    const dayTitle = displayDayTitle(day.title) || null;
    if (day.skipped) {
      return {
        slot: {
          weekStart: ws,
          weekLabel: wLabel,
          dayNo: targetDayNo,
          dayLabel,
          date: day.date,
          dayTitle,
          status: "skipped-day",
          substituteNames: [],
          excludedSubstituteCount: 0,
          statusMessage: `${dayLabel} 標記為這天沒練`,
          sets: [],
        },
        enriched: [],
      };
    }

    const dayRxs = matchedRxsByDayId.get(day.id) ?? [];
    if (dayRxs.length === 0) {
      return {
        slot: {
          weekStart: ws,
          weekLabel: wLabel,
          dayNo: targetDayNo,
          dayLabel,
          date: day.date,
          dayTitle,
          status: "no-exercise",
          substituteNames: [],
          excludedSubstituteCount: 0,
          statusMessage: `${dayLabel} 未安排此動作`,
          sets: [],
        },
        enriched: [],
      };
    }

    const dayRxIdSet = new Set(dayRxs.map((r) => r.id));
    const rawDayWorking = setsOfRxIds(db, idx, dayRxIdSet).filter(
      (s) => s.studentId === studentId && s.isWorking && !s.isTest && s.reps >= 1,
    );
    const subSets = rawDayWorking.filter((s) => Boolean(s.substitute));
    const subNamesSet = new Set<string>();
    for (const s of subSets) {
      if (s.substitute?.trim()) subNamesSet.add(s.substitute.trim());
    }
    for (const sub of db.substitutions ?? []) {
      if (sub.studentId === studentId && dayRxIdSet.has(sub.prescriptionId) && sub.exercise.trim()) {
        subNamesSet.add(sub.exercise.trim());
      }
    }
    const substituteNames = [...subNamesSet];
    const enriched = setsByDayId.get(day.id) ?? [];

    if (enriched.length === 0) {
      if (substituteNames.length > 0) {
        return {
          slot: {
            weekStart: ws,
            weekLabel: wLabel,
            dayNo: targetDayNo,
            dayLabel,
            date: day.date,
            dayTitle,
            status: "substituted",
            substituteNames,
            excludedSubstituteCount: subSets.length,
            statusMessage: `${dayLabel} 改做替代動作（${substituteNames.join("、")}），不列入原動作比較`,
            sets: [],
          },
          enriched: [],
        };
      }
      return {
        slot: {
          weekStart: ws,
          weekLabel: wLabel,
          dayNo: targetDayNo,
          dayLabel,
          date: day.date,
          dayTitle,
          status: "no-logs",
          substituteNames: [],
          excludedSubstituteCount: 0,
          statusMessage: `${dayLabel} 尚無正式組紀錄`,
          sets: [],
        },
        enriched: [],
      };
    }

    const topItem = pickTopSet(enriched);
    const topId = topItem ? topItem.set.id : null;
    const slotSets: DaySlotSet[] = enriched.map((item, i) => {
      const actualRpe = item.rpePicked ? item.set.rpe : null;
      const rpeDeviation =
        actualRpe !== null && item.targetRpe !== null ? r1(actualRpe - item.targetRpe) : null;
      return {
        workingSetNo: i + 1,
        loadKg: item.set.loadKg > 0 ? item.set.loadKg : null,
        reps: item.set.reps,
        rpe: actualRpe,
        effort: item.effort,
        targetRpe: item.targetRpe,
        rpeDeviation,
        isTopSet: topId !== null && item.set.id === topId,
      };
    });

    const partialSubMsg =
      subSets.length > 0
        ? `${dayLabel} 有 ${subSets.length} 組改做替代動作（${substituteNames.join("、")}），已排除`
        : null;

    return {
      slot: {
        weekStart: ws,
        weekLabel: wLabel,
        dayNo: targetDayNo,
        dayLabel,
        date: day.date,
        dayTitle,
        status: "ok",
        substituteNames,
        excludedSubstituteCount: subSets.length,
        statusMessage: partialSubMsg,
        sets: slotSets,
      },
      enriched,
    };
  };

  // 上週明細與頂組標記
  const rawLastWeek = setsByWeek.get(lastWeekStart) ?? [];
  const rawPrevPrev = setsByWeek.get(prevPrevWeekStart) ?? [];
  const lastBestTop = pickTopSet(rawLastWeek);
  const prevBestTop = pickTopSet(rawPrevPrev);
  const topSetId = lastBestTop ? lastBestTop.set.id : null;

  const perRxWorkingCount = new Map<string, number>();
  const lastWeekSets: ExerciseQuickSet[] = rawLastWeek.map((item) => {
    const nextNo = (perRxWorkingCount.get(item.rx.id) ?? 0) + 1;
    perRxWorkingCount.set(item.rx.id, nextNo);
    return {
      id: item.set.id,
      dayNo: item.dayNo,
      date: item.date,
      workingSetNo: nextNo,
      loadKg: item.set.loadKg,
      reps: item.set.reps,
      rpe: item.set.rpe,
      rpePicked: item.rpePicked,
      rir: item.set.rir,
      mrs: item.set.mrs,
      effort: item.effort,
      isTopSet: topSetId !== null && item.set.id === topSetId,
      e1rm: item.e1rm,
    };
  });

  // 上週頂組重量 × 同組 RPE（與前一週比較）
  const lastTopKg = lastBestTop ? lastBestTop.set.loadKg : null;
  const lastTopReps = lastBestTop ? lastBestTop.set.reps : null;
  const lastTopRpe = lastBestTop && lastBestTop.rpePicked ? lastBestTop.set.rpe : null;
  const prevTopKg = prevBestTop ? prevBestTop.set.loadKg : null;
  const prevTopReps = prevBestTop ? prevBestTop.set.reps : null;
  const prevTopRpe = prevBestTop && prevBestTop.rpePicked ? prevBestTop.set.rpe : null;

  const lastWeekTop = {
    loadKg: lastTopKg,
    reps: lastTopReps,
    rpe: lastTopRpe,
    prevLoadKg: prevTopKg,
    prevReps: prevTopReps,
    prevRpe: prevTopRpe,
    loadDeltaKg: lastTopKg !== null && prevTopKg !== null ? r1(lastTopKg - prevTopKg) : null,
    rpeDelta: lastTopRpe !== null && prevTopRpe !== null ? r1(lastTopRpe - prevTopRpe) : null,
    targetRpe: weekTargetRpe(lastWeekStart),
  };

  // 上週總組數與總噸位，與前一週（prevPrevWeekStart）比較
  const calcTotals = (list: EnrichedSet[]) => ({
    sets: list.length,
    tonnageKg: Math.round(list.reduce((sum, x) => sum + x.set.loadKg * x.set.reps, 0)),
  });
  const lwTotals = calcTotals(rawLastWeek);
  const hasPrevPrev = rawPrevPrev.length > 0;
  const ppTotals = hasPrevPrev ? calcTotals(rawPrevPrev) : null;
  const setsDelta = ppTotals ? lwTotals.sets - ppTotals.sets : null;
  const tonnageDeltaKg = ppTotals ? lwTotals.tonnageKg - ppTotals.tonnageKg : null;
  const tonnageDeltaPct =
    ppTotals && ppTotals.tonnageKg > 0 && tonnageDeltaKg !== null
      ? r1((tonnageDeltaKg / ppTotals.tonnageKg) * 100)
      : null;

  // 彙整單週趨勢點（無完成組數時所有數值欄位必為 null，留白不填 0）
  const summarizeWeekPoint = (
    ws: string,
    label: string,
    weekNo: number | null,
    hasPlan: boolean,
  ): ExerciseTrendPoint => {
    const list = setsByWeek.get(ws) ?? [];
    const targetRpe = weekTargetRpe(ws);
    if (list.length === 0) {
      return {
        weekStart: ws,
        label,
        weekNo,
        e1rm: null,
        topKg: null,
        topReps: null,
        topRpe: null,
        targetRpe,
        sets: null,
        tonnageKg: null,
        isCurrent: ws === viewedWeek,
        isLastWeek: ws === lastWeekStart,
        isPrevWeek: ws === prevPrevWeekStart,
        hasPlan,
        hasData: false,
      };
    }
    const bestTop = pickTopSet(list);
    let maxE1rm: number | null = null;
    let tonnage = 0;
    for (const item of list) {
      tonnage += item.set.loadKg * item.set.reps;
      if (item.e1rm !== null && (maxE1rm === null || item.e1rm > maxE1rm)) {
        maxE1rm = item.e1rm;
      }
    }
    return {
      weekStart: ws,
      label,
      weekNo,
      e1rm: maxE1rm,
      topKg: bestTop ? bestTop.set.loadKg : null,
      topReps: bestTop ? bestTop.set.reps : null,
      topRpe: bestTop && bestTop.rpePicked ? bestTop.set.rpe : null,
      targetRpe,
      sets: list.length,
      tonnageKg: Math.round(tonnage),
      isCurrent: ws === viewedWeek,
      isLastWeek: ws === lastWeekStart,
      isPrevWeek: ws === prevPrevWeekStart,
      hasPlan,
      hasData: true,
    };
  };

  // 建立趨勢點：有週期時涵蓋目前週期全部週次 W1..W{weeks}；無週期時退回所有可用週次
  let trendMode: "cycle" | "all-available";
  let trendPoints: ExerciseTrendPoint[];
  if (pickedCycle) {
    trendMode = "cycle";
    trendPoints = Array.from({ length: pickedCycle.weeks }, (_, i) => {
      const ws = addDays(pickedCycle.startWeek, i * 7);
      const hasAnyDayInWeek = datesByWeek.has(ws) || plannedWeeksSet.has(ws);
      return summarizeWeekPoint(ws, `W${i + 1}`, i + 1, hasAnyDayInWeek);
    });
  } else {
    trendMode = "all-available";
    const availableWeeks = [...new Set([...setsByWeek.keys(), ...plannedWeeksSet])].sort((a, b) =>
      a.localeCompare(b),
    );
    trendPoints = availableWeeks.map((ws) =>
      summarizeWeekPoint(ws, mdLabel(ws), null, plannedWeeksSet.has(ws)),
    );
  }

  // 參考目標 RPE：優先本週處方，其次上週處方，再其次趨勢範圍內最近有效處方
  let referenceTargetRpe = weekTargetRpe(viewedWeek) ?? weekTargetRpe(lastWeekStart);
  if (referenceTargetRpe === null) {
    for (let i = trendPoints.length - 1; i >= 0; i--) {
      if (trendPoints[i].targetRpe !== null) {
        referenceTargetRpe = trendPoints[i].targetRpe;
        break;
      }
    }
  }

  // 最佳 e1RM（次要參考）與該動作自身最佳估計 1RM（供相對強度基準使用）
  let bestVal: number | null = null;
  let bestWeekLabel: string | null = null;
  let bestOwnVal: number | null = null;
  let bestOwnWeekLabel: string | null = null;
  for (const pt of trendPoints) {
    if (pt.e1rm !== null && (bestVal === null || pt.e1rm >= bestVal)) {
      bestVal = pt.e1rm;
      bestWeekLabel = pt.label;
    }
    const weekSets = setsByWeek.get(pt.weekStart) ?? [];
    for (const item of weekSets) {
      if (item.ownE1rm !== null && (bestOwnVal === null || item.ownE1rm >= bestOwnVal)) {
        bestOwnVal = item.ownE1rm;
        bestOwnWeekLabel = pt.label;
      }
    }
  }
  const maxE1rmOf = (list: EnrichedSet[]): number | null => {
    let m: number | null = null;
    for (const x of list) if (x.e1rm !== null && (m === null || x.e1rm > m)) m = x.e1rm;
    return m;
  };
  const lastWeekE1rm = maxE1rmOf(rawLastWeek);
  const prevWeekE1rm = maxE1rmOf(rawPrevPrev);
  const e1rmDeltaKg =
    lastWeekE1rm !== null && prevWeekE1rm !== null ? r1(lastWeekE1rm - prevWeekE1rm) : null;

  // 本週處方（可能在一週出現多天）
  const currentPrescriptions: ExerciseCurrentPrescription[] = (rxsByWeek.get(viewedWeek) ?? [])
    .map((p) => {
      const day = dayById.get(p.dayId)!;
      return {
        dayNo: dayNoOf(day.date),
        date: day.date,
        dayTitle: displayDayTitle(day.title),
        isMain: p.isMain,
        sets: p.sets,
        reps: p.reps,
        effort: p.effort ?? "rpe",
        targetRpe: p.targetRpe,
        targetRir: p.targetRir,
        loadMinKg: p.loadMinKg,
        loadMaxKg: p.loadMaxKg,
        plannedKg: p.plannedKg,
        scheme: p.scheme,
        topSetReps: p.topSetReps,
        backoffPct: p.backoffPct,
        backoffRpe: p.backoffRpe,
        note: p.note,
        warmup: p.warmup,
      };
    })
    .sort((a, b) => a.date.localeCompare(b.date) || a.dayNo - b.dayNo);

  // 1. 建立頂部主要圖表：同一訓練日逐組比較
  const explicitDayNo =
    typeof opts.dayNo === "number" && Number.isFinite(opts.dayNo) && opts.dayNo >= 1
      ? Math.floor(opts.dayNo)
      : opts.dayDate
        ? dayNoOf(opts.dayDate)
        : null;

  let sameDayComparison: SameDayComparison | null = null;
  let metricsScopeLabel = weekLabel(lastWeekStart);
  let metricsSourceSets: EnrichedSet[] = [];

  if (explicitDayNo !== null) {
    const targetDayLabel = `${weekLabel(viewedWeek)} D${explicitDayNo}`;
    const targetWeekDays = daysByWeek.get(viewedWeek) ?? [];
    const targetDayObj =
      explicitDayNo <= targetWeekDays.length ? targetWeekDays[explicitDayNo - 1] : null;
    const targetDayRxs = targetDayObj ? matchedRxsByDayId.get(targetDayObj.id) ?? [] : [];
    const primaryTargetRx = targetDayRxs[0] ?? null;

    const targetRxSets = targetDayRxs.flatMap((rx) => buildPrescribedSetTargets(rx)).map((t, i) => ({
      ...t,
      setNo: i + 1,
    }));
    const targetRxSummary = primaryTargetRx ? summarizePrescriptionText(primaryTargetRx) : null;
    const targetRxRangeText = primaryTargetRx ? formatRxRangeText(primaryTargetRx) : null;

    const prevDayResult = inspectDaySlot(lastWeekStart, explicitDayNo);
    const refDayResult = inspectDaySlot(prevPrevWeekStart, explicitDayNo);

    sameDayComparison = composePlanDayComparison({
      dayNo: explicitDayNo,
      targetDayLabel,
      targetRxSets,
      targetRxSummary,
      targetRxRangeText,
      primaryDay: prevDayResult.slot,
      refDay: refDayResult.slot,
      isDraftPrescription: false,
    });

    // 三項數據範圍：優先使用上週同日；若上週同日無紀錄但上週其他天有紀錄，明確標示「上週全週」
    if (prevDayResult.enriched.length > 0) {
      metricsScopeLabel = prevDayResult.slot.dayLabel;
      metricsSourceSets = prevDayResult.enriched;
    } else if (rawLastWeek.length > 0) {
      metricsScopeLabel = `${weekLabel(lastWeekStart)} 全週`;
      metricsSourceSets = rawLastWeek;
    } else {
      metricsScopeLabel = prevDayResult.slot.dayLabel;
      metricsSourceSets = [];
    }
  } else {
    // 未指定訓練日（例如教練學員頁主項列）：退回最近一次有紀錄的訓練日，並與前一週同一訓練日比較
    const allEnriched = [...setsByWeek.values()].flat().sort(sortEnriched);
    const latestEntry = allEnriched[allEnriched.length - 1] ?? null;

    if (latestEntry) {
      const latestWs = latestEntry.week;
      const targetDayNo = latestEntry.dayNo;
      const latestResult = inspectDaySlot(latestWs, targetDayNo);
      const prevResult = inspectDaySlot(addDays(latestWs, -7), targetDayNo);
      const refResult = inspectDaySlot(addDays(latestWs, -14), targetDayNo);

      const primaryDay = latestResult.slot;
      const compareDay = prevResult.slot;
      const refDay = refResult.slot;
      const hasRef = refDay.sets.length > 0;
      const deltaFormula = `${primaryDay.dayLabel} − ${compareDay.dayLabel}`;
      const maxSetNo = Math.max(
        primaryDay.sets.length,
        compareDay.sets.length,
        hasRef ? refDay.sets.length : 0,
      );

      const rows: SameDaySetComparisonRow[] = [];
      let loadDiffSum = 0;
      let loadDiffCount = 0;
      let rpeDiffSum = 0;
      let rpeDiffCount = 0;

      for (let n = 1; n <= maxSetNo; n++) {
        const p = primaryDay.sets.find((s) => s.workingSetNo === n) ?? null;
        const c = compareDay.sets.find((s) => s.workingSetNo === n) ?? null;
        const r = refDay.sets.find((s) => s.workingSetNo === n) ?? null;

        const loadDeltaKg =
          p?.loadKg != null && c?.loadKg != null ? r2(p.loadKg - c.loadKg) : null;
        const rpeDelta = p?.rpe != null && c?.rpe != null ? r1(p.rpe - c.rpe) : null;

        if (loadDeltaKg !== null) {
          loadDiffSum += loadDeltaKg;
          loadDiffCount += 1;
        }
        if (rpeDelta !== null) {
          rpeDiffSum += rpeDelta;
          rpeDiffCount += 1;
        }

        let missingNote: string | null = null;
        if (p && !c) {
          missingNote =
            compareDay.status === "ok"
              ? `${compareDay.dayLabel} 無第 ${n} 組`
              : `${compareDay.dayLabel} 無可比紀錄`;
        } else if (!p && c) {
          missingNote = `${primaryDay.dayLabel} 無第 ${n} 組`;
        } else if (!p && !c && r) {
          missingNote = `僅 ${refDay.dayLabel} 有第 ${n} 組`;
        }

        rows.push({
          setNo: n,
          label: `#${n}`,
          primary: p,
          compare: c,
          targetRx: null,
          ref: r,
          loadDeltaKg,
          rpeDelta,
          missingNote,
        });
      }

      const notices: string[] = [];
      if (primaryDay.statusMessage) notices.push(primaryDay.statusMessage);
      if (compareDay.statusMessage) notices.push(compareDay.statusMessage);
      if (refDay.status === "substituted" && refDay.statusMessage) {
        notices.push(refDay.statusMessage);
      }

      sameDayComparison = {
        mode: "latest-day",
        dayNo: targetDayNo,
        title: `${primaryDay.dayLabel} vs ${compareDay.dayLabel}`,
        loadDeltaFormula: deltaFormula,
        rpeDeltaFormula: deltaFormula,
        isDraftPrescription: false,
        targetDayLabel: null,
        targetRxSets: [],
        targetRxSummary: null,
        targetRxRangeText: null,
        primaryDay,
        compareDay,
        refDay: hasRef ? refDay : refDay.status === "substituted" ? refDay : null,
        sets: rows,
        summaryDelta: {
          avgLoadDeltaKg: loadDiffCount > 0 ? r1(loadDiffSum / loadDiffCount) : null,
          avgRpeDelta: rpeDiffCount > 0 ? r1(rpeDiffSum / rpeDiffCount) : null,
          comparableLoadSets: loadDiffCount,
          comparableRpeSets: rpeDiffCount,
        },
        notices,
      };

      metricsScopeLabel = primaryDay.dayLabel;
      metricsSourceSets = latestResult.enriched;
    }
  }

  // 2. 計算三項關鍵強度數據（相對強度、RPE 偏差、平均重量）
  const weightedSource = metricsSourceSets.filter((item) => item.set.loadKg > 0 && item.set.reps >= 1);
  const rawTonnage = weightedSource.reduce((sum, x) => sum + x.set.loadKg * x.set.reps, 0);
  const totalReps = weightedSource.reduce((sum, x) => sum + x.set.reps, 0);
  const avgWeightRaw = totalReps > 0 ? rawTonnage / totalReps : null;
  const avgWeightKg = avgWeightRaw !== null ? r1(avgWeightRaw) : null;
  const focalTop = pickTopSet(metricsSourceSets);
  const focalTopKg = focalTop ? focalTop.set.loadKg : null;

  // 相對強度計算基準：優先本週期（或歷史）該動作最佳估計 1RM；若皆無 RPE 推算則退回手動 1RM 最佳紀錄
  let reference1rmKg: number | null = null;
  let basisLabel: string | null = null;
  let basisWeekLabel: string | null = null;

  if (bestOwnVal !== null && bestOwnVal > 0) {
    reference1rmKg = bestOwnVal;
    basisLabel = trendMode === "cycle" ? "本週期最佳估計 1RM" : "歷史最佳估計 1RM";
    basisWeekLabel = bestOwnWeekLabel;
  } else {
    const manualTargets = new Set([normName(matchedExercise), normName(cleanExercise)]);
    const manual1rm = (db.repRecords ?? [])
      .filter(
        (r) =>
          r.studentId === studentId &&
          r.reps === 1 &&
          r.kg > 0 &&
          manualTargets.has(normName(r.exercise)),
      )
      .sort((a, b) => b.kg - a.kg)[0];
    if (manual1rm) {
      reference1rmKg = r1(manual1rm.kg);
      basisLabel = "手動最佳 1RM";
      basisWeekLabel = null;
    }
  }

  const avgPct =
    avgWeightRaw !== null && reference1rmKg !== null && reference1rmKg > 0
      ? r1((avgWeightRaw / reference1rmKg) * 100)
      : null;
  const topPct =
    focalTopKg !== null && reference1rmKg !== null && reference1rmKg > 0
      ? r1((focalTopKg / reference1rmKg) * 100)
      : null;

  // RPE 偏差：實際 RPE 減去處方目標 RPE（排除 RPE 0、default、MRS）
  const rpePerSet: RpeDeviationSetItem[] = metricsSourceSets.map((item, i) => {
    const actualRpe = item.rpePicked ? item.set.rpe : null;
    const targetRpe = item.targetRpe;
    const deviation = actualRpe !== null && targetRpe !== null ? r1(actualRpe - targetRpe) : null;
    return {
      workingSetNo: i + 1,
      actualRpe,
      targetRpe,
      deviation,
    };
  });
  const validDevs = rpePerSet
    .map((x) => x.deviation)
    .filter((d): d is number => d !== null);
  const avgRpeDeviation =
    validDevs.length > 0
      ? r1(validDevs.reduce((sum, d) => sum + d, 0) / validDevs.length)
      : null;

  const keyMetrics: ExerciseKeyMetrics = {
    scopeLabel: metricsScopeLabel,
    relativeIntensity: {
      avgPct,
      topPct,
      reference1rmKg,
      basisLabel,
      basisWeekLabel,
    },
    rpeDeviation: {
      avg: avgRpeDeviation,
      validSets: validDevs.length,
      perSet: rpePerSet,
    },
    averageWeight: {
      avgKg: avgWeightKg,
      tonnageKg: Math.round(rawTonnage),
      totalReps,
    },
  };

  const completedWeeks = trendPoints.filter((p) => p.hasData).length;
  const plannedWeeks = trendPoints.length;

  return {
    studentId,
    studentName: student.name,
    exercise: cleanExercise,
    matchedExercise,
    week: viewedWeek,
    lastWeekStart,
    lastWeekLabel: weekLabel(lastWeekStart),
    prevWeekLabel: weekLabel(prevPrevWeekStart),
    currentWeekLabel: weekLabel(viewedWeek),
    cycle: pickedCycle
      ? {
          id: pickedCycle.id,
          name: pickedCycle.name,
          startWeek: pickedCycle.startWeek,
          weeks: pickedCycle.weeks,
          currentWeekNo: viewedCycleHit?.cycle.id === pickedCycle.id ? viewedCycleHit.weekNo : null,
        }
      : null,
    sameDayComparison,
    keyMetrics,
    lastWeekSets,
    lastWeekTop,
    lastWeekTotals: {
      sets: lwTotals.sets,
      tonnageKg: lwTotals.tonnageKg,
      prevSets: ppTotals ? ppTotals.sets : null,
      prevTonnageKg: ppTotals ? ppTotals.tonnageKg : null,
      setsDelta,
      tonnageDeltaKg,
      tonnageDeltaPct,
    },
    bestE1rm: {
      value: bestVal,
      weekLabel: bestWeekLabel,
      lastWeekValue: lastWeekE1rm,
      prevWeekValue: prevWeekE1rm,
      deltaKg: e1rmDeltaKg,
    },
    trend: {
      mode: trendMode,
      points: trendPoints,
      completedWeeks,
      plannedWeeks,
      referenceTargetRpe,
    },
    currentPrescriptions,
    hasAnyHistory: setsByWeek.size > 0,
  };
}
