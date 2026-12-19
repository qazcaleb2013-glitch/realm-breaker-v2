import { addDays, weekStart } from "@/lib/dates";
import { programLabel, sameWeekDays } from "@/lib/program";
import type { Database, Effort, SetLog } from "@/lib/types";

/** 回顧用的一組：只留顯示需要的欄位。 */
export interface PastSet { loadKg: number; reps: number; rpe: number; rir: number | null; mrs: boolean | null; isWorking: boolean }
const toPast = (s: SetLog): PastSet => ({ loadKg: s.loadKg, reps: s.reps, rpe: s.rpe, rir: s.rir ?? null, mrs: s.mrs ?? null, isWorking: s.isWorking });

/**
 * 這個動作「上一次」做的紀錄：同一個動作名稱、日期早於 beforeDate、而且有記錄過的最近一天。
 * 沒有就回傳 null。
 */
export function lastTimeFor(db: Database, studentId: string, exercise: string, beforeDate: string): { date: string; label: string; sets: PastSet[] } | null {
  const days = db.days.filter((d) => d.studentId === studentId && d.date < beforeDate).sort((a, b) => b.date.localeCompare(a.date));
  for (const d of days) {
    const rxIds = db.prescriptions.filter((p) => p.dayId === d.id && p.exercise === exercise).map((p) => p.id);
    // 「上次做的」只看原動作的組，替代動作的組不算
    const sets = db.sets.filter((s) => rxIds.includes(s.prescriptionId) && !s.substitute).sort((a, b) => a.setNo - b.setNo || a.at.localeCompare(b.at));
    if (sets.length) return { date: d.date, label: programLabel(db, studentId, d.date), sets: sets.map(toPast) };
  }
  return null;
}

/** 學員記組時的提醒：優先用「上週同一天」（上週第 n 個訓練日）做的；那天沒做這個動作才退回最近一次。 */
export interface Reminder { date: string; label: string; sets: PastSet[]; kind: "same-day" | "recent" }

/** 上週同一天（這週第 n 個訓練日 ↔ 上週第 n 個訓練日）這個動作做的組；那天沒有這個動作或沒記錄就是 null。 */
export function sameDayLastWeekFor(db: Database, studentId: string, exercise: string, date: string): { date: string; label: string; sets: PastSet[] } | null {
  const n = sameWeekDays(db, studentId, date).findIndex((d) => d.date === date);
  if (n < 0) return null;
  const prev = sameWeekDays(db, studentId, addDays(weekStart(date), -7))[n];
  if (!prev) return null;
  const rxIds = new Set(db.prescriptions.filter((p) => p.dayId === prev.id && p.exercise === exercise).map((p) => p.id));
  const sets = db.sets.filter((s) => rxIds.has(s.prescriptionId) && !s.substitute).sort((a, b) => a.setNo - b.setNo || a.at.localeCompare(b.at));
  return sets.length ? { date: prev.date, label: programLabel(db, studentId, prev.date), sets: sets.map(toPast) } : null;
}

export function reminderFor(db: Database, studentId: string, exercise: string, date: string): Reminder | null {
  const same = sameDayLastWeekFor(db, studentId, exercise, date);
  if (same) return { ...same, kind: "same-day" };
  const recent = lastTimeFor(db, studentId, exercise, date);
  return recent ? { ...recent, kind: "recent" } : null;
}

export interface ReviewItem {
  exercise: string; isMain: boolean; sets: number; reps: number; effort: Effort; targetRpe: number; targetRir: number | null;
  loadMinKg: number; loadMaxKg: number; logged: PastSet[];
}
export interface ReviewDay { date: string; label: string; title: string; items: ReviewItem[]; note: string }

/** 上一個日曆週（以 date 所在週的前一週）的課表與學員記錄，唯讀回顧用。 */
export function reviewLastWeek(db: Database, studentId: string, date: string): { weekStart: string; days: ReviewDay[] } {
  const ws = addDays(weekStart(date), -7);
  const days = db.days.filter((d) => d.studentId === studentId && d.date >= ws && d.date <= addDays(ws, 6)).sort((a, b) => a.date.localeCompare(b.date));
  return {
    weekStart: ws,
    days: days.map((d) => ({
      date: d.date, label: programLabel(db, studentId, d.date), title: d.title, note: d.studentNote ?? "",
      items: db.prescriptions.filter((p) => p.dayId === d.id).sort((a, b) => a.order - b.order).map((p) => ({
        exercise: p.exercise, isMain: p.isMain, sets: p.sets, reps: p.reps, effort: p.effort ?? "rpe", targetRpe: p.targetRpe,
        targetRir: p.targetRir ?? null, loadMinKg: p.loadMinKg, loadMaxKg: p.loadMaxKg,
        logged: db.sets.filter((s) => s.prescriptionId === p.id).sort((a, b) => a.setNo - b.setNo).map(toPast),
      })),
    })),
  };
}
