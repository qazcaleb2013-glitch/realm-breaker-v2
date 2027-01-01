import { bumpLoad } from "./load-step";
import { rpeText } from "@/lib/rpe-definitions";
/** 共用驗證層（A1）：前端即時驗證與伺服器用同一份規則。
 * 伺服器端 parsePlan / parseReadiness / sets API 的數字範圍見下方常數註解；
 * 新增欄位時先在這裡加規則，再在伺服器端對照，兩邊不要各寫一套。 */

/** 欄位錯誤：key 是欄位名，message 顯示在該欄位旁邊，不要只丟在頁面底部。 */
export type FieldErrors = Record<string, string | undefined>;

export const LOAD_KG = { min: 0, max: 700 } as const;
export const REPS = { min: 1, max: 100 } as const;
export const RPE = { min: 4, max: 10, step: 0.5 } as const;
export const SESSION_RPE = { min: 4, max: 10, step: 0.5 } as const;
/** 全站統一 RPE 量表：0（低於 4 / 極輕鬆）＋ 4 至 10（級距 0.5）。 */
export const RPE_SCALE_VALUES = [0, 4, 4.5, 5, 5.5, 6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10] as const;

/** 是否為合法 RPE 數值：0，或 4 至 10 且為 0.5 的倍數。 */
export function isValidRpeValue(n: number): boolean {
  if (!Number.isFinite(n)) return false;
  if (n === 0) return true;
  return n >= RPE.min && n <= RPE.max && Math.round(n * 2) === n * 2;
}
export const RIR = { min: 0, max: 10 } as const;
export const MANUAL_MINUTES = { min: 1, max: 600 } as const;
export const PLAN_SETS = { min: 1, max: 20 } as const;
export const CYCLE_PCT = { min: -20, max: 20 } as const;
/** S6：訓練時長封頂，超過視為時間戳異常，不直接顯示。 */
export const SESSION_MINUTES_CAP = 600;
/** S6：組間超過這麼久視為中斷，不計入訓練時長。 */
export const SESSION_BREAK_MINUTES = 15;

/** 重量步進（A2）：不要鎖死 2.5 kg，有些學生每次只能加一點點，也有人想一次加 5。
 * 預設 2.5，依學生／動作可選 0.5 / 1 / 1.25 / 5。 */
export const WEIGHT_STEPS = [0.5, 1, 1.25, 2.5, 5] as const;
export type WeightStep = (typeof WEIGHT_STEPS)[number];
export const DEFAULT_WEIGHT_STEP: WeightStep = 2.5;

/** ＋／− 一次一個步進，並對齊步進的整數倍（118.75 按 ＋2.5 → 120，不會變 121.25）。 */
export function stepLoad(kg: number, step: WeightStep, dir: 1 | -1): number {
  return bumpLoad(kg || 0, dir, step);
}
export function roundToStep(kg: number, step: WeightStep): number {
  return Math.round((kg / step) * 100) / 100 * step;
}

/** RPE 白話定義（S9）：常駐顯示，不靠長按。內容一律照 RB RTS 量表（見 rpe-definitions）。 */
export function rpeDefinition(rpe: number): string {
  return rpeText(rpe) ?? `RPE ${rpe}`;
}
export const MRS_EXPLAIN = "做到技術力竭：動作一變形就停，不是做到完全推不動。";

/**
 * 重量：空白不准（S1），Number("") 會變 0 kg 存進去是髒資料的來源。
 * 輔助項（allowZero）自體重無負重時重量本來就是 0（例如引體向上），
 * 明確輸入 0 可以記；空白（含純空格）仍擋下，不會自動變 0。
 * 主項維持 >0，避免誤記。
 */
export function validateLoadKg(
  raw: string | number | null | undefined,
  opts?: { allowZero?: boolean },
): string | undefined {
  if (raw === null || raw === undefined || (typeof raw === "string" && raw.trim() === ""))
    return "請填重量，空白不能記成 0 kg";
  const n = typeof raw === "string" ? Number(raw) : raw;
  if (!Number.isFinite(n)) return "重量需要是數字";
  if (n < LOAD_KG.min) return "重量不能小於 0 kg";
  if (n === 0 && !opts?.allowZero) return "主項重量要大於 0 kg（輔助項自體重才填 0）";
  if (n > LOAD_KG.max) return `重量不能超過 ${LOAD_KG.max} kg`;
  return undefined;
}

/** 伺服器端同一套規則：輔助項（非主項）可記 0 kg，主項必須 >0。 */
export function validatePrescriptionLoadKg(loadKg: number, isMain: boolean): string | undefined {
  return validateLoadKg(loadKg, { allowZero: !isMain });
}
export function validateReps(raw: string | number | null | undefined): string | undefined {
  if (raw === "" || raw === null || raw === undefined) return "請填次數";
  const n = typeof raw === "string" ? Number(raw) : raw;
  if (!Number.isFinite(n) || !Number.isInteger(n)) return "次數要是整數";
  if (n < REPS.min || n > REPS.max) return `次數需在 ${REPS.min} 至 ${REPS.max}`;
  return undefined;
}
export function validateRpe(raw: string | number | null | undefined): string | undefined {
  if (raw === "" || raw === null || raw === undefined) return "請選 RPE";
  const n = typeof raw === "string" ? Number(raw) : raw;
  if (!Number.isFinite(n)) return "RPE 需要是數字";
  if (n !== 0 && (n < RPE.min || n > RPE.max)) return `RPE 需為 0 或 ${RPE.min} 至 ${RPE.max} 之間`;
  if (Math.round(n * 2) !== n * 2) return "RPE 以 0.5 為單位";
  return undefined;
}
export function validateRir(raw: string | number | null | undefined): string | undefined {
  if (raw === "" || raw === null || raw === undefined) return "請填 RIR";
  const n = typeof raw === "string" ? Number(raw) : raw;
  if (!Number.isFinite(n) || !Number.isInteger(n)) return "RIR 要是 0 至 10 的整數";
  if (n < RIR.min || n > RIR.max) return "RIR 需在 0 至 10";
  return undefined;
}
export function validateManualMinutes(raw: string | number | null | undefined): string | undefined {
  if (raw === "" || raw === null || raw === undefined) return "請填訓練時長";
  const n = typeof raw === "string" ? Number(raw) : raw;
  if (!Number.isFinite(n)) return "時長需要是數字";
  if (n < MANUAL_MINUTES.min || n > MANUAL_MINUTES.max)
    return `時長需在 ${MANUAL_MINUTES.min} 至 ${MANUAL_MINUTES.max} 分鐘`;
  return undefined;
}
/** 完成課表必填：單次 RPE（0 或 4 至 10，以 0.5 為單位）。 */
export function validateSessionRpe(raw: unknown): string | undefined {
  if (raw === null || raw === undefined || (typeof raw === "string" && raw.trim() === ""))
    return "請選擇單次 RPE（0 或 4 至 10）";
  if (typeof raw !== "number" && typeof raw !== "string") return "單次 RPE 需要是數字";
  const n = typeof raw === "string" ? Number(raw) : raw;
  if (!Number.isFinite(n)) return "單次 RPE 需要是數字";
  if (n !== 0 && (n < SESSION_RPE.min || n > SESSION_RPE.max))
    return `單次 RPE 需為 0 或 ${SESSION_RPE.min} 至 ${SESSION_RPE.max} 之間`;
  if (Math.round(n * 2) !== n * 2) return "單次 RPE 以 0.5 為單位";
  return undefined;
}
/** 完成課表訓練時長驗證（1 至 600 分鐘，不含破折號）。 */
export function validateSessionMinutes(raw: unknown): string | undefined {
  if (raw === null || raw === undefined || (typeof raw === "string" && raw.trim() === ""))
    return "請輸入訓練時長（1 至 600 分鐘）";
  if (typeof raw !== "number" && typeof raw !== "string") return "訓練時長需要是數字";
  const n = typeof raw === "string" ? Number(raw) : raw;
  if (!Number.isFinite(n)) return "訓練時長需要是數字";
  if (n < MANUAL_MINUTES.min || n > MANUAL_MINUTES.max)
    return `訓練時長需在 ${MANUAL_MINUTES.min} 至 ${MANUAL_MINUTES.max} 分鐘之間`;
  return undefined;
}
/** 排課標題選填（編號 D 幾由系統自動排，標題只是自訂名稱）；只擋太長。 */
export function validatePlanTitle(title: string): string | undefined {
  if (title.trim().length > 40) return "標題太長（最多 40 字）";
  return undefined;
}
/** C9：週期百分比即時限制。 */
export function validateCyclePct(raw: string | number | null | undefined): string | undefined {
  if (raw === "" || raw === null || raw === undefined) return "請填百分比";
  const n = typeof raw === "string" ? Number(raw) : raw;
  if (!Number.isFinite(n)) return "百分比需要是數字";
  if (n < CYCLE_PCT.min || n > CYCLE_PCT.max) return `百分比需在 ${CYCLE_PCT.min}% 至 ${CYCLE_PCT.max}%`;
  return undefined;
}
