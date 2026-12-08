"use client";

import { useSyncExternalStore } from "react";
import { applyPrefs, parsePrefs, PREFS_KEY, type UiPrefs } from "@/lib/ui-prefs";

/** 外觀設定的共用狀態（存在這支手機），設定頁與頂部的深淺切換共用。 */
const EVENT = "sl2-ui-prefs";
let cached: { raw: string | null; value: UiPrefs } | null = null;
function snapshot(): UiPrefs {
  let raw: string | null = null;
  try { raw = window.localStorage.getItem(PREFS_KEY); } catch { /* 無法讀取就用預設 */ }
  if (!cached || cached.raw !== raw) cached = { raw, value: parsePrefs(raw) };
  return cached.value;
}
function subscribe(cb: () => void) {
  const mq = window.matchMedia("(prefers-color-scheme: dark)");
  window.addEventListener(EVENT, cb);
  mq.addEventListener("change", cb);
  return () => { window.removeEventListener(EVENT, cb); mq.removeEventListener("change", cb); };
}

export function usePrefs(): [UiPrefs | null, (patch: Partial<UiPrefs>) => void] {
  const prefs = useSyncExternalStore(subscribe, snapshot, () => null);
  function update(patch: Partial<UiPrefs>) {
    const next = { ...snapshot(), ...patch };
    try { window.localStorage.setItem(PREFS_KEY, JSON.stringify(next)); } catch { /* 無法儲存就只套用這次 */ }
    applyPrefs(next);
    window.dispatchEvent(new Event(EVENT));
  }
  return [prefs, update];
}
