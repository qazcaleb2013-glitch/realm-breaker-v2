"use client";

import Link from "next/link";
import { useEffect } from "react";

/** 頁面出錯時的備援畫面：顯示原因、可重試；部署後舊檔案造成的錯誤會自動重新整理一次。 */
export default function AppError({ error, retry }: { error: unknown; retry: () => void }) {
  const msg = error instanceof Error ? error.message : String(error);
  const stale = /ChunkLoadError|Loading chunk|Failed to fetch dynamically imported|Importing a module script failed|error loading dynamically/i.test(
    `${error instanceof Error ? error.name : ""} ${msg}`,
  );

  useEffect(() => {
    console.error(error);
    if (stale && !sessionStorage.getItem("sl2_reloaded")) {
      sessionStorage.setItem("sl2_reloaded", "1");
      location.reload();
    }
  }, [error, stale]);

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-3 p-6">
      <h1 className="text-lg font-semibold text-ink">這個畫面出了點問題</h1>
      <p className="text-sm text-muted">
        {stale ? "App 剛更新過，請重新整理載入新版。" : "資料已保存，不會遺失。可以先重試，或回到首頁。"}
      </p>
      {!stale && <pre className="overflow-auto rounded-lg bg-card p-3 text-xs text-muted">{msg.slice(0, 300)}</pre>}
      <div className="flex gap-2">
        <button className="rounded-lg bg-brand px-4 py-2 text-sm font-medium text-white" onClick={() => (stale ? location.reload() : retry())}>
          {stale ? "重新整理" : "重試"}
        </button>
        <Link className="rounded-lg border border-line px-4 py-2 text-sm text-ink" href="/">回首頁</Link>
      </div>
    </main>
  );
}
