import { weeklyProgress, type WeekPoint } from "@/lib/analytics";
import { addDays, todayTaipei, weekStart } from "@/lib/dates";
import { leaderboard, type Formula } from "@/lib/leaderboard";
import type { Database } from "@/lib/types";

export type BoardKey = "score" | "total" | "week" | "quarter" | "year" | "recovery";
export const BOARDS: { key: BoardKey; label: string; unit: string; note: string }[] = [
  { key: "score", label: "比賽係數", unit: "", note: "比賽成績的 DOTS／IPF GL，多場取最高" },
  { key: "total", label: "比賽總和", unit: "kg", note: "比賽三項成功最好一把的總和，多場取最高" },
  { key: "week", label: "每週進步", unit: "%", note: "三項估計 1RM 總和，本週比上週" },
  { key: "quarter", label: "3 個月進步", unit: "%", note: "三項估計 1RM 總和，現在比 13 週前" },
  { key: "year", label: "年度進步", unit: "%", note: "三項估計 1RM 總和，現在比 52 週前" },
  { key: "recovery", label: "恢復紀錄", unit: "天", note: "近 28 天填了幾天恢復紀錄（睡眠、HRV、痠痛等）" },
];

export interface BoardEntry { id: string; name: string; value: number | null }

/** 某週（含）以前，每一項最近一次的估計 1RM 加總；三項缺一回傳 null。 */
export function totalAsOf(weeks: WeekPoint[], week: string): number | null {
  let s: number | null = null, b: number | null = null, d: number | null = null;
  for (const w of weeks) {
    if (w.week > week) break;
    s = w.squat ?? s; b = w.bench ?? b; d = w.deadlift ?? d;
  }
  return s && b && d ? s + b + d : null;
}

/** 進步百分比：現在（本週）比 N 週前。兩端都要有三項。 */
export function progressPct(weeks: WeekPoint[], today: string, weeksBack: number): number | null {
  const now = weekStart(today);
  const sorted = [...weeks].sort((a, b) => a.week.localeCompare(b.week));
  // 現在這端：本週有練才算（避免很久沒練的人一直掛著舊數字）
  if (!sorted.some((w) => w.week === now || w.week === addDays(now, -7))) return null;
  const a = totalAsOf(sorted, addDays(now, -7 * weeksBack)), b = totalAsOf(sorted, now);
  return a && b ? Math.round(((b - a) / a) * 1000) / 10 : null;
}

const sort = (rows: BoardEntry[]) => rows.sort((x, y) => (y.value ?? -Infinity) - (x.value ?? -Infinity) || x.name.localeCompare(y.name, "zh-Hant"));

export function allBoards(db: Database, coachId: string, formula: Formula, today = todayTaipei()): Record<BoardKey, BoardEntry[]> {
  const students = db.students.filter((s) => s.coachId === coachId && s.active);
  const meet = leaderboard(db, coachId, formula);
  const weeks = new Map(students.map((s) => [s.id, weeklyProgress(db, s.id)]));
  const from = addDays(today, -27);
  const by = (f: (id: string) => number | null) => sort(students.map((s) => ({ id: s.id, name: s.name, value: f(s.id) })));
  return {
    score: meet.map((r) => ({ id: r.id, name: r.name, value: r.score })),
    total: sort(meet.map((r) => ({ id: r.id, name: r.name, value: r.score !== null ? r.total : null }))),
    week: by((id) => progressPct(weeks.get(id)!, today, 1)),
    quarter: by((id) => progressPct(weeks.get(id)!, today, 13)),
    year: by((id) => progressPct(weeks.get(id)!, today, 52)),
    recovery: by((id) => { const n = new Set(db.readiness.filter((r) => r.studentId === id && r.date >= from && r.date <= today).map((r) => r.date)).size; return n || null; }),
  };
}
