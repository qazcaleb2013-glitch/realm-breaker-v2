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

/** 用 XHR 上傳，才能顯示進度。回傳伺服器的回應文字。網路中斷丟 Error；伺服器拒絕丟 UploadHttpError。 */
export function putWithProgress(url: string, file: Blob, mime: string, onProgress: (pct: number) => void): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("content-type", mime);
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100)); };
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve(xhr.responseText) : reject(new UploadHttpError(`上傳失敗（${xhr.status}）`, xhr.status)));
    xhr.onerror = () => reject(new UploadNetworkError("上傳中斷，請檢查網路後再試一次"));
    xhr.onabort = () => reject(new UploadNetworkError("上傳中斷，請檢查網路後再試一次"));
    xhr.send(file);
  });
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
  const text = await putWithProgress(start.uploadUrl, file, mime, onPct);
  const driveFileId = start.mode === "drive" ? (JSON.parse(text) as { id?: string }).id ?? "" : "";
  await api("/api/videos/finish", { body: { id: start.id, driveFileId }, timeoutMs: 30000 });
}
