"use client";

import { useSyncExternalStore } from "react";
import { api } from "@/lib/client";
import { isNetworkError, isTransientError } from "@/lib/set-queue";

/**
 * 沒網路或訊號太差時，小型的寫入（身體狀態、這天完成／沒練、筆記、疼痛回報…）先存在手機，
 * 連上網路後依序自動補送。這些請求都是「再送一次結果一樣」的類型（覆蓋或標記），重送不會重複。
 * 同一個 key 只保留最新一筆（例如同一天的筆記改了三次，只送最後一版）。
 */
export interface OutboxItem {
  key: string;
  method: "POST" | "PUT" | "PATCH" | "DELETE";
  url: string;
  body?: unknown;
  queuedAt: number;
}

const KEY = "sl2_outbox";
const EVENT = "sl2-outbox";
/** 寫入類請求超過這麼久沒回應就視為「網路不好」，改存手機。 */
export const WRITE_TIMEOUT_MS = 15000;
const EMPTY: OutboxItem[] = [];
let cache: { raw: string | null; value: OutboxItem[] } = { raw: null, value: EMPTY };

function snapshot(): OutboxItem[] {
  let raw: string | null = null;
  try { raw = window.localStorage.getItem(KEY); } catch { /* 無痕模式 */ }
  if (raw === cache.raw) return cache.value;
  let value = EMPTY;
  try {
    const parsed = raw ? JSON.parse(raw) : [];
    if (Array.isArray(parsed)) value = parsed as OutboxItem[];
  } catch { /* 壞資料就當作沒有 */ }
  cache = { raw, value };
  return value;
}

function write(list: OutboxItem[]) {
  try {
    if (list.length) window.localStorage.setItem(KEY, JSON.stringify(list));
    else window.localStorage.removeItem(KEY);
  } catch { /* 儲存被禁用時放棄，不要擋住操作 */ }
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => { window.removeEventListener(EVENT, cb); window.removeEventListener("storage", cb); };
}

export function useOutbox(): OutboxItem[] {
  return useSyncExternalStore(subscribe, snapshot, () => EMPTY);
}
export function outboxCount(): number { return snapshot().length; }

function enqueue(item: Omit<OutboxItem, "queuedAt">) {
  write([...snapshot().filter((x) => x.key !== item.key), { ...item, queuedAt: Date.now() }]);
}

const isOffline = () => typeof navigator !== "undefined" && navigator.onLine === false;

/**
 * 送出；網路不通就存在手機等補送。回傳 queued: true 代表「已存在手機，還沒上傳」。
 * 伺服器明確拒絕（資料有問題）會丟出錯誤，由呼叫端顯示。
 */
export async function sendOrQueue(item: Omit<OutboxItem, "queuedAt">): Promise<{ queued: boolean }> {
  if (isOffline()) { enqueue(item); return { queued: true }; }
  try {
    await api(item.url, { method: item.method, body: item.body, timeoutMs: WRITE_TIMEOUT_MS });
    // 已經直接送成功了，手機裡同一個 key 的舊版本就不用再送（以免之後蓋掉新的）
    if (snapshot().some((x) => x.key === item.key)) write(snapshot().filter((x) => x.key !== item.key));
    return { queued: false };
  } catch (e) {
    if (isNetworkError(e)) { enqueue(item); return { queued: true }; }
    throw e;
  }
}

let flushing: Promise<number> | null = null;

/** 依序補送。網路不通就停下來等下次；伺服器明確拒絕的項目丟掉，不要卡住後面的。 */
export function flushOutbox(): Promise<number> {
  if (flushing) return flushing;
  flushing = (async () => {
    let sent = 0;
    for (;;) {
      const next = snapshot()[0];
      if (!next) break;
      try {
        await api(next.url, { method: next.method, body: next.body, timeoutMs: WRITE_TIMEOUT_MS });
        sent += 1;
      } catch (e) {
        if (isTransientError(e)) break;
      }
      // 送成功、或被伺服器明確拒絕：都從手機移除（只移除這一筆；中途又被新版本取代的不動）
      write(snapshot().filter((x) => !(x.key === next.key && x.queuedAt === next.queuedAt)));
    }
    return sent;
  })().finally(() => { flushing = null; });
  return flushing;
}
