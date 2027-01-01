"use client";

import Link from "next/link";
import { PageHeader, Skeleton } from "@/components/shell";
import { api, useRemote } from "@/lib/client";
import type { StudentBrief } from "@/lib/coach-brief";

const CONF_CLS = {
  高: "border-[var(--text-primary)] text-[var(--text-primary)]",
  中: "border-[var(--rule-strong)] text-[var(--text-secondary)]",
  低: "border-[var(--rule)] text-[var(--text-muted)]",
} as const;

/** AI 教練簡報：每位學員本週白話摘要與調整建議（RB-16 混合方向極簡細線版）。 */
export default function CoachBrief() {
  const { data, error } = useRemote(
    () => api<{ briefs: StudentBrief[]; ai: boolean }>("/api/coach/brief"),
    "brief",
  );
  if (!data) return error ? <p className="py-10 text-center text-muted">{error}</p> : <Skeleton rows={3} />;

  return (
    <div className="space-y-4 pb-6">
      <PageHeader
        kicker="AI BRIEF"
        title="AI 教練簡報"
        sub={`依數據整理的本週摘要與建議 · ${data.ai ? "AI 白話摘要" : "規則版"} · 課表不會自動改，由你決定`}
      />

      {data.briefs.length === 0 ? (
        <p className="border-y border-[var(--rule)] py-8 text-center text-[14px] text-[var(--text-muted)]">
          還沒有學員。
        </p>
      ) : (
        <div className="divide-y divide-[var(--rule)] border-y border-[var(--rule)]">
          {data.briefs.map((b) => (
            <article key={b.studentId} className="space-y-3 py-5">
              <div className="flex items-baseline justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className={`h-[6px] w-[6px] shrink-0 rounded-full ${
                      b.signals > 0 ? "bg-[var(--accent)]" : "bg-[var(--status-ok)]"
                    }`}
                    aria-hidden="true"
                  />
                  <h2 className="text-[17px] font-semibold text-[var(--text-primary)]">{b.name}</h2>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-mono text-[12px] text-[var(--text-muted)] tabular-nums">
                    {b.signals} 個訊號
                  </span>
                  <Link
                    href={`/coach/plan?studentId=${b.studentId}`}
                    className="inline-flex min-h-[44px] items-center text-[12.5px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    排課 →
                  </Link>
                </div>
              </div>

              <p className="text-[14.5px] font-medium leading-[1.55] text-[var(--text-primary)]">
                {b.aiText ?? b.headline}
              </p>

              {b.facts.length > 0 && (
                <ul className="space-y-1 text-[13px] leading-relaxed text-[var(--text-muted)]">
                  {b.facts.map((f) => (
                    <li key={f} className="flex items-start gap-2">
                      <span className="mt-[8px] h-[4px] w-[4px] shrink-0 rounded-full bg-[var(--text-dim)]" aria-hidden="true" />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              )}

              {b.suggestions.length > 0 && (
                <ul className="space-y-2.5 pt-1">
                  {b.suggestions.map((s) => (
                    <li
                      key={s.text}
                      className="rounded-[12px] border border-[var(--rule)] bg-[var(--surface-control)] p-3.5 text-[13.5px]"
                    >
                      <div className="flex items-start justify-between gap-2.5">
                        <span className="font-medium leading-snug text-[var(--text-primary)]">{s.text}</span>
                        <span
                          className={`shrink-0 rounded-[8px] border px-2 py-0.5 font-mono text-[11px] font-medium ${CONF_CLS[s.confidence]}`}
                        >
                          信心 {s.confidence}
                        </span>
                      </div>
                      <p className="mt-1.5 text-[12px] leading-relaxed text-[var(--text-muted)]">
                        依據：{s.because}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
