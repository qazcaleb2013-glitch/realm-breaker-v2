import { studentE1rm } from "@/lib/rpe-table";
import { rpeIsPicked, setDateResolver, targetRpeResolver } from "@/lib/rpe-target";
import { addDays } from "@/lib/dates";
import type { Database, Readiness } from "@/lib/types";

/**
 * 恢復狀態 vs 訓練表現（只用這位學員自己的資料，只陳述資料、不做診斷）。
 * 表現兩個指標（只看主項、RPE 制、1–10 下的正式組）：
 *  - RPE 偏差：實際 RPE − 目標 RPE，當天平均（越高 = 同樣課表覺得越吃力）
 *  - 表現 %：那組估計 1RM ÷ 同動作前後 21 天的中位數 − 1，當天平均
 */
export const MIN_DAYS_PER_GROUP = 3;
const WINDOW = 21;

export interface DayPerf { date: string; rpeDev: number; perfPct: number; sets: number }
export interface FactorResult {
  key: string;
  /** 例：「睡不到 7 小時」 */
  badLabel: string;
  goodLabel: string;
  badDays: number;
  goodDays: number;
  /** bad − good；樣本不足為 null */
  rpeDiff: number | null;
  perfDiff: number | null;
}
export interface RecoveryPerformance { trainingDays: number; pairedDays: number; factors: FactorResult[] }

const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const mean = (xs: number[]) => xs.reduce((a, x) => a + x, 0) / xs.length;
const r1 = (x: number) => Math.round(x * 10) / 10;
const r2 = (x: number) => Math.round(x * 100) / 100;

export function dayPerformance(db: Database, studentId: string): DayPerf[] {
  const rx = new Map(db.prescriptions.filter((p) => p.studentId === studentId && p.isMain && (p.effort ?? "rpe") === "rpe").map((p) => [p.id, p]));
  const obs: { date: string; exercise: string; est: number; dev: number }[] = [];
  const est1rm = studentE1rm(db, studentId);
  const targetOf = targetRpeResolver(db);
  const dateOf = setDateResolver(db);
  for (const s of db.sets) {
    const p = rx.get(s.prescriptionId);
    if (!p || s.studentId !== studentId || !s.isWorking || s.substitute || !rpeIsPicked(s) || s.reps < 1 || s.reps > 10 || !(s.rpe >= 6 && s.rpe <= 10)) continue;
    const est = est1rm.forExercise(p.exercise, s.loadKg, s.reps, s.rpe).e1rm;
    if (est === null) continue;
    obs.push({ date: dateOf(s), exercise: p.exercise, est, dev: s.rpe - targetOf(p, s) });
  }
  const byDate = new Map<string, { perf: number[]; dev: number[] }>();
  for (const o of obs) {
    const from = addDays(o.date, -WINDOW), to = addDays(o.date, WINDOW);
    const ref = obs.filter((x) => x.exercise === o.exercise && x.date >= from && x.date <= to).map((x) => x.est);
    const cur = byDate.get(o.date) ?? { perf: [], dev: [] };
    if (ref.length >= 3) cur.perf.push((o.est / median(ref) - 1) * 100);
    cur.dev.push(o.dev);
    byDate.set(o.date, cur);
  }
  return [...byDate.entries()].filter(([, v]) => v.perf.length > 0)
    .map(([date, v]) => ({ date, rpeDev: mean(v.dev), perfPct: mean(v.perf), sets: v.dev.length }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

type Split = { key: string; badLabel: string; goodLabel: string; side: (r: Readiness, ctx: { hrvMed: number | null }) => "bad" | "good" | null };
const SPLITS: Split[] = [
  { key: "sleep", badLabel: "睡不到 7 小時", goodLabel: "睡滿 7 小時", side: (r) => (r.sleepHours === null ? null : r.sleepHours < 7 ? "bad" : "good") },
  { key: "stress", badLabel: "壓力大（4 至 5 分）", goodLabel: "壓力 1 至 3 分", side: (r) => (r.stress === null ? null : r.stress >= 4 ? "bad" : "good") },
  { key: "soreness", badLabel: "痠痛明顯（4 至 5 分）", goodLabel: "痠痛 1 至 3 分", side: (r) => (r.soreness === null ? null : r.soreness >= 4 ? "bad" : "good") },
  { key: "mood", badLabel: "心情差（1 至 2 分）", goodLabel: "心情 3 至 5 分", side: (r) => (r.mood === null ? null : r.mood <= 2 ? "bad" : "good") },
  { key: "hrv", badLabel: "HRV 低於自己的中位數", goodLabel: "HRV 在中位數以上", side: (r, c) => (r.hrv === null || c.hrvMed === null ? null : r.hrv < c.hrvMed ? "bad" : "good") },
];

export function recoveryPerformance(db: Database, studentId: string): RecoveryPerformance {
  const perf = dayPerformance(db, studentId);
  const rd = new Map(db.readiness.filter((r) => r.studentId === studentId).map((r) => [r.date, r]));
  const paired = perf.filter((p) => rd.has(p.date));
  const hrvs = paired.map((p) => rd.get(p.date)!.hrv).filter((x): x is number => x !== null);
  const ctx = { hrvMed: hrvs.length >= 6 ? median(hrvs) : null };
  const factors = SPLITS.map((sp): FactorResult => {
    const bad: DayPerf[] = [], good: DayPerf[] = [];
    for (const p of paired) { const side = sp.side(rd.get(p.date)!, ctx); if (side === "bad") bad.push(p); else if (side === "good") good.push(p); }
    const ok = bad.length >= MIN_DAYS_PER_GROUP && good.length >= MIN_DAYS_PER_GROUP;
    return {
      key: sp.key, badLabel: sp.badLabel, goodLabel: sp.goodLabel, badDays: bad.length, goodDays: good.length,
      rpeDiff: ok ? r2(mean(bad.map((x) => x.rpeDev)) - mean(good.map((x) => x.rpeDev))) : null,
      perfDiff: ok ? r1(mean(bad.map((x) => x.perfPct)) - mean(good.map((x) => x.perfPct))) : null,
    };
  });
  return { trainingDays: perf.length, pairedDays: paired.length, factors };
}

/** 一句話描述（只陳述資料）。 */
export function describeFactor(f: FactorResult, who = "你"): string | null {
  if (f.rpeDiff === null || f.perfDiff === null) return null;
  const rpe = Math.abs(f.rpeDiff) < 0.1 ? "主項 RPE 差不多" : `主項 RPE 平均${f.rpeDiff > 0 ? "高" : "低"} ${Math.abs(f.rpeDiff).toFixed(1)}`;
  const pf = Math.abs(f.perfDiff) < 0.5 ? "估計 1RM 差不多" : `估計 1RM ${f.perfDiff > 0 ? "高" : "低"} ${Math.abs(f.perfDiff).toFixed(1)}%`;
  return `${f.badLabel}的訓練日（${f.badDays} 天），比${f.goodLabel}的日子（${f.goodDays} 天），${who}的${rpe}、${pf}。`;
}
