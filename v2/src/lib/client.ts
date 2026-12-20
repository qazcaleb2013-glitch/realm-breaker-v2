"use client";

import { clearOfflineCache, loadCached, markLive, markServedFromCache, saveCached } from "@/lib/offline-cache";

export class ApiError extends Error {
  constructor(message: string, public status: number, public details: string[] = []) { super(message); }
}

const NO_CACHE = /^\/api\/auth\//;
/** 手機裡有舊資料時，伺服器超過這麼久沒回應就先用舊資料。 */
const SLOW_MS = 6000;

/** 呼叫 API。401 一律導回登入頁。GET 成功會存在手機；沒網路或太慢時改用上次的內容。 */
export async function api<T>(url: string, init?: { method?: string; body?: unknown; timeoutMs?: number }): Promise<T> {
  const method = init?.method ?? (init?.body ? "POST" : "GET");
  const isGet = method === "GET" && !NO_CACHE.test(url);
  const cached = isGet ? loadCached(url) : null;
  if (cached && typeof navigator !== "undefined" && navigator.onLine === false) {
    markServedFromCache(cached.t);
    return cached.d as T;
  }
  // 有舊資料可用時 6 秒沒回應就改用舊資料；寫入類請求可自己指定逾時（訊號很差時不要一直轉圈）
  const limit = init?.timeoutMs ?? (cached ? SLOW_MS : 0);
  const ctl = limit ? new AbortController() : null;
  const timer = ctl ? setTimeout(() => ctl.abort(), limit) : null;
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers: init?.body ? { "content-type": "application/json" } : undefined,
      body: init?.body ? JSON.stringify(init.body) : undefined,
      cache: "no-store",
      signal: ctl?.signal,
    });
  } catch (e) {
    if (cached) { markServedFromCache(cached.t); return cached.d as T; }
    throw e;
  } finally {
    if (timer) clearTimeout(timer);
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && typeof window !== "undefined" && window.location.pathname !== "/") {
    window.location.href = "/";
  }
  if (!res.ok) throw new ApiError(data.error ?? "發生錯誤", res.status, data.errors ?? []);
  if (isGet) { saveCached(url, data); markLive(); }
  // 換人（登入）或登出：清掉手機裡上一個人的快取資料
  if (url === "/api/auth/login" || url === "/api/auth/logout") clearOfflineCache();
  return data as T;
}

export const kg = (n: number) => `${Math.round(n * 100) / 100}`;

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

/**
 * 讀取遠端資料。key 改變（例如換學員）時，舊資料立刻視為無效，
 * 避免畫面短暫顯示 A 學員的資料卻拿來送給 B 學員。
 * fetcher 的內容必須完全由 key 決定。
 */
/**
 * 讀過的資料留在記憶體：切回同一頁時先顯示上次的內容（不用等「讀取中」），背景再更新。
 * 用 fetcher 原始碼 + key 當快取鍵，避免不同頁面剛好用到同一個 key。
 * 另外也存一份在手機（和離線快取放一起，登入登出會清掉）：重開 App 後第一次切到某個分頁，
 * 也能立刻顯示上次的內容，背景再換成最新的。
 */
const remoteCache = new Map<string, unknown>();
const PERSIST_MAX_CHARS = 150_000;

function hashKey(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36) + s.length.toString(36);
}
/** 存在手機的資料綁這一版程式：部署新版後不會讀到舊版存的、格式不同的資料（舊版會讓新畫面當掉）。 */
const BUILD_ID = process.env.NEXT_PUBLIC_BUILD_ID ?? "dev";
const persistKey = (ck: string) => `rk:${BUILD_ID}:${hashKey(ck)}`;

function readPersisted(ck: string): unknown {
  const e = loadCached(persistKey(ck));
  if (!e) return null;
  remoteCache.set(ck, e.d);
  return e.d;
}
function persist(ck: string, data: unknown) {
  try {
    if (JSON.stringify(data).length > PERSIST_MAX_CHARS) return;
  } catch { return; }
  saveCached(persistKey(ck), data);
}

const noopSubscribe = () => () => undefined;

/** 發出這個事件，畫面上所有 useRemote 讀的資料都會重新抓。 */
export const REFRESH_EVENT = "sl2-refresh";
export function refreshAll() { window.dispatchEvent(new Event(REFRESH_EVENT)); }

export function useRemote<T>(fetcher: () => Promise<T>, key: string) {
  const ck = `${fetcher.toString()}|${key}`;
  const [state, setState] = useState<{ key: string; data: T | null; error: string }>({ key: "", data: null, error: "" });
  const [version, setVersion] = useState(0);
  // 伺服器輸出與第一次畫面（hydration）一律不讀手機快取，避免兩邊不一致
  const isClient = useSyncExternalStore(noopSubscribe, () => true, () => false);
  const ref = useRef(fetcher);
  useEffect(() => { ref.current = fetcher; });
  // 下拉重新整理、或背景補送完資料：所有正在顯示的資料都重抓一次
  useEffect(() => {
    const again = () => setVersion((v) => v + 1);
    window.addEventListener(REFRESH_EVENT, again);
    return () => window.removeEventListener(REFRESH_EVENT, again);
  }, []);
  useEffect(() => {
    let alive = true;
    ref.current().then(
      (data) => { remoteCache.set(ck, data); persist(ck, data); if (alive) setState({ key: ck, data, error: "" }); },
      (e) => { if (alive) setState({ key: ck, data: null, error: e instanceof Error ? e.message : "讀取失敗" }); },
    );
    return () => { alive = false; };
  }, [ck, version]);
  const fresh = state.key === ck;
  const cached = ((remoteCache.has(ck) ? remoteCache.get(ck) : isClient ? readPersisted(ck) : null) as T | undefined) ?? null;
  return { data: fresh ? state.data ?? cached : cached, error: fresh ? state.error : "", reload: () => setVersion((v) => v + 1) };
}
