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

/** id → 那一筆（同 id 取第一筆，和 find 一致）。逐組查處方／課表前先建一次，不要每組掃整張表。 */
export function byId<T extends { id: string }>(rows: readonly T[]): Map<string, T> {
  const out = new Map<string, T>();
  for (const row of rows) if (!out.has(row.id)) out.set(row.id, row);
  return out;
}

/**
 * 逐位學員計算時用：回傳「只含這位學員的課、處方、組」的資料庫視圖，之後的篩選不用每次掃全部人的資料。
 * 只分一次組，順序和原本資料庫一樣；其他資料表原封不動。唯讀。
 */
export function perStudent(db: Database): (studentId: string) => Database {
  const group = <T extends { studentId: string }>(rows: readonly T[]) => {
    const out = new Map<string, T[]>();
    for (const row of rows) {
      const list = out.get(row.studentId);
      if (list) list.push(row); else out.set(row.studentId, [row]);
    }
    return out;
  };
  const days = group(db.days), rx = group(db.prescriptions), sets = group(db.sets);
  return (id) => ({ ...db, days: days.get(id) ?? [], prescriptions: rx.get(id) ?? [], sets: sets.get(id) ?? [] });
}
