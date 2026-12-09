import type { Database, Prescription, SetLog } from "@/lib/types";

export interface PrEvent { id: string; studentId: string; setId: string; exercise: string; reps: number; kg: number; prevKg: number; at: string }

/**
 * 訓練中的新紀錄：主項正式組（不含替代動作），重量超過以前「次數 ≥ 這組次數」做過的最重一組。
 * 第一次做這個動作不算（沒有比較對象）。只做慶祝與通知教練，不改 PR 表。
 */
export function trainingPr(db: Database, set: SetLog, rx: Prescription): Omit<PrEvent, "id" | "at"> | null {
  if (!rx.isMain || !set.isWorking || set.substitute || !(set.loadKg > 0) || set.reps > 10) return null;
  const rxIds = new Set(db.prescriptions.filter((p) => p.studentId === set.studentId && p.exercise === rx.exercise).map((p) => p.id));
  const prior = db.sets.filter((s) => s.id !== set.id && rxIds.has(s.prescriptionId) && s.isWorking && !s.substitute && s.reps >= set.reps && s.at < set.at);
  if (!prior.length) return null;
  const prevKg = Math.max(...prior.map((s) => s.loadKg));
  return set.loadKg > prevKg ? { studentId: set.studentId, setId: set.id, exercise: rx.exercise, reps: set.reps, kg: set.loadKg, prevKg } : null;
}
