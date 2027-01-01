"use client";

import { useEffect, useId, useMemo } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { Lift } from "@/lib/analytics";
import { api, useRemote } from "@/lib/client";
import { targetLabel } from "@/lib/effort";
import {
  applyLivePrescriptionToSameDay,
  type ExerciseCurrentPrescription,
  type ExerciseKeyMetrics,
  type ExerciseQuickPreview,
  type ExerciseQuickSet,
  type ExerciseTrendPoint,
  type LivePrescriptionInput,
  type SameDayComparison,
  type SameDaySetComparisonRow,
} from "@/lib/exercise-quick-preview";
import { Skeleton } from "@/components/shell";

export type LivePrescriptionOverride = LivePrescriptionInput;

export interface ExerciseQuickSheetTarget {
  studentId: string;
  exercise: string;
  week?: string;
  /** 從特定訓練日開啟時傳入訓練日序號（1 起算，對應 D1、D2...） */
  dayNo?: number;
  /** 從特定訓練日開啟時可傳入該訓練日錨點日期 */
  dayDate?: string;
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

function fmtKg(n: number): string {
  const rounded = Math.round(n * 100) / 100;
  return Number.isInteger(rounded) ? rounded.toLocaleString() : rounded.toString();
}

function fmtSigned(n: number): string {
  const rounded = Math.round(n * 100) / 100;
  if (rounded === 0) return "0";
  return `${rounded > 0 ? "+" : ""}${fmtKg(rounded)}`;
}

function fmtCompactTonnage(n: number): string {
  if (n >= 1000) {
    const k = Math.round((n / 1000) * 10) / 10;
    return `${k}k`;
  }
  return n.toLocaleString();
}

function formatSetIntensity(s: ExerciseQuickSet): string {
  if (s.effort === "mrs") {
    return s.mrs ? "力竭" : "未力竭";
  }
  if (s.effort === "rir" && s.rir != null) {
    return `RIR ${s.rir}`;
  }
  if (s.rpePicked && s.rpe > 0) {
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

function weekRoleTag(pt: ExerciseTrendPoint): string {
  if (pt.isLastWeek) return "上週";
  if (pt.isPrevWeek) return "前一週";
  if (pt.isCurrent) return "本週";
  return "";
}

/**
 * 教練端動作長按快速預覽底部面板（RB-16 混合方向）：
 * - 最上方主圖：同一訓練日逐組比較（上週同日實做 vs 本週處方，或最近有紀錄日 vs 前一週同日；附前週參考與明確差異標示）
 * - 緊接三項關鍵數據：相對強度（明示計算基準）、RPE 偏差（每組與平均）、平均重量（總噸位 ÷ 總次數）
 * - 下方保留目前週期重量 × RPE 雙線趨勢圖（含次要參考估計 1RM）、逐週總組數與總噸位比較柱狀圖、上週逐組清單與本週處方
 * - 位於浮動底部導覽上方（z-50），內部獨立捲動並留足 safe-area-inset-bottom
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
    const resolvedDayNo = target.dayNo ?? target.livePrescription?.dayNo;
    const resolvedDayDate = target.dayDate ?? target.livePrescription?.date;
    if (resolvedDayNo) qs.set("dayNo", String(resolvedDayNo));
    if (resolvedDayDate) qs.set("dayDate", resolvedDayDate);
    if (target.lift) qs.set("lift", target.lift);
    return `/api/coach/exercise-preview?${qs.toString()}`;
  }, [target]);

  const { data, error, reload } = useRemote<ExerciseQuickPreview | null>(
    () => (queryUrl ? api<ExerciseQuickPreview>(queryUrl) : Promise.resolve(null)),
    queryUrl || "quick-preview-closed",
  );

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

  const sameDayComparison = useMemo(
    () =>
      applyLivePrescriptionToSameDay(
        data?.sameDayComparison ?? null,
        target?.livePrescription,
      ),
    [data?.sameDayComparison, target?.livePrescription],
  );

  if (!target) return null;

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

  // 若由排課編輯器開啟且有 RPE 制草稿處方，優先以草稿目標 RPE 作為雙線趨勢參考線
  const referenceTargetRpe = (() => {
    const live = target.livePrescription;
    if (live && (live.effort ?? "rpe") === "rpe" && live.targetRpe > 0 && live.targetRpe <= 10) {
      return live.targetRpe;
    }
    return data?.trend.referenceTargetRpe ?? null;
  })();

  const headerKicker = data
    ? data.cycle
      ? `${data.studentName} · ${data.cycle.name} · ${data.currentWeekLabel}`
      : `${data.studentName} · ${data.currentWeekLabel}`
    : "載入動作摘要中";

  const sheetTitle = data?.exercise || target.exercise;
  const showMatchedAlias =
    data && data.matchedExercise && data.matchedExercise !== data.exercise;

  const cycleScopeLabel = data
    ? data.trend.mode === "cycle" && data.cycle
      ? `W1 至 W${data.cycle.weeks}`
      : `共 ${data.trend.plannedWeeks} 週`
    : "";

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
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--rule)] px-5 pb-3 pt-2.5">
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
        <div className="rb-sheet-scroll min-w-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain px-5 pt-3.5">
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
                    學員完成正式組紀錄後，長按這個動作即可檢視同日逐組比較、相對強度與 RPE 偏差、週期雙線趨勢，以及逐週總組數與總噸位。
                  </p>
                </section>
              ) : (
                <>
                  {/* 1. 面板最上方主要圖表：同一訓練日逐組比較 */}
                  {sameDayComparison && (
                    <SameDayComparisonSection comparison={sameDayComparison} />
                  )}

                  {/* 2. 三項關鍵數據：相對強度、RPE 偏差、平均重量 */}
                  <KeyMetricsSection metrics={data.keyMetrics} />

                  {/* 3. 目前週期重量 × RPE 雙線趨勢圖（保留上週頂組摘要與次要 e1RM） */}
                  <section aria-label="頂組重量與 RPE 雙線趨勢" className="border-b border-[var(--rule)] pb-4">
                    <div className="grid grid-cols-[1fr_1px_1fr] pb-3.5 tabular-nums">
                      <div className="min-w-0 pr-3">
                        <div className="flex items-center gap-1.5">
                          <span
                            className="inline-block h-2 w-2 shrink-0 rounded-full bg-[var(--text-primary)]"
                            aria-hidden="true"
                          />
                          <p className="rb-kicker truncate">上週頂組重量 · {data.lastWeekLabel}</p>
                        </div>
                        {data.lastWeekTop.loadKg !== null ? (
                          <div className="mt-1 flex items-baseline gap-1">
                            <span className="font-mono text-[28px] font-normal leading-none tracking-[-0.03em] text-[var(--text-primary)]">
                              {fmtKg(data.lastWeekTop.loadKg)}
                            </span>
                            <span className="font-mono text-[13px] text-[var(--text-muted)]">
                              kg{data.lastWeekTop.reps ? ` ×${data.lastWeekTop.reps}` : ""}
                            </span>
                          </div>
                        ) : (
                          <div className="mt-1 flex items-baseline gap-1.5">
                            <span className="font-mono text-[28px] font-light leading-none text-[var(--text-muted)]">
                              －
                            </span>
                            <span className="text-[12.5px] text-[var(--text-muted)]">無紀錄</span>
                          </div>
                        )}
                        <p
                          className={`mt-1 truncate text-[12.5px] ${
                            data.lastWeekTop.loadDeltaKg !== null && data.lastWeekTop.loadDeltaKg < 0
                              ? "text-[var(--accent)]"
                              : "text-[var(--text-secondary)]"
                          }`}
                        >
                          {data.lastWeekTop.loadKg === null
                            ? `${data.lastWeekLabel} 無正式組`
                            : data.lastWeekTop.loadDeltaKg === null
                              ? `${data.prevWeekLabel} 無紀錄`
                              : data.lastWeekTop.loadDeltaKg === 0
                                ? `較 ${data.prevWeekLabel} 持平`
                                : `較 ${data.prevWeekLabel} ${fmtSigned(data.lastWeekTop.loadDeltaKg)} kg`}
                        </p>
                      </div>

                      <div className="bg-[var(--rule)]" aria-hidden="true" />

                      <div className="min-w-0 pl-3">
                        <div className="flex items-center gap-1.5">
                          <span
                            className="inline-block h-2 w-2 shrink-0 rotate-45 bg-[var(--accent)]"
                            aria-hidden="true"
                          />
                          <p className="rb-kicker truncate">同組 RPE · {data.lastWeekLabel}</p>
                        </div>
                        {data.lastWeekTop.rpe !== null ? (
                          <div className="mt-1 flex items-baseline gap-1">
                            <span className="font-mono text-[28px] font-normal leading-none tracking-[-0.03em] text-[var(--accent)]">
                              @{data.lastWeekTop.rpe}
                            </span>
                            {data.lastWeekTop.targetRpe !== null && (
                              <span className="font-mono text-[12px] text-[var(--text-muted)]">
                                目標 {data.lastWeekTop.targetRpe}
                              </span>
                            )}
                          </div>
                        ) : (
                          <div className="mt-1 flex items-baseline gap-1.5">
                            <span className="font-mono text-[28px] font-light leading-none text-[var(--text-muted)]">
                              －
                            </span>
                            <span className="text-[12.5px] text-[var(--text-muted)]">未選 RPE</span>
                          </div>
                        )}
                        <p className="mt-1 truncate text-[12.5px] text-[var(--text-secondary)]">
                          {data.lastWeekTop.rpe === null
                            ? "未填或 RPE 0 不計入"
                            : data.lastWeekTop.rpeDelta === null
                              ? `${data.prevWeekLabel} 無 RPE`
                              : data.lastWeekTop.rpeDelta === 0
                                ? `較 ${data.prevWeekLabel} 持平`
                                : `較 ${data.prevWeekLabel} ${fmtSigned(data.lastWeekTop.rpeDelta)}`}
                        </p>
                      </div>
                    </div>

                    {/* 雙線圖標題與非純色圖例 */}
                    <div className="border-t border-[var(--rule)] pt-3">
                      <div className="flex items-baseline justify-between gap-2">
                        <p className="rb-kicker">
                          {data.trend.mode === "cycle"
                            ? `週期重量 × RPE 趨勢 · ${cycleScopeLabel}`
                            : `全部週次重量 × RPE 趨勢 · ${cycleScopeLabel}`}
                        </p>
                        <span className="shrink-0 font-mono text-[11.5px] text-[var(--text-muted)] tabular-nums">
                          完成 {data.trend.completedWeeks}/{data.trend.plannedWeeks} 週
                        </span>
                      </div>

                      <div className="mt-2 flex flex-wrap items-center gap-x-3.5 gap-y-1 text-[11.5px] text-[var(--text-secondary)]">
                        <span className="inline-flex items-center gap-1.5">
                          <svg width="20" height="10" viewBox="0 0 20 10" aria-hidden="true">
                            <line
                              x1="1"
                              y1="5"
                              x2="19"
                              y2="5"
                              stroke="var(--text-primary)"
                              strokeWidth="2.2"
                            />
                            <circle
                              cx="10"
                              cy="5"
                              r="3"
                              fill="var(--bg)"
                              stroke="var(--text-primary)"
                              strokeWidth="1.8"
                            />
                          </svg>
                          <span>頂組重量 (kg · 左軸)</span>
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <svg width="20" height="10" viewBox="0 0 20 10" aria-hidden="true">
                            <line
                              x1="1"
                              y1="5"
                              x2="19"
                              y2="5"
                              stroke="var(--accent)"
                              strokeWidth="2"
                              strokeDasharray="4 2.5"
                            />
                            <polygon
                              points="10,1.2 13.8,5 10,8.8 6.2,5"
                              fill="var(--bg)"
                              stroke="var(--accent)"
                              strokeWidth="1.6"
                            />
                          </svg>
                          <span>同組 RPE (右軸)</span>
                        </span>
                        {referenceTargetRpe !== null && (
                          <span className="inline-flex items-center gap-1.5 text-[var(--text-muted)]">
                            <svg width="16" height="10" viewBox="0 0 16 10" aria-hidden="true">
                              <line
                                x1="1"
                                y1="5"
                                x2="15"
                                y2="5"
                                stroke="var(--text-muted)"
                                strokeWidth="1.4"
                                strokeDasharray="2 2.5"
                              />
                            </svg>
                            <span>目標 @{referenceTargetRpe}</span>
                          </span>
                        )}
                      </div>

                      <DualWeightRpeChart
                        points={data.trend.points}
                        referenceTargetRpe={referenceTargetRpe}
                      />

                      {/* 估計 1RM 維持次要參考位置 */}
                      {(data.bestE1rm.lastWeekValue !== null || data.bestE1rm.value !== null) && (
                        <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 border-t border-[var(--rule)] pt-2 text-[12px] text-[var(--text-muted)] tabular-nums">
                          <span>次要參考 · 估計 1RM</span>
                          <span className="font-mono">
                            {data.bestE1rm.lastWeekValue !== null
                              ? `上週 ${fmtKg(data.bestE1rm.lastWeekValue)} kg`
                              : "上週 無"}
                            {data.bestE1rm.value !== null
                              ? ` · 週期最佳 ${fmtKg(data.bestE1rm.value)} kg${
                                  data.bestE1rm.weekLabel ? ` (${data.bestE1rm.weekLabel})` : ""
                                }`
                              : ""}
                          </span>
                        </div>
                      )}
                    </div>
                  </section>

                  {/* 4. 整個週期逐週比較：總組數比較圖 */}
                  <section aria-label="週期總組數比較圖" className="border-b border-[var(--rule)] pb-4">
                    <div className="flex items-end justify-between gap-3 tabular-nums">
                      <div className="min-w-0">
                        <p className="rb-kicker">週期總組數比較 · {cycleScopeLabel}</p>
                        <div className="mt-1 flex items-baseline gap-1.5">
                          <span className="font-mono text-[28px] font-normal leading-none tracking-[-0.03em] text-[var(--text-primary)]">
                            {data.lastWeekTotals.sets}
                          </span>
                          <span className="text-[13.5px] text-[var(--text-muted)]">組</span>
                          <span className="font-mono text-[11.5px] font-medium text-[var(--accent)]">
                            {data.lastWeekLabel}
                          </span>
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="font-mono text-[12.5px] text-[var(--text-secondary)]">
                          {data.lastWeekTotals.prevSets !== null
                            ? `${data.prevWeekLabel} ${data.lastWeekTotals.prevSets} 組`
                            : `${data.prevWeekLabel} 無紀錄`}
                        </p>
                        <p
                          className={`mt-0.5 font-mono text-[13px] font-medium ${
                            data.lastWeekTotals.setsDelta !== null && data.lastWeekTotals.setsDelta < 0
                              ? "text-[var(--accent)]"
                              : "text-[var(--text-primary)]"
                          }`}
                        >
                          {data.lastWeekTotals.setsDelta === null
                            ? "尚無前週比較"
                            : data.lastWeekTotals.setsDelta === 0
                              ? `較 ${data.prevWeekLabel} 持平`
                              : `較 ${data.prevWeekLabel} ${
                                  data.lastWeekTotals.setsDelta > 0
                                    ? `+${data.lastWeekTotals.setsDelta}`
                                    : data.lastWeekTotals.setsDelta
                                } 組`}
                        </p>
                      </div>
                    </div>

                    <WeeklyBarLegend
                      lastWeekLabel={data.lastWeekLabel}
                      prevWeekLabel={data.prevWeekLabel}
                    />

                    <WeeklyVolumeBarChart
                      points={data.trend.points}
                      metric="sets"
                    />
                  </section>

                  {/* 5. 整個週期逐週比較：總噸位比較圖 */}
                  <section aria-label="週期總噸位比較圖" className="border-b border-[var(--rule)] pb-4">
                    <div className="flex items-end justify-between gap-3 tabular-nums">
                      <div className="min-w-0">
                        <p className="rb-kicker">週期總噸位比較 · {cycleScopeLabel}</p>
                        <div className="mt-1 flex items-baseline gap-1.5">
                          <span className="font-mono text-[28px] font-normal leading-none tracking-[-0.03em] text-[var(--text-primary)]">
                            {data.lastWeekTotals.tonnageKg.toLocaleString()}
                          </span>
                          <span className="font-mono text-[13px] text-[var(--text-muted)]">kg</span>
                          <span className="font-mono text-[11.5px] font-medium text-[var(--accent)]">
                            {data.lastWeekLabel}
                          </span>
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="font-mono text-[12.5px] text-[var(--text-secondary)]">
                          {data.lastWeekTotals.prevTonnageKg !== null
                            ? `${data.prevWeekLabel} ${data.lastWeekTotals.prevTonnageKg.toLocaleString()} kg`
                            : `${data.prevWeekLabel} 無紀錄`}
                        </p>
                        <p
                          className={`mt-0.5 font-mono text-[13px] font-medium ${
                            data.lastWeekTotals.tonnageDeltaKg !== null &&
                            data.lastWeekTotals.tonnageDeltaKg < 0
                              ? "text-[var(--accent)]"
                              : "text-[var(--text-primary)]"
                          }`}
                        >
                          {data.lastWeekTotals.tonnageDeltaKg === null
                            ? "尚無前週比較"
                            : data.lastWeekTotals.tonnageDeltaKg === 0
                              ? `較 ${data.prevWeekLabel} 持平`
                              : `${fmtSigned(data.lastWeekTotals.tonnageDeltaKg)} kg${
                                  data.lastWeekTotals.tonnageDeltaPct !== null
                                    ? ` (${data.lastWeekTotals.tonnageDeltaPct > 0 ? "+" : ""}${data.lastWeekTotals.tonnageDeltaPct}%)`
                                    : ""
                                }`}
                        </p>
                      </div>
                    </div>

                    <WeeklyBarLegend
                      lastWeekLabel={data.lastWeekLabel}
                      prevWeekLabel={data.prevWeekLabel}
                    />

                    <WeeklyVolumeBarChart
                      points={data.trend.points}
                      metric="tonnageKg"
                    />
                  </section>

                  {/* 6. 上週每一組明細（保留頂組標示） */}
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
                              className="flex min-h-[50px] items-center justify-between gap-2 py-2.5 tabular-nums"
                            >
                              <div className="flex min-w-0 items-baseline gap-2.5">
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

                              {s.isTopSet && (
                                <span className="shrink-0 rounded-[8px] border border-[var(--accent)] bg-[var(--accent-soft)] px-2 py-0.5 font-mono text-[11.5px] font-semibold text-[var(--accent)]">
                                  頂組
                                </span>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </section>
                </>
              )}

              {/* 7. 本週處方（供對照） */}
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

/* ============================================================================
 * 1. 同一訓練日逐組比較（面板最上方主要圖表）
 * ========================================================================== */

interface SameDayChartDatum {
  label: string;
  setNo: number;
  refLoadKg: number | null;
  primaryLoadKg: number | null;
  compareLoadKg: number | null;
  primaryRpe: number | null;
  compareRpe: number | null;
  row: SameDaySetComparisonRow;
}

function SameDayComparisonSection({ comparison }: { comparison: SameDayComparison }) {
  const isPlanMode = comparison.mode === "plan-day";
  const hasRefData = Boolean(comparison.refDay && comparison.refDay.sets.length > 0);
  const bothPlanVsPrimary =
    isPlanMode &&
    comparison.targetDayLabel !== null &&
    comparison.loadDeltaFormula.startsWith(comparison.targetDayLabel) &&
    comparison.rpeDeltaFormula.startsWith(comparison.targetDayLabel);
  const sameFormula = comparison.loadDeltaFormula === comparison.rpeDeltaFormula;

  const chartData: SameDayChartDatum[] = comparison.sets.map((row) => ({
    label: row.label,
    setNo: row.setNo,
    refLoadKg: row.ref?.loadKg ?? null,
    primaryLoadKg: row.primary?.loadKg ?? null,
    compareLoadKg: isPlanMode
      ? (row.targetRx?.plannedKg ?? null)
      : (row.compare?.loadKg ?? null),
    primaryRpe: row.primary?.rpe ?? null,
    compareRpe: isPlanMode
      ? (row.targetRx?.targetRpe ?? null)
      : (row.compare?.rpe ?? null),
    row,
  }));

  const hasAnyPlotData = chartData.some(
    (d) =>
      d.primaryLoadKg !== null ||
      d.compareLoadKg !== null ||
      d.refLoadKg !== null ||
      d.primaryRpe !== null ||
      d.compareRpe !== null,
  );

  const avgLoadText =
    comparison.summaryDelta.avgLoadDeltaKg !== null
      ? `${fmtSigned(comparison.summaryDelta.avgLoadDeltaKg)} kg`
      : null;
  const avgRpeText =
    comparison.summaryDelta.avgRpeDelta !== null
      ? `RPE ${fmtSigned(comparison.summaryDelta.avgRpeDelta)}`
      : null;

  return (
    <section aria-label="同一訓練日逐組比較" className="border-b border-[var(--rule)] pb-4">
      {/* 標題與比較對象 */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <p className="rb-kicker">
              {isPlanMode
                ? `同日逐組比較 · 訓練日 D${comparison.dayNo}`
                : `同日逐組比較 · 最近紀錄日 D${comparison.dayNo}`}
            </p>
            {comparison.isDraftPrescription && (
              <span className="rounded-[6px] border border-[var(--accent)] px-1.5 py-0.5 font-mono text-[10px] font-semibold leading-none text-[var(--accent)]">
                草稿
              </span>
            )}
          </div>
          <h3 className="mt-1 text-[16.5px] font-semibold leading-snug tracking-[-0.015em] text-[var(--text-primary)]">
            {comparison.title}
          </h3>
          {isPlanMode && comparison.targetRxRangeText && (
            <p className="mt-0.5 font-mono text-[12px] text-[var(--text-secondary)] tabular-nums">
              {comparison.targetDayLabel} 處方：{comparison.targetRxRangeText}
              {comparison.targetRxSets[0]?.targetRpe != null
                ? ` · 目標 @${comparison.targetRxSets[0].targetRpe}`
                : ""}
            </p>
          )}
        </div>
        {hasRefData && comparison.refDay && (
          <span className="shrink-0 font-mono text-[11px] text-[var(--text-muted)]">
            參考 {comparison.refDay.dayLabel}
          </span>
        )}
      </div>

      {/* 差異方向（誰減誰）與平均差異一目了然 */}
      {(avgLoadText !== null || avgRpeText !== null) && (
        <div className="mt-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-y border-[var(--rule)] py-1.5 tabular-nums">
          <div className="min-w-0 text-[11.5px] text-[var(--text-muted)]">
            {sameFormula ? (
              <span>差異（{comparison.loadDeltaFormula}）</span>
            ) : bothPlanVsPrimary ? (
              <span>
                差異（{comparison.targetDayLabel} 處方 − {comparison.primaryDay.dayLabel} 實做）
              </span>
            ) : (
              <div className="space-y-0.5">
                {avgLoadText && <p>重量：{comparison.loadDeltaFormula}</p>}
                {avgRpeText && <p>RPE：{comparison.rpeDeltaFormula}</p>}
              </div>
            )}
          </div>
          <div className="flex shrink-0 items-baseline gap-2.5 font-mono text-[13.5px] font-semibold">
            {avgLoadText && (
              <span
                className={
                  comparison.summaryDelta.avgLoadDeltaKg !== null &&
                  comparison.summaryDelta.avgLoadDeltaKg < 0
                    ? "text-[var(--accent)]"
                    : "text-[var(--text-primary)]"
                }
              >
                {avgLoadText}
              </span>
            )}
            {avgRpeText && (
              <span className="text-[var(--accent)]">{avgRpeText}</span>
            )}
          </div>
        </div>
      )}

      {/* 缺日／替代動作／無紀錄明確提示 */}
      {comparison.notices.length > 0 && (
        <div className="mt-2 space-y-1 rounded-[12px] border border-dashed border-[var(--border-control-strong)] px-3 py-2 text-[12.5px] leading-snug text-[var(--text-secondary)]">
          {comparison.notices.map((msg, i) => (
            <p key={i}>{msg}</p>
          ))}
        </div>
      )}

      {/* 非純色圖例（實心柱 vs 斜線虛框柱 vs 淡灰柱；實線菱形 vs 虛線空心圓） */}
      {hasAnyPlotData && (
        <>
          <SameDayLegend comparison={comparison} hasRefData={hasRefData} />
          <SameDayComparisonChart
            comparison={comparison}
            data={chartData}
            hasRefData={hasRefData}
          />
        </>
      )}

      {/* 每組差異明細（清楚列出每一組的重量與 RPE 差異） */}
      {comparison.sets.length > 0 && (
        <ul
          aria-label="每組重量與 RPE 差異"
          className="mt-2 divide-y divide-[var(--rule)] border-t border-[var(--rule)] tabular-nums"
        >
          {comparison.sets.map((row) => (
            <SameDaySetDiffRow
              key={row.setNo}
              row={row}
              comparison={comparison}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

function SameDayLegend({
  comparison,
  hasRefData,
}: {
  comparison: SameDayComparison;
  hasRefData: boolean;
}) {
  const isPlanMode = comparison.mode === "plan-day";
  const primaryBarLabel = isPlanMode
    ? `${comparison.primaryDay.dayLabel} 實做`
    : `${comparison.primaryDay.dayLabel}`;
  const compareBarLabel = isPlanMode
    ? `${comparison.targetDayLabel} 處方中點`
    : `${comparison.compareDay?.dayLabel ?? "前週同日"}`;
  const primaryRpeLabel = isPlanMode ? "上週 RPE" : `${comparison.primaryDay.dayLabel} RPE`;
  const compareRpeLabel = isPlanMode
    ? "目標 RPE"
    : `${comparison.compareDay?.dayLabel ?? "前週"} RPE`;

  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[var(--text-secondary)]">
      {hasRefData && comparison.refDay && (
        <span className="inline-flex items-center gap-1 text-[var(--text-muted)]">
          <span
            className="inline-block h-2.5 w-2.5 rounded-[2px] bg-[var(--text-muted)]/35"
            aria-hidden="true"
          />
          <span>{comparison.refDay.dayLabel} 參考</span>
        </span>
      )}
      {!isPlanMode && (
        <span className="inline-flex items-center gap-1">
          <svg width="11" height="11" viewBox="0 0 11 11" aria-hidden="true">
            <rect
              x="1"
              y="1"
              width="9"
              height="9"
              rx="2"
              fill="var(--text-primary)"
              fillOpacity="0.14"
              stroke="var(--text-primary)"
              strokeWidth="1.4"
            />
            <line
              x1="2"
              y1="9"
              x2="9"
              y2="2"
              stroke="var(--text-primary)"
              strokeOpacity="0.55"
              strokeWidth="1"
            />
          </svg>
          <span>{compareBarLabel}</span>
        </span>
      )}
      <span className="inline-flex items-center gap-1 text-[var(--text-primary)]">
        <span
          className="inline-block h-2.5 w-2.5 rounded-[2px] bg-[var(--text-primary)]"
          aria-hidden="true"
        />
        <span>{primaryBarLabel}</span>
      </span>
      {isPlanMode && (
        <span className="inline-flex items-center gap-1">
          <svg width="11" height="11" viewBox="0 0 11 11" aria-hidden="true">
            <rect
              x="1"
              y="1"
              width="9"
              height="9"
              rx="2"
              fill="var(--text-primary)"
              fillOpacity="0.14"
              stroke="var(--text-primary)"
              strokeWidth="1.4"
              strokeDasharray="2.5 1.5"
            />
            <line
              x1="2"
              y1="9"
              x2="9"
              y2="2"
              stroke="var(--text-primary)"
              strokeOpacity="0.55"
              strokeWidth="1"
            />
          </svg>
          <span>{compareBarLabel}</span>
        </span>
      )}
      <span className="inline-flex items-center gap-1">
        <svg width="18" height="10" viewBox="0 0 18 10" aria-hidden="true">
          <line
            x1="1"
            y1="5"
            x2="17"
            y2="5"
            stroke="var(--accent)"
            strokeWidth="2"
          />
          <polygon
            points="9,1.2 12.8,5 9,8.8 5.2,5"
            fill="var(--accent)"
          />
        </svg>
        <span>{primaryRpeLabel}</span>
      </span>
      <span className="inline-flex items-center gap-1">
        <svg width="18" height="10" viewBox="0 0 18 10" aria-hidden="true">
          <line
            x1="1"
            y1="5"
            x2="17"
            y2="5"
            stroke="var(--text-secondary)"
            strokeWidth="1.8"
            strokeDasharray="3.5 2.5"
          />
          <circle
            cx="9"
            cy="5"
            r="2.8"
            fill="var(--bg)"
            stroke="var(--text-primary)"
            strokeWidth="1.5"
          />
        </svg>
        <span>{compareRpeLabel}</span>
      </span>
    </div>
  );
}

interface SameDayTooltipProps {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: SameDayChartDatum }>;
  comparison: SameDayComparison;
}

function SameDayChartTooltip({ active, payload, comparison }: SameDayTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const datum = payload[0]?.payload;
  if (!datum) return null;
  const { row } = datum;
  const isPlanMode = comparison.mode === "plan-day";

  return (
    <div className="rounded-[12px] border border-[var(--rule-strong)] bg-[var(--surface-nav)] px-3 py-2 text-[12px] text-[var(--text-primary)] shadow-lg tabular-nums">
      <p className="font-mono font-semibold">第 {row.setNo} 組</p>
      <div className="mt-1 space-y-0.5">
        <p>
          {comparison.primaryDay.dayLabel}：
          <span className="font-mono font-semibold">
            {row.primary
              ? `${row.primary.loadKg != null ? `${fmtKg(row.primary.loadKg)} kg` : "自重"} ×${row.primary.reps}${row.primary.rpe != null ? ` @${row.primary.rpe}` : ""}`
              : "無紀錄"}
          </span>
        </p>
        {isPlanMode ? (
          <p>
            {comparison.targetDayLabel} 處方：
            <span className="font-mono font-semibold">
              {row.targetRx
                ? `${
                    row.targetRx.loadMinKg != null && row.targetRx.loadMaxKg != null
                      ? row.targetRx.loadMinKg === row.targetRx.loadMaxKg
                        ? `${fmtKg(row.targetRx.loadMinKg)} kg`
                        : `${fmtKg(row.targetRx.loadMinKg)} 至 ${fmtKg(row.targetRx.loadMaxKg)} kg`
                      : "自選重量"
                  } ×${row.targetRx.reps}${row.targetRx.targetRpe != null ? ` @${row.targetRx.targetRpe}` : ""}`
                : "無處方"}
            </span>
          </p>
        ) : (
          <p>
            {comparison.compareDay?.dayLabel ?? "前週同日"}：
            <span className="font-mono font-semibold">
              {row.compare
                ? `${row.compare.loadKg != null ? `${fmtKg(row.compare.loadKg)} kg` : "自重"} ×${row.compare.reps}${row.compare.rpe != null ? ` @${row.compare.rpe}` : ""}`
                : "無紀錄"}
            </span>
          </p>
        )}
        {row.ref && comparison.refDay && (
          <p className="text-[var(--text-muted)]">
            {comparison.refDay.dayLabel} 參考：
            <span className="font-mono">
              {row.ref.loadKg != null ? `${fmtKg(row.ref.loadKg)} kg` : "自重"} ×{row.ref.reps}
              {row.ref.rpe != null ? ` @${row.ref.rpe}` : ""}
            </span>
          </p>
        )}
        {(row.loadDeltaKg !== null || row.rpeDelta !== null) && (
          <p className="border-t border-[var(--rule)] pt-1 font-mono text-[11.5px]">
            差異：
            {row.loadDeltaKg !== null ? `${fmtSigned(row.loadDeltaKg)} kg` : "重量無"}
            {row.rpeDelta !== null ? ` · RPE ${fmtSigned(row.rpeDelta)}` : ""}
          </p>
        )}
      </div>
    </div>
  );
}

function SameDayComparisonChart({
  comparison,
  data,
  hasRefData,
}: {
  comparison: SameDayComparison;
  data: SameDayChartDatum[];
  hasRefData: boolean;
}) {
  const hatchId = useId().replace(/:/g, "");
  const isPlanMode = comparison.mode === "plan-day";

  const weights = data
    .flatMap((d) => [d.primaryLoadKg, d.compareLoadKg, d.refLoadKg])
    .filter((v): v is number => v !== null && v > 0);
  const rpes = data
    .flatMap((d) => [d.primaryRpe, d.compareRpe])
    .filter((v): v is number => v !== null && v > 0);

  const hasWeights = weights.length > 0;
  const hasRpes = rpes.length > 0;

  let kgDomain: [number, number] = [0, 100];
  if (hasWeights) {
    const minKg = Math.min(...weights);
    const maxKg = Math.max(...weights);
    const span = Math.max(10, maxKg - minKg);
    const padLow = Math.max(8, span * 0.45);
    const padHigh = Math.max(5, span * 0.25);
    const lo = Math.max(0, Math.floor((minKg - padLow) / 5) * 5);
    const hi = Math.ceil((maxKg + padHigh) / 5) * 5;
    kgDomain = [lo, hi > lo ? hi : lo + 10];
  }

  const minObservedRpe = hasRpes ? Math.min(...rpes) : 6;
  const rpeDomainMin = minObservedRpe < 5 ? 4 : minObservedRpe < 6 ? 5 : 6;
  const rpeTicks =
    rpeDomainMin === 4 ? [4, 6, 8, 10] : rpeDomainMin === 5 ? [5, 6, 7, 8, 9, 10] : [6, 7, 8, 9, 10];

  return (
    <div className="mt-2">
      <div className="flex items-center justify-between px-0.5 font-mono text-[10.5px] text-[var(--text-muted)]">
        <span>{hasWeights ? "重量 kg" : "無負重"}</span>
        <span className="text-[var(--accent)]">RPE</span>
      </div>
      <div className="h-[186px] w-full min-w-0">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart
            data={data}
            margin={{ top: 14, right: 2, bottom: 2, left: -4 }}
            barGap={3}
            barCategoryGap="22%"
          >
            <defs>
              <pattern
                id={`rb-hatch-${hatchId}`}
                width="6"
                height="6"
                patternTransform="rotate(45 0 0)"
                patternUnits="userSpaceOnUse"
              >
                <line
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="6"
                  stroke="var(--text-primary)"
                  strokeOpacity="0.32"
                  strokeWidth="1.6"
                />
              </pattern>
            </defs>
            <CartesianGrid stroke="var(--rule)" strokeOpacity={0.75} vertical={false} />
            <XAxis
              dataKey="label"
              tick={{ fontSize: 11, fill: "var(--text-primary)", fontFamily: "var(--font-mono)" }}
              axisLine={false}
              tickLine={false}
              height={22}
            />
            <YAxis
              yAxisId="kg"
              orientation="left"
              allowDecimals={false}
              tick={{ fontSize: 10.5, fill: "var(--text-primary)" }}
              axisLine={false}
              tickLine={false}
              width={40}
              domain={kgDomain}
              hide={!hasWeights}
            />
            <YAxis
              yAxisId="rpe"
              orientation="right"
              tick={{ fontSize: 10.5, fill: "var(--accent)" }}
              axisLine={false}
              tickLine={false}
              width={30}
              domain={[rpeDomainMin, 10]}
              ticks={rpeTicks}
            />
            <Tooltip
              cursor={{ fill: "var(--rule)", fillOpacity: 0.25 }}
              content={<SameDayChartTooltip comparison={comparison} />}
            />

            {/* 較淡的前週參考柱（W(k-2) Dn 或前兩週同日） */}
            {hasWeights && hasRefData && (
              <Bar
                yAxisId="kg"
                dataKey="refLoadKg"
                isAnimationActive={false}
                maxBarSize={14}
                shape={(props: { x?: number; y?: number; width?: number; height?: number; payload?: SameDayChartDatum }) => {
                  const { x, y, width, height, payload } = props;
                  if (x == null || y == null || width == null || height == null || height <= 0 || payload?.refLoadKg == null) {
                    return <g />;
                  }
                  return (
                    <rect
                      x={x}
                      y={y}
                      width={width}
                      height={height}
                      rx={3}
                      fill="var(--text-muted)"
                      fillOpacity={0.3}
                    />
                  );
                }}
              />
            )}

            {/* latest-day 模式：前週同日放在左邊（斜線描邊柱），最近日放在右邊（實心柱） */}
            {hasWeights && !isPlanMode && (
              <Bar
                yAxisId="kg"
                dataKey="compareLoadKg"
                isAnimationActive={false}
                maxBarSize={20}
                shape={(props: { x?: number; y?: number; width?: number; height?: number; payload?: SameDayChartDatum }) => {
                  const { x, y, width, height, payload } = props;
                  if (x == null || y == null || width == null || height == null || height <= 0 || payload?.compareLoadKg == null) {
                    return <g />;
                  }
                  return (
                    <g>
                      <rect
                        x={x + 0.75}
                        y={y + 0.75}
                        width={Math.max(1, width - 1.5)}
                        height={Math.max(1, height - 1.5)}
                        rx={3.5}
                        fill={`url(#rb-hatch-${hatchId})`}
                        stroke="var(--text-primary)"
                        strokeWidth={1.5}
                      />
                    </g>
                  );
                }}
              />
            )}

            {/* 主要實做柱（plan-day = 上週實做；latest-day = 最近有紀錄日） */}
            {hasWeights && (
              <Bar
                yAxisId="kg"
                dataKey="primaryLoadKg"
                isAnimationActive={false}
                maxBarSize={20}
                shape={(props: { x?: number; y?: number; width?: number; height?: number; payload?: SameDayChartDatum }) => {
                  const { x, y, width, height, payload } = props;
                  if (x == null || y == null || width == null || height == null || height <= 0 || payload?.primaryLoadKg == null) {
                    return <g />;
                  }
                  return (
                    <rect
                      x={x}
                      y={y}
                      width={width}
                      height={height}
                      rx={3.5}
                      fill="var(--text-primary)"
                      fillOpacity={0.86}
                    />
                  );
                }}
              />
            )}

            {/* plan-day 模式：本週處方重量放在右邊（斜線虛線框柱） */}
            {hasWeights && isPlanMode && (
              <Bar
                yAxisId="kg"
                dataKey="compareLoadKg"
                isAnimationActive={false}
                maxBarSize={20}
                shape={(props: { x?: number; y?: number; width?: number; height?: number; payload?: SameDayChartDatum }) => {
                  const { x, y, width, height, payload } = props;
                  if (x == null || y == null || width == null || height == null || height <= 0 || payload?.compareLoadKg == null) {
                    return <g />;
                  }
                  return (
                    <rect
                      x={x + 0.75}
                      y={y + 0.75}
                      width={Math.max(1, width - 1.5)}
                      height={Math.max(1, height - 1.5)}
                      rx={3.5}
                      fill={`url(#rb-hatch-${hatchId})`}
                      stroke="var(--text-primary)"
                      strokeWidth={1.6}
                      strokeDasharray="3.5 2"
                    />
                  );
                }}
              />
            )}

            {/* 對照 RPE 線（plan-day = 目標 RPE；latest-day = 前週同日 RPE）：虛線 ＋ 空心圓點 */}
            <Line
              yAxisId="rpe"
              type="monotone"
              dataKey="compareRpe"
              stroke="var(--text-secondary)"
              strokeWidth={1.8}
              strokeDasharray="4 3"
              connectNulls={false}
              isAnimationActive={false}
              dot={(props: { cx?: number; cy?: number; index?: number; payload?: SameDayChartDatum }) => {
                const { cx, cy, index, payload } = props;
                if (cx == null || cy == null || payload?.compareRpe == null) {
                  return <g key={`crpe-blank-${index}`} />;
                }
                return (
                  <circle
                    key={`crpe-${index}`}
                    cx={cx}
                    cy={cy}
                    r={3.8}
                    fill="var(--bg)"
                    stroke="var(--text-primary)"
                    strokeWidth={1.6}
                  />
                );
              }}
              activeDot={{ r: 5, fill: "var(--bg)", stroke: "var(--text-primary)", strokeWidth: 2 }}
            />

            {/* 主要實際 RPE 線（上週實做或最近日實做）：實線 ＋ 實心菱形 */}
            <Line
              yAxisId="rpe"
              type="monotone"
              dataKey="primaryRpe"
              stroke="var(--accent)"
              strokeWidth={2.3}
              connectNulls={false}
              isAnimationActive={false}
              dot={(props: { cx?: number; cy?: number; index?: number; payload?: SameDayChartDatum }) => {
                const { cx, cy, index, payload } = props;
                if (cx == null || cy == null || payload?.primaryRpe == null) {
                  return <g key={`prpe-blank-${index}`} />;
                }
                const r = 4.6;
                return (
                  <polygon
                    key={`prpe-${index}`}
                    points={`${cx},${cy - r} ${cx + r},${cy} ${cx},${cy + r} ${cx - r},${cy}`}
                    fill="var(--accent)"
                    stroke="var(--bg)"
                    strokeWidth={1.4}
                  />
                );
              }}
              activeDot={{ r: 5.5, fill: "var(--accent)", stroke: "var(--bg)", strokeWidth: 2 }}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function SameDaySetDiffRow({
  row,
  comparison,
}: {
  row: SameDaySetComparisonRow;
  comparison: SameDayComparison;
}) {
  const isPlanMode = comparison.mode === "plan-day";
  const primaryText = row.primary
    ? `${row.primary.loadKg != null ? fmtKg(row.primary.loadKg) : "自重"}×${row.primary.reps}${row.primary.rpe != null ? ` @${row.primary.rpe}` : ""}`
    : "無紀錄";
  const secondText = isPlanMode
    ? row.targetRx
      ? `處方 ${row.targetRx.plannedKg != null ? fmtKg(row.targetRx.plannedKg) : "自選"}×${row.targetRx.reps}${row.targetRx.targetRpe != null ? ` @${row.targetRx.targetRpe}` : ""}`
      : "無處方"
    : row.compare
      ? `前週 ${row.compare.loadKg != null ? fmtKg(row.compare.loadKg) : "自重"}×${row.compare.reps}${row.compare.rpe != null ? ` @${row.compare.rpe}` : ""}`
      : "前週無紀錄";

  return (
    <li className="flex items-center justify-between gap-2 py-1.5 text-[12px]">
      <div className="flex min-w-0 items-baseline gap-2">
        <span className="w-[22px] shrink-0 font-mono font-semibold text-[var(--text-muted)]">
          {row.label}
        </span>
        <div className="min-w-0 leading-tight">
          <p className="truncate font-mono text-[var(--text-primary)]">{primaryText}</p>
          <p className="truncate font-mono text-[11px] text-[var(--text-muted)]">{secondText}</p>
        </div>
      </div>

      <div className="shrink-0 text-right font-mono">
        {row.loadDeltaKg !== null || row.rpeDelta !== null ? (
          <div className="flex flex-wrap items-baseline justify-end gap-x-2 gap-y-0.5">
            {row.loadDeltaKg !== null && (
              <span
                className={`font-semibold ${
                  row.loadDeltaKg < 0
                    ? "text-[var(--accent)]"
                    : "text-[var(--text-primary)]"
                }`}
              >
                {fmtSigned(row.loadDeltaKg)} kg
              </span>
            )}
            {row.rpeDelta !== null && (
              <span
                className={
                  row.rpeDelta !== 0
                    ? "font-semibold text-[var(--accent)]"
                    : "text-[var(--text-secondary)]"
                }
              >
                RPE {fmtSigned(row.rpeDelta)}
              </span>
            )}
          </div>
        ) : (
          <span className="text-[11px] text-[var(--text-muted)]">
            {row.missingNote ?? "無法比較"}
          </span>
        )}
      </div>
    </li>
  );
}

/* ============================================================================
 * 2. 三項關鍵強度數據（相對強度、RPE 偏差、平均重量）
 * ========================================================================== */

function KeyMetricsSection({ metrics }: { metrics: ExerciseKeyMetrics }) {
  const { relativeIntensity, rpeDeviation, averageWeight } = metrics;

  const rpeToneClass =
    rpeDeviation.avg !== null && Math.abs(rpeDeviation.avg) >= 0.5
      ? "text-[var(--accent)]"
      : "text-[var(--text-primary)]";

  return (
    <section aria-label="關鍵強度數據" className="border-b border-[var(--rule)] pb-4">
      <div className="flex items-baseline justify-between gap-2">
        <p className="rb-kicker">關鍵數據 · {metrics.scopeLabel}</p>
        <span className="font-mono text-[11px] text-[var(--text-muted)]">
          資料範圍：{metrics.scopeLabel}
        </span>
      </div>

      {/* 三欄緊湊大字數值 */}
      <div className="mt-2.5 grid grid-cols-[1fr_1px_1fr_1px_1fr] tabular-nums">
        {/* 1. 相對強度 */}
        <div className="min-w-0 pr-2.5">
          <p className="text-[11.5px] font-medium text-[var(--text-muted)]">相對強度</p>
          {relativeIntensity.avgPct !== null ? (
            <>
              <div className="mt-1 flex items-baseline gap-0.5">
                <span className="font-mono text-[24px] font-normal leading-none tracking-[-0.03em] text-[var(--text-primary)]">
                  {fmtKg(relativeIntensity.avgPct)}
                </span>
                <span className="font-mono text-[12px] text-[var(--text-muted)]">%</span>
              </div>
              <p className="mt-1 truncate font-mono text-[11px] text-[var(--text-secondary)]">
                {relativeIntensity.topPct !== null
                  ? `頂組 ${fmtKg(relativeIntensity.topPct)}%`
                  : "平均強度"}
              </p>
            </>
          ) : (
            <>
              <p className="mt-1 font-mono text-[24px] font-light leading-none text-[var(--text-muted)]">
                －
              </p>
              <p className="mt-1 truncate text-[11px] text-[var(--text-muted)]">無 1RM 基準</p>
            </>
          )}
        </div>

        <div className="bg-[var(--rule)]" aria-hidden="true" />

        {/* 2. RPE 偏差 */}
        <div className="min-w-0 px-2.5">
          <p className="text-[11.5px] font-medium text-[var(--text-muted)]">RPE 偏差</p>
          {rpeDeviation.avg !== null ? (
            <>
              <div className="mt-1 flex items-baseline gap-0.5">
                <span
                  className={`font-mono text-[24px] font-normal leading-none tracking-[-0.03em] ${rpeToneClass}`}
                >
                  {fmtSigned(rpeDeviation.avg)}
                </span>
              </div>
              <p className="mt-1 truncate text-[11px] text-[var(--text-secondary)]">
                實際 − 目標
              </p>
            </>
          ) : (
            <>
              <p className="mt-1 font-mono text-[24px] font-light leading-none text-[var(--text-muted)]">
                －
              </p>
              <p className="mt-1 truncate text-[11px] text-[var(--text-muted)]">無目標或未選</p>
            </>
          )}
        </div>

        <div className="bg-[var(--rule)]" aria-hidden="true" />

        {/* 3. 平均重量 */}
        <div className="min-w-0 pl-2.5">
          <p className="text-[11.5px] font-medium text-[var(--text-muted)]">平均重量</p>
          {averageWeight.avgKg !== null ? (
            <>
              <div className="mt-1 flex items-baseline gap-0.5">
                <span className="font-mono text-[24px] font-normal leading-none tracking-[-0.03em] text-[var(--text-primary)]">
                  {fmtKg(averageWeight.avgKg)}
                </span>
                <span className="font-mono text-[11.5px] text-[var(--text-muted)]">kg</span>
              </div>
              <p className="mt-1 truncate font-mono text-[11px] text-[var(--text-secondary)]">
                {averageWeight.tonnageKg.toLocaleString()} ÷ {averageWeight.totalReps} 下
              </p>
            </>
          ) : (
            <>
              <p className="mt-1 font-mono text-[24px] font-light leading-none text-[var(--text-muted)]">
                －
              </p>
              <p className="mt-1 truncate text-[11px] text-[var(--text-muted)]">無負重紀錄</p>
            </>
          )}
        </div>
      </div>

      {/* 每組 RPE 偏差明細 ＋ 相對強度計算基準 */}
      <div className="mt-2.5 space-y-1.5 border-t border-[var(--rule)] pt-2 text-[12px]">
        {rpeDeviation.perSet.length > 0 && (
          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1 tabular-nums">
            <span className="shrink-0 text-[var(--text-muted)]">每組 RPE 偏差：</span>
            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 font-mono">
              {rpeDeviation.perSet.map((item) => (
                <span
                  key={item.workingSetNo}
                  className={
                    item.deviation === null
                      ? "text-[var(--text-muted)]"
                      : Math.abs(item.deviation) >= 0.5
                        ? "font-semibold text-[var(--accent)]"
                        : "text-[var(--text-primary)]"
                  }
                >
                  #{item.workingSetNo}{" "}
                  {item.deviation !== null ? fmtSigned(item.deviation) : "－"}
                </span>
              ))}
            </div>
          </div>
        )}
        <p className="text-[11.5px] text-[var(--text-muted)] tabular-nums">
          {relativeIntensity.basisLabel && relativeIntensity.reference1rmKg !== null
            ? `相對強度基準：佔${relativeIntensity.basisLabel}（${fmtKg(relativeIntensity.reference1rmKg)} kg${
                relativeIntensity.basisWeekLabel ? `，${relativeIntensity.basisWeekLabel}` : ""
              }）`
            : "相對強度基準：尚無有效的估計 1RM 或手動最佳 1RM"}
        </p>
      </div>
    </section>
  );
}

/* ============================================================================
 * 3. 目前週期重量 × RPE 雙線趨勢圖（保留既有功能）
 * ========================================================================== */

interface CustomXAxisTickProps {
  x?: number | string;
  y?: number | string;
  payload?: { value?: string };
  pointByLabel?: Map<string, ExerciseTrendPoint>;
}

function WeekXAxisTick({ x = 0, y = 0, payload, pointByLabel }: CustomXAxisTickProps) {
  const text = String(payload?.value ?? "");
  const pt = pointByLabel?.get(text);
  const isLast = Boolean(pt?.isLastWeek);
  const isPrev = Boolean(pt?.isPrevWeek);
  return (
    <g transform={`translate(${x},${y})`}>
      <text
        x={0}
        y={0}
        dy={11}
        textAnchor="middle"
        fontSize={isLast ? 11 : 10}
        fontWeight={isLast ? 700 : isPrev ? 600 : 400}
        fill={isLast ? "var(--accent)" : isPrev ? "var(--text-primary)" : "var(--text-muted)"}
        fontFamily="var(--font-mono)"
      >
        {text}
      </text>
    </g>
  );
}

interface DualTooltipProps {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: ExerciseTrendPoint }>;
}

function DualChartTooltip({ active, payload }: DualTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const pt = payload[0]?.payload;
  if (!pt) return null;
  const role = weekRoleTag(pt);
  return (
    <div
      className="rounded-[12px] border border-[var(--rule-strong)] bg-[var(--surface-nav)] px-3 py-2 text-[12.5px] text-[var(--text-primary)] shadow-lg tabular-nums"
    >
      <p className="font-mono text-[12px] font-semibold">
        {pt.label}
        {role ? `（${role}）` : ""}
      </p>
      {!pt.hasData ? (
        <p className="mt-1 text-[var(--text-muted)]">尚未完成</p>
      ) : (
        <div className="mt-1 space-y-0.5">
          <p>
            頂組重量：
            <span className="font-mono font-semibold">
              {pt.topKg !== null ? `${fmtKg(pt.topKg)} kg${pt.topReps ? ` × ${pt.topReps}` : ""}` : "無負重"}
            </span>
          </p>
          <p>
            同組 RPE：
            <span className="font-mono font-semibold text-[var(--accent)]">
              {pt.topRpe !== null ? `@${pt.topRpe}` : "未選 RPE"}
            </span>
            {pt.targetRpe !== null ? (
              <span className="ml-1.5 text-[11.5px] text-[var(--text-muted)]">目標 @{pt.targetRpe}</span>
            ) : null}
          </p>
        </div>
      )}
    </div>
  );
}

function DualWeightRpeChart({
  points,
  referenceTargetRpe,
}: {
  points: ExerciseTrendPoint[];
  referenceTargetRpe: number | null;
}) {
  const hasAnyKg = points.some((p) => p.topKg !== null);
  const hasAnyRpe = points.some((p) => p.topRpe !== null);

  if (!hasAnyKg && !hasAnyRpe) {
    return (
      <div className="mt-3 rounded-[14px] border border-dashed border-[var(--border-control-strong)] px-4 py-6 text-center text-[13.5px] text-[var(--text-muted)]">
        目前範圍內尚無可繪製的頂組重量或 RPE 數據。
      </div>
    );
  }

  const pointByLabel = new Map(points.map((p) => [p.label, p]));
  const lastWeekPoint = points.find((p) => p.isLastWeek);
  const xInterval = points.length <= 12 ? 0 : "preserveStartEnd";

  const rpeValues = points.map((p) => p.topRpe).filter((v): v is number => v !== null);
  if (referenceTargetRpe !== null) rpeValues.push(referenceTargetRpe);
  const minObservedRpe = rpeValues.length > 0 ? Math.min(...rpeValues) : 6;
  const rpeDomainMin = minObservedRpe < 5 ? 4 : minObservedRpe < 6 ? 5 : 6;
  const rpeTicks =
    rpeDomainMin === 4 ? [4, 6, 8, 10] : rpeDomainMin === 5 ? [5, 6, 7, 8, 9, 10] : [6, 7, 8, 9, 10];

  return (
    <div className="mt-2">
      <div className="flex items-center justify-between px-0.5 font-mono text-[10.5px] text-[var(--text-muted)]">
        <span>kg</span>
        <span className="text-[var(--accent)]">RPE</span>
      </div>
      <div className="h-[198px] w-full min-w-0">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={points} margin={{ top: 16, right: 2, bottom: 2, left: -12 }}>
            <CartesianGrid stroke="var(--rule)" strokeOpacity={0.75} vertical={false} />
            <XAxis
              dataKey="label"
              interval={xInterval}
              tick={<WeekXAxisTick pointByLabel={pointByLabel} />}
              axisLine={false}
              tickLine={false}
              height={22}
            />
            <YAxis
              yAxisId="kg"
              orientation="left"
              tick={{ fontSize: 10.5, fill: "var(--text-primary)" }}
              axisLine={false}
              tickLine={false}
              width={44}
              domain={[
                (min: number) => Math.max(0, Math.floor(min - 4)),
                (max: number) => Math.ceil(max + 4),
              ]}
            />
            <YAxis
              yAxisId="rpe"
              orientation="right"
              tick={{ fontSize: 10.5, fill: "var(--accent)" }}
              axisLine={false}
              tickLine={false}
              width={30}
              domain={[rpeDomainMin, 10]}
              ticks={rpeTicks}
            />
            <Tooltip content={<DualChartTooltip />} />

            {lastWeekPoint && (
              <ReferenceLine
                x={lastWeekPoint.label}
                yAxisId="kg"
                stroke="var(--accent)"
                strokeOpacity={0.14}
                strokeWidth={22}
                label={{
                  value: "上週",
                  position: "top",
                  fill: "var(--accent)",
                  fontSize: 10,
                  fontWeight: 600,
                  offset: 4,
                }}
              />
            )}

            {referenceTargetRpe !== null && (
              <ReferenceLine
                y={referenceTargetRpe}
                yAxisId="rpe"
                stroke="var(--text-muted)"
                strokeDasharray="2 3"
                strokeWidth={1.3}
              />
            )}

            <Line
              yAxisId="kg"
              type="monotone"
              dataKey="topKg"
              name="頂組重量 (kg)"
              stroke="var(--text-primary)"
              strokeWidth={2.4}
              connectNulls={false}
              isAnimationActive={false}
              dot={(props: {
                cx?: number;
                cy?: number;
                index?: number;
                payload?: ExerciseTrendPoint;
              }) => {
                const { cx, cy, index, payload } = props;
                if (cx == null || cy == null || payload?.topKg == null) {
                  return <g key={`kg-blank-${index}`} />;
                }
                if (payload.isLastWeek) {
                  return (
                    <g key={`kg-last-${index}`}>
                      <circle cx={cx} cy={cy} r={8.5} fill="var(--text-primary)" fillOpacity={0.18} />
                      <circle
                        cx={cx}
                        cy={cy}
                        r={4.5}
                        fill="var(--text-primary)"
                        stroke="var(--bg)"
                        strokeWidth={1.8}
                      />
                    </g>
                  );
                }
                return (
                  <circle
                    key={`kg-pt-${index}`}
                    cx={cx}
                    cy={cy}
                    r={3.5}
                    fill="var(--bg)"
                    stroke="var(--text-primary)"
                    strokeWidth={1.8}
                  />
                );
              }}
              activeDot={{ r: 5.5, fill: "var(--text-primary)", stroke: "var(--bg)", strokeWidth: 2 }}
            />

            <Line
              yAxisId="rpe"
              type="monotone"
              dataKey="topRpe"
              name="同組 RPE"
              stroke="var(--accent)"
              strokeWidth={2.2}
              strokeDasharray="5 4"
              connectNulls={false}
              isAnimationActive={false}
              dot={(props: {
                cx?: number;
                cy?: number;
                index?: number;
                payload?: ExerciseTrendPoint;
              }) => {
                const { cx, cy, index, payload } = props;
                if (cx == null || cy == null || payload?.topRpe == null) {
                  return <g key={`rpe-blank-${index}`} />;
                }
                if (payload.isLastWeek) {
                  const r = 5.8;
                  const outer = 9;
                  return (
                    <g key={`rpe-last-${index}`}>
                      <polygon
                        points={`${cx},${cy - outer} ${cx + outer},${cy} ${cx},${cy + outer} ${cx - outer},${cy}`}
                        fill="var(--accent)"
                        fillOpacity={0.2}
                      />
                      <polygon
                        points={`${cx},${cy - r} ${cx + r},${cy} ${cx},${cy + r} ${cx - r},${cy}`}
                        fill="var(--accent)"
                        stroke="var(--bg)"
                        strokeWidth={1.5}
                      />
                    </g>
                  );
                }
                const r = 4.4;
                return (
                  <polygon
                    key={`rpe-pt-${index}`}
                    points={`${cx},${cy - r} ${cx + r},${cy} ${cx},${cy + r} ${cx - r},${cy}`}
                    fill="var(--bg)"
                    stroke="var(--accent)"
                    strokeWidth={1.8}
                  />
                );
              }}
              activeDot={{ r: 5.5, fill: "var(--accent)", stroke: "var(--bg)", strokeWidth: 2 }}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/* ============================================================================
 * 4. 逐週總組數與總噸位比較柱狀圖（保留既有功能）
 * ========================================================================== */

function WeeklyBarLegend({
  lastWeekLabel,
  prevWeekLabel,
}: {
  lastWeekLabel: string;
  prevWeekLabel: string;
}) {
  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-3.5 gap-y-1 text-[11.5px] text-[var(--text-muted)]">
      <span className="inline-flex items-center gap-1.5 text-[var(--text-primary)]">
        <span className="inline-block h-2.5 w-2.5 rounded-[3px] bg-[var(--accent)]" aria-hidden="true" />
        <span>上週 {lastWeekLabel}</span>
      </span>
      <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
        <span
          className="inline-block h-2.5 w-2.5 rounded-[3px] border-[1.5px] border-[var(--text-primary)] bg-[var(--text-primary)]/20"
          aria-hidden="true"
        />
        <span>前一週 {prevWeekLabel}</span>
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span
          className="inline-block h-2.5 w-2.5 rounded-[3px] bg-[var(--text-muted)]/35"
          aria-hidden="true"
        />
        <span>其他週 · 未完成留白</span>
      </span>
    </div>
  );
}

interface BarTooltipProps {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: ExerciseTrendPoint }>;
  metric: "sets" | "tonnageKg";
}

function WeeklyBarTooltip({ active, payload, metric }: BarTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const pt = payload[0]?.payload;
  if (!pt) return null;
  const role = weekRoleTag(pt);
  const val = pt[metric];
  return (
    <div className="rounded-[12px] border border-[var(--rule-strong)] bg-[var(--surface-nav)] px-3 py-2 text-[12.5px] text-[var(--text-primary)] shadow-lg tabular-nums">
      <p className="font-mono text-[12px] font-semibold">
        {pt.label}
        {role ? `（${role}）` : ""}
      </p>
      {val === null ? (
        <p className="mt-1 text-[var(--text-muted)]">尚未完成</p>
      ) : metric === "sets" ? (
        <p className="mt-1">
          總組數：<span className="font-mono font-semibold">{val} 組</span>
        </p>
      ) : (
        <p className="mt-1">
          總噸位：<span className="font-mono font-semibold">{val.toLocaleString()} kg</span>
        </p>
      )}
    </div>
  );
}

interface CustomBarShapeProps {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  payload?: ExerciseTrendPoint;
}

function WeeklyVolumeBarChart({
  points,
  metric,
}: {
  points: ExerciseTrendPoint[];
  metric: "sets" | "tonnageKg";
}) {
  const hasAny = points.some((p) => p[metric] !== null);
  if (!hasAny) {
    return (
      <div className="mt-2.5 rounded-[14px] border border-dashed border-[var(--border-control-strong)] px-4 py-5 text-center text-[13px] text-[var(--text-muted)]">
        目前範圍內尚無可比較的{metric === "sets" ? "總組數" : "總噸位"}資料。
      </div>
    );
  }

  const pointByLabel = new Map(points.map((p) => [p.label, p]));
  const xInterval = points.length <= 12 ? 0 : "preserveStartEnd";

  return (
    <div className="mt-2 h-[138px] w-full min-w-0">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={points}
          margin={{ top: 18, right: 6, bottom: 2, left: metric === "sets" ? -16 : -6 }}
          barCategoryGap="24%"
        >
          <CartesianGrid stroke="var(--rule)" strokeOpacity={0.75} vertical={false} />
          <XAxis
            dataKey="label"
            interval={xInterval}
            tick={<WeekXAxisTick pointByLabel={pointByLabel} />}
            axisLine={false}
            tickLine={false}
            height={22}
          />
          <YAxis
            allowDecimals={false}
            tick={{ fontSize: 10.5, fill: "var(--text-muted)" }}
            axisLine={false}
            tickLine={false}
            width={metric === "sets" ? 36 : 44}
            domain={
              metric === "sets"
                ? [0, (max: number) => Math.max(4, Math.ceil(max + 1))]
                : [0, (max: number) => Math.ceil(max * 1.18)]
            }
            tickFormatter={(v: number) => (metric === "tonnageKg" ? fmtCompactTonnage(v) : String(v))}
          />
          <Tooltip
            cursor={{ fill: "var(--rule)", fillOpacity: 0.35 }}
            content={<WeeklyBarTooltip metric={metric} />}
          />
          <Bar
            dataKey={metric}
            isAnimationActive={false}
            maxBarSize={24}
            shape={(props: CustomBarShapeProps) => {
              const { x, y, width, height, payload } = props;
              if (
                x == null ||
                y == null ||
                width == null ||
                height == null ||
                height <= 0 ||
                !payload ||
                payload[metric] == null
              ) {
                return <g />;
              }
              const val = payload[metric] as number;
              const cx = x + width / 2;

              if (payload.isLastWeek) {
                return (
                  <g>
                    <rect
                      x={x}
                      y={y}
                      width={width}
                      height={height}
                      rx={3.5}
                      fill="var(--accent)"
                    />
                    <text
                      x={cx}
                      y={y - 5}
                      textAnchor="middle"
                      fontSize={10.5}
                      fontWeight={700}
                      fill="var(--accent)"
                      fontFamily="var(--font-mono)"
                    >
                      {metric === "tonnageKg" ? fmtCompactTonnage(val) : val}
                    </text>
                  </g>
                );
              }

              if (payload.isPrevWeek) {
                return (
                  <g>
                    <rect
                      x={x + 0.75}
                      y={y + 0.75}
                      width={Math.max(1, width - 1.5)}
                      height={Math.max(1, height - 1.5)}
                      rx={3}
                      fill="var(--text-primary)"
                      fillOpacity={0.22}
                      stroke="var(--text-primary)"
                      strokeWidth={1.5}
                    />
                    {metric === "sets" && (
                      <text
                        x={cx}
                        y={y - 5}
                        textAnchor="middle"
                        fontSize={10}
                        fontWeight={600}
                        fill="var(--text-primary)"
                        fontFamily="var(--font-mono)"
                      >
                        {val}
                      </text>
                    )}
                  </g>
                );
              }

              return (
                <rect
                  x={x}
                  y={y}
                  width={width}
                  height={height}
                  rx={3}
                  fill="var(--text-muted)"
                  fillOpacity={0.35}
                />
              );
            }}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
