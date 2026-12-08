/**
 * 學員選的重量落在教練設的重量區間的哪個位置。
 * 區間只是參考，區間外也能記錄。超過上限代表狀態好、超過預期進度，是好事，不是警示。
 */
export type Zone = "below" | "low" | "mid" | "high" | "above";

export interface RangePosition {
  /** 0–100：在區間內的位置；區間外會夾在 0 或 100，另看 zone */
  pct: number;
  zone: Zone;
  label: string;
}

export const ZONE_LABEL: Record<Zone, string> = {
  below: "低於區間", low: "區間低段", mid: "區間中段", high: "區間高段", above: "超過進度",
};

/** 區間寬度為 0（或沒設）時回傳 null，表示沒有「位置」可言。 */
export function rangePosition(kg: number, min: number, max: number): RangePosition | null {
  if (!Number.isFinite(kg) || !(max > min) || !(max > 0)) return null;
  const raw = (kg - min) / (max - min);
  const pct = Math.round(Math.min(1, Math.max(0, raw)) * 100);
  const zone: Zone = kg < min ? "below" : kg > max ? "above" : raw <= 1 / 3 ? "low" : raw <= 2 / 3 ? "mid" : "high";
  return { pct, zone, label: ZONE_LABEL[zone] };
}
