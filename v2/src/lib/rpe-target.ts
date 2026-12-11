import type { Database, Prescription, SetLog } from "@/lib/types";

/**
 * RPE 系統共用的三個規則，教練端、學員端、所有分析都用這裡，避免同一位學員在不同頁面看到不同數字。
 */

/**
 * 這一組的目標 RPE。Top set 加回拉的動作：第一組正式組是 Top set，用目標 RPE；之後的正式組是回拉組，用回拉目標 RPE。
 * 用「第一組正式組」判斷，不用 setNo === 1，因為熱身組也會佔 setNo。
 */
export function targetRpeResolver(db: Pick<Database, "sets">) {
  const firstWorking = new Map<string, number>();
  for (const s of db.sets) {
    if (!s.isWorking) continue;
    const cur = firstWorking.get(s.prescriptionId);
    if (cur === undefined || s.setNo < cur) firstWorking.set(s.prescriptionId, s.setNo);
  }
  return (rx: Prescription, s: Pick<SetLog, "prescriptionId" | "setNo">): number =>
    rx.scheme === "topset" && s.setNo !== firstWorking.get(rx.id) ? rx.backoffRpe ?? rx.targetRpe : rx.targetRpe;
}

/** 一組算在哪一天：用那堂課的課表日期，不用按下記錄的時間（補登、過午夜才記、離線晚點補送都算回那一天）。 */
export function setDateResolver(db: Pick<Database, "days" | "prescriptions">) {
  const dayDate = new Map((db.days ?? []).map((d) => [d.id, d.date]));
  const rxDay = new Map((db.prescriptions ?? []).map((p) => [p.id, p.dayId]));
  return (s: Pick<SetLog, "prescriptionId" | "at">): string => dayDate.get(rxDay.get(s.prescriptionId) ?? "") ?? s.at.slice(0, 10);
}

/**
 * 這組的 RPE 能不能拿來分析：學員自己點的才算。沿用預設的（同上一組、回拉組照課表、沒動過的預設值）不算，
 * 否則 RPE 會被目標值灌水，看起來很準、每組都不會變累。舊資料沒有標記，當成學員自己點的。
 */
export const rpeIsPicked = (s: Pick<SetLog, "rpeSource">): boolean => s.rpeSource !== "default";

/**
 * 「這組 RPE 比目標高多少」，教練總覽、週報、學員總覽、準確度全部用這一個。
 * 只算主項、RPE 制、正式組、不是替代動作、學員自己點的 RPE；不算的回傳 null。
 */
export function rpeGapResolver(db: Pick<Database, "sets">) {
  const target = targetRpeResolver(db);
  return (rx: Prescription | undefined, s: SetLog): number | null => {
    if (!rx || !rx.isMain || (rx.effort ?? "rpe") !== "rpe") return null;
    if (!s.isWorking || s.substitute || !rpeIsPicked(s) || !(s.rpe > 0)) return null;
    const t = target(rx, s);
    return t > 0 ? s.rpe - t : null;
  };
}
