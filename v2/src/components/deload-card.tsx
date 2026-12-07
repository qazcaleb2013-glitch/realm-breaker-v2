"use client";

import { useState } from "react";
import { Btn, ErrorList } from "@/components/shell";
import { api, ApiError, useRemote } from "@/lib/client";
import type { DeloadAdvice } from "@/lib/deload";

/** 排課頁：疲勞累積時提醒可以考慮下週減量；按鈕把下週主項組數減 40%。 */
export function DeloadCard({ studentId, nextWeek, nextLabel, onApplied }: { studentId: string; nextWeek: string; nextLabel: string; onApplied: () => void }) {
  const { data } = useRemote(() => api<DeloadAdvice>(`/api/coach/deload?studentId=${studentId}`), `deload|${studentId}`);
  const [hidden, setHidden] = useState(false);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  if (!data?.suggest || hidden) return null;
  async function apply() {
    if (!confirm(`把 ${nextLabel} 還沒記錄的主項組數減 40%？`)) return;
    setError("");
    try { const r = await api<{ changed: number }>("/api/coach/deload", { body: { studentId, week: nextWeek } }); setMsg(`已調整 ${r.changed} 個主項`); onApplied(); }
    catch (e) { setError(e instanceof ApiError ? e.message : "套用失敗"); }
  }
  return (
    <div className="rounded-xl border border-warn bg-card p-3 text-sm">
      <p className="font-bold text-warn">⚠ 可以考慮下週減量</p>
      <ul className="mt-1 list-inside list-disc text-xs text-muted">{data.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
      {msg ? <p className="mt-2 text-xs text-ok">{msg}</p> : (
        <div className="mt-2 flex gap-2">
          <Btn onClick={apply}>{nextLabel} 套用減量（主項組數 −40%）</Btn>
          <Btn variant="ghost" onClick={() => setHidden(true)}>先不要</Btn>
        </div>
      )}
      <ErrorList message={error} />
    </div>
  );
}
