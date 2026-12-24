// 批次 2 之前的原版（逐字保留，只換名字），測試用來比對新版輸出完全相同。
import { resolveTopSet } from "@/lib/videos";
import { displayDayTitle, sortedDays, trainingDayNo, type DayStatus } from "@/lib/program";
import { ACCESSORY_AVG_FLAG_SEC, ACCESSORY_MAX_FLAG_SEC, BREAK_SEC, type RestStat, type Timing } from "@/lib/session-timing";
import { SESSION_MINUTES_CAP } from "@/lib/input-validation";
import type { ExecDay, ExecItem, ExecSet, ExecVideo } from "@/lib/execution";
import type { Database, Day } from "@/lib/types";

const ms = (iso: string) => Date.parse(iso);
const toExecVideo = (db: Database, v: Database["videos"][number]): ExecVideo => ({ id: v.id, label: v.exercise, note: v.note, by: v.uploadedBy === "coach" ? "coach" : "student", createdAt: v.createdAt, topSet: resolveTopSet(db, v), review: v.review ?? null, setNo: v.setNo ?? null });

export function legacyDayStatus(db: Database, day: Day): { status: DayStatus; doneOn: string | null } {
  if (day.skipped) return { status: "skipped", doneOn: null };
  if (day.completedAt) return { status: "done", doneOn: day.completedAt.slice(0, 10) };
  const rxs = db.prescriptions.filter((p) => p.dayId === day.id);
  if (rxs.length === 0) return { status: "todo", doneOn: null };
  const full = rxs.every((p) => db.sets.filter((s) => s.prescriptionId === p.id && s.isWorking).length >= p.sets);
  if (!full) return { status: "todo", doneOn: null };
  const last = db.sets.filter((s) => rxs.some((p) => p.id === s.prescriptionId)).map((s) => s.at).sort().pop();
  return { status: "done", doneOn: last ? last.slice(0, 10) : null };
}

export function legacyDayTiming(db: Database, dayId: string): Timing | null {
  const ids = new Set(db.prescriptions.filter((p) => p.dayId === dayId).map((p) => p.id));
  const sets = db.sets.filter((s) => ids.has(s.prescriptionId) && !Number.isNaN(ms(s.at)));
  const first = sets.filter((s) => s.isWorking).sort((a, b) => ms(a.at) - ms(b.at))[0];
  if (!first) return null;
  const times = sets.filter((s) => ms(s.at) >= ms(first.at)).map((s) => ms(s.at)).sort((a, b) => a - b);
  if (times.length < 2) return null;
  let minutes = 0;
  let hasBreak = false;
  for (let i = 1; i < times.length; i++) {
    const gapSec = Math.round((times[i] - times[i - 1]) / 1000);
    if (gapSec <= 0) continue;
    if (gapSec > BREAK_SEC) { hasBreak = true; continue; }
    minutes += gapSec / 60;
  }
  minutes = Math.round(minutes);
  const capped = minutes > SESSION_MINUTES_CAP;
  if (capped) minutes = SESSION_MINUTES_CAP;
  const last = sets.reduce((m, s) => (ms(s.at) > ms(m.at) ? s : m), first);
  return { startAt: first.at, endAt: last.at, minutes, hasBreak, capped };
}

export function legacyRestStat(db: Database, prescriptionId: string, isMain: boolean): RestStat | null {
  const times = db.sets.filter((s) => s.prescriptionId === prescriptionId).map((s) => ms(s.at)).filter((t) => !Number.isNaN(t)).sort((a, b) => a - b);
  const gaps: number[] = [];
  for (let i = 1; i < times.length; i++) {
    const g = Math.round((times[i] - times[i - 1]) / 1000);
    if (g > 0 && g <= BREAK_SEC) gaps.push(g);
  }
  if (gaps.length === 0) return null;
  const avgSec = Math.round(gaps.reduce((a, b) => a + b, 0) / gaps.length);
  const maxSec = Math.max(...gaps);
  return { gaps, avgSec, maxSec, long: !isMain && (avgSec > ACCESSORY_AVG_FLAG_SEC || maxSec > ACCESSORY_MAX_FLAG_SEC) };
}

export function legacyStudentExecution(db: Database, studentId: string): ExecDay[] {
  return sortedDays(db, studentId).map((day): ExecDay => {
    const { status, doneOn } = legacyDayStatus(db, day);
    const rxs = db.prescriptions.filter((p) => p.dayId === day.id).sort((a, b) => a.order - b.order);
    const items = rxs.map((p): ExecItem => {
      const sets = db.sets.filter((s) => s.prescriptionId === p.id).sort((a, b) => a.at.localeCompare(b.at))
        .map((s): ExecSet => ({ id: s.id, setNo: s.setNo, kg: s.loadKg, reps: s.reps, rpe: s.rpe, rir: s.rir ?? null, mrs: s.mrs ?? null, working: s.isWorking, test: s.isTest === true, substitute: s.substitute ?? null, note: s.note, at: s.at, coachModifiedAt: s.coachModifiedAt ?? null }));
      return {
        id: p.id, exercise: p.exercise, isMain: p.isMain,
        planned: { sets: p.sets, reps: p.reps, effort: p.effort ?? "rpe", targetRpe: p.targetRpe, targetRir: p.targetRir ?? null, loadMin: p.loadMinKg, loadMax: p.loadMaxKg, note: p.note },
        done: sets.filter((s) => s.working).length,
        sets,
        videos: db.videos.filter((v) => v.prescriptionId === p.id && v.status === "ready").map((v) => toExecVideo(db, v)),
        rest: legacyRestStat(db, p.id, p.isMain),
        openAdjustments: db.adjustments.filter((a) => a.prescriptionId === p.id && a.status !== "accepted" && !a.coachReply).length,
      };
    });
    return {
      id: day.id, date: day.date, title: displayDayTitle(day.title), weekNo: day.weekNo, dayNo: trainingDayNo(db, studentId, day.date), status, doneOn,
      feeling: day.feeling ?? null, sessionRpe: day.sessionRpe ?? null, sessionMinutes: day.sessionMinutes ?? null,
      studentNote: day.studentNote ?? "",
      setsPlanned: items.reduce((a, i) => a + i.planned.sets, 0),
      setsDone: items.reduce((a, i) => a + Math.min(i.planned.sets, i.done), 0),
      timing: legacyDayTiming(db, day.id),
      items,
    };
  }).reverse();
}
