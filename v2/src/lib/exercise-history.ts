import { addDays, weekStart } from "@/lib/dates";
import type { PastSet } from "@/lib/last-time";
import { programLabel } from "@/lib/program";
import type { Database, Effort } from "@/lib/types";

/** 一天裡這個動作實際做的組。 */
export interface HistorySession {
  date: string;
  /** 「W2·D1」這類課程標籤，和紀錄頁同一套 */
  label: string;
  effort: Effort;
  sets: PastSet[];
}

/**
 * 學員長按看的紀錄：
 * - last-week：上一個日曆週做過這個動作的每一天
 * - earlier：上週沒做，附上更早「最近一次」那一天
 * - none：從來沒記錄過
 */
export interface ExerciseHistory {
  kind: "last-week" | "earlier" | "none";
  sessions: HistorySession[];
}

/**
 * exercise 傳「現在實際在做的動作」（有換替代動作就傳替代名稱）。
 * 每一組以它當時實際做的動作為準：替代動作的組算在替代動作底下，不算原動作。
 * date 是正在看的那一堂，「上週」是它所在週的前一週。
 */
export function exerciseHistory(db: Database, studentId: string, exercise: string, date: string): ExerciseHistory {
  const name = exercise.trim();
  const thisWeek = weekStart(date);
  const lastWeek = addDays(thisWeek, -7);

  const rxById = new Map(db.prescriptions.filter((p) => p.studentId === studentId).map((p) => [p.id, p]));
  const dayById = new Map(db.days.filter((d) => d.studentId === studentId && d.date < thisWeek).map((d) => [d.id, d]));

  const byDay = new Map<string, { date: string; effort: Effort; sets: Database["sets"] }>();
  for (const s of db.sets) {
    if (s.studentId !== studentId) continue;
    const rx = rxById.get(s.prescriptionId);
    const day = rx ? dayById.get(rx.dayId) : undefined;
    if (!rx || !day || (s.substitute || rx.exercise).trim() !== name) continue;
    const hit = byDay.get(day.id) ?? { date: day.date, effort: rx.effort ?? "rpe", sets: [] };
    hit.sets.push(s);
    byDay.set(day.id, hit);
  }

  const all = [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date));
  const inLastWeek = all.filter((x) => x.date >= lastWeek);
  const picked = inLastWeek.length ? inLastWeek : all.slice(-1);

  return {
    kind: inLastWeek.length ? "last-week" : picked.length ? "earlier" : "none",
    sessions: picked.map((x) => ({
      date: x.date,
      label: programLabel(db, studentId, x.date),
      effort: x.effort,
      sets: x.sets
        .sort((a, b) => a.setNo - b.setNo || a.at.localeCompare(b.at))
        .map((s) => ({ loadKg: s.loadKg, reps: s.reps, rpe: s.rpe, rir: s.rir ?? null, mrs: s.mrs ?? null, isWorking: s.isWorking })),
    })),
  };
}
