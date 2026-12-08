/** 影片保留期的純函式（前後端都能用，不碰檔案系統）。 */
/** 非 Top set 影片的保留天數（約 2 個月）：超過就自動刪除（雲端硬碟檔案與 App 紀錄一起刪）。 */
export const VIDEO_RETENTION_DAYS = 60;
const DAY_MS = 86_400_000;

interface Keepable { createdAt: string; topSet?: boolean }

/** Top set 影片長期保存、不會自動刪除。沒有標記的舊影片也視為 Top set（寧可多留，不誤刪）。 */
export const isKeptLongTerm = (v: { topSet?: boolean }) => v.topSet !== false;

/** 還剩幾天會被自動刪除（最少 0）；長期保存的影片回傳 null。 */
export function daysUntilPurge(v: Keepable, now = Date.now()): number | null {
  if (isKeptLongTerm(v)) return null;
  const elapsed = (now - Date.parse(v.createdAt)) / DAY_MS;
  return Math.max(0, Math.ceil(VIDEO_RETENTION_DAYS - elapsed));
}

/** 找出超過保留期的影片（純函式，方便測試）。Top set 影片不在其中。 */
export function expiredVideos<T extends Keepable>(videos: T[], now = Date.now()): T[] {
  const cutoff = now - VIDEO_RETENTION_DAYS * DAY_MS;
  return videos.filter((v) => !isKeptLongTerm(v) && Date.parse(v.createdAt) < cutoff);
}
