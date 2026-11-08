/**
 * 動作級別：1 主項、2 輔助、3 單關節。
 * 來源優先順序：教練在試算表上塗的底色（藍／綠／橘）→ 動作名稱推測 → 有重量範圍就是 1，否則 2。
 */
import { mainLiftForName } from "@/lib/imports/sheet-log-parser";

export type ExerciseTier = 1 | 2 | 3;

export interface Rgb {
  red?: number;
  green?: number;
  blue?: number;
}

/** Google 試算表的底色是 0–1 的 RGB。白色、灰色或沒塗色回傳 null。 */
export function tierFromFill(color: Rgb | null | undefined): ExerciseTier | null {
  if (!color) return null;
  const r = color.red ?? 0;
  const g = color.green ?? 0;
  const b = color.blue ?? 0;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  if (max < 0.15 || delta < 0.06) return null; // 黑、白、灰
  let hue: number;
  if (max === r) hue = 60 * (((g - b) / delta) % 6);
  else if (max === g) hue = 60 * ((b - r) / delta + 2);
  else hue = 60 * ((r - g) / delta + 4);
  if (hue < 0) hue += 360;
  if (hue >= 170 && hue < 270) return 1; // 藍
  if (hue >= 75 && hue < 170) return 2; // 綠
  if (hue >= 15 && hue < 75) return 3; // 橘、黃
  return null;
}

const ISOLATION = /(臂屈伸|彎舉|側平舉|前平舉|飛鳥|夾胸|腿伸|腿屈|腿後勾|小腿|提踵|捲腹|face\s*pull|cable|curl|raise|fly|extension|kickback|crunch|shrug|聳肩|反向蝴蝶|蝴蝶機)/i;

/** 沒有底色資訊時，用名稱與是否有建議重量來推測。 */
export function guessTier(name: string, hasLoadRange: boolean): ExerciseTier {
  if (mainLiftForName(name) || hasLoadRange) return 1;
  if (ISOLATION.test(name)) return 3;
  return 2;
}

/** 主項：名稱完全符合，或前面的主項名稱加上「頂組」「back-off」之類的後綴（例：低槓深蹲 頂組）。 */
export function isMainLiftName(name: string): boolean {
  const trimmed = name.trim();
  const base = trimmed.split(/[\s（(]/)[0];
  return mainLiftForName(trimmed) !== null || mainLiftForName(base) !== null;
}

/** 一級主項一律紅色，不看試算表底色；其他動作才看底色。 */
export function tierOf(p: { exercise: string; tier?: ExerciseTier; isMainLift: boolean }): ExerciseTier {
  if (p.isMainLift || isMainLiftName(p.exercise)) return 1;
  return p.tier ?? guessTier(p.exercise, p.isMainLift);
}

export const TIER_LABEL: Record<ExerciseTier, string> = { 1: "一級", 2: "二級", 3: "三級" };
