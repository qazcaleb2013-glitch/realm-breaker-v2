"use client";

export class ApiError extends Error {
  constructor(message: string, public status: number, public details: string[] = []) { super(message); }
}

/** 呼叫 API。401 一律導回登入頁。 */
export async function api<T>(url: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const res = await fetch(url, {
    method: init?.method ?? (init?.body ? "POST" : "GET"),
    headers: init?.body ? { "content-type": "application/json" } : undefined,
    body: init?.body ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && typeof window !== "undefined" && window.location.pathname !== "/") {
    window.location.href = "/";
  }
  if (!res.ok) throw new ApiError(data.error ?? "發生錯誤", res.status, data.errors ?? []);
  return data as T;
}

export const kg = (n: number) => `${Math.round(n * 100) / 100}`;
export const WEEKDAY = ["日", "一", "二", "三", "四", "五", "六"];
export function dayLabel(date: string) {
  const d = new Date(`${date}T00:00:00Z`);
  return `${date.slice(5).replace("-", "/")}（${WEEKDAY[d.getUTCDay()]}）`;
}

import { useEffect, useRef, useState } from "react";

/**
 * 讀取遠端資料。key 改變（例如換學員）時，舊資料立刻視為無效，
 * 避免畫面短暫顯示 A 學員的資料卻拿來送給 B 學員。
 * fetcher 的內容必須完全由 key 決定。
 */
export function useRemote<T>(fetcher: () => Promise<T>, key: string) {
  const [state, setState] = useState<{ key: string; data: T | null; error: string }>({ key: "", data: null, error: "" });
  const [version, setVersion] = useState(0);
  const ref = useRef(fetcher);
  useEffect(() => { ref.current = fetcher; });
  useEffect(() => {
    let alive = true;
    ref.current().then(
      (data) => { if (alive) setState({ key, data, error: "" }); },
      (e) => { if (alive) setState({ key, data: null, error: e instanceof Error ? e.message : "讀取失敗" }); },
    );
    return () => { alive = false; };
  }, [key, version]);
  const fresh = state.key === key;
  return { data: fresh ? state.data : null, error: fresh ? state.error : "", reload: () => setVersion((v) => v + 1) };
}
