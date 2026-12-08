"use client";

import { useEffect } from "react";
import { useConnection, warmOfflinePages } from "@/lib/offline-cache";
import { usePendingSets } from "@/lib/set-queue";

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

/** 沒網路（或網路太慢改用手機裡的資料）時的提示列。 */
export function OfflineBanner() {
  const { offline, staleAt } = useConnection();
  const pending = usePendingSets().length;
  if (!offline && staleAt === null && pending === 0) return null;
  return (
    <div role="status" className={`mb-3 rounded-lg px-3 py-2 text-xs ${offline || staleAt !== null ? "bg-warn/10 text-warn" : "bg-brand-soft/40 text-ink"}`}>
      {offline || staleAt !== null ? (
        <p><b>目前沒有網路</b>{staleAt !== null ? `，顯示的是 ${fmt(staleAt)} 同步的內容` : ""}。記錄的組會先存在手機，連上網路後自動上傳。</p>
      ) : null}
      {pending > 0 && <p>{offline || staleAt !== null ? "" : "有網路了，"}有 {pending} 組還沒上傳{offline || staleAt !== null ? "" : "，正在傳送…"}</p>}
    </div>
  );
}
