import { daysBetween, nextCompetition } from "@/lib/competitions";
import { cycleWeekOf } from "@/lib/cycles";
import { addDays, weekStart } from "@/lib/dates";
import { programLabel } from "@/lib/program";
import { deloadAdvice } from "@/lib/deload";
import type { Database } from "@/lib/types";

export interface InboxItem {
  key: string;
  kind: "video" | "rpe" | "question" | "adjustment" | "stall" | "competition" | "feeling" | "plan" | "pr" | "deload";
  studentId: string;
  text: string;
  /** 事件時間（ISO），用來排序與顯示「多久前」 */
  at: string;
  href: string;
  tag?: string;
}

export const FEELINGS = ["😫", "😐", "🙂", "💪", "🔥"];
const RECENT_DAYS = 14;
const STALL_DAYS = 3;

/** 教練待辦：需要教練處理的事。按「處理完」後依 key 隱藏。 */
export function coachInbox(db: Database, coachId: string, today: string, now = new Date().toISOString()): InboxItem[] {
  const done = new Set((db.inboxDone ?? []).filter((d) => d.coachId === coachId).map((d) => d.key));
  const items: InboxItem[] = [];
  const since = addDays(today, -RECENT_DAYS);
  for (const s of db.students.filter((x) => x.coachId === coachId && x.active)) {
    const data = `/coach?studentId=${s.id}`;
    const plan = `/coach/plan?studentId=${s.id}`;
    const dl = deloadAdvice(db, s.id, today);
    if (dl.suggest) items.push({ key: `deload:${s.id}:${weekStart(today)}`, kind: "deload", studentId: s.id, at: now, href: plan, text: `🔋 ${s.name} 可以考慮下週減量（${dl.reasons.join("、")}）` });
    for (const p of db.prs ?? []) {
      if (p.studentId !== s.id || p.at.slice(0, 10) < since) continue;
      items.push({ key: `pr:${p.id}`, kind: "pr", studentId: s.id, at: p.at, href: data, text: `🏆 ${s.name} 新紀錄：${p.exercise} ${p.kg} kg × ${p.reps}（之前 ${p.prevKg}）` });
    }
    for (const v of db.videos) {
      if (v.studentId !== s.id || v.uploadedBy !== "student" || v.status !== "ready" || v.createdAt.slice(0, 10) < since) continue;
      items.push({ key: `video:${v.id}`, kind: "video", studentId: s.id, at: v.createdAt, href: data, text: `🎥 ${s.name} 上傳 ${v.exercise}（${programLabel(db, s.id, v.date)}）` });
    }
    // 主項：一個動作的正式組平均 RPE 比目標高 1 以上
    for (const rx of db.prescriptions.filter((p) => p.studentId === s.id && p.isMain && (p.effort ?? "rpe") === "rpe")) {
      const sets = db.sets.filter((x) => x.prescriptionId === rx.id && x.isWorking && !x.substitute);
      if (!sets.length) continue;
      const last = sets.map((x) => x.at).sort().pop()!;
      if (last.slice(0, 10) < since) continue;
      const avg = sets.reduce((a, x) => a + x.rpe, 0) / sets.length;
      if (avg - rx.targetRpe < 1) continue;
      const day = db.days.find((d) => d.id === rx.dayId);
      items.push({ key: `rpe:${rx.id}`, kind: "rpe", studentId: s.id, at: last, href: plan, tag: "偏高",
        text: `⚠️ ${s.name} ${day ? programLabel(db, s.id, day.date) : ""} ${rx.exercise} RPE ${Math.round(avg * 10) / 10}（目標 ${rx.targetRpe}）` });
    }
    const lastMsg = db.threads.filter((t) => t.studentId === s.id).slice(-1)[0];
    if (lastMsg && lastMsg.authorRole === "student") {
      items.push({ key: `question:${lastMsg.id}`, kind: "question", studentId: s.id, at: lastMsg.at, href: data, text: `💬 ${s.name}：${lastMsg.text.slice(0, 40)}` });
    }
    const adj = db.adjustments.filter((x) => x.studentId === s.id && x.status !== "accepted" && !x.coachReply).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    if (adj.length) {
      const last = adj[adj.length - 1];
      items.push({ key: `adjustment:${last.id}`, kind: "adjustment", studentId: s.id, at: last.createdAt, href: data, text: `📝 ${s.name} 有 ${adj.length} 筆重量調整待回覆` });
    }
    for (const d of db.days.filter((x) => x.studentId === s.id && x.completedAt && x.feeling && x.completedAt.slice(0, 10) >= since)) {
      items.push({ key: `feeling:${d.id}`, kind: "feeling", studentId: s.id, at: d.completedAt!, href: data,
        text: `${FEELINGS[d.feeling! - 1] ?? ""} ${s.name} 練完 ${programLabel(db, s.id, d.date)}`, tag: d.feeling! <= 2 ? "狀況差" : undefined });
    }
    const lastAt = db.sets.filter((x) => x.studentId === s.id).map((x) => x.at).sort().pop();
    const hasPlan = db.days.some((d) => d.studentId === s.id && !d.completedAt && !d.skipped);
    if (lastAt && hasPlan) {
      const gap = daysBetween(lastAt.slice(0, 10), today);
      if (gap >= STALL_DAYS) items.push({ key: `stall:${s.id}:${lastAt.slice(0, 10)}`, kind: "stall", studentId: s.id, at: lastAt, href: data, tag: "提醒", text: `😴 ${s.name} ${gap} 天沒記錄` });
    }
    const comp = nextCompetition((db.competitions ?? []).filter((c) => c.studentId === s.id), today);
    if (comp) {
      const days = daysBetween(today, comp.date);
      if (days <= 28) {
        const stage = days <= 7 ? "比賽週" : days <= 21 ? "減量期" : "倒數 4 週";
        items.push({ key: `competition:${comp.id}:${stage}`, kind: "competition", studentId: s.id, at: now, href: plan, tag: stage, text: `🏆 ${s.name} ${comp.name} 倒數 ${days} 天` });
      }
    }
    // 下週還在週期內但沒有課
    const nextWeek = addDays(weekStart(today), 7);
    const hit = cycleWeekOf(db.cycles, s.id, nextWeek);
    if (hit && !db.days.some((d) => d.studentId === s.id && weekStart(d.date) === nextWeek)) {
      items.push({ key: `plan:${s.id}:${nextWeek}`, kind: "plan", studentId: s.id, at: now, href: plan, tag: "排課", text: `📅 ${s.name} 第 ${hit.weekNo} 週還沒排課` });
    }
  }
  return items.filter((i) => !done.has(i.key)).sort((a, b) => b.at.localeCompare(a.at));
}
