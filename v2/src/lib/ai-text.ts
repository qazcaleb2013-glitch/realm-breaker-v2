/** 檢查 AI 寫的文字：不能出現資料裡沒有的數字，不能有破折號。 */

const ZH_DIGIT: Record<string, number> = { 零: 0, 一: 1, 二: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };

const toHalfWidth = (s: string) => s.replace(/[０-９．％]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));

/** 一段文字（或 JSON 資料）裡出現過的所有數字（取絕對值）。 */
export function numbersIn(value: unknown): Set<number> {
  const text = toHalfWidth(typeof value === "string" ? value : JSON.stringify(value));
  return new Set((text.replace(/(\d),(?=\d{3})/g, "$1").match(/\d+(\.\d+)?/g) ?? []).map(Number));
}

/** 帶某個單位的數字只能是這些。unit 是正規表示式片段，例如 "公斤|kg"。 */
export interface UnitRule { unit: string; allowed: Set<number> }

/** 一段資料文字裡，帶某個單位的數字。 */
export const numbersWithUnit = (text: string, unit: string): number[] =>
  [...toHalfWidth(text).matchAll(new RegExp(`(\\d+(?:\\.\\d+)?)\\s*(?:${unit})`, "gi"))].map((m) => Number(m[1]));

/**
 * 文字裡的數字都要在 allowed 裡。中文數字加單位（五公斤、三組）也算數字；
 * 「十幾」「百分之」這類說法一律不收。
 */
export function onlyAllowedNumbers(text: string, allowed: Set<number>, units: UnitRule[] = []): boolean {
  const t = toHalfWidth(text).replace(/e?1RM/gi, "");
  // 單一中文數字換成阿拉伯數字，再看帶單位的數字是不是那個單位該有的
  const digits = t.replace(/[零一二兩三四五六七八九十](?=\s*(公斤|kg|組|趴|%))/gi, (c) => String(ZH_DIGIT[c]));
  for (const u of units) for (const m of digits.matchAll(new RegExp(`(\\d+(?:\\.\\d+)?)\\s*(?:${u.unit})`, "gi"))) if (!u.allowed.has(Number(m[1]))) return false;
  if (/百分之|[一二兩三四五六七八九十百]{2,}\s*(公斤|kg|組|下|趴)/i.test(t)) return false;
  for (const m of t.matchAll(/([零二兩三四五六七八九十])\s*(公斤|kg|組|下|趴|%)/gi)) if (!allowed.has(ZH_DIGIT[m[1]])) return false;
  // 「一組」「一下」是一般說法；「一公斤」「一趴」才當數字看
  if (/一\s*(公斤|kg|趴|%)/i.test(t) && !allowed.has(1)) return false;
  return [...numbersIn(t)].every((n) => allowed.has(n));
}

/** 畫面文字不用破折號。 */
export const noDashes = (text: string) =>
  text.replace(/\s*(——|—|–|─|﹘|―)+\s*/g, "，").replace(/，([，。！？；：])/g, "$1").replace(/([，。！？；：])，/g, "$1");
