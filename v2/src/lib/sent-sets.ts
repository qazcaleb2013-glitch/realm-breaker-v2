"use client";

import { useSyncExternalStore } from "react";
import { api } from "@/lib/client";
import type { SetLog } from "@/lib/types";

/**
 * 已經送到伺服器、但還沒「親眼」在之後讀到的資料裡確認過的組。
 *
 * 為什麼需要：資料存在一份很大的 db.json，兩台伺服器同時寫入時，後寫的那台可能把前一台剛記的組蓋掉；
 * 伺服器也可能慢到手機只拿到舊的畫面。以前這兩種情況，學員就會看到「打了勾、卻沒有那一組」，
 * 組數一下出現一下又不見。
 *
 * 現在：伺服器回覆「存好了」的組先留在手機。畫面一律把這些組算進去，不會忽隱忽現；
 * 過一段時間（等其他可能同時進行的寫入都結束後）重新向伺服器確認，
 * 確認存在就從手機移除；不在了就用同一個 clientId 重送（伺服器會去重，不會記兩次）。
 */
export interface SentSet {
  clientId: string;
  dayId: string;
  /** 送給 /api/student/sets 的內容（已含 clientId） */
  body: Record<string, unknown> & { prescriptionId: string; loadKg: number; reps: number; clientId: string };
  /** 伺服器回覆的那一組 */
  set: SetLog;
  sentAt: number;
}

const KEY = "sl2_sent_sets";
const EVENT = "sl2-sent-sets";
const EMPTY: SentSet[] = [];
/** 送出後等這麼久才確認：其他伺服器同時進行中的寫入，這時候都已經結束了。 */
export const CONFIRM_AFTER_MS = 30_000;
/** 太久都確認不到就放棄（例如教練已經把那一組刪了），避免一直重送。 */
export const GIVE_UP_MS = 24 * 60 * 60_000;

let cache: { raw: string | null; value: SentSet[] } = { raw: null, value: EMPTY };

function readRaw(): string | null {
  try { return window.localStorage.getItem(KEY); } catch { return null; }
}

function snapshot(): SentSet[] {
  if (typeof window === "undefined") return EMPTY;
  const raw = readRaw();
  if (raw === cache.raw) return cache.value;
  let value = EMPTY;
  try {
    const parsed = raw ? JSON.parse(raw) : [];
    if (Array.isArray(parsed)) value = parsed as SentSet[];
  } catch { /* 壞資料就當作沒有 */ }
  cache = { raw, value };
  return value;
}

function write(list: SentSet[]) {
  try {
    if (list.length) window.localStorage.setItem(KEY, JSON.stringify(list));
    else window.localStorage.removeItem(KEY);
  } catch { /* 手機禁用儲存時就放棄 */ }
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => { window.removeEventListener(EVENT, cb); window.removeEventListener("storage", cb); };
}

export function useSentSets(): SentSet[] {
  return useSyncExternalStore(subscribe, snapshot, () => EMPTY);
}

/** 伺服器回覆存好了：先記在手機，等之後確認。 */
export function rememberSent(dayId: string, body: SentSet["body"], set: SetLog, now = Date.now()) {
  if (!dayId || !body.clientId || !set?.id) return;
  write([...snapshot().filter((s) => s.clientId !== body.clientId), { clientId: body.clientId, dayId, body, set, sentAt: now }]);
}

/** 學員自己刪掉的組不要再補送。 */
export function forgetSent(setId: string) {
  const list = snapshot();
  const next = list.filter((s) => s.set.id !== setId);
  if (next.length !== list.length) write(next);
}

const matches = (server: SetLog, sent: SentSet) => server.id === sent.set.id || (!!server.clientId && server.clientId === sent.clientId);

/**
 * 畫面用：伺服器給的組，加上手機裡「已送出但伺服器這次沒給」的組。
 * 只加這一天的動作，依組號排好。
 */
export function mergeSentSets(serverSets: SetLog[] | undefined, sent: readonly SentSet[], prescriptionIds: readonly string[]): SetLog[] {
  const base = serverSets ?? [];
  const ids = new Set(prescriptionIds);
  const extra = sent.filter((s) => ids.has(s.body.prescriptionId) && !base.some((x) => matches(x, s))).map((s) => s.set);
  if (!extra.length) return base;
  return [...base, ...extra].sort((a, b) => a.setNo - b.setNo || a.at.localeCompare(b.at));
}

/**
 * 決定每一筆要怎麼處理：伺服器已有 → confirmed；
 * 送出夠久了伺服器還是沒有 → resend；太舊 → drop；其他 → wait（還太新，先不判斷）。
 * fetchedAt 是這次向伺服器讀資料「開始」的時間。
 */
export function classifySent(sent: readonly SentSet[], serverSets: readonly SetLog[], fetchedAt: number): { confirmed: SentSet[]; resend: SentSet[]; drop: SentSet[]; wait: SentSet[] } {
  const out = { confirmed: [] as SentSet[], resend: [] as SentSet[], drop: [] as SentSet[], wait: [] as SentSet[] };
  for (const s of sent) {
    const present = serverSets.some((x) => matches(x, s));
    if (fetchedAt - s.sentAt < CONFIRM_AFTER_MS) out.wait.push(s);
    else if (present) out.confirmed.push(s);
    else if (fetchedAt - s.sentAt > GIVE_UP_MS) out.drop.push(s);
    else out.resend.push(s);
  }
  return out;
}

let verifying: Promise<number> | null = null;

/**
 * 向伺服器重新讀一次（不用手機快取），確認送出的組真的還在；不在就重送。
 * 回傳這次重送的組數。
 */
export function verifySentSets(): Promise<number> {
  if (verifying) return verifying;
  verifying = (async () => {
    let resent = 0;
    const days = [...new Set(snapshot().filter((s) => Date.now() - s.sentAt >= CONFIRM_AFTER_MS).map((s) => s.dayId))];
    for (const dayId of days) {
      const fetchedAt = Date.now();
      let serverSets: SetLog[];
      try {
        const ctl = new AbortController();
        const timer = setTimeout(() => ctl.abort(), 45_000);
        const res = await fetch(`/api/student/day?dayId=${encodeURIComponent(dayId)}`, { cache: "no-store", signal: ctl.signal }).finally(() => clearTimeout(timer));
        if (!res.ok) continue;
        const data = (await res.json()) as { day?: { id: string } | null; sets?: SetLog[] };
        if (data.day?.id !== dayId) continue;
        serverSets = data.sets ?? [];
      } catch { continue; } // 網路不通：下次再確認
      const mine = snapshot().filter((s) => s.dayId === dayId);
      const { confirmed, resend, drop } = classifySent(mine, serverSets, fetchedAt);
      const done = new Set([...confirmed, ...drop].map((s) => s.clientId));
      if (done.size) write(snapshot().filter((s) => !done.has(s.clientId)));
      for (const s of resend) {
        // 確認期間學員把它刪掉了：不要補回去
        if (!snapshot().some((x) => x.clientId === s.clientId)) continue;
        try {
          const r = await api<{ set?: SetLog }>("/api/student/sets", { body: s.body, timeoutMs: 45_000 });
          if (r.set) rememberSent(dayId, s.body, r.set);
          resent += 1;
        } catch { break; } // 下次再試
      }
    }
    return resent;
  })().finally(() => { verifying = null; });
  return verifying;
}
