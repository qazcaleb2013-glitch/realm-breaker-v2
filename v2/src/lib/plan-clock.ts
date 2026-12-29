import { addDays, todayTaipei, weekStart } from "@/lib/dates";

/** 週六幾點（台北）開始結算、改排下週。和每週統整的 cron（vercel.json "0 12 * * 6"＝台北 20:00）同一個時間。 */
export const SETTLE_HOUR = 20;

export interface PlanClock {
  /** 週末結算中：週六 20:00 起到週日結束 */
  settling: boolean;
  /** 現在要排好的那一週（週一）：平常是本週，結算中是下週 */
  planWeek: string;
  /** 最近一個可以結算的週（週一）：結算中是本週，平常是上週 */
  settledWeek: string;
}

export function planClock(now = new Date()): PlanClock {
  const today = todayTaipei(now);
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Taipei", hour: "2-digit", hourCycle: "h23" }).format(now));
  const dow = new Date(`${today}T00:00:00Z`).getUTCDay();
  const settling = dow === 0 || (dow === 6 && hour >= SETTLE_HOUR);
  const week = weekStart(today);
  return { settling, planWeek: settling ? addDays(week, 7) : week, settledWeek: settling ? week : addDays(week, -7) };
}
