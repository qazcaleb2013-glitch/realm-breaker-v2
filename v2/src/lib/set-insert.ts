import type { Database, SetLog } from "@/lib/types";

/**
 * 補登插入一組：把新組插到指定組號位置，後面組號自動遞補重排（1..n 連續）。
 * 誤刪第 1 組後補登就是 insertAt=1；影片綁的組號跟著被擠後的組一起 +1，不會指錯組。
 * 回傳錯誤訊息或 null（成功）。
 */
export function insertSetAt(db: Database, set: SetLog, insertAt: number): string | null {
  const mine = db.sets
    .filter((s) => s.prescriptionId === set.prescriptionId)
    .sort((a, b) => a.setNo - b.setNo || a.at.localeCompare(b.at));
  if (!Number.isInteger(insertAt) || insertAt < 1 || insertAt > mine.length + 1) {
    return `補登位置需在第 1 至 ${mine.length + 1} 組`;
  }
  mine.splice(insertAt - 1, 0, set);
  mine.forEach((s, i) => { s.setNo = i + 1; });
  db.sets.push(set);
  for (const v of db.videos) {
    if (v.prescriptionId === set.prescriptionId && v.setNo != null && v.setNo >= insertAt) v.setNo += 1;
  }
  return null;
}

/**
 * 找出已記錄組號中缺少的號碼（由 1 到目前最大組號）。
 * 例如誤刪第 1 組後只剩 [2, 3]，回傳 [1]，學生端可直接提示補登。
 * 重複、非正整數的舊資料不算缺口，避免畫面誤報。
 */
export function missingSetNos(setNos: readonly number[]): number[] {
  const present = new Set(setNos.filter((n) => Number.isInteger(n) && n > 0));
  if (present.size === 0) return [];
  const max = Math.max(...present);
  return Array.from({ length: max }, (_, i) => i + 1).filter((n) => !present.has(n));
}

/** 讀 body 的 insertAtSetNo：沒給回 null（一般往後加），給了但不合法回 NaN 交給 insertSetAt 擋。 */
export function readInsertAt(body: Record<string, unknown> | null): number | null {
  const v = body?.insertAtSetNo;
  if (v === undefined || v === null) return null;
  return typeof v === "number" ? v : NaN;
}
