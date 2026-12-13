"use client";

import { api } from "@/lib/client";

export interface VideoMeta {
  studentId?: string;
  prescriptionId?: string;
  exercise: string;
  note: string;
  topSet: boolean;
  /** 這支影片拍的是第幾組 */
  setNo?: number | null;
}

/** 上傳入口的目標組別；已完成組補傳影片時，setNo 必須原樣帶進影片紀錄。 */
export interface CaptureMetaTarget {
  studentId?: string;
  prescriptionId?: string;
  exercise?: string;
  defaultTop?: boolean;
  setNo?: number | null;
}

/** 統一組裝影片 meta，避免直接上傳與剪輯上傳有一條路漏掉組號。 */
export function captureVideoMeta(target: CaptureMetaTarget, overrides: { note?: string; topSet?: boolean } = {}): VideoMeta {
  return {
    studentId: target.studentId,
    prescriptionId: target.prescriptionId,
    exercise: target.exercise ?? "",
    note: overrides.note ?? "",
    topSet: overrides.topSet ?? target.defaultTop ?? false,
    setNo: target.setNo ?? null,
  };
}

/** 雲端硬碟（或本機儲存）回了錯誤狀態碼；和「網路中斷」區分，才不會無限重試。 */
export class UploadHttpError extends Error {
  constructor(message: string, public status: number) { super(message); }
}

/** 上傳過程網路中斷（不是伺服器拒絕）。 */
export class UploadNetworkError extends Error {}

/** 是不是單純的網路問題（連不上、逾時、中斷）——這種情況不算「失敗次數」，網路好了再傳就好。 */
export function isNetworkish(e: unknown): boolean {
  return e instanceof UploadNetworkError || e instanceof TypeError || (typeof DOMException !== "undefined" && e instanceof DOMException);
}

export function guessMime(file: Blob & { name?: string }): string {
  if (file.type) return file.type;
  return /\.mov$/i.test(file.name ?? "") ? "video/quicktime" : "video/mp4";
}

/** Drive resumable 分段大小（須為 256KB 倍數，最後一段除外）。 */
export const CHUNK_BYTES = 8 * 1024 * 1024;
/** 進度多久沒前進就判定連線卡住、中斷重試。慢速但持續有進度不會被誤殺。 */
export const STALL_MS = 30_000;
/** 單段總逾時上限；主要靠停滯偵測，這只是最後保險。 */
export const CHUNK_TIMEOUT_MS = 15 * 60_000;
/** 同一段連續失敗幾次就放棄這次上傳（佇列之後會再試，重新建立上傳連結）。 */
export const MAX_CHUNK_RETRIES = 3;

export interface PutOptions {
  stallMs?: number;
  timeoutMs?: number;
}

/** 分段範圍（end 不含）。從 startOffset 開始切，給續傳用。 */
export function chunkRanges(total: number, chunkBytes: number, startOffset = 0): { start: number; end: number }[] {
  const ranges: { start: number; end: number }[] = [];
  for (let start = startOffset; start < total; start += chunkBytes) {
    ranges.push({ start, end: Math.min(total, start + chunkBytes) });
  }
  return ranges;
}

/**
 * 解析 Drive 308 回應的 Range header（例 "bytes=0-8388607"），
 * 回傳下一個要傳的 offset（已收到 8388608 bytes）。沒有 header 回 null。
 */
export function parseResumeOffset(rangeHeader: string | null): number | null {
  if (!rangeHeader) return null;
  const m = /bytes=0-(\d+)/.exec(rangeHeader);
  return m ? Number(m[1]) + 1 : null;
}

interface PutResult { status: number; text: string; range: string | null }

/**
 * 單次 PUT。進度停滯超過 stallMs（或總時間超過 timeoutMs）就 abort，
 * 丟 UploadNetworkError——以前沒有這個保護，連線卡住會永遠停在 0%。
 * onLoaded 回報這次 PUT 已送出的 bytes。
 */
function putOnce(url: string, body: Blob, mime: string, contentRange: string | null, onLoaded: (loaded: number) => void, opts: PutOptions = {}): Promise<PutResult> {
  const stallMs = opts.stallMs ?? STALL_MS;
  const timeoutMs = opts.timeoutMs ?? CHUNK_TIMEOUT_MS;
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    let settled = false;
    let lastLoaded = 0;
    let stallTimer: ReturnType<typeof setTimeout> | null = null;
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      if (stallTimer) clearTimeout(stallTimer);
      fn();
    };
    const armStallTimer = () => {
      if (stallTimer) clearTimeout(stallTimer);
      stallTimer = setTimeout(() => {
        finish(() => reject(new UploadNetworkError("上傳卡住太久，已中斷，網路好一點會自動重試")));
        xhr.abort();
      }, stallMs);
    };
    xhr.open("PUT", url);
    xhr.setRequestHeader("content-type", mime);
    if (contentRange) xhr.setRequestHeader("content-range", contentRange);
    xhr.timeout = timeoutMs;
    xhr.upload.onprogress = (e) => {
      if (!e.lengthComputable) return;
      if (e.loaded > lastLoaded) { lastLoaded = e.loaded; armStallTimer(); }
      onLoaded(e.loaded);
    };
    xhr.onload = () => finish(() => resolve({ status: xhr.status, text: xhr.responseText, range: xhr.getResponseHeader("range") }));
    xhr.onerror = () => finish(() => reject(new UploadNetworkError("上傳中斷，請檢查網路後再試一次")));
    xhr.ontimeout = () => finish(() => reject(new UploadNetworkError("上傳逾時，請檢查網路後再試一次")));
    xhr.onabort = () => finish(() => reject(new UploadNetworkError("上傳中斷，請檢查網路後再試一次")));
    armStallTimer();
    xhr.send(body);
  });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * 用 XHR 上傳整支檔案（本機 file mode 用），才能顯示進度。
 * 回傳伺服器的回應文字。網路中斷／卡住丟 UploadNetworkError；伺服器拒絕丟 UploadHttpError。
 */
export async function putWithProgress(url: string, file: Blob, mime: string, onProgress: (pct: number) => void, opts: PutOptions = {}): Promise<string> {
  const total = file.size;
  const r = await putOnce(url, file, mime, null, (loaded) => {
    if (total > 0) onProgress(Math.min(100, Math.round((loaded / total) * 100)));
  }, opts);
  if (r.status >= 200 && r.status < 300) { onProgress(100); return r.text; }
  throw new UploadHttpError(`上傳失敗（${r.status}）`, r.status);
}

/**
 * Drive resumable 分段上傳：8MB 一段，段失敗只重試該段（重試前先問 Drive 已收到多少，從那裡續傳）。
 * 中間段 Drive 回 308＋Range，最後一段回 200/201＋檔案 JSON。回傳最後的回應文字。
 */
export async function uploadResumable(url: string, file: Blob, mime: string, onProgress: (pct: number) => void, opts: PutOptions & { chunkBytes?: number; maxRetries?: number; retryBaseMs?: number } = {}): Promise<string> {
  const total = file.size;
  if (total === 0) return putWithProgress(url, file, mime, onProgress, opts);
  const chunkBytes = opts.chunkBytes ?? CHUNK_BYTES;
  const maxRetries = opts.maxRetries ?? MAX_CHUNK_RETRIES;
  const report = (sent: number) => onProgress(Math.min(100, Math.round((sent / total) * 100)));

  let offset = 0;
  let retries = 0;
  while (offset < total) {
    const end = Math.min(total, offset + chunkBytes);
    try {
      const r = await putOnce(url, file.slice(offset, end), mime, `bytes ${offset}-${end - 1}/${total}`,
        (loaded) => report(offset + loaded), opts);
      if (r.status === 200 || r.status === 201) { report(total); return r.text; }
      if (r.status === 308) {
        const next = parseResumeOffset(r.range) ?? end;
        if (next <= offset) throw new UploadNetworkError("雲端硬碟沒有收到這一段，稍後重試");
        offset = next;
        retries = 0;
        report(offset);
        continue;
      }
      if (r.status === 429 || r.status >= 500) throw new UploadNetworkError(`雲端硬碟暫時忙碌（${r.status}），稍後重試`);
      throw new UploadHttpError(`上傳失敗（${r.status}）`, r.status);
    } catch (e) {
      if (e instanceof UploadHttpError) throw e;
      retries += 1;
      if (retries > maxRetries) throw e;
      await sleep(Math.min(8000, (opts.retryBaseMs ?? 1000) * 2 ** (retries - 1)));
      // 問 Drive 已收到多少，從那裡續傳；問不到就從目前 offset 重試這一段
      try {
        const q = await putOnce(url, new Blob([]), mime, `bytes */${total}`, () => undefined, opts);
        if (q.status === 200 || q.status === 201) { report(total); return q.text; }
        if (q.status === 308) {
          const next = parseResumeOffset(q.range);
          if (next !== null && next > offset) { offset = next; report(offset); }
        } else if (q.status === 404) {
          throw new UploadHttpError("上傳連結已失效（404）", 404);
        }
      } catch (qe) {
        if (qe instanceof UploadHttpError) throw qe;
        // 查詢也失敗就直接重試這一段
      }
    }
  }
  throw new UploadNetworkError("上傳未完成，請檢查網路後再試一次");
}

/**
 * 完整的上傳流程：建立紀錄 → 傳檔案 → 通知完成。
 * onStarted 在紀錄建立後呼叫（失敗時可以拿 id 清掉半成品）。
 */
export async function uploadVideoFile(file: Blob, mime: string, meta: VideoMeta, onPct: (pct: number) => void, onStarted?: (id: string) => void): Promise<void> {
  const start = await api<{ id: string; uploadUrl: string; mode: "drive" | "file" }>("/api/videos/start", {
    body: { studentId: meta.studentId, prescriptionId: meta.prescriptionId, exercise: meta.exercise, note: meta.note, mime, size: file.size, topSet: meta.topSet, setNo: meta.setNo ?? null },
    timeoutMs: 30000,
  });
  onStarted?.(start.id);
  const text = start.mode === "drive"
    ? await uploadResumable(start.uploadUrl, file, mime, onPct)
    : await putWithProgress(start.uploadUrl, file, mime, onPct);
  const driveFileId = start.mode === "drive" ? (JSON.parse(text) as { id?: string }).id ?? "" : "";
  await api("/api/videos/finish", { body: { id: start.id, driveFileId }, timeoutMs: 30000 });
}
