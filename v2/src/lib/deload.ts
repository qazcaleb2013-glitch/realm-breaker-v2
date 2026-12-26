import { weeklyProgress } from "@/lib/analytics";
import { addDays } from "@/lib/dates";
import { readinessLight } from "@/lib/readiness-light";
import type { Database } from "@/lib/types";
import { byId } from "@/lib/set-index";

export interface DeloadAdvice { suggest: boolean; reasons: string[] }
const LIFTS = { squat: "深蹲", bench: "臥推", deadlift: "硬舉" } as const;

/**
 * 疲勞累積提醒：三個訊號裡有兩個就建議下週減量（只是提醒）。
 * 1. 近 3 週主項 RPE 平均比目標高 0.75 以上（至少 6 組）
 * 2. 近 7 天紅燈 2 次以上
 * 3. 某個大項最近 3 週的最佳 e1RM 沒有超過 3 週前
 */
export function deloadAdvice(db: Database, studentId: string, today: string): DeloadAdvice {
  const reasons: string[] = [];
  const since = addDays(today, -21);
  const diffs: number[] = [];
  const rxById = byId(db.prescriptions);
  for (const s of db.sets) {
    if (s.studentId !== studentId || !s.isWorking || s.substitute || s.at.slice(0, 10) < since) continue;
    const rx = rxById.get(s.prescriptionId);
    if (rx?.isMain && (rx.effort ?? "rpe") === "rpe") diffs.push(s.rpe - rx.targetRpe);
  }
  if (diffs.length >= 6) {
    const avg = Math.round((diffs.reduce((a, b) => a + b, 0) / diffs.length) * 10) / 10;
    if (avg >= 0.75) reasons.push(`近 3 週主項 RPE 平均 +${avg}`);
  }
  const rows = db.readiness.filter((r) => r.studentId === studentId);
  let reds = 0;
  for (let i = 0; i < 7; i++) if (readinessLight(rows, addDays(today, -i))?.color === "red") reds++;
  if (reds >= 2) reasons.push(`近 7 天 ${reds} 次紅燈`);
  const weeks = weeklyProgress(db, studentId);
  if (weeks.length >= 4) {
    const base = weeks[weeks.length - 4];
    const recent = weeks.slice(-3);
    for (const k of Object.keys(LIFTS) as (keyof typeof LIFTS)[]) {
      const b = base[k];
      const best = Math.max(0, ...recent.map((w) => w[k] ?? 0));
      if (b && best && best <= b) { reasons.push(`${LIFTS[k]} e1RM 停滯 3 週`); break; }
    }
  }
  return { suggest: reasons.length >= 2, reasons };
}

/** 把某週還沒記錄的主項組數 × 0.6（至少 1 組），回傳改了幾個動作。 */
export function applyDeload(db: Database, studentId: string, week: string): number {
  const end = addDays(week, 6);
  const dayIds = new Set(db.days.filter((d) => d.studentId === studentId && d.date >= week && d.date <= end).map((d) => d.id));
  let n = 0;
  for (const p of db.prescriptions) {
    if (!dayIds.has(p.dayId) || !p.isMain || db.sets.some((s) => s.prescriptionId === p.id)) continue;
    const next = Math.max(p.scheme === "topset" ? 2 : 1, Math.round(p.sets * 0.6));
    if (next < p.sets) { p.sets = next; p.note = [p.note, "減量週"].filter(Boolean).join("・"); n++; }
  }
  return n;
}
