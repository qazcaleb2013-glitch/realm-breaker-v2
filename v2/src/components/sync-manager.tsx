"use client";

import { useEffect } from "react";
import { syncAll } from "@/lib/sync";

/** 有網路時自動補送存在手機的資料：開啟 App、恢復連線、回到前景、以及每 20 秒檢查一次。 */
export function SyncManager() {
  useEffect(() => {
    const run = () => { if (document.visibilityState !== "hidden") void syncAll().catch(() => undefined); };
    run();
    window.addEventListener("online", run);
    document.addEventListener("visibilitychange", run);
    const t = setInterval(run, 20000);
    return () => { window.removeEventListener("online", run); document.removeEventListener("visibilitychange", run); clearInterval(t); };
  }, []);
  return null;
}
