"use client";

import { useState } from "react";
import { Card, Skeleton } from "@/components/shell";
import { api, useRemote } from "@/lib/client";
import { setsLabel, type HistoryCycleSummary, type HistoryDay } from "@/lib/imported-history";

const md = (d: string | null) => (d ? d.slice(5).replace("-", "/") : "");
const ymd = (d: string | null) => (d ? d.replace(/-/g, "/") : "");

/** 一個歷史週期點開後的每堂課（新的在上面）。 */
function CycleDays({ url }: { url: string }) {
  const { data, error } = useRemote(() => api<{ days: HistoryDay[] }>(url), `hist-days|${url}`);
  if (!data) return error ? <p className="px-4 pb-3 text-sm text-muted">{error}</p> : <Skeleton rows={1} className="px-4" />;
  if (data.days.length === 0) return <p className="px-4 pb-3 text-sm text-muted">這個週期沒有課。</p>;
  return (
    <ul className="divide-y divide-line border-t border-line">
      {[...data.days].reverse().map((d) => (
        <li key={d.id} className="px-4 py-3">
          <p className="text-sm font-semibold">{d.title}<span className="ml-2 text-xs font-normal text-muted">{md(d.date)}</span></p>
          <ul className="mt-1 space-y-1 text-sm">
            {d.items.map((i, n) => (
              <li key={n} className="flex flex-wrap gap-x-2">
                <span className={i.isMain ? "font-medium" : "text-muted"}>{i.exercise}</span>
                <span className="tabular-nums">{setsLabel(i.sets) || "－"}</span>
                {i.note && <span className="text-xs text-muted">（{i.note}）</span>}
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}

/**
 * 舊課表（從 Google 試算表匯入的歷史）：每個分頁一個週期，點開看每堂課與每組。
 * base 是 API 網址（教練端帶 studentId，學員端不用）。學員沒有匯入過就不顯示。
 */
export function ImportedHistory({ base, emptyText }: { base: string; emptyText?: string }) {
  const join = base.includes("?") ? "&" : "?";
  const { data, error } = useRemote(() => api<{ cycles: HistoryCycleSummary[] }>(base), `hist|${base}`);
  const [open, setOpen] = useState<string | null>(null);
  if (!data) return error ? <Card className="text-sm text-muted">{error}</Card> : <Skeleton rows={1} />;
  if (data.cycles.length === 0) return emptyText ? <Card className="text-sm text-muted">{emptyText}</Card> : null;
  const sessions = data.cycles.reduce((a, c) => a + c.sessions, 0);
  return (
    <section className="space-y-2">
      <div>
        <h2 className="font-bold">舊課表</h2>
        <p className="text-xs text-muted">從 Google 試算表匯入，共 {data.cycles.length} 個週期、{sessions} 堂。日期依分頁順序推估，點一個週期看每堂課。</p>
      </div>
      {data.cycles.map((c) => (
        <div key={c.id} className="rounded-xl border border-line bg-card">
          <button type="button" onClick={() => setOpen(open === c.id ? null : c.id)} aria-expanded={open === c.id}
            className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left">
            <span className="min-w-0">
              <b>{c.name.replace(/^歷史｜/, "")}</b>
              <span className="ml-2 text-xs text-muted">{ymd(c.firstDate)} 至 {md(c.lastDate)}・{c.sessions} 堂・{c.sets} 組</span>
            </span>
            <span className={`shrink-0 text-muted transition-transform ${open === c.id ? "rotate-180" : ""}`} aria-hidden>▾</span>
          </button>
          {open === c.id && <CycleDays url={`${base}${join}cycleId=${encodeURIComponent(c.id)}`} />}
        </div>
      ))}
    </section>
  );
}

/** 週期／總表上方的切換：可以選到匯入的歷史週期。只有一個週期時不顯示。 */
export function CyclePicker({ cycles, value, onChange }: { cycles: { id: string; name: string; startWeek: string; weeks: number }[]; value: string | null; onChange: (id: string) => void }) {
  if (cycles.length < 2) return null;
  return (
    <label className="flex items-center gap-2 text-sm">
      <span className="shrink-0 text-muted">看哪個週期</span>
      <select value={value ?? ""} onChange={(e) => onChange(e.target.value)}
        className="min-w-0 flex-1 rounded-lg border border-line bg-card px-2 py-2">
        {cycles.map((c) => <option key={c.id} value={c.id}>{c.name}（{ymd(c.startWeek)} 起 {c.weeks} 週）</option>)}
      </select>
    </label>
  );
}
