"use client";

import { ReadinessLightCard } from "@/components/readiness-light";
import { PrCelebrate } from "@/components/pr-celebrate";
import type { PrEvent } from "@/lib/pr";

import { useEffect, useRef, useState } from "react";
import { Btn, Card, ErrorList, Field, inputCls } from "@/components/shell";
import { VideoToggle, VideoUploader } from "@/components/video";
import { DailyMax } from "@/components/daily-max";
import { DaySummaryOverlay } from "@/components/day-summary";
import { rangePosition, type Zone } from "@/lib/range-position";
import { api, ApiError, kg, useRemote } from "@/lib/client";
import { CompetitionBanner } from "@/components/competitions-panel";
import { effortLabel, pastSetLabel, targetLabel } from "@/lib/effort";
import { enqueueSet, flushPendingSets, isNetworkError, newClientId, usePendingSets } from "@/lib/set-queue";
import { backoffKg } from "@/lib/progression";
import type { PastSet, ReviewDay } from "@/lib/last-time";
import type { Adjustment, Day, Prescription, SetLog } from "@/lib/types";

type DayStatus = "done" | "skipped" | "todo";
interface DayData {
  coachNote: string;
  day: Day | null;
  /** 內部排序用的錨點，只拿來呼叫回顧上週，不要顯示 */
  date?: string;
  label?: string;
  dayNo?: number;
  isCurrent?: boolean;
  status?: { status: DayStatus; doneOn: string | null };
  prescriptions?: Prescription[];
  sets?: SetLog[];
  adjustments?: Adjustment[];
  cycle?: { name: string; weekNo: number; weeks: number } | null;
  weekDays?: { id: string; dayNo: number; title: string; status: DayStatus; doneOn: string | null }[];
  prevWeekDayId?: string | null;
  nextWeekDayId?: string | null;
  videos?: Record<string, RxVideos>;
  lastTime?: Record<string, { date: string; label: string; sets: PastSet[] } | null>;
  substitutions?: { id: string; prescriptionId: string; exercise: string }[];
}

interface VideoRef { id: string; label: string; note: string; topSet?: boolean }
interface RxVideos { here: VideoRef[]; last: VideoRef | null; canUpload?: boolean }

const STATUS_MARK: Record<DayStatus, string> = { done: "✓", skipped: "－", todo: "" };

export default function StudentToday() {
  const [dayId, setDayId] = useState<string | null>(null);
  const { data, error, reload } = useRemote(
    () => api<DayData>(`/api/student/day${dayId ? `?dayId=${dayId}` : ""}`),
    dayId ?? "current",
  );

  // 弱網路時先存在手機的組：進頁面、恢復連線、每 20 秒自動補送
  useEffect(() => {
    const run = () => { void flushPendingSets().then((n) => { if (n > 0) reload(); }); };
    run();
    window.addEventListener("online", run);
    const t = setInterval(run, 20000);
    return () => { window.removeEventListener("online", run); clearInterval(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [restEnd, setRestEnd] = useState<number | null>(null);

  // 正在做的動作 = 第一個還沒做滿正式組數的；做完一個動作後自動捲到下一個
  const currentRxId = (data?.prescriptions ?? []).find((rx) => (data?.sets ?? []).filter((s) => s.prescriptionId === rx.id && s.isWorking).length < rx.sets)?.id ?? null;
  const prevCurrent = useRef<string | null>(null);
  useEffect(() => {
    const before = prevCurrent.current;
    prevCurrent.current = currentRxId;
    if (!before || !currentRxId || before === currentRxId) return;
    document.getElementById(`rx-${currentRxId}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [currentRxId]);

  if (!data) return <p className="py-10 text-center text-muted">{error || "讀取中…"}</p>;
  const day = data.day;

  return (
    <div className="space-y-4 pb-6">
      <CompetitionBanner />
      {day && <WeekPicker data={data} onPick={setDayId} />}
      <ReadinessLightCard />
      {day && data.date && <ReviewLastWeek date={data.date} />}
      {data.coachNote && (
        <Card className="border-brand/30 bg-brand-soft text-sm">
          <b className="text-brand">教練提醒　</b>{data.coachNote}
        </Card>
      )}
      {!day ? (
        <Card className="text-center text-muted">教練還沒有排課。</Card>
      ) : (
        <>
          <div>
            <h1 className="text-xl font-bold">{day.title || `D${data.dayNo}`}</h1>
            <p className="text-sm text-muted">
              {data.label}{data.cycle ? `　${data.cycle.name} 第 ${data.cycle.weekNo} / ${data.cycle.weeks} 週` : ""}
              {data.status?.status === "done" && data.status.doneOn ? `　✓ ${data.status.doneOn.slice(5).replace("-", "/")} 完成` : ""}
              {data.status?.status === "skipped" ? "　－ 這天沒練" : ""}
            </p>
          </div>
          {(data.prescriptions ?? []).map((rx) => {
            const working = (data.sets ?? []).filter((s) => s.prescriptionId === rx.id && s.isWorking);
            const isDone = working.length >= rx.sets;
            const isCurrent = rx.id === currentRxId;
            return (
            <CollapsibleExercise key={`c-${rx.id}-${isDone}`} rx={rx} done={isDone} working={working} current={isCurrent}>
            <ExerciseCard key={`${rx.id}-${(data.sets ?? []).filter((s) => s.prescriptionId === rx.id && s.isWorking).length}`} rx={rx}
              sets={(data.sets ?? []).filter((s) => s.prescriptionId === rx.id)}
              adjustments={(data.adjustments ?? []).filter((a) => a.prescriptionId === rx.id)}
              videos={data.videos?.[rx.id] ?? { here: [], last: null }}
              lastTime={data.lastTime?.[rx.id] ?? null}
              substitution={(data.substitutions ?? []).find((x) => x.prescriptionId === rx.id) ?? null}
              onLogged={() => setRestEnd(restEndIn(readRestSecs()))}
              reload={reload} />
            </CollapsibleExercise>
            );
          })}
          <DayNote key={day.id} dayId={day.id} initial={day.studentNote ?? ""} />
          <DayStatusButtons key={`st-${day.id}`} dayId={day.id} status={data.status?.status ?? "todo"} onDone={(next) => { if (next) setDayId(null); void reload(); }} />
        </>
      )}
      <RestTimer end={restEnd} onChange={setRestEnd} />
    </div>
  );
}

const REST_KEY = "sl2_rest_secs";
const REST_PRESETS = [60, 90, 120, 180, 300];
/** 上次選的休息秒數（沒有就 2 分鐘）。 */
function readRestSecs(): number {
  try {
    const n = Number(window.localStorage.getItem(REST_KEY));
    return REST_PRESETS.includes(n) ? n : 120;
  } catch { return 120; }
}
const restEndIn = (secs: number) => Date.now() + secs * 1000;
const mmss = (secs: number) => `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;

/** 記完一組後自動開始的休息倒數。浮在底部導覽列上面；時間到會震動。 */
function RestTimer({ end, onChange }: { end: number | null; onChange: (end: number | null) => void }) {
  const [now, setNow] = useState(0);
  const fired = useRef<number | null>(null);
  useEffect(() => {
    if (end === null) return;
    const tick = () => {
      const t = Date.now();
      setNow(t);
      if (t >= end && fired.current !== end) {
        fired.current = end;
        try { navigator.vibrate?.([300, 150, 300]); } catch { /* 不支援震動就算了 */ }
      }
    };
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [end]);
  if (end === null) return null;
  const left = Math.max(0, Math.ceil((end - now) / 1000));
  const finished = now >= end;
  const restart = (secs: number) => {
    try { window.localStorage.setItem(REST_KEY, String(secs)); } catch { /* 略過 */ }
    onChange(restEndIn(secs));
  };
  return (
    <div className="fixed inset-x-0 bottom-[calc(3rem+env(safe-area-inset-bottom))] z-10 mx-auto max-w-2xl px-3">
      <div className={`rounded-xl border px-3 py-2 shadow-lg ${finished ? "border-ok bg-green-50" : "border-line bg-card"}`}>
        <div className="flex items-center justify-between gap-2">
          <span className={`text-lg font-bold tabular-nums ${finished ? "text-ok" : "text-brand"}`}>{finished ? "休息結束，開始下一組" : `休息 ${mmss(left)}`}</span>
          <span className="flex gap-3 text-sm">
            {!finished && <button type="button" onClick={() => onChange(end + 30000)} className="text-muted hover:text-brand">＋30 秒</button>}
            <button type="button" onClick={() => onChange(null)} className="text-muted hover:text-brand">關閉</button>
          </span>
        </div>
        <div className="mt-1 flex flex-wrap gap-1.5">
          {REST_PRESETS.map((p) => (
            <button key={p} type="button" onClick={() => restart(p)} className="rounded-full border border-line bg-white px-2.5 py-0.5 text-xs text-muted hover:border-brand hover:text-brand">{mmss(p)}</button>
          ))}
        </div>
      </div>
    </div>
  );
}

/** 這一週的 D1、D2…，想先練哪天都可以；‹ › 切換上一週／下一週。 */
function WeekPicker({ data, onPick }: { data: DayData; onPick: (id: string) => void }) {
  const days = data.weekDays ?? [];
  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-2">
        <button onClick={() => data.prevWeekDayId && onPick(data.prevWeekDayId)} disabled={!data.prevWeekDayId} aria-label="上一週"
          className="shrink-0 rounded-full border border-line bg-card px-3 py-1.5 text-sm disabled:opacity-30">‹</button>
        <div className="flex min-w-0 flex-1 gap-2 overflow-x-auto">
          {days.map((d) => (
            <button key={d.id} onClick={() => onPick(d.id)}
              className={`shrink-0 rounded-full border px-3 py-1.5 text-sm ${d.id === data.day?.id ? "btn-primary border-transparent text-white" : "border-line bg-card"}`}>
              D{d.dayNo}{STATUS_MARK[d.status] ? ` ${STATUS_MARK[d.status]}` : ""}
            </button>
          ))}
        </div>
        <button onClick={() => data.nextWeekDayId && onPick(data.nextWeekDayId)} disabled={!data.nextWeekDayId} aria-label="下一週"
          className="shrink-0 rounded-full border border-line bg-card px-3 py-1.5 text-sm disabled:opacity-30">›</button>
      </div>
      <p className="px-1 text-xs text-muted">
        {data.cycle ? `第 ${data.cycle.weekNo} 週` : "本週"}　{days.filter((d) => d.status !== "todo").length}/{days.length} 天已處理
        {data.isCurrent ? "　· 現在這一天" : "　· 不是現在這一天"}
      </p>
    </div>
  );
}

/** 做完的動作縮成一行（點一下可再展開）；正在做的那個加紅框。 */
function CollapsibleExercise({ rx, done, working, current, children }: { rx: Prescription; done: boolean; working: SetLog[]; current: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useState(!done);
  if (!open) {
    const top = working.reduce<SetLog | null>((a, s) => (!a || s.loadKg > a.loadKg ? s : a), null);
    return (
      <button id={`rx-${rx.id}`} onClick={() => setOpen(true)}
        className="flex w-full items-center justify-between gap-2 rounded-xl border border-line bg-card px-4 py-3 text-left text-sm opacity-70">
        <span className="min-w-0 truncate"><span className="mr-1.5 font-bold text-ok">✓</span>{rx.exercise}　<span className="text-muted">{rx.sets}×{rx.reps}</span></span>
        <span className="shrink-0 text-xs text-muted">{top && top.loadKg > 0 ? `${kg(top.loadKg)} kg · ` : ""}{working.length} 組</span>
      </button>
    );
  }
  return (
    <div id={`rx-${rx.id}`} className={current ? "rounded-2xl ring-2 ring-brand/60" : ""}>
      {done && <button className="mb-1 w-full text-right text-xs text-muted" onClick={() => setOpen(false)}>收起 ▲</button>}
      {children}
    </div>
  );
}

/** 做完這天、或這天沒練。處理完會自動換到下一天（這週都處理完就換下一週）。 */
function DayStatusButtons({ dayId, status, onDone }: { dayId: string; status: DayStatus; onDone: (advanced: boolean) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [summary, setSummary] = useState(false);
  async function act(action: "complete" | "skip" | "reopen") {
    setBusy(true); setError("");
    try {
      await api("/api/student/day-status", { body: { dayId, action } });
      // 完成這天：先跳出當天總結，關掉才換到下一天
      if (action === "complete") setSummary(true); else onDone(action !== "reopen");
    }
    catch (e) { setError(e instanceof ApiError ? e.message : "儲存失敗"); }
    setBusy(false);
  }
  return (
    <Card>
      {summary && <DaySummaryOverlay dayId={dayId} onClose={() => { setSummary(false); onDone(true); }} />}
      <h2 className="font-bold">這一天</h2>
      {status === "todo" ? (
        <>
          <p className="text-xs text-muted">練完按「完成這天」；今天沒辦法練，就按「這天沒練」。處理完會自動換到下一天。</p>
          <div className="mt-3 flex gap-2">
            <Btn onClick={() => act("complete")} disabled={busy} className="flex-1">完成這天</Btn>
            <Btn variant="ghost" onClick={() => act("skip")} disabled={busy} className="flex-1">這天沒練</Btn>
          </div>
        </>
      ) : (
        <div className="mt-2 flex items-center justify-between">
          <p className="text-sm">{status === "done" ? "✓ 已完成" : "－ 這天沒練"}</p>
          <Btn variant="ghost" onClick={() => act("reopen")} disabled={busy}>取消標記</Btn>
        </div>
      )}
      <ErrorList message={error} />
    </Card>
  );
}

/** 這個動作總共幾組就有幾個方格：做完的打勾、下一組高亮、還沒做的留空；超過課表組數的加組另外標示。 */
function SetSlots({ need, done, pending }: { need: number; done: number; pending: number }) {
  const total = Math.max(need, done + pending);
  return (
    <div className="mt-3 flex flex-wrap gap-1.5" aria-label={`共 ${need} 組，已完成 ${done} 組`}>
      {Array.from({ length: total }, (_, i) => {
        const n = i + 1;
        const state = n <= done ? "done" : n <= done + pending ? "pending" : n === done + 1 ? "next" : "todo";
        const extra = n > need;
        const cls = state === "done" ? "border-ok bg-ok text-white" : state === "pending" ? "border-brand bg-brand-soft text-brand" : state === "next" ? "border-brand bg-white text-brand ring-2 ring-brand/30" : "border-line bg-white text-muted";
        return (
          <span key={n} className={`flex h-9 min-w-9 items-center justify-center rounded-lg border px-2 text-sm font-bold ${cls}`}>
            {state === "done" ? "✓" : n}{extra && <em className="ml-0.5 text-[10px] font-normal not-italic">加</em>}
          </span>
        );
      })}
      <span className="flex items-center text-xs text-muted">共 {need} 組</span>
    </div>
  );
}

/** 修改已記錄的一組：重量、次數、強度（依這個動作用 RPE／RIR／MRS）。 */
function SetEditRow({ s, effort, onCancel, onSaved }: { s: SetLog; effort: "rpe" | "rir" | "mrs"; onCancel: () => void; onSaved: () => Promise<void> }) {
  const [load, setLoad] = useState(String(s.loadKg));
  const [reps, setReps] = useState(String(s.reps));
  const [rpe, setRpe] = useState(String(s.rpe));
  const [rir, setRir] = useState(String(s.rir ?? 10 - s.rpe));
  const [mrs, setMrs] = useState<boolean>(s.mrs ?? true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true); setError("");
    const base = { id: s.id, loadKg: Number(load), reps: Number(reps) };
    const body = effort === "rir" ? { ...base, rir: Number(rir) } : effort === "mrs" ? { ...base, mrs } : { ...base, rpe: Number(rpe) };
    try { await api("/api/student/sets", { method: "PATCH", body }); await onSaved(); }
    catch (e) { setError(e instanceof ApiError ? e.message : "儲存失敗"); }
    setBusy(false);
  }
  return (
    <div className="rounded-lg bg-bg p-2">
      <p className="mb-1 text-xs text-muted">修改第 {s.setNo} 組</p>
      <div className="grid grid-cols-3 gap-2">
        <Field label="重量 kg"><input className={inputCls} inputMode="decimal" value={load} onChange={(e) => setLoad(e.target.value)} /></Field>
        <Field label="次數"><input className={inputCls} inputMode="numeric" value={reps} onChange={(e) => setReps(e.target.value)} /></Field>
        {effort === "rpe" && <Field label="RPE"><input className={inputCls} inputMode="decimal" value={rpe} onChange={(e) => setRpe(e.target.value)} /></Field>}
        {effort === "rir" && <Field label="RIR"><input className={inputCls} inputMode="numeric" value={rir} onChange={(e) => setRir(e.target.value)} /></Field>}
        {effort === "mrs" && (
          <Field label="技術力竭？">
            <div className="flex gap-1">
              {([[true, "到了"], [false, "沒到"]] as const).map(([v, l]) => (
                <button key={l} type="button" onClick={() => setMrs(v)}
                  className={`flex-1 rounded-lg border px-2 py-2 text-sm ${mrs === v ? "border-brand bg-brand text-white" : "border-line bg-white"}`}>{l}</button>
              ))}
            </div>
          </Field>
        )}
      </div>
      <div className="mt-2 flex items-center gap-2">
        <button type="button" onClick={save} disabled={busy} className="rounded-lg bg-brand px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50">{busy ? "儲存中…" : "儲存"}</button>
        <button type="button" onClick={onCancel} className="rounded-lg border border-line px-3 py-1.5 text-sm">取消</button>
        {error && <span className="text-xs text-brand">{error}</span>}
      </div>
    </div>
  );
}

function ExerciseCard({ rx, sets, adjustments, videos, lastTime, substitution, onLogged, reload }: { rx: Prescription; sets: SetLog[]; adjustments: Adjustment[]; videos: RxVideos; lastTime: { date: string; label: string; sets: PastSet[] } | null; substitution: { exercise: string } | null; onLogged: (isMain: boolean) => void; reload: () => void }) {
  const effort = rx.effort ?? "rpe";
  const hasRange = rx.isMain && rx.loadMaxKg > rx.loadMinKg;
  const last = sets[sets.length - 1];
  const lastPast = lastTime?.sets[lastTime.sets.length - 1];
  // 重量預設值：這堂最後一組 → 上次最後一組 → 主項的區間中點（輔助項沒有建議重量，留空由學員填）
  const isTop = rx.scheme === "topset" && rx.isMain;
  const workingSoFar = sets.filter((s) => s.isWorking);
  // Top set：第 1 組是 Top set；之後的回拉組重量 = Top set 實際重量 × 百分比（沒有 Top 紀錄就用區間中點估）
  const topKgLogged = workingSoFar[0]?.loadKg;
  const backoffSuggest = isTop && rx.backoffPct ? backoffKg(topKgLogged ?? rx.plannedKg, rx.backoffPct) : null;
  const isTopNext = isTop && workingSoFar.length === 0;
  // 回拉組的目標 RPE：有另設就用回拉 RPE，否則沿用目標 RPE
  const rpeDefault = isTop && !isTopNext ? String(rx.backoffRpe ?? rx.targetRpe) : String(last?.rpe ?? rx.targetRpe);
  const startKg = isTop
    ? (isTopNext ? (lastPast?.loadKg ?? (hasRange ? rx.plannedKg : null)) : backoffSuggest)
    : last?.loadKg ?? lastPast?.loadKg ?? (hasRange ? rx.plannedKg : null);
  const [load, setLoad] = useState(startKg === null ? "" : String(startKg));
  const [reps, setReps] = useState(String(isTop && isTopNext ? rx.topSetReps ?? rx.reps : isTop ? rx.reps : last?.reps ?? rx.reps));
  const [rpe, setRpe] = useState(rpeDefault);
  const [rir, setRir] = useState(String(last?.rir ?? rx.targetRir ?? 2));
  const [mrs, setMrs] = useState<boolean>(last?.mrs ?? true);
  const [working, setWorking] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  // 還沒送出的組（弱網路時先存在手機，連線後自動補送）
  const pending = usePendingSets().filter((p) => p.body.prescriptionId === rx.id);
  // 替代動作：沒器材時改做別的動作；設了之後記下的組都標註替代動作名稱
  const subName = substitution?.exercise ?? "";
  const [subEditing, setSubEditing] = useState(false);
  const [subDraft, setSubDraft] = useState(subName);
  const saveSubstitute = async () => {
    const name = subDraft.trim();
    if (!name) return void setError("請輸入替代動作名稱");
    setBusy(true); setError("");
    try {
      await api("/api/student/substitute", { method: "PUT", body: { prescriptionId: rx.id, exercise: name } });
      setSubEditing(false);
      await reload();
    } catch (e) { setError(e instanceof ApiError ? e.message : "儲存失敗"); }
    setBusy(false);
  };
  const clearSubstitute = async () => {
    setBusy(true); setError("");
    try {
      await api(`/api/student/substitute?prescriptionId=${rx.id}`, { method: "DELETE" });
      setSubEditing(false);
      await reload();
    } catch (e) { setError(e instanceof ApiError ? e.message : "取消失敗"); }
    setBusy(false);
  };

  const done = sets.filter((s) => s.isWorking).length;
  const need = rx.sets;
  const unlimited = rx.volumeMode === "unlimited";
  /** 無限加組：沿用最後一組的重量、次數、RPE，一按就記一組 */
  const quickAdd = async () => {
    const prev = [...sets].reverse().find((s) => s.isWorking);
    // Top set 之後的加組一律是回拉：重量 = Top 實際重量 × 百分比，次數與回拉 RPE 照課表
    const backoff = isTop && workingSoFar.length >= 1;
    if (!prev && !(load && reps)) return void setError("先填重量與次數");
    setBusy(true); setError("");
    const base = {
      ...(backoff
        ? { prescriptionId: rx.id, loadKg: backoffSuggest ?? Number(load), reps: rx.reps, isWorking: true, isTest: false }
        : { prescriptionId: rx.id, loadKg: prev?.loadKg ?? Number(load), reps: prev?.reps ?? Number(reps), isWorking: true, isTest: false }),
      ...(subName ? { substitute: subName } : {}),
    };
    const body = effort === "rir" ? { ...base, rir: prev?.rir ?? Number(rir) } : effort === "mrs" ? { ...base, mrs: prev?.mrs ?? true } : { ...base, rpe: backoff ? Number(rx.backoffRpe ?? rx.targetRpe) : prev?.rpe ?? Number(rpe) };
    await send(body);
    setBusy(false);
  };

  const [pr, setPr] = useState<PrEvent | null>(null);
  async function add() {
    setBusy(true); setError("");
    const base = { prescriptionId: rx.id, loadKg: Number(load), reps: Number(reps), isWorking: working, ...(subName ? { substitute: subName } : {}) };
    const body = effort === "rir" ? { ...base, rir: Number(rir) } : effort === "mrs" ? { ...base, mrs } : { ...base, rpe: Number(rpe) };
    await send(body);
    setBusy(false);
  }
  /** 送出一組。網路不通就先存在手機，連線後自動補送（伺服器用 clientId 去重）。 */
  async function send(raw: Record<string, unknown> & { prescriptionId: string; loadKg: number; reps: number }) {
    const body = { ...raw, clientId: newClientId() };
    try {
      const r = await api<{ pr?: PrEvent | null }>("/api/student/sets", { body });
      if (r.pr) setPr(r.pr);
      if (raw.isWorking !== false) onLogged(rx.isMain);
      await reload();
    } catch (e) {
      if (isNetworkError(e)) {
        enqueueSet(body);
        setError("目前連不上網路，這一組先存在手機，連線後會自動補送。");
        if (raw.isWorking !== false) onLogged(rx.isMain);
      } else setError(e instanceof ApiError ? e.message : "儲存失敗");
    }
  }
  async function remove(id: string) {
    await api(`/api/student/sets?id=${id}`, { method: "DELETE" });
    await reload();
  }

  return (
    <Card className={`border-l-4 ${rx.isMain ? "border-l-brand" : "border-l-line"}`}>
      {pr && <PrCelebrate pr={pr} onClose={() => setPr(null)} />}
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-lg font-bold">{subName || rx.exercise}</h2>
        {unlimited
          ? <span className="text-sm font-medium text-muted">已做 {done} 組（至少 {need}）</span>
          : <span className={`text-sm font-medium ${done >= need ? "text-ok" : "text-muted"}`}>{done}/{need} 組</span>}
      </div>
      <p className="text-sm text-muted">
        {isTop
          ? `Top set ${rx.topSetReps ?? rx.reps} 下 ＋ 回拉 ${rx.sets - 1}×${rx.reps}（Top 的 ${rx.backoffPct ?? 85}%）　Top ${targetLabel(effort, rx.targetRpe, rx.targetRir)}${rx.backoffRpe !== undefined && rx.backoffRpe !== rx.targetRpe ? `／回拉 RPE ${rx.backoffRpe}` : ""}`
          : `${rx.sets}×${rx.reps}　${targetLabel(effort, rx.targetRpe, rx.targetRir)}`}
        {hasRange ? `　重量區間 ${kg(rx.loadMinKg)}–${kg(rx.loadMaxKg)} kg` : ""}
        {rx.volumeMode === "capacity" && rx.maxExtraSets > 0 ? `　可加 ${rx.maxExtraSets} 組` : ""}
        {unlimited ? "　無限加組（GTG）" : ""}
      </p>
      {subName && <p className="mt-0.5 text-xs text-brand">替代動作（課表原本是：{rx.exercise}）</p>}
      {rx.isMain && !subName && (rx.effort ?? "rpe") === "rpe" && <DailyMax prescriptionId={rx.id} version={sets.length} />}
      <div className="mt-2">
        {subEditing ? (
          <div className="flex gap-2">
            <input className={inputCls + " flex-1"} placeholder="例如：啞鈴深蹲" value={subDraft} onChange={(e) => setSubDraft(e.target.value)} />
            <button type="button" onClick={saveSubstitute} disabled={busy} className="rounded-lg bg-brand px-3 text-sm font-semibold text-white disabled:opacity-50">儲存</button>
            <button type="button" onClick={() => setSubEditing(false)} className="rounded-lg border border-line px-3 text-sm">取消</button>
          </div>
        ) : (
          <div className="flex items-center gap-3 text-sm">
            <button type="button" onClick={() => { setSubDraft(subName); setSubEditing(true); }} className="text-brand hover:underline">{subName ? "改替代動作" : "沒器材？換成替代動作"}</button>
            {subName && <button type="button" onClick={clearSubstitute} disabled={busy} className="text-muted hover:text-brand disabled:opacity-50">改回原動作</button>}
          </div>
        )}
      </div>
      {rx.note && <p className="mt-1 text-sm">{rx.note}</p>}
      {rx.warmup && <p className="mt-1 text-sm"><span className="text-muted">熱身：</span>{rx.warmup}</p>}

      <SetSlots need={need} done={done} pending={pending.filter((x) => x.body.isWorking !== false).length} />

      {lastTime && (
        <div className="mt-2 rounded-lg bg-bg px-3 py-2 text-xs">
          <p className="font-medium text-muted">上次（{lastTime.label}）做的</p>
          <p className="mt-0.5 leading-relaxed">{lastTime.sets.filter((x) => x.isWorking).map((x) => pastSetLabel(effort, x)).join("　／　") || "只有熱身組"}</p>
        </div>
      )}

      {(sets.length > 0 || pending.length > 0) && (
        <ol className="mt-3 divide-y divide-line text-sm">
          {sets.map((s) => (
            editingId === s.id ? (
              <li key={s.id} className="py-2">
                <SetEditRow s={s} effort={effort} onCancel={() => setEditingId(null)} onSaved={async () => { setEditingId(null); await reload(); }} />
              </li>
            ) : (
              <li key={s.id} className="flex items-center justify-between py-1.5">
                <span>
                  {s.setNo}. {kg(s.loadKg)} kg × {s.reps}　{effortLabel(effort, s)}{!s.isWorking && <em className="ml-1 text-muted">熱身</em>}{s.isTest && <em className="ml-1 text-brand">測試</em>}{s.substitute && <em className="ml-1 text-brand">替代：{s.substitute}</em>}
                  {hasRange && s.isWorking && <ZoneTag kg={s.loadKg} min={rx.loadMinKg} max={rx.loadMaxKg} />}
                </span>
                <span className="flex shrink-0 gap-3">
                  <button onClick={() => setEditingId(s.id)} className="text-xs text-muted hover:text-brand" aria-label={`修改第 ${s.setNo} 組`}>修改</button>
                  <button onClick={() => remove(s.id)} className="text-xs text-muted hover:text-brand" aria-label={`刪除第 ${s.setNo} 組`}>刪除</button>
                </span>
              </li>
            )
          ))}
          {pending.map((p) => (
            <li key={p.clientId} className="flex items-center justify-between py-1.5 text-muted">
              <span>
                {kg(p.body.loadKg)} kg × {p.body.reps}<em className="ml-1 text-brand">待上傳（存在手機）</em>
              </span>
            </li>
          ))}
        </ol>
      )}

      {adjustments.map((a) => (
        <div key={a.id} className="mt-3 rounded-lg bg-bg p-3 text-sm">
          {a.draft.suggestedLoadKg !== null && <p className="font-bold">建議 {kg(a.draft.suggestedLoadKg)} kg</p>}
          <p>{a.draft.explanation}</p>
          <p className="mt-1 text-xs text-muted">{a.draft.ruleId}</p>
          {a.coachReply && <p className="mt-1 text-muted">教練：{a.coachReply}</p>}
        </div>
      ))}

      <div className="mt-3 grid grid-cols-3 gap-2">
        <Field label="重量 kg"><input className={inputCls} inputMode="decimal" placeholder="自己選" value={load} onChange={(e) => setLoad(e.target.value)} /></Field>
        <Field label="次數"><input className={inputCls} inputMode="numeric" value={reps} onChange={(e) => setReps(e.target.value)} /></Field>
        {effort === "rpe" && <Field label="RPE"><input className={inputCls} inputMode="decimal" value={rpe} onChange={(e) => setRpe(e.target.value)} /></Field>}
        {effort === "rir" && <Field label="RIR（還能做幾下）"><input className={inputCls} inputMode="numeric" value={rir} onChange={(e) => setRir(e.target.value)} /></Field>}
        {effort === "mrs" && (
          <Field label="技術力竭？">
            <div className="flex gap-1">
              {([[true, "到了"], [false, "沒到"]] as const).map(([v, l]) => (
                <button key={l} type="button" onClick={() => setMrs(v)}
                  className={`flex-1 rounded-lg border px-2 py-2 text-sm ${mrs === v ? "border-brand bg-brand text-white" : "border-line bg-white"}`}>{l}</button>
              ))}
            </div>
          </Field>
        )}
      </div>
      {hasRange && <RangeMeter kg={Number(load)} min={rx.loadMinKg} max={rx.loadMaxKg} />}
      {unlimited && (
        <button type="button" onClick={quickAdd} disabled={busy}
          className="mt-3 w-full rounded-lg border-2 border-brand bg-white py-2 text-base font-bold text-brand disabled:opacity-50">
          ➕ {isTop && done >= 1 ? "加一組回拉" : "加一組（沿用上一組）"}
        </button>
      )}
      <div className="mt-2 flex items-center justify-between">
        <label className="flex items-center gap-2 text-sm text-muted">
          <input type="checkbox" checked={!working} onChange={(e) => setWorking(!e.target.checked)} />熱身組
        </label>
        <Btn onClick={add} disabled={busy}>{busy ? "儲存中…" : working ? `記錄第 ${done + pending.length + 1} 組` : "記錄這一組（熱身）"}</Btn>
      </div>
      {error && <div className="mt-2"><ErrorList message={error} /></div>}

      <div className="mt-3 border-t border-line pt-3">
        {videos.last && <VideoToggle id={videos.last.id} topSet={videos.last.topSet} label={`▶ 上一次訓練影片（${videos.last.label}）`} />}
        {videos.here.map((v, i) => <VideoToggle key={v.id} id={v.id} topSet={v.topSet} label={`▶ 這堂的影片 ${i + 1}${v.note ? `：${v.note}` : ""}`} />)}
        {videos.canUpload && <VideoUploader prescriptionId={rx.id} onDone={reload} defaultTop={isTop} label="上傳這個動作的影片" />}
      </div>
    </Card>
  );
}

/** 回顧上週課表：點開才讀取，唯讀。 */
function ReviewLastWeek({ date }: { date: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button onClick={() => setOpen(!open)} className="w-full rounded-xl border border-line bg-card px-4 py-2.5 text-left text-sm font-medium">
        {open ? "▾ 收起上週課表" : "▸ 回顧上週課表"}
      </button>
      {open && <ReviewBody key={date} date={date} />}
    </div>
  );
}

function ReviewBody({ date }: { date: string }) {
  const { data, error } = useRemote(() => api<{ weekStart: string; days: ReviewDay[] }>(`/api/student/review?date=${date}`), `review|${date}`);
  if (!data) return <p className="py-4 text-center text-sm text-muted">{error || "讀取中…"}</p>;
  if (data.days.length === 0) return <Card className="mt-2 text-sm text-muted">上一週沒有課表。</Card>;
  return (
    <div className="mt-2 space-y-3">
      {data.days.map((d) => (
        <Card key={d.date}>
          <p className="text-sm font-bold">{d.label}　<span className="font-normal text-muted">{d.title}</span></p>
          <ul className="mt-2 space-y-2.5">
            {d.items.map((it) => (
              <li key={it.exercise} className="text-sm">
                <p><b className={it.isMain ? "text-brand" : ""}>{it.exercise}</b>
                  <span className="ml-2 text-xs text-muted">{it.sets}×{it.reps}　{targetLabel(it.effort, it.targetRpe, it.targetRir)}{it.loadMaxKg > it.loadMinKg ? `　區間 ${kg(it.loadMinKg)}–${kg(it.loadMaxKg)} kg` : ""}</span></p>
                <p className="mt-0.5 text-xs leading-relaxed">
                  {it.logged.length ? it.logged.map((x, i) => <span key={i} className="mr-3 whitespace-nowrap">{x.isWorking ? "" : "熱身 "}{pastSetLabel(it.effort, x)}</span>) : <span className="text-muted">沒有記錄</span>}
                </p>
              </li>
            ))}
          </ul>
          {d.note && <p className="mt-2 rounded-lg bg-bg px-3 py-2 text-xs"><b>訓練筆記　</b>{d.note}</p>}
        </Card>
      ))}
    </div>
  );
}

/** 今天的訓練筆記：學員自己寫，教練在「週期」分頁看得到。 */
function DayNote({ dayId, initial }: { dayId: string; initial: string }) {
  const [text, setText] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [msg, setMsg] = useState("");
  async function save() {
    setMsg("");
    try {
      await api("/api/student/day-note", { method: "PUT", body: { dayId, text } });
      setSaved(text); setMsg("已儲存");
    } catch (e) { setMsg(e instanceof ApiError ? e.message : "儲存失敗"); }
  }
  return (
    <Card>
      <h2 className="font-bold">今天的訓練筆記</h2>
      <p className="text-xs text-muted">感覺、哪裡不順、技術提醒都可以寫，教練看得到。</p>
      <textarea className={`${inputCls} mt-2`} rows={4} value={text} onChange={(e) => setText(e.target.value)}
        placeholder="例如：蹲舉第三組底部有點晃，膝蓋沒有不舒服。" />
      <div className="mt-2 flex items-center gap-3">
        <Btn onClick={save} disabled={text === saved}>儲存筆記</Btn>
        <span className="text-sm text-muted">{msg}</span>
      </div>
    </Card>
  );
}

const ZONE_STYLE: Record<Zone, string> = {
  below: "bg-slate-100 text-slate-600",
  low: "bg-green-50 text-ok",
  mid: "bg-amber-50 text-warn",
  high: "bg-brand-soft text-brand",
  above: "bg-brand text-white",
};

/** 已記錄那一組的落點標籤。沒有區間時不顯示。 */
function ZoneTag({ kg: weight, min, max }: { kg: number; min: number; max: number }) {
  const pos = rangePosition(weight, min, max);
  if (!pos) return null;
  return <span className={`ml-2 rounded px-1.5 py-0.5 text-[11px] font-medium ${ZONE_STYLE[pos.zone]}`}>{pos.label}</span>;
}

/**
 * 輸入重量時，即時看這個重量落在教練設的區間哪個位置。
 * 區間只是參考，低於或超出都能記錄。
 */
function RangeMeter({ kg: weight, min, max }: { kg: number; min: number; max: number }) {
  const pos = rangePosition(weight, min, max);
  if (!pos) return null;
  return (
    <div className="mt-3 rounded-lg bg-bg p-2.5" aria-live="polite">
      <div className="flex items-center justify-between text-xs">
        <span className="text-muted">{min}</span>
        <span className={`rounded px-1.5 py-0.5 font-medium ${ZONE_STYLE[pos.zone]}`}>{kg(weight)} kg · {pos.label}{pos.zone !== "below" && pos.zone !== "above" ? `（${pos.pct}%）` : ""}</span>
        <span className="text-muted">{max}</span>
      </div>
      <div className="relative mt-2 h-2 rounded-full bg-line">
        <div className="absolute inset-y-0 left-0 rounded-full bg-brand/30" style={{ width: `${pos.pct}%` }} />
        <div className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-brand shadow" style={{ left: `${pos.pct}%` }} />
      </div>
      <div className="mt-1 flex justify-between text-[10px] text-muted"><span>低</span><span>中</span><span>高</span></div>
    </div>
  );
}
