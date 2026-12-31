import { addDays } from "@/lib/dates";
import { areaLabel } from "@/lib/pain";
import { recoveryResponses } from "@/lib/progression-curve";
import { rpeGapResolver } from "@/lib/rpe-target";
import type { Database } from "@/lib/types";

/**
 * 每週整體疲勞：每位學員這一週和「他自己前 4 週」比，不用固定的重量或噸位數值當判準。
 * 訊號：主項 RPE 超過目標且比他平常高半級以上、總噸位超過他前 4 週每一週、整堂課感覺高於他前 4 週每一週、
 * 有不適回報、恢復數據（HRV／靜態心跳／睡眠）比他前 3 週差。0 個正常、1 個留意、2 個以上偏累。
 * 只是參考，不會改課表。
 */
export type FatigueLevel = "tired" | "watch" | "ok" | "none";
export const FATIGUE_LABEL: Record<FatigueLevel, string> = { tired: "偏累", watch: "留意", ok: "正常", none: "沒紀錄" };

export interface StudentFatigue {
  studentId: string;
  name: string;
  level: FatigueLevel;
  reasons: string[];
}

export interface TeamFatigue {
  /** 結算的是哪一週（週一） */
  week: string;
  /** 偏累的排前面 */
  students: StudentFatigue[];
  counts: Record<FatigueLevel, number>;
}

/** RPE 量表最小的一級是 0.5：比他平常高出一級才算。 */
const RPE_STEP = 0.5;
const PAST_WEEKS = 4;

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const r1 = (n: number) => Math.round(n * 10) / 10;
const signed = (n: number) => `${n > 0 ? "+" : ""}${n}`;

export function studentFatigue(db: Database, studentId: string, name: string, week: string, gapOf = rpeGapResolver(db)): StudentFatigue {
  const weeks = Array.from({ length: PAST_WEEKS + 1 }, (_, i) => addDays(week, -7 * i));
  const inWeek = (date: string, ws: string) => date >= ws && date <= addDays(ws, 6);
  const days = db.days.filter((d) => d.studentId === studentId && d.date >= weeks[PAST_WEEKS] && d.date <= addDays(week, 6));
  const dayDate = new Map(days.map((d) => [d.id, d.date]));
  const rxById = new Map(db.prescriptions.filter((p) => p.studentId === studentId && dayDate.has(p.dayId)).map((p) => [p.id, p]));

  const tonnage = weeks.map(() => 0);
  const gaps: number[][] = weeks.map(() => []);
  let sets = 0;
  for (const s of db.sets) {
    if (s.studentId !== studentId || !s.isWorking) continue;
    const rx = rxById.get(s.prescriptionId);
    if (!rx) continue;
    const i = weeks.findIndex((ws) => inWeek(dayDate.get(rx.dayId)!, ws));
    if (i < 0) continue;
    if (i === 0) sets += 1;
    if (!s.isTest && s.loadKg > 0 && s.reps >= 1) tonnage[i] += s.loadKg * s.reps;
    const gap = gapOf(rx, s);
    if (gap !== null) gaps[i].push(gap);
  }
  const sessions = weeks.map((ws) => mean(days.filter((d) => typeof d.sessionRpe === "number" && d.sessionRpe >= 0 && inWeek(d.date, ws)).map((d) => d.sessionRpe as number)));

  const reasons: string[] = [];
  if (gaps[0].length >= 3) {
    const now = mean(gaps[0])!;
    const past = gaps.slice(1).flat();
    const base = past.length >= 3 ? mean(past)! : 0;
    if (now > 0 && now - base >= RPE_STEP) reasons.push(`主項 RPE 比目標 ${signed(r1(now))}（他前 4 週 ${past.length >= 3 ? signed(r1(base)) : "沒有紀錄"}）`);
  }
  const pastTonnage = tonnage.slice(1).filter((x) => x > 0);
  if (pastTonnage.length >= 2 && tonnage[0] > Math.max(...pastTonnage)) {
    reasons.push(`總噸位 ${Math.round(tonnage[0])} kg，超過他前 4 週最高的 ${Math.round(Math.max(...pastTonnage))} kg`);
  }
  const pastSessions = sessions.slice(1).filter((x): x is number => x !== null);
  if (sessions[0] !== null && pastSessions.length >= 2 && sessions[0] >= Math.max(...pastSessions) + RPE_STEP) {
    reasons.push(`整堂課感覺平均 ${r1(sessions[0])}，前 4 週最高 ${r1(Math.max(...pastSessions))}`);
  }
  const pains = (db.pains ?? []).filter((p) => p.studentId === studentId && inWeek(p.date, week));
  if (pains.length) {
    const worst = new Map<string, number>();
    for (const p of pains) {
      const label = areaLabel(p.area, p.side);
      worst.set(label, Math.max(worst.get(label) ?? 0, p.level));
    }
    reasons.push(`不適：${[...worst].map(([k, v]) => `${k} ${v}/10`).join("、")}`);
  }
  for (const r of recoveryResponses(db, studentId, week)) if (r.tone === "warn") reasons.push(r.text);

  const level: FatigueLevel = reasons.length >= 2 ? "tired" : reasons.length === 1 ? "watch" : sets > 0 ? "ok" : "none";
  return { studentId, name, level, reasons };
}

const ORDER: Record<FatigueLevel, number> = { tired: 0, watch: 1, ok: 2, none: 3 };

export function summarizeFatigue(week: string, rows: StudentFatigue[]): TeamFatigue {
  const counts: Record<FatigueLevel, number> = { tired: 0, watch: 0, ok: 0, none: 0 };
  for (const r of rows) counts[r.level] += 1;
  return { week, counts, students: [...rows].sort((a, b) => ORDER[a.level] - ORDER[b.level]) };
}

export function teamFatigue(db: Database, coachId: string, week: string): TeamFatigue {
  const gapOf = rpeGapResolver(db);
  return summarizeFatigue(week, db.students.filter((s) => s.coachId === coachId && s.active).map((s) => studentFatigue(db, s.id, s.name, week, gapOf)));
}
