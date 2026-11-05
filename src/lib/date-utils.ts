/** 純日期（YYYY-MM-DD）運算，一律以 UTC 計算避免時區偏移。 */
export function addDays(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + days));
  return date.toISOString().slice(0, 10);
}

/** ISO 週的週一日期，作為該週的 key。 */
export function isoWeekStart(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  const weekday = (date.getUTCDay() + 6) % 7; // 週一 = 0
  return addDays(isoDate, -weekday);
}
