import type { Database, Prescription, SetLog } from "@/lib/types";

/**
 * 一次呼叫內用的唯讀索引：把「依課找處方」「依處方找組」從每次全表掃描改成 Map 查詢。
 * 只在單次計算裡建、用完就丟（不快取），所以計算中途資料有改動也不會讀到舊的。
 * 每一桶都保留原本資料庫裡的先後順序，結果和 filter 完全一樣。不修改 db。
 */
export interface SetIndex {
  /** dayId → 這天的處方（資料庫順序） */
  rxByDay: Map<string, Prescription[]>;
  /** prescriptionId → 這個處方的組在 db.sets 裡的位置（遞增） */
  setPosByRx: Map<string, number[]>;
}

export function buildSetIndex(db: Pick<Database, "prescriptions" | "sets">): SetIndex {
  const rxByDay = new Map<string, Prescription[]>();
  for (const p of db.prescriptions) {
    const list = rxByDay.get(p.dayId);
    if (list) list.push(p); else rxByDay.set(p.dayId, [p]);
  }
  const setPosByRx = new Map<string, number[]>();
  const sets = db.sets;
  for (let i = 0; i < sets.length; i++) {
    const key = sets[i].prescriptionId;
    const list = setPosByRx.get(key);
    if (list) list.push(i); else setPosByRx.set(key, [i]);
  }
  return { rxByDay, setPosByRx };
}

/** 某個處方的所有組（資料庫順序，是新陣列）。 */
export function setsOfRx(db: Pick<Database, "sets">, idx: SetIndex, rxId: string): SetLog[] {
  const pos = idx.setPosByRx.get(rxId);
  return pos ? pos.map((i) => db.sets[i]) : [];
}

/** 一組處方 id（重複的只算一次）底下所有的組，依資料庫順序排（等同 db.sets.filter(s => ids.has(s.prescriptionId))）。 */
export function setsOfRxIds(db: Pick<Database, "sets">, idx: SetIndex, rxIds: Iterable<string>): SetLog[] {
  const seen = new Set<string>();
  const pos: number[] = [];
  for (const id of rxIds) {
    if (seen.has(id)) continue;
    seen.add(id);
    const p = idx.setPosByRx.get(id);
    if (p) for (const i of p) pos.push(i);
  }
  pos.sort((a, b) => a - b);
  return pos.map((i) => db.sets[i]);
}
