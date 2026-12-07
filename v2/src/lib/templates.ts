import { addDays } from "@/lib/dates";
import type { PlanDayInput, PlanItemInput } from "@/lib/plan";

/** 課表範本。只帶「建議重量」，不帶學員實際重量。 */
export const TEMPLATES = [{ id: "realm-w1", name: "REALM BREAKER 12 週 · Week 1（高容量耐受週期）" }] as const;

type Base = Omit<PlanItemInput, "exercise" | "isMain" | "sets" | "reps" | "targetRpe" | "loadMinKg" | "loadMaxKg" | "plannedKg" | "effort">;
const base: Base = { volumeMode: "anchored", maxExtraSets: 0, note: "", scheme: "straight" };

/** 主項：有建議重量區間 */
const main = (exercise: string, sets: number, reps: number, rpe: number, lo: number, hi: number, note = ""): PlanItemInput =>
  ({ ...base, exercise, isMain: true, sets, reps, targetRpe: rpe, effort: "rpe", loadMinKg: lo, loadMaxKg: hi, plannedKg: (lo + hi) / 2, note });
/** Top set ＋ 回拉：第 1 組 Top set，其餘為 Top 重量 × 百分比 */
const top = (exercise: string, topReps: number, topRpe: number, lo: number, hi: number, backSets: number, backReps: number, pct: number, backRpe: number): PlanItemInput =>
  ({ ...base, exercise, isMain: true, sets: 1 + backSets, reps: backReps, targetRpe: topRpe, effort: "rpe", loadMinKg: lo, loadMaxKg: hi, plannedKg: (lo + hi) / 2,
    scheme: "topset", topSetReps: topReps, backoffPct: pct, backoffRpe: backRpe });
/** 輔助項：不設重量，只記錄 */
const acc = (exercise: string, sets: number, reps: number, rpe: number, note = ""): PlanItemInput =>
  ({ ...base, volumeMode: "capacity", exercise, isMain: false, sets, reps, targetRpe: rpe, effort: "rpe", loadMinKg: 0, loadMaxKg: 0, plannedKg: 0, note });
/** 輔助項：做到技術力竭（MRS） */
const mrs = (exercise: string, sets: number, reps: number, note = ""): PlanItemInput =>
  ({ ...base, exercise, isMain: false, sets, reps, targetRpe: 10, effort: "mrs", loadMinKg: 0, loadMaxKg: 0, plannedKg: 0, note });

/** week 是這週的週一；D1～D5 = 週一～週五 */
export function templateDays(id: string, week: string): PlanDayInput[] | null {
  if (id !== "realm-w1") return null;
  const day = (offset: number, title: string, items: PlanItemInput[]): PlanDayInput => ({ date: addDays(week, offset), title, isD2: false, items });
  return [
    day(0, "DAY 1", [
      main("高槓深蹲", 3, 10, 5, 150, 160), main("RDL", 3, 10, 5, 170, 170),
      acc("單臂啞鈴划船", 3, 12, 6), acc("單腿腿推", 3, 12, 6), acc("寬距cable划船", 3, 12, 6),
      mrs("腿屈伸", 3, 20), mrs("啞鈴錘式彎舉", 3, 20),
    ]),
    day(1, "DAY 2", [
      main("窄距臥推", 3, 10, 5, 80, 90), acc("站姿肩推", 3, 8, 6), acc("DIP", 3, 12, 6, "自重"),
      mrs("Cable臂屈伸", 3, 20, "建議 35-30-25"), mrs("啞鈴側平舉", 3, 20, "建議 10"),
    ]),
    day(2, "DAY 3", [
      top("高槓深蹲", 10, 6, 180, 190, 3, 10, 70, 5), acc("Ssb槓單腿蹲", 3, 10, 6),
      acc("對握引體", 3, 12, 6), acc("單腿羅馬椅", 3, 12, 6), acc("寬距下拉", 3, 15, 6),
      mrs("腿繩肌彎舉", 3, 20), mrs("直臂下壓", 3, 20), mrs("啞鈴二頭彎舉", 3, 20),
    ]),
    day(3, "DAY 4", [
      top("窄距臥推", 8, 6, 100, 105, 4, 10, 85, 6), acc("DIP", 3, 12, 6, "自重"), acc("啞鈴平板臥推", 3, 12, 6),
      acc("負重平板支撐", 3, 40, 6, "40 秒"), mrs("啞鈴側平舉", 3, 20), mrs("Cable三頭下壓", 3, 20),
    ]),
    day(4, "DAY 5", [
      top("Ssb槓深蹲", 8, 5.5, 160, 170, 3, 10, 90, 5.5), top("傳統硬舉", 6, 6, 180, 190, 3, 6, 80, 6),
      main("無腿臥推", 3, 6, 6, 110, 115), acc("羅馬椅", 3, 12, 6), acc("引體向上", 3, 12, 6),
    ]),
  ];
}
