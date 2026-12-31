import { liftOf } from "@/lib/analytics";
import { addDays, todayTaipei, weekStart } from "@/lib/dates";
import { daySummary } from "@/lib/day-summary";
import { libraryFor, memoCompetitionKg } from "@/lib/exercise-library";
import { SESSION_MINUTES_CAP } from "@/lib/input-validation";
import { dayStatus, displayDayTitle, programLabel, sameWeekDays, trainingDayNo } from "@/lib/program";
import { studentE1rm } from "@/lib/rpe-table";
import { BREAK_SEC, dayTiming } from "@/lib/session-timing";
import type { Database, Day, Prescription, SetLog } from "@/lib/types";

export type ShareCardLayout =
  | "classic"
  | "minimal-bar"
  | "big-number"
  | "medal"
  | "split-poster"
  | "bold-orange"
  | "corner-minimal";

export type ShareCardBgPreset = "dark-forge" | "brand-pattern" | "ember-slate";
export type ShareCardVolumeScope = "all" | "main";

export interface ShareCardBestSet {
  exercise: string;
  loadKg: number;
  reps: number;
  rpe: number;
  e1rmKg: number | null;
}

export interface ShareCardPr {
  exercise: string;
  loadKg: number;
  reps: number;
}

export interface ShareCardPrItem {
  kind: "weight" | "e1rm";
  exercise: string;
  loadKg?: number;
  reps?: number;
  e1rmKg?: number;
}

export interface ShareCardWeekComparison {
  /** 與上週比較的百分比（整數，可正可負，例如 12、-5、0） */
  deltaPct: number;
  /** 上週基準噸位（kg） */
  baselineKg: number;
  /** same_day = 上週同訓練日，week_avg = 上週已完成訓練平均單次噸位 */
  basis: "same_day" | "week_avg";
}

export interface ShareCardWeekComparisons {
  allWorking: ShareCardWeekComparison | null;
  allWithWarmup: ShareCardWeekComparison | null;
  mainWorking: ShareCardWeekComparison | null;
  mainWithWarmup: ShareCardWeekComparison | null;
}

export interface ShareCardData {
  dayId: string;
  /** 實際完成日期（台北時間 YYYY-MM-DD），若無則退回課表錨點日期 */
  date: string;
  /** 例如「D3 硬舉 強度」 */
  dayName: string;
  /** 例如「W4 D3」 */
  programLabel: string;
  studentName: string;
  /** 整體容量：僅正式組的 重量×次數 加總（kg） */
  tonnageWorkingKg: number;
  /** 整體容量：含熱身組的 重量×次數 加總（kg） */
  tonnageWithWarmupKg: number;
  hasWarmupSets: boolean;
  /** 主項容量（重用 isMain 與動作庫三大項／比賽變式分類）：僅正式組 */
  mainTonnageWorkingKg: number;
  /** 主項容量：含熱身組 */
  mainTonnageWithWarmupKg: number;
  hasMainSets: boolean;
  hasMainWarmupSets: boolean;
  /** 整體正式組數與總次數 */
  workingSets: number;
  workingReps: number;
  /** 整體全部組數與總次數（含熱身） */
  totalSets: number;
  totalReps: number;
  /** 主項正式組數與總次數 */
  mainWorkingSets: number;
  mainWorkingReps: number;
  /** 主項全部組數與總次數（含熱身） */
  mainTotalSets: number;
  mainTotalReps: number;
  /** 與上週比較的噸位變化（四種口徑：整體/主項 × 含/不含熱身） */
  vsLastWeek: ShareCardWeekComparisons;
  /** 執行時間（秒）：優先採完成課表時長，未填時採首組正式組至末組時間（排除 >15 分鐘中斷） */
  durationSeconds: number | null;
  durationSource: "session_with_timing" | "session" | "timing" | "none";
  durationHasBreak: boolean;
  /** 主項最佳組（不含替代動作與熱身組） */
  bestMainSet: ShareCardBestSet | null;
  /** 當日主項最佳估計 e1RM（使用既有個人 RPE 表與動作庫換算） */
  estimatedE1rmKg: number | null;
  estimatedE1rmExercise: string | null;
  /** 單次 RPE（0 代表低於 4，其餘 4 至 10） */
  sessionRpe: number | null;
  /** 當日打破的重量×次數 PR 清單（相容既有欄位） */
  prRecords: ShareCardPr[];
  /** 當日突破 PR 完整清單（含重量×次數 PR 與 e1RM PR） */
  prItems: ShareCardPrItem[];
}

export interface ShareCardOptions {
  layout: ShareCardLayout;
  bgPreset: ShareCardBgPreset;
  transparent: boolean;
  /** 容量口徑：all = 整體容量（預設），main = 僅主項容量 */
  volumeScope: ShareCardVolumeScope;
  includeWarmup: boolean;
  /** 執行時間預設關閉，保持以總噸位為主視覺 */
  showDuration: boolean;
  /** 與上週相比百分比，預設開啟（無資料時自動隱藏） */
  showVsLastWeek: boolean;
  /** 本次突破 PR 清單，預設開啟（無 PR 時自動隱藏） */
  showPrList: boolean;
  showBestSet: boolean;
  showE1rm: boolean;
  showSetsReps: boolean;
  showSessionRpe: boolean;
  showDate: boolean;
  showDayName: boolean;
  showStudentName: boolean;
}

export const DEFAULT_SHARE_CARD_OPTIONS: ShareCardOptions = {
  layout: "classic",
  bgPreset: "dark-forge",
  transparent: false,
  volumeScope: "all",
  includeWarmup: false,
  showDuration: false,
  showVsLastWeek: true,
  showPrList: true,
  showBestSet: true,
  showE1rm: false,
  showSetsReps: false,
  showSessionRpe: false,
  showDate: true,
  showDayName: true,
  showStudentName: false,
};

export const SHARE_CARD_LAYOUTS: { id: ShareCardLayout; label: string; desc: string }[] = [
  { id: "classic", label: "經典槓鈴", desc: "置中數據與橘色槓鈴" },
  { id: "minimal-bar", label: "極簡底列", desc: "照片留白與底部數據" },
  { id: "big-number", label: "海報大字", desc: "超大數字與儀表數據" },
  { id: "medal", label: "完賽徽章", desc: "馬拉松獎牌圓環徽章" },
  { id: "split-poster", label: "分割數據", desc: "模組化分割海報格線" },
  { id: "bold-orange", label: "熾橘衝擊", desc: "品牌橘撞色高對比風" },
  { id: "corner-minimal", label: "角落極簡", desc: "無框純文字保留照片" },
];

export const SHARE_CARD_BG_PRESETS: { id: ShareCardBgPreset; label: string }[] = [
  { id: "dark-forge", label: "鐵器深黑" },
  { id: "brand-pattern", label: "品牌圖樣" },
  { id: "ember-slate", label: "熾橘漸層" },
];

/**
 * 判斷某課表動作是否屬於「主項」：
 * 重用 app 既有的三項分類來源：
 * 1. 教練標記的主項（rx.isMain）
 * 2. 動作庫中啟用追蹤的深蹲、臥推、硬舉與其比賽變式（toCompetitionKg !== null）
 * 3. 三大項本體關鍵字（liftOf !== null）
 * 輔助動作（如 RDL、羅馬尼亞硬舉、直腿硬舉、腿推、引體向上等）皆不納入主項。
 */
export function isMainLiftPrescription(
  toComp: (exercise: string, kg: number) => { lift: string } | null,
  rx: Pick<Prescription, "exercise" | "isMain">,
): boolean {
  if (rx.isMain) return true;
  return toComp(rx.exercise, 1) !== null || liftOf(rx.exercise) !== null;
}

/** 計算與 dayTiming 完全一致的秒數版本（從第一組正式組開始，排除 >15 分鐘中斷，封頂 600 分鐘）。 */
function measureDaySeconds(db: Database, dayId: string): { seconds: number; hasBreak: boolean; capped: boolean } | null {
  const timing = dayTiming(db, dayId);
  if (!timing) return null;
  if (timing.capped) return { seconds: SESSION_MINUTES_CAP * 60, hasBreak: timing.hasBreak, capped: true };

  const rxIds = new Set(db.prescriptions.filter((p) => p.dayId === dayId).map((p) => p.id));
  const sets = db.sets.filter((s) => rxIds.has(s.prescriptionId) && !Number.isNaN(Date.parse(s.at)));
  const first = sets.filter((s) => s.isWorking).sort((a, b) => Date.parse(a.at) - Date.parse(b.at))[0];
  if (!first) return null;

  const firstMs = Date.parse(first.at);
  const times = sets
    .map((s) => Date.parse(s.at))
    .filter((t) => t >= firstMs)
    .sort((a, b) => a - b);
  if (times.length < 2) return null;

  let totalSec = 0;
  let hasBreak = false;
  for (let i = 1; i < times.length; i++) {
    const gapSec = Math.round((times[i] - times[i - 1]) / 1000);
    if (gapSec <= 0) continue;
    if (gapSec > BREAK_SEC) {
      hasBreak = true;
      continue;
    }
    totalSec += gapSec;
  }

  const maxSec = SESSION_MINUTES_CAP * 60;
  const capped = totalSec > maxSec;
  return {
    seconds: capped ? maxSec : totalSec,
    hasBreak: hasBreak || timing.hasBreak,
    capped,
  };
}

function taipeiDateFromIso(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return null;
  return todayTaipei(new Date(ms));
}

function compareBestSet(
  a: { set: SetLog; rx: Prescription; e1rmKg: number | null },
  b: { set: SetLog; rx: Prescription; e1rmKg: number | null },
): number {
  if (a.set.loadKg !== b.set.loadKg) return a.set.loadKg - b.set.loadKg;
  if (a.set.reps !== b.set.reps) return a.set.reps - b.set.reps;
  const ae = a.e1rmKg ?? -1;
  const be = b.e1rmKg ?? -1;
  if (ae !== be) return ae - be;
  return b.rx.order - a.rx.order;
}

interface DayTonnageBreakdown {
  allWorking: number;
  allWithWarmup: number;
  mainWorking: number;
  mainWithWarmup: number;
}

function computeDayTonnageBreakdown(
  db: Database,
  dayId: string,
  toComp: (exercise: string, kg: number) => { lift: string } | null,
): DayTonnageBreakdown {
  const rxs = db.prescriptions.filter((p) => p.dayId === dayId);
  const rxById = new Map(rxs.map((p) => [p.id, p]));
  let allWork = 0;
  let allWarm = 0;
  let mainWork = 0;
  let mainWarm = 0;

  for (const s of db.sets) {
    const rx = rxById.get(s.prescriptionId);
    if (!rx) continue;
    const vol = Math.max(0, s.loadKg) * Math.max(0, s.reps);
    const isMain = !s.substitute && isMainLiftPrescription(toComp, rx);
    if (s.isWorking) {
      allWork += vol;
      if (isMain) mainWork += vol;
    } else {
      allWarm += vol;
      if (isMain) mainWarm += vol;
    }
  }

  return {
    allWorking: Math.round(allWork),
    allWithWarmup: Math.round(allWork + allWarm),
    mainWorking: Math.round(mainWork),
    mainWithWarmup: Math.round(mainWork + mainWarm),
  };
}

function normDayTitle(title: string | null | undefined): string {
  return displayDayTitle(title).replace(/\s+/g, "").toLowerCase();
}

function computeWeekComparisonForMetric(
  currentKg: number,
  sameDayBaseline: number | null,
  completedPrevValues: number[],
): ShareCardWeekComparison | null {
  if (!(currentKg > 0)) return null;
  if (sameDayBaseline !== null && sameDayBaseline > 0) {
    const deltaPct = Math.round(((currentKg - sameDayBaseline) / sameDayBaseline) * 100);
    return { deltaPct, baselineKg: sameDayBaseline, basis: "same_day" };
  }
  const positive = completedPrevValues.filter((v) => v > 0);
  if (positive.length > 0) {
    const avgKg = Math.round(positive.reduce((a, b) => a + b, 0) / positive.length);
    if (avgKg > 0) {
      const deltaPct = Math.round(((currentKg - avgKg) / avgKg) * 100);
      return { deltaPct, baselineKg: avgKg, basis: "week_avg" };
    }
  }
  return null;
}

/**
 * 計算本次訓練與上週的總噸位比較：
 * 1. 優先比對上週同一個訓練日（先比對課表名稱，名稱空白或對不到時退回同一個 D 編號）。
 * 2. 若上週沒有同一訓練日或該日無噸位，退回與上週所有已完成訓練日的平均單次噸位比較。
 * 3. 無上週資料或基準為 0 時回傳 null。
 */
function computeVsLastWeek(
  db: Database,
  studentId: string,
  day: Day,
  current: DayTonnageBreakdown,
  toComp: (exercise: string, kg: number) => { lift: string } | null,
): ShareCardWeekComparisons {
  const prevWeekMonday = addDays(weekStart(day.date), -7);
  const prevDays = sameWeekDays(db, studentId, prevWeekMonday);
  if (prevDays.length === 0) {
    return { allWorking: null, allWithWarmup: null, mainWorking: null, mainWithWarmup: null };
  }

  const curWeekDays = sameWeekDays(db, studentId, day.date);
  const curIdx = curWeekDays.findIndex((d) => d.id === day.id);
  const curTitleKey = normDayTitle(day.title);

  // 優先尋找上週相同訓練日名稱，其次同一課表日編號（D1 對 D1）
  const matchedDay =
    (curTitleKey ? prevDays.find((d) => !d.skipped && normDayTitle(d.title) === curTitleKey) : undefined) ??
    (curIdx >= 0 && curIdx < prevDays.length && !prevDays[curIdx].skipped ? prevDays[curIdx] : undefined) ??
    null;

  const sameDayBreak = matchedDay ? computeDayTonnageBreakdown(db, matchedDay.id, toComp) : null;

  const completedPrevBreaks = prevDays
    .filter((d) => !d.skipped && dayStatus(db, d).status === "done")
    .map((d) => computeDayTonnageBreakdown(db, d.id, toComp));

  return {
    allWorking: computeWeekComparisonForMetric(
      current.allWorking,
      sameDayBreak?.allWorking ?? null,
      completedPrevBreaks.map((b) => b.allWorking),
    ),
    allWithWarmup: computeWeekComparisonForMetric(
      current.allWithWarmup,
      sameDayBreak?.allWithWarmup ?? null,
      completedPrevBreaks.map((b) => b.allWithWarmup),
    ),
    mainWorking: computeWeekComparisonForMetric(
      current.mainWorking,
      sameDayBreak?.mainWorking ?? null,
      completedPrevBreaks.map((b) => b.mainWorking),
    ),
    mainWithWarmup: computeWeekComparisonForMetric(
      current.mainWithWarmup,
      sameDayBreak?.mainWithWarmup ?? null,
      completedPrevBreaks.map((b) => b.mainWithWarmup),
    ),
  };
}

/**
 * 彙整單一訓練日的打卡圖資料，完整重用既有計算模組：
 * - 總噸位：支援整體與主項（沿用 rx.isMain + 動作庫三大項／比賽變式 + liftOf），並各自提供含與不含熱身組版本
 * - 比上週百分比：同口徑優先比對上週同訓練日，否則退回上週已完成訓練平均單次噸位
 * - 執行時間：沿用 day.sessionMinutes 與 dayTiming（排除中斷與封頂規則）
 * - e1RM：沿用 studentE1rm（含個人 RPE 表、動作庫折算與 RPE 0 排除）
 * - PR 清單：重用 daySummary.records、db.prs 與 studentE1rm 歷史比較（含重量×次數 PR 與 e1RM PR）
 */
export function buildShareCardData(db: Database, studentId: string, dayId: string): ShareCardData | null {
  const day = db.days.find((d) => d.id === dayId && d.studentId === studentId);
  if (!day) return null;

  const student = db.students.find((s) => s.id === studentId);
  const summary = daySummary(db, studentId, dayId);
  const lib = libraryFor(db, studentId);
  const toComp = memoCompetitionKg(lib);
  const est = studentE1rm(db, studentId);

  const rxs = db.prescriptions.filter((p) => p.dayId === day.id).sort((a, b) => a.order - b.order);
  const rxById = new Map(rxs.map((p) => [p.id, p]));
  const rxOrderByEx = new Map<string, number>();
  for (const p of rxs) if (!rxOrderByEx.has(p.exercise)) rxOrderByEx.set(p.exercise, p.order);
  const rxIds = new Set(rxs.map((p) => p.id));
  const daySets = db.sets.filter((s) => rxIds.has(s.prescriptionId));

  const workingSetsList = daySets.filter((s) => s.isWorking);
  const warmupSetsList = daySets.filter((s) => !s.isWorking);

  const isMainSet = (s: SetLog): boolean => {
    if (s.substitute) return false;
    const rx = rxById.get(s.prescriptionId);
    return rx ? isMainLiftPrescription(toComp, rx) : false;
  };

  const mainWorkingList = workingSetsList.filter(isMainSet);
  const mainWarmupList = warmupSetsList.filter(isMainSet);

  const workingVolumeRaw = workingSetsList.reduce((sum, s) => sum + Math.max(0, s.loadKg) * Math.max(0, s.reps), 0);
  const warmupVolumeRaw = warmupSetsList.reduce((sum, s) => sum + Math.max(0, s.loadKg) * Math.max(0, s.reps), 0);
  const mainWorkingVolumeRaw = mainWorkingList.reduce((sum, s) => sum + Math.max(0, s.loadKg) * Math.max(0, s.reps), 0);
  const mainWarmupVolumeRaw = mainWarmupList.reduce((sum, s) => sum + Math.max(0, s.loadKg) * Math.max(0, s.reps), 0);

  const tonnageWorkingKg = summary ? summary.volumeKg : Math.round(workingVolumeRaw);
  const tonnageWithWarmupKg = Math.round(workingVolumeRaw + warmupVolumeRaw);
  const mainTonnageWorkingKg = Math.round(mainWorkingVolumeRaw);
  const mainTonnageWithWarmupKg = Math.round(mainWorkingVolumeRaw + mainWarmupVolumeRaw);

  const workingReps = workingSetsList.reduce((sum, s) => sum + Math.max(0, s.reps), 0);
  const warmupReps = warmupSetsList.reduce((sum, s) => sum + Math.max(0, s.reps), 0);
  const mainWorkingReps = mainWorkingList.reduce((sum, s) => sum + Math.max(0, s.reps), 0);
  const mainWarmupReps = mainWarmupList.reduce((sum, s) => sum + Math.max(0, s.reps), 0);

  // 比上週百分比（與本次相同口徑）
  const vsLastWeek = computeVsLastWeek(
    db,
    studentId,
    day,
    {
      allWorking: tonnageWorkingKg,
      allWithWarmup: tonnageWithWarmupKg,
      mainWorking: mainTonnageWorkingKg,
      mainWithWarmup: mainTonnageWithWarmupKg,
    },
    toComp,
  );

  // 執行時間
  const timing = dayTiming(db, day.id);
  const measured = measureDaySeconds(db, day.id);
  let durationSeconds: number | null = null;
  let durationSource: ShareCardData["durationSource"] = "none";
  let durationHasBreak = false;

  if (typeof day.sessionMinutes === "number" && Number.isFinite(day.sessionMinutes) && day.sessionMinutes > 0) {
    const savedMins = Math.round(day.sessionMinutes);
    if (timing && !timing.capped && measured && !measured.capped && timing.minutes === savedMins && measured.seconds > 0) {
      durationSeconds = measured.seconds;
      durationSource = "session_with_timing";
      durationHasBreak = measured.hasBreak;
    } else {
      durationSeconds = savedMins * 60;
      durationSource = "session";
    }
  } else if (measured && !measured.capped && measured.seconds > 0) {
    durationSeconds = measured.seconds;
    durationSource = "timing";
    durationHasBreak = measured.hasBreak;
  }

  // 主項最佳組與估計 e1RM
  const mainCandidates: { set: SetLog; rx: Prescription; e1rmKg: number | null }[] = [];
  for (const s of workingSetsList) {
    if (s.substitute || !(s.loadKg > 0) || !(s.reps > 0)) continue;
    const rx = rxById.get(s.prescriptionId);
    if (!rx || !rx.isMain) continue;
    const e1rmKg = est.forExercise(rx.exercise, s.loadKg, s.reps, s.rpe).e1rm;
    mainCandidates.push({ set: s, rx, e1rmKg });
  }

  let bestMainSet: ShareCardBestSet | null = null;
  if (mainCandidates.length > 0) {
    const best = mainCandidates.reduce((cur, cand) => (compareBestSet(cand, cur) > 0 ? cand : cur));
    bestMainSet = {
      exercise: best.rx.exercise,
      loadKg: best.set.loadKg,
      reps: best.set.reps,
      rpe: best.set.rpe,
      e1rmKg: best.e1rmKg,
    };
  }

  let estimatedE1rmKg: number | null = bestMainSet?.e1rmKg ?? null;
  let estimatedE1rmExercise: string | null = estimatedE1rmKg !== null && bestMainSet ? bestMainSet.exercise : null;
  if (estimatedE1rmKg === null) {
    for (const c of mainCandidates) {
      if (c.e1rmKg !== null && (estimatedE1rmKg === null || c.e1rmKg > estimatedE1rmKg)) {
        estimatedE1rmKg = c.e1rmKg;
        estimatedE1rmExercise = c.rx.exercise;
      }
    }
  }

  // 重量×次數 PR 清單（重用 daySummary.records 與 db.prs）
  const prMap = new Map<string, ShareCardPr>();
  for (const r of summary?.records ?? []) {
    const key = `${r.exercise}|${r.loadKg}|${r.reps}`;
    prMap.set(key, { exercise: r.exercise, loadKg: r.loadKg, reps: r.reps });
  }
  const daySetIds = new Set(daySets.map((s) => s.id));
  for (const p of db.prs ?? []) {
    if (p.studentId !== studentId || !daySetIds.has(p.setId)) continue;
    const key = `${p.exercise}|${p.kg}|${p.reps}`;
    if (!prMap.has(key)) prMap.set(key, { exercise: p.exercise, loadKg: p.kg, reps: p.reps });
  }
  const prRecords = [...prMap.values()];

  // 完整 PR 清單：重量×次數 PR + e1RM PR（同動作若未觸發重量×次數 PR，但創下歷史最高 e1RM，則標示 e1RM PR）
  const prItems: ShareCardPrItem[] = [];
  const exercisesWithWeightPr = new Set<string>();
  for (const r of prRecords) {
    exercisesWithWeightPr.add(r.exercise);
    prItems.push({ kind: "weight", exercise: r.exercise, loadKg: r.loadKg, reps: r.reps });
  }

  const dayIdsBefore = new Set(db.days.filter((d) => d.studentId === studentId && d.date < day.date).map((d) => d.id));
  const studentRxById = new Map(db.prescriptions.filter((p) => p.studentId === studentId).map((p) => [p.id, p]));

  // 今日各動作最高 e1RM（正式組、非替代動作、RPE > 0）
  const todayBestE1rm = new Map<string, number>();
  for (const s of workingSetsList) {
    if (s.substitute || !(s.loadKg > 0) || !(s.reps > 0) || !(s.rpe > 0)) continue;
    const rx = rxById.get(s.prescriptionId);
    if (!rx || exercisesWithWeightPr.has(rx.exercise)) continue;
    const val = est.forExercise(rx.exercise, s.loadKg, s.reps, s.rpe).e1rm;
    if (val !== null && val > (todayBestE1rm.get(rx.exercise) ?? 0)) {
      todayBestE1rm.set(rx.exercise, val);
    }
  }

  if (todayBestE1rm.size > 0 && dayIdsBefore.size > 0) {
    const priorBestE1rm = new Map<string, number>();
    for (const s of db.sets) {
      if (s.studentId !== studentId || !s.isWorking || s.substitute || !(s.loadKg > 0) || !(s.reps > 0) || !(s.rpe > 0)) continue;
      const rx = studentRxById.get(s.prescriptionId);
      if (!rx || !dayIdsBefore.has(rx.dayId) || !todayBestE1rm.has(rx.exercise)) continue;
      const val = est.forExercise(rx.exercise, s.loadKg, s.reps, s.rpe).e1rm;
      if (val !== null && val > (priorBestE1rm.get(rx.exercise) ?? 0)) {
        priorBestE1rm.set(rx.exercise, val);
      }
    }
    for (const [exercise, todayVal] of todayBestE1rm) {
      const prevVal = priorBestE1rm.get(exercise);
      if (prevVal !== undefined && todayVal > prevVal) {
        prItems.push({ kind: "e1rm", exercise, e1rmKg: todayVal });
      }
    }
  }

  // 主項與排課順序優先排序
  prItems.sort((a, b) => {
    const oa = rxOrderByEx.get(a.exercise) ?? 99;
    const ob = rxOrderByEx.get(b.exercise) ?? 99;
    return oa - ob;
  });

  // 實際訓練日期（台北時間）
  const status = dayStatus(db, day);
  const lastSetAt = daySets
    .map((s) => s.at)
    .filter((at) => !Number.isNaN(Date.parse(at)))
    .sort()
    .pop();
  const date =
    taipeiDateFromIso(day.completedAt) ??
    taipeiDateFromIso(lastSetAt) ??
    status.doneOn ??
    day.date;

  const dNo = trainingDayNo(db, studentId, day.date);
  const cleanTitle = displayDayTitle(day.title);
  const dayName = cleanTitle ? `D${dNo} ${cleanTitle}` : `D${dNo}`;

  return {
    dayId: day.id,
    date,
    dayName,
    programLabel: programLabel(db, studentId, day.date),
    studentName: student?.name ?? "",
    tonnageWorkingKg,
    tonnageWithWarmupKg,
    hasWarmupSets: warmupSetsList.length > 0,
    mainTonnageWorkingKg,
    mainTonnageWithWarmupKg,
    hasMainSets: mainWorkingList.length > 0 || mainWarmupList.length > 0,
    hasMainWarmupSets: mainWarmupList.length > 0,
    workingSets: workingSetsList.length,
    workingReps,
    totalSets: daySets.length,
    totalReps: workingReps + warmupReps,
    mainWorkingSets: mainWorkingList.length,
    mainWorkingReps,
    mainTotalSets: mainWorkingList.length + mainWarmupList.length,
    mainTotalReps: mainWorkingReps + mainWarmupReps,
    vsLastWeek,
    durationSeconds,
    durationSource,
    durationHasBreak,
    bestMainSet,
    estimatedE1rmKg,
    estimatedE1rmExercise,
    sessionRpe: typeof day.sessionRpe === "number" && Number.isFinite(day.sessionRpe) ? day.sessionRpe : null,
    prRecords,
    prItems,
  };
}

/** 格式化公斤數值，整數不帶小數點，小數最多一位（例如 165、162.5）。 */
export function formatKgNumber(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded)
    ? rounded.toLocaleString("en-US")
    : rounded.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

/** 格式化總噸位，例如「9,480 公斤」。 */
export function formatTonnageKg(kg: number): string {
  return `${Math.max(0, Math.round(kg)).toLocaleString("en-US")} 公斤`;
}

/** 依容量口徑與熱身開關回傳總噸位標籤（整體：「總噸位」，主項：「主項總噸位」）。 */
export function tonnageHeadingLabel(scope: ShareCardVolumeScope, includeWarmup: boolean): string {
  const base = scope === "main" ? "主項總噸位" : "總噸位";
  return includeWarmup ? `${base}（含熱身）` : base;
}

/** 格式化執行時間，例如「85分 20秒」、「75 分鐘」、「45 秒」；無資料回傳 null。 */
export function formatDurationSeconds(seconds: number | null): string | null {
  if (seconds === null || !Number.isFinite(seconds) || seconds <= 0) return null;
  const total = Math.round(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  if (mins === 0) return `${secs} 秒`;
  if (secs === 0) return `${mins} 分鐘`;
  return `${mins}分 ${String(secs).padStart(2, "0")}秒`;
}

/** 格式化主項最佳組，例如「硬舉 165 kg × 3」。 */
export function formatBestSet(best: ShareCardBestSet | null): string | null {
  if (!best) return null;
  return `${best.exercise} ${formatKgNumber(best.loadKg)} kg × ${best.reps}`;
}

/** 格式化估計 e1RM，例如「192.5 kg」。 */
export function formatE1rm(kg: number | null): string | null {
  if (kg === null || !Number.isFinite(kg) || kg <= 0) return null;
  return `${formatKgNumber(kg)} kg`;
}

/** 格式化單次 RPE：0 顯示「RPE <4」，其餘顯示「RPE 8.5」。 */
export function formatSessionRpe(rpe: number | null): string | null {
  if (rpe === null || !Number.isFinite(rpe)) return null;
  if (rpe === 0) return "RPE <4";
  return `RPE ${formatKgNumber(rpe)}`;
}

/** 格式化日期 YYYY-MM-DD 為 YYYY/MM/DD。 */
export function formatShareDate(dateKey: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return dateKey.replaceAll("-", "/");
  return dateKey;
}

/** 格式化「比上週」文字，例如「比上週 +12%」、「比上週 -5%」、「主項比上週 +8%」。 */
export function formatVsLastWeek(
  comp: ShareCardWeekComparison | null,
  scope: ShareCardVolumeScope = "all",
): string | null {
  if (!comp) return null;
  const prefix = scope === "main" ? "主項比上週" : "比上週";
  const signed = comp.deltaPct > 0 ? `+${comp.deltaPct}%` : `${comp.deltaPct}%`;
  return `${prefix} ${signed}`;
}

/** 格式化單一 PR 項目，例如「低槓深蹲 PR 180 kg × 3」或「臥推 e1RM PR 112 kg」。 */
export function formatPrItem(item: ShareCardPrItem): string {
  if (item.kind === "e1rm" && item.e1rmKg !== undefined) {
    return `${item.exercise} e1RM PR ${formatKgNumber(item.e1rmKg)} kg`;
  }
  return `${item.exercise} PR ${formatKgNumber(item.loadKg ?? 0)} kg × ${item.reps ?? 0}`;
}

/** 格式化 PR 清單並依上限優雅截斷（預設最多顯示 3 個，其餘標示「等 N 項」）。 */
export function formatPrList(
  items: ShareCardPrItem[],
  maxVisible = 3,
): { lines: string[]; overflowCount: number; overflowLabel: string | null } {
  if (items.length === 0) return { lines: [], overflowCount: 0, overflowLabel: null };
  const limit = Math.max(1, maxVisible);
  const visible = items.slice(0, limit).map(formatPrItem);
  const overflowCount = Math.max(0, items.length - limit);
  return {
    lines: visible,
    overflowCount,
    overflowLabel: overflowCount > 0 ? `等 ${overflowCount} 項` : null,
  };
}

/** 依目前容量口徑與熱身開關，計算顯示用的噸位、組數、次數與比上週數據。 */
export function activeVolumeStats(
  card: ShareCardData,
  includeWarmup: boolean,
  scope: ShareCardVolumeScope = "all",
) {
  if (scope === "main") {
    return {
      tonnageKg: includeWarmup ? card.mainTonnageWithWarmupKg : card.mainTonnageWorkingKg,
      sets: includeWarmup ? card.mainTotalSets : card.mainWorkingSets,
      reps: includeWarmup ? card.mainTotalReps : card.mainWorkingReps,
      vsLastWeek: includeWarmup ? card.vsLastWeek.mainWithWarmup : card.vsLastWeek.mainWorking,
    };
  }
  return {
    tonnageKg: includeWarmup ? card.tonnageWithWarmupKg : card.tonnageWorkingKg,
    sets: includeWarmup ? card.totalSets : card.workingSets,
    reps: includeWarmup ? card.totalReps : card.workingReps,
    vsLastWeek: includeWarmup ? card.vsLastWeek.allWithWarmup : card.vsLastWeek.allWorking,
  };
}

/** 產生檔名，例如 realm-breaker-20260418-checkin.png、sticker.png 或 video.mp4。 */
export function shareCardFilename(card: ShareCardData, transparent: boolean, ext: "png" | "mp4" | "webm" = "png"): string {
  const datePart = card.date.replaceAll("-", "") || "workout";
  if (ext !== "png") return `realm-breaker-${datePart}-video.${ext}`;
  const suffix = transparent ? "sticker" : "checkin";
  return `realm-breaker-${datePart}-${suffix}.png`;
}
