"use client";

import Link from "next/link";
import { useState } from "react";
import { Btn, ErrorList, inputCls, PageHeader, Skeleton } from "@/components/shell";
import { api, ApiError, useRemote } from "@/lib/client";

type Source = {
  key: string; name: string; spreadsheet: string; tabs: string[]; sessions: number; weeks: number; sets: number; bodyRecords: number;
  importedTo: { id: string; name: string } | null; nameMatch: string | null;
};
type Data = { students: { id: string; name: string }[]; sources: Source[] };

/** 教練：把整理好的舊試算表課表匯入成學員的歷史紀錄（RB-16 混合方向）。 */
export default function HistoryPage() {
  const { data, reload } = useRemote(() => api<Data>("/api/coach/history"), "history");
  if (!data) return <Skeleton />;
  return (
    <div className="space-y-4 pb-6">
      <PageHeader
        kicker="HISTORY IMPORT"
        title="舊課表匯入"
        sub="將 Google 試算表的歷史課表放進學員紀錄；只新增不動原本課表，之後可重新匯入或移除"
      />
      <div className="divide-y divide-[var(--rule)] border-y border-[var(--rule)]">
        {data.sources.map((s) => (
          <SourceCard key={s.key} s={s} students={data.students} onDone={reload} />
        ))}
      </div>
    </div>
  );
}

function SourceCard({ s, students, onDone }: { s: Source; students: Data["students"]; onDone: () => void }) {
  const [target, setTarget] = useState(s.importedTo?.id ?? s.nameMatch ?? "new");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const targetName = target === "new" ? `新學員「${s.name}」` : students.find((x) => x.id === target)?.name ?? "";
  async function run(method: "POST" | "DELETE") {
    const q = method === "POST"
      ? `把「${s.spreadsheet}」的 ${s.sessions} 堂舊課匯入到 ${targetName}？${s.importedTo ? "（會先清掉上次匯入的那批）" : ""}`
      : `移除「${s.spreadsheet}」匯入的 ${s.sessions} 堂舊課？學員原本的課表不受影響。`;
    if (!confirm(q)) return;
    setBusy(true); setError(""); setMsg("");
    try {
      if (method === "POST") {
        const r = await api<{ studentName: string; days: number; sets: number; from: string; to: string }>("/api/coach/history", { method, body: { key: s.key, target, confirm: true } });
        setMsg(`已匯入到 ${r.studentName}：${r.days} 堂、${r.sets} 組，${r.from} 到 ${r.to}`);
      } else {
        const r = await api<{ removedDays: number }>("/api/coach/history", { method, body: { key: s.key, confirm: true } });
        setMsg(`已移除 ${r.removedDays} 堂`);
      }
      onDone();
    } catch (e) { setError(e instanceof ApiError ? e.message : "失敗了，請再試一次"); }
    setBusy(false);
  }
  return (
    <section className="space-y-3 py-5">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-[16px] font-semibold text-[var(--text-primary)]">{s.spreadsheet}</h2>
        {s.importedTo ? (
          <Link className="font-mono text-[12px] text-[var(--accent)]" href={`/coach?studentId=${s.importedTo.id}`}>
            已匯入至 {s.importedTo.name} →
          </Link>
        ) : (
          <span className="font-mono text-[12px] text-[var(--text-muted)]">尚未匯入</span>
        )}
      </div>
      <p className="font-mono text-[12px] text-[var(--text-muted)] tabular-nums">
        {s.tabs.length} 個分頁 · 約 {s.weeks} 週 · {s.sessions} 堂 · {s.sets} 組
        {s.bodyRecords ? ` · ${s.bodyRecords} 筆身體紀錄` : ""}
      </p>
      <p className="text-[12px] text-[var(--text-muted)]">分頁：{s.tabs.join("、")}</p>
      <label className="block text-[12.5px] text-[var(--text-muted)]">
        接到哪位學員
        <select className={`${inputCls} mt-1.5 text-[14px]`} value={target} onChange={(e) => setTarget(e.target.value)} disabled={busy}>
          {students.map((x) => <option key={x.id} value={x.id}>{x.name}{x.id === s.nameMatch ? "（名字相同）" : ""}</option>)}
          <option value="new">新增一位只有歷史的學員（沒有登入帳號）</option>
        </select>
      </label>
      <div className="flex gap-2">
        <Btn className="flex-1" onClick={() => run("POST")} disabled={busy}>{busy ? "處理中…" : s.importedTo ? "重新匯入" : "匯入"}</Btn>
        {s.importedTo && <Btn variant="ghost" onClick={() => run("DELETE")} disabled={busy}>移除</Btn>}
      </div>
      {msg && <p className="text-[12.5px] text-[var(--text-primary)]">✓ {msg}</p>}
      <ErrorList message={error} />
    </section>
  );
}
