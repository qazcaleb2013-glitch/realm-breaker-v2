/**
 * 上傳前在手機上把影片壓成「IG 等級」：最長邊不超過 1080 的 H.264 MP4，幀率維持原樣、不裁切、不加速。
 * 做法：用 <video> 逐幀播放 → 畫到 canvas → WebCodecs 編碼 → mp4-muxer 封裝（moov 在檔頭，之後播放可邊下載邊播）。
 * 只在手機本機運算；不支援或失敗就回傳 null，由呼叫端改傳原檔。聲音不保留（健身房錄音沒用，檔案更小）。
 */
import { ArrayBufferTarget, Muxer } from "mp4-muxer";

/** 小於這個大小就不壓縮（已經夠小，壓了只是浪費時間）。 */
export const SKIP_UNDER_BYTES = 25 * 1024 * 1024;

/** IG 等級的輸出尺寸：短邊最多 1080，維持比例，寬高取偶數。 */
export function targetSize(w: number, h: number, shortMax = 1080): { width: number; height: number } {
  const short = Math.min(w, h);
  const scale = short > shortMax ? shortMax / short : 1;
  const even = (n: number) => Math.max(2, Math.round((n * scale) / 2) * 2);
  return { width: even(w), height: even(h) };
}

/** 位元率（bps）：1080p 約 8 Mbps，60 幀再加一些；小尺寸依像素比例縮小。 */
export function targetBitrate(width: number, height: number, fps: number): number {
  const base = 8_000_000 * ((width * height) / (1920 * 1080));
  const fpsFactor = fps > 40 ? 1.5 : 1;
  return Math.round(Math.max(1_500_000, Math.min(14_000_000, base * fpsFactor)));
}

export function compressSupported(): boolean {
  return typeof window !== "undefined" && typeof VideoEncoder !== "undefined" && typeof VideoFrame !== "undefined"
    && typeof HTMLVideoElement !== "undefined" && "requestVideoFrameCallback" in HTMLVideoElement.prototype;
}

const CODECS = [
  { mux: "avc" as const, enc: ["avc1.64002A", "avc1.640028", "avc1.4D4028", "avc1.42E01F"] },
  { mux: "vp9" as const, enc: ["vp09.00.40.08"] },
];

async function pickCodec(width: number, height: number, bitrate: number, fps: number) {
  for (const c of CODECS) {
    for (const codec of c.enc) {
      const cfg: VideoEncoderConfig = { codec, width, height, bitrate, framerate: fps };
      try { if ((await VideoEncoder.isConfigSupported(cfg)).supported) return { mux: c.mux, cfg }; } catch { /* 下一個 */ }
    }
  }
  return null;
}

export interface CompressResult { file: File; fps: number; width: number; height: number }

/** 剪輯範圍（秒）。 */
export interface TrimRange { start: number; end: number }

/**
 * 壓縮。onProgress 0–100。回傳 null＝不支援或失敗（呼叫端改傳原檔）。
 * 有 range 就只轉出這一段，存成一支新的短影片（原檔不上傳）。
 */
export async function compressVideo(file: File, onProgress: (pct: number) => void, signal?: { aborted: boolean }, range?: TrimRange): Promise<CompressResult | null> {
  if (!compressSupported()) return null;
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.muted = true; video.playsInline = true; video.preload = "auto"; video.src = url;
  let encoder: VideoEncoder | null = null;
  try {
    await new Promise<void>((res, rej) => { video.onloadedmetadata = () => res(); video.onerror = () => rej(new Error("影片讀不進來")); });
    const { videoWidth: sw, videoHeight: sh, duration } = video;
    if (!sw || !sh || !Number.isFinite(duration) || duration <= 0) return null;
    const { width, height } = targetSize(sw, sh);

    // 先試播一小段量出原本的幀率
    const fps = await measureFps(video);
    const bitrate = targetBitrate(width, height, fps);
    const picked = await pickCodec(width, height, bitrate, fps);
    if (!picked) return null;

    const canvas = document.createElement("canvas");
    canvas.width = width; canvas.height = height;
    const ctx = canvas.getContext("2d", { alpha: false })!;
    const target = new ArrayBufferTarget();
    const muxer = new Muxer({ target, video: { codec: picked.mux, width, height, frameRate: fps }, fastStart: "in-memory" });
    let encError: Error | null = null;
    encoder = new VideoEncoder({
      output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
      error: (e) => { encError = e instanceof Error ? e : new Error(String(e)); },
    });
    encoder.configure(picked.cfg);

    const from = range ? Math.max(0, Math.min(range.start, duration)) : 0;
    const to = range ? Math.max(from + 0.2, Math.min(range.end, duration)) : duration;
    if (Math.abs(video.currentTime - from) > 0.01) {
      await new Promise<void>((res) => { video.onseeked = () => res(); video.currentTime = from; });
    }

    let frames = 0, lastPresented = 0, rate = 1, firstTs: number | null = null, lastKey = -1e9;
    await new Promise<void>((resolve, reject) => {
      const onFrame = (_now: number, md: VideoFrameCallbackMetadata) => {
        if (signal?.aborted) return reject(new Error("已取消"));
        if (encError) return reject(encError);
        if (md.mediaTime >= to) { video.pause(); return resolve(); }
        // 有跳過畫格就放慢播放，確保每一格都編碼到（維持幀率）
        if (lastPresented && md.presentedFrames - lastPresented > 1 && rate > 0.25) { rate = Math.max(0.25, rate * 0.7); video.playbackRate = rate; }
        lastPresented = md.presentedFrames;
        ctx.drawImage(video, 0, 0, width, height);
        const ts = Math.round(md.mediaTime * 1e6);
        if (firstTs === null) firstTs = ts;
        const frame = new VideoFrame(canvas, { timestamp: ts - firstTs, duration: Math.round(1e6 / fps) });
        const key = ts - lastKey >= 2e6;
        if (key) lastKey = ts;
        encoder!.encode(frame, { keyFrame: key });
        frame.close(); frames++;
        onProgress(Math.min(99, Math.max(0, Math.round(((md.mediaTime - from) / (to - from)) * 100))));
        // 編碼跟不上就暫停等它
        if (encoder!.encodeQueueSize > 6) { video.pause(); void waitQueue(encoder!).then(() => { if (!video.ended && video.currentTime < to) void video.play(); }); }
        video.requestVideoFrameCallback(onFrame);
      };
      video.onended = () => resolve();
      video.onerror = () => reject(new Error("影片播放中斷"));
      video.requestVideoFrameCallback(onFrame);
      video.playbackRate = 1;
      video.play().catch(reject);
    });
    if (frames < 2) return null;
    await encoder.flush();
    muxer.finalize();
    const out = new File([target.buffer], file.name.replace(/\.[^.]+$/, "") + ".mp4", { type: "video/mp4" });
    onProgress(100);
    return { file: out, fps, width, height };
  } catch {
    return null;
  } finally {
    try { encoder?.close(); } catch { /* 已關閉 */ }
    video.pause(); video.removeAttribute("src"); video.load();
    URL.revokeObjectURL(url);
  }
}

async function waitQueue(enc: VideoEncoder) {
  while (enc.state === "configured" && enc.encodeQueueSize > 2) await new Promise((r) => setTimeout(r, 20));
}

/** 播放約 0.6 秒，用相鄰畫格的 mediaTime 差量出幀率，四捨五入到常見值。 */
async function measureFps(video: HTMLVideoElement): Promise<number> {
  const times: number[] = [];
  await new Promise<void>((resolve) => {
    const onFrame = (_n: number, md: VideoFrameCallbackMetadata) => {
      times.push(md.mediaTime);
      if (times.length >= 14) return resolve();
      video.requestVideoFrameCallback(onFrame);
    };
    video.requestVideoFrameCallback(onFrame);
    video.play().catch(() => resolve());
    setTimeout(resolve, 1500);
  });
  video.pause();
  const deltas = times.slice(1).map((t, i) => t - times[i]).filter((d) => d > 0).sort((a, b) => a - b);
  if (!deltas.length) return 30;
  return snapFps(1 / deltas[Math.floor(deltas.length / 2)]);
}

export function snapFps(raw: number): number {
  const common = [24, 25, 30, 48, 50, 60, 120, 240];
  return common.reduce((best, c) => (Math.abs(c - raw) < Math.abs(best - raw) ? c : best), 30);
}
