"use client";

import { useEffect, useRef, useState } from "react";
import { Card, Skeleton } from "@/components/shell";
import { VideoToggle, VideoUploader } from "@/components/video";
import { ReviewPanel } from "@/components/video-feedback";
import { ConfirmDialog, SaveStatus, type SaveState } from "@/components/save-status";
import { api, ApiError, useRemote } from "@/lib/client";
import { daysUntilPurge } from "@/lib/video-retention";
import { mmss } from "@/lib/session-timing";
import { effortLabel, targetLabel } from "@/lib/effort";
import {
  rpeDefinition, stepLoad, validateLoadKg, validateReps, validateRir, validateRpe,
  WEIGHT_STEPS, type FieldErrors, type WeightStep,
} from "@/lib/input-validation";
import type { ExecDay, ExecItem, ExecSet, ExecVideo } from "@/lib/execution";
import type { Effort } from "@/lib/types";

const FACES = ["", "😫", "😕", "😐", "🙂", "🔥"];
const STATUS = { done: ["已完成", "text-ok"], todo: ["還沒做完", "text-warn"], skipped: ["這天沒練", "text-muted"] } as const;
const kg = (n: number) => Math.round(n * 100) / 100;
const clock = (iso: string) => {
  const t = Date.parse(iso);
  return Number.isNaN(t) ? "" : new Date(t + 8 * 3600e3).toISOString().slice(11, 16);
};
/** RPE 選項與學生端同一套（4–10，0.5 一格）。 */
const RPE_OPTIONS = ["4", "4.5", "5", "5.5", "6", "6.5", "7", "7.5", "8", "8.5", "9", "9.5", "10"];
const RIR_OPTIONS = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10"];

/**
 * C5：教練修改一組（重量、次數、強度），走 /api/coach/sets（教練路由，
 * 檢查該組屬於這位教練的學員）；修改後伺服器寫入 coachModifiedAt 作為
 * 「教練修改」持久化註記，執行頁有改過的組會顯示「教練改過」。
 * 學生端 SetEditRow 是 student/page.tsx 的內部函式、沒有 export，
 * 所以這裡用輕量編輯列：輸入框＋小步進（stepLoad，支援 0.5／1／1.25 kg），
 * 強度用點選晶片；驗證走共用 input-validation，錯誤顯示在各欄位旁邊。
 */
function coachBlockedMessage(e: unknown): string | null {
  const m = e instanceof ApiError ? e.message : e instanceof Error ? e.message : "";
  return m.includes("沒有權限") || m.includes("找不到這一組")
    ? "這組不屬於你的學員，或已經被刪掉了"
    : null;
}

/** 一支影片：播放（含測槓速）、下載、刪除。 */
function VideoRow({ v, prefix, onChanged }: { v: ExecVideo; prefix?: string; onChanged: () => void }) {
  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  async function remove() {
    setConfirmDelete(false);
    try { await api(`/api/videos/${v.id}`, { method: "DELETE" }); onChanged(); }
    catch (e) { setError(e instanceof ApiError ? e.message : "刪除失敗"); }
  }
  return (
    <div className="mt-1">
      <div className="flex flex-wrap items-baseline gap-x-4">
        <VideoToggle id={v.id} topSet={v.topSet} onChanged={onChanged} label={`▶ ${prefix ?? (v.setNo ? `第 ${v.setNo} 組影片` : "影片")}${v.note ? `：${v.note}` : ""}`} />
        <a href={`/api/videos/${v.id}?download=1`} className="text-xs text-muted underline-offset-2 hover:text-brand hover:underline">下載</a>
        <button type="button" onClick={() => setConfirmDelete(true)} className="text-xs text-muted hover:text-brand">刪除</button>
        <span className="text-[11px] text-muted">{v.by === "coach" ? "教練上傳" : "學員上傳"}・{(() => { const d = daysUntilPurge(v); return d === null ? "Top set・長期保存" : `${d} 天後自動刪除`; })()}</span>
      </div>
      {v.by === "student" && <ReviewPanel key={v.review?.at ?? "none"} videoId={v.id} review={v.review} onSaved={onChanged} />}
      {error && <p className="text-xs text-brand">{error}</p>}
      <ConfirmDialog
        open={confirmDelete}
        title="刪除這支影片？"
        body="雲端硬碟上的檔案也會一起刪除，無法復原。"
        confirmLabel="刪除影片"
        danger
        onConfirm={() => void remove()}
        onCancel={() => setConfirmDelete(false)}
      />
    </div>
  );
}

/**
 * C5：教練修改一組（重量、次數、強度）。
 * 學生端 SetEditRow（student/page.tsx）是該頁的內部函式、沒有 export，
 * 抽成共用元件要動學生端今天頁（另一位代理負責），所以這裡不複製它，
 * 改用輕量編輯列：輸入框＋小步進（stepLoad，支援 0.5／1／1.25 kg），
 * 強度用點選晶片；驗證走共用 input-validation，錯誤顯示在各欄位旁邊。
 */
function SetEditForm({ s, effort, isMain, onCancel, onSaved }: { s: ExecSet; effort: "rpe" | "rir" | "mrs"; isMain: boolean; onCancel: () => void; onSaved: () => void }) {
  const [load, setLoad] = useState(String(s.kg));
  const [reps, setReps] = useState(String(s.reps));
  const [rpe, setRpe] = useState(String(s.rpe));
  const [rir, setRir] = useState(String(s.rir ?? 10 - s.rpe));
  const [mrs, setMrs] = useState<boolean>(s.mrs ?? true);
  const [step, setStep] = useState<WeightStep>(2.5);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [saveState, setSaveState] = useState<SaveState>({ kind: "idle" });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  function validate(): boolean {
    const next: FieldErrors = {
      // 輔助項可改成 0 kg（自體重無負重）；空白仍擋，主項維持 >0
      load: validateLoadKg(load, { allowZero: !isMain }),
      reps: validateReps(reps),
      effort: effort === "rpe" ? validateRpe(rpe) : effort === "rir" ? validateRir(rir) : undefined,
    };
    setErrors(next);
    return !next.load && !next.reps && !next.effort;
  }
  const clearErr = (k: keyof FieldErrors) => setErrors((e) => ({ ...e, [k]: undefined }));

  async function save() {
    if (!validate()) return;
    setSaveState({ kind: "saving" });
    const base = { id: s.id, loadKg: Number(load), reps: Number(reps) };
    const body = effort === "rir" ? { ...base, rir: Number(rir) } : effort === "mrs" ? { ...base, mrs } : { ...base, rpe: Number(rpe) };
    try {
      // 教練改組走 /api/coach/sets（檢查該組屬於這位教練的學員）。
      await api("/api/coach/sets", { method: "PATCH", body, timeoutMs: 15000 });
      setSaveState({ kind: "saved", at: new Date() });
      timer.current = setTimeout(onSaved, 900);
    } catch (e) {
      setSaveState({ kind: "error", message: coachBlockedMessage(e) ?? (e instanceof ApiError ? e.message : "儲存失敗，請再試一次") });
    }
  }

  const chip = (on: boolean) => `rounded-full border px-2.5 py-1 text-xs ${on ? "border-brand bg-brand font-semibold text-white" : "border-line"}`;
  return (
    <div className="rounded-lg bg-bg p-2">
      <p className="mb-1 text-xs text-muted">修改第 {s.setNo} 組 <span className="ml-1 rounded-full bg-brand/15 px-1.5 py-0.5 font-semibold text-brand">教練修改</span></p>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="block text-xs text-muted">重量 kg
            <span className="mt-1 flex items-center gap-1">
              <button type="button" aria-label="重量減" onClick={() => { setLoad(String(stepLoad(Number(load) || 0, step, -1))); clearErr("load"); }} className="rounded-md border border-line px-2 py-2 text-sm">−</button>
              <input className="min-w-0 flex-1 rounded-lg border border-line bg-card px-2 py-2 text-sm" inputMode="decimal" value={load} onChange={(e) => { setLoad(e.target.value); clearErr("load"); }} />
              <button type="button" aria-label="重量加" onClick={() => { setLoad(String(stepLoad(Number(load) || 0, step, 1))); clearErr("load"); }} className="rounded-md border border-line px-2 py-2 text-sm">＋</button>
            </span>
          </label>
          <span className="mt-1 flex items-center gap-1 text-[11px] text-muted">每次
            <select value={step} onChange={(e) => setStep(Number(e.target.value) as WeightStep)} className="rounded border border-line bg-card px-1 py-0.5">
              {WEIGHT_STEPS.map((x) => <option key={x} value={x}>{x} kg</option>)}
            </select>
          </span>
          {errors.load && <p className="mt-0.5 text-xs text-brand">{errors.load}</p>}
        </div>
        <div>
          <label className="block text-xs text-muted">次數
            <span className="mt-1 flex items-center gap-1">
              <button type="button" aria-label="次數減" onClick={() => { setReps(String(Math.max(1, (Number(reps) || 1) - 1))); clearErr("reps"); }} className="rounded-md border border-line px-2 py-2 text-sm">−</button>
              <input className="min-w-0 flex-1 rounded-lg border border-line bg-card px-2 py-2 text-sm" inputMode="numeric" value={reps} onChange={(e) => { setReps(e.target.value); clearErr("reps"); }} />
              <button type="button" aria-label="次數加" onClick={() => { setReps(String((Number(reps) || 0) + 1)); clearErr("reps"); }} className="rounded-md border border-line px-2 py-2 text-sm">＋</button>
            </span>
          </label>
          {errors.reps && <p className="mt-0.5 text-xs text-brand">{errors.reps}</p>}
        </div>
      </div>
      <div className="mt-2">
        {effort === "rpe" && (
          <>
            <p className="text-xs text-muted">RPE（點一下）</p>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {RPE_OPTIONS.map((o) => (
                <button key={o} type="button" onClick={() => { setRpe(o); clearErr("effort"); }} className={chip(rpe === o)}>{o}</button>
              ))}
            </div>
            <p className="mt-1 text-[11px] text-muted">{rpeDefinition(Number(rpe))}</p>
          </>
        )}
        {effort === "rir" && (
          <>
            <p className="text-xs text-muted">RIR（還能做幾下）</p>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {RIR_OPTIONS.map((o) => (
                <button key={o} type="button" onClick={() => { setRir(o); clearErr("effort"); }} className={chip(rir === o)}>{o}</button>
              ))}
            </div>
          </>
        )}
        {effort === "mrs" && (
          <>
            <p className="text-xs text-muted">技術力竭？</p>
            <div className="mt-1 flex gap-1">
              {([[true, "到了"], [false, "沒到"]] as const).map(([v, l]) => (
                <button key={l} type="button" onClick={() => setMrs(v)} className={`flex-1 rounded-lg border px-2 py-2 text-sm ${mrs === v ? "border-brand bg-brand text-white" : "border-line bg-card"}`}>{l}</button>
              ))}
            </div>
          </>
        )}
        {errors.effort && <p className="mt-0.5 text-xs text-brand">{errors.effort}</p>}
      </div>
      <div className="mt-2 flex items-center gap-2">
        <button type="button" onClick={() => void save()} disabled={saveState.kind === "saving"} className="rounded-lg bg-brand px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50">{saveState.kind === "saving" ? "儲存中…" : "儲存"}</button>
        <button type="button" onClick={onCancel} className="rounded-lg border border-line px-3 py-1.5 text-sm">取消</button>
        <SaveStatus state={saveState} onRetry={() => void save()} />
      </div>
    </div>
  );
}

function ItemRow({ it, onChanged }: { it: ExecItem; onChanged: () => void }) {
  const eff = (["rpe", "rir", "mrs"].includes(it.planned.effort) ? it.planned.effort : "rpe") as "rpe" | "rir" | "mrs";
  const need = it.planned.sets;
  const short = it.done < need;
  const range = it.planned.loadMax > it.planned.loadMin ? `　區間 ${kg(it.planned.loadMin)}–${kg(it.planned.loadMax)} kg` : "";
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteSet, setDeleteSet] = useState<ExecSet | null>(null);
  const [delError, setDelError] = useState("");
  const [delBusy, setDelBusy] = useState(false);

  async function removeSet(s: ExecSet) {
    setDeleteSet(null);
    setDelBusy(true); setDelError("");
    try {
      await api(`/api/coach/sets?id=${s.id}`, { method: "DELETE" });
      onChanged();
    } catch (e) {
      setDelError(coachBlockedMessage(e) ?? (e instanceof ApiError ? e.message : "刪除失敗，請再試一次"));
    } finally { setDelBusy(false); }
  }

  return (
    <li className="py-2">
      <div className="flex items-baseline justify-between gap-2">
        <span className={`font-medium ${it.isMain ? "text-brand" : ""}`}>{it.exercise}</span>
        <span className={`font-mono text-xs tabular-nums ${it.done >= need ? "text-ok" : it.done ? "text-warn" : "text-muted"}`}>{it.done}/{need} 組</span>
      </div>
      <p className="text-xs text-muted">排的：{it.planned.sets}×{it.planned.reps}　{targetLabel(eff as Effort, it.planned.targetRpe, it.planned.targetRir)}{range}</p>
      {it.sets.length === 0
        ? <p className="mt-1 text-xs text-muted">{short ? "還沒有紀錄" : ""}</p>
        : (
          <ul className="mt-1 space-y-0.5 font-mono text-[13px] tabular-nums">
            {it.sets.map((s) => {
              const over = s.working && eff === "rpe" && s.rpe > it.planned.targetRpe + 0.25;
              if (editingId === s.id) {
                return (
                  <li key={s.id} className="py-1 font-sans">
                    <SetEditForm s={s} effort={eff} isMain={it.isMain} onCancel={() => setEditingId(null)} onSaved={() => { setEditingId(null); onChanged(); }} />
                  </li>
                );
              }
              return (
                <li key={s.id} className="flex flex-wrap items-baseline gap-x-3">
                  <span className="w-5 text-muted">{s.working ? s.setNo : "熱"}</span>
                  <span>{kg(s.kg)} kg × {s.reps}</span>
                  <span className={over ? "font-semibold text-brand" : ""}>{effortLabel(eff as Effort, { rpe: s.rpe, rir: s.rir, mrs: s.mrs })}</span>
                  <span className="text-[11px] text-muted">{clock(s.at)}{s.test ? "・測試組" : ""}{s.substitute ? `・替代：${s.substitute}` : ""}{s.coachModifiedAt ? "・教練改過" : ""}</span>
                  {s.note && <span className="w-full pl-8 font-sans text-xs text-muted">📝 {s.note}</span>}
                  <span className="flex gap-3 font-sans">
                    <button type="button" onClick={() => { setDelError(""); setEditingId(s.id); }} className="text-xs text-muted hover:text-brand" aria-label={`修改第 ${s.setNo} 組`}>修改</button>
                    <button type="button" onClick={() => { setDelError(""); setDeleteSet(s); }} disabled={delBusy} className="text-xs text-muted hover:text-brand disabled:opacity-50" aria-label={`刪除第 ${s.setNo} 組`}>刪除</button>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      {delError && <p className="mt-1 text-xs text-brand">{delError}</p>}
      {it.rest && (
        <p className={`mt-1 text-xs ${it.rest.long ? "font-medium text-warn" : "text-muted"}`}>
          組間間隔 平均 {mmss(it.rest.avgSec)}・最長 {mmss(it.rest.maxSec)}{it.rest.long ? "　⚠ 輔助項間隔偏長（建議提醒學員縮短，由你決定）" : ""}
        </p>
      )}
      {it.planned.note && <p className="mt-1 text-xs text-muted">教練備註：{it.planned.note}</p>}
      {it.openAdjustments > 0 && <p className="mt-1 text-xs text-brand">{it.openAdjustments} 筆調整待你回覆</p>}
      {it.videos.map((v) => <VideoRow key={v.id} v={v} onChanged={onChanged} />)}
      <ConfirmDialog
        open={deleteSet !== null}
        title={deleteSet ? `刪除第 ${deleteSet.setNo} 組？` : ""}
        body={deleteSet ? `${kg(deleteSet.kg)} kg × ${deleteSet.reps}，刪除後無法復原。` : ""}
        confirmLabel="刪除這一組"
        danger
        onConfirm={() => deleteSet && void removeSet(deleteSet)}
        onCancel={() => setDeleteSet(null)}
      />
    </li>
  );
}

function DayCard({ d, open, onToggle, onChanged }: { d: ExecDay; open: boolean; onToggle: () => void; onChanged: () => void }) {
  const [label, tone] = STATUS[d.status];
  const pct = d.setsPlanned ? Math.round((d.setsDone / d.setsPlanned) * 100) : 0;
  return (
    <Card className="!p-0">
      <button type="button" onClick={onToggle} className="block w-full px-4 py-3 text-left">
        <div className="flex items-baseline justify-between gap-2">
          <span className="font-bold">D{d.dayNo}{d.title ? `・${d.title}` : ""}<span className="ml-2 text-xs font-normal text-muted">第 {d.weekNo} 週・{d.date.slice(5)}</span></span>
          <span className={`shrink-0 text-xs font-medium ${tone}`}>{label}</span>
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-line"><div className={`h-full ${d.status === "done" ? "bg-ok" : "bg-brand"}`} style={{ width: `${pct}%` }} /></div>
        <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-3 text-xs text-muted">
          <span className="font-mono tabular-nums">{d.setsDone}/{d.setsPlanned} 組</span>
          <span>
            {d.feeling ? `感覺 ${FACES[d.feeling]}` : ""}
            {d.sessionRpe ? `　整堂 RPE ${d.sessionRpe}` : ""}
            {d.timing ? `　全程 ${d.timing.minutes}${d.timing.capped ? "+" : ""} 分${d.timing.hasBreak ? "（含中斷）" : ""}` : d.sessionMinutes ? `　${d.sessionMinutes} 分` : ""}
            {d.doneOn && d.doneOn !== d.date ? `　${d.doneOn.slice(5)} 完成` : ""}
          </span>
        </div>
      </button>
      {open && (
        <div className="border-t border-line px-4 pb-3">
          {d.timing && <p className="mt-2 text-xs text-muted">從第一組正式組 {clock(d.timing.startAt)} 開始 → {clock(d.timing.endAt)} 完成，全程 {d.timing.minutes}{d.timing.capped ? "+" : ""} 分鐘{d.timing.hasBreak ? "（含中斷，已排除超過 15 分鐘的間隔）" : ""}</p>}
          {d.studentNote && <p className="mt-2 rounded-md bg-bg p-2 text-sm">學員筆記：{d.studentNote}</p>}
          <ul className="divide-y divide-line">{d.items.map((it) => <ItemRow key={it.id} it={it} onChanged={onChanged} />)}</ul>
        </div>
      )}
    </Card>
  );
}

/** 教練：這位學員每一天的課表執行情況。點一天展開看每組實際做了什麼。最新在前。 */
export function ExecutionView({ studentId }: { studentId: string }) {
  const { data, error, reload } = useRemote(() => api<{ days: ExecDay[]; otherVideos: (ExecVideo & { date: string })[] }>(`/api/coach/execution?studentId=${studentId}`), `exec|${studentId}`);
  const [openId, setOpenId] = useState<string | null | undefined>(undefined);
  if (!data) return (error ? <p className="py-10 text-center text-muted">{error}</p> : <Skeleton />);
  if (!data.days.length) return <Card className="text-center text-muted">這位學員還沒有排課。</Card>;
  // 有做過的天（最新在前）排上面；還沒開始的天排在後面（照課表順序）
  const active = (d: ExecDay) => d.status !== "todo" || d.items.some((i) => i.sets.length > 0);
  const days = [...data.days.filter(active), ...data.days.filter((d) => !active(d)).reverse()];
  const latest = days[0];
  const open = openId === undefined ? latest.id : openId;
  const done = data.days.filter((d) => d.status === "done").length;
  return (
    <div className="space-y-2">
      <p className="px-1 text-xs text-muted">共 {data.days.length} 天課，{done} 天已完成・點一天看每組實際做了什麼（紅字＝RPE 比目標高）</p>
      {days.map((d) => <DayCard key={d.id} d={d} open={open === d.id} onToggle={() => setOpenId(open === d.id ? null : d.id)} onChanged={reload} />)}
      <Card>
        <h2 className="font-bold">教練上傳影片</h2>
        <p className="text-xs text-muted">傳給學員看的示範或回饋影片。</p>
        <VideoUploader studentId={studentId} askExercise onDone={reload} />
        {data.otherVideos.length > 0 && (
          <div className="mt-3 border-t border-line pt-2">
            <p className="text-xs text-muted">沒有綁在特定動作的影片</p>
            {data.otherVideos.map((v) => <VideoRow key={v.id} v={v} prefix={`${v.label}（${v.date.slice(5)}）`} onChanged={reload} />)}
          </div>
        )}
      </Card>
    </div>
  );
}
