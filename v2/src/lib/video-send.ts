import { ApiError } from "@/lib/client";
import { compressSupported, compressVideo, SKIP_UNDER_BYTES, type TrimRange } from "@/lib/video-compress";
import { queueVideo } from "@/lib/video-queue";
import { guessMime, uploadVideoFile, type VideoMeta } from "@/lib/video-upload";
import { syncAll } from "@/lib/sync";

export interface SendCallbacks { onPack: (pct: number | null) => void; onPct: (pct: number | null) => void }
export interface SendResult { queued: boolean; info: string; sizeMb: number }

const mb = (n: number) => Math.max(1, Math.round(n / 1048576));

/**
 * 剪輯／壓縮後上傳。有 range 就在手機上把那一段存成一支新影片（只傳這段）。
 * 沒網路或上傳中斷 → 存手機，連線後自動補傳。
 */
export async function sendVideo(original: File, range: TrimRange | null, meta: VideoMeta, label: string | undefined, cb: SendCallbacks): Promise<SendResult> {
  let file: File = original;
  let info = "";
  if (range) {
    if (!compressSupported()) throw new Error("這支手機沒辦法在 App 內剪輯，請先用手機相簿的「編輯」剪短再選");
    cb.onPack(0);
    const r = await compressVideo(original, (p) => cb.onPack(p), undefined, range);
    cb.onPack(null);
    if (!r) throw new Error("剪輯失敗，請先用手機相簿的「編輯」剪短再選");
    file = r.file;
    info = `已剪成 ${Math.round(range.end - range.start)} 秒的新影片（${mb(original.size)}MB → ${mb(file.size)}MB）`;
  } else if (original.size >= SKIP_UNDER_BYTES) {
    cb.onPack(0);
    const r = await compressVideo(original, (p) => cb.onPack(p));
    cb.onPack(null);
    if (r && r.file.size < original.size) { file = r.file; info = `已壓縮 ${mb(original.size)}MB → ${mb(file.size)}MB`; }
    else info = `這支沒壓縮到，檔案較大（${mb(original.size)}MB），上傳會比較久，請保持 App 開著`;
  }
  const mime = guessMime(file);
  let queued = typeof navigator !== "undefined" && navigator.onLine === false;
  if (!queued) {
    cb.onPct(0);
    try { await uploadVideoFile(file, mime, meta, (p) => cb.onPct(p)); }
    catch (e) { if (e instanceof ApiError) { cb.onPct(null); throw e; } queued = true; }
    cb.onPct(null);
  }
  if (queued) {
    await queueVideo(file, meta, label);
    void syncAll();
  }
  return { queued, info, sizeMb: mb(file.size) };
}
