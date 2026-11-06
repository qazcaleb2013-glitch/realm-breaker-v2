import { formatKg } from "@/lib/labels";
import { isHalfStepRpe, readInteger, readNumber } from "@/lib/validate";

export interface SetFormValue {
  loadKg: number;
  reps: number;
  rpe: number;
  note: string;
  isWorkingSet: boolean;
  qualityOk: boolean | null;
}

/** 學生記組、改組共用的欄位檢查。回傳給畫面的句子，不帶英文狀態碼。 */
export function setFieldError(input: {
  setNo?: number | null;
  loadKg: number | null;
  reps: number | null;
  rpe: number | null;
  note: string;
  requireQuality: boolean;
  qualityOk: boolean | null;
  checkSetNo: boolean;
}): string | null {
  if (input.checkSetNo && (input.setNo == null || input.setNo < 1 || input.setNo > 20)) {
    return "組號不正確";
  }
  if (input.loadKg == null || input.loadKg <= 0 || input.loadKg > 500) {
    return "請填寫重量（大於 0、500 公斤以內）";
  }
  if (input.reps == null || !Number.isInteger(input.reps) || input.reps < 0 || input.reps > 50) {
    return "請填寫次數（0–50 的整數）";
  }
  if (input.rpe == null || !isHalfStepRpe(input.rpe)) {
    return "RPE 請用 0.5 級距，範圍 1–10";
  }
  if (input.note.length > 300) return "備註請少於 300 字";
  if (input.requireQuality && input.qualityOk == null) {
    return "3mrs 請標記這一組的動作品質";
  }
  return null;
}

export function parseSetForm(input: {
  load: string;
  reps: string;
  rpe: string;
  note: string;
  isWorkingSet: boolean;
  qualityOk: boolean | null;
  scheme: "standard" | "3mrs";
}): { ok: true; value: SetFormValue } | { ok: false; error: string } {
  const loadKg = readNumber(input.load);
  const reps = readInteger(input.reps);
  const rpe = readNumber(input.rpe);
  const note = input.note.trim();
  const qualityOk = input.scheme === "3mrs" ? input.qualityOk : null;
  const error = setFieldError({
    loadKg,
    reps,
    rpe,
    note,
    requireQuality: input.scheme === "3mrs",
    qualityOk,
    checkSetNo: false,
  });
  if (error || loadKg == null || reps == null || rpe == null) {
    return { ok: false, error: error ?? "請把這一組填完" };
  }
  return {
    ok: true,
    value: {
      loadKg,
      reps,
      rpe,
      note,
      isWorkingSet: input.isWorkingSet,
      qualityOk,
    },
  };
}

/** 超出教練建議區間時只提醒，不擋儲存（實際重量可以跟處方不同）。 */
export function loadRangeHint(loadKg: number, minKg: number, maxKg: number): string | null {
  if (!(maxKg > 0) || !Number.isFinite(loadKg) || loadKg <= 0) return null;
  if (loadKg < minKg) {
    return `低於教練建議 ${formatKg(minKg)}–${formatKg(maxKg)} kg，仍可依實際重量儲存。`;
  }
  if (loadKg > maxKg) {
    return `高於教練建議 ${formatKg(minKg)}–${formatKg(maxKg)} kg，仍可依實際重量儲存。`;
  }
  return null;
}
