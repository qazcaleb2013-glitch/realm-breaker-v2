import { addDays } from "@/lib/dates";
import type { Readiness } from "@/lib/types";

export type LightColor = "green" | "yellow" | "red";
export interface ReadinessLight { color: LightColor; reasons: string[]; advice: string }

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

/**
 * 今天的紅黃綠燈：只看今天填的值對比自己前 28 天的平常值。
 * 每一項異常算 1 分：0 綠、1 黃、≥2 紅。今天沒填就 null。只當參考，不改課表。
 */
export function readinessLight(rows: Readiness[], today: string): ReadinessLight | null {
  const t = rows.find((r) => r.date === today);
  if (!t) return null;
  const base = rows.filter((r) => r.date < today && r.date >= addDays(today, -28));
  const baseOf = (k: "sleepHours" | "hrv" | "restingHr") => avg(base.map((r) => r[k]).filter((v): v is number => typeof v === "number"));
  const reasons: string[] = [];
  const sl = baseOf("sleepHours");
  if (t.sleepHours !== null && (t.sleepHours < 6 || (sl !== null && t.sleepHours < sl - 1))) reasons.push(`睡眠 ${t.sleepHours} 小時${sl !== null ? `（平常 ${Math.round(sl * 10) / 10}）` : ""}`);
  const hrv = baseOf("hrv");
  if (t.hrv !== null && hrv !== null && t.hrv < hrv * 0.9) reasons.push(`HRV ${t.hrv}（平常 ${Math.round(hrv)}）`);
  const rhr = baseOf("restingHr");
  if (t.restingHr !== null && rhr !== null && t.restingHr >= rhr + 5) reasons.push(`靜態心跳 ${t.restingHr}（平常 ${Math.round(rhr)}）`);
  if ((t.soreness ?? 0) >= 4) reasons.push(`痠痛 ${t.soreness}/5`);
  if ((t.stress ?? 0) >= 4) reasons.push(`壓力 ${t.stress}/5`);
  const color: LightColor = reasons.length === 0 ? "green" : reasons.length === 1 ? "yellow" : "red";
  const advice = color === "green" ? "狀態正常，照課表練" : color === "yellow" ? "主項照排，熱身很沉可以選區間下限" : "建議先跟教練說一聲，重量選區間下限、組間多休息";
  return { color, reasons, advice };
}
