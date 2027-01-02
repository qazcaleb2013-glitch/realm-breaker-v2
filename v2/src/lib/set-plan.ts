import {
  computeBackoffWeight,
  formatKgValue,
  formatStudentEffort,
  isTopSetRx,
} from "@/lib/student-prescription";
import type { Prescription, SetLog } from "@/lib/types";

export interface SetPlanRow {
  setNo: number;
  /** 頂組＋回拉組時標示「頂組」或「回拉 1」「回拉 2」等 */
  roleLabel: string | null;
  status: "done" | "current" | "todo";
  /** 重量顯示：已完成＝實際重量；待做＝區間／計畫重量／回拉估算；沒有就不編造 */
  loadLabel: string;
  reps: number;
  /** 已完成顯示實際次數，待做顯示目標次數 */
  repsLabel: string;
  effortLabel: string;
}

/**
 * 本動作計畫一覽：一次列出全部組，讓學員不用做完一組才看到下一組重量。
 * 資料只用現行處方：直排主項顯示重量區間；
 * 頂組第 1 組顯示頂組重量區間，回拉組在頂組做完後依實際頂組重量計算，
 * 頂組尚未記錄時依頂組重量區間估算（均採用合理槓片級距）；輔助項沒設重量就寫自選。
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
  const isTop = isTopSetRx(rx);
  const hasRange = rx.isMain && rx.loadMaxKg > rx.loadMinKg;
  const topDone = byNo.get(1);
  const currentNo = Array.from({ length: total }, (_, i) => i + 1).find((n) => !byNo.has(n));
  const backoffInfo = isTop ? computeBackoffWeight(rx, topDone?.loadKg ?? null, coachStep) : null;

  return Array.from({ length: total }, (_, i) => {
    const setNo = i + 1;
    const doneSet = byNo.get(setNo);
    const isBackoff = isTop && setNo > 1;
    const roleLabel = isTop ? (setNo === 1 ? "頂組" : `回拉 ${setNo - 1}`) : null;
    const reps = isTop && setNo === 1 ? rx.topSetReps ?? rx.reps : rx.reps;
    const effortLabel = isBackoff
      ? formatStudentEffort(rx.effort, rx.backoffRpe ?? rx.targetRpe, rx.targetRir, "full")
      : formatStudentEffort(rx.effort, rx.targetRpe, rx.targetRir, "full");

    let loadLabel: string;
    if (doneSet) loadLabel = `${formatKgValue(doneSet.loadKg)} kg`;
    else if (isBackoff && backoffInfo) {
      loadLabel = backoffInfo.loadText;
    } else if (hasRange) loadLabel = `${formatKgValue(rx.loadMinKg)} 至 ${formatKgValue(rx.loadMaxKg)} kg`;
    else if (rx.plannedKg > 0) loadLabel = `${formatKgValue(rx.plannedKg)} kg`;
    else loadLabel = "自選重量";

    return {
      setNo,
      roleLabel,
      status: doneSet ? "done" : setNo === currentNo ? "current" : "todo",
      loadLabel,
      reps,
      repsLabel: doneSet ? `${doneSet.reps} 下` : `${reps} 下`,
      effortLabel,
    };
  });
}
