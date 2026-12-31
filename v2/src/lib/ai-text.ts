/** 檢查與清理 AI 產生的文字：不能出現報告裡沒有的數字，且前台文字不使用破折號。 */

const ZH_DIGIT: Record<string, number> = {
  零: 0, 一: 1, 二: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10,
};

const toHalfWidth = (s: string) =>
  s.replace(/[０-９．％]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));

/** 一段文字（或 JSON 資料）裡出現過的所有數字（取絕對值）。 */
export function numbersIn(value: unknown): Set<number> {
  const text = toHalfWidth(typeof value === "string" ? value : JSON.stringify(value));
  return new Set((text.replace(/(\d),(?=\d{3})/g, "$1").match(/\d+(\.\d+)?/g) ?? []).map(Number));
}

/** 帶某個單位的數字只能是這些。unit 是正規表示式片段，例如 "公斤|kg"。 */
export interface UnitRule {
  unit: string;
  allowed: Set<number>;
}

/** 一段資料文字裡，帶某個單位的數字。 */
export const numbersWithUnit = (text: string, unit: string): number[] =>
  [...toHalfWidth(text).matchAll(new RegExp(`(\\d+(?:\\.\\d+)?)\\s*(?:${unit})`, "gi"))].map((m) => Number(m[1]));

const UNIT_WORDS = "公斤|kg|組|趴|%|小時|分鐘|天|倍|bpm|ms";

/**
 * 文字裡的數字都必須在 allowed 裡。中文數字加單位（五公斤、三組、七小時）也當作數字檢查；
 * 「十幾」「百分之」這類模糊數字說法一律不收。
 */
export function onlyAllowedNumbers(text: string, allowed: Set<number>, units: UnitRule[] = []): boolean {
  const t = toHalfWidth(text).replace(/e?1RM/gi, "").replace(/sRPE/gi, "").replace(/D[1-7]\b/g, "");
  const digits = t.replace(
    new RegExp(`[零一二兩三四五六七八九十](?=\\s*(?:${UNIT_WORDS}))`, "gi"),
    (c) => String(ZH_DIGIT[c]),
  );
  for (const u of units) {
    for (const m of digits.matchAll(new RegExp(`(\\d+(?:\\.\\d+)?)\\s*(?:${u.unit})`, "gi"))) {
      if (!u.allowed.has(Number(m[1]))) return false;
    }
  }
  if (new RegExp(`百分之|[一二兩三四五六七八九十百]{2,}\\s*(?:${UNIT_WORDS}|下)`, "i").test(t)) return false;
  for (const m of t.matchAll(new RegExp(`([零二兩三四五六七八九十])\\s*(?:${UNIT_WORDS}|下)`, "gi"))) {
    if (!allowed.has(ZH_DIGIT[m[1]])) return false;
  }
  // 「一組」「一下」「一天」是一般自然語氣；「一公斤」「一趴」「一小時」才當明確數字檢查
  if (/一\s*(公斤|kg|趴|%|小時|bpm|ms)/i.test(t) && !allowed.has(1)) return false;
  return [...numbersIn(t)].every((n) => allowed.has(n));
}

/** 畫面文字不使用破折號（em-dash、en-dash、水平橫槓、雙連字號）。 */
export const noDashes = (text: string): string =>
  text
    .replace(/(\d)\s*(?:——|—|–|─|﹘|―|--+)\s*(\d)/g, "$1 至 $2")
    .replace(/\s*(?:——|—|–|─|﹘|―|--+)+\s*/g, "，")
    .replace(/，([，。！？；：])/g, "$1")
    .replace(/([，。！？；：])，/g, "$1");
