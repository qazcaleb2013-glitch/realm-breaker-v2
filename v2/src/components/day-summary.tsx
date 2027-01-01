"use client";

import { useState } from "react";
import { ErrorList } from "@/components/shell";
import { api, ApiError, useRemote } from "@/lib/client";
import { haptic } from "@/lib/haptics";
import { RPE_SCALE_VALUES, rpeDefinition, validateSessionMinutes, validateSessionRpe } from "@/lib/input-validation";
import { sendOrQueue } from "@/lib/outbox";
import type { DaySummary } from "@/lib/day-summary";

const FEEL_OPTIONS = [
  { value: 1, label: "極累" },
  { value: 2, label: "偏累" },
  { value: 3, label: "普通" },
  { value: 4, label: "紮實" },
  { value: 5, label: "爆棚" },
] as const;

const DURATION_PRESETS = [45, 60, 75, 90, 120] as const;

export interface DayCompletionInitial {
  label?: string;
  sessionRpe?: number | null;
  sessionMinutes?: number | null;
  feeling?: number | null;
  measuredMinutes?: number | null;
  minutesHasBreak?: boolean;
  minutesCapped?: boolean;
}

/**
 * 按「完成課表」時彈出的完課確認與當日總結視窗（RB-16 混合方向）：
 * - 單次 RPE（0 或 4 至 10，級距 0.5，共 14 顆大圓角鍵）為必填，未選擇時不可完成課表；
 * - 0 代表低於 4 的非常輕鬆體感（sRPE 記為 0 AU）；
 * - 歷史資料若已有 0.5 至 3.5 的舊單次 RPE，讀取與顯示不報錯，修改送出時改選 0 或 4 至 10；
 * - 訓練時長（1 至 600 分鐘）優先自動帶入已存值或首組至末組實測分鐘數。
 */
export function DaySummaryOverlay({
  dayId,
  mode = "complete",
  initial,
  onClose,
  onCompleted,
  onOpenShareCard,
}: {
  dayId: string;
  mode?: "complete" | "edit";
  initial?: DayCompletionInitial;
  onClose: () => void;
  onCompleted?: (result: { queued: boolean }) => void;
  onOpenShareCard?: () => void;
}) {
  const { data } = useRemote(
    () => api<{ summary: DaySummary }>(`/api/student/day-summary?dayId=${encodeURIComponent(dayId)}`),
    dayId,
  );
  const s = data?.summary;

  const measuredMinutes = s !== undefined ? s.minutes : (initial?.measuredMinutes ?? null);
  const minutesHasBreak = s !== undefined ? s.minutesHasBreak : (initial?.minutesHasBreak ?? false);
  const minutesCapped = s !== undefined ? s.minutesCapped : (initial?.minutesCapped ?? false);

  const savedMinutes = s?.sessionMinutes ?? initial?.sessionMinutes ?? null;
  const validMeasured =
    !minutesCapped && measuredMinutes !== null && measuredMinutes >= 5 ? measuredMinutes : null;
  const defaultMinutes =
    savedMinutes !== null && savedMinutes > 0
      ? String(savedMinutes)
      : validMeasured !== null
        ? String(validMeasured)
        : "";
  const isAutoPrefilled = (savedMinutes === null || savedMinutes <= 0) && validMeasured !== null;

  const [srpeDraft, setSrpeDraft] = useState<number | null>(null);
  const [minsDraft, setMinsDraft] = useState<string | null>(null);
  const [feelingDraft, setFeelingDraft] = useState<number | "cleared" | null>(null);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [submitError, setSubmitError] = useState("");

  const effectiveSrpe = srpeDraft !== null ? srpeDraft : (s?.sessionRpe ?? initial?.sessionRpe ?? null);
  const effectiveMins = minsDraft ?? defaultMinutes;
  const effectiveFeeling =
    feelingDraft === "cleared"
      ? null
      : feelingDraft !== null
        ? feelingDraft
        : (s?.feeling ?? initial?.feeling ?? null);

  const rpeError = validateSessionRpe(effectiveSrpe);
  const minsError = validateSessionMinutes(effectiveMins);
  const showRpeError = tried && Boolean(rpeError);
  const showMinsError = (tried || (minsDraft !== null && minsDraft.trim() !== "")) && Boolean(minsError);

  const diff =
    s && s.prevVolumeKg
      ? Math.round(((s.volumeKg - s.prevVolumeKg) / s.prevVolumeKg) * 100)
      : null;
  const titleLabel = s?.label ?? initial?.label ?? "";
  const liveSrpeAu =
    effectiveSrpe !== null && !rpeError && !minsError && effectiveMins.trim() !== "" && Number(effectiveMins) > 0
      ? Math.round(effectiveSrpe * Math.round(Number(effectiveMins)))
      : null;
  const compactDef =
    effectiveSrpe !== null && (effectiveSrpe === 0 || (effectiveSrpe >= 4 && effectiveSrpe <= 10))
      ? rpeDefinition(effectiveSrpe)?.split("\n")[0]
      : undefined;

  async function handleConfirm() {
    setTried(true);
    setSubmitError("");
    if (rpeError || minsError || effectiveSrpe === null) return;
    const sessionMinutes = Math.round(Number(effectiveMins));
    setBusy(true);
    try {
      if (mode === "complete") {
        const r = await sendOrQueue({
          key: `day-status:${dayId}`,
          method: "POST",
          url: "/api/student/day-status",
          body: {
            dayId,
            action: "complete",
            sessionRpe: effectiveSrpe,
            sessionMinutes,
            ...(effectiveFeeling !== null ? { feeling: effectiveFeeling } : {}),
          },
        });
        haptic("success");
        if (onCompleted) onCompleted({ queued: r.queued });
        else onClose();
      } else {
        const r = await sendOrQueue({
          key: `day-summary:${dayId}:edit`,
          method: "PUT",
          url: "/api/student/day-summary",
          body: {
            dayId,
            sessionRpe: effectiveSrpe,
            sessionMinutes,
            ...(effectiveFeeling !== null ? { feeling: effectiveFeeling } : {}),
          },
        });
        haptic("success");
        if (onCompleted) onCompleted({ queued: r.queued });
        else onClose();
      }
    } catch (e) {
      setSubmitError(e instanceof ApiError ? e.message : "儲存失敗，請再按一次。");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-2.5 pb-[calc(10px+var(--rb-safe-bottom))] backdrop-blur-[2px] sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="complete-day-title"
    >
      <div className="pop-in max-h-[94dvh] w-full max-w-md overflow-y-auto rounded-[22px] border border-[var(--rule-strong)] bg-[var(--surface-nav)] px-5 pb-[calc(20px+var(--rb-safe-bottom))] pt-3.5 shadow-2xl scroll-pb-[calc(24px+var(--rb-safe-bottom))]">
        <div className="mx-auto mb-3 h-1 w-9 rounded-full bg-[var(--rule-strong)]" aria-hidden="true" />

        {/* 標題列 */}
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-[var(--rule)]">
          <div>
            <p className="rb-kicker">{mode === "complete" ? "SESSION COMPLETE" : "SESSION SUMMARY"}</p>
            <h2 id="complete-day-title" className="mt-0.5 text-xl font-semibold leading-tight text-[var(--text-primary)]">
              {mode === "complete"
                ? `${titleLabel ? `${titleLabel} · ` : ""}完成課表`
                : `${titleLabel ? `${titleLabel} · ` : ""}課後紀錄`}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉視窗"
            className="rb-touch-btn h-11 w-11 shrink-0 text-sm"
          >
            ✕
          </button>
        </div>

        {/* 本日精簡 3 格摘要（1px 垂直細線分隔，零卡片套卡片） */}
        {s && (
          <div className="grid grid-cols-3 divide-x divide-[var(--rule)] border-b border-[var(--rule)] py-3 tabular-nums">
            <div className="pr-2 text-center">
              <p className="text-[11px] text-[var(--text-muted)]">正式組數</p>
              <p className="mt-1 font-mono text-base font-medium text-[var(--text-primary)]">{s.workingSets} 組</p>
            </div>
            <div className="px-2 text-center">
              <p className="text-[11px] text-[var(--text-muted)]">總訓練噸位</p>
              <p className="mt-1 font-mono text-base font-medium text-[var(--text-primary)]">
                {s.volumeKg.toLocaleString()}
                <span className="ml-0.5 text-[11px] text-[var(--text-muted)]">kg</span>
                {diff !== null && (
                  <span className="ml-1 text-[11px] text-[var(--text-secondary)]">
                    {diff >= 0 ? `+${diff}%` : `${diff}%`}
                  </span>
                )}
              </p>
            </div>
            <div className="pl-2 text-center">
              <p className="text-[11px] text-[var(--text-muted)]">平均組 RPE</p>
              <p className="mt-1 font-mono text-base font-medium text-[var(--text-primary)]">
                {s.avgRpe === null ? "未記錄" : String(s.avgRpe)}
              </p>
            </div>
          </div>
        )}
        {s && s.records.length > 0 && (
          <p className="border-b border-[var(--rule)] py-2 text-xs font-medium text-[var(--accent)]">
            新紀錄：{s.records.map((r) => `${r.exercise} ${r.loadKg}×${r.reps}`).join("、")}
          </p>
        )}

        {/* 1. 必填：單次 RPE（0 或 4 至 10，級距 0.5，7×2 對稱大圓角鍵） */}
        <div className="space-y-2.5 border-b border-[var(--rule)] py-4">
          <div className="flex items-baseline justify-between gap-2">
            <p className="text-xs font-semibold text-[var(--text-primary)]">單次 RPE（整堂課疲勞度）</p>
            <span className="font-mono text-[11px] font-medium text-[var(--accent)]">必填 · 0 或 4 至 10</span>
          </div>
          <div className="grid grid-cols-7 gap-1.5" role="radiogroup" aria-label="單次 RPE 0 或 4 至 10">
            {RPE_SCALE_VALUES.map((n) => {
              const on = effectiveSrpe === n;
              return (
                <button
                  key={n}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  aria-label={n === 0 ? "單次 RPE 0（低於 4 / 極輕鬆）" : `單次 RPE ${n}`}
                  onClick={() => setSrpeDraft(n)}
                  className={`flex h-11 items-center justify-center rounded-[12px] border font-mono text-[13px] tabular-nums transition ${
                    on
                      ? "border-transparent bg-[var(--rpe-selected-bg)] font-bold text-[var(--rpe-selected-text)]"
                      : "border-[var(--border-control)] bg-[var(--surface-control)] font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-control-hover)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {n === 0 ? (
                    <span className="flex flex-col items-center leading-none">
                      <span>0</span>
                      <span className={`mt-0.5 text-[9px] font-medium ${on ? "opacity-75" : "text-[var(--text-muted)]"}`}>
                        &lt;4
                      </span>
                    </span>
                  ) : (
                    n
                  )}
                </button>
              );
            })}
          </div>
          {compactDef && (
            <p className="text-xs text-[var(--text-secondary)]">
              <span className="font-mono font-semibold text-[var(--text-primary)]">RPE {effectiveSrpe}</span>
              <span className="mx-1.5 text-[var(--text-dim)]">·</span>
              <span>{compactDef}</span>
            </p>
          )}
          {effectiveSrpe !== null && effectiveSrpe > 0 && effectiveSrpe < 4 && (
            <p className="text-xs text-[var(--accent)]">
              歷史紀錄為 RPE {effectiveSrpe}，更新時請改選 0 或 4 至 10 的數值。
            </p>
          )}
          {showRpeError && (
            <p className="text-xs font-medium text-[var(--accent)]" role="alert">
              {rpeError}
            </p>
          )}
        </div>

        {/* 2. 必填：訓練時長（分鐘）+ 即時 sRPE 計算 */}
        <div className="space-y-2.5 border-b border-[var(--rule)] py-4">
          <div className="flex items-baseline justify-between gap-2">
            <label htmlFor={`session-mins-${dayId}`} className="text-xs font-semibold text-[var(--text-primary)]">
              訓練時長（分鐘）
            </label>
            {liveSrpeAu !== null ? (
              <span className="font-mono text-xs font-medium text-[var(--text-primary)]">
                sRPE {liveSrpeAu} AU
              </span>
            ) : (
              <span className="font-mono text-[11px] text-[var(--text-muted)]">必填</span>
            )}
          </div>
          <div className="flex items-center gap-3">
            <input
              id={`session-mins-${dayId}`}
              inputMode="numeric"
              placeholder="75"
              value={effectiveMins}
              onChange={(e) => setMinsDraft(e.target.value)}
              aria-invalid={showMinsError}
              className={`h-11 w-24 rounded-[12px] border bg-[var(--surface-input)] px-3 text-center font-mono text-lg font-medium tabular-nums text-[var(--text-primary)] outline-none ${
                showMinsError ? "border-[var(--accent)]" : "border-[var(--border-control-strong)]"
              }`}
            />
            <span className="min-w-0 flex-1 text-xs leading-snug text-[var(--text-muted)]">
              {minsDraft === null && isAutoPrefilled
                ? `分鐘（依首末組自動帶入${minutesHasBreak ? "，已排除中斷" : ""}）`
                : "分鐘（1 至 600，與單次 RPE 計算負荷）"}
            </span>
          </div>
          <div className="grid grid-cols-5 gap-1.5" role="group" aria-label="常用訓練時長快選">
            {DURATION_PRESETS.map((preset) => {
              const active = Number(effectiveMins) === preset && effectiveMins.trim() !== "";
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setMinsDraft(String(preset))}
                  className={`h-10 rounded-[12px] border font-mono text-xs font-medium tabular-nums transition ${
                    active
                      ? "border-transparent bg-[var(--rpe-selected-bg)] font-semibold text-[var(--rpe-selected-text)]"
                      : "border-[var(--border-control)] bg-[var(--surface-control)] text-[var(--text-secondary)] hover:bg-[var(--surface-control-hover)]"
                  }`}
                >
                  {preset}分
                </button>
              );
            })}
          </div>
          {showMinsError && (
            <p className="text-xs font-medium text-[var(--accent)]" role="alert">
              {minsError}
            </p>
          )}
        </div>

        {/* 3. 選填：課後整體感覺 */}
        <div className="space-y-2 py-4">
          <div className="flex items-baseline justify-between">
            <p className="text-xs font-semibold text-[var(--text-primary)]">今日整體感覺（選填）</p>
            <span className="text-[11px] text-[var(--text-muted)]">再點可取消</span>
          </div>
          <div className="grid grid-cols-5 gap-1.5" role="radiogroup" aria-label="今日整體感覺">
            {FEEL_OPTIONS.map((opt) => {
              const active = effectiveFeeling === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setFeelingDraft(active ? "cleared" : opt.value)}
                  className={`h-10 rounded-[12px] border text-xs font-medium transition ${
                    active
                      ? "border-transparent bg-[var(--rpe-selected-bg)] font-semibold text-[var(--rpe-selected-text)]"
                      : "border-[var(--border-control)] bg-[var(--surface-control)] text-[var(--text-secondary)] hover:bg-[var(--surface-control-hover)]"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {submitError && (
          <div className="pb-3">
            <ErrorList message={submitError} />
          </div>
        )}

        {/* 主送出列 */}
        <div className="flex gap-2.5 pt-1">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="rb-touch-btn h-[54px] w-24 shrink-0 rounded-[16px] text-sm font-medium disabled:opacity-50"
          >
            {mode === "complete" ? "取消" : "關閉"}
          </button>
          <button
            type="button"
            onClick={() => void handleConfirm()}
            disabled={busy}
            className="btn-primary flex h-[54px] flex-1 items-center justify-center rounded-[16px] text-[15.5px] font-semibold disabled:opacity-50"
          >
            {busy
              ? "儲存中…"
              : mode === "complete"
                ? "確認完成課表"
                : "儲存課後紀錄"}
          </button>
        </div>

        {mode === "edit" && onOpenShareCard && (
          <button
            type="button"
            onClick={onOpenShareCard}
            className="rb-touch-btn mt-2.5 h-12 w-full rounded-[14px] text-sm font-medium text-[var(--text-primary)]"
          >
            產生打卡圖
          </button>
        )}
      </div>
    </div>
  );
}
