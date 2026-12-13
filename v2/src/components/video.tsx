"use client";

import { useEffect, useRef, useState } from "react";
import { VbtAnalyzer } from "@/components/vbt-analyzer";
import { Btn, inputCls } from "@/components/shell";
import { TrimSheet } from "@/components/video-capture";
import { api } from "@/lib/client";
import { sendVideo } from "@/lib/video-send";
import { TRIM_MAX_SEC } from "@/lib/video-trim";
import { VBT_ENABLED } from "@/lib/features";

/**
 * 上傳影片。學員端帶 prescriptionId；教練端帶 studentId（可另外填動作名稱）。
 * 手機會直接開相機或相簿。
 */
export function VideoUploader(props: { exerciseLabel?: string; studentId?: string; prescriptionId?: string; askExercise?: boolean; onDone: () => void; label?: string; defaultTop?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [exercise, setExercise] = useState("");
  const [note, setNote] = useState("");
  const [top, setTop] = useState(props.defaultTop ?? false);
  const [file, setFile] = useState<File | null>(null);
  const [msg, setMsg] = useState("");
  /** 一分鐘內的影片不用剪，直接背景上傳；超過才開剪輯畫面。 */
  async function choose(f: File) {
    const dur = await new Promise<number>((res) => {
      const v = document.createElement("video"); const u = URL.createObjectURL(f);
      const done = (n: number) => { URL.revokeObjectURL(u); res(n); };
      v.preload = "metadata"; v.onloadedmetadata = () => done(v.duration); v.onerror = () => done(Infinity);
      setTimeout(() => done(Infinity), 5000); v.src = u;
    });
    if (dur <= TRIM_MAX_SEC) {
      setMsg("上傳中…");
      try {
        const r = await sendVideo(f, null, { studentId: props.studentId, prescriptionId: props.prescriptionId, exercise, note, topSet: top }, props.exerciseLabel ?? exercise, { onPack: (p) => p !== null && setMsg(`處理中 ${p}%`), onPct: (p) => p !== null && setMsg(`上傳中 ${p}%`) });
        setMsg(r.queued ? `${r.info ? `${r.info}。` : ""}目前沒有網路，影片已存在手機，連線後自動上傳` : r.info);
        setNote(""); setExercise(""); props.onDone();
      } catch (e) { setMsg(e instanceof Error ? e.message : "上傳失敗，請再試一次"); }
    } else setFile(f);
  }
  return (
    <div className="mt-2 space-y-2">
      {props.askExercise && <input className={inputCls} placeholder="動作名稱（例：背蹲）" value={exercise} onChange={(e) => setExercise(e.target.value)} />}
      <input className={inputCls} placeholder="影片備註（選填，例：頂組 110kg）" value={note} onChange={(e) => setNote(e.target.value)} />
      <input ref={input} type="file" accept="video/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void choose(f); }} />
      <label className="flex items-center gap-2 text-sm text-muted">
        <input type="checkbox" checked={top} onChange={(e) => setTop(e.target.checked)} />這是 Top set（長期保存）
      </label>
      <Btn variant="ghost" disabled={props.askExercise && !exercise.trim()} onClick={() => input.current?.click()}>{props.label ?? "上傳影片"}</Btn>
      {msg && <p className="text-xs text-muted">{msg}</p>}
      {file && (
        <TrimSheet file={file} onClose={() => setFile(null)} onDone={() => { setNote(""); setExercise(""); props.onDone(); }}
          target={{ studentId: props.studentId, prescriptionId: props.prescriptionId, exercise, exerciseLabel: props.exerciseLabel ?? exercise, note, defaultTop: top, showMeta: false }} />
      )}
    </div>
  );
}

interface SavedRep { mcv: number; peak: number; romM: number; startT?: number; endT?: number }
interface SavedVbt { reps: SavedRep[]; lossPct: number | null; best: number | null }

/**
 * 教練端影片播放：Google Drive 播放器嵌入（iframe），流量由 Google 送，不經 Vercel。
 * 學員端不使用這個元件（學員只需要上傳，原檔在自己手機裡）。
 * 本機開發沒有 Drive 時，embed 端點回 previewUrl: null，退回本機串流 <video>。
 * Drive 播放器無法讀目前播放秒數，所以槓速每一下清單不再同步跳播（清單本身保留）。
 */
export function VideoPlayer({ id, topSet, onChanged }: { id: string; topSet?: boolean; onChanged?: () => void }) {
  const [top, setTop] = useState(topSet !== false);
  const wanted = top; // 不是 Top set 的影片不強調槓速，要測再按小字
  async function toggleTop() {
    const next = !top;
    if (!next && !confirm("取消 Top set 後，這支影片 2 個月後會自動刪除。確定嗎？")) return;
    try { await api(`/api/videos/${id}`, { method: "PATCH", body: { topSet: next } }); setTop(next); onChanged?.(); }
    catch { alert("更新失敗，請再試一次"); }
  }
  const [vbt, setVbt] = useState(false);
  const [saved, setSaved] = useState<SavedVbt | null | undefined>(undefined);
  const [showReps, setShowReps] = useState(false);
  const [embed, setEmbed] = useState<{ previewUrl: string | null; downloadUrl: string | null } | "loading" | "error">("loading");

  const loadSaved = () => api<{ vbt: SavedVbt | null }>(`/api/videos/${id}/vbt`).then((r) => setSaved(r.vbt)).catch(() => setSaved(null));
  useEffect(() => { if (VBT_ENABLED) void loadSaved(); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  useEffect(() => {
    let alive = true;
    api<{ previewUrl: string | null; downloadUrl: string | null }>(`/api/videos/${id}/embed`)
      .then((r) => { if (alive) setEmbed(r); })
      .catch(() => { if (alive) setEmbed("error"); });
    return () => { alive = false; };
  }, [id]);

  const reps = saved?.reps ?? [];
  const best = saved?.best ?? 0;
  return (
    <div>
      {embed === "loading" && (
        <div className="mt-2 flex aspect-[9/16] max-h-[70dvh] w-full items-center justify-center rounded-lg bg-black text-xs text-white/80">影片載入中…</div>
      )}
      {embed === "error" && <p className="mt-2 text-sm text-brand">影片載入失敗，請重新整理再試一次</p>}
      {embed !== "loading" && embed !== "error" && embed.previewUrl && (
        <iframe
          src={embed.previewUrl}
          title="訓練影片（Google Drive 播放器）"
          className="mt-2 aspect-[9/16] max-h-[70dvh] w-full rounded-lg bg-black"
          allow="autoplay; fullscreen"
          allowFullScreen
        />
      )}
      {embed !== "loading" && embed !== "error" && !embed.previewUrl && (
        <video className="mt-2 aspect-[9/16] max-h-[70dvh] w-full rounded-lg bg-black object-contain" src={`/api/videos/${id}?purpose=vbt`} controls playsInline preload="metadata" />
      )}
      {VBT_ENABLED && (<>
      <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1">
        {saved && reps.length > 0 && (
          <button type="button" className="rounded-md border border-brand px-2 py-1 text-xs font-semibold text-brand" onClick={() => setShowReps(!showReps)}>
            {showReps ? "收起每一下槓速" : `⚡ 顯示每一下槓速（${reps.length} 下）`}
          </button>
        )}
        <button className={wanted ? "text-xs text-brand" : "text-[11px] text-muted underline"} onClick={() => setVbt(!vbt)}>
          {vbt ? "收起測槓速" : saved && reps.length ? "重新測槓速" : wanted ? "📈 用這支影片測槓速" : "也想測槓速（非 Top set，選用）"}
        </button>
      </div>
      </>)}
      <button type="button" onClick={toggleTop} className="mt-1 text-[11px] text-muted underline">
        {top ? "Top set・長期保存（點一下取消）" : "非 Top set・2 個月後自動刪除（點一下改成 Top set）"}
      </button>
      {VBT_ENABLED && wanted && (saved === null || (saved && reps.length === 0)) ? <p className="mt-1 text-[11px] text-muted">這支影片還沒測過槓速。按「測槓速」分析一次（會下載原檔分析，偶爾使用），之後每一下的速度就會直接顯示。</p> : null}
      {VBT_ENABLED && showReps && reps.length > 0 && (
        <div className="mt-2 rounded-lg bg-bg p-2 text-sm">
          <ul className="divide-y divide-line">
            {reps.map((r, i) => {
              const slow = best > 0 && (best - r.mcv) / best >= 0.2;
              return (
                <li key={i} className="flex items-baseline justify-between gap-2 py-1">
                  <span>第 {i + 1} 下</span>
                  <span className={`font-mono tabular-nums ${slow ? "font-semibold text-warn" : ""}`}>
                    {r.mcv.toFixed(2)} m/s <span className="text-[11px] font-normal text-muted">峰值 {r.peak.toFixed(2)}・行程 {Math.round(r.romM * 100)} cm</span>
                  </span>
                </li>
              );
            })}
          </ul>
          <p className="mt-1 text-[11px] text-muted">
            平均向心速度（MCV）。最快 {saved?.best?.toFixed(2)} m/s{saved?.lossPct != null ? `・速度損失 ${saved.lossPct}%` : ""}。橘色＝比最快那下慢 20% 以上。
          </p>
        </div>
      )}
      {VBT_ENABLED && vbt && <VbtAnalyzer videoId={id} onSaved={() => { void loadSaved(); setShowReps(true); }} />}
    </div>
  );
}

/** 點了才載入的影片（避免一頁同時載很多支）。 */
export function VideoToggle({ id, label, topSet, onChanged }: { id: string; label: string; topSet?: boolean; onChanged?: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button className="text-sm text-brand underline-offset-2 hover:underline" onClick={() => setOpen(!open)}>{open ? "收起影片" : label}</button>
      {open && <VideoPlayer id={id} topSet={topSet} onChanged={onChanged} />}
    </div>
  );
}
