/**
 * RPE 推進系統：依「最近一次這個動作的頂組實際 RPE」，換算這週同動作的建議重量。
 *
 * 做法（全部是固定規則，沒有模型）：
 *  1. 取最近一堂（14 天內）這個動作最重的正式組，用疲勞百分比表（含個人修正）反推它顯示的 e1RM：
 *     e1RM = 重量 ÷ chartPct(次數, 實際RPE)。
 *  2. 用這個 e1RM 對這週的目標次數、目標 RPE 查表，得到建議重量（四捨五入到 1.25 kg）。
 *  3. 一次最多 +5%、最多 −10%（相對於那組的重量），超過就截斷並註明。
 *
 * 只產生建議與依據，**不會寫入課表**；教練按「採用」才會填進重量欄。
 * 純函式，不碰儲存。
 */
import { addDays } from "@/lib/date-utils";
import type { Database, MainLift } from "@/lib/domain";
import { chartPct, loadForTarget } from "@/lib/rpe-chart";
import { mainLiftOf } from "@/lib/progress/analytics";
import { resolveRpeProfile } from "@/lib/rpe-profile";

export const PROGRESSION_LIMITS = {
  /** 往回看幾天內的紀錄才算數 */
  lookbackDays: 14,
  /** 單次建議最多加幾 %、最多減幾 % */
  maxUpPct: 5,
  maxDownPct: 10,
  /** 超過這個天數的依據，信心降一級 */
  staleDays: 10,
  maxReps: 12,
} as const;

export interface ProgressionSet {
  exercise: string;
  date: string;
  loadKg: number;
  reps: number;
  rpe: number;
  /** 這組的速度／保留次數自評是否與 RPE 一致；沒做頂組確認就是 null */
  consistent: boolean | null;
}

export type ProgressionConfidence = "high" | "medium" | "low";

export interface ProgressionSuggestion {
  exercise: string;
  lift: MainLift;
  /** 建議重量（kg） */
  loadKg: number;
  /** 相對依據組的重量 */
  deltaKg: number;
  deltaPct: number;
  basis: { date: string; loadKg: number; reps: number; rpe: number; e1rmKg: number; setsInSession: number };
  target: { reps: number; rpe: number };
  confidence: ProgressionConfidence;
  /** 給教練看的一句話：怎麼算出來的 */
  reason: string;
  /** 需要教練留意的事 */
  flags: string[];
}

const round1 = (value: number) => Math.round(value * 10) / 10;

/** 「5」「5-6」「3x」之類取開頭數字（跟匯入解析一致）。不是正整數就回 null。 */
export function leadingNumber(text: string): number | null {
  const match = text.trim().match(/^\d+(\.\d+)?/);
  if (!match) return null;
  const value = Number(match[0]);
  return Number.isFinite(value) && value > 0 ? value : null;
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** 某位學員一段日期內三大項（含變化式）的正式組，帶上頂組自評是否一致。 */
export function recentProgressionSets(db: Database, studentId: string, from: string, to: string): ProgressionSet[] {
  const prescriptions = new Map(db.prescriptions.filter((item) => item.studentId === studentId).map((item) => [item.id, item]));
  const days = new Map(db.days.filter((day) => day.studentId === studentId).map((day) => [day.id, day.date]));
  const out: ProgressionSet[] = [];
  for (const set of db.setLogs) {
    if (set.studentId !== studentId || !set.isWorkingSet || !(set.loadKg > 0) || !(set.reps >= 1) || !(set.rpe > 0)) continue;
    const prescription = prescriptions.get(set.prescriptionId);
    const date = prescription ? days.get(prescription.dayId) : undefined;
    if (!prescription || !date || date < from || date > to || !mainLiftOf(prescription.exercise)) continue;
    out.push({
      exercise: prescription.exercise.trim(),
      date,
      loadKg: set.loadKg,
      reps: set.reps,
      rpe: set.rpe,
      consistent: set.topCheck ? set.topCheck.consistent : null,
    });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

export interface SuggestInput {
  exercise: string;
  /** 這週處方的次數／目標 RPE（教練課表頁的文字欄位） */
  reps: string;
  rpe: string;
  /** 學員這一項的個人修正（百分點），沒有就 0 */
  chartOffset?: number;
  history: ProgressionSet[];
  /** 今天（或要排的那週的第一天）；用來判斷依據太舊 */
  asOf: string;
}

/**
 * 產生一個動作的推進建議。沒有足夠資料（不是三大項、沒填次數／RPE、14 天內沒有同動作紀錄…）回 null，
 * 不硬湊一個數字。
 */
export function suggestProgression(input: SuggestInput): ProgressionSuggestion | null {
  const exercise = input.exercise.trim();
  const lift = mainLiftOf(exercise);
  if (!lift) return null;
  const reps = leadingNumber(input.reps);
  const targetRpe = leadingNumber(input.rpe);
  if (!reps || !Number.isInteger(reps) || reps > PROGRESSION_LIMITS.maxReps) return null;
  if (!targetRpe || targetRpe < 5 || targetRpe > 10) return null;
  const offset = input.chartOffset ?? 0;

  const mine = input.history.filter(
    (set) => set.exercise === exercise && set.rpe >= 5 && set.rpe <= 10 && set.reps <= PROGRESSION_LIMITS.maxReps && daysBetween(set.date, input.asOf) <= PROGRESSION_LIMITS.lookbackDays,
  );
  if (!mine.length) return null;
  const latestDate = mine.reduce((max, set) => (set.date > max ? set.date : max), mine[0].date);
  const session = mine.filter((set) => set.date === latestDate);
  // 頂組＝那一堂最重的一組；同重量取 RPE 高的。
  const top = session.reduce((best, set) => (set.loadKg > best.loadKg || (set.loadKg === best.loadKg && set.rpe > best.rpe) ? set : best), session[0]);

  const e1rmKg = round1(top.loadKg / (chartPct(lift, top.reps, top.rpe, offset) / 100));
  const raw = loadForTarget(lift, e1rmKg, reps, targetRpe, offset);
  const ceiling = Math.round((top.loadKg * (1 + PROGRESSION_LIMITS.maxUpPct / 100)) / 1.25) * 1.25;
  const floor = Math.round((top.loadKg * (1 - PROGRESSION_LIMITS.maxDownPct / 100)) / 1.25) * 1.25;
  const loadKg = Math.min(ceiling, Math.max(floor, raw));

  const flags: string[] = [];
  if (loadKg !== raw) {
    flags.push(
      raw > loadKg
        ? `表上算出 ${raw} kg，但單次最多加 ${PROGRESSION_LIMITS.maxUpPct}%，已截到 ${loadKg} kg`
        : `表上算出 ${raw} kg，但單次最多減 ${PROGRESSION_LIMITS.maxDownPct}%，已截到 ${loadKg} kg`,
    );
  }
  const age = daysBetween(top.date, input.asOf);
  if (age > PROGRESSION_LIMITS.staleDays) flags.push(`依據是 ${age} 天前的紀錄`);
  if (top.consistent === false) flags.push("那組頂組的速度／保留次數與 RPE 對不上，建議先看影片再決定");
  if (top.rpe >= 10) flags.push("那組是力竭（RPE 10），e1RM 可能被低估");

  let confidence: ProgressionConfidence = session.length >= 3 ? "high" : session.length === 2 ? "medium" : "low";
  const downgrade = (level: ProgressionConfidence): ProgressionConfidence => (level === "high" ? "medium" : "low");
  if (age > PROGRESSION_LIMITS.staleDays) confidence = downgrade(confidence);
  if (top.consistent === false) confidence = "low";

  const deltaKg = round1(loadKg - top.loadKg);
  const deltaPct = round1((deltaKg / top.loadKg) * 100);
  const sign = deltaKg > 0 ? "+" : "";
  const reason =
    `${top.date.slice(5).replace("-", "/")} 頂組 ${top.loadKg}×${top.reps} @${top.rpe} → 推算 e1RM ${e1rmKg} kg；` +
    `這週 ${reps} 下 @${targetRpe} 約 ${loadKg} kg（${sign}${deltaKg} kg，${sign}${deltaPct}%）`;

  return {
    exercise,
    lift,
    loadKg,
    deltaKg,
    deltaPct,
    basis: { date: top.date, loadKg: top.loadKg, reps: top.reps, rpe: top.rpe, e1rmKg, setsInSession: session.length },
    target: { reps, rpe: targetRpe },
    confidence,
    reason,
    flags,
  };
}

/** 每一項的個人修正（百分點），給前端做即時建議。 */
export function chartOffsets(stored: Parameters<typeof resolveRpeProfile>[0]): Record<MainLift, number> {
  return {
    squat: resolveRpeProfile(stored, "squat").chartOffset,
    bench: resolveRpeProfile(stored, "bench").chartOffset,
    deadlift: resolveRpeProfile(stored, "deadlift").chartOffset,
  };
}

export interface ProgressionContext {
  /** 排這一週之前 14 天內的三大項正式組 */
  history: ProgressionSet[];
  offsets: Record<MainLift, number>;
  /** 以這一天為基準算「幾天前」＝要排的那週的第一天 */
  asOf: string;
}

/** 教練課表頁要的資料：前端依教練正在填的次數／RPE 即時算建議。 */
export function progressionContext(db: Database, studentId: string, weekStart: string): ProgressionContext {
  const student = db.students.find((item) => item.id === studentId);
  return {
    history: recentProgressionSets(db, studentId, addDays(weekStart, -PROGRESSION_LIMITS.lookbackDays), addDays(weekStart, -1)),
    offsets: chartOffsets(student?.rpeProfiles),
    asOf: weekStart,
  };
}

/** 用 progressionContext 的資料幫課表上的一個動作算建議（自動帶入該項的個人修正）。 */
export function suggestFromContext(context: ProgressionContext, row: { exercise: string; reps: string; rpe: string }): ProgressionSuggestion | null {
  const lift = mainLiftOf(row.exercise.trim());
  if (!lift) return null;
  return suggestProgression({ ...row, chartOffset: context.offsets[lift], history: context.history, asOf: context.asOf });
}
