"use client";

import Link from "next/link";
import { Card } from "@/components/shell";
import { api, useRemote } from "@/lib/client";
import type { StudentBrief } from "@/lib/coach-brief";

const CONF = { 高: "bg-brand text-white", 中: "bg-warn/20 text-ink", 低: "bg-line text-muted" } as const;

/** AI 教練助理：每位學員這週的白話摘要 + 建議（只是建議，課表不會自動改）。 */
export default function CoachBrief() {
  const { data, error } = useRemote(() => api<{ briefs: StudentBrief[]; ai: boolean }>("/api/coach/brief", { timeoutMs: 60_000 }), "brief");
  if (!data) return <p className="py-10 text-center text-muted">{error || "整理中…"}</p>;
  return (
    <div className="space-y-4 pb-6">
      <div>
        <div className="flex items-baseline justify-between"><h1 className="text-xl font-bold">AI 教練助理</h1><Link className="text-sm text-brand" href="/coach/overview">回總覽</Link></div>
        <p className="text-sm text-muted">依數據整理的本週摘要與建議・{data.ai ? "已由 AI 改寫成白話" : "規則版"}・課表不會自動改，由你決定</p>
      </div>
      {data.briefs.length === 0 && <p className="text-muted">還沒有學員。</p>}
      {data.briefs.map((b) => (
        <Card key={b.studentId}>
          <div className="flex items-baseline justify-between gap-2"><h2 className="text-lg font-bold">{b.name}</h2><span className="text-xs text-muted">{b.signals} 個訊號</span></div>
          <p className="mt-1 font-medium">{b.aiText ?? b.headline}</p>
          {b.facts.length > 0 && <ul className="mt-2 space-y-0.5 text-sm text-muted">{b.facts.map((f) => <li key={f}>・{f}</li>)}</ul>}
          {b.suggestions.length > 0 && (
            <ul className="mt-3 space-y-2">
              {b.suggestions.map((s) => (
                <li key={s.text} className="rounded-lg bg-bg p-2.5 text-sm">
                  <div className="flex items-start justify-between gap-2"><span className="font-medium">{s.text}</span><span className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${CONF[s.confidence]}`}>信心 {s.confidence}</span></div>
                  <p className="mt-0.5 text-xs text-muted">依據：{s.because}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      ))}
    </div>
  );
}
