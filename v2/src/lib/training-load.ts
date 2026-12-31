import { addDays, weekStart } from "@/lib/dates";
import type { Database } from "@/lib/types";

export interface LoadWeek { week: string; load: number }
export interface TrainingLoad { weeks: LoadWeek[]; thisWeek: number; avg4: number | null; ratio: number | null }

/** 每週訓練負荷（整堂課感覺 × 分鐘的加總），以及本週 ÷ 前 4 週平均（急慢性比值）。 */
export function trainingLoad(db: Database, studentId: string, today: string): TrainingLoad {
  const cur = weekStart(today);
  const weeks: LoadWeek[] = Array.from({ length: 8 }, (_, i) => {
    const week = addDays(cur, -7 * (7 - i));
    const end = addDays(week, 6);
    const load = db.days.filter((d) => d.studentId === studentId && d.date >= week && d.date <= end && typeof d.sessionRpe === "number" && d.sessionRpe >= 0 && typeof d.sessionMinutes === "number" && d.sessionMinutes > 0)
      .reduce((a, d) => a + (d.sessionRpe as number) * (d.sessionMinutes as number), 0);
    return { week, load: Math.round(load) };
  });
  const thisWeek = weeks[7].load;
  const prev = weeks.slice(3, 7).filter((w) => w.load > 0);
  const avg4 = prev.length >= 2 ? Math.round(prev.reduce((a, w) => a + w.load, 0) / prev.length) : null;
  return { weeks, thisWeek, avg4, ratio: avg4 && thisWeek ? Math.round((thisWeek / avg4) * 100) / 100 : null };
}
