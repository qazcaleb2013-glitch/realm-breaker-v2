import { findDef, libraryFor } from "@/lib/exercise-library";
import type { Database } from "@/lib/types";
import { byId } from "@/lib/set-index";

/** 1～10RM 全部都統計、都存得下來；畫面預設只顯示 SHOWN_REPS，其餘按「顯示全部」。 */
export const RM_REPS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;
export const SHOWN_REPS: readonly number[] = [1, 3, 5, 8, 10];
export type RmReps = (typeof RM_REPS)[number];

export interface RmCell {
  kg: number;
  date: string;
  /** auto = 由訓練紀錄統計；manual = 學員／教練手動填的（覆蓋自動值） */
  source: "auto" | "manual";
  /** 手動紀錄的 id（可以刪除，刪除後回到自動統計） */
  recordId?: string;
  /** 手動覆蓋時，原本自動統計的值（讓人看得出差異） */
  autoKg?: number;
}
export interface ExerciseRecords { exercise: string; rms: Record<RmReps, RmCell | null> }

/**
 * 各動作的 PR 與 1～10RM。
 * 自動：勾了「測試組」的正式組裡，「次數 ≥ n」且最重的一組（做 6 下的重量也算 5RM）。熱身與訓練組不算。
 * 手動：學員或教練填的，同一動作同一次數會覆蓋自動值。
 * 納入：動作庫裡有的動作（包含不計入主項穩態的 RDL、直腿，各自獨立）、課表標主項的動作、以及有手動紀錄的動作。
 */
export function studentRecords(db: Database, studentId: string): ExerciseRecords[] {
  const lib = libraryFor(db, studentId);
  const auto = new Map<string, Map<number, { kg: number; date: string }>>();
  const rxById = byId(db.prescriptions);
  for (const s of db.sets) {
    // 只有勾了「測試組」的正式組才計入最佳紀錄；訓練中的組不算
    if (s.studentId !== studentId || !s.isWorking || s.isTest !== true || !(s.loadKg > 0) || !(s.reps >= 1) || s.substitute) continue;
    const rx = rxById.get(s.prescriptionId);
    if (!rx || !(rx.isMain || findDef(lib, rx.exercise))) continue;
    const per = auto.get(rx.exercise) ?? new Map<number, { kg: number; date: string }>();
    const date = s.at.slice(0, 10);
    for (const n of RM_REPS) {
      if (s.reps < n) continue;
      const cur = per.get(n);
      if (!cur || s.loadKg > cur.kg || (s.loadKg === cur.kg && date < cur.date)) per.set(n, { kg: s.loadKg, date });
    }
    auto.set(rx.exercise, per);
  }
  const manual = (db.repRecords ?? []).filter((r) => r.studentId === studentId);
  const names = new Set([...auto.keys(), ...manual.map((r) => r.exercise)]);
  return [...names].map((exercise): ExerciseRecords => {
    const rms = {} as Record<RmReps, RmCell | null>;
    for (const n of RM_REPS) {
      const a = auto.get(exercise)?.get(n);
      const m = manual.find((r) => r.exercise === exercise && r.reps === n);
      rms[n] = m ? { kg: m.kg, date: m.date, source: "manual", recordId: m.id, autoKg: a?.kg }
        : a ? { kg: a.kg, date: a.date, source: "auto" } : null;
    }
    return { exercise, rms };
  }).sort((x, y) => x.exercise.localeCompare(y.exercise, "zh-Hant"));
}
