import { todayTaipei } from "@/lib/dates";
import { daySummary } from "@/lib/day-summary";
import { SESSION_MINUTES_CAP } from "@/lib/input-validation";
import { dayStatus, displayDayTitle, programLabel, trainingDayNo } from "@/lib/program";
import { studentE1rm } from "@/lib/rpe-table";
import { BREAK_SEC, dayTiming } from "@/lib/session-timing";
import type { Database, Prescription, SetLog } from "@/lib/types";

export type ShareCardLayout =
  | "classic"
  | "minimal-bar"
  | "big-number"
  | "medal"
  | "ticket"
  | "split-poster"
  | "bold-orange"
  | "corner-minimal";
export type ShareCardBgPreset = "dark-forge" | "brand-pattern" | "ember-slate";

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

export interface ShareCardData {
  dayId: string;
  /** 實際完成日期（台北時間 YYYY-MM-DD），若無則退回課表錨點日期 */
  date: string;
  /** 例如「D3 硬舉 強度」 */
  dayName: string;
  /** 例如「W4 D3」 */
  programLabel: string;
  studentName: string;
  /** 僅正式組的 重量×次數 加總（kg） */
  tonnageWorkingKg: number;
  /** 含熱身組的 重量×次數 加總（kg） */
  tonnageWithWarmupKg: number;
  hasWarmupSets: boolean;
  /** 正式組數與總次數 */
  workingSets: number;
  workingReps: number;
  /** 全部組數與總次數（含熱身） */
  totalSets: number;
  totalReps: number;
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
  /** 當日打破的 PR 清單（重用 daySummary 與 db.prs 判定） */
  prRecords: ShareCardPr[];
}

export interface ShareCardOptions {
  layout: ShareCardLayout;
  bgPreset: ShareCardBgPreset;
  transparent: boolean;
  includeWarmup: boolean;
  showBestSet: boolean;
  showE1rm: boolean;
  showSetsReps: boolean;
  showSessionRpe: boolean;
  showPrBadge: boolean;
  showDate: boolean;
  showDayName: boolean;
  showStudentName: boolean;
}

export const DEFAULT_SHARE_CARD_OPTIONS: ShareCardOptions = {
  layout: "classic",
  bgPreset: "dark-forge",
  transparent: false,
  includeWarmup: false,
  showBestSet: true,
  showE1rm: false,
  showSetsReps: false,
  showSessionRpe: false,
  showPrBadge: true,
  showDate: true,
  showDayName: true,
  showStudentName: false,
};

export const SHARE_CARD_LAYOUTS: { id: ShareCardLayout; label: string; desc: string }[] = [
  { id: "classic", label: "經典槓鈴", desc: "置中數據與橘色槓鈴" },
  { id: "minimal-bar", label: "極簡底列", desc: "照片留白與底部數據" },
  { id: "big-number", label: "海報大字", desc: "超大數字與儀表數據" },
  { id: "medal", label: "完賽徽章", desc: "馬拉松獎牌圓環徽章" },
  { id: "ticket", label: "訓練票券", desc: "收據明細與條碼票根" },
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
 * 計算與 dayTiming 完全一致的秒數版本（從第一組正式組開始，排除 >15 分鐘中斷，封頂 600 分鐘）。
 */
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

/**
 * 彙整單一訓練日的打卡圖資料，完整重用既有計算模組：
 * - 總噸位：沿用 daySummary 正式組邏輯，並另外計算含熱身組版本
 * - 執行時間：沿用 day.sessionMinutes 與 dayTiming（排除中斷與封頂規則）
 * - e1RM：沿用 studentE1rm（含個人 RPE 表、動作庫折算與 RPE 0 排除）
 * - PR：沿用 daySummary.records 與 db.prs（不另創不同判定規則）
 */
export function buildShareCardData(db: Database, studentId: string, dayId: string): ShareCardData | null {
  const day = db.days.find((d) => d.id === dayId && d.studentId === studentId);
  if (!day) return null;

  const student = db.students.find((s) => s.id === studentId);
  const summary = daySummary(db, studentId, dayId);
  const rxs = db.prescriptions.filter((p) => p.dayId === day.id).sort((a, b) => a.order - b.order);
  const rxById = new Map(rxs.map((p) => [p.id, p]));
  const rxIds = new Set(rxs.map((p) => p.id));
  const daySets = db.sets.filter((s) => rxIds.has(s.prescriptionId));

  const workingSetsList = daySets.filter((s) => s.isWorking);
  const warmupSetsList = daySets.filter((s) => !s.isWorking);

  const workingVolumeRaw = workingSetsList.reduce((sum, s) => sum + Math.max(0, s.loadKg) * Math.max(0, s.reps), 0);
  const warmupVolumeRaw = warmupSetsList.reduce((sum, s) => sum + Math.max(0, s.loadKg) * Math.max(0, s.reps), 0);

  const tonnageWorkingKg = summary ? summary.volumeKg : Math.round(workingVolumeRaw);
  const tonnageWithWarmupKg = Math.round(workingVolumeRaw + warmupVolumeRaw);

  const workingReps = workingSetsList.reduce((sum, s) => sum + Math.max(0, s.reps), 0);
  const warmupReps = warmupSetsList.reduce((sum, s) => sum + Math.max(0, s.reps), 0);

  // 執行時間：優先採完成課表時記錄的 sessionMinutes；若與首末組實測分鐘相符，保留精確秒數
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

  // 主項最佳組與估計 e1RM（重用 studentE1rm）
  const est = studentE1rm(db, studentId);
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

  // PR 清單：合併 daySummary.records 與 db.prs（依動作與重量次數去重）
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
    workingSets: workingSetsList.length,
    workingReps,
    totalSets: daySets.length,
    totalReps: workingReps + warmupReps,
    durationSeconds,
    durationSource,
    durationHasBreak,
    bestMainSet,
    estimatedE1rmKg,
    estimatedE1rmExercise,
    sessionRpe: typeof day.sessionRpe === "number" && Number.isFinite(day.sessionRpe) ? day.sessionRpe : null,
    prRecords: [...prMap.values()],
  };
}

/** 格式化公斤數值，整數不帶小數點，小數最多一位（例如 165、162.5）。 */
export function formatKgNumber(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? rounded.toLocaleString("en-US") : rounded.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

/** 格式化總噸位，例如「9,480 公斤」。 */
export function formatTonnageKg(kg: number): string {
  return `${Math.max(0, Math.round(kg)).toLocaleString("en-US")} 公斤`;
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

/** 依目前開關計算顯示用的噸位、組數與次數。 */
export function activeVolumeStats(card: ShareCardData, includeWarmup: boolean) {
  return {
    tonnageKg: includeWarmup ? card.tonnageWithWarmupKg : card.tonnageWorkingKg,
    sets: includeWarmup ? card.totalSets : card.workingSets,
    reps: includeWarmup ? card.totalReps : card.workingReps,
  };
}

/** 產生檔名，例如 realm-breaker-20260418-d3.png 或 realm-breaker-20260418-sticker.png。 */
export function shareCardFilename(card: ShareCardData, transparent: boolean): string {
  const datePart = card.date.replaceAll("-", "") || "workout";
  const suffix = transparent ? "sticker" : "checkin";
  return `realm-breaker-${datePart}-${suffix}.png`;
}
