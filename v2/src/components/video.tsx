"use client";

import { useEffect, useRef, useState } from "react";
import { VbtAnalyzer } from "@/components/vbt-analyzer";
import { Btn, ErrorList, inputCls } from "@/components/shell";
import { api, ApiError } from "@/lib/client";
import { VBT_ENABLED } from "@/lib/features";
import { compressSupported, compressVideo, SKIP_UNDER_BYTES } from "@/lib/video-compress";

function guessMime(file: File): string {
  if (file.type) return file.type;
  return /\.mov$/i.test(file.name) ? "video/quicktime" : "video/mp4";
}

/** 用 XHR 上傳，才能顯示進度。回傳伺服器的回應文字。 */
function putWithProgress(url: string, file: File, mime: string, onProgress: (pct: number) => void): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("content-type", mime);
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100)); };
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve(xhr.responseText) : reject(new Error(`上傳失敗（${xhr.status}）`)));
    xhr.onerror = () => reject(new Error("上傳中斷，請檢查網路後再試一次"));
    xhr.send(file);
  });
}

/**
 * 上傳影片。學員端帶 prescriptionId；教練端帶 studentId（可另外填動作名稱）。
 * 手機會直接開相機或相簿。
 */
export function VideoUploader(props: { studentId?: string; prescriptionId?: string; askExercise?: boolean; onDone: () => void; label?: string; defaultTop?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [exercise, setExercise] = useState("");
  const [note, setNote] = useState("");
  const [pct, setPct] = useState<number | null>(null);
  const [packing, setPacking] = useState<number | null>(null);
  const [top, setTop] = useState(props.defaultTop ?? false);
  const [info, setInfo] = useState("");
  const [error, setError] = useState("");

  async function upload(original: File) {
    setError(""); setInfo(""); setPct(0);
    try {
      // 先在手機上壓成 IG 等級（短邊 1080、H.264、幀率不變）。不支援或失敗就傳原檔。
      let file = original;
      if (original.size >= SKIP_UNDER_BYTES && compressSupported()) {
        setPacking(0);
        const r = await compressVideo(original, setPacking);
        setPacking(null);
        if (r && r.file.size < original.size) {
          file = r.file;
          setInfo(`已壓縮 ${Math.round(original.size / 1048576)}MB → ${Math.round(r.file.size / 1048576)}MB（${r.width}×${r.height}・${r.fps} 幀）`);
        } else setInfo("這支影片沒辦法壓縮，直接傳原檔");
      }
      const mime = guessMime(file);
      const start = await api<{ id: string; uploadUrl: string; mode: "drive" | "file" }>("/api/videos/start", {
        body: { studentId: props.studentId, prescriptionId: props.prescriptionId, exercise, note, mime, size: file.size, topSet: top },
      });
      const text = await putWithProgress(start.uploadUrl, file, mime, setPct);
      const driveFileId = start.mode === "drive" ? (JSON.parse(text) as { id?: string }).id ?? "" : "";
      await api("/api/videos/finish", { body: { id: start.id, driveFileId } });
      setPct(null); setNote(""); setExercise("");
      props.onDone();
    } catch (e) {
      setPct(null); setPacking(null);
      setError(e instanceof ApiError || e instanceof Error ? e.message : "上傳失敗");
    }
    if (input.current) input.current.value = "";
  }

  return (
    <div className="mt-2 space-y-2">
      {props.askExercise && <input className={inputCls} placeholder="動作名稱（例：背蹲）" value={exercise} onChange={(e) => setExercise(e.target.value)} />}
      <input className={inputCls} placeholder="影片備註（選填，例：頂組 110kg）" value={note} onChange={(e) => setNote(e.target.value)} />
      <input ref={input} type="file" accept="video/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); }} />
      <label className="flex items-center gap-2 text-sm text-muted">
        <input type="checkbox" checked={top} onChange={(e) => setTop(e.target.checked)} />這是 Top set（長期保存）
      </label>
      <Btn variant="ghost" disabled={pct !== null || packing !== null || (props.askExercise && !exercise.trim())} onClick={() => input.current?.click()}>
        {packing !== null ? `壓縮中 ${packing}%（請先別離開畫面）` : pct !== null ? `上傳中 ${pct}%` : props.label ?? "上傳影片"}
      </Btn>
      {info && <p className="text-xs text-muted">{info}</p>}
      <ErrorList message={error} />
    </div>
  );
}

interface SavedRep { mcv: number; peak: number; romM: number; startT?: number; endT?: number }
interface SavedVbt { reps: SavedRep[]; lossPct: number | null; best: number | null }

/** 影片播放。下面一顆「每一下槓速」按鈕，直接列出每一下的速度，播放時畫面上會即時顯示。學員與教練都看得到。 */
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
  const [ready, setReady] = useState(false);
  const [t, setT] = useState(0);
  const ref = useRef<HTMLVideoElement>(null);

  const loadSaved = () => api<{ vbt: SavedVbt | null }>(`/api/videos/${id}/vbt`).then((r) => setSaved(r.vbt)).catch(() => setSaved(null));
  useEffect(() => { if (VBT_ENABLED) void loadSaved(); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const reps = saved?.reps ?? [];
  const now = reps.findIndex((r) => r.startT !== undefined && r.endT !== undefined && t >= r.startT - 0.15 && t <= r.endT + 0.4);
  const best = saved?.best ?? 0;
  return (
    <div>
      <div className="relative">
        <video ref={ref} className="mt-2 w-full rounded-lg bg-black" src={`/api/videos/${id}`} controls playsInline preload="auto"
          onLoadedData={() => setReady(true)} onTimeUpdate={(e) => setT(e.currentTarget.currentTime)} />
        {!ready && <p className="pointer-events-none absolute inset-x-0 top-1/2 mt-1 -translate-y-1/2 text-center text-xs text-white/80">影片載入中…</p>}
        {VBT_ENABLED && showReps && now >= 0 && (
          <div className="pointer-events-none absolute left-2 top-4 rounded-md bg-black/70 px-2 py-1 text-white">
            <p className="text-[10px] opacity-80">第 {now + 1} 下</p>
            <p className="text-lg font-bold leading-tight">{reps[now].mcv.toFixed(2)} <span className="text-[10px] font-normal">m/s</span></p>
          </div>
        )}
      </div>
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
      {VBT_ENABLED && wanted && (saved === null || (saved && reps.length === 0)) ? <p className="mt-1 text-[11px] text-muted">這支影片還沒測過槓速。按「測槓速」分析一次，之後每一下的速度就會直接顯示。</p> : null}
      {VBT_ENABLED && showReps && reps.length > 0 && (
        <div className="mt-2 rounded-lg bg-bg p-2 text-sm">
          <ul className="divide-y divide-line">
            {reps.map((r, i) => {
              const slow = best > 0 && (best - r.mcv) / best >= 0.2;
              return (
                <li key={i} className="flex items-baseline justify-between gap-2 py-1">
                  <button type="button" className="text-left" onClick={() => { if (r.startT !== undefined && ref.current) { ref.current.currentTime = Math.max(0, r.startT - 0.3); void ref.current.play(); } }}>
                    第 {i + 1} 下{r.startT !== undefined ? " ▶" : ""}
                  </button>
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
