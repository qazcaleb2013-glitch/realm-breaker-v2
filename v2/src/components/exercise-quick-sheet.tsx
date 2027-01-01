"use client";

import { useEffect, useMemo, useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { Lift } from "@/lib/analytics";
import { api, useRemote } from "@/lib/client";
import { targetLabel } from "@/lib/effort";
import type {
  ExerciseCurrentPrescription,
  ExerciseQuickPreview,
  ExerciseQuickSet,
  ExerciseTrendPoint,
} from "@/lib/exercise-quick-preview";
import { Skeleton } from "@/components/shell";

export interface LivePrescriptionOverride {
  dayNo: number;
  date: string;
  dayTitle: string;
  isMain: boolean;
  sets: number;
  reps: number;
  effort?: "rpe" | "rir" | "mrs";
  targetRpe: number;
  targetRir?: number;
  loadMinKg: number;
  loadMaxKg: number;
  plannedKg: number;
  scheme?: "straight" | "topset";
  topSetReps?: number;
  backoffPct?: number;
  backoffRpe?: number;
  note: string;
  warmup?: string;
}

export interface ExerciseQuickSheetTarget {
  studentId: string;
  exercise: string;
  week?: string;
  lift?: Lift;
  /** 若由排課編輯器開啟，可帶入當下畫面草稿處方（含尚未儲存的 +/-2.5 微調） */
  livePrescription?: LivePrescriptionOverride;
}

export interface ExerciseInfoButtonProps {
  exercise: string;
  onOpen: () => void;
  className?: string;
}

/** 無障礙替代入口的純標籤函式（便於單元測試驗證）。 */
export function exerciseInfoAriaLabel(exercise: string): string {
  const name = exercise.trim() || "這個動作";
  return `檢視 ${name} 上週紀錄與趨勢`;
}

/**
 * 動作列無障礙替代入口：小型資訊圖示，實際觸控區嚴格維持 44x44px。
 * 原生 button 完整支援鍵盤 Enter / Space 觸發。
 */
export function ExerciseInfoButton({ exercise, onOpen, className = "" }: ExerciseInfoButtonProps) {
  return (
    <button
      type="button"
      data-no-long-press="true"
      aria-label={exerciseInfoAriaLabel(exercise)}
      title="查看上週紀錄與週期趨勢"
      onClick={(e) => {
        e.stopPropagation();
        onOpen();
      }}
      className={`inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-[12px] text-[var(--text-muted)] transition hover:bg-[var(--surface-control)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-[var(--text-primary)] ${className}`}
    >
      <svg
        viewBox="0 0 24 24"
        width="18"
        height="18"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="9.25" />
        <path d="M12 10.5v5.5" />
        <circle cx="12" cy="7.25" r="0.85" fill="currentColor" stroke="none" />
      </svg>
    </button>
  );
}

const tooltipStyle = {
  background: "var(--surface-nav)",
  border: "1px solid var(--rule-strong)",
  borderRadius: 12,
  fontSize: 13,
  color: "var(--text-primary)",
  padding: "8px 11px",
};

function fmtKg(n: number): string {
  const rounded = Math.round(n * 100) / 100;
  return Number.isInteger(rounded) ? rounded.toLocaleString() : rounded.toString();
}

function fmtSigned(n: number): string {
  return `${n > 0 ? "+" : ""}${fmtKg(n)}`;
}

function formatSetIntensity(s: ExerciseQuickSet): string {
  if (s.effort === "mrs") {
    return s.mrs ? "力竭" : "未力竭";
  }
  if (s.effort === "rir" && s.rir != null) {
    return `RIR ${s.rir}`;
  }
  if (s.rpe > 0) {
    return `@${s.rpe}`;
  }
  return "";
}

function formatPrescriptionSummary(p: ExerciseCurrentPrescription | LivePrescriptionOverride): string {
  if (p.isMain && p.scheme === "topset") {
    const backoffCount = Math.max(0, p.sets - 1);
    const backoffRpe = p.backoffRpe ?? p.targetRpe;
    return `Top ${p.topSetReps ?? 3} 下 @${p.targetRpe} ＋ 回拉 ${backoffCount}×${p.reps}（${p.backoffPct ?? 85}% · @${backoffRpe}）`;
  }
  return `${p.sets} 組 × ${p.reps} 下 · ${targetLabel(p.effort, p.targetRpe, p.targetRir)}`;
}

function formatWeightRange(p: ExerciseCurrentPrescription | LivePrescriptionOverride): string | null {
  if (!p.isMain || (p.loadMinKg <= 0 && p.loadMaxKg <= 0)) return null;
  if (p.loadMinKg === p.loadMaxKg) return `${fmtKg(p.loadMinKg)} kg`;
  return `${fmtKg(p.loadMinKg)} 至 ${fmtKg(p.loadMaxKg)} kg`;
}

type TrendMetric = "e1rm" | "topKg";

/**
 * 教練端動作長按快速預覽底部面板（RB-16 混合方向）：
 * - 位於浮動底部導覽上方（z-50 完全覆蓋導覽），內部獨立捲動，底部留足 safe-area-inset-bottom
 * - 關鍵數字 28px 以上，深色純黑 / 淺色暖白皆清晰易讀，390px 無水平溢出
 * - 趨勢圖涵蓋目前訓練週期全部週次（W1 到 W{weeks}），未完成週次留白不填 0、不連線跨越
 */
export function ExerciseQuickSheet({
  target,
  onClose,
}: {
  target: ExerciseQuickSheetTarget | null;
  onClose: () => void;
}) {
  const open = target !== null;

  const queryUrl = useMemo(() => {
    if (!target) return "";
    const qs = new URLSearchParams({
      studentId: target.studentId,
      exercise: target.exercise,
    });
    if (target.week) qs.set("week", target.week);
    if (target.lift) qs.set("lift", target.lift);
    return `/api/coach/exercise-preview?${qs.toString()}`;
  }, [target]);

  const { data, error, reload } = useRemote<ExerciseQuickPreview | null>(
    () => (queryUrl ? api<ExerciseQuickPreview>(queryUrl) : Promise.resolve(null)),
    queryUrl || "quick-preview-closed",
  );

  const [metricChoice, setMetricChoice] = useState<TrendMetric | null>(null);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  if (!target) return null;

  const hasE1rmPoints = Boolean(data?.trend.points.some((p) => p.e1rm !== null));
  const hasTopKgPoints = Boolean(data?.trend.points.some((p) => p.topKg !== null));
  const activeMetric: TrendMetric =
    metricChoice === "e1rm" && hasE1rmPoints
      ? "e1rm"
      : metricChoice === "topKg" && hasTopKgPoints
        ? "topKg"
        : hasE1rmPoints
          ? "e1rm"
          : "topKg";

  const prescriptions: (ExerciseCurrentPrescription | LivePrescriptionOverride)[] = (() => {
    const serverList = data?.currentPrescriptions ?? [];
    if (!target.livePrescription) return serverList;
    const live = target.livePrescription;
    const idx = serverList.findIndex((x) => x.date === live.date);
    if (idx >= 0) {
      return serverList.map((x, i) => (i === idx ? live : x));
    }
    return [live, ...serverList];
  })();

  const headerKicker = data
    ? data.cycle
      ? `${data.studentName} · ${data.cycle.name} · ${data.currentWeekLabel}`
      : `${data.studentName} · ${data.currentWeekLabel}`
    : "載入動作摘要中";

  const sheetTitle = data?.exercise || target.exercise;
  const showMatchedAlias =
    data && data.matchedExercise && data.matchedExercise !== data.exercise;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 backdrop-blur-xs sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label={`${sheetTitle} 上週紀錄與趨勢`}
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[88dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-[22px] border-x border-t border-[var(--rule-strong)] bg-[var(--bg)] shadow-2xl sm:rounded-[22px] sm:border">
        {/* 頂部視覺握把 */}
        <div className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-[var(--rule-strong)] sm:hidden" />

        {/* 固定標題列 */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--rule)] px-5 pb-3.5 pt-3">
          <div className="min-w-0">
            <p className="rb-kicker truncate">{headerKicker}</p>
            <h2 className="mt-0.5 truncate text-[22px] font-semibold leading-[1.2] tracking-[-0.02em] text-[var(--text-primary)]">
              {sheetTitle}
            </h2>
            {showMatchedAlias && (
              <p className="mt-0.5 text-[12px] text-[var(--text-muted)]">
                對應課表紀錄：{data.matchedExercise}
              </p>
            )}
          </div>
          <button
            type="button"
            aria-label="關閉動作摘要"
            onClick={onClose}
            className="rb-touch-btn h-[44px] w-[44px] shrink-0 text-[16px] text-[var(--text-primary)]"
          >
            ✕
          </button>
        </div>

        {/* 內部可捲動內容（底部留足 safe-area-inset-bottom） */}
        <div className="rb-sheet-scroll min-w-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain px-5 pt-4">
          {!data && !error && (
            <div className="space-y-4 py-2">
              <Skeleton rows={3} />
            </div>
          )}

          {error && (
            <div className="space-y-3 py-6 text-center">
              <p className="text-[15px] font-medium text-[var(--accent)]">{error}</p>
              <button
                type="button"
                onClick={reload}
                className="rb-touch-btn px-4 text-[14px] font-medium text-[var(--text-primary)]"
              >
                重新載入
              </button>
            </div>
          )}

          {data && (
            <div className="space-y-5">
              {!data.hasAnyHistory ? (
                <section className="border-b border-[var(--rule)] pb-5 pt-1">
                  <p className="rb-kicker">尚無歷史紀錄</p>
                  <p className="mt-2 text-[22px] font-semibold leading-snug text-[var(--text-primary)]">
                    還沒有「{data.exercise}」的完成紀錄
                  </p>
                  <p className="mt-2 text-[14.5px] leading-relaxed text-[var(--text-secondary)]">
                    學員完成正式組紀錄後，長按這個動作即可直接檢視上週逐組明細、總組數與總噸位變化，以及整個訓練週期的趨勢圖。
                  </p>
                </section>
              ) : (
                <>
                  {/* 1. 大字關鍵指標區（數字皆 >= 28px） */}
                  <section aria-label="關鍵數據摘要" className="border-b border-[var(--rule)] pb-4">
                    {/* Hero 最佳 e1RM */}
                    <div className="flex items-end justify-between gap-3 pb-4">
                      <div className="min-w-0">
                        <p className="rb-kicker">
                          最佳估計 1RM{data.bestE1rm.weekLabel ? ` · ${data.bestE1rm.weekLabel}` : ""}
                        </p>
                        {data.bestE1rm.value !== null ? (
                          <div className="mt-1.5 flex items-baseline gap-1.5">
                            <span className="font-mono text-[38px] font-light leading-none tracking-[-0.04em] tabular-nums text-[var(--text-primary)]">
                              {fmtKg(data.bestE1rm.value)}
                            </span>
                            <span className="font-mono text-[15px] text-[var(--text-muted)]">kg</span>
                          </div>
                        ) : (
                          <div className="mt-1.5 flex items-baseline gap-2">
                            <span className="font-mono text-[30px] font-light leading-none text-[var(--text-muted)]">
                              －
                            </span>
                            <span className="text-[13px] text-[var(--text-muted)]">此動作無 e1RM 推算</span>
                          </div>
                        )}
                      </div>

                      {data.bestE1rm.lastWeekValue !== null && (
                        <div className="shrink-0 text-right tabular-nums">
                          <p className="font-mono text-[13px] text-[var(--text-secondary)]">
                            上週 {fmtKg(data.bestE1rm.lastWeekValue)} kg
                          </p>
                          {data.bestE1rm.deltaKg !== null && (
                            <p
                              className={`mt-0.5 font-mono text-[13px] font-medium ${
                                data.bestE1rm.deltaKg < 0
                                  ? "text-[var(--accent)]"
                                  : "text-[var(--text-primary)]"
                              }`}
                            >
                              較 {data.prevWeekLabel} {fmtSigned(data.bestE1rm.deltaKg)} kg
                            </p>
                          )}
                        </div>
                      )}
                    </div>

                    {/* 總組數與總噸位雙欄（1px 細線分隔，數字 >= 28px） */}
                    <div className="grid grid-cols-[1fr_1px_1fr] border-t border-[var(--rule)] pt-4 tabular-nums">
                      <div className="min-w-0 pr-3.5">
                        <p className="rb-kicker">上週總組數 · {data.lastWeekLabel}</p>
                        <div className="mt-1.5 flex items-baseline gap-1">
                          <span className="font-mono text-[30px] font-normal leading-none tracking-[-0.03em] text-[var(--text-primary)]">
                            {data.lastWeekTotals.sets}
                          </span>
                          <span className="text-[14px] text-[var(--text-muted)]">組</span>
                        </div>
                        <p className="mt-1.5 text-[13px] text-[var(--text-secondary)]">
                          {data.lastWeekTotals.setsDelta === null
                            ? `${data.prevWeekLabel} 無紀錄`
                            : data.lastWeekTotals.setsDelta === 0
                              ? `較 ${data.prevWeekLabel} 持平（${data.lastWeekTotals.prevSets} 組）`
                              : `較 ${data.prevWeekLabel} ${data.lastWeekTotals.setsDelta > 0 ? `+${data.lastWeekTotals.setsDelta}` : data.lastWeekTotals.setsDelta} 組`}
                        </p>
                      </div>

                      <div className="bg-[var(--rule)]" aria-hidden="true" />

                      <div className="min-w-0 pl-3.5">
                        <p className="rb-kicker">上週總噸位 · {data.lastWeekLabel}</p>
                        <div className="mt-1.5 flex items-baseline gap-1">
                          <span className="font-mono text-[30px] font-normal leading-none tracking-[-0.03em] text-[var(--text-primary)]">
                            {data.lastWeekTotals.tonnageKg.toLocaleString()}
                          </span>
                          <span className="font-mono text-[13px] text-[var(--text-muted)]">kg</span>
                        </div>
                        <p
                          className={`mt-1.5 text-[13px] ${
                            data.lastWeekTotals.tonnageDeltaKg !== null && data.lastWeekTotals.tonnageDeltaKg < 0
                              ? "text-[var(--accent)]"
                              : "text-[var(--text-secondary)]"
                          }`}
                        >
                          {data.lastWeekTotals.tonnageDeltaKg === null
                            ? `${data.prevWeekLabel} 無紀錄`
                            : data.lastWeekTotals.tonnageDeltaKg === 0
                              ? `較 ${data.prevWeekLabel} 持平`
                              : `較 ${data.prevWeekLabel} ${fmtSigned(data.lastWeekTotals.tonnageDeltaKg)} kg${
                                  data.lastWeekTotals.tonnageDeltaPct !== null
                                    ? `（${data.lastWeekTotals.tonnageDeltaPct > 0 ? "+" : ""}${data.lastWeekTotals.tonnageDeltaPct}%）`
                                    : ""
                                }`}
                        </p>
                      </div>
                    </div>
                  </section>

                  {/* 2. 上週每一組明細（大字、標示頂組） */}
                  <section aria-label="上週每一組紀錄" className="border-b border-[var(--rule)] pb-4">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="rb-kicker">上週每一組 · {data.lastWeekLabel}</p>
                      {data.lastWeekSets.length > 0 && (
                        <span className="font-mono text-[12px] text-[var(--text-muted)]">
                          共 {data.lastWeekSets.length} 組正式組
                        </span>
                      )}
                    </div>

                    {data.lastWeekSets.length === 0 ? (
                      <p className="mt-2.5 text-[14.5px] text-[var(--text-muted)]">
                        上週（{data.lastWeekLabel}）沒有這個動作的正式組紀錄。
                      </p>
                    ) : (
                      <ul className="mt-2 divide-y divide-[var(--rule)]">
                        {data.lastWeekSets.map((s) => {
                          const multiDay = new Set(data.lastWeekSets.map((x) => x.dayNo)).size > 1;
                          const intensity = formatSetIntensity(s);
                          return (
                            <li
                              key={s.id}
                              className="flex min-h-[54px] items-center justify-between gap-2 py-2.5 tabular-nums"
                            >
                              <div className="flex min-w-0 items-baseline gap-2">
                                <span className="w-[26px] shrink-0 font-mono text-[13px] font-medium text-[var(--text-muted)]">
                                  {multiDay ? `D${s.dayNo}` : `#${s.workingSetNo}`}
                                </span>
                                <span className="truncate font-mono text-[19px] font-semibold leading-tight tracking-[-0.02em] text-[var(--text-primary)]">
                                  {s.loadKg > 0 ? (
                                    <>
                                      {fmtKg(s.loadKg)}
                                      <span className="ml-0.5 text-[13px] font-normal text-[var(--text-muted)]">
                                        kg
                                      </span>
                                    </>
                                  ) : (
                                    "自重"
                                  )}
                                  <span className="mx-1 text-[15px] font-normal text-[var(--text-muted)]">×</span>
                                  {s.reps}
                                  {intensity ? (
                                    <span className="ml-1.5 text-[15.5px] font-normal text-[var(--text-secondary)]">
                                      {intensity}
                                    </span>
                                  ) : null}
                                </span>
                              </div>

                              <div className="flex shrink-0 items-center gap-1.5">
                                {s.e1rm !== null && (
                                  <span className="font-mono text-[12px] text-[var(--text-muted)]">
                                    1RM {fmtKg(s.e1rm)}
                                  </span>
                                )}
                                {s.isTopSet && (
                                  <span className="rounded-[8px] border border-[var(--accent)] bg-[var(--accent-soft)] px-2 py-0.5 font-mono text-[11.5px] font-semibold text-[var(--accent)]">
                                    頂組
                                  </span>
                                )}
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </section>

                  {/* 3. 目前訓練週期 e1RM / 頂組重量趨勢圖 */}
                  <section aria-label="週期趨勢圖" className="border-b border-[var(--rule)] pb-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="rb-kicker">
                          {data.trend.mode === "cycle" && data.cycle
                            ? `目前週期趨勢 · W1 至 W${data.cycle.weeks}`
                            : `所有可用週次趨勢 · 共 ${data.trend.plannedWeeks} 週`}
                        </p>
                        <p className="mt-0.5 text-[12.5px] text-[var(--text-muted)]">
                          {data.trend.mode === "cycle"
                            ? `已完成 ${data.trend.completedWeeks} / ${data.trend.plannedWeeks} 週 · 尚未完成週次留白`
                            : `涵蓋全部 ${data.trend.completedWeeks} 週已完成紀錄`}
                        </p>
                      </div>

                      {hasE1rmPoints && hasTopKgPoints && (
                        <div
                          role="tablist"
                          aria-label="切換趨勢圖指標"
                          className="inline-flex rounded-[12px] border border-[var(--border-control)] bg-[var(--surface-control)] p-1"
                        >
                          {(
                            [
                              ["e1rm", "估計 1RM"],
                              ["topKg", "頂組重量"],
                            ] as const
                          ).map(([key, label]) => {
                            const selected = activeMetric === key;
                            return (
                              <button
                                key={key}
                                type="button"
                                role="tab"
                                aria-selected={selected}
                                onClick={() => setMetricChoice(key)}
                                className={`min-h-[44px] rounded-[9px] px-3 text-[12.5px] font-medium transition ${
                                  selected
                                    ? "bg-[var(--cta-bg)] text-[var(--cta-text)]"
                                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                                }`}
                              >
                                {label}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <ExerciseTrendChart
                      points={data.trend.points}
                      metric={activeMetric}
                    />
                  </section>
                </>
              )}

              {/* 4. 本週處方（供對照） */}
              <section aria-label="本週處方對照" className="pb-2">
                <p className="rb-kicker">本週處方 · {data.currentWeekLabel}</p>
                {prescriptions.length === 0 ? (
                  <p className="mt-2 text-[14.5px] text-[var(--text-muted)]">
                    本週尚未安排這個動作的處方。
                  </p>
                ) : (
                  <ul className="mt-2 divide-y divide-[var(--rule)] border-t border-[var(--rule)]">
                    {prescriptions.map((p, idx) => {
                      const range = formatWeightRange(p);
                      return (
                        <li key={`${p.date}-${idx}`} className="py-3">
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="font-mono text-[13px] font-semibold text-[var(--text-primary)]">
                              D{p.dayNo}
                              {p.dayTitle ? ` ${p.dayTitle}` : ""}
                            </span>
                            <span className="font-mono text-[14px] font-medium text-[var(--text-secondary)] tabular-nums">
                              {formatPrescriptionSummary(p)}
                            </span>
                          </div>
                          {range && (
                            <p className="mt-1.5 font-mono text-[22px] font-semibold leading-tight tracking-[-0.02em] text-[var(--text-primary)] tabular-nums">
                              {range}
                            </p>
                          )}
                          {p.warmup && (
                            <p className="mt-1.5 text-[13px] text-[var(--text-secondary)]">
                              熱身：{p.warmup}
                            </p>
                          )}
                          {p.note && (
                            <p className="mt-1 text-[13px] text-[var(--text-muted)]">
                              備註：{p.note}
                            </p>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function ExerciseTrendChart({
  points,
  metric,
}: {
  points: ExerciseTrendPoint[];
  metric: TrendMetric;
}) {
  const validIndices = points
    .map((p, i) => (p[metric] !== null ? i : -1))
    .filter((i) => i >= 0);

  if (validIndices.length === 0) {
    return (
      <div className="mt-3 rounded-[14px] border border-dashed border-[var(--border-control-strong)] px-4 py-6 text-center text-[13.5px] text-[var(--text-muted)]">
        目前範圍內尚無可繪製的{metric === "e1rm" ? "估計 1RM" : "頂組重量"}數據。
      </div>
    );
  }

  const lastValidIdx = validIndices[validIndices.length - 1];
  const metricName = metric === "e1rm" ? "估計 1RM" : "頂組重量";
  // 週期多於 14 週時自動跳格避免 390px X 軸擠在一起；12 週以內全部顯示 W1 到 W12
  const xInterval = points.length <= 12 ? 0 : "preserveStartEnd";

  return (
    <div className="mt-3">
      <div className="h-[196px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={points} margin={{ top: 12, right: 16, bottom: 2, left: -12 }}>
            <CartesianGrid stroke="var(--rule)" strokeOpacity={0.75} vertical={false} />
            <XAxis
              dataKey="label"
              interval={xInterval}
              tick={{ fontSize: 10.5, fill: "var(--text-muted)" }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              tick={{ fontSize: 11, fill: "var(--text-muted)" }}
              axisLine={false}
              tickLine={false}
              width={48}
              domain={[
                (min: number) => Math.max(0, Math.floor(min - 4)),
                (max: number) => Math.ceil(max + 4),
              ]}
            />
            <Tooltip
              contentStyle={tooltipStyle}
              formatter={(value, _name, item) => {
                if (value == null) return ["尚未完成", metricName];
                const pt = item?.payload as ExerciseTrendPoint | undefined;
                if (metric === "e1rm" && pt?.topKg != null) {
                  const rpeStr = pt.topRpe != null ? ` @${pt.topRpe}` : "";
                  return [
                    `${fmtKg(Number(value))} kg（頂組 ${fmtKg(pt.topKg)} × ${pt.topReps ?? ""}${rpeStr}）`,
                    metricName,
                  ];
                }
                if (metric === "topKg" && pt?.e1rm != null) {
                  return [
                    `${fmtKg(Number(value))} kg（估 1RM ${fmtKg(pt.e1rm)} kg）`,
                    metricName,
                  ];
                }
                return [`${fmtKg(Number(value))} kg`, metricName];
              }}
              labelFormatter={(label) => `${label}`}
            />
            <Line
              type="monotone"
              dataKey={metric}
              name={metricName}
              stroke="var(--text-primary)"
              strokeWidth={2.2}
              connectNulls={false}
              isAnimationActive={false}
              dot={(props: {
                cx?: number;
                cy?: number;
                index?: number;
                payload?: ExerciseTrendPoint;
              }) => {
                const { cx, cy, index, payload } = props;
                if (cx == null || cy == null || payload?.[metric] == null) {
                  return <g key={`blank-${index}`} />;
                }
                const isLatest = index === lastValidIdx;
                return (
                  <circle
                    key={`pt-${index}`}
                    cx={cx}
                    cy={cy}
                    r={isLatest ? 5 : 3.5}
                    fill={isLatest ? "var(--accent)" : "var(--bg)"}
                    stroke={isLatest ? "var(--accent)" : "var(--text-primary)"}
                    strokeWidth={isLatest ? 0 : 1.8}
                  />
                );
              }}
              activeDot={{ r: 6, fill: "var(--accent)", stroke: "var(--bg)", strokeWidth: 2 }}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
