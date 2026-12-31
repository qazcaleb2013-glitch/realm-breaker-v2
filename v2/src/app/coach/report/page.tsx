"use client";

import Link from "next/link";
import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Btn, Card, Skeleton } from "@/components/shell";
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
    <Card className="flex items-center justify-between gap-3 text-sm">
      <p className="text-muted">
        {state === "done"
          ? "✓ 本週全隊統整已存到雲端硬碟"
          : state === "fail"
            ? "存檔失敗，請再試一次"
            : "全隊統整每週六晚上 8 點自動存到雲端硬碟"}
      </p>
      <Btn variant="ghost" onClick={save} disabled={state === "busy"}>
        {state === "busy" ? "存檔中…" : "現在存一份"}
      </Btn>
    </Card>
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
      <div className="flex items-center justify-between">
        <Btn variant="ghost" onClick={() => setWeek(addDays(data.week, -7))}>
          ‹
        </Btn>
        <div className="text-center">
          <p className="text-sm font-bold">
            {md(data.week)} 至 {md(data.end)} 全隊完成度
          </p>
        </div>
        <Btn variant="ghost" onClick={() => setWeek(addDays(data.week, 7))}>
          ›
        </Btn>
      </div>
      <SaveDigest />
      <Card className="space-y-2 text-sm">
        <p>✅ 完成全部：{full.length ? full.map((r) => r.name).join("、") : "無"}</p>
        <p>
          ⚠️ 尚未練完：
          {behind.length ? behind.map((r) => `${r.name}（${r.days.done}/${r.days.total} 天）`).join("、") : "無"}
        </p>
        <p>🏆 新紀錄：{prs.length ? prs.map((r) => `${r.name} ${r.prs.join("、")}`).join("；") : "無"}</p>
        <p>📈 RPE 偏高：{high.length ? high.map((r) => `${r.name} +${r.rpeOver}`).join("、") : "無"}</p>
      </Card>
      {data.rows.map((r) => (
        <Card key={r.id}>
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="font-bold">{r.name}</h2>
            <div className="flex gap-3 text-xs">
              <button
                type="button"
                onClick={() => onOpenStudent(r.id, data.week)}
                className="font-bold text-brand hover:underline"
              >
                看完整週報 →
              </button>
              <Link className="text-muted hover:text-brand" href={`/coach?studentId=${r.id}`}>
                看數據
              </Link>
            </div>
          </div>
          <dl className="mt-2 grid grid-cols-4 gap-2 text-center text-xs">
            <div>
              <dt className="text-muted">天數</dt>
              <dd className="font-bold">{r.days.total ? `${r.days.done}/${r.days.total}` : "無"}</dd>
            </div>
            <div>
              <dt className="text-muted">組數</dt>
              <dd className="font-bold">{r.sets.planned ? `${r.sets.done}/${r.sets.planned}` : "無"}</dd>
            </div>
            <div>
              <dt className="text-muted">RPE 差</dt>
              <dd className={`font-bold ${r.rpeOver !== null && r.rpeOver >= 1 ? "text-[#ff6b6b]" : ""}`}>
                {r.rpeOver === null ? "無" : `${r.rpeOver > 0 ? "+" : ""}${r.rpeOver}`}
              </dd>
            </div>
            <div>
              <dt className="text-muted">填狀態</dt>
              <dd className="font-bold">{r.readinessDays} 天</dd>
            </div>
          </dl>
          {r.prs.length > 0 && <p className="mt-2 text-xs text-ok">🏆 {r.prs.join("、")}</p>}
        </Card>
      ))}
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
    <div className="space-y-3 pb-6">
      <div className="flex items-end justify-between gap-2 pt-1">
        <div>
          <p className="rb-kicker">WEEKLY REPORT</p>
          <h1 className="text-xl font-extrabold leading-tight">學員週報</h1>
        </div>
        <div className="grid grid-cols-2 gap-1 rounded-xl border border-line bg-card p-1 text-xs">
          <button
            type="button"
            onClick={() => setMode("student")}
            className={`h-7 rounded-lg px-2.5 font-extrabold transition ${
              mode === "student" ? "btn-primary" : "text-muted hover:text-ink"
            }`}
          >
            個別週報
          </button>
          <button
            type="button"
            onClick={() => setMode("team")}
            className={`h-7 rounded-lg px-2.5 font-extrabold transition ${
              mode === "team" ? "btn-primary" : "text-muted hover:text-ink"
            }`}
          >
            全隊總表
          </button>
        </div>
      </div>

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
