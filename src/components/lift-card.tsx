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
import { isPendingId } from "@/lib/offline-queue";
import type { LiftView } from "@/lib/session-view";

export function LiftCard({
  lift,
  busy,
  mode,
  onLog,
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
  onLog?: (body: {
    prescriptionId: string;
    setNo: number;
    isWorkingSet: boolean;
    loadKg: number;
    reps: number;
    rpe: number;
    qualityOk: boolean | null;
    note: string;
  }) => Promise<unknown>;
  onDeleteSet?: (id: string) => Promise<unknown>;
  onReject?: (key: string) => Promise<unknown>;
  onAcceptStop?: (prescriptionId: string) => Promise<unknown>;
  onUndoStop?: (prescriptionId: string) => Promise<unknown>;
  onApprove?: (key: string) => Promise<unknown>;
  editor?: ReactNode;
}) {
  const prescription = lift.prescription;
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
                scheme={prescription.scheme}
                busy={busy}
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
            busy={busy}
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
  scheme,
  busy,
  onDelete,
}: {
  set: SetLog;
  scheme: "standard" | "3mrs";
  busy: boolean;
  onDelete?: () => Promise<unknown>;
}) {
  const [error, setError] = useState<string | null>(null);
  return (
    <li className="flex items-start justify-between gap-3 rounded-xl bg-white/[0.04] px-3 py-2.5 ring-1 ring-white/10">
      <div>
        <p className="text-sm font-medium">
          第 {set.setNo} 組
          <span className="ml-2 font-normal text-muted-foreground">
            {set.isWorkingSet ? "正式組" : "熱身"}
          </span>
        </p>
        <p className="text-sm tabular-nums">
          {formatKg(set.loadKg)} kg × {set.reps} · RPE {formatKg(set.rpe)}
          {scheme === "3mrs"
            ? set.qualityOk
              ? " · 品質合格"
              : " · 品質不合格"
            : ""}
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
      {onDelete ? (
        <Button
          type="button"
          variant="ghost"
          className="h-9 px-2 text-muted-foreground"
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
  onLog: (body: {
    prescriptionId: string;
    setNo: number;
    isWorkingSet: boolean;
    loadKg: number;
    reps: number;
    rpe: number;
    qualityOk: boolean | null;
    note: string;
  }) => Promise<unknown>;
}) {
  const next = lift.nextSet;
  const is3mrs = lift.prescription.scheme === "3mrs";
  const [load, setLoad] = useState(String(next.loadKg));
  const [reps, setReps] = useState(String(next.reps));
  const [rpe, setRpe] = useState(String(next.rpe));
  const [working, setWorking] = useState(next.isWorkingSet);
  const [qualityOk, setQualityOk] = useState(true);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  const extraHint =
    next.isExtra && lift.adjustments.some((item) => item.ruleId === "R-ACC-RANGE" && item.status !== "rejected_by_student")
      ? "這一組是加組。"
      : next.isExtra
        ? "已超過預設組數。多記的正式組會進入規則 B。"
        : "";

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      await onLog({
        prescriptionId: lift.prescription.id,
        setNo: next.setNo,
        isWorkingSet: working,
        loadKg: Number(load),
        reps: Number(reps),
        rpe: Number(rpe),
        qualityOk: is3mrs ? qualityOk : null,
        note,
      });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "儲存失敗");
    }
  }

  return (
    <form className="mt-4 rounded-2xl bg-white/[0.04] p-3.5 ring-1 ring-white/10" onSubmit={submit}>
      <div className="flex items-baseline justify-between gap-2">
        <h4 className="text-sm font-medium">記錄第 {next.setNo} 組</h4>
        {extraHint ? <p className="text-xs text-muted-foreground">{extraHint}</p> : null}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3">
        <label className="grid gap-1.5 text-sm">
          <span>重量（kg）</span>
          <Input
            inputMode="decimal"
            value={load}
            onChange={(event) => setLoad(event.target.value)}
            className="h-11 text-base tabular-nums md:text-base"
            required
          />
        </label>
        <label className="grid gap-1.5 text-sm">
          <span>次數</span>
          <Input
            inputMode="numeric"
            value={reps}
            onChange={(event) => setReps(event.target.value)}
            className="h-11 text-base tabular-nums md:text-base"
            required
          />
        </label>
      </div>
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
      <Button type="submit" className="mt-3 h-11 w-full" disabled={busy}>
        儲存這一組
      </Button>
    </form>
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
