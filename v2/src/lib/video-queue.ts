"use client";

import { useSyncExternalStore } from "react";
import { api, ApiError } from "@/lib/client";
import { isTransientError } from "@/lib/set-queue";
import { guessMime, isNetworkish, UploadHttpError, uploadVideoFile, type VideoMeta } from "@/lib/video-upload";

/**
 * 沒網路時，錄好（並壓縮好）的影片存在手機的 IndexedDB，連上網路後自動上傳。
 * 影片檔很大，放不進 localStorage，所以另外用 IndexedDB。
 * 注意：iPhone 沒有「App 關著也能背景上傳」，要把 App 打開著、有網路時才會傳。
 */
export interface QueuedVideo {
  id: string;
  exercise: string;
  size: number;
  queuedAt: number;
  state: "waiting" | "uploading" | "failed";
  pct: number;
  attempts: number;
  error?: string;
  /** 這支目前已送出的 bytes（估算，依進度百分比），給整體進度用 */
  sentBytes?: number;
}
interface Record_ extends QueuedVideo { blob: Blob; mime: string; meta: VideoMeta; orphanId?: string }

const DB_NAME = "sl2-video-queue";
const STORE = "videos";
const MAX_ATTEMPTS = 4;
const EVENT = "sl2-video-queue";
const EMPTY: QueuedVideo[] = [];
let mirror: QueuedVideo[] = EMPTY;
let loaded: Promise<void> | null = null;

function hasIdb() { return typeof indexedDB !== "undefined"; }
function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => { r.result.createObjectStore(STORE, { keyPath: "id" }); };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error ?? new Error("無法使用手機儲存空間"));
  });
}
async function withStore<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error ?? new Error("儲存失敗"));
      tx.onabort = () => reject(tx.error ?? new Error("手機儲存空間不足"));
    });
  } finally { db.close(); }
}
const getRecord = (id: string) => withStore<Record_ | undefined>("readonly", (s) => s.get(id));
const putRecord = (r: Record_) => withStore<IDBValidKey>("readwrite", (s) => s.put(r));
const deleteRecord = (id: string) => withStore<undefined>("readwrite", (s) => s.delete(id));
const allRecords = () => withStore<Record_[]>("readonly", (s) => s.getAll());

function setMirror(next: QueuedVideo[]) {
  mirror = next.length ? next : EMPTY;
  if (typeof window !== "undefined") window.dispatchEvent(new Event(EVENT));
}
const patch = (id: string, p: Partial<QueuedVideo>) => setMirror(mirror.map((v) => (v.id === id ? { ...v, ...p } : v)));
const strip = (r: Record_): QueuedVideo => ({ id: r.id, exercise: r.exercise, size: r.size, queuedAt: r.queuedAt, state: r.state === "failed" ? "failed" : "waiting", pct: 0, attempts: r.attempts, error: r.error });

/** 讀出手機裡還沒傳完的影片（每次開啟 App 只讀一次）。 */
export function loadVideoQueue(): Promise<void> {
  if (loaded) return loaded;
  loaded = (async () => {
    if (!hasIdb()) return;
    try {
      const rows = await allRecords();
      setMirror(rows.sort((a, b) => a.queuedAt - b.queuedAt).map(strip));
    } catch { /* 讀不到就當作沒有 */ }
  })();
  return loaded;
}

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  void loadVideoQueue();
  return () => window.removeEventListener(EVENT, cb);
}
export function useVideoQueue(): QueuedVideo[] {
  return useSyncExternalStore(subscribe, () => mirror, () => EMPTY);
}
export function videoQueueCount(): number { return mirror.length; }

/** 實測上傳速率（bytes/秒，EMA 平滑）；還沒量到回 0。 */
let rateBps = 0;
let rateSample: { at: number; bytes: number } | null = null;
export function useUploadRateBps(): number {
  return useSyncExternalStore(subscribe, () => rateBps, () => 0);
}
function noteProgressBytes(totalSentBytes: number) {
  const now = Date.now();
  if (rateSample && now > rateSample.at && totalSentBytes > rateSample.bytes) {
    const inst = ((totalSentBytes - rateSample.bytes) / (now - rateSample.at)) * 1000;
    rateBps = rateBps ? rateBps * 0.7 + inst * 0.3 : inst;
  }
  rateSample = { at: now, bytes: totalSentBytes };
}

export interface QueueSummary {
  total: number;
  /** 正在傳的是第幾支（1 起算），沒在傳回 0 */
  currentIndex: number;
  totalBytes: number;
  remainingBytes: number;
  /** 依實測速率估的剩餘秒數，量不到速率回 null */
  etaSec: number | null;
}

/** 整體進度：共幾支、總大小、還剩多少、預估多久。 */
export function queueSummary(videos: QueuedVideo[], bps: number): QueueSummary {
  const active = videos.filter((v) => v.state !== "failed");
  const totalBytes = active.reduce((a, v) => a + v.size, 0);
  const sent = active.reduce((a, v) => a + Math.min(v.size, v.sentBytes ?? 0), 0);
  const remainingBytes = Math.max(0, totalBytes - sent);
  const uploadingIdx = active.findIndex((v) => v.state === "uploading");
  return {
    total: active.length,
    currentIndex: uploadingIdx >= 0 ? uploadingIdx + 1 : 0,
    totalBytes,
    remainingBytes,
    etaSec: bps > 0 && remainingBytes > 0 ? Math.ceil(remainingBytes / bps) : null,
  };
}

export function etaLabel(sec: number | null): string {
  if (sec === null) return "";
  if (sec < 60) return `約 ${Math.max(1, sec)} 秒`;
  const m = Math.round(sec / 60);
  return m < 60 ? `約 ${m} 分鐘` : `約 ${Math.floor(m / 60)} 小時 ${m % 60} 分`;
}

/** 存進手機等上傳。空間不足或不能用時丟出錯誤（影片沒有被保存）。 */
export async function queueVideo(file: Blob, meta: VideoMeta, label?: string): Promise<void> {
  if (!hasIdb()) throw new Error("這支手機的瀏覽器不能暫存影片，請連上網路後再上傳");
  await loadVideoQueue();
  const rec: Record_ = {
    id: `q${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`,
    exercise: meta.exercise || label || "影片", size: file.size, queuedAt: Date.now(), state: "waiting", pct: 0, attempts: 0,
    blob: file, mime: guessMime(file), meta,
  };
  try { await putRecord(rec); }
  catch { throw new Error("手機儲存空間不夠，影片沒辦法暫存。請清出一些空間，或連上網路後再上傳。"); }
  setMirror([...mirror, strip(rec)]);
}

export async function discardQueuedVideo(id: string): Promise<void> {
  try { await deleteRecord(id); } catch { /* ignore */ }
  setMirror(mirror.filter((v) => v.id !== id));
}

/** 失敗的影片重新排隊。 */
export async function retryQueuedVideo(id: string): Promise<void> {
  const rec = await getRecord(id).catch(() => undefined);
  if (!rec) return;
  await putRecord({ ...rec, state: "waiting", attempts: 0, error: undefined }).catch(() => undefined);
  patch(id, { state: "waiting", attempts: 0, error: undefined });
}

type WakeLockLike = { release: () => Promise<void> } | null;
async function keepAwake(): Promise<WakeLockLike> {
  try {
    const nav = navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } };
    return (await nav.wakeLock?.request("screen")) ?? null;
  } catch { return null; }
}

let flushing: Promise<number> | null = null;

/** 依序上傳。沒網路就停；上傳到一半斷線，下次從頭再傳（Drive 的上傳連結每次重新建立）。回傳這次傳完幾支。 */
export function flushVideos(): Promise<number> {
  if (flushing) return flushing;
  flushing = (async () => {
    await loadVideoQueue();
    let sent = 0;
    const lock = mirror.some((v) => v.state !== "failed") ? await keepAwake() : null;
    try {
      for (const item of mirror.filter((v) => v.state !== "failed")) {
        if (typeof navigator !== "undefined" && navigator.onLine === false) break;
        const rec = await getRecord(item.id).catch(() => undefined);
        if (!rec) { setMirror(mirror.filter((v) => v.id !== item.id)); continue; }
        patch(item.id, { state: "uploading", pct: 0, sentBytes: 0 }); rateSample = null;
        try {
          // 上次中斷留下的半成品紀錄，順手清掉（失敗就算了）
          if (rec.orphanId) {
            await api(`/api/videos/${rec.orphanId}`, { method: "DELETE", timeoutMs: 15000 }).catch(() => undefined);
            rec.orphanId = undefined;
          }
          let last = -1;
          await uploadVideoFile(rec.blob, rec.mime, rec.meta, (pct) => {
            if (pct !== last) {
              last = pct;
              const sentBytes = Math.round((rec.size * pct) / 100);
              patch(item.id, { pct, sentBytes });
              noteProgressBytes(mirror.reduce((a, v) => a + (v.id === item.id ? sentBytes : Math.min(v.size, v.sentBytes ?? 0)), 0));
            }
          }, (id) => { rec.orphanId = id; });
          await deleteRecord(item.id).catch(() => undefined);
          setMirror(mirror.filter((v) => v.id !== item.id));
          sent += 1;
        } catch (e) {
          if (e instanceof ApiError && !isTransientError(e)) {
            // 伺服器明確拒絕（例如動作已被刪、檔案太大）：保留影片，讓學員看到原因、自己決定
            const next = { ...rec, state: "failed" as const, error: e.message };
            await putRecord(next).catch(() => undefined);
            patch(item.id, { state: "failed", error: e.message });
            continue;
          }
          // 單純網路問題不算失敗次數；伺服器／雲端硬碟拒絕或其他錯誤才計次，連續 4 次就停下來讓學員決定
          const counted = !isNetworkish(e);
          const attempts = rec.attempts + (counted ? 1 : 0);
          if (counted && attempts >= MAX_ATTEMPTS) {
            const msg = e instanceof UploadHttpError ? `雲端硬碟一直拒絕這支影片（${e.status}），請稍後再試` : "這支影片一直傳不上去，請稍後再試";
            await putRecord({ ...rec, state: "failed", attempts, error: msg }).catch(() => undefined);
            patch(item.id, { state: "failed", attempts, error: msg });
            continue;
          }
          await putRecord({ ...rec, state: "waiting", attempts }).catch(() => undefined);
          patch(item.id, { state: "waiting", pct: 0, attempts });
          break; // 多半是網路問題，等下次
        }
      }
    } finally { void lock?.release().catch(() => undefined); }
    return sent;
  })().finally(() => { flushing = null; });
  return flushing;
}
