import type { Effort } from "@/lib/types";

/** 動作的目標說明：目標 RPE 8／目標 RIR 2／做到技術力竭（MRS）。 */
export function targetLabel(effort: Effort | undefined, targetRpe: number, targetRir: number | null | undefined): string {
  if (effort === "rir") return `目標 RIR ${targetRir ?? 10 - targetRpe}`;
  if (effort === "mrs") return "做到技術力竭（MRS）";
  return `目標 RPE ${targetRpe}`;
}

/** 一組的強度顯示：@8／RIR 2／技術力竭 ✓。 */
export function effortLabel(effort: Effort | undefined, s: { rpe: number; rir?: number | null; mrs?: boolean | null }): string {
  if (effort === "rir") return `RIR ${s.rir ?? 10 - s.rpe}`;
  if (effort === "mrs") return s.mrs ? "技術力竭 ✓" : "未到力竭";
  return `@${s.rpe}`;
}

/** 回顧用的一組：82.5 kg × 3 @8。 */
export function pastSetLabel(effort: Effort | undefined, s: { loadKg: number; reps: number; rpe: number; rir?: number | null; mrs?: boolean | null }): string {
  const kg = Math.round(s.loadKg * 100) / 100;
  return `${kg} kg × ${s.reps}　${effortLabel(effort, s)}`;
}
