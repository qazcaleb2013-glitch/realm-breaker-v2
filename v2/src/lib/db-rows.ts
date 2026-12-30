import type { Database } from "@/lib/types";

/**
 * 整份資料庫 ↔ 資料列。純函式，不碰資料庫。
 *
 * 每個頂層欄位（users、sets…）是一個 collection：
 * - 陣列且每一筆都有字串 id：一筆一列（key = id），另有一列 ARRAY_KEY 表示「這是陣列」（空陣列也留得住）。
 * - 其他值（布林、物件、沒有 id 的陣列）：整個存成一列（key = WHOLE_KEY）。
 * pos 只決定陣列裡的先後順序；插入、刪除、搬動時盡量只改到動過的那幾列。
 * data 是 JSON.stringify 的原文，存進 json 欄位不會被改寫，所以可以直接比字串找出改過的列。
 */
export const WHOLE_KEY = "";
export const ARRAY_KEY = "\u0001[]";

export interface Row { collection: string; key: string; pos: number; data: string }
export interface Change extends Row { deleted: boolean }
export interface Entry { pos: number; data: string; value: unknown }
export type RowIndex = Map<string, Map<string, Entry>>;

/** 目前程式假設一定存在的陣列。 */
const REQUIRED = [
  "users", "coaches", "students", "days", "prescriptions", "sets",
  "adjustments", "readiness", "threads", "cycles", "videos",
] as const;

/** 陣列每一筆的 key；有任何一筆沒有字串 id 就回 null（整個陣列存成一列）。重複的 id 用第幾次出現區分。 */
export function itemKeys(list: unknown[]): string[] | null {
  const seen = new Map<string, number>();
  const keys: string[] = [];
  for (const item of list) {
    if (item === null || typeof item !== "object" || Array.isArray(item)) return null;
    const id = (item as { id?: unknown }).id;
    if (typeof id !== "string" || id === "" || id.includes("\u0001") || id.includes("\u0000")) return null;
    const n = seen.get(id) ?? 0;
    seen.set(id, n + 1);
    keys.push(n === 0 ? id : `${id}\u0001${n}`);
  }
  return keys;
}

/** 最長遞增子序列：回傳要保留原 pos 的索引。 */
function keepers(pos: (number | undefined)[]): Set<number> {
  const tails: number[] = []; // tails[len-1] = 該長度最小結尾的索引
  const prev = new Array<number>(pos.length).fill(-1);
  for (let i = 0; i < pos.length; i++) {
    const p = pos[i];
    if (p === undefined) continue;
    let lo = 0, hi = tails.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if ((pos[tails[mid]] as number) < p) lo = mid + 1; else hi = mid;
    }
    if (lo > 0) prev[i] = tails[lo - 1];
    tails[lo] = i;
  }
  const out = new Set<number>();
  for (let i = tails.length ? tails[tails.length - 1] : -1; i >= 0; i = prev[i]) out.add(i);
  return out;
}

const MIN_GAP = 1e-6;

/** 依新順序排出嚴格遞增的 pos，沒動到相對順序的列保留原值。空隙不夠時整批重新編號。 */
export function positions(keys: string[], old: Map<string, Entry> | undefined): number[] {
  const had = keys.map((k) => old?.get(k)?.pos);
  const keep = keepers(had);
  const out = new Array<number>(keys.length);
  let i = 0;
  let left: number | undefined;
  while (i < keys.length) {
    if (keep.has(i)) { left = out[i] = had[i] as number; i++; continue; }
    let j = i;
    while (j < keys.length && !keep.has(j)) j++;
    const right = j < keys.length ? (had[j] as number) : undefined;
    const n = j - i;
    let start: number, step: number;
    if (right === undefined) { start = (left ?? 0) + 1; step = 1; }
    else if (left === undefined) { start = right - n; step = 1; }
    else { step = (right - left) / (n + 1); start = left + step; }
    if (step < MIN_GAP) return keys.map((_, k) => k + 1);
    for (let k = 0; k < n; k++) out[i + k] = start + step * k;
    left = out[j - 1];
    i = j;
  }
  return out;
}

/** 新的整份資料和手上的索引比起來，要寫哪些列。 */
export function diffRows(index: RowIndex, db: Database): { changes: Change[]; values: unknown[] } {
  const changes: Change[] = [];
  const values: unknown[] = [];
  const record = db as unknown as Record<string, unknown>;
  const names = new Set([...index.keys(), ...Object.keys(record)]);
  for (const collection of names) {
    const old = index.get(collection);
    const value = record[collection];
    const text = value === undefined ? undefined : JSON.stringify(value);
    const live = new Set<string>();
    const put = (key: string, pos: number, data: string, v: unknown) => {
      live.add(key);
      const had = old?.get(key);
      if (had && had.pos === pos && had.data === data) return;
      changes.push({ collection, key, pos, data, deleted: false });
      values.push(v);
    };
    if (text !== undefined) {
      const keys = Array.isArray(value) ? itemKeys(value) : null;
      if (keys) {
        put(ARRAY_KEY, 0, "null", null);
        const list = value as unknown[];
        const pos = positions(keys, old);
        for (let i = 0; i < keys.length; i++) put(keys[i], pos[i], JSON.stringify(list[i]), list[i]);
      } else put(WHOLE_KEY, 0, text, value);
    }
    if (old) for (const [key, entry] of old) if (!live.has(key)) {
      changes.push({ collection, key, pos: entry.pos, data: "null", deleted: true });
      values.push(null);
    }
  }
  return { changes, values };
}

/** 把變更套到索引上（回傳新的索引，原本的不動）。values 沒給就從 data 解析。 */
export function applyChanges(index: RowIndex, changes: Change[], values?: unknown[]): { index: RowIndex; touched: Set<string> } {
  const next: RowIndex = new Map(index);
  const touched = new Set<string>();
  changes.forEach((c, i) => {
    let map = next.get(c.collection);
    if (!touched.has(c.collection)) {
      map = new Map(map);
      next.set(c.collection, map);
      touched.add(c.collection);
    }
    if (c.deleted) map!.delete(c.key);
    else map!.set(c.key, { pos: c.pos, data: c.data, value: values ? values[i] : (JSON.parse(c.data) as unknown) });
  });
  for (const name of touched) if (next.get(name)!.size === 0) next.delete(name);
  return { index: next, touched };
}

/** 從索引組回整份資料。給了 prev 就只重組 touched 的欄位，其他沿用同一個陣列。 */
export function assemble(index: RowIndex, prev?: Database, touched?: Set<string>): Database {
  const out: Record<string, unknown> = prev && touched ? { ...(prev as unknown as Record<string, unknown>) } : {};
  for (const name of prev && touched ? touched : index.keys()) {
    const map = index.get(name);
    if (!map) { delete out[name]; continue; }
    const whole = map.get(WHOLE_KEY);
    if (whole) { out[name] = whole.value; continue; }
    const items: Entry[] = [];
    for (const [key, entry] of map) if (key !== ARRAY_KEY) items.push(entry);
    items.sort((a, b) => a.pos - b.pos);
    out[name] = items.map((e) => e.value);
  }
  for (const name of REQUIRED) if (!Array.isArray(out[name])) out[name] = [];
  return out as unknown as Database;
}
