"use client";

import { useState } from "react";
import type { VideoComment } from "@/lib/domain";
import { formatKg } from "@/lib/labels";
import type { RirKey } from "@/lib/rpe-check";
import { RPE_LIFT_LABEL, type FeelLevel, type RpeVerdict } from "@/lib/rpe-profile";
import { SPEED_CHOICES, type SpeedKey } from "@/lib/schedule-board";
import type { LiftView } from "@/lib/session-view";
import { durationMismatch, uploadPlan } from "@/lib/video-frame";

const RIR: { key: RirKey; label: string }[] = [
  { key: "4+", label: "4+" },
  { key: "2-4", label: "2–4" },
  { key: "1", label: "1" },
  { key: "0", label: "0" },
];

const VERDICT_STYLE: Record<RpeVerdict, string> = {
  aligned: "text-done",
  rir_only: "text-brand",
  speed_off: "text-destructive",
  both_off: "text-destructive",
};

/** 主項頂組：速度／保留次數確認（不改 RPE，體感優先），以及頂組影片上傳。 */
export function TopSetCheck({
  lift,
  busy,
  onCheck,
}: {
  lift: LiftView;
  busy: boolean;
  onCheck: (id: string, speed: SpeedKey, rir: RirKey, velocityMs: number | null) => Promise<void>;
}) {
  const working = lift.sets.filter((set) => set.isWorkingSet && set.loadKg > 0);
  const top = working.reduce<(typeof working)[number] | null>((best, set) => (!best || set.loadKg >= best.loadKg ? set : best), null);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const [videoNote, setVideoNote] = useState<string | null>(null);
  const [speed, setSpeed] = useState<SpeedKey | null>(null);
  const [velocity, setVelocity] = useState("");
  if (!top || !lift.prescription.isMainLift) return null;
  const profile = lift.rpeProfile;
  const anchor = profile && top.rpe >= 6 ? profile.feelAnchors[Math.min(10, Math.round(top.rpe)) as FeelLevel] : null;
  const velocityValue = velocity.trim() ? Number(velocity) : null;
  const velocityBad = velocityValue != null && !(velocityValue > 0 && velocityValue <= 2);
  return (
    <div className="grid gap-2">
      {!top.topCheck ? (
        <div className="grid gap-2">
          <p className="text-[12px] text-muted-foreground">
            頂組確認，不改 RPE {formatKg(top.rpe)}
            {profile ? `（用你的${RPE_LIFT_LABEL[profile.lift]}量表）` : ""}
          </p>
          {anchor ? <p className="text-[12px] text-muted-foreground">你記的 {formatKg(top.rpe)}：{anchor}</p> : null}
          <div className="flex flex-wrap gap-2">
            {SPEED_CHOICES.map((item) => (
              <button
                key={item.key}
                type="button"
                title={item.hint}
                className={`h-9 rounded-full border px-3 text-[12px] ${speed === item.key ? "border-brand text-brand" : "border-[#2a2a2f]"}`}
                onClick={() => setSpeed(item.key)}
              >
                {item.label}
              </button>
            ))}
          </div>
          {speed ? <p className="text-[12px] text-muted-foreground">{SPEED_CHOICES.find((item) => item.key === speed)?.hint}</p> : null}
          {speed && profile?.velocity.at8 != null && profile.velocity.at10 != null ? (
            <label className="flex items-center gap-2 text-[12px] text-muted-foreground">
              實測速度（選填）
              <input
                inputMode="decimal"
                value={velocity}
                onChange={(event) => setVelocity(event.target.value)}
                placeholder="0.45"
                className="h-9 w-20 rounded-lg border border-border bg-transparent px-2 text-[15px] text-foreground"
              />
              m/s
            </label>
          ) : null}
          {velocityBad ? <p className="text-[12px] text-destructive">速度要是 0–2 m/s</p> : null}
          {speed ? (
            <div className="flex flex-wrap gap-2">
              {RIR.map((rir) => (
                <button
                  key={rir.key}
                  type="button"
                  disabled={busy || velocityBad}
                  className="h-9 rounded-full border border-[#2a2a2f] px-3 text-[12px]"
                  onClick={() => void onCheck(top.id, speed, rir.key, velocityBad ? null : velocityValue)}
                >
                  RIR {rir.label}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : (
        <p className={`text-[12px] ${VERDICT_STYLE[top.topCheck.verdict ?? (top.topCheck.consistent ? "aligned" : "speed_off")]}`}>
          頂組確認：{top.topCheck.message}
        </p>
      )}
      {dismissed === top.id ? null : (
        <div className="grid gap-2 rounded-xl bg-[#1c1c20] px-3 py-3">
          <p className="text-[15px]">這是今天的頂組，要拍嗎？</p>
          <div className="flex gap-3 text-[12px]">
            <label className="text-brand">
              拍攝／上傳
              <input
                type="file"
                accept="video/*"
                className="sr-only"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (!file) return;
                  void uploadTopVideo(file, top.id, setVideoNote);
                }}
              />
            </label>
            <button type="button" className="text-muted-foreground" onClick={() => setDismissed(top.id)}>略過</button>
          </div>
          {videoNote ? <p className="text-[12px] text-muted-foreground">{videoNote}</p> : null}
        </div>
      )}
      {top.video ? <OwnerVideo setId={top.id} initial={top.video.comments ?? []} /> : null}
    </div>
  );
}

function OwnerVideo({ setId, initial }: { setId: string; initial: VideoComment[] }) {
  const [comments, setComments] = useState(initial);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="grid gap-2">
      <video controls preload="metadata" className="w-full rounded-lg bg-black" src={`/api/student/videos/${setId}`} />
      {comments.map((comment) => (
        <p key={comment.id} className="text-[12px]">
          <span className="text-muted-foreground">{comment.role === "coach" ? "教練" : "學生"} {comment.authorName} · </span>
          {comment.text}
        </p>
      ))}
      <textarea value={text} onChange={(event) => setText(event.target.value)} placeholder="回覆教練" className="min-h-14 rounded-lg border border-border bg-transparent px-3 py-2 text-[15px]" />
      <button
        type="button"
        className="h-11 rounded-xl border border-border text-[15px]"
        onClick={() => {
          setError(null);
          void fetch(`/api/student/videos/${setId}/comments`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text }) })
            .then(async (response) => {
              const payload = (await response.json().catch(() => null)) as { error?: string; comments?: VideoComment[] } | null;
              if (!response.ok || !payload?.comments) {
                setError(payload?.error ?? "沒有送出");
                return;
              }
              setComments(payload.comments);
              setText("");
            })
            .catch(() => setError("沒有送出"));
        }}
      >
        送出留言
      </button>
      {error ? <p className="text-[12px] text-destructive">{error}</p> : null}
    </div>
  );
}

async function uploadTopVideo(file: File, setId: string, setNote: (text: string) => void) {
  setNote("正在處理影片…");
  try {
    const prepared = await prepareVideo(file);
    const body = new FormData();
    body.set("setId", setId);
    body.set("file", prepared.file, prepared.file.name);
    const response = await fetch("/api/student/videos", { method: "POST", body });
    const payload = (await response.json().catch(() => null)) as { error?: string } | null;
    if (!response.ok) {
      setNote(`上傳失敗：${payload?.error ?? "沒有存進去"}`);
      return;
    }
    setNote(prepared.note);
  } catch (error) {
    setNote(error instanceof Error ? `上傳失敗：${error.message}` : "上傳失敗");
  }
}

function prepareVideo(file: File): Promise<{ file: File; note: string }> {
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  video.src = url;
  let settled = false;
  return new Promise((resolve, reject) => {
    const finish = (error: Error | null, result?: { file: File; note: string }) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      URL.revokeObjectURL(url);
      video.pause();
      if (error) reject(error);
      else resolve(result!);
    };
    let timer = window.setTimeout(() => finish(new Error("讀不到影片，沒有上傳。請再試一次。")), 12_000);
    video.onerror = () => finish(new Error("這台瀏覽器讀不了這支影片，沒有上傳。請再試一次。"));
    video.onloadedmetadata = () => {
      const plan = uploadPlan({
        width: video.videoWidth,
        height: video.videoHeight,
        bytes: file.size,
        durationSeconds: video.duration,
      });
      if (plan.action === "reject") {
        finish(new Error(plan.message));
        return;
      }
      if (plan.action === "original") {
        finish(null, { file, note: "已上傳。尺寸已在 1080p 以內，整支都保留。" });
        return;
      }
      window.clearTimeout(timer);
      timer = window.setTimeout(() => finish(new Error("處理超過時間，整支沒有上傳。請再試一次。")), plan.budgetMs);
      void recordWhole(video, plan)
        .then(async (next) => {
          const outputSeconds = await measureDuration(next);
          const mismatch = durationMismatch(video.duration, outputSeconds);
          if (mismatch) {
            finish(new Error(mismatch));
            return;
          }
          finish(null, { file: next, note: "已上傳。已壓到 1080p，整支都保留。" });
        })
        .catch((error: unknown) => finish(error instanceof Error ? error : new Error("壓縮失敗，沒有上傳。請再試一次。")));
    };
  });
}

function measureDuration(file: File): Promise<number> {
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.preload = "auto";
  video.src = url;
  return new Promise((resolve, reject) => {
    const finish = (seconds: number | null) => {
      window.clearTimeout(timer);
      URL.revokeObjectURL(url);
      if (seconds != null && Number.isFinite(seconds) && seconds > 0) resolve(seconds);
      else reject(new Error("壓完讀不到長度，沒有上傳。請再試一次。"));
    };
    const timer = window.setTimeout(() => finish(null), 8_000);
    video.onerror = () => finish(null);
    video.onloadedmetadata = () => {
      if (Number.isFinite(video.duration) && video.duration > 0) {
        finish(video.duration);
        return;
      }
      // MediaRecorder 產出的 webm 常沒有長度，跳到尾端讓瀏覽器算出來。
      const onTime = () => {
        video.removeEventListener("timeupdate", onTime);
        finish(Number.isFinite(video.duration) ? video.duration : null);
      };
      video.addEventListener("timeupdate", onTime);
      video.currentTime = 1e10;
    };
  });
}

async function recordWhole(
  video: HTMLVideoElement,
  plan: { width: number; height: number; bitsPerSecond: number },
): Promise<File> {
  const canvas = document.createElement("canvas");
  if (!plan.width || typeof MediaRecorder === "undefined" || typeof canvas.captureStream !== "function") {
    throw new Error("這台瀏覽器不能把影片壓成 1080p，沒有上傳。請再試一次。");
  }
  canvas.width = plan.width;
  canvas.height = plan.height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("這台瀏覽器不能把影片壓成 1080p，沒有上傳。請再試一次。");
  const mime = MediaRecorder.isTypeSupported("video/webm;codecs=vp8") ? "video/webm;codecs=vp8" : "video/webm";
  if (!MediaRecorder.isTypeSupported(mime)) throw new Error("這台瀏覽器不能把影片壓成 1080p，沒有上傳。請再試一次。");
  const recorder = new MediaRecorder(canvas.captureStream(30), { mimeType: mime, videoBitsPerSecond: plan.bitsPerSecond });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (event) => {
    if (event.data.size > 0) chunks.push(event.data);
  };
  const stopped = new Promise<Blob>((resolve, reject) => {
    recorder.onerror = () => reject(new Error("壓縮失敗，沒有上傳。請再試一次。"));
    recorder.onstop = () => resolve(new Blob(chunks, { type: "video/webm" }));
  });
  const ended = new Promise<void>((resolve, reject) => {
    video.onended = () => resolve();
    video.onerror = () => reject(new Error("播放中斷，整支沒有上傳。請再試一次。"));
    video.onpause = () => {
      if (!video.ended) reject(new Error("處理中斷，整支沒有上傳。請再試一次。"));
    };
  });
  video.currentTime = 0;
  await video.play();
  recorder.start(250);
  const draw = () => {
    if (video.ended || video.paused) return;
    context.drawImage(video, 0, 0, plan.width, plan.height);
    window.requestAnimationFrame(draw);
  };
  draw();
  try {
    await ended;
  } finally {
    if (recorder.state !== "inactive") recorder.stop();
  }
  const blob = await stopped;
  if (!(blob.size > 0)) throw new Error("壓縮失敗，沒有上傳。請再試一次。");
  if (blob.size > 12 * 1024 * 1024) throw new Error("壓完整支之後仍超過 12MB，沒有上傳。請再試一次。");
  return new File([blob], "top.webm", { type: "video/webm" });
}
