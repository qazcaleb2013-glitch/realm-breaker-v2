"use client";

import { createContext, useContext, useEffect, useState, Suspense } from "react";
import { usePersonalModel } from "@/components/rpe-table-card";
import { prescribeKg, type PersonalModel } from "@/lib/personal-model";
import { liftOf } from "@/lib/analytics";
import { useSearchParams } from "next/navigation";
import { StudentPicker, useStudents } from "@/components/student-picker";
import { Btn, Card, ErrorList, inputCls, Skeleton } from "@/components/shell";
import { api, ApiError, useRemote } from "@/lib/client";
import { VideoToggle } from "@/components/video";
import { RecoveryCard } from "@/components/insights-panel";
import { CompetitionBanner } from "@/components/competitions-panel";
import { MAX_CYCLE_WEEKS } from "@/lib/cycles";
import { RpeAccuracyCard } from "@/components/rpe-accuracy-card";
import { ProgressionCurveCard } from "@/components/progression-curve-card";
import { DeloadCard } from "@/components/deload-card";
import { SheetImport } from "@/components/sheet-import";
import { CycleChart } from "@/components/cycle-chart";
import { addDays } from "@/lib/dates";
import { dayNoOf } from "@/lib/program";
import type { PlanItemInput } from "@/lib/plan";
import { WeekGlance, WeightAdjust } from "@/components/plan-tools";
import type { ExerciseDef } from "@/lib/exercise-library";
import { targetLabel } from "@/lib/effort";

type ItemDraft = PlanItemInput & { logged?: boolean; lastVideo?: { id: string; label: string } | null; hint?: Hint | null };
interface DayDraft { date: string; title: string; isD2: boolean; items: ItemDraft[] }
interface Progression { stepRangePct: { squat: [number, number]; bench: [number, number]; deadlift: [number, number] } }
interface CycleInfo { id: string; name: string; startWeek: string; weeks: number; weekNo: number; progression?: Progression }
const DEFAULT_PROG: Progression = { stepRangePct: { squat: [0, 2.5], bench: [0, 2.5], deadlift: [0, 2.5] } };
interface Hint { basis: "actual" | "plan"; baseKg: number; topKg: number | null; step: [number, number]; suggested: { min: number; max: number } }

/** 小數輸入（RPE、重量）：保留打字中的草稿（例如「6.」「80.5」），否則小數點會被立刻吃掉。 */
function DecimalInput({ value, onCommit, placeholder }: { value: number | undefined; onCommit: (v: number | undefined) => void; placeholder?: string }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      className={inputCls}
      inputMode="decimal"
      placeholder={placeholder}
      value={draft ?? (value === undefined ? "" : String(value))}
      onChange={(e) => {
        const t = e.target.value;
        setDraft(t);
        if (t === "") return onCommit(undefined);
        const v = Number(t);
        if (Number.isFinite(v)) onCommit(v);
      }}
      onBlur={() => setDraft(null)}
    />
  );
}

const blank = (): PlanItemInput => ({
  exercise: "", isMain: false, sets: 3, reps: 8, targetRpe: 7.5, effort: "rpe", loadMinKg: 0, loadMaxKg: 0,
  plannedKg: 0, volumeMode: "anchored", maxExtraSets: 0, note: "",
});

/** 從總覽點進來時帶 ?studentId=，直接選好那位學員。 */
export default function PlanPageRoute() {
  return <Suspense fallback={<Skeleton />}><PlanPage /></Suspense>;
}

function PlanPage() {
  const fromUrl = useSearchParams().get("studentId") ?? "";
  const { students } = useStudents();
  const [lib, setLib] = useState<ExerciseDef[]>([]);
  useEffect(() => { api<{ library: ExerciseDef[] }>("/api/coach/library").then((r) => setLib(r.library)).catch(() => undefined); }, []);
  const [picked, setPicked] = useState(fromUrl);
  // null = 讓伺服器挑「學員目前做到的那一週」
  const [week, setWeek] = useState<string | null>(null);
  const studentId = picked || students?.[0]?.id || "";
  const { data, error, reload } = useRemote(
    () => (studentId ? api<{ week: string; days: DayDraft[]; cycle: CycleInfo | null }>(`/api/coach/plan?studentId=${studentId}${week ? `&week=${week}` : ""}`) : Promise.resolve({ week: "", days: [], cycle: null })),
    `${studentId}|${week ?? "auto"}`,
  );

  if (!students) return <Skeleton />;
  if (!studentId) return <Card className="text-center text-muted">目前沒有學員。</Card>;
  const cur = week ?? data?.week ?? "";
  const cycle = data?.cycle ?? null;
  const pick = (id: string) => { setPicked(id); setWeek(null); };

  return (
    <div className="space-y-4 pb-6">
      <StudentPicker students={students} value={studentId} onChange={pick} />
      <CompetitionBanner key={`cb-${studentId}`} studentId={studentId} week={cur || undefined} />
      <datalist id="exercise-library">{lib.map((e) => <option key={e.id} value={e.name} />)}</datalist>
      {cycle && (
        <div className="flex items-center justify-between">
          <Btn variant="ghost" disabled={cycle.weekNo <= 1} onClick={() => setWeek(addDays(cur, -7))}>‹ 上一週</Btn>
          <div className="text-center">
            <b className="text-lg">W{cycle.weekNo}</b><span className="text-sm text-muted"> / {cycle.weeks}</span>
            <p className="text-xs text-muted">{cycle.name}</p>
          </div>
          <Btn variant="ghost" disabled={cycle.weekNo >= cycle.weeks} onClick={() => setWeek(addDays(cur, 7))}>下一週 ›</Btn>
        </div>
      )}
      <RecoveryCard key={`rc-${studentId}`} studentId={studentId} />
      {data && <CycleCard key={`${studentId}|${cycle?.id ?? "none"}|${cycle?.weeks ?? 0}`} studentId={studentId} cycle={cycle} onChanged={() => { setWeek(null); reload(); }} />}
      <RpeAccuracyCard key={`ra-${studentId}`} studentId={studentId} />
      {cycle && cur && <ProgressionCurveCard key={`pc-${studentId}-${cur}`} studentId={studentId} week={cur} />}
      {cycle && <CycleChart cycleId={cycle.id} weekNo={cycle.weekNo} version={String(JSON.stringify(data?.days ?? []).length)} />}
      {cycle && cur && cycle.weekNo < cycle.weeks && <DeloadCard key={`dl-${studentId}`} studentId={studentId} nextWeek={addDays(cur, 7)} nextLabel={`W${cycle.weekNo + 1}`} onApplied={reload} />}
      {cycle && cur && <SheetImport key={`si-${studentId}-${cur}`} studentId={studentId} week={cur} weekLabel={`W${cycle.weekNo}`} onDone={reload} />}
      {!data ? (error ? <p className="text-center text-muted">{error}</p> : <Skeleton />) : !cycle ? (
        <Card className="text-sm text-muted">先建立這位學員的訓練週期（例如 12 週），才能排每一週的課。</Card>
      ) : data.days.length === 0 ? (
        <EmptyWeek studentId={studentId} week={cur} cycle={cycle} onLoaded={reload} />
      ) : (
        <PlanEditor key={`${studentId}|${cur}|${JSON.stringify(data.days).length}`} studentId={studentId} week={cur} initial={data.days} lib={lib} onSaved={reload} />
      )}
    </div>
  );
}

const ModelCtx = createContext<PersonalModel | null>(null);

function PlanEditor({ studentId, week, initial, lib, onSaved }: { studentId: string; week: string; initial: DayDraft[]; lib: ExerciseDef[]; onSaved: () => void }) {
  const [days, setDays] = useState<DayDraft[]>(initial);
  const [error, setError] = useState<{ message: string; details: string[] }>({ message: "", details: [] });
  const [saved, setSaved] = useState("");
  /** 已存在伺服器上的日期（每天儲存、刪除會用到） */
  const [persisted, setPersisted] = useState<Set<string>>(() => new Set(initial.map((d) => d.date)));
  const [dayMsg, setDayMsg] = useState<{ date: string; ok: boolean; text: string; details: string[] } | null>(null);
  const update = (i: number, fn: (d: DayDraft) => DayDraft) => setDays((ds) => ds.map((d, n) => (n === i ? fn(d) : d)));

  /** 整週儲存（會移除本週沒列出的天） */
  async function save() {
    setSaved(""); setError({ message: "", details: [] });
    try {
      await api("/api/coach/plan", { method: "PUT", body: { studentId, week, days } });
      setSaved("已儲存"); onSaved();
    } catch (e) {
      if (e instanceof ApiError) setError({ message: e.message, details: e.details });
    }
  }
  /** 只儲存這一天，其他天不動、不用整週一起存。 */
  async function saveDay(d: DayDraft) {
    setDayMsg(null);
    try {
      await api("/api/coach/plan", { method: "PUT", body: { studentId, week, days: [d], partial: true } });
      setPersisted((p) => new Set(p).add(d.date));
      setDayMsg({ date: d.date, ok: true, text: `D${dayNoOf(d.date)} 已儲存`, details: [] });
    } catch (e) {
      const err = e instanceof ApiError ? e : null;
      setDayMsg({ date: d.date, ok: false, text: err?.message ?? "儲存失敗", details: err?.details ?? [] });
    }
  }
  /** 刪除這一天：已存在的會從伺服器刪掉（有紀錄的不能刪）；還沒存的只是從畫面拿掉。 */
  async function deleteDay(i: number, d: DayDraft) {
    setDayMsg(null);
    if (persisted.has(d.date)) {
      try {
        await api("/api/coach/plan", { method: "PUT", body: { studentId, week, days: [], partial: true, deleteDates: [d.date] } });
      } catch (e) {
        const err = e instanceof ApiError ? e : null;
        setDayMsg({ date: d.date, ok: false, text: err?.message ?? "刪除失敗", details: err?.details ?? [] });
        return;
      }
      setPersisted((p) => { const n = new Set(p); n.delete(d.date); return n; });
    }
    setDays(days.filter((_, n) => n !== i));
  }
  async function copyLast() {
    const prev = await api<{ days: DayDraft[] }>(`/api/coach/plan?studentId=${studentId}&week=${addDays(week, -7)}`);
    setDays(prev.days.map((d) => ({ ...d, date: addDays(d.date, 7), items: d.items.map((x) => ({ ...x, logged: false })) })));
  }

  const { data: pmodel } = usePersonalModel(studentId);
  return (
    <ModelCtx.Provider value={pmodel ?? null}>
    <>
      <WeekGlance days={days} lib={lib} />
      <WeightAdjust days={days} original={initial} onSave={save}
        onChange={(date, idx, r) => setDays((ds) => ds.map((d) => d.date !== date ? d : { ...d, items: d.items.map((it, n) => n !== idx ? it : { ...it, loadMinKg: r.min, loadMaxKg: r.max, plannedKg: (r.min + r.max) / 2 }) }))} />
      {days.map((d, i) => (
        <Card key={d.date} id={`day-${d.date}`}>
          <div className="flex items-center gap-2">
            <b className="shrink-0">D{dayNoOf(d.date)}</b>
            <input className={inputCls} placeholder="標題" value={d.title} onChange={(e) => update(i, (x) => ({ ...x, title: e.target.value }))} />
            <label className="flex shrink-0 items-center gap-1 text-xs text-muted"><input type="checkbox" checked={d.isD2} onChange={(e) => update(i, (x) => ({ ...x, isD2: e.target.checked }))} />D2</label>
            <button className="shrink-0 text-xs text-muted hover:text-brand" onClick={() => deleteDay(i, d)}>刪除這天</button>
          </div>
          <div className="mt-3 space-y-3">
            {d.items.map((it, j) => (
              <ItemEditor key={j} item={it}
                onChange={(next) => update(i, (x) => ({ ...x, items: x.items.map((y, n) => (n === j ? next : y)) }))}
                onRemove={() => update(i, (x) => ({ ...x, items: x.items.filter((_, n) => n !== j) }))} />
            ))}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <Btn variant="ghost" onClick={() => update(i, (x) => ({ ...x, items: [...x.items, blank()] }))}>＋ 動作</Btn>
            <Btn onClick={() => saveDay(d)}>儲存這天</Btn>
            {dayMsg?.date === d.date && (
              <span className={`text-sm ${dayMsg.ok ? "text-ok" : "text-brand"}`}>{dayMsg.text}</span>
            )}
          </div>
          {dayMsg?.date === d.date && !dayMsg.ok && dayMsg.details.length > 0 && (
            <ul className="mt-2 list-disc pl-5 text-xs text-brand">{dayMsg.details.map((x) => <li key={x}>{x}</li>)}</ul>
          )}
        </Card>
      ))}
      <AddDay week={week} existing={days.map((d) => d.date)} onAdd={(date) => setDays([...days, { date, title: "", isD2: false, items: [blank()] }].sort((a, b) => a.date.localeCompare(b.date)))} />
      <ErrorList message={error.message} details={error.details} />
      <div className="flex items-center gap-3">
        <Btn variant="ghost" onClick={save}>整週一起儲存</Btn>
        <Btn variant="ghost" onClick={copyLast}>複製上一週</Btn>
        <span className="text-sm text-ok">{saved}</span>
      </div>
    </>
    </ModelCtx.Provider>
  );
}

function AddDay({ week, existing, onAdd }: { week: string; existing: string[]; onAdd: (date: string) => void }) {
  const free = Array.from({ length: 7 }, (_, n) => addDays(week, n)).filter((d) => !existing.includes(d));
  if (free.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {free.map((d) => <Btn key={d} variant="ghost" onClick={() => onAdd(d)}>＋ D{dayNoOf(d)}</Btn>)}
    </div>
  );
}

/** 收合時的一行摘要 */
function itemSummary(item: ItemDraft): string {
  const name = item.exercise || "（未命名）";
  if (item.isMain && item.scheme === "topset") {
    return `${name}　Top ${item.topSetReps ?? 3} 下 ＋ 回拉 ${Math.max(0, item.sets - 1)}×${item.reps}（${item.backoffPct ?? 85}%）${item.volumeMode === "unlimited" ? "・無限加" : ""}`;
  }
  if (item.isMain) return `${name}　${item.sets}×${item.reps}　RPE ${item.targetRpe}　${item.loadMinKg}–${item.loadMaxKg} kg${item.volumeMode === "unlimited" ? "・無限加" : ""}`;
  return `${name}　${item.sets}×${item.reps}　${targetLabel(item.effort, item.targetRpe, item.targetRir)}${item.volumeMode === "unlimited" ? "・無限加" : ""}`;
}

function ItemEditor({ item, onChange, onRemove }: { item: ItemDraft; onChange: (i: ItemDraft) => void; onRemove: () => void }) {
  // 新動作預設展開；輸入完按「收起」就只剩一行摘要
  const [open, setOpen] = useState(!item.exercise);
  if (!open) {
    return (
      <div className="flex items-center gap-2 rounded-lg bg-bg px-3 py-2">
        <p className="min-w-0 flex-1 truncate text-sm">{itemSummary(item)}</p>
        {item.isMain && <span className="shrink-0 text-[11px] text-brand">主項</span>}
        <button className="shrink-0 text-xs text-brand" onClick={() => setOpen(true)}>編輯</button>
      </div>
    );
  }
  const set = <K extends keyof PlanItemInput>(k: K, v: PlanItemInput[K]) => onChange({ ...item, [k]: v });
  /** 重量區間：教練只設定下限～上限；系統內部用中點當預設起始重量。只有主項才有。 */
  const setRange = (lo: number, hi: number) =>
    onChange({ ...item, loadMinKg: lo, loadMaxKg: hi, plannedKg: Math.round(((lo + hi) / 2) / 1.25) * 1.25 });
  const n = (k: "sets" | "reps" | "maxExtraSets") => (
    <input className={inputCls} inputMode="decimal" value={String(item[k])} onChange={(e) => set(k, Number(e.target.value) || 0)} />
  );
  const cell = (label: string, node: React.ReactNode) => <label className="block text-[11px] text-muted">{label}{node}</label>;

  /** 勾選／取消主項：主項一律 RPE 並要設重量區間；輔助項不設區間，改用 RPE／RIR／MRS。 */
  const toggleMain = (main: boolean) =>
    onChange(main
      ? { ...item, isMain: true, effort: "rpe", targetRir: undefined, targetRpe: item.targetRpe >= 1 && item.targetRpe <= 10 ? item.targetRpe : 7.5 }
      : { ...item, isMain: false, loadMinKg: 0, loadMaxKg: 0, plannedKg: 0, volumeMode: "anchored", maxExtraSets: 0, hint: null, scheme: "straight" });
  const setEffort = (effort: "rpe" | "rir" | "mrs") =>
    onChange({
      ...item, effort,
      targetRir: effort === "rir" ? (item.targetRir ?? 2) : undefined,
      targetRpe: effort === "rpe" ? (item.targetRpe >= 1 && item.targetRpe <= 10 && item.effort === "rpe" ? item.targetRpe : 7.5) : effort === "rir" ? 10 - (item.targetRir ?? 2) : 10,
    });
  const setRir = (v: number) => onChange({ ...item, targetRir: v, targetRpe: 10 - v });
  const isTop = item.isMain && item.scheme === "topset";
  /** 勾 Top set：自動帶預設值（組數至少 2、Top 3 下、回拉 85%），取消就回直排 */
  const setTop = (on: boolean) =>
    onChange(on
      ? { ...item, scheme: "topset", sets: Math.max(2, item.sets), topSetReps: item.topSetReps ?? 3, backoffPct: item.backoffPct ?? 85, volumeMode: item.volumeMode === "unlimited" ? "unlimited" : "anchored" }
      : { ...item, scheme: "straight" });

  return (
    <div className="rounded-lg bg-bg p-3">
      <div className="flex items-center gap-2">
        <input className={inputCls} list="exercise-library" placeholder="動作名稱（可從動作庫選）" value={item.exercise} disabled={item.logged} onChange={(e) => set("exercise", e.target.value)} />
        <label className="flex shrink-0 items-center gap-1 text-xs text-muted"><input type="checkbox" checked={item.isMain} onChange={(e) => toggleMain(e.target.checked)} />主項</label>
        {item.isMain && <label className="flex shrink-0 items-center gap-1 text-xs text-muted"><input type="checkbox" checked={isTop} onChange={(e) => setTop(e.target.checked)} />Top set</label>}
        {item.logged ? <span className="shrink-0 text-xs text-muted">已有紀錄</span> : <button className="shrink-0 text-xs text-muted hover:text-brand" onClick={onRemove}>移除</button>}
      </div>

      {!isTop && <div className="mt-2 grid grid-cols-2 gap-2">{cell("組數", n("sets"))}{cell("次數", n("reps"))}</div>}
      {!isTop && !item.isMain && (
        <div className="mt-2">
          {cell("模式", (
            <select className={inputCls} value={item.volumeMode} onChange={(e) => set("volumeMode", e.target.value as "anchored" | "capacity" | "unlimited")}>
              <option value="anchored">組數固定</option><option value="capacity">容量（可加組）</option><option value="unlimited">無限加組（GTG）</option>
            </select>))}
        </div>
      )}

      {isTop ? (
        <div className="mt-2 space-y-2 rounded-lg border-l-4 border-brand bg-white p-3">
          <p className="text-xs font-semibold text-brand">Top set ＋ 回拉</p>
          <div className="grid grid-cols-2 gap-2">
            {cell("總組數（含 Top）", n("sets"))}
            {cell("回拉次數", n("reps"))}
          </div>
          <p className="text-[11px] font-semibold text-muted">Top set（第 1 組）</p>
          <div className="grid grid-cols-2 gap-2">
            {cell("Top 次數", <input className={inputCls} inputMode="numeric" value={String(item.topSetReps ?? 3)} onChange={(e) => set("topSetReps", Number(e.target.value) || 0)} />)}
            {cell("Top 目標 RPE", <DecimalInput value={item.targetRpe} onCommit={(v) => set("targetRpe", v ?? 0)} />)}
            {cell("Top 區間 下限 kg", <DecimalInput value={item.loadMinKg} onCommit={(v) => setRange(v ?? 0, item.loadMaxKg)} />)}
            {cell("Top 區間 上限 kg", <DecimalInput value={item.loadMaxKg} onCommit={(v) => setRange(item.loadMinKg, v ?? 0)} />)}
          </div>
          <p className="text-[11px] font-semibold text-muted">回拉（第 2 組起）</p>
          <div className="grid grid-cols-2 gap-2">
            {cell("重量 % of Top", <input className={inputCls} inputMode="numeric" value={String(item.backoffPct ?? 85)} onChange={(e) => set("backoffPct", Number(e.target.value) || 0)} />)}
            {cell("回拉目標 RPE", <DecimalInput value={item.backoffRpe} placeholder={String(item.targetRpe)} onCommit={(v) => set("backoffRpe", v)} />)}
            {cell("模式", (
              <select className={inputCls} value={item.volumeMode === "unlimited" ? "unlimited" : "anchored"} onChange={(e) => set("volumeMode", e.target.value as "anchored" | "unlimited")}>
                <option value="anchored">組數固定</option><option value="unlimited">無限加回拉（GTG）</option>
              </select>))}
          </div>
          <p className="text-[11px] text-muted">
            第 1 組 {item.topSetReps ?? 3} 下（區間內自己選），第 2–{item.sets} 組 {item.reps} 下，重量約 Top 的 {item.backoffPct ?? 85}%。回拉 RPE 留空就沿用 Top 的目標 RPE。{item.volumeMode === "unlimited" ? " 無限加回拉：Top 做完後學員可以一直按「➕」加回拉組（疲勞點）。" : ""}
          </p>
        </div>
      ) : item.isMain ? (
        <>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {cell("目標 RPE", <DecimalInput value={item.targetRpe} onCommit={(v) => set("targetRpe", v ?? 0)} />)}
            {cell("最多加組", n("maxExtraSets"))}
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {cell("重量區間 下限 kg", (
              <DecimalInput value={item.loadMinKg} onCommit={(v) => setRange(v ?? 0, item.loadMaxKg)} />))}
            {cell("重量區間 上限 kg", (
              <DecimalInput value={item.loadMaxKg} onCommit={(v) => setRange(item.loadMinKg, v ?? 0)} />))}
          </div>
          <div className="mt-2">
            {cell("模式", (
              <select className={inputCls} value={item.volumeMode} onChange={(e) => set("volumeMode", e.target.value as "anchored" | "capacity" | "unlimited")}>
                <option value="anchored">組數固定</option><option value="capacity">容量（可加組）</option><option value="unlimited">無限加組（GTG）</option>
              </select>))}
          </div>
          <p className="mt-1 text-[11px] text-muted">學員在這個區間內自己選重量。要改成 Top set 請勾上方的「Top set」。{item.volumeMode === "unlimited" ? " 無限加組：學員可以一直按「➕ 加一組」，系統不會建議加減。" : ""}</p>
        </>
      ) : (
        <>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {cell("強度指標", (
              <select className={inputCls} value={item.effort} onChange={(e) => setEffort(e.target.value as "rpe" | "rir" | "mrs")}>
                <option value="rpe">RPE</option><option value="rir">RIR（還能做幾下）</option><option value="mrs">MRS（做到技術力竭）</option>
              </select>))}
            {item.effort === "rpe" && cell("目標 RPE", <DecimalInput value={item.targetRpe} onCommit={(v) => set("targetRpe", v ?? 0)} />)}
            {item.effort === "rir" && cell("目標 RIR", <input className={inputCls} inputMode="numeric" value={String(item.targetRir ?? 2)} onChange={(e) => setRir(Math.max(0, Math.min(10, Math.floor(Number(e.target.value) || 0))))} />)}
            {item.effort === "mrs" && <div className="flex items-end pb-2 text-xs text-muted">每組做到技術力竭</div>}
          </div>
          <p className="mt-1 text-[11px] text-muted">輔助項不設重量，學員自己選，只要記錄就好。</p>
        </>
      )}

      <input className={`${inputCls} mt-2`} placeholder="備註（選填）" value={item.note} onChange={(e) => set("note", e.target.value)} />
      <input className={`${inputCls} mt-2`} placeholder="熱身說明（選填，學員看得到，例：槓鈴 ×10、40kg ×5、60kg ×3）" value={item.warmup ?? ""} onChange={(e) => set("warmup", e.target.value)} />
      {item.isMain && <RpeSuggest item={item} onApply={(kg) => setRange(Math.max(0, kg - 2.5), kg + 2.5)} />}
      {item.isMain && item.hint && (
        <div className="mt-2 rounded-lg bg-brand-soft p-2 text-xs">
          <p>
            {item.hint.basis === "actual" ? "上週實際平均" : "上週課表區間中點（上週沒有紀錄）"} <b>{item.hint.baseKg}</b> kg
            {item.hint.topKg ? `（Top set ${item.hint.topKg}）` : ""}　你的調整 {item.hint.step[0]}%～{item.hint.step[1]}%
          </p>
          <div className="mt-1">
            <button className="rounded border border-line bg-white px-2 py-1" onClick={() => setRange(item.hint!.suggested.min, item.hint!.suggested.max)}>
              套用建議區間 {item.hint.suggested.min}～{item.hint.suggested.max} kg</button>
          </div>
        </div>
      )}
      {item.lastVideo && <div className="mt-2"><VideoToggle id={item.lastVideo.id} label={`▶ 上一次訓練影片（${item.lastVideo.label}）`} /></div>}
      <div className="mt-3 flex justify-end">
        <button className="text-xs text-brand" onClick={() => { if (item.exercise) setOpen(false); }} disabled={!item.exercise}
          title={item.exercise ? "" : "先填動作名稱"}>收起 ▲</button>
      </div>
    </div>
  );
}

function EmptyWeek({ studentId, week, cycle, onLoaded }: { studentId: string; week: string; cycle: CycleInfo | null; onLoaded: () => void }) {
  const [error, setError] = useState<{ message: string; details: string[] }>({ message: "", details: [] });
  const [busy, setBusy] = useState(false);
  async function load() {
    setBusy(true); setError({ message: "", details: [] });
    try {
      await api("/api/coach/plan", { method: "PUT", body: { studentId, week, sample: true } });
      onLoaded();
    } catch (e) {
      setError({ message: e instanceof ApiError ? e.message : "載入失敗", details: e instanceof ApiError ? e.details : [] });
    }
    setBusy(false);
  }
  const canCopy = !!cycle && cycle.weekNo > 1;
  async function copyForward() {
    setBusy(true); setError({ message: "", details: [] });
    try {
      await api("/api/coach/cycles/copy-week", { body: { studentId, week } });
      onLoaded();
    } catch (e) {
      setError({ message: e instanceof ApiError ? e.message : "複製失敗", details: [] });
    }
    setBusy(false);
  }
  return (
    <Card>
      <h2 className="font-bold">這一週還沒有課表</h2>
      {canCopy && (
        <div className="mt-2 rounded-lg bg-brand-soft p-3 text-sm">
          <p className="font-semibold text-brand">第 {cycle!.weekNo} 週：複製上一週</p>
          <p className="mt-1 text-muted">把上一週的課原樣複製過來，重量區間不會自動變。蹲、臥、硬主項旁邊會顯示「上週實際平均重量 × 你設定的百分比」算出的建議區間，要不要套用由你決定。</p>
          <Btn onClick={copyForward} disabled={busy} className="mt-2">{busy ? "複製中…" : "複製上一週"}</Btn>
        </div>
      )}
      <p className="mt-1 text-sm text-muted">可以按下面的按鈕放入一份示範課表（週一、三、五），放進去之後每個欄位都能改。也可以用下面的「＋」自己從頭排。</p>
      <div className="mt-3 flex items-center gap-3">
        <Btn onClick={load} disabled={busy}>{busy ? "載入中…" : "載入示範課表"}</Btn>
      </div>
      <ErrorList message={error.message} details={error.details} />
      <AddDay week={week} existing={[]} onAdd={async (date) => {
        setBusy(true); setError({ message: "", details: [] });
        try {
          // 先放一個占位動作，課表才會通過驗證；之後直接改名即可
          const placeholder = { ...blank(), exercise: "新動作" };
          await api("/api/coach/plan", { method: "PUT", body: { studentId, week, days: [{ date, title: "", isD2: false, items: [placeholder] }] } });
          onLoaded();
        } catch (e) { setError({ message: e instanceof ApiError ? e.message : "新增失敗", details: e instanceof ApiError ? e.details : [] }); }
        setBusy(false);
      }} />
    </Card>
  );
}

/** 訓練週期：顯示這週在第幾週，可新增、改長度、改名稱、刪除。 */
function CycleCard({ studentId, cycle, onChanged }: { studentId: string; cycle: CycleInfo | null; onChanged: () => void }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(cycle?.name ?? "");
  const [weeks, setWeeks] = useState(String(cycle?.weeks ?? 4));
  const prog = cycle?.progression?.stepRangePct ? cycle.progression : DEFAULT_PROG;
  const [r, setR] = useState({
    squatLo: String(prog.stepRangePct.squat[0]), squatHi: String(prog.stepRangePct.squat[1]),
    benchLo: String(prog.stepRangePct.bench[0]), benchHi: String(prog.stepRangePct.bench[1]),
    deadLo: String(prog.stepRangePct.deadlift[0]), deadHi: String(prog.stepRangePct.deadlift[1]),
  });
  const [error, setError] = useState("");

  async function save() {
    setError("");
    const body = {
      studentId, name, weeks: Number(weeks),
      progression: { stepRangePct: {
        squat: [Number(r.squatLo), Number(r.squatHi)],
        bench: [Number(r.benchLo), Number(r.benchHi)],
        deadlift: [Number(r.deadLo), Number(r.deadHi)],
      } },
    };
    try {
      if (cycle) await api("/api/coach/cycles", { method: "PUT", body: { id: cycle.id, ...body } });
      else await api("/api/coach/cycles", { body });
      setEditing(false); onChanged();
    } catch (e) { setError(e instanceof ApiError ? e.message : "儲存失敗"); }
  }
  async function remove() {
    if (!cycle) return;
    // 要輸入週期名稱才會刪，避免誤觸
    const typed = prompt(`要刪除週期「${cycle.name}」嗎？已排好的課不會被刪除。\n\n請輸入週期名稱「${cycle.name}」確認刪除：`);
    if (typed === null) return;
    if (typed.trim() !== cycle.name.trim()) { setError("名稱不一樣，沒有刪除"); return; }
    try { await api(`/api/coach/cycles?id=${cycle.id}`, { method: "DELETE" }); onChanged(); }
    catch (e) { setError(e instanceof ApiError ? e.message : "刪除失敗"); }
  }

  if (!editing) {
    return (
      <Card className="flex items-center justify-between gap-2">
        {cycle ? (
          <div>
            <p className="text-xs text-muted">訓練週期</p>
            <p className="font-bold">{cycle.name}　第 {cycle.weekNo} / {cycle.weeks} 週</p>
            <p className="text-xs text-muted">共 {cycle.weeks} 週，目前看的是第 {cycle.weekNo} 週</p>
          </div>
        ) : <p className="text-sm text-muted">這位學員還沒有訓練週期。</p>}
        {cycle
          ? <button className="shrink-0 text-xs text-muted underline-offset-2 hover:underline" onClick={() => setEditing(true)}>週期設定</button>
          : <Btn variant="ghost" onClick={() => setEditing(true)}>＋ 新增週期</Btn>}
      </Card>
    );
  }
  return (
    <Card>
      <h2 className="font-bold">{cycle ? "修改訓練週期" : "新增訓練週期"}</h2>
      <p className="mt-3 text-sm font-semibold">每週調整區間（相對上週實際平均重量的 %）</p>
      <p className="text-xs text-muted">只有你看得到，可以填負數（減載）。複製上一週後，蹲、臥、硬主項旁邊會顯示「上週實際平均重量 ×（1 + 這個百分比）」當建議區間，要調多少由你決定。學員只看到你設的重量區間，區間內自己選。</p>
      <div className="mt-2 space-y-2">
        {([["蹲舉", "squatLo", "squatHi"], ["臥推", "benchLo", "benchHi"], ["硬舉", "deadLo", "deadHi"]] as const).map(([label, lo, hi]) => (
          <div key={label} className="flex items-center gap-2 text-sm">
            <span className="w-12 shrink-0">{label}</span>
            <input className={inputCls} inputMode="decimal" value={r[lo]} onChange={(e) => setR({ ...r, [lo]: e.target.value })} aria-label={`${label} 下限`} />
            <span className="text-muted">% ～</span>
            <input className={inputCls} inputMode="decimal" value={r[hi]} onChange={(e) => setR({ ...r, [hi]: e.target.value })} aria-label={`${label} 上限`} />
            <span className="text-muted">%</span>
          </div>
        ))}
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <label className="col-span-2 block text-xs text-muted">名稱
          <input className={`${inputCls} mt-1`} placeholder="例：基礎力量期" value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="col-span-2 block text-xs text-muted">長度（週，1–{MAX_CYCLE_WEEKS}）
          <div className="mt-1 flex items-center gap-1">
            <button className="rounded-lg border border-line bg-white px-3 py-2" onClick={() => setWeeks(String(Math.max(1, Number(weeks) - 1)))}>−</button>
            <input className={`${inputCls} text-center`} inputMode="numeric" value={weeks} onChange={(e) => setWeeks(e.target.value)} />
            <button className="rounded-lg border border-line bg-white px-3 py-2" onClick={() => setWeeks(String(Math.min(MAX_CYCLE_WEEKS, Number(weeks) + 1)))}>＋</button>
          </div>
        </label>
      </div>
      <div className="mt-3 flex gap-2"><Btn onClick={save}>儲存</Btn><Btn variant="ghost" onClick={() => setEditing(false)}>取消</Btn></div>
      <ErrorList message={error} />
      {cycle && (
        <div className="mt-6 border-t border-line pt-3">
          <button className="text-xs text-muted underline-offset-2 hover:text-brand hover:underline" onClick={remove}>刪除這個週期…</button>
        </div>
      )}
    </Card>
  );
}

/** 個人 RPE 表建議：用這位學員自己的表，算目標次數 × RPE 的重量。只是建議，按了才套用。 */
function RpeSuggest({ item, onApply }: { item: ItemDraft; onApply: (kg: number) => void }) {
  const model = useContext(ModelCtx);
  const lift = liftOf(item.exercise);
  const m = lift ? model?.lifts.find((l) => l.lift === lift) : null;
  const reps = item.scheme === "topset" ? item.topSetReps ?? 3 : item.reps;
  const s = m ? prescribeKg(m, reps, item.targetRpe) : null;
  if (!s) return null;
  const diff = Math.round((s.pct - s.genericPct) * 10) / 10;
  return (
    <div className="mt-2 rounded-lg border border-line p-2 text-xs">
      <p>
        個人 RPE 表：{reps} 下 @RPE {item.targetRpe} ≈ <b>{s.pct}%</b>（起點表 {s.genericPct}%{Math.abs(diff) >= 0.5 ? `，${diff > 0 ? "高" : "低"} ${Math.abs(diff)}%` : ""}）× 今日 1RM {s.oneRm} ≈ <b>{s.kg} kg</b>
      </p>
      <button type="button" className="mt-1 rounded border border-line bg-card px-2 py-1" onClick={() => onApply(s.kg)}>套用區間 {Math.max(0, s.kg - 2.5)}～{s.kg + 2.5} kg</button>
    </div>
  );
}
