/** 台北時間的今天，格式 YYYY-MM-DD。 */
export function todayTaipei(now = new Date()): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Taipei" }).format(now);
}

export function isDateKey(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));
}

const weekStarts = new Map<string, string>();

/** 該日期所在週的週一。算過的記下來：統整頁面會對同一批日期問幾萬次。 */
export function weekStart(date: string): string {
  const known = weekStarts.get(date);
  if (known !== undefined) return known;
  const out = computeWeekStart(date);
  if (weekStarts.size >= 5000) weekStarts.clear();
  weekStarts.set(date, out);
  return out;
}

function computeWeekStart(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return date;
  const shift = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - shift);
  return d.toISOString().slice(0, 10);
}

export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return date;
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
