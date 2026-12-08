"use client";

import { clearOfflineCache, loadCached, markLive, markServedFromCache, saveCached } from "@/lib/offline-cache";

export class ApiError extends Error {
  constructor(message: string, public status: number, public details: string[] = []) { super(message); }
}

const NO_CACHE = /^\/api\/auth\//;
/** 手機裡有舊資料時，伺服器超過這麼久沒回應就先用舊資料。 */
const SLOW_MS = 6000;

/** 呼叫 API。401 一律導回登入頁。GET 成功會存在手機；沒網路或太慢時改用上次的內容。 */
export async function api<T>(url: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const method = init?.method ?? (init?.body ? "POST" : "GET");
  const isGet = method === "GET" && !NO_CACHE.test(url);
  const cached = isGet ? loadCached(url) : null;
  if (cached && typeof navigator !== "undefined" && navigator.onLine === false) {
    markServedFromCache(cached.t);
    return cached.d as T;
  }
  const ctl = cached ? new AbortController() : null;
  const timer = ctl ? setTimeout(() => ctl.abort(), SLOW_MS) : null;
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

import { useEffect, useRef, useState } from "react";

/**
 * 讀取遠端資料。key 改變（例如換學員）時，舊資料立刻視為無效，
 * 避免畫面短暫顯示 A 學員的資料卻拿來送給 B 學員。
 * fetcher 的內容必須完全由 key 決定。
 */
/**
 * 讀過的資料留在記憶體：切回同一頁時先顯示上次的內容（不用等「讀取中」），背景再更新。
 * 用 fetcher 原始碼 + key 當快取鍵，避免不同頁面剛好用到同一個 key。
 */
const remoteCache = new Map<string, unknown>();

export function useRemote<T>(fetcher: () => Promise<T>, key: string) {
  const ck = `${fetcher.toString()}|${key}`;
  const [state, setState] = useState<{ key: string; data: T | null; error: string }>({ key: "", data: null, error: "" });
  const [version, setVersion] = useState(0);
  const ref = useRef(fetcher);
  useEffect(() => { ref.current = fetcher; });
  useEffect(() => {
    let alive = true;
    ref.current().then(
      (data) => { remoteCache.set(ck, data); if (alive) setState({ key: ck, data, error: "" }); },
      (e) => { if (alive) setState({ key: ck, data: null, error: e instanceof Error ? e.message : "讀取失敗" }); },
    );
    return () => { alive = false; };
  }, [ck, version]);
  const fresh = state.key === ck;
  const cached = (remoteCache.get(ck) as T | undefined) ?? null;
  return { data: fresh ? state.data ?? cached : cached, error: fresh ? state.error : "", reload: () => setVersion((v) => v + 1) };
}
