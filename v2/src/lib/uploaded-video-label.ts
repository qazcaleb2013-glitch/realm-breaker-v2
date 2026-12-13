/**
 * 學員端「已上傳」辨識文字：學員不在網站看影片，靠動作名／第幾組／上傳時間／檔案大小
 * 確認傳成功的是哪一支（Video 沒有檔名欄位）。
 */
export interface UploadedVideoInfo {
  exercise?: string;
  setNo?: number | null;
  createdAt?: string;
  size?: number;
}

/** 上傳時間（台北時間 HH:mm）；解析不了就回空字串，不顯示壞掉的時間。 */
export function uploadedTimeTaipei(createdAt: string | undefined): string {
  if (!createdAt) return "";
  const d = new Date(createdAt);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Taipei",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(d);
}

/** 例：「深蹲 第3組 · 14:32 · 28.4 MB」；缺的欄位直接略過。 */
export function uploadedVideoLabel(v: UploadedVideoInfo): string {
  const parts: string[] = [];
  const name = [v.exercise?.trim(), v.setNo ? `第${v.setNo}組` : ""].filter(Boolean).join(" ");
  if (name) parts.push(name);
  const time = uploadedTimeTaipei(v.createdAt);
  if (time) parts.push(time);
  if (typeof v.size === "number" && v.size > 0) parts.push(`${(v.size / 1024 / 1024).toFixed(1)} MB`);
  return parts.join(" · ");
}
