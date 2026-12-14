"use client";

import { useEffect } from "react";
import { useConnection, warmOfflinePages } from "@/lib/offline-cache";
import { useOutbox } from "@/lib/outbox";
import { usePendingSets } from "@/lib/set-queue";
import { discardQueuedVideo, etaLabel, queueSummary, retryQueuedVideo, useUploadRateBps, useVideoQueue } from "@/lib/video-queue";
import { VIDEO_ENABLED } from "@/lib/features";

/** 註冊 service worker（只在正式環境）。 */
export function RegisterSw() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => undefined);
  }, []);
  return null;
}

/** 學員端：登入後在背景把各分頁先存到手機（每 12 小時最多一次，開啟省流量模式時不做）。 */
export function WarmOffline() {
  useEffect(() => {
    const t = setTimeout(() => { void warmOfflinePages(); }, 4000);
    return () => clearTimeout(t);
  }, []);
  return null;
}

const fmt = (t: number) => {
  const d = new Date(t);
  const today = new Date();
  const hm = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  return d.toDateString() === today.toDateString() ? `今天 ${hm}` : `${d.getMonth() + 1}/${d.getDate()} ${hm}`;
};

const mb = (n: number) => `${Math.max(1, Math.round(n / 1048576))}MB`;

/** 存在手機、還沒上傳的影片：顯示進度，失敗的可以重試或刪除。 */
export function VideoQueueList() {
  const videos = useVideoQueue();
  const rateBps = useUploadRateBps();
  const { offline } = useConnection();
  // 影片系統關閉期間不顯示佇列橫幅；佇列資料保留不刪，重開後繼續上傳
  if (!VIDEO_ENABLED || videos.length === 0) return null;
  const sum = queueSummary(videos, rateBps);
  return (
    <div role="status" className="mb-3 space-y-1.5 rounded-lg bg-brand-soft/40 px-3 py-2 text-xs">
      {sum.total > 0 && (
        <p className="font-semibold">
          影片上傳{sum.currentIndex > 0 ? `：第 ${sum.currentIndex}/${sum.total} 支` : `：共 ${sum.total} 支`}
          ・共 {mb(sum.totalBytes)}，還剩 {mb(sum.remainingBytes)}
          {sum.etaSec !== null ? `・預估還要${etaLabel(sum.etaSec)}` : ""}
        </p>
      )}
      {videos.map((v) => (
        <div key={v.id} className="flex items-center justify-between gap-2">
          <p className="min-w-0 flex-1">
            🎬 <b>{v.exercise}</b>（{mb(v.size)}）
            {v.state === "uploading" ? ` 上傳中 ${v.pct}%` : v.state === "failed" ? <span className="text-brand">　傳不上去：{v.error}</span> : offline ? "　等網路，連上後自動上傳" : "　排隊上傳中…"}
          </p>
          {v.state === "failed" && <button className="shrink-0 underline" onClick={() => void retryQueuedVideo(v.id)}>重試</button>}
          {v.state !== "uploading" && (
            <button className="shrink-0 text-muted underline" onClick={() => { if (confirm("刪除這支還沒上傳的影片？刪除後就拿不回來了。")) void discardQueuedVideo(v.id); }}>刪除</button>
          )}
        </div>
      ))}
      <p className="text-muted">影片會在有網路時自動上傳。請先別關掉 App（iPhone 在背景不能上傳）。</p>
    </div>
  );
}

/** 沒網路（或網路太慢改用手機裡的資料）時的提示列；有存在手機、還沒上傳的資料也會列出。 */
export function OfflineBanner() {
  const { offline, staleAt } = useConnection();
  const sets = usePendingSets().length;
  const other = useOutbox().length;
  const pending = sets + other;
  const bad = offline || staleAt !== null;
  return (
    <>
      {(bad || pending > 0) && (
        <div role="status" className={`mb-3 rounded-lg px-3 py-2 text-xs ${bad ? "bg-warn/10 text-warn" : "bg-brand-soft/40 text-ink"}`}>
          {bad ? (
            <p><b>目前沒有網路</b>{staleAt !== null ? `，顯示的是 ${fmt(staleAt)} 同步的內容` : ""}。記錄的組、身體狀態、筆記會先存在手機，連上網路後自動上傳。</p>
          ) : null}
          {pending > 0 && (
            <p>{bad ? "" : "有網路了，"}有 {[sets > 0 ? `${sets} 組` : "", other > 0 ? `${other} 筆其他資料` : ""].filter(Boolean).join("、")}還沒上傳{bad ? "" : "，正在傳送…"}</p>
          )}
        </div>
      )}
      <VideoQueueList />
    </>
  );
}
