import { daysBetween, nextCompetition } from "@/lib/competitions";
import { cycleWeekOf } from "@/lib/cycles";
import { addDays, weekStart } from "@/lib/dates";
import { programLabel } from "@/lib/program";
import { deloadAdvice } from "@/lib/deload";
import { persistentPains } from "@/lib/pain";
import { planClock } from "@/lib/plan-clock";
import type { Database } from "@/lib/types";

/** 依 studentId 分桶，保留原本陣列的先後順序（之後每位學員只掃自己那一桶）。 */
function groupBy<T>(rows: readonly T[] | undefined, key: (r: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const r of rows ?? []) {
    const k = key(r);
    const list = m.get(k);
    if (list) list.push(r); else m.set(k, [r]);
  }
  return m;
}
const NONE: never[] = [];

export interface InboxItem {
  key: string;
  kind: "video" | "rpe" | "question" | "adjustment" | "stall" | "competition" | "feeling" | "plan" | "pr" | "deload" | "pain" | "weekly-report";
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
  const clock = planClock(new Date(now));
  const since = addDays(today, -RECENT_DAYS);
  // 全部資料只掃一次、依學員分桶；每位學員的運算只看自己那一桶（課、處方、組、狀態…資料本來就都帶 studentId，
  // 同一位學員的課／處方／組不會落在別人的桶裡），輸出和逐位學員全表掃描完全相同，只是不再 O(學員數 × 全部資料)。
  const daysBy = groupBy(db.days, (d) => d.studentId);
  const rxBy = groupBy(db.prescriptions, (p) => p.studentId);
  const setsBy = groupBy(db.sets, (x) => x.studentId);
  const readinessBy = groupBy(db.readiness, (r) => r.studentId);
  const painsBy = groupBy(db.pains, (p) => p.studentId);
  const cyclesBy = groupBy(db.cycles, (c) => c.studentId);
  const prsBy = groupBy(db.prs, (p) => p.studentId);
  const threadsBy = groupBy(db.threads, (t) => t.studentId);
  const compsBy = groupBy(db.competitions, (c) => c.studentId);
  const reportsBy = groupBy(db.studentWeeklyReports, (r) => r.studentId);
  const dayById = new Map<string, Database["days"][number]>();
  for (const d of db.days) if (!dayById.has(d.id)) dayById.set(d.id, d); // 同 id 取第一筆，和 find 一致
  const setsByRx = groupBy(db.sets, (x) => x.prescriptionId);
  for (const s of db.students.filter((x) => x.coachId === coachId && x.active)) {
    // 只含這位學員資料的唯讀檢視，交給下面那些吃 Database 的共用函式。
    const mine: Database = {
      ...db,
      days: daysBy.get(s.id) ?? NONE, prescriptions: rxBy.get(s.id) ?? NONE, sets: setsBy.get(s.id) ?? NONE,
      readiness: readinessBy.get(s.id) ?? NONE, pains: painsBy.get(s.id) ?? NONE, cycles: cyclesBy.get(s.id) ?? NONE,
    };
    const data = `/coach?studentId=${s.id}`;
    const plan = `/coach/plan?studentId=${s.id}`;
    const dl = deloadAdvice(mine, s.id, today);
    if (dl.suggest) items.push({ key: `deload:${s.id}:${weekStart(today)}`, kind: "deload", studentId: s.id, at: now, href: plan, text: `🔋 ${s.name} 可以考慮下週減量（${dl.reasons.join("、")}）` });
    for (const p of persistentPains(mine, s.id, today)) {
      const trend = p.trend === "better" ? "，在好轉" : p.trend === "worse" ? "，在變嚴重" : "";
      items.push({ key: `pain:${s.id}:${p.area}:${p.side ?? ""}:${weekStart(today)}`, kind: "pain", studentId: s.id, at: `${p.lastDate}T12:00:00.000Z`, href: data, tag: p.lastLevel >= 6 ? "注意" : undefined,
        text: `🩹 ${s.name} ${p.label}不適 ${p.days} 天（最近 ${p.lastLevel}/10${trend}）${p.exercises.length ? `・近一週做過 ${p.exercises.join("、")}` : ""}` });
    }
    for (const r of reportsBy.get(s.id) ?? NONE) {
      if (!r.report.completion.isComplete) continue;
      const at = r.firstCompletedAt ?? r.generatedAt;
      if (at.slice(0, 10) < since) continue;
      items.push({
        key: `weekly-report:${s.id}:${r.week}`,
        kind: "weekly-report",
        studentId: s.id,
        at,
        href: `/coach/report?studentId=${s.id}&week=${r.week}`,
        tag: "週報",
        text: `📊 ${s.name} 完成 ${r.report.weekLabel} 課表，學員週報已出爐（${r.report.completion.doneDays}/${r.report.completion.plannedDays} 天）`,
      });
    }
    for (const p of prsBy.get(s.id) ?? NONE) {
      if (p.at.slice(0, 10) < since) continue;
      items.push({ key: `pr:${p.id}`, kind: "pr", studentId: s.id, at: p.at, href: data, text: `🏆 ${s.name} 新紀錄：${p.exercise} ${p.kg} kg × ${p.reps}（之前 ${p.prevKg}）` });
    }
    // 主項：一個動作的正式組平均 RPE 比目標高 1 以上
    for (const rx of (rxBy.get(s.id) ?? NONE).filter((p) => p.isMain && (p.effort ?? "rpe") === "rpe")) {
      const sets = (setsByRx.get(rx.id) ?? NONE).filter((x) => x.isWorking && !x.substitute);
      if (!sets.length) continue;
      const last = sets.map((x) => x.at).sort().pop()!;
      if (last.slice(0, 10) < since) continue;
      const avg = sets.reduce((a, x) => a + x.rpe, 0) / sets.length;
      if (avg - rx.targetRpe < 1) continue;
      const day = dayById.get(rx.dayId);
      items.push({ key: `rpe:${rx.id}`, kind: "rpe", studentId: s.id, at: last, href: plan, tag: "偏高",
        text: `⚠️ ${s.name} ${day ? programLabel(mine, s.id, day.date) : ""} ${rx.exercise} RPE ${Math.round(avg * 10) / 10}（目標 ${rx.targetRpe}）` });
    }
    const lastMsg = (threadsBy.get(s.id) ?? NONE).slice(-1)[0];
    if (lastMsg && lastMsg.authorRole === "student") {
      items.push({ key: `question:${lastMsg.id}`, kind: "question", studentId: s.id, at: lastMsg.at, href: data, text: `💬 ${s.name}：${lastMsg.text.slice(0, 40)}` });
    }
    for (const d of (daysBy.get(s.id) ?? NONE).filter((x) => x.completedAt && x.feeling && x.completedAt.slice(0, 10) >= since)) {
      items.push({ key: `feeling:${d.id}`, kind: "feeling", studentId: s.id, at: d.completedAt!, href: data,
        text: `${FEELINGS[d.feeling! - 1] ?? ""} ${s.name} 練完 ${programLabel(mine, s.id, d.date)}`, tag: d.feeling! <= 2 ? "狀況差" : undefined });
    }
    const lastAt = (setsBy.get(s.id) ?? NONE).map((x) => x.at).sort().pop();
    const hasPlan = (daysBy.get(s.id) ?? NONE).some((d) => !d.completedAt && !d.skipped);
    if (lastAt && hasPlan) {
      const gap = daysBetween(lastAt.slice(0, 10), today);
      if (gap >= STALL_DAYS) items.push({ key: `stall:${s.id}:${lastAt.slice(0, 10)}`, kind: "stall", studentId: s.id, at: lastAt, href: data, tag: "提醒", text: `😴 ${s.name} ${gap} 天沒記錄` });
    }
    const comp = nextCompetition(compsBy.get(s.id) ?? NONE, today);
    if (comp) {
      const days = daysBetween(today, comp.date);
      if (days <= 28) {
        const stage = days <= 7 ? "比賽週" : days <= 21 ? "減量期" : "倒數 4 週";
        items.push({ key: `competition:${comp.id}:${stage}`, kind: "competition", studentId: s.id, at: now, href: plan, tag: stage, text: `🏆 ${s.name} ${comp.name} 倒數 ${days} 天` });
      }
    }
    // 排課提醒照日曆：平常提醒本週還沒排的；週六晚上起提醒排下週。學員練了幾天不影響
    const hit = cycleWeekOf(mine.cycles, s.id, clock.planWeek);
    if (hit && !(daysBy.get(s.id) ?? NONE).some((d) => weekStart(d.date) === clock.planWeek)) {
      items.push({ key: `plan:${s.id}:${clock.planWeek}`, kind: "plan", studentId: s.id, at: now, href: plan, tag: "排課", text: `📅 ${s.name} ${clock.settling ? "下週" : "本週"}還沒排（第 ${hit.weekNo} 週）` });
    }
  }
  return items.filter((i) => !done.has(i.key)).sort((a, b) => b.at.localeCompare(a.at));
}
