"use client";

import { useState } from "react";
import { Btn, Card, ErrorList } from "@/components/shell";
import { api, ApiError } from "@/lib/client";
import { parseSheet } from "@/lib/sheet-import";

/** 排課頁：從試算表複製整段貼上，預覽後套用到這一週（會取代這週還沒記錄的課）。 */
export function SheetImport({ studentId, week, weekLabel, onDone }: { studentId: string; week: string; weekLabel: string; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const r = text.trim() ? parseSheet(text, week) : null;
  const count = r?.days.reduce((a, d) => a + d.items.length, 0) ?? 0;
  async function apply() {
    if (!r || r.errors.length || !confirm(`用貼上的 ${count} 個動作取代 ${weekLabel} 的課表？`)) return;
    setBusy(true); setError("");
    try { await api("/api/coach/plan", { method: "PUT", body: { studentId, week, days: r.days } }); setText(""); setOpen(false); onDone(); }
    catch (e) { setError(e instanceof ApiError ? [e.message, ...e.details].join("\n") : "匯入失敗"); }
    setBusy(false);
  }
  if (!open) return <button type="button" className="w-full rounded-xl border border-dashed border-line py-2.5 text-sm text-muted" onClick={() => setOpen(true)}>📋 從試算表貼上匯入 {weekLabel}</button>;
  return (
    <Card>
      <div className="flex items-baseline justify-between"><h2 className="font-bold">從試算表貼上</h2><button className="text-xs text-muted" onClick={() => setOpen(false)}>收起</button></div>
      <p className="mt-1 text-xs text-muted">每列：天｜動作｜組｜次｜RPE｜重量｜備註。天寫 D1～D7；重量寫 140 或 80-87.5，留空＝輔助項；輔助項 RPE 欄可寫 RIR2 或 MRS。標題列會自動略過。</p>
      <textarea className="mt-2 h-36 w-full rounded-lg border border-line bg-bg p-2 font-mono text-xs" value={text} placeholder={"D1\t低槓深蹲\t5\t3\t7.5\t140\nD1\t腿推\t3\t12\tRIR2\nD2\t臥推\t4\t5\t8\t90-95"} onChange={(e) => setText(e.target.value)} />
      {r && (
        <div className="mt-2 rounded-lg bg-bg p-2 text-xs">
          {r.days.map((d) => (
            <p key={d.date}><b>{d.title}</b>：{d.items.map((i) => `${i.exercise} ${i.sets}×${i.reps}${i.effort === "mrs" ? " MRS" : i.effort === "rir" ? ` RIR${i.targetRir}` : ` @${i.targetRpe}`}${i.isMain ? `・${i.loadMinKg === i.loadMaxKg ? i.loadMinKg : `${i.loadMinKg}-${i.loadMaxKg}`}kg` : ""}`).join("、")}</p>
          ))}
          <p className={r.errors.length ? "text-brand" : "text-ok"}>{r.errors.length ? r.errors.join("；") : `✓ ${count} 個動作，0 個錯誤`}</p>
        </div>
      )}
      <Btn className="mt-2 w-full" onClick={apply} disabled={busy || !r || r.errors.length > 0 || count === 0}>{busy ? "匯入中…" : `套用到 ${weekLabel}`}</Btn>
      <ErrorList message={error} />
    </Card>
  );
}
