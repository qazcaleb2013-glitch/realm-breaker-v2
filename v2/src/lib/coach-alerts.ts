"use client";

import { useSyncExternalStore } from "react";

/**
 * 教練端「新狀況」紅點：每位學員的提醒內容（flags）跟教練上次看過的不一樣，就算新的。
 * 看過的紀錄只存在這支手機（localStorage）。
 */
const KEY = "sl2_seen_alerts";
const EVENT = "sl2-seen-alerts";
type Seen = Record<string, string>;
const EMPTY: Seen = {};
let cache: { raw: string | null; value: Seen } = { raw: null, value: EMPTY };

function snapshot(): Seen {
  let raw: string | null = null;
  try { raw = window.localStorage.getItem(KEY); } catch { /* ignore */ }
  if (raw === cache.raw) return cache.value;
  let value = EMPTY;
  try { const o = raw ? JSON.parse(raw) : {}; if (o && typeof o === "object") value = o as Seen; } catch { /* ignore */ }
  cache = { raw, value };
  return value;
}
function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => { window.removeEventListener(EVENT, cb); window.removeEventListener("storage", cb); };
}
/** 現在存的「看過」紀錄（伺服器端回傳空的）。 */
export function readSeen(): Seen { return typeof window === "undefined" ? EMPTY : snapshot(); }

export function useSeenAlerts(): Seen {
  return useSyncExternalStore(subscribe, snapshot, () => EMPTY);
}

export interface AlertRow { id: string; flags: string[] }
export const alertSig = (r: AlertRow) => [...r.flags].sort().join("|");

/** 有提醒、而且內容跟上次看過的不同。 */
export function isUnseen(r: AlertRow, seen: Seen): boolean {
  return r.flags.length > 0 && seen[r.id] !== alertSig(r);
}

export function markAlertsSeen(rows: AlertRow[]) {
  const next: Seen = {};
  for (const r of rows) next[r.id] = alertSig(r);
  try { window.localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* ignore */ }
  window.dispatchEvent(new Event(EVENT));
}
