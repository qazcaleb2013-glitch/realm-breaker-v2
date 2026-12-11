import { addDays } from "@/lib/dates";
import type { Cycle, Database } from "@/lib/types";

/**
 * 匯入的舊課表（id 以 hist- 開頭）整理成可以翻看的樣子：
 * 先列出每個「歷史｜分頁」週期，點開一個週期再拿那段的每堂課與每組。
 * 教練端與學員端共用。
 */
export interface HistoryCycleSummary {
  id: string;
  name: string;
  startWeek: string;
  weeks: number;
  sessions: number;
  sets: number;
  firstDate: string | null;
  lastDate: string | null;
}

export interface HistorySet { loadKg: number; reps: number; rpe: number }
export interface HistoryItem { exercise: string; isMain: boolean; note: string; sets: HistorySet[] }
export interface HistoryDay { id: string; date: string; title: string; items: HistoryItem[] }

const isHist = (id: string) => id.startsWith("hist-");
const tabOf = (c: Cycle) => c.name.replace(/^歷史｜/, "");

function historyCyclesOf(db: Database, studentId: string): Cycle[] {
  return db.cycles.filter((c) => c.studentId === studentId && isHist(c.id));
}

function daysOf(db: Database, studentId: string, c: Cycle) {
  const end = addDays(c.startWeek, c.weeks * 7 - 1);
  const tab = tabOf(c);
  return db.days
    .filter((d) => d.studentId === studentId && isHist(d.id) && d.date >= c.startWeek && d.date <= end && d.title.startsWith(tab))
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}

/** 這位學員匯入過的歷史週期，新的在前。 */
export function historyIndex(db: Database, studentId: string): HistoryCycleSummary[] {
  const rxDay = new Map(db.prescriptions.filter((p) => p.studentId === studentId && isHist(p.id)).map((p) => [p.id, p.dayId]));
  const setsPerDay = new Map<string, number>();
  for (const s of db.sets) {
    if (s.studentId !== studentId || !isHist(s.id)) continue;
    const day = rxDay.get(s.prescriptionId);
    if (day) setsPerDay.set(day, (setsPerDay.get(day) ?? 0) + 1);
  }
  return historyCyclesOf(db, studentId)
    .sort((a, b) => b.startWeek.localeCompare(a.startWeek) || b.id.localeCompare(a.id))
    .map((c) => {
      const days = daysOf(db, studentId, c);
      return {
        id: c.id, name: c.name, startWeek: c.startWeek, weeks: c.weeks,
        sessions: days.length,
        sets: days.reduce((a, d) => a + (setsPerDay.get(d.id) ?? 0), 0),
        firstDate: days[0]?.date ?? null,
        lastDate: days.at(-1)?.date ?? null,
      };
    });
}

/** 一個歷史週期裡的每堂課（舊到新），含每個動作與實際每組。不是這位學員的歷史週期回傳 null。 */
export function historyCycleDays(db: Database, studentId: string, cycleId: string): HistoryDay[] | null {
  const c = historyCyclesOf(db, studentId).find((x) => x.id === cycleId);
  if (!c) return null;
  const days = daysOf(db, studentId, c);
  const dayIds = new Set(days.map((d) => d.id));
  const rxs = db.prescriptions.filter((p) => dayIds.has(p.dayId)).sort((a, b) => a.order - b.order);
  const rxIds = new Set(rxs.map((p) => p.id));
  const setsByRx = new Map<string, HistorySet[]>();
  for (const s of db.sets.filter((x) => rxIds.has(x.prescriptionId)).sort((a, b) => a.setNo - b.setNo)) {
    const list = setsByRx.get(s.prescriptionId) ?? [];
    list.push({ loadKg: s.loadKg, reps: s.reps, rpe: s.rpe });
    setsByRx.set(s.prescriptionId, list);
  }
  return days.map((d) => ({
    id: d.id, date: d.date, title: d.title,
    items: rxs.filter((p) => p.dayId === d.id).map((p) => ({
      exercise: p.exercise, isMain: p.isMain,
      note: (p.note ?? "").replace(/^舊課表；?/, ""),
      sets: setsByRx.get(p.id) ?? [],
    })),
  }));
}

/** 把一個動作的各組寫成短字串：連續相同的組合併，例如「100kg×5 @8 ×3組、105kg×3 @8.5」。 */
export function setsLabel(sets: HistorySet[]): string {
  const one = (s: HistorySet) => `${s.loadKg > 0 ? `${Math.round(s.loadKg * 100) / 100}kg×` : ""}${s.reps || "?"}${s.loadKg > 0 ? "" : "下"}`;
  const out: { text: string; rpe: number; n: number }[] = [];
  for (const s of sets) {
    const text = one(s);
    const last = out.at(-1);
    if (last && last.text === text && last.rpe === s.rpe) last.n += 1;
    else out.push({ text, rpe: s.rpe, n: 1 });
  }
  return out.map((g) => `${g.text}${g.rpe > 0 ? ` @${g.rpe}` : ""}${g.n > 1 ? ` ×${g.n}組` : ""}`).join("、");
}
