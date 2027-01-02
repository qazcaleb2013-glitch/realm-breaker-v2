"use client";

import { useEffect, useRef, useState } from "react";
import { LastWeekButton } from "@/components/exercise-history-sheet";
import { PrCelebrate } from "@/components/pr-celebrate";
import { InsertSetRow, RIR_OPTIONS, RPE_OPTIONS, SetEditRow } from "@/components/student-set-controls";
import { ErrorList } from "@/components/shell";
import { api, ApiError, kg } from "@/lib/client";
import { pastSetLabel } from "@/lib/effort";
import { haptic } from "@/lib/haptics";
import { rpeDefinition, validateLoadKg, validateReps, validateRir, validateRpe } from "@/lib/input-validation";
import type { Reminder } from "@/lib/last-time";
import type { PrEvent } from "@/lib/pr";
import { forgetSent, rememberSent } from "@/lib/sent-sets";
import { missingSetNos } from "@/lib/set-insert";
import { enqueueSet, isNetworkError, newClientId, usePendingSets } from "@/lib/set-queue";
import {
  describeCurrentSet,
  describeSetProgress,
  formatStudentPrescriptionCompact,
  formatStudentPrescriptionLines,
  isTopSetRx,
  workingSetBadge,
} from "@/lib/student-prescription";
import type { Prescription, SetLog } from "@/lib/types";

/**
 * 08 日誌模式卡片（高密度專業表格版，選配於學員設定開啟）：
 * - 一屏顯示所有已記錄組數、當前輸入列、剩餘計畫組數與上週同日對照；
 * - 點擊任何已記錄列即可原地修改重量、次數、RPE 並儲存或刪除；
 * - 非目前動作預設收合為緊湊預覽，含「帶入上週」一鍵展開並填入重量。
 */
export function LogModeExerciseCard({
  index,
  rx,
  sets,
  reminder,
  substitution,
  coachStep,
  isCurrent,
  onShowHistory,
  onLogged,
  reload,
}: {
  index: number;
  rx: Prescription;
  sets: SetLog[];
  reminder: Reminder | null;
  substitution: { exercise: string } | null;
  coachStep: number | null;
  isCurrent: boolean;
  onShowHistory: () => void;
  onLogged: (isMain: boolean) => void;
  reload: () => void;
}) {
  const effort = rx.effort ?? "rpe";
  const hasRange = rx.isMain && rx.loadMaxKg > rx.loadMinKg;
  const subName = substitution?.exercise ?? "";
  const [expanded, setExpanded] = useState(isCurrent);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [insertOpen, setInsertOpen] = useState(false);
  const [insertPos, setInsertPos] = useState<number | undefined>(undefined);
  const [pendingDelete, setPendingDelete] = useState<{ id: string; setNo: number; left: number } | null>(null);
  const deleteTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => { if (deleteTimer.current) clearTimeout(deleteTimer.current); }, []);
  useEffect(() => {
    if (!pendingDelete) return;
    const t = setInterval(() => setPendingDelete((pd) => (pd && pd.left > 1 ? { ...pd, left: pd.left - 1 } : pd)), 1000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingDelete?.id]);

  const visibleSets = pendingDelete ? sets.filter((s) => s.id !== pendingDelete.id) : sets;
  const workingSets = visibleSets.filter((s) => s.isWorking);
  const done = workingSets.length;
  const need = rx.sets;
  const missingNos = pendingDelete ? [] : missingSetNos(visibleSets.map((s) => s.setNo));
  const pending = usePendingSets().filter((p) => p.body.prescriptionId === rx.id);

  const lastTime =
    reminder?.kind === "same-day" && typeof reminder.dayNo === "number" && Array.isArray(reminder.sets)
      ? reminder
      : null;
  const lastWorking = lastTime?.sets.filter((x) => x.isWorking) ?? [];
  const lastWarmups = lastTime?.sets.filter((x) => !x.isWorking) ?? [];
  const lastPast = lastWorking[lastWorking.length - 1] ?? lastTime?.sets[lastTime.sets.length - 1];

  const isTop = isTopSetRx(rx);
  const topKgLogged = workingSets[0]?.loadKg ?? null;
  const lastWorkingSet = workingSets[workingSets.length - 1];
  const pendingWorkingCount = pending.filter((p) => p.body.isWorking !== false).length;
  const currentSet = describeCurrentSet(rx, workingSets, { coachStep, pendingWorkingCount });
  const progress = describeSetProgress(rx, done);
  const rxLines = formatStudentPrescriptionLines(rx, { topKgLogged, coachStep });
  const rpeDefault = isTop ? String(currentSet.targetRpe) : String(lastWorkingSet?.rpe ?? rx.targetRpe);
  const lastPastInRange =
    lastPast && hasRange ? lastPast.loadKg >= rx.loadMinKg && lastPast.loadKg <= rx.loadMaxKg : Boolean(lastPast);
  const startKg = isTop
    ? (currentSet.suggestedLoadKg ?? lastWorking[0]?.loadKg ?? null)
    : lastWorkingSet?.loadKg ?? (lastPastInRange ? lastPast?.loadKg : null) ?? (hasRange ? currentSet.suggestedLoadKg ?? rx.plannedKg : lastPast?.loadKg ?? null);

  const [load, setLoad] = useState(startKg === null ? "" : String(startKg));
  const [reps, setReps] = useState(String(isTop ? currentSet.targetReps : lastWorkingSet?.reps ?? rx.reps));
  const [rpe, setRpe] = useState(rpeDefault);
  const [rpePicked, setRpePicked] = useState(false);
  const [rir, setRir] = useState(String(lastWorkingSet?.rir ?? rx.targetRir ?? 2));
  const [mrs, setMrs] = useState<boolean>(lastWorkingSet?.mrs ?? true);
  const [working, setWorking] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [optimistic, setOptimistic] = useState(0);
  const [pr, setPr] = useState<PrEvent | null>(null);

  const loadError = validateLoadKg(load, { allowZero: !rx.isMain });
  const repsError = validateReps(reps);
  const effortError = effort === "rir" ? validateRir(rir) : effort === "mrs" ? undefined : validateRpe(rpe);
  const canRecord = !loadError && !repsError && !effortError;

  const activeWorkNo = done + optimistic + pendingWorkingCount + 1;
  const plannedNextSets = Math.max(0, need - activeWorkNo);
  const targetRpe = currentSet.targetRpe;
  const targetRpeFor = (s: SetLog) => (isTop && workingSets[0]?.id !== s.id ? rx.backoffRpe ?? rx.targetRpe : rx.targetRpe);
  const compactDef = effort === "rpe" && rpe !== "" ? rpeDefinition(Number(rpe))?.split("\n")[0] : undefined;

  const applyLastWeekSet = (t?: { loadKg: number; reps: number; rpe: number; rir: number | null; mrs: boolean | null }) => {
    const pick = t ?? lastWorking[Math.min(done, Math.max(0, lastWorking.length - 1))] ?? lastPast;
    if (!pick) return;
    setLoad(String(pick.loadKg));
    setReps(String(pick.reps));
    if (effort === "rir" && pick.rir !== null) setRir(String(pick.rir));
    else if (effort === "mrs" && pick.mrs !== null) setMrs(pick.mrs);
    else if (effort === "rpe") setRpe(String(pick.rpe));
    setExpanded(true);
  };

  async function add() {
    if (!canRecord) return;
    setBusy(true);
    setError("");
    const base = {
      prescriptionId: rx.id,
      loadKg: Number(load),
      reps: Number(reps),
      isWorking: working,
      ...(subName ? { substitute: subName } : {}),
    };
    const body =
      effort === "rir"
        ? { ...base, rir: Number(rir) }
        : effort === "mrs"
          ? { ...base, mrs }
          : { ...base, rpe: Number(rpe), rpeSource: rpePicked ? "picked" : "default" };
    setRpePicked(false);
    const payload = { ...body, clientId: newClientId() };
    const counts = payload.isWorking !== false;
    if (counts) {
      setOptimistic((n) => n + 1);
      onLogged(rx.isMain);
    }
    haptic("success");
    try {
      const r = await api<{ pr?: PrEvent | null; set?: SetLog }>("/api/student/sets", { body: payload, timeoutMs: 30000 });
      if (r.pr) {
        haptic("strong");
        setPr(r.pr);
      }
      if (r.set) rememberSent(rx.dayId, payload, r.set);
      await reload();
    } catch (e) {
      if (counts) setOptimistic((n) => Math.max(0, n - 1));
      if (isNetworkError(e)) {
        enqueueSet(payload, rx.dayId);
        setError("目前連不上網路，這一組先存在手機，連線後會自動補送。");
      } else {
        setError(e instanceof ApiError ? e.message : "儲存失敗");
      }
    }
    setBusy(false);
  }

  const startDelete = (s: SetLog) => {
    setEditingId(null);
    setPendingDelete({ id: s.id, setNo: s.setNo, left: 10 });
    deleteTimer.current = setTimeout(() => {
      void fireDelete(s.id);
    }, 10000);
  };
  const fireDelete = async (id: string) => {
    deleteTimer.current = null;
    setPendingDelete(null);
    forgetSent(id);
    try {
      await api(`/api/student/sets?id=${id}`, { method: "DELETE" });
      await reload();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "刪除失敗，請再試一次。");
    }
  };
  const undoDelete = () => {
    if (deleteTimer.current) clearTimeout(deleteTimer.current);
    deleteTimer.current = null;
    setPendingDelete(null);
  };

  // 收合預覽（非當前動作或已完成動作）
  if (!expanded) {
    return (
      <section
        id={`rx-${rx.id}`}
        className="border-b border-[var(--rule)] py-3"
      >
        <button
          type="button"
          onClick={() => setExpanded(true)}
          className="flex min-h-11 w-full items-center justify-between gap-2 text-left"
        >
          <div className="flex min-w-0 items-baseline gap-2">
            <span className="truncate text-[15px] font-medium text-[var(--text-primary)]">
              {done >= need ? "✓ " : `${index + 1}. `}
              {subName || rx.exercise}
            </span>
            {rx.isMain && <span className="shrink-0 font-mono text-[10.5px] font-semibold text-[var(--accent)]">主項</span>}
            <span className="min-w-0 truncate font-mono text-xs tabular-nums text-[var(--text-muted)]">
              {formatStudentPrescriptionCompact(rx)}
            </span>
          </div>
          <span className="shrink-0 font-mono text-xs font-medium tabular-nums text-[var(--text-muted)]">
            {progress.primaryLabel} ▾
          </span>
        </button>
        {lastWorking.length > 0 && done < need && (
          <div className="mt-1 flex items-center justify-between gap-2 text-xs tabular-nums">
            <span className="truncate text-[var(--text-muted)]">
              上週 D{lastTime?.dayNo}：{pastSetLabel(effort, lastWorking[0])}（{lastWorking.length} 組）
            </span>
            <button
              type="button"
              onClick={() => applyLastWeekSet(lastWorking[0])}
              className="shrink-0 font-medium text-[var(--text-primary)] underline decoration-[var(--rule-strong)] underline-offset-4 hover:text-[var(--accent)]"
            >
              帶入上週
            </button>
          </div>
        )}
      </section>
    );
  }

  let workCounter = 0;
  let warmupCounter = 0;

  return (
    <section
      id={`rx-${rx.id}`}
      className="border-b border-[var(--rule)] py-4"
    >
      {pr && <PrCelebrate pr={pr} onClose={() => setPr(null)} />}

      {/* 動作標題列 */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-1.5">
            <h2 className="text-base font-extrabold text-ink">
              {index + 1}. {subName || rx.exercise}
            </h2>
            {rx.isMain && <span className="font-mono text-[10.5px] font-semibold text-[var(--accent)]">主項</span>}
          </div>
          <div className="mt-1 space-y-0.5 text-[11.5px] leading-relaxed tabular-nums text-muted">
            {rxLines.map((line) => (
              <p key={line.key} className="break-words">
                {line.text}
              </p>
            ))}
          </div>
          {rx.note && <p className="mt-0.5 text-[11px] text-muted">教練提醒：{rx.note}</p>}
        </div>
        <button
          type="button"
          onClick={() => setExpanded(false)}
          className="shrink-0 text-right text-xs font-extrabold tabular-nums text-brand"
        >
          <span>{progress.primaryLabel} ▴</span>
          {progress.breakdownLabel && (
            <span className="mt-0.5 block font-mono text-[10.5px] font-normal text-muted">
              {progress.breakdownLabel}
            </span>
          )}
        </button>
      </div>
      <div className="mt-1.5 flex justify-end">
        <LastWeekButton exercise={subName || rx.exercise} onOpen={onShowHistory} />
      </div>
      <p className="mt-1.5 text-[11.5px] font-semibold text-ink">
        {working ? currentSet.headerLabel : "熱身組輸入"}
      </p>

      {/* 高密度專業表格：所有已做組數 + 當前輸入列 + 後續組數預覽 */}
      <div className="mt-2 overflow-x-auto">
        <table className="w-full border-collapse text-xs tabular-nums">
          <thead>
            <tr className="border-b border-line text-left text-[10.5px] font-bold text-muted">
              <th className="w-7 py-1.5 pr-1">組</th>
              <th className="py-1.5 pr-1">上週</th>
              <th className="py-1.5 pr-1">重量 kg</th>
              <th className="py-1.5 pr-1">次數</th>
              <th className="py-1.5 pr-1">{effort === "rir" ? "RIR" : effort === "mrs" ? "力竭" : "RPE"}</th>
              <th className="w-8 py-1.5 text-center">記</th>
            </tr>
          </thead>
          <tbody>
            {visibleSets.map((s) => {
              const prevMatch = s.isWorking ? lastWorking[workCounter++] : lastWarmups[warmupCounter++];
              const dispNo = s.isWorking ? workingSetBadge(rx, workCounter) : "熱";
              if (editingId === s.id) {
                return (
                  <tr key={s.id}>
                    <td colSpan={6} className="py-1.5">
                      <SetEditRow
                        s={s}
                        effort={effort}
                        isMain={rx.isMain}
                        deleteDisabled={pendingDelete !== null}
                        onCancel={() => setEditingId(null)}
                        onSaved={async () => {
                          setEditingId(null);
                          await reload();
                        }}
                        onDelete={() => startDelete(s)}
                      />
                    </td>
                  </tr>
                );
              }
              const rpeHigh = s.isWorking && effort === "rpe" && s.rpe > targetRpeFor(s);
              return (
                <tr
                  key={s.id}
                  onClick={() => setEditingId(s.id)}
                  className="cursor-pointer border-b border-line/70 transition hover:bg-sub/60"
                  title="點擊原地修改這一組"
                >
                  <td className={`py-2 pr-1 font-extrabold ${s.isWorking ? "text-ok" : "text-muted"}`}>{dispNo}</td>
                  <td className="py-2 pr-1 text-[11px] text-muted">
                    {prevMatch ? `${kg(prevMatch.loadKg)}×${prevMatch.reps}` : "無"}
                  </td>
                  <td className={`py-2 pr-1 font-bold ${s.isWorking ? "text-ink" : "text-muted"}`}>{kg(s.loadKg)}</td>
                  <td className={`py-2 pr-1 font-bold ${s.isWorking ? "text-ink" : "text-muted"}`}>{s.reps}</td>
                  <td
                    className={`py-2 pr-1 font-bold ${
                      rpeHigh ? "text-warn" : s.isWorking ? "text-ok" : "text-muted"
                    }`}
                  >
                    {effort === "rpe" ? s.rpe : effort === "rir" ? (s.rir ?? "無") : s.mrs ? "到" : "未"}
                  </td>
                  <td className="py-2 text-center">
                    <span className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-ok/40 bg-ok/15 text-[11px] font-extrabold text-ok">
                      ✓
                    </span>
                  </td>
                </tr>
              );
            })}

            {pending.map((p) => (
              <tr key={p.clientId} className="border-b border-line/70 text-muted">
                <td className="py-1.5 pr-1 font-bold text-warn">…</td>
                <td className="py-1.5 pr-1 text-[11px]">待同步</td>
                <td className="py-1.5 pr-1">{kg(p.body.loadKg)}</td>
                <td className="py-1.5 pr-1">{p.body.reps}</td>
                <td className="py-1.5 pr-1">待傳</td>
                <td className="py-1.5 text-center text-warn">•</td>
              </tr>
            ))}

            {/* 當前輸入列 */}
            <tr className="border-b border-brand/40 bg-brand-soft/60">
              <td className="whitespace-nowrap py-2 pr-1 font-black text-brand">
                {working ? workingSetBadge(rx, activeWorkNo) : "熱"}
              </td>
              <td className="py-2 pr-1 text-[11px]">
                {(() => {
                  const m = working ? lastWorking[activeWorkNo - 1] ?? lastPast : lastWarmups[0];
                  if (!m) return <span className="text-muted">無</span>;
                  return (
                    <button
                      type="button"
                      onClick={() => applyLastWeekSet(m)}
                      className="text-left text-muted underline decoration-line underline-offset-2 hover:text-brand"
                      title="點一下帶入上週重量與次數"
                    >
                      {kg(m.loadKg)}×{m.reps}
                    </button>
                  );
                })()}
              </td>
              <td className="py-1.5 pr-1">
                <input
                  aria-label="重量 kg"
                  inputMode="decimal"
                  placeholder={rx.isMain ? "重量" : "0"}
                  value={load}
                  onChange={(e) => setLoad(e.target.value)}
                  className={`h-8 w-16 rounded-md border bg-bg px-1.5 text-center text-sm font-extrabold text-ink outline-none ${
                    loadError ? "border-[#ef4444]" : "border-brand/70"
                  }`}
                />
              </td>
              <td className="py-1.5 pr-1">
                <input
                  aria-label="次數"
                  inputMode="numeric"
                  value={reps}
                  onChange={(e) => setReps(e.target.value)}
                  className={`h-8 w-11 rounded-md border bg-bg px-1 text-center text-sm font-extrabold text-ink outline-none ${
                    repsError ? "border-[#ef4444]" : "border-line focus:border-brand"
                  }`}
                />
              </td>
              <td className="py-1.5 pr-1">
                <span className="inline-flex h-8 min-w-10 items-center justify-center rounded-md border border-brand/60 bg-bg px-1.5 text-sm font-extrabold text-brand">
                  {effort === "rpe" ? rpe : effort === "rir" ? rir : mrs ? "到" : "未"}
                </span>
              </td>
              <td className="py-1.5 text-center">
                <button
                  type="button"
                  onClick={() => void add()}
                  disabled={busy || !canRecord}
                  aria-label={`記錄第 ${activeWorkNo} 組`}
                  className="btn-primary inline-flex h-7 w-7 items-center justify-center rounded-md text-xs font-black disabled:opacity-40"
                >
                  ✓
                </button>
              </td>
            </tr>

            {/* 後續待做組數預覽列 */}
            {Array.from({ length: plannedNextSets }, (_, i) => {
              const setIdx = activeWorkNo + i + 1;
              const prev = lastWorking[setIdx - 1] ?? lastPast;
              const rowRpe = isTop && setIdx > 1 ? rx.backoffRpe ?? rx.targetRpe : rx.targetRpe;
              const rowLoad = isTop && setIdx > 1
                ? (currentSet.calculatedBackoffKg !== null ? kg(currentSet.calculatedBackoffKg) : `頂組 ${rx.backoffPct ?? 85}%`)
                : (load || (hasRange ? kg(rx.plannedKg) : "自選"));
              return (
                <tr key={`plan-${setIdx}`} className="border-b border-line/50 text-muted/75">
                  <td className="whitespace-nowrap py-1.5 pr-1 font-bold">{workingSetBadge(rx, setIdx)}</td>
                  <td className="py-1.5 pr-1 text-[11px]">{prev ? `${kg(prev.loadKg)}×${prev.reps}` : "無"}</td>
                  <td className="py-1.5 pr-1">{rowLoad}</td>
                  <td className="py-1.5 pr-1">{rx.reps}</td>
                  <td className="py-1.5 pr-1">{effort === "rpe" ? rowRpe : effort === "rir" ? (rx.targetRir ?? 2) : "力竭"}</td>
                  <td className="py-1.5 text-center">
                    <span className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-line bg-sub text-[11px] font-bold text-muted">
                      {setIdx}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* 快速 RPE / RIR / MRS 微調列（完整保留 0 <4 + 4 至 10 級距 0.5） */}
      {effort === "rpe" && (
        <div className="mt-3 grid grid-cols-7 gap-1.5" role="radiogroup" aria-label="快速選取 RPE">
          {RPE_OPTIONS.map((o) => {
            const on = rpe !== "" && Number(rpe) === Number(o);
            return (
              <button
                key={o}
                type="button"
                role="radio"
                aria-checked={on}
                aria-label={o === "0" ? "RPE 0（低於 4 / 極輕鬆）" : `RPE ${o}`}
                onClick={() => {
                  setRpe(o);
                  setRpePicked(true);
                }}
                className={`h-10 rounded-[10px] border font-mono text-xs tabular-nums transition ${
                  on
                    ? "border-transparent bg-[var(--rpe-selected-bg)] font-bold text-[var(--rpe-selected-text)]"
                    : Number(o) === targetRpe
                      ? "border-[var(--border-control-strong)] bg-[var(--surface-control)] font-semibold text-[var(--text-primary)]"
                      : "border-[var(--border-control)] bg-[var(--surface-control)] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                {o === "0" ? "0<4" : o}
              </button>
            );
          })}
        </div>
      )}
      {effort === "rir" && (
        <div className="mt-2 grid grid-cols-6 gap-1" role="radiogroup" aria-label="快速選取 RIR">
          {RIR_OPTIONS.map((o) => (
            <button
              key={o}
              type="button"
              onClick={() => setRir(o)}
              className={`h-7 rounded-md border text-xs font-bold tabular-nums ${
                rir === o ? "btn-primary border-transparent" : "border-line bg-bg text-muted"
              }`}
            >
              RIR {o}
            </button>
          ))}
        </div>
      )}
      {effort === "mrs" && (
        <div className="mt-2 grid grid-cols-2 gap-1.5">
          {([[true, "技術力竭：到了"], [false, "技術力竭：沒到"]] as const).map(([v, l]) => (
            <button
              key={l}
              type="button"
              onClick={() => setMrs(v)}
              className={`h-8 rounded-md border text-xs font-bold ${
                mrs === v ? "btn-primary border-transparent" : "border-line bg-bg text-muted"
              }`}
            >
              {l}
            </button>
          ))}
        </div>
      )}

      {/* 底部精簡狀態與記錄按鈕 */}
      <div className="mt-2 flex items-center justify-between gap-2">
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex items-center gap-2 text-[11px]">
            <button
              type="button"
              onClick={() => setWorking((v) => !v)}
              className="rounded-md border border-line bg-bg px-2 py-0.5 font-bold text-ink"
            >
              {working ? "正式組" : "熱身組"} ⇄
            </button>
            {visibleSets.length > 0 && !insertOpen && (
              <button
                type="button"
                onClick={() => {
                  setInsertPos(missingNos[0]);
                  setInsertOpen(true);
                }}
                className="font-semibold text-muted hover:text-brand"
              >
                ＋補登組
              </button>
            )}
          </div>
          {compactDef && <p className="truncate text-[11px] text-muted">RPE {rpe}：{compactDef}</p>}
        </div>
        <button
          type="button"
          onClick={() => void add()}
          disabled={busy || !canRecord}
          className="btn-primary h-9 shrink-0 rounded-lg px-3.5 text-xs font-extrabold disabled:opacity-45"
        >
          {busy ? "儲存中…" : working ? `記錄第 ${activeWorkNo} 組` : "記錄熱身組"}
        </button>
      </div>

      {insertOpen && (
        <div className="mt-2">
          <InsertSetRow
            rx={rx}
            sets={visibleSets}
            effort={effort}
            initialPos={insertPos}
            onCancel={() => setInsertOpen(false)}
            onSaved={async () => {
              setInsertOpen(false);
              await reload();
            }}
          />
        </div>
      )}

      {pendingDelete && (
        <div
          className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-warn/50 bg-warn/15 px-3 py-2 text-xs font-bold text-warn"
          role="alert"
        >
          <span>已刪除第 {pendingDelete.setNo} 組</span>
          <button
            type="button"
            onClick={undoDelete}
            className="btn-primary min-h-8 shrink-0 rounded-lg px-3 text-xs font-extrabold"
          >
            復原 ({pendingDelete.left} 秒)
          </button>
        </div>
      )}

      {(loadError || repsError || effortError || error) && (
        <div className="mt-2">
          <ErrorList message={error || [loadError, repsError, effortError].filter(Boolean).join("；")} />
        </div>
      )}
    </section>
  );
}
