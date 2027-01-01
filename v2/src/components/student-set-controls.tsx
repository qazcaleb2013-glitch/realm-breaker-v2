"use client";

import { useEffect, useRef, useState } from "react";
import { SaveStatus, type SaveState } from "@/components/save-status";
import { api, ApiError, kg } from "@/lib/client";
import {
  DEFAULT_WEIGHT_STEP,
  MRS_EXPLAIN,
  RPE_SCALE_VALUES,
  WEIGHT_STEPS,
  rpeDefinition,
  stepLoad,
  validateLoadKg,
  validateReps,
  validateRir,
  validateRpe,
  type WeightStep,
} from "@/lib/input-validation";
import { sendOrQueue } from "@/lib/outbox";
import { rangePosition, type Zone } from "@/lib/range-position";
import { RPE_DEFINITIONS, RPE_LEVELS } from "@/lib/rpe-definitions";
import { missingSetNos } from "@/lib/set-insert";
import type { Prescription, SetLog } from "@/lib/types";

export const RPE_OPTIONS = RPE_SCALE_VALUES.map(String);
export const RIR_OPTIONS = ["0", "1", "2", "3", "4", "5"];

const WEIGHT_STEP_KEY = "sl2_weight_step";
export function readWeightStep(): WeightStep {
  try {
    const n = Number(window.localStorage.getItem(WEIGHT_STEP_KEY));
    return (WEIGHT_STEPS as readonly number[]).includes(n) ? (n as WeightStep) : DEFAULT_WEIGHT_STEP;
  } catch {
    return DEFAULT_WEIGHT_STEP;
  }
}
export function storeWeightStep(step: WeightStep) {
  try {
    window.localStorage.setItem(WEIGHT_STEP_KEY, String(step));
  } catch {
    /* 無痕模式 */
  }
}

const ZONE_STYLE: Record<Zone, string> = {
  below: "border border-[var(--border-control)] bg-[var(--surface-control)] text-[var(--text-muted)]",
  low: "border border-[var(--border-control)] bg-[var(--surface-control)] text-[var(--text-secondary)]",
  mid: "border border-[var(--border-control-strong)] bg-[var(--surface-control)] text-[var(--text-primary)]",
  high: "border border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent)]",
  above: "border border-[var(--border-control-strong)] bg-[var(--surface-control)] font-semibold text-[var(--text-primary)]",
};

/** 已記錄那一組的重量落點微標籤。 */
export function ZoneTag({ kg: weight, min, max }: { kg: number; min: number; max: number }) {
  const pos = rangePosition(weight, min, max);
  if (!pos) return null;
  return (
    <span className={`rounded-[8px] px-1.5 py-0.5 text-[10.5px] font-medium ${ZONE_STYLE[pos.zone]}`}>
      {pos.label}
    </span>
  );
}

/** 已記錄那一組的 RPE 超標提醒：以克制信號色呈現。 */
export function RpeOverTag({ rpe, target }: { rpe: number; target: number }) {
  const d = Math.round((rpe - target) * 10) / 10;
  if (!(d > 0)) return null;
  return (
    <span
      className={`rounded-[8px] border px-1.5 py-0.5 font-mono text-[10.5px] font-semibold ${
        d >= 1
          ? "border-[var(--accent)]/45 bg-[var(--accent-soft)] text-[var(--accent)]"
          : "border-[var(--border-control-strong)] bg-[var(--surface-control)] text-[var(--text-secondary)]"
      }`}
    >
      +{d}
    </span>
  );
}

/**
 * 混合方向寬敞觸控步進器（01 極簡黑白 × 04 好按手感）：
 * - 獨立一整列呈現，避免重量與次數左右擠壓；
 * - 48×48px 圓角加減鍵置於大數值兩側，單手拇指好按、留白充足；
 * - 右上角提供單一級距選單（±2.5 kg ▾）或目標提示。
 */
export function Stepper({
  label,
  unit,
  hint,
  value,
  onChange,
  step,
  decimal = false,
  placeholder,
  error,
  stepOptions,
  stepValue,
  onStepChange,
}: {
  label: string;
  unit?: string;
  hint?: string;
  value: string;
  onChange: (v: string) => void;
  step: number;
  decimal?: boolean;
  placeholder?: string;
  error?: string;
  stepOptions?: readonly number[];
  stepValue?: number;
  onStepChange?: (v: number) => void;
}) {
  const [stepOpen, setStepOpen] = useState(false);
  const popRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!stepOpen) return;
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (popRef.current && !popRef.current.contains(e.target as Node)) setStepOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
    };
  }, [stepOpen]);

  const bump = (d: 1 | -1) => {
    if (decimal) {
      onChange(String(stepLoad(Number(value) || 0, step as WeightStep, d)));
      return;
    }
    const n = Number(value) || 0;
    const next = Math.max(0, Math.round((n + d * step) * 100) / 100);
    onChange(String(next));
  };

  return (
    <div className="py-2.5">
      <div className="mb-3 flex items-center justify-between gap-2">
        <span className="rb-kicker">
          {label}
          {unit ? ` ${unit.toUpperCase()}` : ""}
        </span>
        {stepOptions && onStepChange && stepValue !== undefined ? (
          <div className="relative" ref={popRef}>
            <button
              type="button"
              onClick={() => setStepOpen((v) => !v)}
              aria-expanded={stepOpen}
              aria-label={`調整重量級距，目前每次加減 ${stepValue} kg`}
              className="inline-flex min-h-8 items-center gap-1 rounded-[10px] border border-[var(--border-control)] bg-[var(--surface-control)] px-2.5 font-mono text-xs font-medium tabular-nums text-[var(--text-secondary)] hover:bg-[var(--surface-control-hover)] hover:text-[var(--text-primary)]"
            >
              <span>±{stepValue} kg</span>
              <span aria-hidden="true">▾</span>
            </button>
            {stepOpen && (
              <div
                role="menu"
                aria-label="重量每次加減級距"
                className="absolute right-0 top-full z-20 mt-1.5 flex min-w-[124px] flex-col gap-1 rounded-[14px] border border-[var(--rule-strong)] bg-[var(--surface-nav)] p-1.5 shadow-xl"
              >
                {stepOptions.map((s) => {
                  const active = stepValue === s;
                  return (
                    <button
                      key={s}
                      type="button"
                      role="menuitemradio"
                      aria-checked={active}
                      onClick={() => {
                        onStepChange(s);
                        setStepOpen(false);
                      }}
                      className={`flex min-h-9 items-center justify-between rounded-[10px] px-3 font-mono text-xs font-medium tabular-nums ${
                        active
                          ? "bg-[var(--rpe-selected-bg)] font-semibold text-[var(--rpe-selected-text)]"
                          : "text-[var(--text-secondary)] hover:bg-[var(--surface-control-hover)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      <span>±{s} kg</span>
                      {active && <span aria-hidden="true">✓</span>}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ) : hint ? (
          <span className="font-mono text-xs tabular-nums text-[var(--text-muted)]">{hint}</span>
        ) : null}
      </div>

      <div className="flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => bump(-1)}
          aria-label={`${label} 減 ${step}`}
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[12px] border border-[var(--border-control)] bg-[var(--surface-control)] text-[var(--text-primary)] transition hover:bg-[var(--surface-control-hover)]"
        >
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true">
            <path d="M5 12h14" />
          </svg>
        </button>

        <label className="flex min-w-0 flex-1 items-center justify-center">
          <input
            aria-label={label}
            className={`w-full min-w-0 rounded-[12px] bg-transparent py-1 text-center text-[32px] font-normal leading-none tracking-[-0.03em] tabular-nums text-[var(--text-primary)] outline-none placeholder:text-base placeholder:font-normal placeholder:text-[var(--text-dim)] ${
              error ? "text-[var(--accent)]" : ""
            }`}
            inputMode={decimal ? "decimal" : "numeric"}
            placeholder={placeholder}
            value={value}
            onChange={(e) => onChange(e.target.value)}
          />
        </label>

        <button
          type="button"
          onClick={() => bump(1)}
          aria-label={`${label} 加 ${step}`}
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[12px] border border-[var(--border-control)] bg-[var(--surface-control)] text-[var(--text-primary)] transition hover:bg-[var(--surface-control-hover)]"
        >
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true">
            <path d="M12 5v14M5 12h14" />
          </svg>
        </button>
      </div>

      {error && (
        <p className="mt-2 text-center text-xs font-medium text-[var(--accent)]" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

/**
 * 混合方向高對比 RPE / RIR 選擇器：
 * - 完整保留 0 (<4) + 4 至 10（每 0.5 一格，共 14 顆）；
 * - 7 欄 × 2 列、每鍵 48px 高、8px 鍵距，好按不誤觸；
 * - 選中為高對比黑白反白（深色白底黑字、淺色墨黑底白字）。
 */
export function ChipPicker({
  label,
  options,
  value,
  onChange,
  cols,
  target,
  targetDefinition,
  definition,
  error,
}: {
  label: string;
  options: string[];
  value: string;
  onChange: (v: string) => void;
  cols: number;
  target?: number;
  targetDefinition?: string;
  definition?: (option: string) => string | undefined;
  error?: string;
}) {
  const [allOpen, setAllOpen] = useState(false);
  const selectedDefinition = definition?.(value);
  const firstLine = selectedDefinition?.split("\n")[0];
  const sameAsTarget = target !== undefined && value !== "" && Number(value) === target;

  return (
    <div className="space-y-3 pt-4">
      <div className="flex items-baseline justify-between gap-2">
        <div className="flex flex-wrap items-baseline gap-2">
          <span className="rb-kicker">{label}</span>
          {target !== undefined && (
            <span className="font-mono text-xs text-[var(--text-muted)]">
              目標 <span className="font-semibold text-[var(--text-primary)]">{target}</span>
            </span>
          )}
        </div>
        {definition && (
          <button
            type="button"
            className="min-h-8 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            aria-expanded={allOpen}
            onClick={() => setAllOpen((v) => !v)}
          >
            {allOpen ? "收起定義 ▴" : "完整定義 ▾"}
          </button>
        )}
      </div>

      <div
        className="grid gap-2"
        style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
        role="radiogroup"
        aria-label={label}
      >
        {options.map((o) => {
          const on = value !== "" && Number(value) === Number(o);
          const isZeroRpe = Boolean(definition) && o === "0";
          const isTarget = target !== undefined && Number(o) === target;
          return (
            <button
              key={o}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={isZeroRpe ? "RPE 0（低於 4 / 極輕鬆）" : undefined}
              onClick={() => onChange(o)}
              className={`flex h-12 items-center justify-center rounded-[12px] border font-mono text-[13.5px] tabular-nums transition ${
                on
                  ? "border-transparent bg-[var(--rpe-selected-bg)] font-bold text-[var(--rpe-selected-text)]"
                  : isTarget
                    ? "border-[var(--border-control-strong)] bg-[var(--surface-control)] font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-control-hover)]"
                    : "border-[var(--border-control)] bg-[var(--surface-control)] font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-control-hover)] hover:text-[var(--text-primary)]"
              }`}
            >
              {isZeroRpe ? (
                <span className="flex flex-col items-center leading-none">
                  <span>0</span>
                  <span className={`mt-0.5 text-[9px] font-medium ${on ? "opacity-75" : "text-[var(--text-muted)]"}`}>
                    &lt;4
                  </span>
                </span>
              ) : (
                o
              )}
            </button>
          );
        })}
      </div>

      {firstLine && (
        <p className="text-xs leading-relaxed text-[var(--text-secondary)]" role="status">
          <span className="font-mono font-semibold text-[var(--text-primary)]">
            已選 RPE {value}
            {sameAsTarget ? "（目標）" : ""}
          </span>
          <span className="mx-1.5 text-[var(--text-dim)]">·</span>
          <span>{firstLine}</span>
          {!sameAsTarget && target !== undefined && targetDefinition && (
            <span className="ml-1.5 text-[var(--text-muted)]">（目標 {target}）</span>
          )}
        </p>
      )}

      {error && (
        <p className="text-xs font-medium text-[var(--accent)]" role="alert">
          {error}
        </p>
      )}

      {definition && allOpen && (
        <ul className="space-y-1.5 border-t border-[var(--rule)] pt-3 text-xs leading-5 text-[var(--text-secondary)]">
          {RPE_LEVELS.map((n) => (
            <li
              key={n}
              className={
                target !== undefined && Math.round(target) === n
                  ? "font-semibold text-[var(--text-primary)]"
                  : undefined
              }
            >
              <span className="mr-2 font-mono font-semibold tabular-nums text-[var(--text-primary)]">{n}</span>
              {RPE_DEFINITIONS[n]}
            </li>
          ))}
        </ul>
      )}

      {target !== undefined && value !== "" && Number(value) > target && (
        <p role="alert" className="flex items-center gap-2 text-xs font-medium text-[var(--accent)]">
          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)]" aria-hidden="true" />
          <span>
            RPE {value} 高於目標 {target}（+{Math.round((Number(value) - target) * 10) / 10}）
          </span>
        </p>
      )}
    </div>
  );
}

/**
 * 原地快速修改已記錄的一組（點擊任一已完成組列即可原地展開）：
 * 支援修改重量、次數、強度（RPE 0 + 4 至 10 / RIR / MRS）、正式/熱身切換與兩段式刪除（含 10 秒復原）。
 */
export function SetEditRow({
  s,
  effort,
  isMain,
  deleteDisabled,
  onCancel,
  onSaved,
  onDelete,
}: {
  s: SetLog;
  effort: "rpe" | "rir" | "mrs";
  isMain: boolean;
  deleteDisabled: boolean;
  onCancel: () => void;
  onSaved: () => Promise<void>;
  onDelete: () => void;
}) {
  const [load, setLoad] = useState(String(s.loadKg));
  const [reps, setReps] = useState(String(s.reps));
  const [rpe, setRpe] = useState(String(s.rpe));
  const [rir, setRir] = useState(String(s.rir ?? 10 - s.rpe));
  const [mrs, setMrs] = useState<boolean>(s.mrs ?? true);
  const [isWorking, setIsWorking] = useState(s.isWorking);
  const [weightStep, setWeightStep] = useState<WeightStep>(() => readWeightStep());
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>({ kind: "idle" });

  const loadError = validateLoadKg(load, { allowZero: !isMain });
  const repsError = validateReps(reps);
  const effortError = effort === "rir" ? validateRir(rir) : effort === "mrs" ? undefined : validateRpe(rpe);
  const canSave = !loadError && !repsError && !effortError;
  const changeStep = (st: WeightStep) => {
    setWeightStep(st);
    storeWeightStep(st);
  };

  async function save() {
    setTried(true);
    if (!canSave) return;
    setBusy(true);
    setSaveState({ kind: "saving" });
    const base = { id: s.id, loadKg: Number(load), reps: Number(reps), isWorking };
    const body =
      effort === "rir" ? { ...base, rir: Number(rir) } : effort === "mrs" ? { ...base, mrs } : { ...base, rpe: Number(rpe) };
    try {
      const r = await sendOrQueue({ key: `set-edit:${s.id}`, method: "PATCH", url: "/api/student/sets", body });
      if (r.queued) {
        setSaveState({ kind: "queued", count: 1 });
        setBusy(false);
        return;
      }
      setSaveState({ kind: "saved", at: new Date() });
      await onSaved();
    } catch (e) {
      setSaveState({ kind: "error", message: e instanceof ApiError ? e.message : "儲存失敗，請再按一次。" });
    }
    setBusy(false);
  }

  return (
    <div className="my-2 space-y-2 rounded-[16px] border border-[var(--rule-strong)] bg-[var(--surface-input)] px-4 py-4">
      <div className="flex items-center justify-between gap-2 pb-1">
        <span className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
          <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" aria-hidden="true" />
          修改第 {s.setNo} 組
        </span>
        <div
          className="inline-flex rounded-[10px] border border-[var(--border-control)] bg-[var(--surface-control)] p-0.5 text-xs"
          role="group"
          aria-label="正式組或熱身組"
        >
          {([[true, "正式組"], [false, "熱身"]] as const).map(([v, label]) => (
            <button
              key={label}
              type="button"
              onClick={() => setIsWorking(v)}
              aria-pressed={isWorking === v}
              className={`min-h-8 rounded-[8px] px-3 font-medium transition ${
                isWorking === v
                  ? "bg-[var(--rpe-selected-bg)] font-semibold text-[var(--rpe-selected-text)]"
                  : "text-[var(--text-muted)]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="divide-y divide-[var(--rule)]">
        <Stepper
          label="重量"
          unit="kg"
          value={load}
          onChange={setLoad}
          step={weightStep}
          decimal
          error={tried ? loadError : undefined}
          stepOptions={WEIGHT_STEPS}
          stepValue={weightStep}
          onStepChange={(st) => changeStep(st as WeightStep)}
        />
        <Stepper label="次數" unit="下" value={reps} onChange={setReps} step={1} error={tried ? repsError : undefined} />
      </div>

      <div className="border-t border-[var(--rule)]">
        {effort === "rpe" && (
          <ChipPicker
            label="RPE"
            options={RPE_OPTIONS}
            value={rpe}
            onChange={setRpe}
            cols={7}
            definition={(o) => rpeDefinition(Number(o))}
            error={tried ? effortError : undefined}
          />
        )}
        {effort === "rir" && (
          <ChipPicker label="RIR（還能做幾下）" options={RIR_OPTIONS} value={rir} onChange={setRir} cols={6} error={tried ? effortError : undefined} />
        )}
        {effort === "mrs" && (
          <div className="space-y-2 pt-4">
            <p className="rb-kicker">有做到技術力竭嗎？</p>
            <div className="grid grid-cols-2 gap-2.5">
              {([[true, "到了"], [false, "沒到"]] as const).map(([v, l]) => (
                <button
                  key={l}
                  type="button"
                  onClick={() => setMrs(v)}
                  aria-pressed={mrs === v}
                  className={`h-12 rounded-[12px] border text-sm font-semibold ${
                    mrs === v
                      ? "border-transparent bg-[var(--rpe-selected-bg)] text-[var(--rpe-selected-text)]"
                      : "border-[var(--border-control)] bg-[var(--surface-control)] text-[var(--text-secondary)]"
                  }`}
                >
                  {l}
                </button>
              ))}
            </div>
            <p className="text-xs leading-5 text-[var(--text-muted)]">{MRS_EXPLAIN}</p>
          </div>
        )}
      </div>

      <div className="flex items-center gap-2 pt-3">
        <button
          type="button"
          onClick={save}
          disabled={busy || (tried && !canSave)}
          className="btn-primary min-h-12 flex-1 rounded-[14px] px-4 text-sm font-semibold disabled:opacity-50"
        >
          {busy ? "儲存中…" : "儲存修改"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="rb-touch-btn min-h-12 rounded-[14px] px-4 text-sm font-medium"
        >
          取消
        </button>
        {!confirmDelete && (
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            disabled={deleteDisabled || busy}
            aria-label={`刪除第 ${s.setNo} 組`}
            className="min-h-12 rounded-[14px] border border-[var(--border-control)] bg-[var(--surface-control)] px-3.5 text-xs font-medium text-[var(--accent)] disabled:opacity-40"
          >
            刪除
          </button>
        )}
      </div>

      {confirmDelete && (
        <div className="rounded-[12px] border border-[var(--accent)]/40 bg-[var(--accent-soft)] p-3" role="alert">
          <p className="text-xs font-semibold text-[var(--accent)]">確定刪除第 {s.setNo} 組？（按下後有 10 秒可復原）</p>
          <div className="mt-2.5 flex gap-2">
            <button
              type="button"
              onClick={onDelete}
              disabled={deleteDisabled}
              className="min-h-11 flex-1 rounded-[12px] bg-[var(--accent)] px-3 text-xs font-semibold text-white disabled:opacity-50"
              aria-label={`確定刪除第 ${s.setNo} 組`}
            >
              確定刪除
            </button>
            <button
              type="button"
              onClick={() => setConfirmDelete(false)}
              className="rb-touch-btn min-h-11 px-4 text-xs font-medium"
            >
              返回
            </button>
          </div>
        </div>
      )}

      {saveState.kind !== "idle" && (
        <div className="pt-1">
          <SaveStatus state={saveState} onRetry={saveState.kind === "error" ? () => void save() : undefined} />
          {saveState.kind === "queued" && (
            <p className="mt-1 text-xs text-[var(--text-muted)]">修改已存在手機，連上網路後自動上傳。</p>
          )}
        </div>
      )}
    </div>
  );
}

/** 補登一組：誤刪／漏記時指定插入位置（例如補第 1 組），後面組號自動遞補。 */
export function InsertSetRow({
  rx,
  sets,
  effort,
  initialPos,
  onCancel,
  onSaved,
}: {
  rx: Prescription;
  sets: SetLog[];
  effort: "rpe" | "rir" | "mrs";
  initialPos?: number;
  onCancel: () => void;
  onSaved: () => Promise<void>;
}) {
  const sorted = [...sets].sort((a, b) => a.setNo - b.setNo);
  const [pos, setPos] = useState(() => {
    const fallback = missingSetNos(sorted.map((s) => s.setNo))[0] ?? sorted.length + 1;
    return Math.min(Math.max(initialPos ?? fallback, 1), sorted.length + 1);
  });
  const neighbor = sorted[pos - 1] ?? sorted[sorted.length - 1];
  const [load, setLoad] = useState(neighbor ? String(neighbor.loadKg) : "");
  const [reps, setReps] = useState(neighbor ? String(neighbor.reps) : String(rx.reps));
  const [rpe, setRpe] = useState(neighbor ? String(neighbor.rpe) : String(rx.targetRpe));
  const [rir, setRir] = useState(String(neighbor?.rir ?? rx.targetRir ?? 2));
  const [mrs, setMrs] = useState<boolean>(neighbor?.mrs ?? true);
  const [isWorking, setIsWorking] = useState(true);
  const [weightStep, setWeightStep] = useState<WeightStep>(() => readWeightStep());
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const loadError = validateLoadKg(load, { allowZero: !rx.isMain });
  const repsError = validateReps(reps);
  const effortError = effort === "rir" ? validateRir(rir) : effort === "mrs" ? undefined : validateRpe(rpe);
  const canSave = !loadError && !repsError && !effortError;

  async function save() {
    setTried(true);
    if (!canSave) return;
    setBusy(true);
    setError("");
    const base = { prescriptionId: rx.id, loadKg: Number(load), reps: Number(reps), isWorking, insertAtSetNo: pos };
    const body =
      effort === "rir"
        ? { ...base, rir: Number(rir) }
        : effort === "mrs"
          ? { ...base, mrs }
          : { ...base, rpe: Number(rpe), rpeSource: "picked" };
    try {
      await api("/api/student/sets", { body, timeoutMs: 15000 });
      await onSaved();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "補登失敗，請再按一次。");
    }
    setBusy(false);
  }

  return (
    <div className="my-2 space-y-3 rounded-[16px] border border-[var(--rule-strong)] bg-[var(--surface-input)] px-4 py-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold text-[var(--text-primary)]">補登漏記組</p>
        <div
          className="inline-flex rounded-[10px] border border-[var(--border-control)] bg-[var(--surface-control)] p-0.5 text-xs"
          role="group"
          aria-label="正式組或熱身組"
        >
          {([[true, "正式組"], [false, "熱身"]] as const).map(([v, label]) => (
            <button
              key={label}
              type="button"
              onClick={() => setIsWorking(v)}
              aria-pressed={isWorking === v}
              className={`min-h-8 rounded-[8px] px-3 font-medium transition ${
                isWorking === v
                  ? "bg-[var(--rpe-selected-bg)] font-semibold text-[var(--rpe-selected-text)]"
                  : "text-[var(--text-muted)]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap gap-2" role="group" aria-label="補登位置">
        {Array.from({ length: sorted.length + 1 }, (_, i) => i + 1).map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => setPos(n)}
            aria-pressed={pos === n}
            className={`min-h-10 rounded-[10px] border px-3 font-mono text-xs font-medium ${
              pos === n
                ? "border-transparent bg-[var(--rpe-selected-bg)] font-semibold text-[var(--rpe-selected-text)]"
                : "border-[var(--border-control)] bg-[var(--surface-control)] text-[var(--text-secondary)]"
            }`}
          >
            第 {n} 組
          </button>
        ))}
      </div>

      <div className="divide-y divide-[var(--rule)]">
        <Stepper
          label="重量"
          unit="kg"
          value={load}
          onChange={setLoad}
          step={weightStep}
          decimal
          placeholder={rx.isMain ? "自己選" : "自體重填 0"}
          error={tried ? loadError : undefined}
          stepOptions={WEIGHT_STEPS}
          stepValue={weightStep}
          onStepChange={(st) => {
            setWeightStep(st as WeightStep);
            storeWeightStep(st as WeightStep);
          }}
        />
        <Stepper label="次數" unit="下" value={reps} onChange={setReps} step={1} error={tried ? repsError : undefined} />
      </div>

      <div className="border-t border-[var(--rule)]">
        {effort === "rpe" && (
          <ChipPicker
            label="RPE"
            options={RPE_OPTIONS}
            value={rpe}
            onChange={setRpe}
            cols={7}
            definition={(o) => rpeDefinition(Number(o))}
            error={tried ? effortError : undefined}
          />
        )}
        {effort === "rir" && (
          <ChipPicker label="RIR" options={RIR_OPTIONS} value={rir} onChange={setRir} cols={6} error={tried ? effortError : undefined} />
        )}
        {effort === "mrs" && (
          <div className="grid grid-cols-2 gap-2.5 pt-4">
            {([[true, "到了"], [false, "沒到"]] as const).map(([v, l]) => (
              <button
                key={l}
                type="button"
                onClick={() => setMrs(v)}
                aria-pressed={mrs === v}
                className={`h-12 rounded-[12px] border text-sm font-semibold ${
                  mrs === v
                    ? "border-transparent bg-[var(--rpe-selected-bg)] text-[var(--rpe-selected-text)]"
                    : "border-[var(--border-control)] bg-[var(--surface-control)] text-[var(--text-secondary)]"
                }`}
              >
                {l}
              </button>
            ))}
          </div>
        )}
      </div>

      {error && (
        <p className="text-xs font-medium text-[var(--accent)]" role="alert">
          {error}
        </p>
      )}
      <div className="flex items-center gap-2 pt-2">
        <button
          type="button"
          onClick={save}
          disabled={busy || (tried && !canSave)}
          className="btn-primary min-h-12 flex-1 rounded-[14px] px-4 text-sm font-semibold disabled:opacity-50"
        >
          {busy ? "補登中…" : `補登為第 ${pos} 組`}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="rb-touch-btn min-h-12 rounded-[14px] px-4 text-sm font-medium"
        >
          取消
        </button>
      </div>
    </div>
  );
}

/** 區間位置即時指示條（極簡黑白線條風格）。 */
export function RangeMeter({ kg: weight, min, max }: { kg: number; min: number; max: number }) {
  const pos = rangePosition(weight, min, max);
  if (!pos) return null;
  return (
    <div className="pt-3" aria-live="polite">
      <div className="flex items-center justify-between font-mono text-[11px] tabular-nums">
        <span className="text-[var(--text-muted)]">{min} kg</span>
        <span className="font-medium text-[var(--text-secondary)]">
          {kg(weight)} kg · {pos.label}
          {pos.zone !== "below" && pos.zone !== "above" ? ` (${pos.pct}%)` : ""}
        </span>
        <span className="text-[var(--text-muted)]">{max} kg</span>
      </div>
      <div className="relative mt-2 h-[3px] rounded-full bg-[var(--rule)]">
        <div className="absolute inset-y-0 left-0 rounded-full bg-[var(--text-primary)]/40" style={{ width: `${pos.pct}%` }} />
        <div
          className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[var(--bg)] bg-[var(--text-primary)]"
          style={{ left: `${pos.pct}%` }}
        />
      </div>
    </div>
  );
}
