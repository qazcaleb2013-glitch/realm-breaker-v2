import { resolveTopSet } from "@/lib/videos";
import { weekStart } from "@/lib/dates";
import { dayNoAmong, dayStatus, displayDayTitle, sortedDays } from "@/lib/program";
import { buildSetIndex, setsOfRx } from "@/lib/set-index";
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
  // 一次建好索引（處方、組、影片、調整），之後每個處方／每天都用 Map 查，不再對整張表掃描。
  const idx = buildSetIndex(db);
  const videosByRx = new Map<string | null, Database["videos"]>();
  for (const v of db.videos) {
    if (v.status !== "ready") continue;
    const list = videosByRx.get(v.prescriptionId);
    if (list) list.push(v); else videosByRx.set(v.prescriptionId, [v]);
  }
  const openAdjByRx = new Map<string | null, number>();
  for (const a of db.adjustments) {
    if (a.status === "accepted" || a.coachReply) continue;
    openAdjByRx.set(a.prescriptionId, (openAdjByRx.get(a.prescriptionId) ?? 0) + 1);
  }
  const days = sortedDays(db, studentId);
  // 同一週的訓練日（依錨點先後），用來算「D 幾」；等同每天呼叫 trainingDayNo。
  const datesByWeek = new Map<string, string[]>();
  for (const d of days) {
    const ws = weekStart(d.date);
    const list = datesByWeek.get(ws);
    if (list) list.push(d.date); else datesByWeek.set(ws, [d.date]);
  }
  return days.map((day): ExecDay => {
    const { status, doneOn } = dayStatus(db, day, idx);
    const rxs = [...(idx.rxByDay.get(day.id) ?? [])].sort((a, b) => a.order - b.order);
    const items = rxs.map((p): ExecItem => {
      const sets = setsOfRx(db, idx, p.id).sort((a, b) => a.at.localeCompare(b.at))
        .map((s): ExecSet => ({ id: s.id, setNo: s.setNo, kg: s.loadKg, reps: s.reps, rpe: s.rpe, rir: s.rir ?? null, mrs: s.mrs ?? null, working: s.isWorking, test: s.isTest === true, substitute: s.substitute ?? null, note: s.note, at: s.at, coachModifiedAt: s.coachModifiedAt ?? null }));
      return {
        id: p.id, exercise: p.exercise, isMain: p.isMain,
        planned: { sets: p.sets, reps: p.reps, effort: p.effort ?? "rpe", targetRpe: p.targetRpe, targetRir: p.targetRir ?? null, loadMin: p.loadMinKg, loadMax: p.loadMaxKg, note: p.note },
        done: sets.filter((s) => s.working).length,
        sets,
        videos: (videosByRx.get(p.id) ?? []).map((v) => toExecVideo(db, v)),
        rest: restStat(db, p.id, p.isMain, idx),
        openAdjustments: openAdjByRx.get(p.id) ?? 0,
      };
    });
    return {
      id: day.id, date: day.date, title: displayDayTitle(day.title), weekNo: day.weekNo, dayNo: dayNoAmong(datesByWeek.get(weekStart(day.date)) ?? [], day.date), status, doneOn,
      feeling: day.feeling ?? null, sessionRpe: day.sessionRpe ?? null, sessionMinutes: day.sessionMinutes ?? null,
      studentNote: day.studentNote ?? "",
      setsPlanned: items.reduce((a, i) => a + i.planned.sets, 0),
      setsDone: items.reduce((a, i) => a + Math.min(i.planned.sets, i.done), 0),
      timing: dayTiming(db, day.id, idx),
      items,
    };
  }).reverse();
}
