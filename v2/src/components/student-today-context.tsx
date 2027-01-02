"use client";

import Link from "next/link";
import { useState } from "react";
import { ReviewWeek } from "@/components/review-week";
import { api, useRemote } from "@/lib/client";
import { daysBetween, nextCompetition, phaseOf } from "@/lib/competitions";
import { todayTaipei } from "@/lib/dates";
import type { ReadinessLight } from "@/lib/readiness-light";
import type { VolumeMode } from "@/lib/rules";
import { formatStudentPrescriptionLines } from "@/lib/student-prescription";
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
  plannedKg?: number;
  volumeMode?: VolumeMode;
  maxExtraSets?: number;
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

const LIGHT_DOT: Record<ReadinessLight["color"], { dot: string; label: string }> = {
  green: { dot: "bg-[var(--status-ok)]", label: "綠燈" },
  yellow: { dot: "bg-[var(--status-watch)]", label: "黃燈" },
  red: { dot: "bg-[var(--status-alert)]", label: "紅燈" },
};

export function planItemLines(x: ContextWeekPlanItem): string[] {
  return formatStudentPrescriptionLines(x).map((line) => line.text);
}

export function planItemLine(x: ContextWeekPlanItem): string {
  return planItemLines(x).join(" ／ ");
}

/**
 * 單行狀態與情境細線條（RB-16 混合方向）：
 * - 以純 1px 細線取代厚重卡片，克制 6px 狀態點呈現今日狀態、比賽倒數與教練提醒；
 * - 點擊展開完整本週課表與上週課表回顧。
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

  const statusInfo = light
    ? LIGHT_DOT[light.color]
    : todayRd
      ? { dot: "bg-[var(--status-ok)]", label: "已晨檢" }
      : { dot: "bg-[var(--text-dim)]", label: "狀態未記" };

  const shortCompName = nextComp
    ? nextComp.name
        .replace(/^20\d{2}\s*/, "")
        .replace(/健力錦標賽$|健力賽$|錦標賽$|邀請賽$/, "")
        .trim()
        .slice(0, 6)
    : "";

  return (
    <div className="border-b border-[var(--rule)]">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex min-h-11 w-full items-center gap-2.5 py-1.5 text-left text-xs text-[var(--text-secondary)]"
      >
        <span className="inline-flex shrink-0 items-center gap-1.5 font-medium text-[var(--text-primary)]">
          <span className={`h-1.5 w-1.5 rounded-full ${statusInfo.dot}`} aria-hidden="true" />
          <span>{statusInfo.label}</span>
        </span>
        {nextComp && compDays !== null && (
          <>
            <span className="text-[var(--text-dim)]" aria-hidden="true">·</span>
            <span className="shrink-0 whitespace-nowrap text-[var(--text-muted)]">
              {shortCompName} <span className="font-mono font-medium text-[var(--text-primary)]">{compDays === 0 ? "今天" : `${compDays} 天`}</span>
            </span>
          </>
        )}
        <span className="text-[var(--text-dim)]" aria-hidden="true">·</span>
        <span className="min-w-0 flex-1 truncate text-[var(--text-muted)]">
          {coachNote ? `提醒：${coachNote}` : "本週課表與詳情"}
        </span>
        <span className={`shrink-0 text-[var(--text-muted)] transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true">
          ▾
        </span>
      </button>

      {open && (
        <div className="space-y-4 border-t border-[var(--rule)] py-3.5 text-xs">
          {coachNote && (
            <div className="border-l-2 border-[var(--accent)] pl-3 text-sm text-[var(--text-primary)]">
              <p className="rb-kicker text-[var(--accent)]">COACH NOTE</p>
              <p className="mt-1 leading-relaxed">{coachNote}</p>
            </div>
          )}

          <div className="flex items-center justify-between gap-3 border-b border-[var(--rule)] pb-3.5">
            <div className="min-w-0">
              <p className="font-medium text-[var(--text-primary)]">
                今日身體狀態：{todayRd ? "已記錄" : "未記錄"}
                {light && <span className="ml-2 font-normal text-[var(--text-muted)]">{light.advice}</span>}
              </p>
              {todayRd && (
                <p className="mt-1 font-mono text-[11px] text-[var(--text-muted)]">
                  {[
                    todayRd.sleepHours != null && `睡眠 ${todayRd.sleepHours} 時`,
                    todayRd.bodyweightKg != null && `體重 ${todayRd.bodyweightKg} kg`,
                    todayRd.hrv != null && `HRV ${todayRd.hrv}`,
                    todayRd.bodyFeel != null && `體感 ${todayRd.bodyFeel}/5`,
                  ]
                    .filter(Boolean)
                    .join(" · ") || "已儲存"}
                </p>
              )}
            </div>
            <Link
              href="/student/checkin?edit=1"
              className="rb-touch-btn shrink-0 px-3.5 text-xs font-medium"
            >
              {todayRd ? "修改" : "前往紀錄"}
            </Link>
          </div>

          {nextComp && compDays !== null && compPhase && (
            <div className="flex items-center justify-between gap-3 border-b border-[var(--rule)] pb-3.5">
              <div className="min-w-0">
                <p className="font-medium text-[var(--text-primary)]">{nextComp.name}</p>
                <p className="mt-0.5 font-mono text-[11px] text-[var(--text-muted)]">
                  {nextComp.date.slice(5).replace("-", "/")} · {compPhase.label}
                  {nextComp.weightClass ? ` · ${nextComp.weightClass}kg 級` : ""}
                </p>
              </div>
              <span className="shrink-0 font-mono text-xs font-semibold text-[var(--accent)]">
                {compDays === 0 ? "今天" : `還有 ${compDays} 天`}
              </span>
            </div>
          )}

          {weekPlan.length > 0 && (
            <div className="space-y-2">
              <p className="rb-kicker">這週的課表（{weekPlan.length} 天）</p>
              <ol className="divide-y divide-[var(--rule)]">
                {weekPlan.map((d) => {
                  const isSel = d.id === selectedDayId;
                  return (
                    <li key={d.id} className="py-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          onPickDay(d.id);
                          setOpen(false);
                        }}
                        className="flex w-full items-center justify-between gap-2 text-left"
                      >
                        <span className={`font-medium ${isSel ? "text-[var(--text-primary)]" : "text-[var(--text-secondary)]"}`}>
                          {isSel && <span className="mr-1.5 inline-block h-1.5 w-1.5 rounded-full bg-[var(--accent)] align-middle" aria-hidden="true" />}
                          D{d.dayNo}
                          {d.title ? `・${d.title}` : ""}
                        </span>
                        <span className="font-mono text-[11px] text-[var(--text-muted)]">
                          {d.skipped || d.status === "skipped"
                            ? "沒練"
                            : d.completedAt
                              ? "✓ 已完課"
                              : d.status === "done"
                                ? "組數已記 · 待完課"
                                : isSel
                                  ? "目前這天"
                                  : "切換"}
                        </span>
                      </button>
                      {d.items.length > 0 && (
                        <ul className="mt-1.5 space-y-1.5 text-[11.5px] text-[var(--text-muted)]">
                          {d.items.map((x, idx) => {
                            const lines = planItemLines(x);
                            return (
                              <li key={idx} className="space-y-0.5">
                                <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                                  <span className={`shrink-0 ${x.isMain ? "font-medium text-[var(--text-primary)]" : ""}`}>
                                    {x.exercise}
                                  </span>
                                  {lines.length === 1 && (
                                    <span className="min-w-0 break-words font-mono text-[11px]">{lines[0]}</span>
                                  )}
                                </div>
                                {lines.length > 1 && (
                                  <div className="space-y-0.5 pl-2 font-mono text-[11px] leading-relaxed">
                                    {lines.map((line, lineIdx) => (
                                      <p key={lineIdx} className="break-words">
                                        {line}
                                      </p>
                                    ))}
                                  </div>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </li>
                  );
                })}
              </ol>
            </div>
          )}

          {date && (
            <div className="pt-1">
              <button
                type="button"
                onClick={() => setReviewOpen((v) => !v)}
                className="rb-touch-btn w-full justify-between px-3.5 text-xs font-medium"
              >
                <span>回顧上週課表</span>
                <span aria-hidden="true">{reviewOpen ? "▴" : "▾"}</span>
              </button>
              {reviewOpen && <div className="mt-3"><ReviewWeek key={date} date={date} /></div>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * 尚未排課時的空狀態（RB-16 混合方向）：純淨細線與留白，清楚引導回顧紀錄。
 */
export function StudentNoPlanEmpty({ coachNote }: { coachNote?: string }) {
  return (
    <div className="space-y-5 py-4">
      {coachNote && (
        <div className="border-l-2 border-[var(--accent)] pl-3 text-sm text-[var(--text-primary)]">
          <p className="rb-kicker text-[var(--accent)]">COACH NOTE</p>
          <p className="mt-1 leading-relaxed">{coachNote}</p>
        </div>
      )}
      <section className="flex flex-col items-center border-y border-[var(--rule)] px-4 py-10 text-center">
        <div
          className="mb-4 flex h-14 w-14 items-center justify-center rounded-[16px] border border-[var(--border-control)] bg-[var(--surface-control)] text-[var(--text-primary)]"
          aria-hidden="true"
        >
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <rect x="4" y="5" width="16" height="15" rx="2.5" />
            <path d="M8 3v4M16 3v4M4 10h16M9 15h6" />
          </svg>
        </div>
        <p className="rb-kicker">TODAY</p>
        <h1 className="mt-1 text-xl font-semibold text-[var(--text-primary)]">本週課表尚未排好</h1>
        <p className="mt-2 max-w-xs text-xs leading-relaxed text-[var(--text-muted)]">
          教練排完本週課表後會自動顯示在這裡。等待期間可先檢視過去訓練紀錄或力量趨勢。
        </p>
        <div className="mt-6 flex w-full flex-col gap-2.5">
          <Link
            href="/student/history"
            className="btn-primary flex h-[54px] w-full items-center justify-center rounded-[16px] text-[15px] font-semibold"
          >
            回顧過去紀錄
          </Link>
          <Link
            href="/student/progress"
            className="rb-touch-btn h-12 w-full rounded-[14px] text-sm font-medium"
          >
            查看力量趨勢
          </Link>
        </div>
      </section>
    </div>
  );
}
