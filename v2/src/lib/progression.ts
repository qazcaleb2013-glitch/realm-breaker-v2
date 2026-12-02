import { liftOf, type Lift } from "@/lib/analytics";

/**
 * 週期推進規則（只在「複製上一週」時套用，之後每週都能在排課頁再改）。
 * 重量以第 1 週的基準課表為起點：第 w 週 = 基準 + 每週加重 × (w − 1)，減載週再乘上減載比例。
 */
export interface Progression {
  /** 主項每週加重（kg）：蹲、臥、硬分開設定 */
  stepKg: Record<Lift, number>;
  /** 每幾週減載一次；0 = 不減載 */
  deloadEvery: number;
  /** 減載週的重量比例，例如 90 = 九折 */
  deloadPct: number;
  /** 從第幾週起，輔助項多加 1 組；0 = 不加 */
  accessoryExtraSetFromWeek: number;
}

export const DEFAULT_PROGRESSION: Progression = {
  stepKg: { squat: 2.5, bench: 1.25, deadlift: 2.5 },
  deloadEvery: 4,
  deloadPct: 90,
  accessoryExtraSetFromWeek: 5,
};

const PLATE = 1.25;
const roundPlate = (kg: number) => Math.round(kg / PLATE) * PLATE;

export function isDeloadWeek(weekNo: number, p: Progression): boolean {
  return p.deloadEvery > 0 && weekNo > 1 && weekNo % p.deloadEvery === 0;
}

/** 主項：依動作名稱判斷是蹲／臥／硬，變化式與輔助項不加重。 */
export function stepFor(exercise: string, isMain: boolean, p: Progression): number {
  if (!isMain) return 0;
  const lift = liftOf(exercise);
  return lift ? p.stepKg[lift] : 0;
}

/** 第 weekNo 週的重量（基準是第 1 週的建議重量）。 */
export function progressLoad(baseKg: number, weekNo: number, stepKg: number, p: Progression): number {
  const raw = baseKg + stepKg * (weekNo - 1);
  const adjusted = isDeloadWeek(weekNo, p) ? raw * (p.deloadPct / 100) : raw;
  return roundPlate(Math.max(0, adjusted));
}

/** 第 weekNo 週的組數。 */
export function progressSets(baseSets: number, weekNo: number, isMain: boolean, p: Progression): number {
  if (isMain || p.accessoryExtraSetFromWeek <= 0) return baseSets;
  return weekNo >= p.accessoryExtraSetFromWeek ? baseSets + 1 : baseSets;
}
