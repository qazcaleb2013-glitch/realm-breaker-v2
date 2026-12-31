import { displayDayTitle, programLabel, sameWeekDays, dayStatus } from "@/lib/program";
import { addDays } from "@/lib/dates";
import { dayTiming } from "@/lib/session-timing";
import type { Database } from "@/lib/types";

export interface DaySummary {
  label: string;
  /** 正式組 重量×次數 加總（kg） */
  volumeKg: number;
  /** 上週同一個 D 的總量；沒有就是 null */
  prevVolumeKg: number | null;
  workingSets: number;
  /** RPE 制正式組的平均 RPE */
  avgRpe: number | null;
  /** 第一組到最後一組相隔幾分鐘（已排除 >15 分鐘中斷、封頂 600） */
  minutes: number | null;
  /** 時長裡有被排除的中斷：顯示時標「含中斷」 */
  minutesHasBreak: boolean;
  /** 時長被封頂在 600 分鐘：顯示時標示，不要顯示原始異常數字 */
  minutesCapped: boolean;
  /** 這天打破的紀錄（同動作、次數 ≥ 這組的舊紀錄都比較輕） */
  records: { exercise: string; loadKg: number; reps: number }[];
  week: { done: number; total: number; next: string | null };
  feeling: number | null;
  sessionRpe: number | null;
  sessionMinutes: number | null;
}

const r1 = (n: number) => Math.round(n * 10) / 10;

function dayVolume(db: Database, dayId: string) {
  const ids = new Set(db.prescriptions.filter((p) => p.dayId === dayId).map((p) => p.id));
  const sets = db.sets.filter((s) => ids.has(s.prescriptionId) && s.isWorking);
  return { sets, volume: sets.reduce((a, s) => a + s.loadKg * s.reps, 0) };
}

export function daySummary(db: Database, studentId: string, dayId: string): DaySummary | null {
  const day = db.days.find((d) => d.id === dayId && d.studentId === studentId);
  if (!day) return null;
  const rxs = db.prescriptions.filter((p) => p.dayId === day.id);
  const rxById = new Map(rxs.map((p) => [p.id, p]));
  const { sets, volume } = dayVolume(db, day.id);

  const prevDay = db.days.find((d) => d.studentId === studentId && d.date === addDays(day.date, -7));
  const prev = prevDay ? dayVolume(db, prevDay.id) : null;

  // RPE 0 代表低於 4 / 極輕鬆，不計入當日平均 RPE，避免拉低平均
  const rpes = sets.filter((s) => (rxById.get(s.prescriptionId)?.effort ?? "rpe") === "rpe" && s.rpe > 0).map((s) => s.rpe);

  // 紀錄：只跟「這天之前」的正式組比（同動作名稱，替代動作不算）
  const dayIdsBefore = new Set(db.days.filter((d) => d.studentId === studentId && d.date < day.date).map((d) => d.id));
  const exerciseOf = new Map(db.prescriptions.filter((p) => p.studentId === studentId).map((p) => [p.id, { ex: p.exercise, dayId: p.dayId }]));
  const history = db.sets.filter((s) => s.studentId === studentId && s.isWorking && !s.substitute && dayIdsBefore.has(exerciseOf.get(s.prescriptionId)?.dayId ?? ""));
  const best = new Map<string, { loadKg: number; reps: number }>();
  for (const s of sets) {
    if (s.substitute || !(s.loadKg > 0)) continue;
    const ex = rxById.get(s.prescriptionId)!.exercise;
    const past = history.filter((h) => exerciseOf.get(h.prescriptionId)?.ex === ex);
    if (past.length === 0) continue; // 第一次做不算紀錄
    if (past.some((h) => h.reps >= s.reps && h.loadKg >= s.loadKg)) continue;
    const cur = best.get(ex);
    if (!cur || s.loadKg > cur.loadKg) best.set(ex, { loadKg: s.loadKg, reps: s.reps });
  }

  const week = sameWeekDays(db, studentId, day.date);
  const done = week.filter((d) => dayStatus(db, d).status !== "todo").length;
  const next = week.find((d) => d.id !== day.id && dayStatus(db, d).status === "todo");

  // S6：時長只用 dayTiming 這一個來源（執行頁 execution.ts 也是同一支），
  // 不要在這裡或顯示層另外用 last-first 重算，否則兩頁數字會對不起來。
  const timing = dayTiming(db, day.id);
  return {
    label: programLabel(db, studentId, day.date),
    volumeKg: Math.round(volume),
    prevVolumeKg: prev && prev.sets.length ? Math.round(prev.volume) : null,
    workingSets: sets.length,
    avgRpe: rpes.length ? r1(rpes.reduce((a, b) => a + b, 0) / rpes.length) : null,
    minutes: timing?.minutes ?? null,
    minutesHasBreak: timing?.hasBreak ?? false,
    minutesCapped: timing?.capped ?? false,
    records: [...best].map(([exercise, v]) => ({ exercise, ...v })),
    week: { done, total: week.length, next: next ? `D${week.indexOf(next) + 1}${displayDayTitle(next.title) ? ` ${displayDayTitle(next.title)}` : ""}` : null },
    feeling: day.feeling ?? null,
    sessionRpe: day.sessionRpe ?? null,
    sessionMinutes: day.sessionMinutes ?? null,
  };
}
