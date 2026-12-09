"use client";

import { useSyncExternalStore } from "react";

/**
 * 離線讀取：每次成功讀到的 GET 資料都存在手機（localStorage），沒網路或網路太慢時改用上次的內容。
 * 登入／登出時一律清空，換人用同一支手機不會看到上一個人的資料。
 */
const PREFIX = "sl2c:";
const MAX_ENTRY_CHARS = 400_000;

interface Entry { t: number; d: unknown }

export function loadCached(url: string): Entry | null {
  try {
    const raw = window.localStorage.getItem(PREFIX + url);
    if (!raw) return null;
    const e = JSON.parse(raw) as Entry;
    return typeof e?.t === "number" ? e : null;
  } catch { return null; }
}

function evictOldest(count: number) {
  try {
    const rows: { k: string; t: number }[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (!k?.startsWith(PREFIX)) continue;
      let t = 0;
      try { t = (JSON.parse(window.localStorage.getItem(k) ?? "{}") as Entry).t ?? 0; } catch { /* 壞資料最先清 */ }
      rows.push({ k, t });
    }
    rows.sort((a, b) => a.t - b.t).slice(0, count).forEach((r) => window.localStorage.removeItem(r.k));
  } catch { /* ignore */ }
}

export function saveCached(url: string, data: unknown) {
  let raw: string;
  try { raw = JSON.stringify({ t: Date.now(), d: data } satisfies Entry); } catch { return; }
  if (raw.length > MAX_ENTRY_CHARS) return;
  for (let attempt = 0; attempt < 3; attempt++) {
    try { window.localStorage.setItem(PREFIX + url, raw); return; }
    catch { evictOldest(3); } // 空間滿了：丟掉最舊的幾筆再試
  }
}

export function clearOfflineCache() {
  try {
    const keys: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k?.startsWith(PREFIX) || k === WARM_KEY) keys.push(k);
    }
    keys.forEach((k) => window.localStorage.removeItem(k));
  } catch { /* ignore */ }
  setServed(null);
}

// ---- 目前畫面是不是用舊資料（給橫幅用） ----
const EVENT = "sl2-offline-state";
let servedAt: number | null = null;

function setServed(t: number | null) {
  if (servedAt === t) return;
  servedAt = t;
  window.dispatchEvent(new Event(EVENT));
}
/** 這次是用手機裡的舊資料回答的。 */
export const markServedFromCache = (t: number) => setServed(Math.min(servedAt ?? t, t));
/** 成功連上伺服器。 */
export const markLive = () => setServed(null);
export const servedFromCache = () => servedAt !== null;

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => { window.removeEventListener(EVENT, cb); window.removeEventListener("online", cb); window.removeEventListener("offline", cb); };
}

export interface ConnState { offline: boolean; staleAt: number | null }
let last: ConnState = { offline: false, staleAt: null };
function snap(): ConnState {
  const offline = typeof navigator !== "undefined" && navigator.onLine === false;
  if (last.offline !== offline || last.staleAt !== servedAt) last = { offline, staleAt: servedAt };
  return last;
}
const SERVER: ConnState = { offline: false, staleAt: null };
export function useConnection(): ConnState {
  return useSyncExternalStore(subscribe, snap, () => SERVER);
}

// ---- 有網路時，背景把各分頁先載一次，之後沒網路也打得開 ----
export const WARM_KEY = "sl2_warm_at";
const WARM_EVERY_MS = 12 * 3600_000;
const WARM_PAGES = ["/", "/student", "/student/checkin?edit=1", "/student/history", "/student/progress", "/student/settings"];

/** 用隱藏的 iframe 依序載入各分頁：頁面、程式與資料都會被 service worker／資料快取存下來。 */
const isOffline = () => typeof navigator !== "undefined" && navigator.onLine === false;

export async function warmOfflinePages(): Promise<void> {
  if (typeof window === "undefined" || window.self !== window.top) return; // 不要在 iframe 裡再開 iframe
  if (!("serviceWorker" in navigator) || isOffline()) return;
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  if (conn?.saveData) return;
  const lastAt = Number(window.localStorage.getItem(WARM_KEY) ?? 0);
  if (Date.now() - lastAt < WARM_EVERY_MS) return;
  try { await navigator.serviceWorker.ready; } catch { return; }
  for (const page of WARM_PAGES) {
    if (isOffline()) return;
    await new Promise<void>((resolve) => {
      const f = document.createElement("iframe");
      f.src = page;
      f.setAttribute("aria-hidden", "true");
      f.tabIndex = -1;
      f.style.cssText = "position:fixed;left:-9999px;top:0;width:390px;height:700px;border:0;opacity:0;pointer-events:none";
      const done = () => { f.remove(); resolve(); };
      f.addEventListener("load", () => setTimeout(done, 5000)); // 載入後再給 5 秒讓資料抓完
      setTimeout(done, 25000);
      document.body.appendChild(f);
    });
  }
  try { window.localStorage.setItem(WARM_KEY, String(Date.now())); } catch { /* ignore */ }
}
