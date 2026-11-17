"use client";

import { TIER_LABEL, tierOf } from "@/lib/exercise-tier";
import { useState, type FormEvent, type ReactNode } from "react";
import { AdjustmentCard } from "@/components/adjustment-card";
import { RestTimer, RpePicker } from "@/components/set-tools";
import { TopSetCheck } from "@/components/top-set-check";
import type { RirKey } from "@/lib/rpe-check";
import type { SpeedKey } from "@/lib/schedule-board";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  formatKg,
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
  onCheck,
  onApprove,
  editor,
  active = false,
  embedded = false,
}: {
  lift: LiftView;
  busy: boolean;
  mode: "student" | "coach";
  /** 左右滑時，正在看的這一頁。 */
  active?: boolean;
  /** 放在動作卡裡面：不再包一層卡片，也不重複顯示標題。 */
  embedded?: boolean;
  onLog?: (body: SetLogBody) => Promise<unknown>;
  onEditSet?: (id: string, body: SetLogBody) => Promise<unknown>;
  onDeleteSet?: (id: string) => Promise<unknown>;
  onReject?: (key: string) => Promise<unknown>;
  onAcceptStop?: (prescriptionId: string) => Promise<unknown>;
  onUndoStop?: (prescriptionId: string) => Promise<unknown>;
  /** 頂組速度／保留次數確認（不改 RPE）。 */
  onCheck?: (setId: string, speed: SpeedKey, rir: RirKey, velocityMs: number | null) => Promise<unknown>;
  onApprove?: (key: string) => Promise<unknown>;
  editor?: ReactNode;
}) {
  const prescription = lift.prescription;
  const sameDay = lift.adjustments.filter((item) => item.scope === "same_day");
  const nextSession = lift.adjustments.filter((item) => item.scope === "next_session");
  const capacity = prescription.volumeMode === "capacity" && prescription.maxExtraSets > 0;
  const setsText = capacity
    ? `${prescription.defaultSets}–${prescription.defaultSets + prescription.maxExtraSets} 組`
    : `${prescription.defaultSets} 組`;
  const timed = prescription.reps <= 1 && prescription.cue.includes("每組");
  const hasLoad = prescription.loadRangeMaxKg > 0;
  if (mode === "student") {
    return (
      <StudentFocus
        lift={lift}
        busy={busy}
        active={active}
        embedded={embedded}
        onLog={onLog}
        onEditSet={onEditSet}
        onDeleteSet={onDeleteSet}
        onReject={onReject}
        onAcceptStop={onAcceptStop}
        onUndoStop={onUndoStop}
        onCheck={onCheck}
      />
    );
  }

  return (
    <article className="glass-card p-5">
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
      {hasLoad ? (
        <p className="mt-2 text-[14px] text-muted-foreground">
          建議起手 {formatKg(prescription.plannedLoadKg)} kg
          {prescription.previousLoadKg != null ? ` · 上次 ${formatKg(prescription.previousLoadKg)} kg` : ""}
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
                lift={lift}
                busy={busy}
                editing={false}
                onCancelEdit={() => undefined}
              />
            ))}
          </ul>
        )}
      </div>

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

function StudentFocus({
  lift,
  busy,
  active,
  embedded = false,
  onLog,
  onEditSet,
  onDeleteSet,
  onReject,
  onAcceptStop,
  onUndoStop,
  onCheck,
}: {
  lift: LiftView;
  busy: boolean;
  active: boolean;
  embedded?: boolean;
  onLog?: (body: SetLogBody) => Promise<unknown>;
  onEditSet?: (id: string, body: SetLogBody) => Promise<unknown>;
  onDeleteSet?: (id: string) => Promise<unknown>;
  onReject?: (key: string) => Promise<unknown>;
  onAcceptStop?: (prescriptionId: string) => Promise<unknown>;
  onUndoStop?: (prescriptionId: string) => Promise<unknown>;
  onCheck?: (setId: string, speed: SpeedKey, rir: RirKey, velocityMs: number | null) => Promise<unknown>;
}) {
  const prescription = lift.prescription;
  const [editingId, setEditingId] = useState<string | null>(null);
  const [warmupOpen, setWarmupOpen] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [videoOpen, setVideoOpen] = useState(false);
  const working = lift.sets.filter((set) => set.isWorkingSet);
  const warmup = lift.sets.filter((set) => !set.isWorkingSet);
  const noted = lift.sets.filter((set) => set.note.trim());
  const hasLoad = prescription.loadRangeMaxKg > 0;
  const capacity = prescription.volumeMode === "capacity" && prescription.maxExtraSets > 0;
  const setsText = capacity
    ? `${prescription.defaultSets}–${prescription.defaultSets + prescription.maxExtraSets} × ${prescription.reps}`
    : `${prescription.defaultSets} × ${prescription.reps}`;
  const lastSetAt = lift.sets.reduce<string | null>(
    (latest, set) => (latest == null || set.completedAt > latest ? set.completedAt : latest),
    null,
  );

  return (
    <article className={embedded ? "" : `glass-card p-4 rb-tier-${tierOf(prescription)} ${active ? "rb-card-now" : ""}`}>
      {embedded ? null : <h3 className="text-[24px] leading-tight font-semibold tracking-tight">{prescription.exercise}</h3>}
      <div className="mt-2 flex flex-wrap gap-1.5">
        <Tag>{TIER_LABEL[tierOf(prescription)]}</Tag>
        <Tag>{setsText}</Tag>
        <Tag accent>RPE {formatKg(prescription.targetRpe)}</Tag>
        {hasLoad ? (
          <Tag>
            {formatKg(prescription.loadRangeMinKg)}–{formatKg(prescription.loadRangeMaxKg)}
          </Tag>
        ) : null}
      </div>
      {lift.lastSession ? (
        <p className="mt-3 flex flex-wrap items-center gap-2 text-[14px] text-muted-foreground">
          <span className="rounded-md bg-black/10 px-2 py-0.5">上次</span>
          <span className="rb-num text-foreground/90">{formatLastSession(lift.lastSession.sets)}</span>
        </p>
      ) : null}
      {prescription.cue ? <p className="mt-3 text-[16px] leading-6 text-muted-foreground">{prescription.cue}</p> : null}
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[14px] text-muted-foreground">
        {warmup.length > 0 ? (
          <button type="button" className="underline-offset-4 hover:underline" onClick={() => setWarmupOpen((open) => !open)}>
            {warmupOpen ? "收起熱身" : `熱身 ${warmup.length}`}
          </button>
        ) : null}
        <button type="button" className="underline-offset-4 hover:underline" onClick={() => setNotesOpen((open) => !open)}>
          {notesOpen ? "收起備註" : "備註"}
        </button>
        <button type="button" className="underline-offset-4 hover:underline" onClick={() => setVideoOpen((open) => !open)}>
          {videoOpen ? "收起拍攝角度" : "拍攝角度"}
        </button>
      </div>
      {warmupOpen ? (
        <ul className="mt-2 grid gap-2">
          {warmup.length === 0 ? <li className="text-[14px] text-muted-foreground">這一項還沒有熱身組。</li> : null}
          {warmup.map((set) => (
            <SetRow
              key={set.id}
              set={set}
              lift={lift}
              busy={busy}
              editing={editingId === set.id}
              onEdit={
                onEditSet
                  ? async (body) => {
                      await onEditSet(set.id, body);
                      setEditingId(null);
                    }
                  : undefined
              }
              onStartEdit={onEditSet ? () => setEditingId(set.id) : undefined}
              onCancelEdit={() => setEditingId(null)}
              onDelete={onDeleteSet ? () => onDeleteSet(set.id) : undefined}
            />
          ))}
        </ul>
      ) : null}
      {notesOpen ? (
        <ul className="mt-2 grid gap-1 text-[14px] text-muted-foreground">
          {noted.length === 0 ? <li>這一項還沒有備註。</li> : null}
          {noted.map((set) => (
            <li key={set.id}>
              第 {set.setNo} 組 · {set.note}
            </li>
          ))}
        </ul>
      ) : null}
      {videoOpen ? (
        <p className="mt-2 text-[14px] leading-5 text-muted-foreground">
          從側面約 45 度拍全身，槓鈴和腳都要入鏡。
        </p>
      ) : null}

      <ul className="mt-3 grid gap-2">
        {working.length === 0 ? <li className="text-[14px] text-muted-foreground">還沒有正式組。</li> : null}
        {working.map((set) => (
          <SetRow
            key={set.id}
            set={set}
            lift={lift}
            busy={busy}
            done
            editing={editingId === set.id}
            onEdit={
              onEditSet
                ? async (body) => {
                    await onEditSet(set.id, body);
                    setEditingId(null);
                  }
                : undefined
            }
            onStartEdit={onEditSet ? () => setEditingId(set.id) : undefined}
            onCancelEdit={() => setEditingId(null)}
            onDelete={onDeleteSet ? () => onDeleteSet(set.id) : undefined}
          />
        ))}
      </ul>

      {onCheck ? (
        <div className="mt-3">
          <TopSetCheck lift={lift} busy={busy} onCheck={async (id, speed, rir, velocityMs) => void (await onCheck(id, speed, rir, velocityMs))} />
        </div>
      ) : null}

      {lift.adjustments.length > 0 ? (
        <div className="mt-3 grid gap-2">
          {lift.adjustments.map((item) => (
            <AdjustmentCard
              key={item.key}
              item={item}
              busy={busy}
              mode="student"
              acceptedEarlyStop={lift.acceptedEarlyStop}
              onReject={onReject}
              onAcceptStop={onAcceptStop ? () => onAcceptStop(prescription.id) : undefined}
              onUndoStop={onUndoStop ? () => onUndoStop(prescription.id) : undefined}
            />
          ))}
        </div>
      ) : null}

      {lastSetAt && canLogAnotherSet(lift) ? (
        <RestTimer key={lastSetAt} since={lastSetAt} isMainLift={prescription.isMainLift} />
      ) : null}

      {onLog ? (
        canLogAnotherSet(lift) ? (
          <SetForm
            key={`${prescription.id}-${lift.nextSet.setNo}-${lift.nextSet.loadKg}`}
            lift={lift}
            busy={busy || editingId != null}
            onLog={onLog}
          />
        ) : (
          <p className="mt-3 text-[14px] text-muted-foreground">這一項的組數已記完。</p>
        )
      ) : null}
    </article>
  );
}

/** 例：135×5 ×3 @6.5/7/7（重量次數都一樣時合併）。 */
export function formatLastSession(sets: { loadKg: number; reps: number; rpe: number }[]): string {
  if (sets.length === 0) return "";
  const same = sets.every((set) => set.loadKg === sets[0].loadKg && set.reps === sets[0].reps);
  const rpes = sets.map((set) => formatKg(set.rpe)).join("/");
  const at = sets.every((set) => set.rpe > 0) ? ` @${rpes}` : "";
  if (same) return `${formatKg(sets[0].loadKg)}×${sets[0].reps}${sets.length > 1 ? ` ×${sets.length}` : ""}${at}`;
  return sets.map((set) => `${formatKg(set.loadKg)}×${set.reps}${set.rpe > 0 ? ` @${formatKg(set.rpe)}` : ""}`).join("，");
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
  done = false,
  onEdit,
  onStartEdit,
  onCancelEdit,
  onDelete,
}: {
  set: SetLog;
  lift: LiftView;
  busy: boolean;
  editing: boolean;
  done?: boolean;
  onEdit?: (body: SetLogBody) => Promise<unknown>;
  onStartEdit?: () => void;
  onCancelEdit: () => void;
  onDelete?: () => Promise<unknown>;
}) {
  const [error, setError] = useState<string | null>(null);
  const scheme = lift.prescription.scheme;
  return (
    <li className={done && !editing ? "rb-row-done flex items-center gap-3 rounded-xl px-3 py-2" : "rounded-xl bg-black/10 px-3 py-2.5"}>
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
        <div className="flex min-w-0 flex-1 items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="rb-num text-[16px]">
              {formatKg(set.loadKg)} × {set.reps}
              <span className="ml-2 text-[14px] text-done">RPE {formatKg(set.rpe)}</span>
            </p>
            {scheme === "3mrs" ? (
              <p className="text-[14px] text-muted-foreground">{set.qualityOk ? "品質合格" : "品質不合格"}</p>
            ) : null}
            {isPendingId(set.id) ? <p className="text-[14px] text-brand">待同步</p> : null}
            {error ? (
              <p className="text-[14px] text-destructive" role="alert">
                {error}
              </p>
            ) : null}
          </div>
          {done ? (
            <svg viewBox="0 0 24 24" className="size-4 shrink-0 text-done" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
              <path d="M5 12.5l4.5 4.5L19 7" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          ) : null}
          {onStartEdit || onDelete ? (
            <div className="flex shrink-0 gap-1">
              {onStartEdit ? (
                <Button
                  type="button"
                  variant="ghost"
                  className="h-11 px-2 text-[14px] text-muted-foreground"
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
                  className="h-11 px-2 text-[14px] text-muted-foreground"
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

  return (
    <SetEditor
      className="mt-4"
      title={`第 ${next.setNo} 組`}
      hint="點 RPE 就存這一組"
      submitLabel="儲存這一組"
      saveOnRpe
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
  saveOnRpe = false,
  onSubmit,
  onCancel,
}: {
  className?: string;
  /** true：點 RPE 就存這一組（記新的一組用）。 */
  saveOnRpe?: boolean;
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
  const [noteOpen, setNoteOpen] = useState(initial.note.trim() !== "");
  const [error, setError] = useState<string | null>(null);
  const rangeHint = loadRangeHint(Number(load), lift.prescription.loadRangeMinKg, lift.prescription.loadRangeMaxKg);

  async function submit(event: FormEvent) {
    event.preventDefault();
    await save(rpe);
  }

  async function save(rpeValue: string) {
    setError(null);
    const parsed = parseSetForm({
      load,
      reps,
      rpe: rpeValue,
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
      {rangeHint ? <p className="mt-2 text-[14px] text-destructive">超出建議範圍</p> : null}
      <div className="mt-3">
        <RpePicker
          value={rpe}
          onChange={setRpe}
          onPick={saveOnRpe ? (value) => void save(value) : undefined}
          targetRpe={lift.prescription.targetRpe}
          profile={lift.rpeProfile}
        />
      </div>
      <button
        type="button"
        className="mt-3 text-[14px] text-muted-foreground underline-offset-4 hover:underline"
        aria-pressed={working}
        onClick={() => setWorking((value) => !value)}
      >
        {working ? "這一組是熱身" : "改回正式組"}
      </button>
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
      <div className="mt-3">
        <button
          type="button"
          className="text-[14px] text-muted-foreground underline-offset-4 hover:underline"
          aria-expanded={noteOpen}
          onClick={() => setNoteOpen((open) => !open)}
        >
          {noteOpen ? "收起備註" : "備註"}
        </button>
        {noteOpen ? (
          <Input
            value={note}
            maxLength={300}
            onChange={(event) => setNote(event.target.value)}
            aria-label="備註"
            className="mt-2 h-11 text-[16px] md:text-[16px]"
          />
        ) : null}
      </div>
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
        {saveOnRpe ? null : (
          <Button type="submit" className="h-11 flex-1 bg-brand text-black hover:bg-brand/90" disabled={busy}>
            {submitLabel}
          </Button>
        )}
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
