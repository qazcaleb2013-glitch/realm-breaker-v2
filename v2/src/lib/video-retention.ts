/** 影片保留期的純函式（前後端都能用，不碰檔案系統）。 */
/** 影片保留天數：上傳後超過這個天數就自動刪除（雲端硬碟檔案與 App 紀錄一起刪）。 */
export const VIDEO_RETENTION_DAYS = 60;
const DAY_MS = 86_400_000;

/** 還剩幾天會被自動刪除（最少 0）。 */
export function daysUntilPurge(createdAt: string, now = Date.now()): number {
  const elapsed = (now - Date.parse(createdAt)) / DAY_MS;
  return Math.max(0, Math.ceil(VIDEO_RETENTION_DAYS - elapsed));
}

/** 找出超過保留期的影片（純函式，方便測試）。 */
export function expiredVideos<T extends { createdAt: string }>(videos: T[], now = Date.now()): T[] {
  const cutoff = now - VIDEO_RETENTION_DAYS * DAY_MS;
  return videos.filter((v) => Date.parse(v.createdAt) < cutoff);
}
