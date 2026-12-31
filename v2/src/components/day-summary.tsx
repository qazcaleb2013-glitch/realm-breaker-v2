"use client";

import { useState } from "react";
import { Btn, ErrorList } from "@/components/shell";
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
 * 按「完成課表」時彈出的完課確認與當日總結視窗（對照 mockup 10-student-complete-modal.html）：
 * - 單次 RPE（0 或 4 至 10，級距 0.5）為必填，未選擇時不可完成課表；
 * - 0 代表低於 4 的非常輕鬆體感（sRPE 記為 0 AU）；
 * - 歷史資料若已有 0.5 至 3.5 的舊單次 RPE，讀取與顯示不報錯，修改送出時改選 0 或 4 至 10；
 * - 訓練時長（1 至 600 分鐘）優先自動帶入已存值或首組至末組實測分鐘數（>= 5 分鐘且未封頂）；
 * - 瘦身版面確保在 390x844 手機視窗內一屏完成選擇與送出，不需捲動才能按主按鈕。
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
      className="fixed inset-0 z-40 flex items-end justify-center bg-black/70 p-2.5 backdrop-blur-[2px] sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="complete-day-title"
    >
      <div className="max-h-[94dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-line bg-card p-3.5 shadow-2xl">
        <div className="mx-auto mb-2 h-1 w-9 rounded-full bg-line" aria-hidden="true" />

        {/* 標題列 */}
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="rb-kicker">{mode === "complete" ? "SESSION COMPLETE" : "SESSION SUMMARY"}</p>
            <h2 id="complete-day-title" className="text-lg font-extrabold leading-tight">
              {mode === "complete"
                ? `${titleLabel ? `${titleLabel}・` : ""}完成課表`
                : `${titleLabel ? `${titleLabel}・` : ""}課後紀錄`}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉視窗"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-bg text-sm text-muted hover:text-ink"
          >
            ✕
          </button>
        </div>

        {/* 本日精簡 3 格摘要 */}
        {s && (
          <div className="mt-2.5 grid grid-cols-3 gap-1.5 tabular-nums">
            <div className="rounded-lg border border-line bg-bg px-2 py-1.5 text-center">
              <p className="text-[10px] font-semibold text-muted">正式組數</p>
              <p className="mt-0.5 text-sm font-extrabold text-ok">{s.workingSets} 組</p>
            </div>
            <div className="rounded-lg border border-line bg-bg px-2 py-1.5 text-center">
              <p className="text-[10px] font-semibold text-muted">總訓練噸位</p>
              <p className="mt-0.5 text-sm font-extrabold text-ink">
                {s.volumeKg.toLocaleString()} kg
                {diff !== null && (
                  <span className={`ml-1 text-[10px] font-bold ${diff >= 0 ? "text-ok" : "text-muted"}`}>
                    {diff >= 0 ? `+${diff}%` : `${diff}%`}
                  </span>
                )}
              </p>
            </div>
            <div className="rounded-lg border border-line bg-bg px-2 py-1.5 text-center">
              <p className="text-[10px] font-semibold text-muted">平均組 RPE</p>
              <p className="mt-0.5 text-sm font-extrabold text-ink">
                {s.avgRpe === null ? "未記錄" : String(s.avgRpe)}
              </p>
            </div>
          </div>
        )}
        {s && s.records.length > 0 && (
          <p className="mt-1.5 truncate rounded-lg border border-brand/35 bg-brand-soft px-2.5 py-1 text-[11px] font-bold text-brand">
            新紀錄：{s.records.map((r) => `${r.exercise} ${r.loadKg}×${r.reps}`).join("、")}
          </p>
        )}

        {/* 1. 必填：單次 RPE（0 或 4 至 10，級距 0.5） */}
        <div className="mt-2.5 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-extrabold text-ink">單次 RPE（整堂課疲勞度）</p>
            <span className="rounded-full border border-[#ef4444]/45 bg-[#ef4444]/15 px-2 py-0.5 text-[10px] font-bold text-danger">
              必填 0 或 4 至 10
            </span>
          </div>
          <div className="grid grid-cols-5 gap-1.5" role="radiogroup" aria-label="單次 RPE 0 或 4 至 10">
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
                  className={`min-h-9 rounded-lg border text-sm font-extrabold tabular-nums transition ${
                    on
                      ? "btn-primary border-transparent"
                      : "border-line bg-bg text-ink hover:border-brand/60"
                  }`}
                >
                  {n === 0 ? (
                    <span className="flex flex-col items-center leading-none">
                      <span>0</span>
                      <span className={`mt-0.5 text-[9px] font-semibold ${on ? "opacity-85" : "text-muted"}`}>&lt;4</span>
                    </span>
                  ) : (
                    n
                  )}
                </button>
              );
            })}
          </div>
          {compactDef && (
            <p className="truncate rounded-md border border-line bg-sub px-2.5 py-1 text-[11px] text-ink">
              <span className="font-bold text-brand">RPE {effectiveSrpe}</span>：{compactDef}
            </p>
          )}
          {effectiveSrpe !== null && effectiveSrpe > 0 && effectiveSrpe < 4 && (
            <p className="rounded-md border border-warn/40 bg-warn/15 px-2.5 py-1 text-[11px] text-warn">
              歷史紀錄為 RPE {effectiveSrpe}，更新時請改選 0 或 4 至 10 的數值。
            </p>
          )}
          {showRpeError && (
            <p className="text-xs font-semibold text-danger" role="alert">
              {rpeError}
            </p>
          )}
        </div>

        {/* 2. 必填：訓練時長（分鐘）+ 即時 sRPE 計算 */}
        <div className="mt-2.5 rounded-xl border border-line bg-bg p-2.5">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor={`session-mins-${dayId}`} className="text-xs font-extrabold text-ink">
              訓練時長（分鐘）
            </label>
            {liveSrpeAu !== null ? (
              <span className="rounded-full border border-ok/35 bg-ok/15 px-2 py-0.5 font-mono text-[10px] font-bold text-ok">
                sRPE {liveSrpeAu} AU
              </span>
            ) : (
              <span className="rounded-full border border-brand/35 bg-brand-soft px-2 py-0.5 text-[10px] font-bold text-brand">
                必填
              </span>
            )}
          </div>
          <div className="mt-1.5 flex items-center gap-2">
            <input
              id={`session-mins-${dayId}`}
              inputMode="numeric"
              placeholder="75"
              value={effectiveMins}
              onChange={(e) => setMinsDraft(e.target.value)}
              aria-invalid={showMinsError}
              className={`h-9 w-20 rounded-lg border bg-sub px-2 text-center text-lg font-extrabold tabular-nums text-ink outline-none ${
                showMinsError ? "border-[#ef4444]" : "border-line focus:border-brand"
              }`}
            />
            <span className="min-w-0 flex-1 text-[11px] leading-tight text-muted">
              {minsDraft === null && isAutoPrefilled
                ? `分鐘（已依首末組自動帶入${minutesHasBreak ? "，已排除中斷" : ""}）`
                : "分鐘（1 至 600，與單次 RPE 計算負荷）"}
            </span>
          </div>
          <div className="mt-2 grid grid-cols-5 gap-1.5" role="group" aria-label="常用訓練時長快選">
            {DURATION_PRESETS.map((preset) => {
              const active = Number(effectiveMins) === preset && effectiveMins.trim() !== "";
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setMinsDraft(String(preset))}
                  className={`h-8 rounded-lg border text-xs font-bold tabular-nums ${
                    active
                      ? "border-brand/50 bg-brand-soft text-brand"
                      : "border-line bg-sub text-muted hover:border-brand/50 hover:text-ink"
                  }`}
                >
                  {preset} 分
                </button>
              );
            })}
          </div>
          {showMinsError && (
            <p className="mt-1.5 text-xs font-semibold text-danger" role="alert">
              {minsError}
            </p>
          )}
        </div>

        {/* 3. 選填：課後整體感覺（簡潔 5 格文字分段，取代黃臉 Emoji） */}
        <div className="mt-2.5 space-y-1.5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold text-ink">今日整體感覺（選填）</p>
            <span className="text-[10px] text-muted">點一下選取，再點取消</span>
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
                  className={`h-8 rounded-lg border text-xs font-bold transition ${
                    active
                      ? "border-ok/45 bg-ok/15 text-ok"
                      : "border-line bg-bg text-muted hover:border-brand/40 hover:text-ink"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {mode === "complete" && (
          <p className="mt-2.5 rounded-lg border border-ok/35 bg-ok/10 px-2.5 py-1.5 text-[11px] font-semibold text-ok">
            ✓ 送出後即正式完成今日課表，本週全部課表完成時會自動為教練產生週報。
          </p>
        )}

        {submitError && (
          <div className="mt-2">
            <ErrorList message={submitError} />
          </div>
        )}

        {/* 主送出列：常駐在 390x844 視窗內 */}
        <div className="mt-3 flex gap-2">
          <Btn
            type="button"
            variant="ghost"
            onClick={onClose}
            disabled={busy}
            className="min-h-11 w-24 shrink-0 text-sm"
          >
            {mode === "complete" ? "取消" : "關閉"}
          </Btn>
          <Btn
            type="button"
            onClick={() => void handleConfirm()}
            disabled={busy}
            className="min-h-11 flex-1 text-base font-extrabold"
          >
            {busy
              ? "儲存中…"
              : mode === "complete"
                ? "確認完成課表"
                : "儲存課後紀錄"}
          </Btn>
        </div>
        {mode === "edit" && onOpenShareCard && (
          <button
            type="button"
            onClick={onOpenShareCard}
            className="mt-2 flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-brand/45 bg-brand-soft px-3 text-sm font-extrabold text-brand hover:bg-brand/20"
          >
            <span>產生打卡圖</span>
          </button>
        )}
      </div>
    </div>
  );
}
