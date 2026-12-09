import { weekStart } from "@/lib/dates";

const DAY = 86400000;

/** 兩個 YYYY-MM-DD 相差幾天（b − a）。 */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY);
}

/** 今天（含）以後最近的一場比賽。 */
export function nextCompetition<T extends { date: string }>(list: T[], today: string): T | null {
  return [...list].filter((c) => c.date >= today).sort((a, b) => a.date.localeCompare(b.date))[0] ?? null;
}

export type Phase = "far" | "build" | "taper" | "week" | "today" | "past";

/** 距離比賽還有幾天 → 目前在哪個階段（只是提示，不會改課表）。 */
export function phaseOf(days: number): { phase: Phase; label: string } {
  if (days < 0) return { phase: "past", label: "已結束" };
  if (days === 0) return { phase: "today", label: "今天比賽" };
  if (days <= 7) return { phase: "week", label: `比賽週（還有 ${days} 天）` };
  const weeks = Math.ceil(days / 7);
  if (days <= 21) return { phase: "taper", label: `比賽前 ${weeks} 週` };
  if (days <= 42) return { phase: "build", label: `比賽前 ${weeks} 週` };
  return { phase: "far", label: `距離比賽 ${weeks} 週` };
}

/** 某一週（用該週任一天）距離比賽所在週還有幾週；0 = 比賽就在這一週，負數 = 比賽已過。 */
export function weeksToCompetition(weekDate: string, competitionDate: string): number {
  return Math.round(daysBetween(weekStart(weekDate), weekStart(competitionDate)) / 7);
}
