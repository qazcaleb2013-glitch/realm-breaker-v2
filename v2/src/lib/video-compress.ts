/**
 * 上傳前在手機上把影片壓成審片夠用、傳得快的等級：短邊不超過 1080、約 5 Mbps、幀率上限 30。
 * 30 秒約 19MB（舊版 8 Mbps＋60 幀 ×1.5 約 45MB，健身房網路傳太久）。
 * 做法一（優先）：<video> 逐幀播放 → canvas → WebCodecs 編碼 → mp4-muxer 封裝。
 *   iOS Safari 16.4+ 有 VideoEncoder（video only），但實際編碼仍可能失敗（codec 設定被拒等），
 *   以前失敗就靜默改傳 90-113MB 原檔，這是上傳慢的主因。
 * 做法二（fallback）：MediaRecorder + canvas.captureStream 即時轉碼，Safari 錄 MP4（H.264），
 *   其他瀏覽器退 WebM；後端接受 video/*、Drive 預覽可播。聲音不保留（與舊版一致）。
 * 兩種都失敗才回傳 null，由呼叫端改傳原檔並在 UI 明確提示，不再靜默。
 */
import { ArrayBufferTarget, Muxer } from "mp4-muxer";

/** 小於這個大小就不壓縮（已經夠小，壓了只是浪費時間）。 */
export const SKIP_UNDER_BYTES = 15 * 1024 * 1024;

/** 審片不需要 60 幀，上限 30 幀省一半位元率。 */
export const MAX_FPS = 30;
export function capFps(fps: number): number {
  return Math.max(1, Math.min(MAX_FPS, Math.round(fps) || MAX_FPS));
}

/** 輸出尺寸：短邊最多 1080，維持比例，寬高取偶數。 */
export function targetSize(w: number, h: number, shortMax = 1080): { width: number; height: number } {
  const short = Math.min(w, h);
  const scale = short > shortMax ? shortMax / short : 1;
  const even = (n: number) => Math.max(2, Math.round((n * scale) / 2) * 2);
  return { width: even(w), height: even(h) };
}

/** 位元率（bps）：1080p 約 5 Mbps，小尺寸依像素比例縮小，幀率已上限 30 不再加成。 */
export function targetBitrate(width: number, height: number, fps: number): number {
  void fps;
  const base = 5_000_000 * ((width * height) / (1920 * 1080));
  return Math.round(Math.max(1_200_000, Math.min(8_000_000, base)));
}

export type CompressMethod = "webcodecs" | "mediarecorder";

export interface CompressEnv {
  webCodecs: boolean;
  mediaRecorder: boolean;
  captureStream: boolean;
}

/** 壓縮路徑選擇：WebCodecs 優先，不可用才 MediaRecorder，都不行回 null。 */
export function pickCompressMethod(env: CompressEnv): CompressMethod | null {
  if (env.webCodecs) return "webcodecs";
  if (env.mediaRecorder && env.captureStream) return "mediarecorder";
  return null;
}

function currentEnv(): CompressEnv {
  return {
    webCodecs: typeof window !== "undefined" && typeof VideoEncoder !== "undefined" && typeof VideoFrame !== "undefined"
      && typeof HTMLVideoElement !== "undefined" && "requestVideoFrameCallback" in HTMLVideoElement.prototype,
    mediaRecorder: typeof window !== "undefined" && typeof MediaRecorder !== "undefined",
    captureStream: typeof HTMLCanvasElement !== "undefined" && "captureStream" in HTMLCanvasElement.prototype,
  };
}

export function compressSupported(): boolean {
  return pickCompressMethod(currentEnv()) !== null;
}

/** MediaRecorder 格式偏好：Safari 的 MP4/H.264 優先，最後才 WebM。 */
export const RECORDER_MIME_CANDIDATES = [
  "video/mp4;codecs=avc1.42E01E",
  "video/mp4;codecs=avc1",
  "video/mp4",
  "video/webm;codecs=vp9",
  "video/webm;codecs=vp8",
  "video/webm",
];

export function pickRecorderMime(isSupported: (mime: string) => boolean): string | null {
  return RECORDER_MIME_CANDIDATES.find((m) => { try { return isSupported(m); } catch { return false; } }) ?? null;
}

const CODECS = [
  { mux: "avc" as const, enc: ["avc1.64002A", "avc1.640028", "avc1.4D4028", "avc1.42E01F", "avc1.64001F"] },
  { mux: "vp9" as const, enc: ["vp09.00.40.08"] },
];

async function pickCodec(width: number, height: number, bitrate: number, fps: number) {
  for (const c of CODECS) {
    for (const codec of c.enc) {
      for (const hw of ["prefer-hardware", "no-preference"] as const) {
        const cfg: VideoEncoderConfig = { codec, width, height, bitrate, framerate: fps, hardwareAcceleration: hw };
        try { if ((await VideoEncoder.isConfigSupported(cfg)).supported) return { mux: c.mux, cfg }; } catch { /* 下一個 */ }
      }
    }
  }
  return null;
}

export interface CompressResult { file: File; fps: number; width: number; height: number; method: CompressMethod }

/** 剪輯範圍（秒）。 */
export interface TrimRange { start: number; end: number }

interface LoadedVideo {
  video: HTMLVideoElement;
  width: number;
  height: number;
  duration: number;
  from: number;
  to: number;
  cleanup: () => void;
}

/**
 * 把影片載入並掛進 DOM（隱形）。iOS Safari 對離屏 <video> 的播放與逐幀回呼不可靠，
 * 掛進畫面（opacity 0、不擋觸控）是讓壓縮在 iPhone 上真的跑起來的關鍵。
 */
async function loadVideo(file: File, range?: TrimRange): Promise<LoadedVideo | null> {
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.muted = true; video.playsInline = true; video.preload = "auto"; video.src = url;
  video.style.cssText = "position:fixed;left:0;bottom:0;width:2px;height:2px;opacity:0;pointer-events:none;";
  document.body.appendChild(video);
  const cleanup = () => {
    video.pause(); video.removeAttribute("src"); video.load(); video.remove();
    URL.revokeObjectURL(url);
  };
  try {
    await new Promise<void>((res, rej) => {
      const t = setTimeout(() => rej(new Error("影片載入逾時")), 15_000);
      video.onloadedmetadata = () => { clearTimeout(t); res(); };
      video.onerror = () => { clearTimeout(t); rej(new Error("影片讀不進來")); };
    });
    const { videoWidth: sw, videoHeight: sh, duration } = video;
    if (!sw || !sh || !Number.isFinite(duration) || duration <= 0) { cleanup(); return null; }
    const { width, height } = targetSize(sw, sh);
    const from = range ? Math.max(0, Math.min(range.start, duration)) : 0;
    const to = range ? Math.max(from + 0.2, Math.min(range.end, duration)) : duration;
    return { video, width, height, duration, from, to, cleanup };
  } catch {
    cleanup();
    return null;
  }
}

async function seekTo(video: HTMLVideoElement, t: number): Promise<void> {
  if (Math.abs(video.currentTime - t) <= 0.01) return;
  await new Promise<void>((res) => {
    const timer = setTimeout(res, 3000);
    video.onseeked = () => { clearTimeout(timer); res(); };
    video.currentTime = t;
  });
}

/**
 * 壓縮。onProgress 0–100。回傳 null＝兩種方法都失敗（呼叫端改傳原檔並提示）。
 * 有 range 就只轉出這一段，存成一支新的短影片（原檔不上傳）。
 */
export async function compressVideo(file: File, onProgress: (pct: number) => void, signal?: { aborted: boolean }, range?: TrimRange): Promise<CompressResult | null> {
  const env = currentEnv();
  const method = pickCompressMethod(env);
  if (!method) return null;
  if (method === "webcodecs") {
    const r = await compressWebCodecs(file, onProgress, signal, range).catch(() => null);
    if (r) return r;
    if (signal?.aborted) return null;
    if (!(env.mediaRecorder && env.captureStream)) return null;
    onProgress(0);
  }
  return compressMediaRecorder(file, onProgress, signal, range).catch(() => null);
}

async function compressWebCodecs(file: File, onProgress: (pct: number) => void, signal?: { aborted: boolean }, range?: TrimRange): Promise<CompressResult | null> {
  const loaded = await loadVideo(file, range);
  if (!loaded) return null;
  const { video, width, height, from, to } = loaded;
  let encoder: VideoEncoder | null = null;
  try {
    const fps = capFps(await measureFps(video));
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
    await seekTo(video, from);
    let frames = 0, lastPresented = 0, rate = 1, firstTs: number | null = null, lastKey = -1e9, lastEncodedAt = -1e9;
    const minGap = 1 / fps - 0.002;
    await new Promise<void>((resolve, reject) => {
      const onFrame = (_now: number, md: VideoFrameCallbackMetadata) => {
        if (signal?.aborted) return reject(new Error("已取消"));
        if (encError) return reject(encError);
        if (md.mediaTime >= to) { video.pause(); return resolve(); }
        if (md.mediaTime >= from && md.mediaTime - lastEncodedAt >= minGap) {
          if (lastPresented && md.presentedFrames - lastPresented > 1 && rate > 0.25) { rate = Math.max(0.25, rate * 0.7); video.playbackRate = rate; }
          ctx.drawImage(video, 0, 0, width, height);
          const ts = Math.round(md.mediaTime * 1e6);
          if (firstTs === null) firstTs = ts;
          const frame = new VideoFrame(canvas, { timestamp: ts - firstTs, duration: Math.round(1e6 / fps) });
          const key = ts - lastKey >= 2e6;
          if (key) lastKey = ts;
          encoder!.encode(frame, { keyFrame: key });
          frame.close(); frames++;
          lastEncodedAt = md.mediaTime;
        }
        lastPresented = md.presentedFrames;
        onProgress(Math.min(99, Math.max(0, Math.round(((md.mediaTime - from) / (to - from)) * 100))));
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
    return { file: out, fps, width, height, method: "webcodecs" };
  } finally {
    try { encoder?.close(); } catch { /* 已關閉 */ }
    loaded.cleanup();
  }
}

/** MediaRecorder 即時轉碼：以原速播放、畫到 canvas、錄下串流。花的時間＝影片長度。 */
async function compressMediaRecorder(file: File, onProgress: (pct: number) => void, signal?: { aborted: boolean }, range?: TrimRange): Promise<CompressResult | null> {
  const mime = pickRecorderMime((m) => MediaRecorder.isTypeSupported(m));
  if (!mime) return null;
  const loaded = await loadVideo(file, range);
  if (!loaded) return null;
  const { video, width, height, from, to } = loaded;
  try {
    const fps = MAX_FPS;
    const canvas = document.createElement("canvas");
    canvas.width = width; canvas.height = height;
    const ctx = canvas.getContext("2d", { alpha: false })!;
    const stream = canvas.captureStream(fps);
    const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: targetBitrate(width, height, fps) });
    const chunks: Blob[] = [];
    recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    const stopped = new Promise<void>((res) => { recorder.onstop = () => res(); });
    await seekTo(video, from);
    ctx.drawImage(video, 0, 0, width, height);
    recorder.start(1000);
    let raf = 0;
    const draw = () => {
      ctx.drawImage(video, 0, 0, width, height);
      onProgress(Math.min(99, Math.max(0, Math.round(((video.currentTime - from) / (to - from)) * 100))));
      raf = requestAnimationFrame(draw);
    };
    await new Promise<void>((resolve, reject) => {
      const tick = () => {
        if (signal?.aborted) return reject(new Error("已取消"));
        if (video.ended || video.currentTime >= to) return resolve();
        setTimeout(tick, 200);
      };
      video.onerror = () => reject(new Error("影片播放中斷"));
      draw();
      video.playbackRate = 1;
      video.play().then(tick).catch(reject);
    }).finally(() => cancelAnimationFrame(raf));
    video.pause();
    if (recorder.state !== "inactive") recorder.stop();
    await stopped;
    stream.getTracks().forEach((t) => t.stop());
    if (!chunks.length) return null;
    const type = (recorder.mimeType || mime).split(";")[0];
    const ext = type.includes("webm") ? "webm" : "mp4";
    const out = new File(chunks, file.name.replace(/\.[^.]+$/, "") + `.${ext}`, { type });
    if (out.size === 0) return null;
    onProgress(100);
    return { file: out, fps, width, height, method: "mediarecorder" };
  } finally {
    loaded.cleanup();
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
