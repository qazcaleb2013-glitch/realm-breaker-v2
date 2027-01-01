"use client";

import Link from "next/link";
import { useState } from "react";
import { FlagBadge, type FlagTone } from "@/components/flag-badge";
import { ReviewWeek } from "@/components/review-week";
import { api, kg, useRemote } from "@/lib/client";
import { daysBetween, nextCompetition, phaseOf } from "@/lib/competitions";
import { todayTaipei } from "@/lib/dates";
import { targetLabel } from "@/lib/effort";
import type { ReadinessLight } from "@/lib/readiness-light";
import type { Competition, Effort, Readiness } from "@/lib/types";

export interface ContextWeekPlanItem {
  exercise: string;
  isMain: boolean;
  sets: number;
  reps: number;
  effort: Effort;
  targetRpe: number;
  targetRir: number | null;
  scheme: string;
  topSetReps: number | null;
  backoffPct: number | null;
  backoffRpe?: number | null;
  loadMinKg: number;
  loadMaxKg: number;
}

export interface ContextWeekPlanDay {
  id: string;
  dayNo: number;
  title: string;
  completedAt?: string | null;
  skipped?: boolean;
  status: "done" | "skipped" | "todo";
  doneOn: string | null;
  items: ContextWeekPlanItem[];
}

const LIGHT_BADGE: Record<ReadinessLight["color"], { tone: FlagTone; label: string }> = {
  green: { tone: "green", label: "綠燈" },
  yellow: { tone: "yellow", label: "黃燈" },
  red: { tone: "red", label: "紅燈" },
};

export function planItemLine(x: ContextWeekPlanItem): string {
  const isTop = x.scheme === "topset" && x.isMain && x.sets >= 2;
  const scheme = isTop
    ? `Top ${x.topSetReps ?? x.reps} 下＋回拉 ${x.sets - 1}×${x.reps}${x.backoffPct ? `（${x.backoffPct}%）` : ""}`
    : `${x.sets}×${x.reps}`;
  const backoff =
    isTop && x.effort === "rpe" && x.backoffRpe !== undefined && x.backoffRpe !== null && x.backoffRpe !== x.targetRpe
      ? `／回拉 RPE ${x.backoffRpe}`
      : "";
  const load =
    x.loadMaxKg > 0
      ? `・${x.loadMinKg === x.loadMaxKg ? kg(x.loadMinKg) : `${kg(x.loadMinKg)} 至 ${kg(x.loadMaxKg)}`} kg`
      : "";
  return `${scheme}・${targetLabel(x.effort, x.targetRpe, x.targetRir)}${backoff}${load}`;
}

/**
 * 單行狀態與情境條（對照 mockup 01-student-today.html）：
 * 把原本佔據 1.5 屏的身體狀態卡、綠燈卡、比賽倒數卡、本週課表與教練提醒收合為一列，
 * 讓學員首屏直接進入當前動作的組數記錄；點一下即可展開全部參考資訊。
 */
export function TodayContextStrip({
  coachNote,
  weekPlan,
  selectedDayId,
  date,
  onPickDay,
}: {
  coachNote: string;
  weekPlan: ContextWeekPlanDay[];
  selectedDayId: string;
  date?: string;
  onPickDay: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const { data: lightData } = useRemote(() => api<{ light: ReadinessLight | null }>("/api/student/light"), "ctx-light");
  const { data: rdData } = useRemote(() => api<{ readiness: Readiness[] }>("/api/student/readiness"), "ctx-readiness");
  const { data: compData } = useRemote(() => api<{ competitions: Competition[] }>("/api/competitions"), "ctx-comp");

  const today = todayTaipei();
  const light = lightData?.light ?? null;
  const todayRd = rdData?.readiness.find((r) => r.date === today) ?? null;
  const nextComp = compData?.competitions ? nextCompetition(compData.competitions, today) : null;
  const compDays = nextComp ? daysBetween(today, nextComp.date) : null;
  const compPhase = compDays !== null ? phaseOf(compDays) : null;

  const badge = light
    ? LIGHT_BADGE[light.color]
    : todayRd
      ? { tone: "green" as FlagTone, label: "已晨檢" }
      : { tone: "none" as FlagTone, label: "狀態未記" };

  const shortCompName = nextComp
    ? nextComp.name
        .replace(/^20\d{2}\s*/, "")
        .replace(/健力錦標賽$|健力賽$|錦標賽$|邀請賽$/, "")
        .trim()
        .slice(0, 6)
    : "";

  return (
    <div className="rounded-xl border border-line bg-card">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex min-h-10 w-full items-center gap-2 px-2.5 py-1.5 text-left text-xs text-ink"
      >
        <FlagBadge tone={badge.tone} label={badge.label} className="px-2 py-0.5 text-[11px]" />
        {nextComp && compDays !== null && (
          <>
            <span className="text-line" aria-hidden="true">|</span>
            <span className="shrink-0 whitespace-nowrap text-muted">
              {shortCompName} <b className="text-ink">{compDays === 0 ? "今天" : `${compDays} 天`}</b>
            </span>
          </>
        )}
        {coachNote ? (
          <>
            <span className="text-line" aria-hidden="true">|</span>
            <span className="min-w-0 flex-1 truncate text-muted">提醒：{coachNote}</span>
          </>
        ) : (
          <span className="min-w-0 flex-1 truncate text-muted">本週課表與狀態詳情</span>
        )}
        <span className={`shrink-0 text-muted transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true">
          ▾
        </span>
      </button>

      {open && (
        <div className="space-y-3 border-t border-line px-3 py-3 text-xs">
          {coachNote && (
            <div className="rounded-lg border border-brand/35 bg-brand-soft px-3 py-2 text-sm">
              <b className="text-brand">教練提醒　</b>
              <span>{coachNote}</span>
            </div>
          )}

          <div className="flex items-center justify-between gap-2 rounded-lg border border-line bg-bg px-3 py-2">
            <div className="min-w-0">
              <p className="font-bold text-ink">
                今日身體狀態：{todayRd ? "已記錄" : "未記錄"}
                {light && <span className="ml-2 font-normal text-muted">{light.advice}</span>}
              </p>
              {todayRd && (
                <p className="mt-0.5 text-[11px] text-muted">
                  {[
                    todayRd.sleepHours != null && `睡眠 ${todayRd.sleepHours} 時`,
                    todayRd.bodyweightKg != null && `體重 ${todayRd.bodyweightKg} kg`,
                    todayRd.hrv != null && `HRV ${todayRd.hrv}`,
                    todayRd.bodyFeel != null && `體感 ${todayRd.bodyFeel}/5`,
                  ]
                    .filter(Boolean)
                    .join("・") || "已儲存"}
                </p>
              )}
            </div>
            <Link
              href="/student/checkin?edit=1"
              className="shrink-0 rounded-lg border border-line bg-card px-2.5 py-1.5 text-xs font-bold text-ink"
            >
              {todayRd ? "修改" : "填寫"}
            </Link>
          </div>

          {nextComp && compDays !== null && compPhase && (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-warn/35 bg-warn/10 px-3 py-2">
              <div className="min-w-0">
                <p className="font-bold text-ink">{nextComp.name}</p>
                <p className="text-[11px] text-muted">
                  {nextComp.date.slice(5).replace("-", "/")} · {compPhase.label}
                  {nextComp.weightClass ? ` · ${nextComp.weightClass}kg 級` : ""}
                </p>
              </div>
              <span className="shrink-0 font-bold text-warn">
                {compDays === 0 ? "今天" : `還有 ${compDays} 天`}
              </span>
            </div>
          )}

          {weekPlan.length > 0 && (
            <div className="space-y-1.5">
              <p className="font-bold text-muted">這週的課表（{weekPlan.length} 天）</p>
              <ol className="space-y-1.5">
                {weekPlan.map((d) => (
                  <li
                    key={d.id}
                    className={`rounded-lg border px-2.5 py-2 ${
                      d.id === selectedDayId ? "border-brand/50 bg-brand-soft" : "border-line bg-bg"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onPickDay(d.id);
                        setOpen(false);
                      }}
                      className="flex w-full items-center justify-between gap-2 text-left"
                    >
                      <span className="font-bold text-ink">
                        D{d.dayNo}
                        {d.title ? `・${d.title}` : ""}
                      </span>
                      <span className="text-[11px] text-muted">
                        {d.skipped || d.status === "skipped"
                          ? "沒練"
                          : d.completedAt
                            ? "✓ 已完課"
                            : d.status === "done"
                              ? "組數已記・待完課"
                              : d.id === selectedDayId
                                ? "目前這天"
                                : "切換"}
                      </span>
                    </button>
                    {d.items.length > 0 && (
                      <ul className="mt-1 space-y-1 text-[11px] text-muted">
                        {d.items.map((x, idx) => (
                          <li key={idx} className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                            <span className={`shrink-0 ${x.isMain ? "font-semibold text-ink" : ""}`}>{x.exercise}</span>
                            <span className="min-w-0 break-words">{planItemLine(x)}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
              </ol>
            </div>
          )}

          {date && (
            <div>
              <button
                type="button"
                onClick={() => setReviewOpen((v) => !v)}
                className="w-full rounded-lg border border-line bg-bg px-3 py-2 text-left text-xs font-bold text-ink"
              >
                {reviewOpen ? "▾ 收起上週課表回顧" : "▸ 回顧上週課表"}
              </button>
              {reviewOpen && <div className="mt-2"><ReviewWeek key={date} date={date} /></div>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * 空狀態卡片（對照 mockup 15-empty-states.html 上半部）：
 * 當學員尚未排課時呈現清楚的引導與下一步行動按鈕。
 */
export function StudentNoPlanEmpty({ coachNote }: { coachNote?: string }) {
  return (
    <div className="space-y-3 py-2">
      {coachNote && (
        <div className="rounded-xl border border-brand/35 bg-brand-soft px-3.5 py-2.5 text-sm">
          <b className="text-brand">教練提醒　</b>
          <span>{coachNote}</span>
        </div>
      )}
      <section className="surface flex flex-col items-center rounded-2xl border border-line px-5 py-7 text-center">
        <div
          className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl border border-line bg-sub text-brand"
          aria-hidden="true"
        >
          <svg
            width="28"
            height="28"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <rect x="4" y="5" width="16" height="15" rx="2" />
            <path d="M8 3v4M16 3v4M4 10h16M9 15h6" />
          </svg>
        </div>
        <h1 className="text-lg font-extrabold text-ink">本週課表尚未排好</h1>
        <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-muted">
          教練排完本週課表後會自動出現在這裡。等待期間可先填寫今日身體狀態，或回顧上一週訓練紀錄。
        </p>
        <div className="mt-5 grid w-full grid-cols-2 gap-2.5">
          <Link
            href="/student/history"
            className="flex min-h-11 items-center justify-center rounded-lg border border-line bg-sub px-3 text-sm font-bold text-ink"
          >
            回顧上週紀錄
          </Link>
          <Link
            href="/student/checkin?edit=1"
            className="btn-primary flex min-h-11 items-center justify-center rounded-lg px-3 text-sm font-extrabold"
          >
            填寫身體狀態
          </Link>
        </div>
      </section>
    </div>
  );
}
