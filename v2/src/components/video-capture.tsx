"use client";

import { useEffect, useRef, useState } from "react";
import { ApiError } from "@/lib/client";
import { haptic } from "@/lib/haptics";
import { compressSupported, type TrimRange } from "@/lib/video-compress";
import { sendVideo } from "@/lib/video-send";
import { queueVideo } from "@/lib/video-queue";
import { syncAll } from "@/lib/sync";
import { clampRange, defaultRange, isWhole, secLabel, TRIM_MAX_SEC, TRIM_SUGGEST_SEC, TRIM_TAIL_SEC, trimLevel } from "@/lib/video-trim";
import { captureVideoMeta, type VideoMeta } from "@/lib/video-upload";

export interface CaptureTarget {
  prescriptionId?: string;
  studentId?: string;
  /** 教練上傳時自己填的動作名稱 */
  exercise?: string;
  /** 存手機時顯示用 */
  exerciseLabel?: string;
  defaultTop?: boolean;
  /** 這支影片拍的是第幾組 */
  setNo?: number | null;
  /** 剪輯畫面要不要顯示備註與 Top set（教練端在外面填） */
  showMeta?: boolean;
  note?: string;
}

/**
 * 剪輯＋上傳畫面（從下方滑出）。
 * 選一段 → 手機把那段存成新的短影片 → 只上傳這段。超過 60 秒不能傳，超過 20 秒會提醒。
 */
export function TrimSheet({ file, target, onClose, onDone }: { file: File; target: CaptureTarget; onClose: () => void; onDone: () => void }) {
  const [url] = useState(() => URL.createObjectURL(file));
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  const ref = useRef<HTMLVideoElement>(null);
  const [duration, setDuration] = useState(0);
  const [range, setRange] = useState<TrimRange>({ start: 0, end: 0 });
  const [note, setNote] = useState(target.note ?? "");
  const [top, setTop] = useState(target.defaultTop ?? false);
  const [pack, setPack] = useState<number | null>(null);
  const [pct, setPct] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [loadErr, setLoadErr] = useState(false);
  const canTrim = compressSupported();
  const busy = pack !== null || pct !== null;
  const len = Math.max(0, range.end - range.start);
  const level = trimLevel(len);
  const whole = duration > 0 && isWhole(range, duration);
  const tooLongNoTrim = !canTrim && duration > TRIM_MAX_SEC;

  function onMeta() {
    const d = ref.current?.duration ?? 0;
    if (!Number.isFinite(d) || d <= 0) return;
    setDuration(d);
    const r = canTrim ? defaultRange(d) : { start: 0, end: d };
    setRange(r);
    if (ref.current) ref.current.currentTime = r.start;
  }
  function move(which: "start" | "end", v: number) {
    const r = clampRange({ ...range, [which]: v }, duration, which);
    setRange(r);
    if (ref.current) { ref.current.pause(); ref.current.currentTime = which === "start" ? r.start : r.end; }
  }
  function playRange() {
    const v = ref.current;
    if (!v) return;
    v.currentTime = range.start;
    void v.play();
  }
  function onTime() {
    const v = ref.current;
    if (v && canTrim && !v.paused && v.currentTime >= range.end) { v.pause(); v.currentTime = range.start; }
  }
  function tail() {
    const r = clampRange({ start: Math.max(0, duration - TRIM_TAIL_SEC), end: duration }, duration, "start");
    setRange(r);
    if (ref.current) ref.current.currentTime = r.start;
  }

  async function confirm() {
    setError("");
    ref.current?.pause();
    const meta: VideoMeta = captureVideoMeta(target, { note: target.showMeta === false ? target.note ?? "" : note, topSet: top });
    try {
      const r = await sendVideo(file, canTrim && !whole ? range : null, meta, target.exerciseLabel, { onPack: setPack, onPct: setPct });
      haptic("success");
      if (r.queued) setDone(`${r.info ? `${r.info}。` : ""}目前沒有穩定的網路：影片（${r.sizeMb}MB）已存在手機，連上網路後會自動上傳。請先別關掉 App，也不要登出。`);
      else if (r.info.includes("沒壓縮到")) { onDone(); setDone(`${r.info}。已上傳完成。`); }
      else { onDone(); onClose(); }
    } catch (e) {
      setPack(null); setPct(null);
      setError(e instanceof ApiError || e instanceof Error ? e.message : "上傳失敗，請再試一次");
    }
  }

  const pos = (t: number) => (duration ? `${(t / duration) * 100}%` : "0%");
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60" role="dialog" aria-label="剪輯影片">
      <div className="fade-up max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-card p-4 pb-[calc(20px+var(--rb-safe-bottom))] scroll-pb-[calc(20px+var(--rb-safe-bottom))]">
        <div className="flex items-baseline justify-between">
          <h2 className="font-bold">剪影片{target.exerciseLabel ? `・${target.exerciseLabel}` : ""}</h2>
          {!busy && <button type="button" onClick={onClose} className="text-sm text-muted">取消</button>}
        </div>
        <video ref={ref} src={url} className="mt-2 max-h-[38vh] w-full rounded-lg bg-black" playsInline muted controls={!canTrim}
          onLoadedMetadata={onMeta} onTimeUpdate={onTime} onError={() => setLoadErr(true)} />
        {loadErr && <p className="mt-1 text-xs text-brand">這支影片在手機上預覽不了，可以直接上傳。</p>}

        {canTrim && duration > 0 && (
          <div className="mt-3">
            <p className="text-xs text-muted">拉左右兩個把手，框出要留的那一段</p>
            <div className="dual-range relative mt-2 h-12">
              <div className="absolute inset-x-0 top-1/2 h-3 -translate-y-1/2 rounded-full bg-line" />
              <div className="absolute top-1/2 h-3 -translate-y-1/2 rounded-full bg-brand" style={{ left: pos(range.start), width: `calc(${pos(range.end)} - ${pos(range.start)})` }} />
              <input type="range" min={0} max={duration} step={0.1} value={range.start} disabled={busy} onChange={(e) => move("start", Number(e.target.value))} aria-label="開始" />
              <input type="range" min={0} max={duration} step={0.1} value={range.end} disabled={busy} onChange={(e) => move("end", Number(e.target.value))} aria-label="結束" />
            </div>
            <div className="flex justify-between text-[11px] text-muted"><span>0:00</span><span>{secLabel(duration)}</span></div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button type="button" onClick={playRange} disabled={busy} className="rounded-full border border-line px-3 py-1.5 text-xs font-semibold">▶ 播放這一段</button>
              {duration > TRIM_TAIL_SEC && <button type="button" onClick={tail} disabled={busy} className="rounded-full border border-line px-3 py-1.5 text-xs font-semibold">只留最後 {TRIM_TAIL_SEC} 秒</button>}
              <span className={`ml-auto text-sm font-semibold ${level === "ok" ? "text-ok" : "text-warn"}`}>長度 {secLabel(len)}</span>
            </div>
            <p className={`mt-1 text-xs ${level === "ok" ? "text-muted" : "text-warn"}`}>
              {level === "ok" ? `✓ 好長度：只留這一組就好（建議 ${TRIM_SUGGEST_SEC} 秒內）` : `⚠ 超過 ${TRIM_SUGGEST_SEC} 秒，建議只留這一組的動作（最長 ${TRIM_MAX_SEC} 秒）`}
            </p>
            <p className="mt-1 text-[11px] text-muted">剪好後會存成一支新的短影片，只上傳這一段，原本的長影片不會傳上去。</p>
          </div>
        )}
        {!canTrim && (
          <p className={`mt-2 text-xs ${tooLongNoTrim ? "text-brand" : "text-muted"}`}>
            {tooLongNoTrim
              ? `這支影片 ${secLabel(duration)}，超過 ${TRIM_MAX_SEC} 秒。這支手機不能在 App 內剪，請先到手機相簿按「編輯」剪成這一組再選。`
              : `這支手機不能在 App 內剪輯；影片請盡量控制在 ${TRIM_SUGGEST_SEC} 秒內。`}
          </p>
        )}

        {target.showMeta !== false && (
          <div className="mt-3 space-y-2">
            <input value={note} onChange={(e) => setNote(e.target.value)} disabled={busy} maxLength={100} placeholder="備註（選填，例：頂組 110kg）"
              className="w-full rounded-lg border border-line bg-card px-3 py-2 text-sm" />
            <label className="flex items-center gap-2 text-sm text-muted">
              <input type="checkbox" checked={top} disabled={busy} onChange={(e) => setTop(e.target.checked)} />這是 Top set（長期保存）
            </label>
          </div>
        )}

        {error && <p className="mt-2 text-sm text-brand">{error}</p>}
        {done ? (
          <div className="mt-3">
            <p className="text-sm">{done}</p>
            <button type="button" onClick={() => { onDone(); onClose(); }} className="mt-3 w-full rounded-lg bg-ink py-3 font-semibold text-bg">好</button>
          </div>
        ) : (
          <button type="button" onClick={confirm} disabled={busy || tooLongNoTrim || (canTrim && duration > 0 && level === "over")}
            className="mt-3 w-full rounded-lg bg-brand py-3 text-base font-bold text-white disabled:opacity-50">
            {pack !== null ? `剪輯中 ${pack}%（請先別離開畫面）` : pct !== null ? `上傳中 ${pct}%` : canTrim && duration > 0 && !whole ? `剪好並上傳（${secLabel(len)}）` : "上傳"}
          </button>
        )}
      </div>
    </div>
  );
}

const MAX_BYTES = 300 * 1024 * 1024;

/**
 * 學員選好影片後：不剪、不壓縮，直接排進背景上傳（存在手機裡，有網路就傳，傳完會自動出現在動作卡）。
 * 學員可以馬上離開這一頁；上傳進度顯示在每一頁上方，失敗會自動重試。
 */
/** A1：檔案檢查與排隊失敗改為頁面內提示（不跳 window.alert）。 */
async function uploadDirect(file: File, p: { target: CaptureTarget; onDone: () => void; onSkip?: () => void; onError: (msg: string) => void }) {
  if (!file.type.startsWith("video/") && !/\.(mp4|mov|m4v|webm|3gp)$/i.test(file.name)) { p.onError("只能上傳影片檔"); return; }
  if (file.size > MAX_BYTES) { p.onError(`這支影片 ${Math.round(file.size / 1048576)}MB，超過 300MB 的上限。請把相機畫質調低，或錄短一點再傳。`); return; }
  const meta: VideoMeta = captureVideoMeta(p.target);
  try {
    await queueVideo(file, meta, p.target.exerciseLabel);
    haptic("success");
    p.onSkip?.();
    void syncAll();
  } catch (e) {
    p.onError(e instanceof Error ? e.message : "影片沒有加入上傳，請再試一次");
  }
}

/**
 * 開相機／相簿。選檔用的 input 不放在 React 畫面裡，
 * 這樣記完一組畫面重整（動作卡重建）時，相機回來的影片也接得到。
 */
function pickVideo(capture: boolean, p: { target: CaptureTarget; onDone: () => void; onSkip?: () => void; onError: (msg: string) => void }) {
  const i = document.createElement("input");
  i.type = "file"; i.accept = "video/*"; i.style.display = "none";
  if (capture) i.setAttribute("capture", "environment");
  i.onchange = () => { const f = i.files?.[0]; i.remove(); if (f) void uploadDirect(f, p); };
  document.body.appendChild(i);
  i.click();
}

/**
 * 學員的錄影入口。variant：
 * - icon：記錄鈕左邊的 🎥（手機會跳出「拍攝影片／照片圖庫」）
 * - prompt：記完一組後的「要傳這組的影片嗎？」
 * - set：已完成組每一行的大按鈕，綁定該組 setNo；已上傳仍可再傳一支
 */
export function VideoCapture({ target, variant, uploadedCount = 0, onDone, onSkip }: { target: CaptureTarget; variant: "icon" | "prompt" | "set"; uploadedCount?: number; onDone: () => void; onSkip?: () => void }) {
  const [error, setError] = useState("");
  const open = (capture: boolean) => { setError(""); pickVideo(capture, { target, onDone, onSkip, onError: setError }); };
  if (variant === "set") {
    return (
      <span className="min-w-0">
        <button type="button" onClick={() => open(false)} aria-label={`上傳第 ${target.setNo ?? ""} 組影片`}
          className="flex min-h-11 w-full items-center justify-center rounded-lg border border-brand/50 bg-card px-3 text-sm font-bold text-brand">
          {uploadedCount > 0 ? `🎥 已上傳 ${uploadedCount} 支・再傳一支` : "🎥 上傳影片"}
        </button>
        {error && <span className="mt-1 block text-[11px] leading-tight text-brand">{error}</span>}
      </span>
    );
  }
  if (variant === "icon") {
    return (
      <span className="shrink-0">
        <button type="button" onClick={() => open(false)} aria-label="錄影或選影片"
          className="flex min-h-12 w-14 items-center justify-center rounded-lg border border-line bg-card text-xl">🎥</button>
        {error && <span className="mt-1 block w-14 text-[11px] leading-tight text-brand">{error}</span>}
      </span>
    );
  }
  return (
    <div className="fade-up mt-2 rounded-lg border border-brand/40 bg-brand-soft p-3">
      <p className="text-sm font-semibold">🎥 要傳這組的影片嗎？</p>
      <div className="mt-2 grid grid-cols-3 gap-2">
        <button type="button" onClick={() => open(true)} className="rounded-lg bg-brand py-2 text-sm font-semibold text-white">錄影</button>
        <button type="button" onClick={() => open(false)} className="rounded-lg border border-line bg-card py-2 text-sm font-semibold">從相簿選</button>
        <button type="button" onClick={onSkip} className="rounded-lg border border-line bg-card py-2 text-sm text-muted">略過</button>
      </div>
      {error && <p className="mt-2 text-xs text-brand">{error}</p>}
    </div>
  );
}
