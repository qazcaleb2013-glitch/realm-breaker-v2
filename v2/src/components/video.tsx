"use client";

import { useRef, useState } from "react";
import { VbtAnalyzer } from "@/components/vbt-analyzer";
import { Btn, ErrorList, inputCls } from "@/components/shell";
import { api, ApiError } from "@/lib/client";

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
export function VideoUploader(props: { studentId?: string; prescriptionId?: string; askExercise?: boolean; onDone: () => void; label?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [exercise, setExercise] = useState("");
  const [note, setNote] = useState("");
  const [pct, setPct] = useState<number | null>(null);
  const [error, setError] = useState("");

  async function upload(file: File) {
    setError(""); setPct(0);
    try {
      const mime = guessMime(file);
      const start = await api<{ id: string; uploadUrl: string; mode: "drive" | "file" }>("/api/videos/start", {
        body: { studentId: props.studentId, prescriptionId: props.prescriptionId, exercise, note, mime, size: file.size },
      });
      const text = await putWithProgress(start.uploadUrl, file, mime, setPct);
      const driveFileId = start.mode === "drive" ? (JSON.parse(text) as { id?: string }).id ?? "" : "";
      await api("/api/videos/finish", { body: { id: start.id, driveFileId } });
      setPct(null); setNote(""); setExercise("");
      props.onDone();
    } catch (e) {
      setPct(null);
      setError(e instanceof ApiError || e instanceof Error ? e.message : "上傳失敗");
    }
    if (input.current) input.current.value = "";
  }

  return (
    <div className="mt-2 space-y-2">
      {props.askExercise && <input className={inputCls} placeholder="動作名稱（例：背蹲）" value={exercise} onChange={(e) => setExercise(e.target.value)} />}
      <input className={inputCls} placeholder="影片備註（選填，例：頂組 110kg）" value={note} onChange={(e) => setNote(e.target.value)} />
      <input ref={input} type="file" accept="video/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); }} />
      <Btn variant="ghost" disabled={pct !== null || (props.askExercise && !exercise.trim())} onClick={() => input.current?.click()}>
        {pct !== null ? `上傳中 ${pct}%` : props.label ?? "上傳影片"}
      </Btn>
      <ErrorList message={error} />
    </div>
  );
}

export function VideoPlayer({ id }: { id: string }) {
  const [vbt, setVbt] = useState(false);
  return (
    <div>
      <video className="mt-2 w-full rounded-lg bg-black" src={`/api/videos/${id}`} controls playsInline preload="metadata" />
      <button className="mt-1 text-xs text-brand" onClick={() => setVbt(!vbt)}>{vbt ? "收起測槓速" : "📈 用這支影片測槓速"}</button>
      {vbt && <VbtAnalyzer videoId={id} />}
    </div>
  );
}

/** 點了才載入的影片（避免一頁同時載很多支）。 */
export function VideoToggle({ id, label }: { id: string; label: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button className="text-sm text-brand underline-offset-2 hover:underline" onClick={() => setOpen(!open)}>{open ? "收起影片" : label}</button>
      {open && <VideoPlayer id={id} />}
    </div>
  );
}
