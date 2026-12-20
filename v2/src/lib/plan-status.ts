import { addDays } from "@/lib/dates";
import { nextPlanWeek } from "@/lib/next-week";
import type { Database } from "@/lib/types";

/** 排課燈號：green 排好、yellow 排了一部分、red 還沒排。 */
export type PlanLight = "green" | "yellow" | "red";

export interface StudentPlanStatus {
  studentId: string;
  name: string;
  /** 看的是哪一週（週一） */
  week: string;
  light: PlanLight;
  /** 這週有排動作的天數 */
  planned: number;
  /** 應該要有幾天：看最近一週有排課的天數；完全沒有過往課表時是 null */
  expected: number | null;
  /** 比照之前的天數，還沒建立的 D 幾（例如之前 4 天、這週只有 D1、D2 → [3, 4]） */
  missingDayNos: number[];
  /** 已經建立、但還沒排任何動作的 D 幾 */
  emptyDayNos: number[];
}

const daysIn = (db: Database, sid: string, week: string) =>
  db.days.filter((d) => d.studentId === sid && d.date >= week && d.date <= addDays(week, 6)).sort((a, b) => a.date.localeCompare(b.date));

/** 一位學員某一週（週一 week）的排課狀態。D 幾 = 這週第 n 個練習日。 */
export function planStatusFor(db: Database, studentId: string, name: string, week: string): StudentPlanStatus {
  const withItems = (dayId: string) => db.prescriptions.some((p) => p.dayId === dayId);
  const days = daysIn(db, studentId, week);
  const emptyDayNos = days.map((d, i) => (withItems(d.id) ? 0 : i + 1)).filter((n) => n > 0);
  const planned = days.length - emptyDayNos.length;
  // 往前最多找 4 週，第一個有排課的週，用它的天數當「應該要有幾天」
  let expected: number | null = null;
  for (let k = 1; k <= 4 && expected === null; k++) {
    const n = daysIn(db, studentId, addDays(week, -7 * k)).filter((d) => withItems(d.id)).length;
    if (n > 0) expected = n;
  }
  const missingDayNos = expected && days.length < expected ? Array.from({ length: expected - days.length }, (_, i) => days.length + i + 1) : [];
  const light: PlanLight = planned === 0 ? "red" : emptyDayNos.length === 0 && missingDayNos.length === 0 ? "green" : "yellow";
  return { studentId, name, week, light, planned, expected, missingDayNos, emptyDayNos };
}

const ORDER: Record<PlanLight, number> = { red: 0, yellow: 1, green: 2 };

/**
 * 這位教練所有在學學員的排課狀態：還沒排的排前面。
 * 指定 week 就都看那一週；沒指定就每位看「他的下一週」＝最後實際練的那週的下一週（不看日曆）。
 */
export function coachPlanStatus(db: Database, coachId: string, week: string | null, today: string): StudentPlanStatus[] {
  return db.students
    .filter((s) => s.coachId === coachId && s.active)
    .map((s) => planStatusFor(db, s.id, s.name, week ?? nextPlanWeek(db, s.id, today)))
    .sort((a, b) => ORDER[a.light] - ORDER[b.light]);
}
