"use client";

import { useEffect, useRef, useState } from "react";
import { Btn, ErrorList } from "@/components/shell";
import { api, ApiError } from "@/lib/client";
import { analyzeReps, lossAdvice, PatchTracker, toGray, type Point, type VbtResult } from "@/lib/vbt";

const W = 320; // 分析用的寬度（越小越快）
const FPS = 30;

type Stage = "pickCenter" | "pickEdge" | "ready" | "running" | "done";

/** 影片測槓速：點槓片中心與邊緣 → 逐幀追蹤 → 每一下的速度。 */
export function VbtAnalyzer({ videoId, onSaved }: { videoId: string; onSaved?: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [stage, setStage] = useState<Stage>("pickCenter");
  const [center, setCenter] = useState<Point | null>(null);
  const [radius, setRadius] = useState(0);
  const [plateCm, setPlateCm] = useState(45);
  const [pct, setPct] = useState(0);
  const [path, setPath] = useState<Point[]>([]);
  const [result, setResult] = useState<VbtResult | null>(null);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [h, setH] = useState(180);
  // 先一次把整支影片下載到手機（連續下載最快），之後逐格定位都在本機，不用一直跟伺服器要片段
  const [src, setSrc] = useState<string | null>(null);
  const [dl, setDl] = useState(0);

  const draw = (pts: Point[], c: Point | null, r: number) => {
    const cv = canvasRef.current, v = videoRef.current;
    if (!cv || !v) return;
    const ctx = cv.getContext("2d")!;
    ctx.drawImage(v, 0, 0, cv.width, cv.height);
    if (c) { ctx.strokeStyle = "#22c55e"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(c.x, c.y, Math.max(3, r), 0, Math.PI * 2); ctx.stroke(); }
    if (pts.length > 1) { ctx.strokeStyle = "#ff2d4a"; ctx.lineWidth = 2.5; ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.stroke(); }
  };

  useEffect(() => {
    const ctrl = new AbortController();
    let url: string | null = null;
    (async () => {
      try {
        // 測槓速需要原檔逐幀分析：教練明確點分析才抓（purpose=vbt），不自動預載。
        const res = await fetch(`/api/videos/${videoId}?purpose=vbt`, { signal: ctrl.signal });
        if (!res.ok || !res.body) throw new Error("影片讀取失敗");
        const total = Number(res.headers.get("content-length")) || 0;
        const reader = res.body.getReader();
        const chunks: Uint8Array<ArrayBuffer>[] = [];
        let got = 0;
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          chunks.push(value as Uint8Array<ArrayBuffer>); got += value.length;
          if (total) setDl(Math.round((got / total) * 100));
        }
        url = URL.createObjectURL(new Blob(chunks, { type: res.headers.get("content-type") ?? "video/mp4" }));
        setSrc(url);
      } catch (e) { if (!ctrl.signal.aborted) setError(e instanceof Error ? e.message : "影片讀取失敗"); }
    })();
    return () => { ctrl.abort(); if (url) URL.revokeObjectURL(url); };
  }, [videoId]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v || !src) return;
    const onMeta = () => { const hh = Math.round((v.videoHeight / v.videoWidth) * W); setH(hh); v.currentTime = 0.05; };
    const onSeek = () => { if (canvasRef.current) { canvasRef.current.height = Math.round((v.videoHeight / v.videoWidth) * W); draw([], null, 0); } };
    v.addEventListener("loadedmetadata", onMeta);
    v.addEventListener("seeked", onSeek, { once: true });
    return () => v.removeEventListener("loadedmetadata", onMeta);
  }, [src]);

  function tap(e: React.MouseEvent<HTMLCanvasElement>) {
    const cv = canvasRef.current!;
    const rect = cv.getBoundingClientRect();
    const p = { x: ((e.clientX - rect.left) / rect.width) * cv.width, y: ((e.clientY - rect.top) / rect.height) * cv.height };
    if (stage === "pickCenter") { setCenter(p); draw([], p, 4); setStage("pickEdge"); }
    else if (stage === "pickEdge" && center) {
      const r = Math.hypot(p.x - center.x, p.y - center.y);
      if (r < 4) return setError("邊緣點太靠近中心，請點槓片最外圈");
      setError(""); setRadius(r); draw([], center, r); setStage("ready");
    }
  }

  const seek = (v: HTMLVideoElement, t: number) => new Promise<void>((res) => { v.addEventListener("seeked", () => res(), { once: true }); v.currentTime = t; });

  async function run() {
    if (!videoRef.current) return;
    const v = videoRef.current, cv = canvasRef.current!, ctx = cv.getContext("2d", { willReadFrequently: true })!;
    if (!center) return;
    setStage("running"); setError("");
    const grab = () => { ctx.drawImage(v, 0, 0, cv.width, cv.height); return toGray(ctx.getImageData(0, 0, cv.width, cv.height).data, cv.width, cv.height); };
    try {
      await seek(v, 0.05);
      const tracker = new PatchTracker(grab(), center, Math.max(6, Math.min(14, Math.round(radius * 0.35))), 20);
      const ys: number[] = [], ts: number[] = [], pts: Point[] = [];
      const dur = v.duration;
      for (let t = 0.05; t < dur; t += 1 / FPS) {
        await seek(v, t);
        const p = tracker.step(grab());
        ys.push(p.y); ts.push(t); pts.push({ ...p });
        if (pts.length % 6 === 0) { setPct(Math.round((t / dur) * 100)); draw(pts, null, 0); }
      }
      const pxPerM = (2 * radius) / (plateCm / 100);
      const r = analyzeReps(ys, ts, pxPerM);
      setPath(pts); draw(pts, null, 0); setResult(r); setStage("done");
      if (!r.reps.length) setError("沒有偵測到完整的一下。請確認是側面拍、槓片清楚，重新點一次槓片中心。");
    } catch (e) { setError(e instanceof Error ? e.message : "分析失敗"); setStage("ready"); }
  }

  async function save() {
    if (!result?.reps.length) return;
    try { await api(`/api/videos/${videoId}/vbt`, { method: "PUT", body: { reps: result.reps, plateCm } }); setSaved(true); onSaved?.(); }
    catch (e) { setError(e instanceof ApiError ? e.message : "儲存失敗"); }
  }

  function reset() { setCenter(null); setRadius(0); setPath([]); setResult(null); setSaved(false); setStage("pickCenter"); if (videoRef.current) void seek(videoRef.current, 0.05).then(() => draw([], null, 0)); }

  const maxV = Math.max(0.01, ...(result?.reps.map((r) => r.mcv) ?? [0]));
  return (
    <div className="mt-2 rounded-xl border border-line bg-bg p-3 text-sm">
      <div className="flex items-baseline justify-between"><b>影片測槓速</b><span className="text-[11px] text-muted">在你的手機上計算，不會上傳</span></div>
      <p className="mt-1 text-xs text-muted">
        {src && stage === "pickCenter" && "① 在畫面上點槓片的中心（側面拍、槓片完整入鏡最準）"}
        {stage === "pickEdge" && "② 再點槓片最外圈的邊緣（用來換算實際距離）"}
        {stage === "ready" && "③ 按「開始分析」，會逐格追蹤槓的位置"}
        {stage === "running" && `分析中… ${pct}%`}
        {stage === "done" && "紅線是槓的軌跡"}
      </p>
      {src && <video ref={videoRef} src={src} muted playsInline preload="auto" className="hidden" />}
      {!src && !error && <p className="mt-2 text-xs text-muted">影片下載中… {dl ? `${dl}%` : ""}（只下載一次，之後分析都在手機上）</p>}
      <canvas ref={canvasRef} width={W} height={h} onClick={tap} aria-label="影片畫面" className={`mt-2 w-full rounded-lg bg-black ${stage === "pickCenter" || stage === "pickEdge" ? "cursor-crosshair" : ""}`} />
      {stage !== "running" && stage !== "done" && (
        <div className="mt-2 flex items-center gap-2">
          <label className="text-xs text-muted">槓片直徑
            <select className="ml-1 rounded border border-line bg-card px-1 py-0.5" value={plateCm} onChange={(e) => setPlateCm(Number(e.target.value))}>
              <option value={45}>45 cm（標準 20/25 kg 片）</option><option value={40}>40 cm</option><option value={35}>35 cm</option>
            </select>
          </label>
          {stage === "ready" && <Btn className="ml-auto" onClick={run} disabled={!src}>{src ? "開始分析" : "影片下載中…"}</Btn>}
          {stage !== "pickCenter" && <button className="text-xs text-muted" onClick={reset}>重點</button>}
        </div>
      )}
      {result && result.reps.length > 0 && (
        <div className="mt-3">
          <div className="flex items-end gap-1.5" style={{ height: 80 }}>
            {result.reps.map((r, i) => (
              <div key={i} className="flex flex-1 flex-col items-center justify-end" style={{ height: "100%" }}>
                <span className="text-[10px] font-bold">{r.mcv.toFixed(2)}</span>
                <div className={`w-full rounded-t ${result.best && (result.best - r.mcv) / result.best >= 0.2 ? "bg-warn" : "bg-ok"}`} style={{ height: `${(r.mcv / maxV) * 60}px` }} />
              </div>
            ))}
          </div>
          <div className="mt-1 flex justify-between text-[11px] text-muted">{result.reps.map((_, i) => <span key={i} className="flex-1 text-center">第 {i + 1} 下</span>)}</div>
          <div className="mt-2 grid grid-cols-3 gap-2 text-center">
            <div className="rounded-lg bg-card p-2"><p className="text-[11px] text-muted">最快</p><p className="font-bold">{result.best?.toFixed(2)} m/s</p></div>
            <div className="rounded-lg bg-card p-2"><p className="text-[11px] text-muted">速度損失</p><p className={`font-bold ${(result.lossPct ?? 0) >= 20 ? "text-warn" : ""}`}>{result.lossPct === null ? "－" : `${result.lossPct}%`}</p></div>
            <div className="rounded-lg bg-card p-2"><p className="text-[11px] text-muted">平均行程</p><p className="font-bold">{Math.round((result.reps.reduce((a, r) => a + r.romM, 0) / result.reps.length) * 100)} cm</p></div>
          </div>
          <p className="mt-2 text-xs">{lossAdvice(result.lossPct)}</p>
          <div className="mt-2 flex gap-2">
            <Btn onClick={save} disabled={saved}>{saved ? "已存 ✓" : "存起來（教練看得到）"}</Btn>
            <Btn variant="ghost" onClick={reset}>重新分析</Btn>
          </div>
        </div>
      )}
      {path.length > 0 && !result?.reps.length && stage === "done" && <Btn variant="ghost" className="mt-2" onClick={reset}>重新點一次</Btn>}
      <ErrorList message={error} />
      <p className="mt-2 text-[11px] text-muted">速度是平均向心速度（MCV）。手機要固定不動、從側面拍，誤差大約 ±0.05 m/s，看趨勢比看單一數字準。</p>
    </div>
  );
}
