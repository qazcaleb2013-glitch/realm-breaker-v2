/** 槓片計算：總重 → 每邊要掛的槓片。純函式，方便測試。 */

export interface BarSetup {
  /** 槓重（kg） */
  barKg: number;
  /** 每個卡扣重量（kg），沒有卡扣填 0 */
  collarKg: number;
  /** 可用槓片（kg），由大到小 */
  plates: number[];
}

/** 比賽規格：20 kg 槓 + 2.5 kg 卡扣，IPF 槓片。 */
export const COMPETITION_SETUP: BarSetup = {
  barKg: 20,
  collarKg: 2.5,
  plates: [25, 20, 15, 10, 5, 2.5, 1.25, 0.5],
};

export interface PlateResult {
  /** 每邊槓片，由內到外（大到小） */
  perSide: number[];
  /** 實際總重（若無法剛好湊到，取不超過目標的最接近重量） */
  totalKg: number;
  /** 是否剛好等於目標重量 */
  exact: boolean;
}

/**
 * 回傳每邊要掛的槓片。目標低於「槓 + 卡扣」時回傳 null。
 * 用貪婪法：IPF 槓片組合（25/20/15/10/5/2.5/1.25/0.5）下，貪婪法即最少片數。
 */
export function platesPerSide(
  totalKg: number,
  setup: BarSetup = COMPETITION_SETUP,
): PlateResult | null {
  if (!Number.isFinite(totalKg)) return null;
  const empty = setup.barKg + setup.collarKg * 2;
  if (totalKg < empty) return null;
  // 以 0.01 kg 為單位計算，避免浮點誤差
  let remaining = Math.round(((totalKg - empty) / 2) * 100);
  const perSide: number[] = [];
  for (const plate of [...setup.plates].sort((a, b) => b - a)) {
    const unit = Math.round(plate * 100);
    while (unit > 0 && remaining >= unit) {
      perSide.push(plate);
      remaining -= unit;
    }
  }
  const loadedPerSide = perSide.reduce((sum, plate) => sum + plate, 0);
  const actual = Math.round((empty + loadedPerSide * 2) * 100) / 100;
  return { perSide, totalKg: actual, exact: remaining === 0 };
}

/** IPF 槓片顏色（給畫面用）。 */
export function plateColor(kg: number): string {
  switch (kg) {
    case 25:
      return "#D9534F";
    case 20:
      return "#3E7BD6";
    case 15:
      return "#E8C547";
    case 10:
      return "#3FA35B";
    case 5:
      return "#F4F4F2";
    case 2.5:
      return "#2B2B2F";
    default:
      return "#C9C9CF";
  }
}
