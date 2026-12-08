import { liftOf } from "@/lib/analytics";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { findDef, libraryFor } from "@/lib/exercise-library";
import type { Database, Prescription, Video } from "@/lib/types";

/** 學員只需要錄深蹲／臥推／硬舉類主項的影片；輔助項不收（學員傳到教練的社群）。 */
export function videoAllowedFor(db: Database, studentId: string, rx: Pick<Prescription, "isMain" | "exercise">): boolean {
  // 動作庫有的，或名稱看得出是蹲／臥推／硬舉（例如「背蹲」）都算
  return rx.isMain && (!!findDef(libraryFor(db, studentId), rx.exercise) || liftOf(rx.exercise) !== null);
}

export const MAX_VIDEO_BYTES = 300 * 1024 * 1024;
const MEDIA_DIR = path.join(process.cwd(), "data", "media");

export function videoRejectReason(mime: unknown, size: unknown): string | null {
  if (typeof mime !== "string" || !mime.startsWith("video/")) return "只接受影片檔";
  if (typeof size !== "number" || !Number.isFinite(size) || size <= 0) return "檔案是空的";
  if (size > MAX_VIDEO_BYTES) return "影片超過 300MB，請先剪短或降低畫質";
  return null;
}

/**
 * 「上一次訓練影片」：同一個動作名稱、日期早於 date 的最新一支。
 * 沒有就回傳 null。
 */
export function lastVideoFor(db: Database, studentId: string, exercise: string, beforeDate: string): Video | null {
  return db.videos
    .filter((v) => v.studentId === studentId && v.status === "ready" && v.exercise === exercise && v.date < beforeDate)
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))[0] ?? null;
}

/** 這個使用者能不能看／管理這支影片的學員 */
export function canAccessStudent(db: Database, user: { role: string; profileId: string }, studentId: string): boolean {
  if (user.role === "student") return user.profileId === studentId;
  return db.students.some((s) => s.id === studentId && s.coachId === user.profileId);
}

// ---------- 本機開發用：沒有連接雲端硬碟時，存在 data/media ----------
export function saveLocal(id: string, bytes: Uint8Array) {
  mkdirSync(MEDIA_DIR, { recursive: true });
  writeFileSync(path.join(MEDIA_DIR, id), bytes);
}
export function readLocal(id: string): Buffer | null {
  try { return readFileSync(path.join(MEDIA_DIR, id)); } catch { return null; }
}

/** 本機影片的 Range 回應（Safari 播放需要）。 */
export function rangeResponse(bytes: Buffer, range: string | null, type: string): Response {
  const size = bytes.length;
  const base = { "content-type": type, "accept-ranges": "bytes" };
  const m = range ? /^bytes=(\d*)-(\d*)$/.exec(range.trim()) : null;
  if (!m || (m[1] === "" && m[2] === "")) {
    return new Response(new Uint8Array(bytes), { status: 200, headers: { ...base, "content-length": String(size) } });
  }
  const start = m[1] === "" ? Math.max(0, size - Number(m[2])) : Number(m[1]);
  const end = m[1] !== "" && m[2] !== "" ? Math.min(Number(m[2]), size - 1) : size - 1;
  if (start > end || start >= size) return new Response(null, { status: 416, headers: { "content-range": `bytes */${size}` } });
  const slice = bytes.subarray(start, end + 1);
  return new Response(new Uint8Array(slice), {
    status: 206, headers: { ...base, "content-length": String(slice.length), "content-range": `bytes ${start}-${end}/${size}` },
  });
}

const EXT: Record<string, string> = { "video/mp4": "mp4", "video/quicktime": "mov", "video/webm": "webm", "video/x-m4v": "m4v" };

/** 下載用檔名：日期 動作 備註（有的話）＋正確副檔名。 */
export function downloadName(v: { date: string; exercise: string; note: string; mime: string; id: string }): string {
  const ext = EXT[v.mime] ?? "mp4";
  const note = v.note ? `_${v.note.replace(/[\\/:*?"<>|]/g, "")}` : "";
  return `${v.date}_${v.exercise.replace(/[\\/:*?"<>|]/g, "")}${note}.${ext}`;
}

/**
 * 這支影片算不算 Top set。有標記就照標記；沒有標記的舊影片，看它綁的動作是不是 Top set 做法的主項，
 * 不是（或動作已刪除、教練傳的示範）就算非 Top set，2 個月後會自動刪除。
 */
export function resolveTopSet(db: Database, v: Pick<Video, "topSet" | "prescriptionId">): boolean {
  if (typeof v.topSet === "boolean") return v.topSet;
  const rx = v.prescriptionId ? db.prescriptions.find((p) => p.id === v.prescriptionId) : undefined;
  return !!rx && rx.isMain && rx.scheme === "topset";
}

export { VIDEO_RETENTION_DAYS, daysUntilPurge, expiredVideos } from "@/lib/video-retention";
