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
    return `補登位置需在第 1–${mine.length + 1} 組`;
  }
  mine.splice(insertAt - 1, 0, set);
  mine.forEach((s, i) => { s.setNo = i + 1; });
  db.sets.push(set);
  for (const v of db.videos) {
    if (v.prescriptionId === set.prescriptionId && v.setNo != null && v.setNo >= insertAt) v.setNo += 1;
  }
  return null;
}

/** 讀 body 的 insertAtSetNo：沒給回 null（一般往後加），給了但不合法回 NaN 交給 insertSetAt 擋。 */
export function readInsertAt(body: Record<string, unknown> | null): number | null {
  const v = body?.insertAtSetNo;
  if (v === undefined || v === null) return null;
  return typeof v === "number" ? v : NaN;
}
