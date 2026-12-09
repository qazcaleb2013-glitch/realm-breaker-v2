import { addDays } from "@/lib/dates";
import { daysBetween, nextCompetition } from "@/lib/competitions";
import type { Database } from "@/lib/types";

export interface BodyweightStatus {
  points: { date: string; kg: number; avg: number }[];
  avg7: number | null;
  /** 每週變化（kg），用最近 7 天平均和 14 天前的 7 天平均比 */
  perWeek: number | null;
  comp: { name: string; days: number; weightClass: number; diff: number | null; projected: number | null } | null;
}

const r1 = (n: number) => Math.round(n * 10) / 10;

/** 7 天平均體重、每週變化，以及距離下一場比賽量級還差多少、照目前速度比賽日會到哪。 */
export function bodyweightStatus(db: Database, studentId: string, today: string): BodyweightStatus {
  const rows = db.readiness.filter((r) => r.studentId === studentId && r.bodyweightKg !== null && r.date <= today && r.date >= addDays(today, -56))
    .sort((a, b) => a.date.localeCompare(b.date));
  const avgAt = (end: string) => {
    const xs = rows.filter((r) => r.date <= end && r.date > addDays(end, -7)).map((r) => r.bodyweightKg as number);
    return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
  };
  const points = rows.map((r) => ({ date: r.date, kg: r.bodyweightKg as number, avg: r1(avgAt(r.date) ?? (r.bodyweightKg as number)) }));
  const now = avgAt(today);
  const before = avgAt(addDays(today, -14));
  const perWeek = now !== null && before !== null ? r1((now - before) / 2) : null;
  const c = nextCompetition((db.competitions ?? []).filter((x) => x.studentId === studentId), today);
  const wc = c ? Number(c.weightClass) : NaN;
  const days = c ? daysBetween(today, c.date) : 0;
  return {
    points, avg7: now === null ? null : r1(now), perWeek,
    comp: c && Number.isFinite(wc) && wc > 0 ? {
      name: c.name, days, weightClass: wc,
      diff: now === null ? null : r1(now - wc),
      projected: now !== null && perWeek !== null ? r1(now + (perWeek * days) / 7) : null,
    } : null,
  };
}
