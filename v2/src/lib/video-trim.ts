import type { TrimRange } from "@/lib/video-compress";

/** 建議長度：一組的影片 20 秒內就夠 */
export const TRIM_SUGGEST_SEC = 20;
/** 上限：超過 60 秒不讓傳，避免佔空間 */
export const TRIM_MAX_SEC = 60;
/** 「只留最後 N 秒」 */
export const TRIM_TAIL_SEC = 15;

const r1 = (n: number) => Math.round(n * 10) / 10;

/** 預設範圍：短片整支；長片留最後 15 秒（大多是錄完才按停）。 */
export function defaultRange(duration: number): TrimRange {
  if (!(duration > 0)) return { start: 0, end: 0 };
  if (duration <= TRIM_SUGGEST_SEC) return { start: 0, end: r1(duration) };
  return { start: r1(Math.max(0, duration - TRIM_TAIL_SEC)), end: r1(duration) };
}

/** 拖動起點／終點後整理：不超出影片、終點在起點後、長度不超過上限（動哪一邊就推另一邊）。 */
export function clampRange(r: TrimRange, duration: number, moved: "start" | "end"): TrimRange {
  let start = Math.max(0, Math.min(r.start, duration));
  let end = Math.max(0, Math.min(r.end, duration));
  if (moved === "start") {
    if (end < start + 0.5) end = Math.min(duration, start + 0.5);
    if (end - start > TRIM_MAX_SEC) end = start + TRIM_MAX_SEC;
  } else {
    if (start > end - 0.5) start = Math.max(0, end - 0.5);
    if (end - start > TRIM_MAX_SEC) start = end - TRIM_MAX_SEC;
  }
  return { start: r1(start), end: r1(end) };
}

/** 選的範圍是不是整支（不用剪）。 */
export const isWhole = (r: TrimRange, duration: number) => r.start <= 0.05 && r.end >= duration - 0.05;

export type TrimLevel = "ok" | "long" | "over";
export function trimLevel(len: number): TrimLevel {
  return len > TRIM_MAX_SEC + 0.05 ? "over" : len > TRIM_SUGGEST_SEC + 0.05 ? "long" : "ok";
}

export const secLabel = (s: number) => (s >= 60 ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}` : `${r1(s).toFixed(1)} 秒`);
