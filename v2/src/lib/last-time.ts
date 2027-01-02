import { addDays, weekStart } from "@/lib/dates";
import { dayStatus, programLabel, sameWeekDays } from "@/lib/program";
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

/**
 * 學員記組時的提醒：上週「同一天」做的。同一天 = 依練習日編號對應，這週 D1 對上週 D1、D2 對 D2（不看星期幾）。
 * 上週那個 D 沒排這個動作、有排沒記錄、或上週根本沒有這個 D，都不去拿別天的資料，只說明是哪種情況。
 */
export type Reminder =
  | { kind: "same-day"; dayNo: number; date: string; label: string; sets: PastSet[] }
  | { kind: "none"; dayNo: number; reason: "no-day" | "not-planned" | "not-logged" };

/** 上週同一個 D 這個動作做的組；對不到就 null（原因看 reminderFor）。 */
export function sameDayLastWeekFor(db: Database, studentId: string, exercise: string, date: string): { date: string; label: string; sets: PastSet[] } | null {
  const r = reminderFor(db, studentId, exercise, date);
  return r && r.kind === "same-day" ? { date: r.date, label: r.label, sets: r.sets } : null;
}

export function reminderFor(db: Database, studentId: string, exercise: string, date: string): Reminder | null {
  const n = sameWeekDays(db, studentId, date).findIndex((d) => d.date === date);
  if (n < 0) return null;
  const dayNo = n + 1;
  const prev = sameWeekDays(db, studentId, addDays(weekStart(date), -7))[n];
  if (!prev) return { kind: "none", dayNo, reason: "no-day" };
  const name = exercise.trim();
  const rxIds = new Set(db.prescriptions.filter((p) => p.dayId === prev.id && p.exercise.trim() === name).map((p) => p.id));
  if (!rxIds.size) return { kind: "none", dayNo, reason: "not-planned" };
  // 只看原動作的組，替代動作的組不算
  const sets = db.sets.filter((s) => rxIds.has(s.prescriptionId) && !s.substitute).sort((a, b) => a.setNo - b.setNo || a.at.localeCompare(b.at));
  if (!sets.length) return { kind: "none", dayNo, reason: "not-logged" };
  return { kind: "same-day", dayNo, date: prev.date, label: programLabel(db, studentId, prev.date), sets: sets.map(toPast) };
}

export interface ReviewItem {
  exercise: string; isMain: boolean; sets: number; reps: number; effort: Effort; targetRpe: number; targetRir: number | null;
  loadMinKg: number; loadMaxKg: number; plannedKg?: number;
  volumeMode?: import("@/lib/rules").VolumeMode; maxExtraSets?: number;
  scheme?: import("@/lib/types").PrescriptionScheme; topSetReps?: number | null; backoffPct?: number | null; backoffRpe?: number | null;
  logged: PastSet[];
}
export interface ReviewDay { dayId: string; isDone: boolean; date: string; label: string; title: string; items: ReviewItem[]; note: string }

/** 上一個日曆週（以 date 所在週的前一週）的課表與學員記錄，唯讀回顧用。 */
export function reviewLastWeek(db: Database, studentId: string, date: string): { weekStart: string; days: ReviewDay[] } {
  const ws = addDays(weekStart(date), -7);
  const days = db.days.filter((d) => d.studentId === studentId && d.date >= ws && d.date <= addDays(ws, 6)).sort((a, b) => a.date.localeCompare(b.date));
  return {
    weekStart: ws,
    days: days.map((d) => ({
      dayId: d.id,
      isDone: !d.skipped && (Boolean(d.completedAt) || dayStatus(db, d).status === "done"),
      date: d.date, label: programLabel(db, studentId, d.date), title: d.title, note: d.studentNote ?? "",
      items: db.prescriptions.filter((p) => p.dayId === d.id).sort((a, b) => a.order - b.order).map((p) => ({
        exercise: p.exercise, isMain: p.isMain, sets: p.sets, reps: p.reps, effort: p.effort ?? "rpe", targetRpe: p.targetRpe,
        targetRir: p.targetRir ?? null, loadMinKg: p.loadMinKg, loadMaxKg: p.loadMaxKg, plannedKg: p.plannedKg,
        volumeMode: p.volumeMode, maxExtraSets: p.maxExtraSets,
        scheme: p.scheme ?? "straight", topSetReps: p.topSetReps ?? null, backoffPct: p.backoffPct ?? null, backoffRpe: p.backoffRpe ?? null,
        logged: db.sets.filter((s) => s.prescriptionId === p.id).sort((a, b) => a.setNo - b.setNo).map(toPast),
      })),
    })),
  };
}
