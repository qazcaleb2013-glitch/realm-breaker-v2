"use client";

import Link from "next/link";
import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Btn, PageHeader, Skeleton } from "@/components/shell";
import { StudentWeeklyReportView } from "@/components/student-weekly-report-view";
import { api, useRemote } from "@/lib/client";
import { addDays } from "@/lib/dates";
import type { WeeklyReport } from "@/lib/weekly-report";

const md = (d: string) => d.slice(5).replace("-", "/");

/** 把本週全隊統整存到雲端硬碟（每週六晚上也會自動存一次）。 */
function SaveDigest() {
  const [state, setState] = useState<"idle" | "busy" | "done" | "fail">("idle");
  const save = async () => {
    setState("busy");
    try {
      await api("/api/coach/weekly-digest", { method: "POST", timeoutMs: 60_000 });
      setState("done");
    } catch {
      setState("fail");
    }
  };
  return (
    <div className="flex items-center justify-between gap-3 border-y border-[var(--rule)] py-3 text-[13px]">
      <p className="text-[var(--text-muted)]">
        {state === "done"
          ? "✓ 本週全隊統整已存到雲端硬碟"
          : state === "fail"
            ? "存檔失敗，請再試一次"
            : "全隊統整每週六晚上 8 點自動存到雲端硬碟"}
      </p>
      <Btn variant="ghost" onClick={save} disabled={state === "busy"} className="shrink-0 text-[12.5px]">
        {state === "busy" ? "存檔中…" : "現在存一份"}
      </Btn>
    </div>
  );
}

function TeamCompletionView({ onOpenStudent }: { onOpenStudent: (studentId: string, week: string) => void }) {
  const [week, setWeek] = useState<string | null>(null);
  const { data } = useRemote(
    () => api<WeeklyReport>(`/api/coach/weekly-report${week ? `?week=${week}` : ""}`),
    `report|${week ?? "last"}`,
  );
  if (!data) return <Skeleton />;
  const planned = data.rows.filter((r) => r.days.total > 0);
  const full = planned.filter((r) => r.days.done >= r.days.total);
  const behind = planned.filter((r) => r.days.done < r.days.total);
  const prs = data.rows.filter((r) => r.prs.length);
  const high = data.rows.filter((r) => r.rpeOver !== null && r.rpeOver >= 1);
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          aria-label="上一週"
          onClick={() => setWeek(addDays(data.week, -7))}
          className="rb-touch-btn h-[44px] w-[44px]"
        >
          ‹
        </button>
        <p className="font-mono text-[13.5px] font-medium tabular-nums text-[var(--text-primary)]">
          {md(data.week)} 至 {md(data.end)} 全隊完成度
        </p>
        <button
          type="button"
          aria-label="下一週"
          onClick={() => setWeek(addDays(data.week, 7))}
          className="rb-touch-btn h-[44px] w-[44px]"
        >
          ›
        </button>
      </div>

      <SaveDigest />

      <dl className="space-y-2 border-b border-[var(--rule)] pb-4 text-[13px]">
        <div className="flex gap-2">
          <dt className="w-20 shrink-0 text-[var(--text-muted)]">完成全部</dt>
          <dd className="text-[var(--text-primary)]">{full.length ? full.map((r) => r.name).join("、") : "無"}</dd>
        </div>
        <div className="flex gap-2">
          <dt className="w-20 shrink-0 text-[var(--text-muted)]">尚未練完</dt>
          <dd className="text-[var(--text-secondary)]">
            {behind.length ? behind.map((r) => `${r.name}（${r.days.done}/${r.days.total} 天）`).join("、") : "無"}
          </dd>
        </div>
        <div className="flex gap-2">
          <dt className="w-20 shrink-0 text-[var(--text-muted)]">新紀錄</dt>
          <dd className="text-[var(--text-primary)]">
            {prs.length ? prs.map((r) => `${r.name} ${r.prs.join("、")}`).join("；") : "無"}
          </dd>
        </div>
        <div className="flex gap-2">
          <dt className="w-20 shrink-0 text-[var(--text-muted)]">RPE 偏高</dt>
          <dd className={high.length ? "font-medium text-[var(--accent)]" : "text-[var(--text-muted)]"}>
            {high.length ? high.map((r) => `${r.name} +${r.rpeOver}`).join("、") : "無"}
          </dd>
        </div>
      </dl>

      <ul className="divide-y divide-[var(--rule)] border-b border-[var(--rule)]">
        {data.rows.map((r) => (
          <li key={r.id} className="space-y-2.5 py-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[16px] font-semibold text-[var(--text-primary)]">{r.name}</h2>
              <div className="flex items-center gap-3 text-[12.5px]">
                <button
                  type="button"
                  onClick={() => onOpenStudent(r.id, data.week)}
                  className="inline-flex min-h-[44px] items-center font-medium text-[var(--text-primary)] underline underline-offset-2"
                >
                  看完整週報 →
                </button>
                <Link
                  className="inline-flex min-h-[44px] items-center text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  href={`/coach?studentId=${r.id}`}
                >
                  看數據
                </Link>
              </div>
            </div>
            <dl className="grid grid-cols-4 gap-2 text-center text-[12px] tabular-nums">
              <div>
                <dt className="text-[var(--text-muted)]">天數</dt>
                <dd className="mt-0.5 font-mono text-[14px] font-medium text-[var(--text-primary)]">
                  {r.days.total ? `${r.days.done}/${r.days.total}` : "無"}
                </dd>
              </div>
              <div>
                <dt className="text-[var(--text-muted)]">組數</dt>
                <dd className="mt-0.5 font-mono text-[14px] font-medium text-[var(--text-primary)]">
                  {r.sets.planned ? `${r.sets.done}/${r.sets.planned}` : "無"}
                </dd>
              </div>
              <div>
                <dt className="text-[var(--text-muted)]">RPE 差</dt>
                <dd
                  className={`mt-0.5 font-mono text-[14px] font-medium ${
                    r.rpeOver !== null && r.rpeOver >= 1 ? "text-[var(--accent)]" : "text-[var(--text-primary)]"
                  }`}
                >
                  {r.rpeOver === null ? "無" : `${r.rpeOver > 0 ? "+" : ""}${r.rpeOver}`}
                </dd>
              </div>
              <div>
                <dt className="text-[var(--text-muted)]">填狀態</dt>
                <dd className="mt-0.5 font-mono text-[14px] font-medium text-[var(--text-primary)]">
                  {r.readinessDays} 天
                </dd>
              </div>
            </dl>
            {r.prs.length > 0 && (
              <p className="font-mono text-[12px] text-[var(--accent)]">PR · {r.prs.join("、")}</p>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function CoachReportContent() {
  const sp = useSearchParams();
  const router = useRouter();
  const urlStudentId = sp.get("studentId") ?? "";
  const urlWeek = sp.get("week") ?? "";
  const urlMode = sp.get("view") === "team" && !urlStudentId ? "team" : "student";
  const [mode, setMode] = useState<"student" | "team">(urlMode);

  const syncUrl = (sid: string, wk: string) => {
    const next = new URLSearchParams();
    if (sid) next.set("studentId", sid);
    if (wk) next.set("week", wk);
    const qs = next.toString();
    router.replace(qs ? `/coach/report?${qs}` : "/coach/report", { scroll: false });
  };

  return (
    <div className="space-y-4 pb-6">
      <PageHeader
        kicker="WEEKLY REPORT"
        title="學員週報"
        right={
          <div className="flex items-center gap-1 rounded-[12px] border border-[var(--border-control)] bg-[var(--surface-control)] p-1 text-[12.5px]">
            <button
              type="button"
              onClick={() => setMode("student")}
              className={`min-h-[36px] rounded-[9px] px-3 font-medium transition ${
                mode === "student"
                  ? "bg-[var(--cta-bg)] text-[var(--cta-text)]"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              個別週報
            </button>
            <button
              type="button"
              onClick={() => setMode("team")}
              className={`min-h-[36px] rounded-[9px] px-3 font-medium transition ${
                mode === "team"
                  ? "bg-[var(--cta-bg)] text-[var(--cta-text)]"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              全隊總表
            </button>
          </div>
        }
      />

      {mode === "student" ? (
        <StudentWeeklyReportView
          studentId={urlStudentId}
          week={urlWeek}
          onNavigate={syncUrl}
        />
      ) : (
        <TeamCompletionView
          onOpenStudent={(sid, wk) => {
            setMode("student");
            syncUrl(sid, wk);
          }}
        />
      )}
    </div>
  );
}

export default function ReportPage() {
  return (
    <Suspense fallback={<Skeleton rows={4} />}>
      <CoachReportContent />
    </Suspense>
  );
}
