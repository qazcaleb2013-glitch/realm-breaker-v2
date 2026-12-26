import { addDays } from "@/lib/dates";
import { trainingLoad } from "@/lib/training-load";
import type { Database } from "@/lib/types";
import { byId } from "@/lib/set-index";

export type RiskAxis = "load" | "rpe" | "sleep" | "hrv" | "soreness";
export const AXIS_LABEL: Record<RiskAxis, string> = { load: "負荷暴增", rpe: "RPE 偏高", sleep: "睡眠不足", hrv: "HRV 下降", soreness: "痠痛／壓力" };
const WEIGHT: Record<RiskAxis, number> = { load: 0.25, rpe: 0.2, sleep: 0.2, hrv: 0.2, soreness: 0.15 };

export interface RiskProfile {
  studentId: string; name: string;
  axes: Record<RiskAxis, number | null>;
  /** 0–100；可用的軸少於 2 個就是 null */
  score: number | null;
  level: "high" | "mid" | "low" | null;
  reasons: string[];
}

const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));
const lin = (x: number, at0: number, at100: number) => clamp(((x - at0) / (at100 - at0)) * 100);
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

/**
 * 傷害／過度疲勞風險（每個軸 0–100，越高越要注意）：
 * 負荷：本週 ÷ 前 4 週（≤0.8 → 0，1.3 → 40，≥1.8 → 100）
 * RPE：近 3 週主項 回報 − 目標（≤0 → 0，≥1.5 → 100）
 * 睡眠：近 7 天平均（≥8 小時 → 0，≤5 小時 → 100）
 * HRV：近 7 天比 28 天平均下降幅度（≤0% → 0，≥20% → 100）
 * 痠痛／壓力：近 7 天平均（取兩者較高，1 → 0，5 → 100）
 * 只是參考，不是醫療判斷。
 */
export function riskProfile(db: Database, studentId: string, name: string, today: string, rxById = byId(db.prescriptions)): RiskProfile {
  const axes: Record<RiskAxis, number | null> = { load: null, rpe: null, sleep: null, hrv: null, soreness: null };
  const raw: Partial<Record<RiskAxis, string>> = {};
  const tl = trainingLoad(db, studentId, today);
  if (tl.ratio !== null) { axes.load = tl.ratio <= 1.3 ? lin(tl.ratio, 0.8, 2.05) : clamp(40 + ((tl.ratio - 1.3) / 0.5) * 60); raw.load = `負荷比 ${tl.ratio}`; }

  const since = addDays(today, -21);
  const diffs: number[] = [];
  for (const s of db.sets) {
    if (s.studentId !== studentId || !s.isWorking || s.substitute || s.at.slice(0, 10) < since) continue;
    const rx = rxById.get(s.prescriptionId);
    if (rx?.isMain && (rx.effort ?? "rpe") === "rpe") diffs.push(s.rpe - rx.targetRpe);
  }
  if (diffs.length >= 4) { const d = avg(diffs)!; axes.rpe = lin(d, 0, 1.5); raw.rpe = `RPE ${d >= 0 ? "+" : ""}${Math.round(d * 10) / 10}`; }

  const rows = db.readiness.filter((r) => r.studentId === studentId && r.date <= today);
  const last7 = rows.filter((r) => r.date > addDays(today, -7));
  const base = rows.filter((r) => r.date > addDays(today, -28));
  const sleep = avg(last7.map((r) => r.sleepHours).filter((v): v is number => typeof v === "number"));
  if (sleep !== null) { axes.sleep = lin(8 - sleep, 0, 3); raw.sleep = `睡眠 ${Math.round(sleep * 10) / 10} h`; }
  const h7 = avg(last7.map((r) => r.hrv).filter((v): v is number => typeof v === "number"));
  const h28 = avg(base.map((r) => r.hrv).filter((v): v is number => typeof v === "number"));
  if (h7 !== null && h28) { const drop = ((h28 - h7) / h28) * 100; axes.hrv = lin(drop, 0, 20); raw.hrv = `HRV ${drop > 0 ? "−" : "+"}${Math.abs(Math.round(drop))}%`; }
  const sor = avg(last7.map((r) => Math.max(r.soreness ?? 0, r.stress ?? 0)).filter((v) => v > 0));
  if (sor !== null) { axes.soreness = lin(sor, 1, 5); raw.soreness = `痠痛／壓力 ${Math.round(sor * 10) / 10}`; }

  const have = (Object.keys(axes) as RiskAxis[]).filter((k) => axes[k] !== null);
  const score = have.length >= 2 ? clamp(have.reduce((a, k) => a + (axes[k] as number) * WEIGHT[k], 0) / have.reduce((a, k) => a + WEIGHT[k], 0)) : null;
  const reasons = have.filter((k) => (axes[k] as number) >= 50).sort((a, b) => (axes[b] as number) - (axes[a] as number)).map((k) => raw[k]!).slice(0, 3);
  return { studentId, name, axes, score, level: score === null ? null : score >= 60 ? "high" : score >= 35 ? "mid" : "low", reasons };
}

export function teamRisk(db: Database, coachId: string, today: string): RiskProfile[] {
  const rxById = byId(db.prescriptions); // 全隊共用一份
  return db.students.filter((s) => s.coachId === coachId && s.active).map((s) => riskProfile(db, s.id, s.name, today, rxById))
    .sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
}
