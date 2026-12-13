/**
 * Google Drive 嵌入播放的網址組裝（純函式，可測）。
 * 播放走 Drive 自己的播放器，流量由 Google 送，不經 Vercel。
 * 前提：檔案已設為「知道連結的任何人可檢視」（見 google-drive.ts shareAnyoneWithLink）。
 * driveFileId 只應出現在教練端回應，學員端 API 不得回傳這些網址。
 */

/** Drive 檔案 ID 格式：英數、-、_，長度合理。擋掉路徑注入與空白。 */
export function isDriveFileId(id: unknown): id is string {
  return typeof id === "string" && /^[A-Za-z0-9_-]{10,200}$/.test(id);
}

/** 嵌入播放器網址（iframe src）。 */
export function drivePreviewUrl(driveFileId: string): string {
  return `https://drive.google.com/file/d/${encodeURIComponent(driveFileId)}/preview`;
}

/**
 * 下載原檔網址。usercontent 端點加 confirm=t 跳過大檔案的病毒掃描確認頁，
 * 瀏覽器直接從 Google 下載，不經 Vercel 代理。
 */
export function driveDownloadUrl(driveFileId: string): string {
  return `https://drive.usercontent.google.com/download?id=${encodeURIComponent(driveFileId)}&export=download&confirm=t`;
}
