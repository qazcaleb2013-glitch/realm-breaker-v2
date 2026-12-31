"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { CoachInbox } from "@/components/coach-inbox";
import { FlagBadge, type FlagTone } from "@/components/flag-badge";
import { RiskRadar } from "@/components/risk-radar";
import { Fold, Skeleton } from "@/components/shell";
import { VideoQueueCard } from "@/components/video-feedback";
import { api, useRemote } from "@/lib/client";
import { isUnseen, markAlertsSeen, readSeen } from "@/lib/coach-alerts";
import { phaseOf } from "@/lib/competitions";
import { VIDEO_ENABLED } from "@/lib/features";
import type { InboxItem } from "@/lib/inbox";
import { categoryOfInboxItem } from "@/lib/inbox-view";
import type { StudentOverview } from "@/lib/overview";

type RosterFilter = "all" | "attention" | "report" | "comp";

const LIGHT_LABEL: Record<NonNullable<StudentOverview["light"]>, { tone: FlagTone; label: string }> = {
  red: { tone: "red", label: "紅燈" },
  yellow: { tone: "yellow", label: "黃燈" },
  green: { tone: "green", label: "綠燈" },
};

const LIFT_NAME = { squat: "蹲", bench: "臥", deadlift: "硬" } as const;

function riskRank(s: StudentOverview): number {
  if (s.light === "red") return 0;
  if (s.flags.length > 0 && s.light === "yellow") return 1;
  if (s.flags.length > 0) return 2;
  if (s.light === "yellow") return 3;
  if (s.nextCompetition && s.nextCompetition.days <= 28) return 4;
  return 5;
}

function cardLeftBorder(s: StudentOverview): string {
  if (s.light === "red" || s.flags.some((f) => f.includes("不適"))) return "border-l-[3px] border-l-[#ef4444]";
  if (s.light === "yellow" || s.flags.length > 0) return "border-l-[3px] border-l-warn";
  if (s.nextCompetition && s.nextCompetition.days <= 28) return "border-l-[3px] border-l-info";
  return "border-l-[3px] border-l-ok";
}

export default function CoachOverview() {
  const { data, error } = useRemote(() => api<{ students: StudentOverview[] }>("/api/coach/overview"), "overview");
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
        a.name.localeCompare(b.name),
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
  const alertCount = inboxItems.filter((i) => categoryOfInboxItem(i) === "alert").length;
  const attentionCount = sortedStudents.filter((s) => s.light === "red" || s.flags.length > 0).length;
  const hasRedStudent = sortedStudents.some((s) => s.light === "red" || s.flags.some((f) => f.includes("不適")));
  const newReportCount = sortedStudents.filter((s) => Boolean(s.latestWeeklyReport)).length;
  const compCount = sortedStudents.filter((s) => Boolean(s.nextCompetition && s.nextCompetition.days <= 60)).length;

  const totalPlannedSets = sortedStudents.reduce((sum, s) => sum + (s.sets?.planned ?? 0), 0);
  const totalDoneSets = sortedStudents.reduce((sum, s) => sum + (s.sets?.done ?? 0), 0);
  const completionPct = totalPlannedSets > 0 ? Math.round((totalDoneSets / totalPlannedSets) * 100) : null;

  async function markInboxDone(key: string) {
    await api("/api/coach/inbox", { body: { key } });
    reloadInbox();
  }

  return (
    <div className="space-y-3 pb-6">
      {/* 乾淨頁首（移除與抽屜重複的 4 個頂部連結） */}
      <div className="flex items-end justify-between gap-2 pt-1">
        <div>
          <p className="rb-kicker">OVERVIEW</p>
          <h1 className="text-xl font-extrabold leading-tight">學員總覽</h1>
        </div>
        {sortedStudents.length > 0 && (
          <FlagBadge
            tone={attentionCount === 0 ? "green" : hasRedStudent ? "red" : "yellow"}
            label={attentionCount === 0 ? "目前一切正常" : `${attentionCount} 位需優先關注`}
          />
        )}
      </div>

      {/* 3 格核心 KPI 條 */}
      <div className="grid grid-cols-3 gap-2 tabular-nums">
        <div className="surface rounded-xl border border-line px-3 py-2">
          <p className="text-[11px] font-semibold text-muted">待處理警示</p>
          <p className={`mt-0.5 text-xl font-extrabold leading-tight ${alertCount > 0 ? "text-danger" : "text-ok"}`}>
            {alertCount}
          </p>
        </div>
        <div className="surface rounded-xl border border-line px-3 py-2">
          <p className="text-[11px] font-semibold text-muted">新出爐週報</p>
          <p className={`mt-0.5 text-xl font-extrabold leading-tight ${newReportCount > 0 ? "text-brand" : "text-ink"}`}>
            {newReportCount}
          </p>
        </div>
        <div className="surface rounded-xl border border-line px-3 py-2">
          <p className="text-[11px] font-semibold text-muted">本週完課率</p>
          <p className="mt-0.5 text-xl font-extrabold leading-tight text-ok">
            {completionPct !== null ? `${completionPct}%` : "無"}
          </p>
        </div>
      </div>

      {VIDEO_ENABLED && <VideoQueueCard />}

      {/* 優先待辦收件匣（預設顯示前 3 筆，首屏即可看到下方高風險學員卡） */}
      <CoachInbox items={inboxData ? inboxItems : undefined} onMarkDone={markInboxDone} />

      {/* 學員狀態列表標題與篩選膠囊 */}
      <div className="space-y-2 pt-0.5">
        <div className="flex items-baseline justify-between px-0.5">
          <h2 className="text-xs font-extrabold text-ink">學員狀態 ({sortedStudents.length})</h2>
          <span className="text-[11px] text-muted">依風險優先排序</span>
        </div>

        {sortedStudents.length > 0 && (
          <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="篩選學員狀態">
            {(
              [
                ["all", "全部", sortedStudents.length],
                ["attention", "需注意", attentionCount],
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
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold tabular-nums transition ${
                    on ? "border-brand/50 bg-sub text-ink" : "border-line bg-card text-muted hover:text-ink"
                  }`}
                >
                  {label} {count}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* 學員狀態卡片（依風險排序、紅黃綠旗標與品牌橘徹底分離） */}
      {sortedStudents.length === 0 ? (
        <div className="surface rounded-xl border border-line p-4 text-center text-sm text-muted">
          還沒有學員，請到「學員」分頁新增第一位學員。
        </div>
      ) : filteredStudents.length === 0 ? (
        <div className="surface rounded-xl border border-line p-4 text-center text-xs text-muted">
          這個篩選條件下目前沒有符合的學員。
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredStudents.map((s) => {
            const lightInfo = s.light ? LIGHT_LABEL[s.light] : null;
            const pct = s.sets && s.sets.planned > 0 ? Math.round((s.sets.done / s.sets.planned) * 100) : null;
            const barTone =
              pct !== null && pct >= 100
                ? "bg-ok"
                : s.light === "red" || s.flags.length > 0
                  ? "bg-warn"
                  : s.nextCompetition && s.nextCompetition.days <= 28
                    ? "bg-info"
                    : "bg-brand";
            const lastRecordLabel =
              s.daysSinceLast === null
                ? "尚無記錄"
                : s.daysSinceLast === 0
                  ? "今天記錄"
                  : s.daysSinceLast === 1
                    ? "昨天記錄"
                    : `${s.daysSinceLast} 天前記錄`;
            const shortCompName = s.nextCompetition
              ? s.nextCompetition.name
                  .replace(/^20\d{2}\s*/, "")
                  .replace(/健力錦標賽$|健力賽$|錦標賽$|邀請賽$/, "")
                  .trim()
                  .slice(0, 6)
              : "";

            return (
              <section key={s.id} className={`surface rounded-xl border border-line p-3 ${cardLeftBorder(s)}`}>
                {/* 第一列：姓名 + 語意燈號 + 重點標籤 + 週期 */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                    <h3 className="text-base font-extrabold leading-tight text-ink">{s.name}</h3>
                    {lightInfo && (
                      <FlagBadge tone={lightInfo.tone} label={lightInfo.label} className="px-2 py-0.5 text-[10.5px]" />
                    )}
                    {isUnseen(s, seen) && (
                      <span className="rounded-full bg-[#ef4444] px-1.5 py-0.5 text-[10px] font-extrabold leading-none text-white">
                        新
                      </span>
                    )}
                    {s.nextCompetition && s.nextCompetition.days <= 45 && (
                      <FlagBadge
                        tone="info"
                        dot={false}
                        label={`${shortCompName} ${s.nextCompetition.days === 0 ? "今天" : `${s.nextCompetition.days} 天`}`}
                        className="px-2 py-0.5 text-[10px]"
                      />
                    )}
                    {s.news.length > 0 && (
                      <FlagBadge tone="green" dot={false} label="新 PR" className="px-2 py-0.5 text-[10px]" />
                    )}
                  </div>
                  <span className="shrink-0 text-[11px] font-semibold tabular-nums text-muted">
                    {s.cycle ? `${s.cycle.name} W${s.cycle.weekNo}/${s.cycle.weeks}` : "無進行中週期"}
                  </span>
                </div>

                {/* 警示與好消息膠囊 */}
                {(s.flags.length > 0 || s.news.length > 0) && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {s.flags.map((f) => {
                      const isDanger = f.includes("不適") || f.includes("天沒練");
                      return (
                        <span
                          key={f}
                          className={`rounded-md border px-2 py-0.5 text-[11px] font-bold ${
                            isDanger
                              ? "border-[#ef4444]/40 bg-[#ef4444]/12 text-danger"
                              : "border-warn/40 bg-warn/12 text-warn"
                          }`}
                        >
                          {f}
                        </span>
                      );
                    })}
                    {s.news.map((n) => (
                      <span
                        key={n}
                        className="rounded-md border border-ok/35 bg-ok/12 px-2 py-0.5 text-[11px] font-bold text-ok"
                      >
                        {n}
                      </span>
                    ))}
                  </div>
                )}

                {/* 第二列：三項 RPE 偏差微標籤 + 組數進度 */}
                <div className="mt-2.5 flex items-center justify-between gap-2 tabular-nums">
                  <LiftRpeChips data={s.liftRpe} />
                  {s.sets && (
                    <span className={`shrink-0 text-xs font-extrabold ${pct !== null && pct >= 100 ? "text-ok" : "text-ink"}`}>
                      {s.sets.done} / {s.sets.planned} 組{pct !== null && pct >= 100 ? " ✓" : ""}
                    </span>
                  )}
                </div>

                {/* 進度條 */}
                {pct !== null && (
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-sub">
                    <div className={`h-full rounded-full ${barTone}`} style={{ width: `${Math.min(100, pct)}%` }} />
                  </div>
                )}

                {/* 精簡輔助資訊列 */}
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] tabular-nums text-muted">
                  <span>
                    {s.week ? `本週 ${s.week.done}/${s.week.total} 天` : "尚未排課"}
                    {s.week && s.week.skipped > 0 ? `（${s.week.skipped} 天沒練）` : ""}
                    {"・"}
                    {lastRecordLabel}
                    {s.substituteSets > 0 ? `・替代 ${s.substituteSets} 組` : ""}
                  </span>
                  {s.nextCompetition && (
                    <span>{phaseOf(s.nextCompetition.days).label}</span>
                  )}
                </div>

                {/* 3 格簡潔操作列 */}
                <div className="mt-2.5 grid grid-cols-3 gap-1.5">
                  <Link
                    href={`/coach?studentId=${s.id}&tab=data`}
                    className="flex h-9 items-center justify-center rounded-lg border border-line bg-sub text-xs font-bold text-ink hover:border-brand/50"
                  >
                    看學員
                  </Link>
                  <Link
                    href={
                      s.latestWeeklyReport
                        ? `/coach/report?studentId=${s.id}&week=${s.latestWeeklyReport.week}`
                        : `/coach/report?studentId=${s.id}`
                    }
                    className={`flex h-9 items-center justify-center rounded-lg border text-xs font-bold ${
                      s.latestWeeklyReport
                        ? "border-brand/45 bg-brand-soft text-brand"
                        : "border-line bg-sub text-ink hover:border-brand/50"
                    }`}
                  >
                    {s.latestWeeklyReport
                      ? `${shortReportWeek(s.latestWeeklyReport.weekLabel)} 週報 →`
                      : "學員週報"}
                  </Link>
                  <Link
                    href={`/coach/plan?studentId=${s.id}`}
                    className="flex h-9 items-center justify-center rounded-lg border border-line bg-sub text-xs font-bold text-ink hover:border-brand/50"
                  >
                    排課
                  </Link>
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* 風險雷達收合於學員清單下方，避免佔用總覽首屏 */}
      <Fold title="風險雷達" sub="多維度傷害與疲勞評估（參考用）">
        <RiskRadar />
      </Fold>

      {sortedStudents.length > 0 && (
        <a
          href="/api/coach/export?studentId=all"
          className="block py-1 text-center text-xs text-muted underline-offset-2 hover:text-brand hover:underline"
        >
          匯出全部學員訓練紀錄（CSV）
        </a>
      )}
    </div>
  );
}

function shortReportWeek(label: string): string {
  const w = label.match(/W\d+/i)?.[0];
  if (w) return w.toUpperCase();
  const num = label.match(/第\s*(\d+)/)?.[1];
  if (num) return `W${num}`;
  return "最新";
}

/** 三項本週 RPE 比目標：黃＝偏累（高 1 以上）、藍＝偏輕（低 1 以上）、綠＝在目標附近、灰＝未記。 */
function LiftRpeChips({ data }: { data: StudentOverview["liftRpe"] }) {
  return (
    <div className="flex flex-wrap items-center gap-1 text-[11px]" aria-label="三項本週 RPE 比目標">
      {(["squat", "bench", "deadlift"] as const).map((l) => {
        const d = data[l];
        const cls =
          d === null
            ? "bg-bg text-muted"
            : d.over >= 1
              ? "bg-warn/15 text-warn"
              : d.over <= -1
                ? "bg-info/15 text-info"
                : "bg-ok/15 text-ok";
        const label = d === null ? "未記" : `${d.over > 0 ? "+" : ""}${d.over}`;
        const title = d === null ? "本週還沒有這一項的 RPE 紀錄" : `${d.sets} 組平均比目標 RPE ${label}`;
        return (
          <span key={l} title={title} className={`rounded-md px-1.5 py-0.5 font-mono font-bold tabular-nums ${cls}`}>
            {LIFT_NAME[l]} {label}
          </span>
        );
      })}
    </div>
  );
}
