"use client";

import Link from "next/link";
import { useState } from "react";
import { Btn, Card, Skeleton } from "@/components/shell";
import { api, ApiError, useRemote } from "@/lib/client";

interface Status {
  active: "postgres" | "drive" | "file";
  configured: boolean;
  imported: { importedAt: string | null; liveSince: string | null } | null;
  driveChanged: boolean;
  error: string;
}
interface Report { ok: boolean; written: number; checks: { collection: string; source: number; target: number; same: boolean }[] }

const WHERE = { postgres: "資料庫", drive: "雲端硬碟（db.json）", file: "本機檔案" };
const taipei = (iso: string) => new Date(iso).toLocaleString("zh-TW", { timeZone: "Asia/Taipei", hour12: false });

/** 搬資料到資料庫：看現在存在哪、搬一份過去核對筆數、需要時匯出回雲端硬碟。 */
export default function DatabasePage() {
  const { data, error, reload } = useRemote(() => api<Status>("/api/coach/database"), "database");
  const [report, setReport] = useState<Report | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  async function run(action: "import" | "export") {
    if (action === "import" && !confirm("把現在的 db.json 複製一份到資料庫？原本的檔案不會動。")) return;
    setBusy(true); setMsg(""); setReport(null);
    try {
      if (action === "import") {
        setReport(await api<Report>("/api/coach/database", { body: { action }, timeoutMs: 280_000 }));
      } else {
        const r = await api<{ folder: string; name: string }>("/api/coach/database", { body: { action }, timeoutMs: 280_000 });
        setMsg(`已匯出到雲端硬碟「${r.folder}」：${r.name}`);
      }
      reload();
    } catch (e) { setMsg(e instanceof ApiError ? e.message : "沒有完成，請再試一次"); }
    setBusy(false);
  }

  return (
    <div className="space-y-3 pb-6">
      <div className="flex items-baseline justify-between">
        <h1 className="text-xl font-bold">資料庫</h1>
        <Link href="/coach" className="text-sm text-muted">← 教練首頁</Link>
      </div>
      <Card>
        {error && <p className="text-sm text-brand">{error}</p>}
        {!data ? <Skeleton /> : (
          <div className="space-y-2 text-sm">
            <p>網站現在的資料存在：<b>{WHERE[data.active]}</b></p>
            {!data.configured && <p className="text-muted">還沒有設定資料庫連線。</p>}
            {data.error && <p className="text-brand">{data.error}</p>}
            {data.imported?.importedAt && <p>上次搬資料：{taipei(data.imported.importedAt)}</p>}
            {data.driveChanged && <p className="text-brand">⚠ 搬完之後雲端硬碟又有新紀錄。{data.active === "postgres" ? "請到「找回課表」比對雲端硬碟的最新版本。" : "切換前請再按一次搬資料。"}</p>}
            {data.configured && data.active === "drive" && <Btn className="w-full" disabled={busy} onClick={() => void run("import")}>搬資料到資料庫（網站照常使用）</Btn>}
            {data.imported && <Btn className="w-full" disabled={busy} onClick={() => void run("export")}>把資料庫內容匯出到雲端硬碟</Btn>}
          </div>
        )}
      </Card>
      {busy && <p className="text-sm text-muted">處理中…（資料很大，要等一下，先不要關掉）</p>}
      {report && (
        <Card>
          <p className={`text-sm font-semibold ${report.ok ? "" : "text-brand"}`}>{report.ok ? "核對通過：每一欄的筆數和內容都一樣" : "核對沒有通過，先不要切換"}</p>
          <table className="mt-2 w-full text-sm">
            <thead><tr className="text-left text-muted"><th>欄位</th><th>原本</th><th>資料庫</th><th /></tr></thead>
            <tbody>{report.checks.map((c) => <tr key={c.collection}><td>{c.collection}</td><td>{c.source}</td><td>{c.target}</td><td>{c.same ? "✓" : "✗"}</td></tr>)}</tbody>
          </table>
        </Card>
      )}
      {msg && <p className="rounded-lg bg-bg p-3 text-sm">{msg}</p>}
    </div>
  );
}
