import { resolveTopSet } from "@/lib/videos";
import { dayStatus, displayDayTitle, sortedDays, trainingDayNo } from "@/lib/program";
import { dayTiming, restStat, type RestStat, type Timing } from "@/lib/session-timing";
import type { Database, VideoReview } from "@/lib/types";

export interface ExecSet { id: string; setNo: number; kg: number; reps: number; rpe: number; rir: number | null; mrs: boolean | null; working: boolean; test: boolean; substitute: string | null; note: string; at: string; coachModifiedAt?: string | null }
export interface ExecVideo { id: string; label: string; note: string; by: "coach" | "student"; createdAt: string; topSet: boolean; review: VideoReview | null; setNo: number | null }
export interface ExecItem {
  id: string; exercise: string; isMain: boolean;
  /** 課表上排的（白話） */
  planned: { sets: number; reps: number; effort: string; targetRpe: number; targetRir: number | null; loadMin: number; loadMax: number; note: string };
  done: number;
  sets: ExecSet[];
  videos: ExecVideo[];
  /** 學員對這個動作提出的調整（待回覆數） */
  openAdjustments: number;
  /** 組間間隔（輔助項偏長會標示） */
  rest: RestStat | null;
}
export interface ExecDay {
  id: string; date: string; title: string; weekNo: number; dayNo: number;
  status: "todo" | "done" | "skipped"; doneOn: string | null;
  feeling: number | null; sessionRpe: number | null; sessionMinutes: number | null;
  studentNote: string;
  setsPlanned: number; setsDone: number;
  /** 第一組正式組 → 課表完成 */
  timing: Timing | null;
  items: ExecItem[];
}

const toExecVideo = (db: Database, v: Database["videos"][number]): ExecVideo => ({ id: v.id, label: v.exercise, note: v.note, by: v.uploadedBy === "coach" ? "coach" : "student", createdAt: v.createdAt, topSet: resolveTopSet(db, v), review: v.review ?? null, setNo: v.setNo ?? null });

/** 沒有綁在某個動作上的影片（教練自己上傳的、或課表已刪除的動作）。 */
export function looseVideos(db: Database, studentId: string): (ExecVideo & { date: string })[] {
  const rxIds = new Set(db.prescriptions.filter((p) => p.studentId === studentId).map((p) => p.id));
  return db.videos.filter((v) => v.studentId === studentId && v.status === "ready" && !(v.prescriptionId && rxIds.has(v.prescriptionId)))
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)).map((v) => ({ ...toExecVideo(db, v), date: v.date }));
}

/** 教練看某位學員每一天的課表執行情況：排了什麼、實際做了什麼。最新的在前面。 */
export function studentExecution(db: Database, studentId: string): ExecDay[] {
  return sortedDays(db, studentId).map((day): ExecDay => {
    const { status, doneOn } = dayStatus(db, day);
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
        rest: restStat(db, p.id, p.isMain),
        openAdjustments: db.adjustments.filter((a) => a.prescriptionId === p.id && a.status !== "accepted" && !a.coachReply).length,
      };
    });
    return {
      id: day.id, date: day.date, title: displayDayTitle(day.title), weekNo: day.weekNo, dayNo: trainingDayNo(db, studentId, day.date), status, doneOn,
      feeling: day.feeling ?? null, sessionRpe: day.sessionRpe ?? null, sessionMinutes: day.sessionMinutes ?? null,
      studentNote: day.studentNote ?? "",
      setsPlanned: items.reduce((a, i) => a + i.planned.sets, 0),
      setsDone: items.reduce((a, i) => a + Math.min(i.planned.sets, i.done), 0),
      timing: dayTiming(db, day.id),
      items,
    };
  }).reverse();
}
