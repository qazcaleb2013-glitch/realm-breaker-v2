// 優化前的 coachInbox 原樣保留，只給測試比對輸出用（逐位學員全表掃描）。不要在正式程式裡引用。
import { daysBetween, nextCompetition } from "@/lib/competitions";
import { cycleWeekOf } from "@/lib/cycles";
import { addDays, weekStart } from "@/lib/dates";
import { currentDay, dayStatus, programLabel, sameWeekDays } from "@/lib/program";
import { deloadAdvice } from "@/lib/deload";
import { persistentPains } from "@/lib/pain";
import type { Database } from "@/lib/types";

interface InboxItem {
  key: string;
  kind: "video" | "rpe" | "question" | "adjustment" | "stall" | "competition" | "feeling" | "plan" | "pr" | "deload" | "pain";
  studentId: string;
  text: string;
  /** 事件時間（ISO），用來排序與顯示「多久前」 */
  at: string;
  href: string;
  tag?: string;
}

const FEELINGS = ["😫", "😐", "🙂", "💪", "🔥"];
const RECENT_DAYS = 14;
const STALL_DAYS = 3;

/** 教練待辦：需要教練處理的事。按「處理完」後依 key 隱藏。 */
export function legacyCoachInbox(db: Database, coachId: string, today: string, now = new Date().toISOString()): InboxItem[] {
  const done = new Set((db.inboxDone ?? []).filter((d) => d.coachId === coachId).map((d) => d.key));
  const items: InboxItem[] = [];
  const since = addDays(today, -RECENT_DAYS);
  for (const s of db.students.filter((x) => x.coachId === coachId && x.active)) {
    const data = `/coach?studentId=${s.id}`;
    const plan = `/coach/plan?studentId=${s.id}`;
    const dl = deloadAdvice(db, s.id, today);
    if (dl.suggest) items.push({ key: `deload:${s.id}:${weekStart(today)}`, kind: "deload", studentId: s.id, at: now, href: plan, text: `🔋 ${s.name} 可以考慮下週減量（${dl.reasons.join("、")}）` });
    for (const p of persistentPains(db, s.id, today)) {
      const trend = p.trend === "better" ? "，在好轉" : p.trend === "worse" ? "，在變嚴重" : "";
      items.push({ key: `pain:${s.id}:${p.area}:${p.side ?? ""}:${weekStart(today)}`, kind: "pain", studentId: s.id, at: `${p.lastDate}T12:00:00.000Z`, href: data, tag: p.lastLevel >= 6 ? "注意" : undefined,
        text: `🩹 ${s.name} ${p.label}不適 ${p.days} 天（最近 ${p.lastLevel}/10${trend}）${p.exercises.length ? `・近一週做過 ${p.exercises.join("、")}` : ""}` });
    }
    for (const p of db.prs ?? []) {
      if (p.studentId !== s.id || p.at.slice(0, 10) < since) continue;
      items.push({ key: `pr:${p.id}`, kind: "pr", studentId: s.id, at: p.at, href: data, text: `🏆 ${s.name} 新紀錄：${p.exercise} ${p.kg} kg × ${p.reps}（之前 ${p.prevKg}）` });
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
    // 學員這週只要練完任何一天，就提醒準備下一週（下週還沒排才提醒）
    const cur = currentDay(db, s.id);
    if (cur) {
      const ws = weekStart(cur.date);
      const week = sameWeekDays(db, s.id, cur.date);
      const finished = week.some((d) => dayStatus(db, d).status === "done");
      const nextWeek = addDays(ws, 7);
      const hit = cycleWeekOf(db.cycles, s.id, nextWeek);
      if (finished && hit && !db.days.some((d) => d.studentId === s.id && weekStart(d.date) === nextWeek)) {
        items.push({ key: `plan:${s.id}:${nextWeek}`, kind: "plan", studentId: s.id, at: now, href: plan, tag: "排課", text: `📅 ${s.name} 這週已練完一天，準備排第 ${hit.weekNo} 週` });
      }
    }
  }
  return items.filter((i) => !done.has(i.key)).sort((a, b) => b.at.localeCompare(a.at));
}

