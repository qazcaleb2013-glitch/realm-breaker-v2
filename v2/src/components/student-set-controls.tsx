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
  below: "border border-line bg-sub text-muted",
  low: "border border-ok/35 bg-ok/15 text-ok",
  mid: "border border-warn/40 bg-warn/15 text-warn",
  high: "border border-brand/40 bg-brand-soft text-brand",
  above: "border border-ok/35 bg-ok/15 font-bold text-ok",
};

/** 已記錄那一組的重量落點微標籤。 */
export function ZoneTag({ kg: weight, min, max }: { kg: number; min: number; max: number }) {
  const pos = rangePosition(weight, min, max);
  if (!pos) return null;
  return <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${ZONE_STYLE[pos.zone]}`}>{pos.label}</span>;
}

/** 已記錄那一組的 RPE 超標提醒：高 0.5 黃色，高 1 以上紅色。 */
export function RpeOverTag({ rpe, target }: { rpe: number; target: number }) {
  const d = Math.round((rpe - target) * 10) / 10;
  if (!(d > 0)) return null;
  return (
    <span
      className={`rounded-full border px-1.5 py-0.5 text-[10px] font-bold ${
        d >= 1 ? "border-[#ef4444]/45 bg-[#ef4444]/15 text-danger" : "border-warn/40 bg-warn/15 text-warn"
      }`}
    >
      RPE +{d}
    </span>
  );
}

/**
 * 精準鐵器風步進輸入框：
 * - 右上角單一級距切換膠囊（±2.5 kg ▾）開啟浮動選單，徹底消除舊版 5 顆膠囊溢出卡片的破版；
 * - 中間可直接打字，下方 −／＋ 快速微調。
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
    <div className={`relative rounded-xl border bg-bg px-2.5 py-2 ${error ? "border-[#ef4444]" : "border-line"}`}>
      <div className="flex items-center justify-between gap-1 text-[11px] text-muted">
        <span className="font-semibold">{label}</span>
        {stepOptions && onStepChange && stepValue !== undefined ? (
          <div className="relative" ref={popRef}>
            <button
              type="button"
              onClick={() => setStepOpen((v) => !v)}
              aria-expanded={stepOpen}
              aria-label={`調整重量級距，目前每次加減 ${stepValue} kg`}
              className="rounded-md border border-line bg-sub px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-ink hover:border-brand/60"
            >
              ±{stepValue} kg ▾
            </button>
            {stepOpen && (
              <div
                role="menu"
                aria-label="重量每次加減級距"
                className="absolute right-0 top-full z-20 mt-1 flex min-w-[116px] flex-col gap-1 rounded-xl border border-line bg-card p-1.5 shadow-xl"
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
                      className={`flex min-h-8 items-center justify-between rounded-lg px-2.5 text-xs font-bold tabular-nums ${
                        active ? "bg-brand-soft text-brand" : "text-ink hover:bg-sub"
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
          <span className="tabular-nums">{hint}</span>
        ) : null}
      </div>

      <label className="mt-1 flex items-baseline justify-center gap-1">
        <input
          aria-label={label}
          className="w-full min-w-0 bg-transparent text-center text-2xl font-extrabold leading-tight tabular-nums text-ink outline-none placeholder:text-sm placeholder:font-normal placeholder:text-muted"
          inputMode={decimal ? "decimal" : "numeric"}
          placeholder={placeholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        {unit && value !== "" && <span className="shrink-0 text-xs font-semibold text-muted">{unit}</span>}
      </label>

      <div className="mt-1.5 grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={() => bump(-1)}
          aria-label={`${label} 減 ${step}`}
          className="flex h-9 items-center justify-center rounded-lg border border-line bg-sub text-lg font-bold text-ink"
        >
          −
        </button>
        <button
          type="button"
          onClick={() => bump(1)}
          aria-label={`${label} 加 ${step}`}
          className="flex h-9 items-center justify-center rounded-lg border border-line bg-sub text-lg font-bold text-ink"
        >
          ＋
        </button>
      </div>
      {error && (
        <p className="mt-1 text-center text-[11px] font-medium text-danger" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

/**
 * 緊湊深色高對比 RPE / RIR 選擇器：
 * 維持 0 (<4) + 4 至 10（級距 0.5）完整量表，定義列改為單行精簡深色底。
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
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <span className="text-muted">
          {label}
          {target !== undefined ? (
            <>
              {" "}
              (目標 <b className="text-ink">{target}</b>)
            </>
          ) : null}
        </span>
        {definition && (
          <button
            type="button"
            className="font-semibold text-muted hover:text-brand"
            aria-expanded={allOpen}
            onClick={() => setAllOpen((v) => !v)}
          >
            {allOpen ? "ⓘ 收起定義" : "ⓘ 完整定義"}
          </button>
        )}
      </div>

      <div
        className="grid gap-1"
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
              className={`h-9 rounded-lg border text-xs font-extrabold tabular-nums transition ${
                on
                  ? "btn-primary border-transparent"
                  : isTarget
                    ? "border-brand/55 bg-card text-ink"
                    : "border-line bg-bg text-ink/85 hover:border-brand/45"
              }`}
            >
              {isZeroRpe ? (
                <span className="flex flex-col items-center leading-none">
                  <span>0</span>
                  <span className={`mt-0.5 text-[9px] font-semibold ${on ? "opacity-85" : "text-muted"}`}>&lt;4</span>
                </span>
              ) : (
                o
              )}
            </button>
          );
        })}
      </div>

      {firstLine && (
        <div className="rounded-lg border border-line bg-card px-2.5 py-1.5 text-[11px] leading-snug text-ink" role="status">
          <span className="font-bold text-brand">
            RPE {value}
            {sameAsTarget ? "（目標）" : ""}
          </span>
          <span className="text-muted">・</span>
          <span>{firstLine}</span>
          {!sameAsTarget && target !== undefined && targetDefinition && (
            <span className="ml-1.5 text-muted">（目標 {target}）</span>
          )}
        </div>
      )}

      {error && (
        <p className="text-xs font-medium text-danger" role="alert">
          {error}
        </p>
      )}

      {definition && allOpen && (
        <ul className="space-y-1 rounded-lg border border-line bg-card px-2.5 py-2 text-xs leading-5 text-ink">
          {RPE_LEVELS.map((n) => (
            <li key={n} className={target !== undefined && Math.round(target) === n ? "font-semibold text-brand" : undefined}>
              <b className="mr-1.5 tabular-nums">{n}</b>
              {RPE_DEFINITIONS[n]}
            </li>
          ))}
        </ul>
      )}

      {target !== undefined && value !== "" && Number(value) > target && (
        <p
          role="alert"
          className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${
            Number(value) - target >= 1
              ? "border-[#ef4444]/45 bg-[#ef4444]/15 text-danger"
              : "border-warn/40 bg-warn/15 text-warn"
          }`}
        >
          ⚠ RPE {value} 高於目標 {target}（+{Math.round((Number(value) - target) * 10) / 10}）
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
    <div className="space-y-2 rounded-xl border border-brand/55 bg-sub p-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-extrabold text-brand">原地修改第 {s.setNo} 組</span>
        <div className="flex items-center gap-1 rounded-full bg-bg p-0.5 text-[11px]" role="group" aria-label="正式組或熱身組">
          {([[true, "正式組"], [false, "熱身"]] as const).map(([v, label]) => (
            <button
              key={label}
              type="button"
              onClick={() => setIsWorking(v)}
              aria-pressed={isWorking === v}
              className={`rounded-full px-2.5 py-0.5 font-bold ${
                isWorking === v ? "bg-sub text-ink shadow-sm" : "text-muted"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-[1.2fr_1fr] gap-2">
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
        <div className="space-y-1">
          <p className="text-[11px] text-muted">有做到技術力竭嗎？</p>
          <div className="grid grid-cols-2 gap-2">
            {([[true, "到了"], [false, "沒到"]] as const).map(([v, l]) => (
              <button
                key={l}
                type="button"
                onClick={() => setMrs(v)}
                aria-pressed={mrs === v}
                className={`h-9 rounded-lg border text-xs font-bold ${
                  mrs === v ? "btn-primary border-transparent" : "border-line bg-bg text-ink"
                }`}
              >
                {l}
              </button>
            ))}
          </div>
          <p className="text-[11px] leading-4 text-muted">{MRS_EXPLAIN}</p>
        </div>
      )}

      <div className="flex items-center gap-2 pt-0.5">
        <button
          type="button"
          onClick={save}
          disabled={busy || (tried && !canSave)}
          className="btn-primary min-h-10 flex-1 rounded-lg px-3 text-sm font-extrabold disabled:opacity-50"
        >
          {busy ? "儲存中…" : "儲存修改"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="min-h-10 rounded-lg border border-line bg-bg px-3.5 text-sm font-bold text-ink"
        >
          取消
        </button>
        {!confirmDelete && (
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            disabled={deleteDisabled || busy}
            aria-label={`刪除第 ${s.setNo} 組`}
            className="min-h-10 rounded-lg border border-[#ef4444]/40 bg-[#ef4444]/10 px-3 text-xs font-bold text-danger disabled:opacity-40"
          >
            刪除
          </button>
        )}
      </div>

      {confirmDelete && (
        <div className="rounded-lg border border-[#ef4444]/45 bg-[#ef4444]/12 p-2.5" role="alert">
          <p className="text-xs font-bold text-danger">確定刪除第 {s.setNo} 組？（按下後有 10 秒可復原）</p>
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              onClick={onDelete}
              disabled={deleteDisabled}
              className="min-h-9 flex-1 rounded-lg bg-[#dc2626] px-3 text-xs font-bold text-white disabled:opacity-50"
              aria-label={`確定刪除第 ${s.setNo} 組`}
            >
              確定刪除
            </button>
            <button
              type="button"
              onClick={() => setConfirmDelete(false)}
              className="min-h-9 rounded-lg border border-line bg-card px-3 text-xs font-bold text-ink"
            >
              返回
            </button>
          </div>
        </div>
      )}

      {saveState.kind !== "idle" && (
        <div>
          <SaveStatus state={saveState} onRetry={saveState.kind === "error" ? () => void save() : undefined} />
          {saveState.kind === "queued" && (
            <p className="mt-1 text-[11px] text-muted">修改已存在手機，連上網路後自動上傳。</p>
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
    <div className="space-y-2 rounded-xl border border-brand/50 bg-sub p-2.5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-extrabold text-ink">補登漏記組</p>
        <div className="flex items-center gap-1 rounded-full bg-bg p-0.5 text-[11px]" role="group" aria-label="正式組或熱身組">
          {([[true, "正式組"], [false, "熱身"]] as const).map(([v, label]) => (
            <button
              key={label}
              type="button"
              onClick={() => setIsWorking(v)}
              aria-pressed={isWorking === v}
              className={`rounded-full px-2.5 py-0.5 font-bold ${isWorking === v ? "bg-sub text-ink shadow-sm" : "text-muted"}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="補登位置">
        {Array.from({ length: sorted.length + 1 }, (_, i) => i + 1).map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => setPos(n)}
            aria-pressed={pos === n}
            className={`min-h-8 rounded-lg border px-2.5 text-xs font-bold ${
              pos === n ? "btn-primary border-transparent" : "border-line bg-bg text-ink"
            }`}
          >
            第 {n} 組
          </button>
        ))}
      </div>
      <div className="grid grid-cols-[1.2fr_1fr] gap-2">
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
        <div className="grid grid-cols-2 gap-2">
          {([[true, "到了"], [false, "沒到"]] as const).map(([v, l]) => (
            <button
              key={l}
              type="button"
              onClick={() => setMrs(v)}
              aria-pressed={mrs === v}
              className={`h-9 rounded-lg border text-xs font-bold ${
                mrs === v ? "btn-primary border-transparent" : "border-line bg-bg text-ink"
              }`}
            >
              {l}
            </button>
          ))}
        </div>
      )}
      {error && (
        <p className="text-xs font-semibold text-danger" role="alert">
          {error}
        </p>
      )}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={save}
          disabled={busy || (tried && !canSave)}
          className="btn-primary min-h-10 flex-1 rounded-lg px-3 text-sm font-extrabold disabled:opacity-50"
        >
          {busy ? "補登中…" : `補登為第 ${pos} 組`}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="min-h-10 rounded-lg border border-line bg-bg px-3.5 text-sm font-bold text-ink"
        >
          取消
        </button>
      </div>
    </div>
  );
}

/** 區間位置即時指示條（深淺模式皆高對比）。 */
export function RangeMeter({ kg: weight, min, max }: { kg: number; min: number; max: number }) {
  const pos = rangePosition(weight, min, max);
  if (!pos) return null;
  return (
    <div className="rounded-lg border border-line bg-bg px-2.5 py-2" aria-live="polite">
      <div className="flex items-center justify-between text-[11px] tabular-nums">
        <span className="text-muted">{min} kg</span>
        <span className={`rounded-full px-2 py-0.5 font-bold ${ZONE_STYLE[pos.zone]}`}>
          {kg(weight)} kg・{pos.label}
          {pos.zone !== "below" && pos.zone !== "above" ? ` (${pos.pct}%)` : ""}
        </span>
        <span className="text-muted">{max} kg</span>
      </div>
      <div className="relative mt-1.5 h-1.5 rounded-full bg-line">
        <div className="absolute inset-y-0 left-0 rounded-full bg-brand/35" style={{ width: `${pos.pct}%` }} />
        <div
          className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-card bg-brand shadow"
          style={{ left: `${pos.pct}%` }}
        />
      </div>
    </div>
  );
}
