import { addDays, todayTaipei, weekStart } from "@/lib/dates";
import type { Database } from "@/lib/types";

export interface CalDay { date: string; sets: number; volume: number; level: 0 | 1 | 2 | 3 | 4 }
export interface TrainingCalendar {
  /** 第一格（某個週一） */
  start: string;
  today: string;
  /** 從 start 開始、一天一格，到這週日 */
  days: CalDay[];
  activeDays: number;
  /** 連續幾週都有練（本週還沒練不算斷） */
  streakWeeks: number;
  /** 這段期間每週平均練幾天 */
  perWeek: number;
}

const taipeiDate = (iso: string) => {
  const t = Date.parse(iso);
  return Number.isNaN(t) ? null : new Date(t + 8 * 3600e3).toISOString().slice(0, 10);
};

/** 學員最近 weeks 週的訓練日曆：每天正式組數與總量（kg×次），顏色深淺依當天總量。 */
export function trainingCalendar(db: Database, studentId: string, weeks = 12, now = new Date()): TrainingCalendar {
  const today = todayTaipei(now);
  const thisMon = weekStart(today);
  const start = addDays(thisMon, -7 * (weeks - 1));
  const end = addDays(thisMon, 6);
  const byDate = new Map<string, { sets: number; volume: number }>();
  for (const s of db.sets) {
    if (s.studentId !== studentId || !s.isWorking) continue;
    const d = taipeiDate(s.at);
    if (!d || d < start || d > end) continue;
    const e = byDate.get(d) ?? { sets: 0, volume: 0 };
    e.sets += 1;
    e.volume += Math.max(0, s.loadKg) * Math.max(0, s.reps);
    byDate.set(d, e);
  }
  const max = Math.max(0, ...[...byDate.values()].map((x) => x.volume));
  const level = (sets: number, v: number): CalDay["level"] => {
    if (!sets) return 0;
    if (max <= 0) return 2;
    const r = v / max;
    return r > 0.75 ? 4 : r > 0.5 ? 3 : r > 0.25 ? 2 : 1;
  };
  const days: CalDay[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) {
    const e = byDate.get(d);
    days.push({ date: d, sets: e?.sets ?? 0, volume: Math.round(e?.volume ?? 0), level: level(e?.sets ?? 0, e?.volume ?? 0) });
  }
  const weekActive = (mon: string) => days.some((x) => x.sets > 0 && x.date >= mon && x.date <= addDays(mon, 6));
  let streakWeeks = 0;
  let mon = weekActive(thisMon) ? thisMon : addDays(thisMon, -7);
  while (mon >= start && weekActive(mon)) { streakWeeks += 1; mon = addDays(mon, -7); }
  const activeDays = days.filter((x) => x.sets > 0).length;
  return { start, today, days, activeDays, streakWeeks, perWeek: Math.round((activeDays / weeks) * 10) / 10 };
}
