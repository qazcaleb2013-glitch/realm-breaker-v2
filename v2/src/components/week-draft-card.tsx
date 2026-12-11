"use client";

import { useState } from "react";
import { Btn, Card, ErrorList, Skeleton } from "@/components/shell";
import { api, ApiError, useRemote } from "@/lib/client";
import type { DraftChange, DraftKept } from "@/lib/week-draft";

type Preview =
  | { available: false; reason: string }
  | { available: true; weekNo: number; changes: DraftChange[]; kept: DraftKept[]; warnings: string[]; dayCount: number };

/** 下週草稿：複製上週，再依每個主項的推進模式做一個調整。按「採用」才寫進課表，每項調整都能取消。 */
export function WeekDraftCard({ studentId, week, onAdopted }: { studentId: string; week: string; onAdopted: () => void }) {
  const { data, error } = useRemote(() => api<Preview>(`/api/coach/week-draft?studentId=${studentId}&week=${week}`), `wd|${studentId}|${week}`);
  const [off, setOff] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  if (!data) return error ? null : <Skeleton rows={2} />;
  if (!data.available) return null;

  async function adopt() {
    setBusy(true); setErr("");
    try {
      await api("/api/coach/week-draft", { method: "POST", body: { studentId, week, skip: off } });
      onAdopted();
    } catch (e) {
      setErr(e instanceof ApiError || e instanceof Error ? e.message : "採用失敗");
    }
    setBusy(false);
  }
  const on = data.changes.filter((c) => !off.includes(c.id)).length;
  return (
    <Card>
      <div className="flex items-baseline justify-between gap-2"><h2 className="font-bold">第 {data.weekNo} 週草稿</h2><span className="text-xs text-muted">按「採用」才會寫進課表</span></div>
      <p className="mt-1 text-xs text-muted">上週課表複製過來，再依每個主項的推進模式做一個調整（換重量，或擴組數，不會同時）。不想要的調整取消勾選就好。</p>
      {data.warnings.length > 0 && (
        <ul className="mt-2 space-y-1">{data.warnings.map((w, i) => <li key={i} className="rounded-lg border border-warn/40 bg-warn/10 px-2.5 py-1.5 text-xs">{w}</li>)}</ul>
      )}
      <ul className="mt-2 space-y-2">
        {data.changes.map((c) => (
          <li key={c.id} className="rounded-xl border border-line p-2.5">
            <label className="flex items-start gap-2">
              <input type="checkbox" className="mt-1" checked={!off.includes(c.id)} onChange={(e) => setOff(e.target.checked ? off.filter((x) => x !== c.id) : [...off, c.id])} />
              <div className="min-w-0 flex-1">
                <div className="text-sm font-bold">{c.title}</div>
                <div className="text-sm"><span className="text-muted">{c.from}</span> → <b>{c.to}</b></div>
                <details className="mt-1 text-xs text-muted"><summary className="cursor-pointer">為什麼</summary>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4">{c.reasons.map((r, i) => <li key={i}>{r}</li>)}</ul>
                </details>
              </div>
            </label>
          </li>
        ))}
        {data.kept.map((k) => (
          <li key={k.lift} className="rounded-xl border border-line bg-bg px-2.5 py-2 text-xs">
            <b>{k.lift === "squat" ? "蹲舉" : k.lift === "bench" ? "臥推" : "硬舉"}：維持原樣</b>（{k.mode}）
            <div className="mt-0.5 text-muted">{k.reasons.join("；")}</div>
          </li>
        ))}
        {data.changes.length === 0 && data.kept.length === 0 && <li className="text-xs text-muted">這週沒有可以自動調整的主項，採用就等於原樣複製。</li>}
      </ul>
      <Btn className="mt-3 w-full" disabled={busy} onClick={adopt}>{busy ? "寫入中…" : on > 0 ? `採用草稿（${on} 項調整）` : "採用（原樣複製）"}</Btn>
      <ErrorList message={err} details={[]} />
    </Card>
  );
}
