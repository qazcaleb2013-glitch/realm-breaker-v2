"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { AdjustmentCard } from "@/components/adjustment-card";
import { PlateHint, RestTimer, RpePicker } from "@/components/set-tools";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  formatKg,
  formatTaipeiDateTime,
  schemeLabel,
} from "@/lib/labels";
import type { SetLog } from "@/lib/domain";
import { isPendingId, type SetLogBody } from "@/lib/offline-queue";
import { loadRangeHint, parseSetForm } from "@/lib/set-input";
import type { LiftView } from "@/lib/session-view";

export function LiftCard({
  lift,
  busy,
  mode,
  onLog,
  onEditSet,
  onDeleteSet,
  onReject,
  onAcceptStop,
  onUndoStop,
  onApprove,
  editor,
}: {
  lift: LiftView;
  busy: boolean;
  mode: "student" | "coach";
  onLog?: (body: SetLogBody) => Promise<unknown>;
  onEditSet?: (id: string, body: SetLogBody) => Promise<unknown>;
  onDeleteSet?: (id: string) => Promise<unknown>;
  onReject?: (key: string) => Promise<unknown>;
  onAcceptStop?: (prescriptionId: string) => Promise<unknown>;
  onUndoStop?: (prescriptionId: string) => Promise<unknown>;
  onApprove?: (key: string) => Promise<unknown>;
  editor?: ReactNode;
}) {
  const prescription = lift.prescription;
  const [editingId, setEditingId] = useState<string | null>(null);
  const workingDone = lift.sets.filter((set) => set.isWorkingSet).length;
  const workingTarget = prescription.defaultSets;
  const sameDay = lift.adjustments.filter((item) => item.scope === "same_day");
  const nextSession = lift.adjustments.filter((item) => item.scope === "next_session");
  const lastSetAt = lift.sets.reduce<string | null>(
    (latest, set) => (latest == null || set.completedAt > latest ? set.completedAt : latest),
    null,
  );
  const capacity = prescription.volumeMode === "capacity" && prescription.maxExtraSets > 0;
  const setsText = capacity
    ? `${prescription.defaultSets}–${prescription.defaultSets + prescription.maxExtraSets} 組`
    : `${prescription.defaultSets} 組`;
  const timed = prescription.reps <= 1 && prescription.cue.includes("每組");
  const hasLoad = prescription.loadRangeMaxKg > 0;
  const accent =
    prescription.scheme === "3mrs"
      ? "border-l-brand"
      : prescription.isMainLift
        ? "border-l-white"
        : "border-l-white/30";

  return (
    <article className={`glass-card border-l-4 ${accent} p-5`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-xl font-semibold tracking-tight">{prescription.exercise}</h3>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <Tag>
              {setsText}
              {timed ? "" : ` × ${prescription.scheme === "3mrs" ? `至技術力竭（約 ${prescription.reps}）` : prescription.reps}`}
            </Tag>
            <Tag accent>目標 RPE {formatKg(prescription.targetRpe)}</Tag>
            {hasLoad ? (
              <Tag>
                建議 {formatKg(prescription.loadRangeMinKg)}–{formatKg(prescription.loadRangeMaxKg)}
              </Tag>
            ) : null}
          </div>
        </div>
        {prescription.scheme === "3mrs" ? (
          <span className="shrink-0 rounded-full bg-secondary px-2 py-1 text-xs font-medium">
            {schemeLabel(prescription.scheme, prescription.isMainLift)}
          </span>
        ) : null}
      </div>

      {prescription.cue ? (
        <p className="mt-3 rounded-xl bg-white/[0.04] px-3 py-2.5 text-sm leading-6 text-muted-foreground">
          <span className="font-medium text-foreground">教練備註：</span>
          {prescription.cue}
        </p>
      ) : null}
      {capacity ? (
        <p className="mt-2 text-xs leading-5 text-muted-foreground">
          組數：先做滿 {prescription.defaultSets} 組；末組 RPE 仍 ≤ 目標−1 且速度沒掉，再加一組；RPE 超過目標+1 就停。
        </p>
      ) : null}
      {hasLoad ? (
        <p className="mt-2 text-xs text-muted-foreground">
          建議起手 {formatKg(prescription.plannedLoadKg)} kg
          {prescription.previousLoadKg != null ? ` · 上次 ${formatKg(prescription.previousLoadKg)} kg` : ""}
          {mode === "student" ? ` · 下一組建議 ${formatKg(lift.nextSet.loadKg)} kg` : ""}
        </p>
      ) : null}
      {mode === "student" ? (
        <div className="mt-3">
          <div className="flex items-baseline justify-between text-xs text-muted-foreground">
            <span>
              正式組 {workingDone}/{workingTarget}
              {lift.acceptedEarlyStop ? " · 已提前結束" : ""}
            </span>
            <span className="tabular-nums">
              {workingTarget === 0 ? 0 : Math.min(100, Math.round((Math.min(workingDone, workingTarget) / workingTarget) * 100))}
              %
            </span>
          </div>
          <div
            className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={Math.max(workingTarget, 1)}
            aria-valuenow={lift.acceptedEarlyStop ? workingTarget : Math.min(workingDone, workingTarget)}
            aria-label={`${prescription.exercise} 正式組進度`}
          >
            <div
              className="h-full rounded-full bg-brand"
              style={{
                width: `${
                  lift.acceptedEarlyStop
                    ? 100
                    : workingTarget === 0
                      ? 0
                      : Math.min(100, Math.round((Math.min(workingDone, workingTarget) / workingTarget) * 100))
                }%`,
              }}
            />
          </div>
        </div>
      ) : null}

      {editor}

      {sameDay.length > 0 ? (
        <div className="mt-4 grid gap-2">
          {sameDay.map((item) => (
            <AdjustmentCard
              key={item.key}
              item={item}
              busy={busy}
              mode={mode}
              acceptedEarlyStop={lift.acceptedEarlyStop}
              onReject={onReject}
              onAcceptStop={
                onAcceptStop ? () => onAcceptStop(prescription.id) : undefined
              }
              onUndoStop={onUndoStop ? () => onUndoStop(prescription.id) : undefined}
              onApprove={onApprove}
            />
          ))}
        </div>
      ) : null}

      <div className="mt-4">
        <h4 className="text-sm font-medium">已記錄</h4>
        {lift.sets.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">尚未記錄。從第 1 組開始。</p>
        ) : (
          <ul className="mt-2 grid gap-2">
            {lift.sets.map((set) => (
              <SetRow
                key={set.id}
                set={set}
                lift={lift}
                busy={busy}
                editing={editingId === set.id}
                onEdit={
                  mode === "student" && onEditSet
                    ? async (body) => {
                        await onEditSet(set.id, body);
                        setEditingId(null);
                      }
                    : undefined
                }
                onStartEdit={
                  mode === "student" && onEditSet ? () => setEditingId(set.id) : undefined
                }
                onCancelEdit={() => setEditingId(null)}
                onDelete={mode === "student" && onDeleteSet ? () => onDeleteSet(set.id) : undefined}
              />
            ))}
          </ul>
        )}
      </div>

      {mode === "student" && lastSetAt && canLogAnotherSet(lift) ? (
        <RestTimer key={lastSetAt} since={lastSetAt} isMainLift={prescription.isMainLift} />
      ) : null}

      {mode === "student" && onLog ? (
        canLogAnotherSet(lift) ? (
          <SetForm
            key={`${prescription.id}-${lift.nextSet.setNo}-${lift.nextSet.loadKg}`}
            lift={lift}
            busy={busy || editingId != null}
            onLog={onLog}
          />
        ) : (
          <p className="mt-4 text-sm text-muted-foreground">
            {prescription.volumeMode === "anchored"
              ? "強度／技術：組數固定為預設組數，不再加組。"
              : "容量課：不再加組。"}
          </p>
        )
      ) : null}

      {nextSession.length > 0 ? (
        <div className="mt-4 grid gap-2">
          <h4 className="text-sm font-medium">下一堂草稿</h4>
          {nextSession.map((item) => (
            <AdjustmentCard
              key={item.key}
              item={item}
              busy={busy}
              mode={mode}
              onReject={onReject}
              onApprove={onApprove}
            />
          ))}
        </div>
      ) : null}
    </article>
  );
}

function canLogAnotherSet(lift: LiftView): boolean {
  const prescription = lift.prescription;
  const working = lift.sets.filter((set) => set.isWorkingSet).length;
  if (prescription.volumeMode !== "capacity") {
    return working < prescription.defaultSets;
  }
  if (working < prescription.defaultSets) return true;
  const extra = lift.adjustments.find(
    (item) => item.ruleId === "R-ACC-RANGE" && item.status !== "rejected_by_student",
  );
  if (!extra) return false;
  return working < prescription.defaultSets + extra.extraSetsAllowed;
}


function SetRow({
  set,
  lift,
  busy,
  editing,
  onEdit,
  onStartEdit,
  onCancelEdit,
  onDelete,
}: {
  set: SetLog;
  lift: LiftView;
  busy: boolean;
  editing: boolean;
  onEdit?: (body: SetLogBody) => Promise<unknown>;
  onStartEdit?: () => void;
  onCancelEdit: () => void;
  onDelete?: () => Promise<unknown>;
}) {
  const [error, setError] = useState<string | null>(null);
  const scheme = lift.prescription.scheme;
  return (
    <li className="rounded-xl bg-white/[0.04] px-3 py-2.5 ring-1 ring-white/10">
      {editing && onEdit ? (
        <SetEditor
          title={`修改第 ${set.setNo} 組`}
          submitLabel="儲存修改"
          lift={lift}
          busy={busy}
          initial={{
            load: String(set.loadKg),
            reps: String(set.reps),
            rpe: String(set.rpe),
            working: set.isWorkingSet,
            qualityOk: set.qualityOk !== false,
            note: set.note,
          }}
          onSubmit={async (value) => {
            await onEdit({
              prescriptionId: lift.prescription.id,
              setNo: set.setNo,
              ...value,
            });
          }}
          onCancel={onCancelEdit}
        />
      ) : (
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-sm font-medium">
              第 {set.setNo} 組
              <span className="ml-2 font-normal text-muted-foreground">
                {set.isWorkingSet ? "正式組" : "熱身"}
              </span>
            </p>
            <p className="text-sm tabular-nums">
              {formatKg(set.loadKg)} kg × {set.reps} · RPE {formatKg(set.rpe)}
              {scheme === "3mrs" ? (set.qualityOk ? " · 品質合格" : " · 品質不合格") : ""}
            </p>
            {set.note ? <p className="text-xs text-muted-foreground">{set.note}</p> : null}
            <p className="text-[11px] text-muted-foreground">
              {formatTaipeiDateTime(set.completedAt)}
              {isPendingId(set.id) ? <span className="ml-2 text-brand">存在手機 · 待同步</span> : null}
            </p>
            {error ? (
              <p className="text-xs text-destructive" role="alert">
                {error}
              </p>
            ) : null}
          </div>
          {onStartEdit || onDelete ? (
            <div className="flex shrink-0 gap-1">
              {onStartEdit ? (
                <Button
                  type="button"
                  variant="ghost"
                  className="h-11 px-2 text-muted-foreground"
                  disabled={busy}
                  onClick={() => {
                    setError(null);
                    onStartEdit();
                  }}
                >
                  修改
                </Button>
              ) : null}
              {onDelete ? (
                <Button
                  type="button"
                  variant="ghost"
                  className="h-11 px-2 text-muted-foreground"
                  disabled={busy}
                  onClick={async () => {
                    setError(null);
                    try {
                      await onDelete();
                    } catch (caught) {
                      setError(caught instanceof Error ? caught.message : "刪除失敗");
                    }
                  }}
                >
                  刪除
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>
      )}
    </li>
  );
}

function SetForm({
  lift,
  busy,
  onLog,
}: {
  lift: LiftView;
  busy: boolean;
  onLog: (body: SetLogBody) => Promise<unknown>;
}) {
  const next = lift.nextSet;
  const extraHint =
    next.isExtra && lift.adjustments.some((item) => item.ruleId === "R-ACC-RANGE" && item.status !== "rejected_by_student")
      ? "這一組是加組。"
      : next.isExtra
        ? "已超過預設組數。多記的正式組會進入規則 B。"
        : "";

  return (
    <SetEditor
      className="mt-4"
      title={`記錄第 ${next.setNo} 組`}
      hint={extraHint}
      submitLabel="儲存這一組"
      lift={lift}
      busy={busy}
      initial={{
        load: String(next.loadKg),
        reps: String(next.reps),
        rpe: String(next.rpe),
        working: next.isWorkingSet,
        qualityOk: true,
        note: "",
      }}
      onSubmit={(value) =>
        onLog({
          prescriptionId: lift.prescription.id,
          setNo: next.setNo,
          ...value,
        })
      }
    />
  );
}

function SetEditor({
  className,
  title,
  hint,
  submitLabel,
  lift,
  busy,
  initial,
  onSubmit,
  onCancel,
}: {
  className?: string;
  title: string;
  hint?: string;
  submitLabel: string;
  lift: LiftView;
  busy: boolean;
  initial: {
    load: string;
    reps: string;
    rpe: string;
    working: boolean;
    qualityOk: boolean;
    note: string;
  };
  onSubmit: (body: Omit<SetLogBody, "prescriptionId" | "setNo">) => Promise<unknown>;
  onCancel?: () => void;
}) {
  const is3mrs = lift.prescription.scheme === "3mrs";
  const [load, setLoad] = useState(initial.load);
  const [reps, setReps] = useState(initial.reps);
  const [rpe, setRpe] = useState(initial.rpe);
  const [working, setWorking] = useState(initial.working);
  const [qualityOk, setQualityOk] = useState(initial.qualityOk);
  const [note, setNote] = useState(initial.note);
  const [error, setError] = useState<string | null>(null);
  const rangeHint = loadRangeHint(Number(load), lift.prescription.loadRangeMinKg, lift.prescription.loadRangeMaxKg);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    const parsed = parseSetForm({
      load,
      reps,
      rpe,
      note,
      isWorkingSet: working,
      qualityOk: is3mrs ? qualityOk : null,
      scheme: lift.prescription.scheme,
    });
    if (!parsed.ok) {
      setError(parsed.error);
      return;
    }
    try {
      await onSubmit(parsed.value);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "儲存失敗");
    }
  }

  return (
    <form className={`rounded-2xl bg-white/[0.04] p-3.5 ring-1 ring-white/10 ${className ?? ""}`} onSubmit={submit}>
      <div className="flex items-baseline justify-between gap-2">
        <h4 className="text-sm font-medium">{title}</h4>
        {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
      </div>
      <div className="mt-3 grid gap-3">
        <NumberField
          label="重量（kg）"
          value={load}
          onChange={setLoad}
          step={2.5}
          min={0}
          max={500}
          inputMode="decimal"
          decreaseLabel="減少重量"
          increaseLabel="增加重量"
        />
        <NumberField
          label="次數"
          value={reps}
          onChange={setReps}
          step={1}
          min={0}
          max={50}
          inputMode="numeric"
          decreaseLabel="減少次數"
          increaseLabel="增加次數"
        />
      </div>
      {rangeHint ? <p className="mt-2 text-xs leading-5 text-muted-foreground">{rangeHint}</p> : null}
      {lift.prescription.isMainLift ? (
        <div className="mt-2">
          <PlateHint loadKg={Number(load)} />
        </div>
      ) : null}
      <div className="mt-3">
        <RpePicker value={rpe} onChange={setRpe} />
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button
          type="button"
          className={`h-11 rounded-lg border text-sm ${working ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}
          onClick={() => setWorking(true)}
          aria-pressed={working}
        >
          正式組
        </button>
        <button
          type="button"
          className={`h-11 rounded-lg border text-sm ${!working ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}
          onClick={() => setWorking(false)}
          aria-pressed={!working}
        >
          熱身組
        </button>
      </div>
      {is3mrs ? (
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            className={`h-11 rounded-lg border text-sm ${qualityOk ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}
            onClick={() => setQualityOk(true)}
            aria-pressed={qualityOk}
          >
            品質合格
          </button>
          <button
            type="button"
            className={`h-11 rounded-lg border text-sm ${!qualityOk ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}
            onClick={() => setQualityOk(false)}
            aria-pressed={!qualityOk}
          >
            品質不合格
          </button>
        </div>
      ) : null}
      <label className="mt-3 grid gap-1.5 text-sm">
        <span>備註（選填）</span>
        <Input
          value={note}
          maxLength={300}
          onChange={(event) => setNote(event.target.value)}
          className="h-11 md:text-base"
        />
      </label>
      {error ? (
        <p className="mt-2 text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
      <div className="mt-3 flex gap-2">
        {onCancel ? (
          <Button type="button" variant="outline" className="h-11 flex-1" disabled={busy} onClick={onCancel}>
            取消
          </Button>
        ) : null}
        <Button type="submit" className="h-11 flex-1" disabled={busy}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}

function NumberField({
  label,
  value,
  onChange,
  step,
  min,
  max,
  inputMode,
  decreaseLabel,
  increaseLabel,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  step: number;
  min: number;
  max: number;
  inputMode: "decimal" | "numeric";
  decreaseLabel: string;
  increaseLabel: string;
}) {
  function bump(direction: -1 | 1) {
    const current = Number(value);
    const base = Number.isFinite(current) ? current : min;
    const next = Math.round((base + direction * step) * 1000) / 1000;
    const clamped = Math.min(max, Math.max(min, next));
    onChange(String(clamped));
  }

  return (
    <label className="grid gap-1.5 text-sm">
      <span>{label}</span>
      <div className="flex gap-1.5">
        <button
          type="button"
          className="h-11 w-11 shrink-0 rounded-lg border border-border text-lg"
          onClick={() => bump(-1)}
          aria-label={decreaseLabel}
        >
          −
        </button>
        <Input
          inputMode={inputMode}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="h-11 text-center text-base tabular-nums md:text-base"
        />
        <button
          type="button"
          className="h-11 w-11 shrink-0 rounded-lg border border-border text-lg"
          onClick={() => bump(1)}
          aria-label={increaseLabel}
        >
          +
        </button>
      </div>
    </label>
  );
}

function Tag({ children, accent = false }: { children: ReactNode; accent?: boolean }) {
  return (
    <span
      className={`rounded-md px-2 py-0.5 text-xs font-semibold tabular-nums ring-1 ${
        accent ? "text-brand ring-brand" : "text-muted-foreground ring-white/20"
      }`}
    >
      {children}
    </span>
  );
}
