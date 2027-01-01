import { targetLabel } from "@/lib/effort";
import { backoffKg } from "@/lib/progression";
import type { Prescription, SetLog } from "@/lib/types";

export interface SetPlanRow {
  setNo: number;
  status: "done" | "current" | "todo";
  /** 重量顯示：已完成＝實際重量；待做＝區間／計畫重量／回拉估算；沒有就不編造 */
  loadLabel: string;
  reps: number;
  /** 已完成顯示實際次數，待做顯示目標次數 */
  repsLabel: string;
  effortLabel: string;
}

const fmtKg = (n: number) => String(Math.round(n * 100) / 100);

/**
 * 本動作計畫一覽：一次列出全部組，讓學員不用做完一組才看到下一組重量。
 * 資料只用現行處方：直排主項顯示重量區間（只有區間就顯示區間，不編造單一重量）；
 * Top set 第 1 組顯示區間，回拉組在 Top 做完後用實際重量 × 百分比算，
 * Top 還沒做就只寫「Top 的 N%」；輔助項沒設重量就寫自選。
 * 已完成組（正式組、依 setNo 對應）顯示實際重量打勾；當前組＝最小的未完成組號。
 */
export function buildSetPlan(
  rx: Prescription,
  sets: Pick<SetLog, "setNo" | "isWorking" | "loadKg" | "reps">[],
  coachStep?: number | null,
): SetPlanRow[] {
  const working = sets.filter((s) => s.isWorking);
  const byNo = new Map(working.map((s) => [s.setNo, s]));
  const total = Math.max(rx.sets, ...working.map((s) => s.setNo), 0);
  const isTop = rx.scheme === "topset" && rx.isMain;
  const hasRange = rx.isMain && rx.loadMaxKg > rx.loadMinKg;
  const topDone = byNo.get(1);
  const currentNo = Array.from({ length: total }, (_, i) => i + 1).find((n) => !byNo.has(n));

  return Array.from({ length: total }, (_, i) => {
    const setNo = i + 1;
    const doneSet = byNo.get(setNo);
    const isBackoff = isTop && setNo > 1;
    const reps = isTop && setNo === 1 ? rx.topSetReps ?? rx.reps : rx.reps;
    const effortLabel = isBackoff
      ? targetLabel(rx.effort, rx.backoffRpe ?? rx.targetRpe, rx.targetRir)
      : targetLabel(rx.effort, rx.targetRpe, rx.targetRir);

    let loadLabel: string;
    if (doneSet) loadLabel = `${fmtKg(doneSet.loadKg)} kg`;
    else if (isBackoff) {
      const pct = rx.backoffPct ?? 85;
      loadLabel = topDone
        ? `約 ${fmtKg(backoffKg(topDone.loadKg, pct, coachStep ?? undefined))} kg（Top 的 ${pct}%）`
        : `Top 的 ${pct}%`;
    } else if (hasRange) loadLabel = `${fmtKg(rx.loadMinKg)} 至 ${fmtKg(rx.loadMaxKg)} kg`;
    else if (rx.plannedKg > 0) loadLabel = `${fmtKg(rx.plannedKg)} kg`;
    else loadLabel = "自選重量";

    return {
      setNo,
      status: doneSet ? "done" : setNo === currentNo ? "current" : "todo",
      loadLabel,
      reps,
      repsLabel: doneSet ? `${doneSet.reps} 下` : `${reps} 下`,
      effortLabel,
    };
  });
}
