import { MAX_VIDEO_BYTES } from "@/lib/video-limits";

/** 處理整支影片的牆鐘上限。超過就失敗，不留下截斷的檔。 */
export const VIDEO_PROCESS_SLACK_MS = 8_000;
export const VIDEO_PROCESS_MAX_MS = 120_000;
export const DURATION_TOLERANCE_SEC = 0.35;

const even = (value: number) => Math.max(2, Math.round(value / 2) * 2);

/**
 * 1080p 並且保留長寬比。橫向最長 1920×1080，直向最長 1080×1920。
 * 不會只把高度壓到 1080 而把直向影片壓扁。
 */
export function frameSize(width: number, height: number): { width: number; height: number } {
  if (!(width > 0) || !(height > 0)) return { width: 0, height: 0 };
  const landscape = width >= height;
  const maxWidth = landscape ? 1920 : 1080;
  const maxHeight = landscape ? 1080 : 1920;
  const scale = Math.min(1, maxWidth / width, maxHeight / height);
  return { width: even(width * scale), height: even(height * scale) };
}

export function fits1080(width: number, height: number): boolean {
  if (!(width > 0) || !(height > 0)) return false;
  const landscape = width >= height;
  const maxWidth = landscape ? 1920 : 1080;
  const maxHeight = landscape ? 1080 : 1920;
  return width <= maxWidth && height <= maxHeight;
}

/** 回傳整支都能壓完的牆鐘預算。太長就回 null，呼叫端必須拒絕而不是截斷。 */
export function processBudgetMs(durationSeconds: number): number | null {
  if (!Number.isFinite(durationSeconds) || !(durationSeconds > 0)) return null;
  const needed = Math.ceil(durationSeconds * 1000) + VIDEO_PROCESS_SLACK_MS;
  if (needed > VIDEO_PROCESS_MAX_MS) return null;
  return needed;
}

export function targetBitsPerSecond(durationSeconds: number, maxBytes = MAX_VIDEO_BYTES): number {
  const seconds = Number.isFinite(durationSeconds) && durationSeconds > 0 ? durationSeconds : 1;
  const bits = maxBytes * 8 * 0.85;
  return Math.max(250_000, Math.min(2_500_000, Math.floor(bits / seconds)));
}

export function durationMismatch(sourceSeconds: number, outputSeconds: number): string | null {
  if (!Number.isFinite(sourceSeconds) || !(sourceSeconds > 0)) return "讀不到原片長度，沒有上傳。請再試一次。";
  if (!Number.isFinite(outputSeconds) || !(outputSeconds > 0)) return "壓完讀不到長度，沒有上傳。請再試一次。";
  if (outputSeconds < sourceSeconds - DURATION_TOLERANCE_SEC) return "壓縮沒有保留整支影片，沒有上傳。請再試一次。";
  return null;
}

export type UploadPlan =
  | { action: "original" }
  | { action: "compress"; width: number; height: number; budgetMs: number; bitsPerSecond: number }
  | { action: "reject"; message: string };

export function uploadPlan(input: { width: number; height: number; bytes: number; durationSeconds: number }): UploadPlan {
  if (!(input.width > 0) || !(input.height > 0)) return { action: "reject", message: "讀不到影片尺寸，沒有上傳。請再試一次。" };
  if (!Number.isFinite(input.durationSeconds) || !(input.durationSeconds > 0)) {
    return { action: "reject", message: "讀不到原片長度，沒有上傳。請再試一次。" };
  }
  const fits = fits1080(input.width, input.height);
  if (fits && input.bytes <= MAX_VIDEO_BYTES) return { action: "original" };
  const budgetMs = processBudgetMs(input.durationSeconds);
  if (budgetMs == null) {
    return { action: "reject", message: "這支影片太長，沒辦法在時限內整支壓完。沒有上傳。請再試一次或改用較短的影片。" };
  }
  const size = frameSize(input.width, input.height);
  return {
    action: "compress",
    width: size.width,
    height: size.height,
    budgetMs,
    bitsPerSecond: targetBitsPerSecond(input.durationSeconds),
  };
}
