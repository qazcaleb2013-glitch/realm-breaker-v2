"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { CoachInbox } from "@/components/coach-inbox";
import { RiskRadar } from "@/components/risk-radar";
import { Fold, PageHeader, Skeleton } from "@/components/shell";
import { VideoQueueCard } from "@/components/video-feedback";
import { api, useRemote } from "@/lib/client";
import { isUnseen, markAlertsSeen, readSeen } from "@/lib/coach-alerts";
import { todayTaipei } from "@/lib/dates";
import { VIDEO_ENABLED } from "@/lib/features";
import type { InboxItem } from "@/lib/inbox";
import type { StudentOverview } from "@/lib/overview";

type RosterFilter = "all" | "attention" | "report" | "comp";

const WEEKDAY_ZH = ["週日", "週一", "週二", "週三", "週四", "週五", "週六"] as const;

function riskRank(s: StudentOverview): number {
  if (s.light === "red") return 0;
  if (s.flags.length > 0 && s.light === "yellow") return 1;
  if (s.flags.length > 0) return 2;
  if (s.light === "yellow") return 3;
  if (s.nextCompetition && s.nextCompetition.days <= 28) return 4;
  return 5;
}

function statusDotCls(s: StudentOverview): string {
  if (s.light === "red" || s.flags.some((f) => f.includes("不適") || f.includes("天沒練"))) {
    return "bg-[var(--status-alert)]";
  }
  if (s.light === "yellow" || s.flags.length > 0) {
    return "bg-[var(--status-watch)]";
  }
  return "bg-[var(--status-ok)]";
}

function compactCompName(name: string): string {
  return name
    .replace(/^20\d{2}\s*/, "")
    .replace(/健力錦標賽$|健力賽$|錦標賽$|邀請賽$/, "")
    .trim()
    .slice(0, 6);
}

/** 組合零噪點的單行學員副標（週期進度 + 最重要訊號或賽事倒數）。 */
function studentSubline(s: StudentOverview): string {
  const parts: string[] = [];
  if (s.cycle) {
    parts.push(`${s.cycle.name} W${s.cycle.weekNo}/${s.cycle.weeks}`);
  } else {
    parts.push("尚無週期");
  }
  const rpeOvers = (["squat", "bench", "deadlift"] as const)
    .map((k) => s.liftRpe[k]?.over)
    .filter((v): v is number => typeof v === "number");
  const worstOver = rpeOvers.length > 0 ? Math.max(...rpeOvers) : null;

  if (s.flags.length > 0) {
    parts.push(s.flags[0]);
  } else if (worstOver !== null && worstOver >= 1) {
    parts.push(`RPE +${worstOver}`);
  } else if (s.nextCompetition && s.nextCompetition.days <= 90) {
    const label = compactCompName(s.nextCompetition.name) || "比賽";
    parts.push(
      s.nextCompetition.days === 0 ? `${label} 今天` : `${label} ${s.nextCompetition.days} 天`,
    );
  } else if (s.news.length > 0) {
    parts.push(s.news[0]);
  } else if (s.daysSinceLast !== null) {
    parts.push(
      s.daysSinceLast === 0
        ? "今天記錄"
        : s.daysSinceLast === 1
          ? "昨天記錄"
          : `${s.daysSinceLast} 天前記錄`,
    );
  }
  return parts.join(" · ");
}

function formatTodayBadge(): string {
  const d = todayTaipei();
  const wd = WEEKDAY_ZH[new Date(`${d}T00:00:00Z`).getUTCDay()];
  return `${d.slice(5).replace("-", "/")} ${wd}`;
}

export default function CoachOverview() {
  const { data, error } = useRemote(
    () => api<{ students: StudentOverview[] }>("/api/coach/overview"),
    "overview",
  );
  const { data: inboxData, reload: reloadInbox } = useRemote(
    () => api<{ items: InboxItem[] }>("/api/coach/inbox"),
    "overview-inbox",
  );
  const [seen] = useState(readSeen);
  const [rosterFilter, setRosterFilter] = useState<RosterFilter>("all");

  useEffect(() => {
    if (data) markAlertsSeen(data.students);
  }, [data]);

  const sortedStudents = useMemo(() => {
    if (!data) return [];
    return [...data.students].sort(
      (a, b) =>
        riskRank(a) - riskRank(b) ||
        b.flags.length - a.flags.length ||
        (a.nextCompetition?.days ?? 1e9) - (b.nextCompetition?.days ?? 1e9) ||
        a.name.localeCompare(b.name, "zh-Hant"),
    );
  }, [data]);

  const filteredStudents = useMemo(() => {
    switch (rosterFilter) {
      case "attention":
        return sortedStudents.filter((s) => s.light === "red" || s.light === "yellow" || s.flags.length > 0);
      case "report":
        return sortedStudents.filter((s) => Boolean(s.latestWeeklyReport));
      case "comp":
        return sortedStudents.filter((s) => Boolean(s.nextCompetition && s.nextCompetition.days <= 60));
      default:
        return sortedStudents;
    }
  }, [sortedStudents, rosterFilter]);

  if (!data) return error ? <p className="py-10 text-center text-muted">{error}</p> : <Skeleton />;

  const inboxItems = inboxData?.items ?? [];
  const attentionCount = sortedStudents.filter((s) => s.light === "red" || s.flags.length > 0).length;
  const newReportStudents = sortedStudents.filter((s) => Boolean(s.latestWeeklyReport));
  const newReportCount = newReportStudents.length;
  const compCount = sortedStudents.filter((s) => Boolean(s.nextCompetition && s.nextCompetition.days <= 60)).length;

  const totalPlannedSets = sortedStudents.reduce((sum, s) => sum + (s.sets?.planned ?? 0), 0);
  const totalDoneSets = sortedStudents.reduce((sum, s) => sum + (s.sets?.done ?? 0), 0);
  const completionPct = totalPlannedSets > 0 ? Math.round((totalDoneSets / totalPlannedSets) * 100) : null;

  const firstReportStudent = newReportStudents[0] ?? null;

  async function markInboxDone(key: string) {
    await api("/api/coach/inbox", { body: { key } });
    reloadInbox();
  }

  return (
    <div className="pb-6">
      <PageHeader
        kicker="COACH · OVERVIEW"
        title="今日總覽"
        right={<span className="font-mono text-[12px] text-[var(--text-muted)]">{formatTodayBadge()}</span>}
      />

      {/* 三欄等寬大字 KPI（純 1px 上下細線，僅需關注 > 0 用信號橘） */}
      <section
        aria-label="核心指標"
        className="mt-3 grid grid-cols-3 border-y border-[var(--rule)] py-3.5 tabular-nums"
      >
        <div>
          <p className="font-mono text-[11px] font-medium tracking-[0.08em] text-[var(--text-muted)]">
            需關注
          </p>
          <p
            className={`mt-1 font-mono text-[28px] font-normal leading-[1.1] tracking-[-0.03em] ${
              attentionCount > 0 ? "text-[var(--accent)]" : "text-[var(--text-primary)]"
            }`}
          >
            {attentionCount}
          </p>
        </div>
        <div>
          <p className="font-mono text-[11px] font-medium tracking-[0.08em] text-[var(--text-muted)]">
            待讀週報
          </p>
          <p className="mt-1 font-mono text-[28px] font-normal leading-[1.1] tracking-[-0.03em] text-[var(--text-primary)]">
            {newReportCount}
          </p>
        </div>
        <div>
          <p className="font-mono text-[11px] font-medium tracking-[0.08em] text-[var(--text-muted)]">
            本週完課
          </p>
          <p className="mt-1 font-mono text-[28px] font-normal leading-[1.1] tracking-[-0.03em] text-[var(--text-primary)]">
            {completionPct !== null ? `${completionPct}%` : "無"}
          </p>
        </div>
      </section>

      {VIDEO_ENABLED && (
        <div className="pt-3">
          <VideoQueueCard />
        </div>
      )}

      {/* 優先處理收件匣 */}
      <CoachInbox items={inboxData ? inboxItems : undefined} onMarkDone={markInboxDone} />

      {/* 學員狀態清單（零外框 1px 細線列，6px 狀態圓點＋摘要＋右側組數與新週報標示） */}
      <section aria-label="學員狀態" className="pt-4">
        <div className="flex items-center justify-between">
          <h2 className="font-mono text-[11px] font-medium tracking-[0.09em] text-[var(--text-muted)]">
            學員狀態 · {sortedStudents.length} 位
          </h2>
          <span className="font-mono text-[11px] text-[var(--text-muted)]">依優先序</span>
        </div>

        {sortedStudents.length > 0 && (
          <div
            className="no-scrollbar mt-2 flex items-center gap-1.5 overflow-x-auto pb-1"
            role="tablist"
            aria-label="篩選學員狀態"
          >
            {(
              [
                ["all", "全部", sortedStudents.length],
                ["attention", "需關注", attentionCount],
                ["report", "新週報", newReportCount],
                ["comp", "備賽中", compCount],
              ] as const
            ).map(([key, label, count]) => {
              const on = rosterFilter === key;
              return (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  onClick={() => setRosterFilter(key)}
                  className={`inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-[12px] border px-3 text-[12.5px] font-medium tabular-nums transition ${
                    on
                      ? "border-[var(--text-primary)] bg-[var(--cta-bg)] text-[var(--cta-text)]"
                      : "border-[var(--border-control)] bg-[var(--surface-control)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  <span>{label}</span>
                  <span className="font-mono text-[11.5px] opacity-80">{count}</span>
                </button>
              );
            })}
          </div>
        )}

        {sortedStudents.length === 0 ? (
          <p className="border-b border-[var(--rule)] py-8 text-center text-[14px] text-[var(--text-muted)]">
            還沒有學員，請到「學員」分頁新增第一位學員。
          </p>
        ) : filteredStudents.length === 0 ? (
          <p className="border-b border-[var(--rule)] py-8 text-center text-[13px] text-[var(--text-muted)]">
            這個篩選條件下目前沒有符合的學員。
          </p>
        ) : (
          <ul className="mt-1 divide-y divide-[var(--rule)] border-b border-[var(--rule)]">
            {filteredStudents.map((s) => {
              const hasAlert = s.light === "red" || s.flags.length > 0;
              const unseen = isUnseen(s, seen);
              const setsLabel = s.sets ? `${s.sets.done} / ${s.sets.planned} 組` : "尚未排課";
              const reportHref = s.latestWeeklyReport
                ? `/coach/report?studentId=${s.id}&week=${s.latestWeeklyReport.week}`
                : null;
              return (
                <li key={s.id} className="flex min-h-[64px] items-center justify-between gap-3 py-2.5">
                  <Link href={`/coach?studentId=${s.id}`} className="min-w-0 flex-1 py-1">
                    <div className="flex items-center gap-2 text-[15.5px] font-medium text-[var(--text-primary)]">
                      <span
                        className={`h-[6px] w-[6px] shrink-0 rounded-full ${statusDotCls(s)}`}
                        aria-hidden="true"
                      />
                      <span className="truncate">{s.name}</span>
                      {unseen && (
                        <span className="font-mono text-[10.5px] font-semibold text-[var(--accent)]">
                          新動態
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 truncate pl-[14px] text-[12px] text-[var(--text-muted)]">
                      {studentSubline(s)}
                    </p>
                  </Link>

                  <div className="shrink-0 text-right tabular-nums">
                    {reportHref ? (
                      <Link
                        href={reportHref}
                        className="inline-flex min-h-[44px] flex-col items-end justify-center pl-2"
                      >
                        <span className="font-mono text-[13.5px] font-medium text-[var(--text-primary)]">
                          {setsLabel}
                        </span>
                        <span
                          className={`mt-0.5 font-mono text-[11.5px] ${
                            hasAlert || unseen
                              ? "font-semibold text-[var(--accent)]"
                              : "text-[var(--text-secondary)]"
                          }`}
                        >
                          新週報
                        </span>
                      </Link>
                    ) : (
                      <Link
                        href={`/coach?studentId=${s.id}`}
                        className="inline-flex min-h-[44px] flex-col items-end justify-center pl-2"
                      >
                        <span className="font-mono text-[13.5px] font-medium text-[var(--text-primary)]">
                          {setsLabel}
                        </span>
                        <span className="mt-0.5 font-mono text-[11.5px] text-[var(--text-dim)]">
                          {s.sets && s.sets.planned > 0 && s.sets.done >= s.sets.planned
                            ? "已完課"
                            : s.week
                              ? "進行中"
                              : "待排課"}
                        </span>
                      </Link>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* 每屏單一主動作（>=54px 全寬高對比按鈕） */}
      {sortedStudents.length > 0 && (
        <div className="pt-5">
          {firstReportStudent && firstReportStudent.latestWeeklyReport ? (
            <Link
              href={`/coach/report?studentId=${firstReportStudent.id}&week=${firstReportStudent.latestWeeklyReport.week}`}
              className="btn-primary flex min-h-[54px] w-full items-center justify-center rounded-[16px] px-4 text-[15.5px] font-semibold"
            >
              開始審閱 {newReportCount} 份新週報
            </Link>
          ) : (
            <Link
              href={`/coach/plan?studentId=${sortedStudents[0].id}`}
              className="btn-primary flex min-h-[54px] w-full items-center justify-center rounded-[16px] px-4 text-[15.5px] font-semibold"
            >
              前往學員排課
            </Link>
          )}
        </div>
      )}

      {/* 次要工具：風險雷達收合與 CSV 匯出 */}
      <div className="mt-5 space-y-3">
        <Fold title="風險雷達" sub="多維度傷害與疲勞評估（參考用）">
          <RiskRadar />
        </Fold>
        {sortedStudents.length > 0 && (
          <a
            href="/api/coach/export?studentId=all"
            className="flex min-h-[44px] items-center justify-center text-[12.5px] text-[var(--text-muted)] underline-offset-2 hover:text-[var(--text-primary)] hover:underline"
          >
            匯出全部學員訓練紀錄（CSV）
          </a>
        )}
      </div>
    </div>
  );
}
