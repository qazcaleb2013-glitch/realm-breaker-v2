import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { put as blobPut } from "@vercel/blob";
import { MAX_VIDEO_BYTES } from "@/lib/video-limits";

export { MAX_VIDEO_BYTES };

const TYPES = new Set(["video/mp4", "video/webm", "video/quicktime"]);

export const VIDEO_STORAGE_UNAVAILABLE =
  "這次部署沒有影片儲存，檔案沒有寫入。要上傳請在部署環境設定既有的 BLOB_READ_WRITE_TOKEN。本機開發才會改存 data/media。";

export type VideoStorageMode = "blob" | "local" | "unavailable";

export function videoStorageMode(env: NodeJS.ProcessEnv = process.env): VideoStorageMode {
  if (env.BLOB_READ_WRITE_TOKEN) return "blob";
  if (env.NODE_ENV === "production") return "unavailable";
  return "local";
}

export function videoConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return videoStorageMode(env) === "blob";
}

export function videoRejectReason(input: { bytes: number; type: string; top: boolean }): string | null {
  if (!input.top) return "只有頂組或最重的一組可以上傳";
  if (!TYPES.has(input.type)) return "只接受 mp4、webm 或 quicktime";
  if (!(input.bytes > 0)) return "檔案是空的";
  if (input.bytes > MAX_VIDEO_BYTES) return "檔案超過 12MB，請先壓到 1080p 以內";
  return null;
}

type BlobWriter = (
  pathname: string,
  body: Buffer,
  options: { access: "private"; addRandomSuffix: false; allowOverwrite: true; contentType: string },
) => Promise<{ pathname: string; url: string }>;

export async function saveSetVideo(
  id: string,
  bytes: Uint8Array,
  type: string,
  deps: { env?: NodeJS.ProcessEnv; put?: BlobWriter } = {},
): Promise<{ pathname: string; url: string; stored: "blob" | "local" }> {
  const env = deps.env ?? process.env;
  const mode = videoStorageMode(env);
  if (mode === "unavailable") throw new Error(VIDEO_STORAGE_UNAVAILABLE);
  const pathname = `videos/${id}`;
  if (mode === "blob") {
    const write = deps.put ?? blobPut;
    const blob = await write(pathname, Buffer.from(bytes), {
      access: "private",
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: type,
    });
    return { pathname: blob.pathname, url: blob.url, stored: "blob" };
  }
  const dir = path.join(process.cwd(), "data", "media");
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, id), bytes);
  return { pathname, url: `/api/student/videos/${id}`, stored: "local" };
}

export function videoByteResponse(bytes: Buffer, range: string | null, contentType: string): Response {
  const size = bytes.length;
  const base = { "content-type": contentType, "accept-ranges": "bytes" };
  if (!range) {
    return new Response(new Uint8Array(bytes), { status: 200, headers: { ...base, "content-length": String(size) } });
  }
  const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
  if (!match || (match[1] === "" && match[2] === "")) {
    return new Response(null, { status: 416, headers: { "content-range": `bytes */${size}` } });
  }
  const start = match[1] === "" ? Math.max(0, size - Number(match[2])) : Number(match[1]);
  const end = match[1] !== "" && match[2] !== "" ? Number(match[2]) : match[1] === "" ? size - 1 : size - 1;
  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= size) {
    return new Response(null, { status: 416, headers: { "content-range": `bytes */${size}` } });
  }
  const last = Math.min(end, size - 1);
  const slice = bytes.subarray(start, last + 1);
  return new Response(new Uint8Array(slice), {
    status: 206,
    headers: {
      ...base,
      "content-length": String(slice.length),
      "content-range": `bytes ${start}-${last}/${size}`,
    },
  });
}

export function readLocalVideo(id: string): Buffer | null {
  try {
    return readFileSync(path.join(process.cwd(), "data", "media", id));
  } catch {
    return null;
  }
}
