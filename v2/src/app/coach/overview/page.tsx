"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { CoachInbox } from "@/components/coach-inbox";
import { FlagBadge, type FlagTone } from "@/components/flag-badge";
import { RiskRadar } from "@/components/risk-radar";
import { Fold, PageHeader, Skeleton } from "@/components/shell";
import { VideoQueueCard } from "@/components/video-feedback";
import { api, useRemote } from "@/lib/client";
import { isUnseen, markAlertsSeen, readSeen } from "@/lib/coach-alerts";
import { phaseOf } from "@/lib/competitions";
import { VIDEO_ENABLED } from "@/lib/features";
import type { InboxItem } from "@/lib/inbox";
import { categoryOfInboxItem } from "@/lib/inbox-view";
import type { StudentOverview } from "@/lib/overview";
import { cardChips, needsRedEdge, shortCompName, type ChipTone } from "@/lib/overview-card";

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

/** RB-16：左側色框只留給紅燈與身體不適，其餘卡片不加色框，避免整頁四種顏色的邊框。 */
function cardLeftBorder(s: StudentOverview): string {
  return needsRedEdge(s.light, s.flags) ? "border-l-[3px] border-l-[#ef4444]" : "";
}

const CHIP_DOT: Record<ChipTone, string> = { danger: "bg-[#ef4444]", warn: "bg-warn", good: "bg-ok" };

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
      <PageHeader kicker="OVERVIEW" title="學員總覽" />

      {/* 3 格核心 KPI 條 */}
      <div className="grid grid-cols-3 gap-2 tabular-nums">
        <div className="surface rounded-xl border border-line px-3 py-2">
          <p className="text-[11px] font-semibold text-muted">待處理警示</p>
          <p className={`mt-0.5 text-xl font-extrabold leading-tight ${alertCount > 0 ? "text-danger" : "text-ink"}`}>
            {alertCount}
          </p>
        </div>
        <div className="surface rounded-xl border border-line px-3 py-2">
          <p className="text-[11px] font-semibold text-muted">新出爐週報</p>
          <p className="mt-0.5 text-xl font-extrabold leading-tight text-ink">
            {newReportCount}
          </p>
        </div>
        <div className="surface rounded-xl border border-line px-3 py-2">
          <p className="text-[11px] font-semibold text-muted">本週完課率</p>
          <p className="mt-0.5 text-xl font-extrabold leading-tight text-ink">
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
            const barTone = pct !== null && pct >= 100 ? "bg-ok" : "bg-brand";
            const lastRecordLabel =
              s.daysSinceLast === null
                ? "尚無記錄"
                : s.daysSinceLast === 0
                  ? "今天記錄"
                  : s.daysSinceLast === 1
                    ? "昨天記錄"
                    : `${s.daysSinceLast} 天前記錄`;
            const { chips, more } = cardChips(s.flags, s.news);
            const infoParts = [
              s.week ? `本週 ${s.week.done}/${s.week.total} 天${s.week.skipped > 0 ? `（${s.week.skipped} 天沒練）` : ""}` : "尚未排課",
              lastRecordLabel,
              s.substituteSets > 0 ? `替代 ${s.substituteSets} 組` : "",
              s.nextCompetition
                ? `${shortCompName(s.nextCompetition.name)} ${s.nextCompetition.days === 0 ? "今天" : `${s.nextCompetition.days} 天`}・${phaseOf(s.nextCompetition.days).label}`
                : "",
            ].filter(Boolean);

            return (
              <section key={s.id} className={`surface rounded-xl border border-line p-3 ${cardLeftBorder(s)}`}>
                {/* 第一列：姓名＋燈號＋新（RB-16：其他徽章收到下面，一列只留最重要的） */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <h3 className="truncate text-base font-extrabold leading-tight text-ink">{s.name}</h3>
                    {lightInfo && (
                      <FlagBadge tone={lightInfo.tone} label={lightInfo.label} className="px-2 py-0.5 text-[10.5px]" />
                    )}
                    {isUnseen(s, seen) && (
                      <span className="rounded-full bg-[#ef4444] px-1.5 py-0.5 text-[10px] font-extrabold leading-none text-white">
                        新
                      </span>
                    )}
                  </div>
                  <span className="shrink-0 text-[11px] font-semibold tabular-nums text-muted">
                    {s.cycle ? `${s.cycle.name} W${s.cycle.weekNo}/${s.cycle.weeks}` : "無進行中週期"}
                  </span>
                </div>

                {/* 警示與好消息：合併成最多 2 個中性膠囊，顏色只用在小圓點 */}
                {chips.length > 0 && (
                  <div className="mt-2 flex flex-wrap items-center gap-1">
                    {chips.map((c) => (
                      <span
                        key={c.text}
                        className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-line bg-sub px-2 py-0.5 text-[11px] font-bold text-ink"
                      >
                        <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${CHIP_DOT[c.tone]}`} aria-hidden="true" />
                        <span className="truncate">{c.text}</span>
                      </span>
                    ))}
                    {more > 0 && <span className="px-1 text-[11px] font-bold text-muted">+{more}</span>}
                  </div>
                )}

                {/* 三項 RPE 偏差＋組數進度 */}
                <div className="mt-2.5 flex items-center justify-between gap-2 tabular-nums">
                  <LiftRpeChips data={s.liftRpe} />
                  {s.sets && (
                    <span className={`shrink-0 text-xs font-extrabold ${pct !== null && pct >= 100 ? "text-ok" : "text-ink"}`}>
                      {s.sets.done} / {s.sets.planned} 組{pct !== null && pct >= 100 ? " ✓" : ""}
                    </span>
                  )}
                </div>

                {pct !== null && (
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-sub">
                    <div className={`h-full rounded-full ${barTone}`} style={{ width: `${Math.min(100, pct)}%` }} />
                  </div>
                )}

                {/* 一行輔助資訊（比賽倒數也併在這裡） */}
                <p className="mt-2 truncate text-[11px] tabular-nums text-muted">{infoParts.join("・")}</p>

                {/* 3 格操作列：同一種樣式，新週報只加一個小圓點 */}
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
                    className="flex h-9 items-center justify-center gap-1.5 rounded-lg border border-line bg-sub text-xs font-bold text-ink hover:border-brand/50"
                  >
                    {s.latestWeeklyReport && <span className="h-1.5 w-1.5 rounded-full bg-brand" aria-label="有新週報" />}
                    {s.latestWeeklyReport ? `${shortReportWeek(s.latestWeeklyReport.weekLabel)} 週報` : "學員週報"}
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

/** 三項本週 RPE 比目標：黃字＝偏累（高 1 以上）、藍字＝偏輕（低 1 以上）、一般字色＝在目標附近、灰＝未記。 */
function LiftRpeChips({ data }: { data: StudentOverview["liftRpe"] }) {
  return (
    <div className="flex flex-wrap items-center gap-1 text-[11px]" aria-label="三項本週 RPE 比目標">
      {(["squat", "bench", "deadlift"] as const).map((l) => {
        const d = data[l];
        // RB-16：底色一律中性，只有偏離目標 1 以上才上色；在目標附近用一般字色，不再整排綠
        const cls =
          d === null
            ? "bg-sub text-muted"
            : d.over >= 1
              ? "bg-sub text-warn"
              : d.over <= -1
                ? "bg-sub text-info"
                : "bg-sub text-ink";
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
