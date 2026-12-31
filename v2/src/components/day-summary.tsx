"use client";

import { useState } from "react";
import { Btn, ErrorList } from "@/components/shell";
import { api, ApiError, useRemote } from "@/lib/client";
import { haptic } from "@/lib/haptics";
import { RPE_SCALE_VALUES, rpeDefinition, validateSessionMinutes, validateSessionRpe } from "@/lib/input-validation";
import { sendOrQueue } from "@/lib/outbox";
import type { DaySummary } from "@/lib/day-summary";

function minutesLabel(minutes: number | null, hasBreak: boolean, capped: boolean): string {
  if (minutes === null) return "未記錄";
  if (capped) return "600+ 分（含中斷）";
  return `${minutes} 分${hasBreak ? "（含中斷）" : ""}`;
}

const FEELINGS = ["😫", "😐", "🙂", "💪", "🔥"];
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
 * 按「完成課表」時彈出的完課確認與當日總結視窗：
 * - 單次 RPE（0 或 4 至 10，級距 0.5）為必填，未選擇時不可完成課表；
 * - 0 代表低於 4 的非常輕鬆體感（sRPE 記為 0 AU）；
 * - 歷史資料若已有 0.5 至 3.5 的舊單次 RPE，讀取與顯示不報錯，修改送出時改選 0 或 4 至 10；
 * - 訓練時長（1 至 600 分鐘）優先自動帶入已存值或首組至末組實測分鐘數（>= 5 分鐘且未封頂），無實測值時由學員輸入或點選；
 * - 課後主觀感覺（1 至 5）維持選填。
 */
export function DaySummaryOverlay({
  dayId,
  mode = "complete",
  initial,
  onClose,
  onCompleted,
}: {
  dayId: string;
  mode?: "complete" | "edit";
  initial?: DayCompletionInitial;
  onClose: () => void;
  onCompleted?: (result: { queued: boolean }) => void;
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
  const [feelingDraft, setFeelingDraft] = useState<number | null>(null);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [submitError, setSubmitError] = useState("");

  const effectiveSrpe = srpeDraft ?? s?.sessionRpe ?? initial?.sessionRpe ?? null;
  const effectiveMins = minsDraft ?? defaultMinutes;
  const effectiveFeeling = feelingDraft ?? s?.feeling ?? initial?.feeling ?? null;

  const rpeError = validateSessionRpe(effectiveSrpe);
  const minsError = validateSessionMinutes(effectiveMins);
  const showRpeError = tried && Boolean(rpeError);
  const showMinsError = (tried || (minsDraft !== null && minsDraft.trim() !== "")) && Boolean(minsError);

  const diff =
    s && s.prevVolumeKg
      ? Math.round(((s.volumeKg - s.prevVolumeKg) / s.prevVolumeKg) * 100)
      : null;
  const titleLabel = s?.label ?? initial?.label ?? "";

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
      className="fixed inset-0 z-40 flex items-end justify-center bg-black/65 p-3 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="complete-day-title"
    >
      <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-line bg-bg p-4 shadow-2xl">
        <div className="flex items-center justify-between gap-2">
          <h2 id="complete-day-title" className="text-xl font-bold">
            {mode === "complete"
              ? `${titleLabel ? `${titleLabel} · ` : ""}完成課表`
              : `${titleLabel ? `${titleLabel} · ` : ""}課後紀錄`}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉視窗"
            className="flex h-9 w-9 items-center justify-center rounded-full text-muted hover:text-ink"
          >
            ✕
          </button>
        </div>
        <p className="mt-1 text-xs text-muted">
          {mode === "complete"
            ? "請選擇今天整堂課的單次 RPE 並確認訓練時長，送出後即正式完成今日課表。"
            : "可隨時更新本堂課的單次 RPE、訓練時長與課後感覺。"}
        </p>

        {/* 1. 必填：單次 RPE（0 或 4 至 10，級距 0.5） */}
        <div className="mt-3 rounded-xl border border-line bg-card p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-bold">單次 RPE（整堂課疲勞度）</p>
            <span className="rounded-full border border-[#ef4444]/45 bg-[#ef4444]/15 px-2.5 py-0.5 text-[11px] font-bold text-danger">
              必填 0 或 4 至 10
            </span>
          </div>
          <p className="mt-0.5 text-xs text-muted">0 為低於 4 / 極輕鬆，4 至 10 級距 0.5（10 為極限竭盡全力）</p>
          <div className="mt-2.5 grid grid-cols-5 gap-1.5" role="radiogroup" aria-label="單次 RPE 0 或 4 至 10">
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
                  className={`min-h-11 rounded-lg border text-sm font-extrabold tabular-nums transition ${
                    on
                      ? "btn-primary border-transparent text-white"
                      : "border-line bg-bg text-ink hover:border-brand/60"
                  }`}
                >
                  {n === 0 ? (
                    <span className="flex flex-col items-center leading-tight">
                      <span>0</span>
                      <span className={`text-[9px] font-semibold ${on ? "opacity-85" : "text-muted"}`}>&lt;4</span>
                    </span>
                  ) : (
                    n
                  )}
                </button>
              );
            })}
          </div>
          {effectiveSrpe !== null && (effectiveSrpe === 0 || (effectiveSrpe >= 4 && effectiveSrpe <= 10)) && (
            <p className="mt-2 whitespace-pre-line rounded-lg border border-line bg-sub px-2.5 py-1.5 text-xs leading-5 text-ink">
              <span className="font-bold text-brand">RPE {effectiveSrpe}</span>：{rpeDefinition(effectiveSrpe)}
            </p>
          )}
          {effectiveSrpe !== null && effectiveSrpe > 0 && effectiveSrpe < 4 && (
            <p className="mt-2 rounded-lg border border-warn/40 bg-warn/15 px-2.5 py-1.5 text-xs text-warn">
              歷史紀錄為 RPE {effectiveSrpe}，更新時請改選 0 或 4 至 10 的數值。
            </p>
          )}
          {showRpeError && (
            <p className="mt-2 text-xs font-semibold text-danger" role="alert">
              {rpeError}
            </p>
          )}
        </div>

        {/* 2. 訓練時長（分鐘，自動帶入組間實測時長） */}
        <div className="mt-3 rounded-xl border border-line bg-card p-3">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor={`session-mins-${dayId}`} className="text-sm font-bold">
              訓練時長（分鐘）
            </label>
            <span className="rounded bg-brand/20 px-2 py-0.5 text-[11px] font-bold text-brand">
              必填
            </span>
          </div>
          <p className="mt-0.5 text-xs text-muted">
            {minsDraft === null && isAutoPrefilled
              ? `已依首組至末組時間自動帶入 ${validMeasured} 分鐘${minutesHasBreak ? "（已排除超過 15 分鐘的中斷）" : ""}，可自行修改`
              : validMeasured === null
                ? "無法由組間時間自動推算（如課後一次補登或組數不足），請點選或輸入實際分鐘數"
                : "1 至 600 分鐘，與單次 RPE 相乘計算當日訓練負荷"}
          </p>
          <div className="mt-2 flex items-center gap-2">
            <input
              id={`session-mins-${dayId}`}
              inputMode="numeric"
              placeholder="例如 75"
              value={effectiveMins}
              onChange={(e) => setMinsDraft(e.target.value)}
              aria-invalid={showMinsError}
              className={`min-h-11 w-28 rounded-lg border bg-bg px-3 text-center text-lg font-extrabold tabular-nums text-ink outline-none ${
                showMinsError ? "border-[#ff4d4f]" : "border-line focus:border-brand"
              }`}
            />
            <span className="text-sm text-muted">分鐘</span>
            {effectiveSrpe !== null && !minsError && Number(effectiveMins) > 0 && (
              <span className="ml-auto font-mono text-xs font-bold text-brand">
                sRPE {Math.round(effectiveSrpe * Math.round(Number(effectiveMins)))} AU
              </span>
            )}
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="常用訓練時長快選">
            {DURATION_PRESETS.map((preset) => {
              const active = Number(effectiveMins) === preset && effectiveMins.trim() !== "";
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setMinsDraft(String(preset))}
                  className={`min-h-9 rounded-full border px-3 text-xs font-bold tabular-nums ${
                    active
                      ? "border-brand bg-brand-soft text-brand"
                      : "border-line bg-bg text-muted hover:border-brand/60 hover:text-ink"
                  }`}
                >
                  {preset} 分
                </button>
              );
            })}
          </div>
          {showMinsError && (
            <p className="mt-2 text-xs font-semibold text-[#ff6b6b]" role="alert">
              {minsError}
            </p>
          )}
        </div>

        {/* 3. 選填：課後整體感覺 */}
        <div className="mt-3 rounded-xl border border-line bg-card p-3">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-muted">今天訓練感覺如何？（選填，教練會看到）</p>
            {effectiveFeeling !== null && (
              <button
                type="button"
                onClick={() => setFeelingDraft(effectiveFeeling)}
                className="text-[11px] text-muted"
              >
                已選 {FEELINGS[effectiveFeeling - 1]}
              </button>
            )}
          </div>
          <div className="mt-2 flex justify-between">
            {FEELINGS.map((f, i) => (
              <button
                key={f}
                type="button"
                onClick={() => setFeelingDraft(i + 1)}
                aria-label={`感覺 ${i + 1}`}
                className={`rounded-full p-1.5 text-3xl transition ${
                  effectiveFeeling === i + 1
                    ? "scale-110 bg-brand-soft ring-2 ring-brand"
                    : effectiveFeeling
                      ? "opacity-45"
                      : ""
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>

        {/* 4. 當日訓練數據摘要 */}
        {s && (
          <div className="mt-3 rounded-xl border border-line bg-card p-3">
            <p className="text-xs text-muted">本日訓練摘要（正式組）</p>
            <div className="mt-1 flex items-baseline justify-between gap-2">
              <p className="text-2xl font-extrabold">{s.volumeKg.toLocaleString()} kg</p>
              {diff !== null && (
                <p className={`text-xs ${diff >= 0 ? "text-ok" : "text-muted"}`}>
                  {diff >= 0 ? "▲" : "▼"} 比上週同日{diff >= 0 ? "多" : "少"} {Math.abs(diff)}%
                </p>
              )}
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2 text-sm">
              <Tile label="正式組" value={`${s.workingSets} 組`} />
              <Tile label="平均組 RPE" value={s.avgRpe === null ? "未記錄" : String(s.avgRpe)} />
              <Tile label="組間實測時長" value={minutesLabel(s.minutes, s.minutesHasBreak, s.minutesCapped)} />
              <Tile
                label="新紀錄"
                value={
                  s.records.length
                    ? s.records.map((r) => `${r.exercise} ${r.loadKg}×${r.reps}`).join("、")
                    : "無"
                }
                brand={s.records.length > 0}
              />
            </div>
          </div>
        )}

        {submitError && (
          <div className="mt-3">
            <ErrorList message={submitError} />
          </div>
        )}

        <div className="mt-4 space-y-2">
          <Btn
            type="button"
            onClick={() => void handleConfirm()}
            disabled={busy}
            className="min-h-12 w-full text-base font-bold"
          >
            {busy
              ? "儲存中…"
              : mode === "complete"
                ? "確認完成課表"
                : "儲存課後紀錄"}
          </Btn>
          <Btn
            type="button"
            variant="ghost"
            onClick={onClose}
            disabled={busy}
            className="min-h-11 w-full"
          >
            {mode === "complete" ? "返回課表（尚未完成）" : "關閉"}
          </Btn>
        </div>
      </div>
    </div>
  );
}

function Tile({ label, value, brand }: { label: string; value: string; brand?: boolean }) {
  return (
    <div className="rounded-lg bg-bg p-2">
      <p className="text-[11px] text-muted">{label}</p>
      <p className={`font-bold ${brand ? "text-brand" : ""}`}>{value}</p>
    </div>
  );
}
