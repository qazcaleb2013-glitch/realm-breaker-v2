import { addDays, weekStart } from "@/lib/dates";
import { dayStatus } from "@/lib/program";
import { rpeGapResolver } from "@/lib/rpe-target";
import type { Database } from "@/lib/types";

export interface ReportRow {
  id: string; name: string;
  days: { done: number; total: number };
  sets: { done: number; planned: number };
  prs: string[];
  /** 主項正式組平均 RPE 比目標高多少（≥3 組才算） */
  rpeOver: number | null;
  readinessDays: number;
}
export interface WeeklyReport { week: string; end: string; rows: ReportRow[] }

/** 某一週（預設上週）每位學員的完成度、新紀錄、RPE 偏差、狀態填寫天數。 */
export function weeklyReport(db: Database, coachId: string, today: string, week = addDays(weekStart(today), -7)): WeeklyReport {
  const end = addDays(week, 6);
  const gapOf = rpeGapResolver(db);
  const rows = db.students.filter((s) => s.coachId === coachId && s.active).map((s): ReportRow => {
    const days = db.days.filter((d) => d.studentId === s.id && d.date >= week && d.date <= end);
    const ids = new Set(days.map((d) => d.id));
    const rx = db.prescriptions.filter((p) => ids.has(p.dayId));
    const work = (id: string) => db.sets.filter((x) => x.prescriptionId === id && x.isWorking);
    const diffs = rx.flatMap((p) => work(p.id).map((x) => gapOf(p, x))).filter((d): d is number => d !== null);
    return {
      id: s.id, name: s.name,
      days: { done: days.filter((d) => dayStatus(db, d).status === "done").length, total: days.length },
      sets: { done: rx.reduce((a, p) => a + Math.min(p.sets, work(p.id).length), 0), planned: rx.reduce((a, p) => a + p.sets, 0) },
      prs: (db.prs ?? []).filter((p) => p.studentId === s.id && p.at.slice(0, 10) >= week && p.at.slice(0, 10) <= end).map((p) => `${p.exercise} ${p.kg}×${p.reps}`),
      rpeOver: diffs.length >= 3 ? Math.round((diffs.reduce((a, b) => a + b, 0) / diffs.length) * 10) / 10 : null,
      readinessDays: db.readiness.filter((r) => r.studentId === s.id && r.date >= week && r.date <= end).length,
    };
  });
  return { week, end, rows: rows.sort((a, b) => a.name.localeCompare(b.name, "zh-Hant")) };
}
