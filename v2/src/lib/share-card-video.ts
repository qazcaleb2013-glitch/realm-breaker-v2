import {
  SHARE_CARD_HEIGHT,
  SHARE_CARD_WIDTH,
  renderShareCard,
} from "@/lib/share-card-render";
import { shareCardFilename, type ShareCardData, type ShareCardOptions } from "@/lib/share-card";

/** 影片疊加匯出最長秒數（避免檔案過大與手機記憶體吃緊）。 */
export const MAX_VIDEO_EXPORT_SECONDS = 60;

/** 匯出目標幀率。 */
export const VIDEO_EXPORT_FPS = 30;

/**
 * 影片匯出 MIME 偏好清單：
 * - iOS Safari 17+ 與新版 Chrome 優先輸出 MP4（H.264 + AAC），最容易直接發佈至 IG 限動；
 * - 其餘瀏覽器退回 WebM（VP9 / VP8 + Opus）。
 */
export const VIDEO_EXPORT_MIME_CANDIDATES = [
  "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
  "video/mp4;codecs=avc1,mp4a.40.2",
  "video/mp4;codecs=avc1.42E01E",
  "video/mp4",
  "video/webm;codecs=vp9,opus",
  "video/webm;codecs=vp8,opus",
  "video/webm;codecs=vp9",
  "video/webm;codecs=vp8",
  "video/webm",
] as const;

export function pickVideoExportMime(isSupported: (mime: string) => boolean): string | null {
  return (
    VIDEO_EXPORT_MIME_CANDIDATES.find((mime) => {
      try {
        return isSupported(mime);
      } catch {
        return false;
      }
    }) ?? null
  );
}

/** 決定 9:16 匯出解析度（最長邊不超過 1920，確保偶數寬高）：高解析來源輸出 1080×1920，較小來源輸出 720×1280。 */
export function resolveVideoExportSize(srcW: number, srcH: number): { width: number; height: number } {
  const longEdge = Math.max(srcW, srcH);
  if (longEdge >= 1280) return { width: 1080, height: 1920 };
  return { width: 720, height: 1280 };
}

export function videoExportSupported(): boolean {
  if (typeof window === "undefined") return false;
  if (typeof MediaRecorder === "undefined") return false;
  if (typeof HTMLCanvasElement === "undefined" || !("captureStream" in HTMLCanvasElement.prototype)) return false;
  return pickVideoExportMime((m) => MediaRecorder.isTypeSupported(m)) !== null;
}

export interface VideoOverlayExportInput {
  sourceFile: File;
  card: ShareCardData;
  options: ShareCardOptions;
  logo: HTMLImageElement | ImageBitmap | null;
  onProgress: (pct: number) => void;
  signal?: { aborted: boolean };
}

export interface VideoOverlayExportResult {
  file: File;
  url: string;
  mimeType: string;
  ext: "mp4" | "webm";
  width: number;
  height: number;
  durationSec: number;
  clipped: boolean;
  hasAudio: boolean;
}

function drawCoverVideoFrame(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  outW: number,
  outH: number,
) {
  const sw = video.videoWidth;
  const sh = video.videoHeight;
  if (!sw || !sh) return;
  const targetRatio = outW / outH;
  const srcRatio = sw / sh;
  let sx = 0;
  let sy = 0;
  let cropW = sw;
  let cropH = sh;
  if (srcRatio > targetRatio) {
    cropW = sh * targetRatio;
    sx = (sw - cropW) / 2;
  } else {
    cropH = sw / targetRatio;
    sy = (sh - cropH) / 2;
  }
  ctx.drawImage(video, sx, sy, cropW, cropH, 0, 0, outW, outH);
}

/**
 * 在瀏覽器端將打卡圖版型（官方標誌加數據）燒進學生選取的影片中。
 * - 完全離線於本機處理，不上傳伺服器
 * - 輸出 9:16（最長邊 1920，依來源自動選 1080×1920 或 720×1280）
 * - 透過 Web Audio API 盡量保留原影片音軌（不從喇叭外放）
 * - 超過 60 秒僅匯出前 60 秒並回報 clipped: true
 */
export async function exportVideoWithOverlay({
  sourceFile,
  card,
  options,
  logo,
  onProgress,
  signal,
}: VideoOverlayExportInput): Promise<VideoOverlayExportResult> {
  if (typeof MediaRecorder === "undefined") {
    throw new Error("目前瀏覽器不支援影片匯出，請改用透明貼紙 PNG 套用到限動影片。");
  }
  const mime = pickVideoExportMime((m) => MediaRecorder.isTypeSupported(m));
  if (!mime) {
    throw new Error("目前瀏覽器不支援 MP4 或 WebM 錄製，建議改用透明貼紙 PNG。");
  }

  const ext: "mp4" | "webm" = mime.startsWith("video/mp4") ? "mp4" : "webm";
  const srcUrl = URL.createObjectURL(sourceFile);

  // 掛入畫面但不可見，避免 iOS Safari 暫停離屏 <video> 解碼
  const video = document.createElement("video");
  video.playsInline = true;
  video.preload = "auto";
  video.muted = false;
  video.volume = 1;
  video.crossOrigin = "anonymous";
  video.src = srcUrl;
  video.style.cssText = "position:fixed;left:0;bottom:0;width:2px;height:2px;opacity:0.01;pointer-events:none;";
  document.body.appendChild(video);

  let audioCtx: AudioContext | null = null;
  let rafId = 0;

  const cleanupSource = () => {
    if (rafId) cancelAnimationFrame(rafId);
    try {
      video.pause();
      video.removeAttribute("src");
      video.load();
      video.remove();
    } catch {
      /* 忽略清理錯誤 */
    }
    URL.revokeObjectURL(srcUrl);
    if (audioCtx) {
      void audioCtx.close().catch(() => undefined);
      audioCtx = null;
    }
  };

  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("讀取影片逾時，請換一段影片再試。")), 15_000);
      video.onloadedmetadata = () => {
        clearTimeout(timer);
        resolve();
      };
      video.onerror = () => {
        clearTimeout(timer);
        reject(new Error("無法讀取這段影片，請確認格式為 MP4、MOV 或 WebM。"));
      };
    });

    const sw = video.videoWidth;
    const sh = video.videoHeight;
    const rawDuration = video.duration;
    if (!sw || !sh || !Number.isFinite(rawDuration) || rawDuration <= 0) {
      throw new Error("影片格式或長度異常，請改選其他影片。");
    }

    const clipped = rawDuration > MAX_VIDEO_EXPORT_SECONDS;
    const targetDuration = Math.min(rawDuration, MAX_VIDEO_EXPORT_SECONDS);
    const { width: outW, height: outH } = resolveVideoExportSize(sw, sh);

    // 預先繪製一次 1080×1920 疊加層（含淡暗色上下保護漸層＋官方標誌＋數據）
    const overlayCanvas = document.createElement("canvas");
    overlayCanvas.width = SHARE_CARD_WIDTH;
    overlayCanvas.height = SHARE_CARD_HEIGHT;
    renderShareCard({
      canvas: overlayCanvas,
      card,
      options: { ...options, transparent: false },
      photo: null,
      logo,
      videoOverlay: true,
    });

    const outCanvas = document.createElement("canvas");
    outCanvas.width = outW;
    outCanvas.height = outH;
    const outCtx = outCanvas.getContext("2d", { alpha: false });
    if (!outCtx) throw new Error("瀏覽器不支援畫布繪製。");

    const canvasStream = outCanvas.captureStream(VIDEO_EXPORT_FPS);
    const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];

    // 透過 Web Audio API 擷取原影片音軌（相容 Chrome 與 Safari，且不會從手機喇叭外放）
    let hasAudio = false;
    try {
      const AudioCtxCtor =
        window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtxCtor) {
        audioCtx = new AudioCtxCtor();
        if (audioCtx.state === "suspended") {
          await audioCtx.resume().catch(() => undefined);
        }
        const sourceNode = audioCtx.createMediaElementSource(video);
        const destNode = audioCtx.createMediaStreamDestination();
        sourceNode.connect(destNode);
        const audioTracks = destNode.stream.getAudioTracks();
        if (audioTracks.length > 0) {
          tracks.push(...audioTracks);
          hasAudio = true;
        }
      }
    } catch {
      // 若瀏覽器環境無法建立音軌，退回純影像匯出不中斷流程
      video.muted = true;
    }

    const combinedStream = new MediaStream(tracks);
    const videoBitrate = outW >= 1080 ? 5_500_000 : 3_200_000;
    const recorder = new MediaRecorder(combinedStream, {
      mimeType: mime,
      videoBitsPerSecond: videoBitrate,
    });

    const chunks: Blob[] = [];
    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };

    const stoppedPromise = new Promise<void>((resolve, reject) => {
      recorder.onstop = () => resolve();
      recorder.onerror = () => reject(new Error("影片錄製過程發生錯誤，請再試一次。"));
    });

    // 確保起始畫面從 0 秒開始
    video.currentTime = 0;
    await new Promise<void>((resolve) => {
      if (video.readyState >= 2) return resolve();
      const t = setTimeout(resolve, 1500);
      video.oncanplay = () => {
        clearTimeout(t);
        resolve();
      };
    });

    if (signal?.aborted) throw new Error("已取消影片匯出");

    // 先繪製第 1 幀避免開頭黑畫面
    drawCoverVideoFrame(outCtx, video, outW, outH);
    outCtx.drawImage(overlayCanvas, 0, 0, outW, outH);

    onProgress(1);
    recorder.start(250);

    await new Promise<void>((resolve, reject) => {
      let finished = false;
      const finish = (err?: Error) => {
        if (finished) return;
        finished = true;
        if (rafId) cancelAnimationFrame(rafId);
        video.pause();
        if (err) reject(err);
        else resolve();
      };

      const renderFrame = () => {
        if (finished) return;
        if (signal?.aborted) {
          finish(new Error("已取消影片匯出"));
          return;
        }
        drawCoverVideoFrame(outCtx, video, outW, outH);
        outCtx.drawImage(overlayCanvas, 0, 0, outW, outH);

        const pct = Math.min(99, Math.max(1, Math.round((video.currentTime / targetDuration) * 100)));
        onProgress(pct);

        if (video.ended || video.currentTime >= targetDuration) {
          finish();
          return;
        }
        rafId = requestAnimationFrame(renderFrame);
      };

      video.onended = () => finish();
      video.onerror = () => finish(new Error("影片播放中斷，請再試一次。"));

      void video.play().then(
        () => {
          rafId = requestAnimationFrame(renderFrame);
        },
        () => {
          // 若未靜音自動播放受限，自動退回靜音重試，確保仍能順利完成匯出
          video.muted = true;
          hasAudio = false;
          void video.play().then(
            () => {
              rafId = requestAnimationFrame(renderFrame);
            },
            () => finish(new Error("瀏覽器無法播放這段影片，請點一次按鈕再試。")),
          );
        },
      );
    });

    if (recorder.state !== "inactive") {
      recorder.stop();
    }
    await stoppedPromise;

    for (const track of combinedStream.getTracks()) track.stop();

    if (signal?.aborted) throw new Error("已取消影片匯出");
    if (chunks.length === 0) throw new Error("無法產生影片檔案，請換一段影片或使用透明貼紙 PNG。");

    const cleanMime = ext === "mp4" ? "video/mp4" : "video/webm";
    const blob = new Blob(chunks, { type: cleanMime });
    const filename = shareCardFilename(card, false, ext);
    const outFile = new File([blob], filename, { type: cleanMime });
    const url = URL.createObjectURL(blob);
    onProgress(100);

    return {
      file: outFile,
      url,
      mimeType: cleanMime,
      ext,
      width: outW,
      height: outH,
      durationSec: Math.round(targetDuration * 10) / 10,
      clipped,
      hasAudio,
    };
  } finally {
    cleanupSource();
  }
}
