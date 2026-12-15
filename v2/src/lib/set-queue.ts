"use client";

import { useSyncExternalStore } from "react";
import { api, ApiError } from "@/lib/client";
import { rememberSent } from "@/lib/sent-sets";
import type { SetLog } from "@/lib/types";

/**
 * 弱網路／離線時，記錄的組先存在手機（localStorage），連線後自動補送。
 * 每一組都有 clientId，伺服器用它去重，所以補送多次也不會重複記錄。
 */
export interface PendingSet {
  clientId: string;
  /** 送給 /api/student/sets 的內容（已含 clientId） */
  body: Record<string, unknown> & { prescriptionId: string; loadKg: number; reps: number };
  queuedAt: number;
  /** 這一組屬於哪一天（送出成功後拿來確認有沒有真的存到） */
  dayId?: string;
}

const KEY = "sl2_pending_sets";
const EVENT = "sl2-pending-sets";
const EMPTY: PendingSet[] = [];
let cache: { raw: string | null; value: PendingSet[] } = { raw: null, value: EMPTY };

function readRaw(): string | null {
  try { return window.localStorage.getItem(KEY); } catch { return null; }
}

/** 同一份資料回傳同一個陣列（useSyncExternalStore 要求快照穩定）。 */
function snapshot(): PendingSet[] {
  const raw = readRaw();
  if (raw === cache.raw) return cache.value;
  let value = EMPTY;
  try {
    const parsed = raw ? JSON.parse(raw) : [];
    if (Array.isArray(parsed)) value = parsed as PendingSet[];
  } catch { /* 壞資料就當作沒有 */ }
  cache = { raw, value };
  return value;
}

function write(list: PendingSet[]) {
  try {
    if (list.length) window.localStorage.setItem(KEY, JSON.stringify(list));
    else window.localStorage.removeItem(KEY);
  } catch { /* 手機禁用儲存時就放棄，不要擋住記錄 */ }
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => { window.removeEventListener(EVENT, cb); window.removeEventListener("storage", cb); };
}

/** 目前還沒送出的組（全部）。 */
export function usePendingSets(): PendingSet[] {
  return useSyncExternalStore(subscribe, snapshot, () => EMPTY);
}

export function newClientId(): string {
  const c = typeof crypto !== "undefined" ? crypto : null;
  return c && "randomUUID" in c ? c.randomUUID() : `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

/** 是不是「網路不通」這類錯誤（有收到伺服器回應的 ApiError 不算）。 */
export function isNetworkError(e: unknown): boolean {
  return !(e instanceof ApiError);
}

/** 還沒送出的組數（不需要訂閱時用，例如登出前提醒）。 */
export function pendingSetCount(): number { return snapshot().length; }

/** 暫時性的失敗（網路不通、伺服器忙、登入過期、被限流）：留著，下次再送。 */
export function isTransientError(e: unknown): boolean {
  return isNetworkError(e) || (e instanceof ApiError && (e.status >= 500 || e.status === 401 || e.status === 408 || e.status === 429));
}

export function enqueueSet(body: PendingSet["body"], dayId?: string) {
  write([...snapshot(), { clientId: String(body.clientId), body, queuedAt: Date.now(), ...(dayId ? { dayId } : {}) }]);
}

let flushing: Promise<number> | null = null;

/**
 * 依序補送。網路不通就停下來等下次；伺服器明確拒絕（資料有問題）的組丟掉，
 * 不然會一直卡住後面的組。回傳這次成功送出的組數。
 */
export function flushPendingSets(): Promise<number> {
  if (flushing) return flushing;
  flushing = (async () => {
    let sent = 0;
    for (;;) {
      const list = snapshot();
      const next = list[0];
      if (!next) break;
      try {
        const r = await api<{ set?: SetLog }>("/api/student/sets", { body: next.body, timeoutMs: 45_000 });
        if (next.dayId && r.set) rememberSent(next.dayId, { ...next.body, clientId: next.clientId }, r.set);
        sent += 1;
        write(snapshot().filter((p) => p.clientId !== next.clientId));
      } catch (e) {
        // 網路不通、伺服器暫時出問題（5xx）、登入過期、被限流：留著，下次再送
        if (isTransientError(e)) break;
        // 其他 4xx 是資料本身有問題，重送也不會成功，丟掉避免卡住後面的組
        write(snapshot().filter((p) => p.clientId !== next.clientId));
      }
    }
    return sent;
  })().finally(() => { flushing = null; });
  return flushing;
}
