"use client";

import { useState } from "react";
import { StudentPicker, useStudents } from "@/components/student-picker";
import { Btn, Card, ErrorList, inputCls } from "@/components/shell";
import { api, ApiError, dayLabel, useRemote } from "@/lib/client";
import { addDays, todayTaipei, weekStart } from "@/lib/dates";
import type { PlanItemInput } from "@/lib/plan";

interface DayDraft { date: string; title: string; isD2: boolean; items: (PlanItemInput & { logged?: boolean })[] }

const blank = (): PlanItemInput => ({
  exercise: "", isMain: false, sets: 3, reps: 8, targetRpe: 7.5, loadMinKg: 0, loadMaxKg: 0,
  plannedKg: 0, volumeMode: "anchored", maxExtraSets: 0, note: "",
});

export default function PlanPage() {
  const students = useStudents();
  const [picked, setPicked] = useState("");
  const [week, setWeek] = useState(weekStart(todayTaipei()));
  const studentId = picked || students?.[0]?.id || "";
  const { data, error, reload } = useRemote(
    () => (studentId ? api<{ days: DayDraft[] }>(`/api/coach/plan?studentId=${studentId}&week=${week}`) : Promise.resolve({ days: [] })),
    `${studentId}|${week}`,
  );

  if (!students) return <p className="py-10 text-center text-muted">讀取中…</p>;
  if (!studentId) return <Card className="text-center text-muted">目前沒有學員。</Card>;

  return (
    <div className="space-y-4 pb-6">
      <StudentPicker students={students} value={studentId} onChange={setPicked} />
      <div className="flex items-center justify-between">
        <Btn variant="ghost" onClick={() => setWeek(addDays(week, -7))}>上一週</Btn>
        <b>{week} 起</b>
        <Btn variant="ghost" onClick={() => setWeek(addDays(week, 7))}>下一週</Btn>
      </div>
      {!data ? <p className="text-center text-muted">{error || "讀取中…"}</p> : data.days.length === 0 ? (
        <EmptyWeek studentId={studentId} week={week} onLoaded={reload} />
      ) : (
        <PlanEditor key={`${studentId}|${week}|${JSON.stringify(data.days).length}`} studentId={studentId} week={week} initial={data.days} onSaved={reload} />
      )}
    </div>
  );
}

function PlanEditor({ studentId, week, initial, onSaved }: { studentId: string; week: string; initial: DayDraft[]; onSaved: () => void }) {
  const [days, setDays] = useState<DayDraft[]>(initial);
  const [error, setError] = useState<{ message: string; details: string[] }>({ message: "", details: [] });
  const [saved, setSaved] = useState("");
  const update = (i: number, fn: (d: DayDraft) => DayDraft) => setDays((ds) => ds.map((d, n) => (n === i ? fn(d) : d)));

  async function save() {
    setSaved(""); setError({ message: "", details: [] });
    try {
      await api("/api/coach/plan", { method: "PUT", body: { studentId, week, days } });
      setSaved("已儲存"); onSaved();
    } catch (e) {
      if (e instanceof ApiError) setError({ message: e.message, details: e.details });
    }
  }
  async function copyLast() {
    const prev = await api<{ days: DayDraft[] }>(`/api/coach/plan?studentId=${studentId}&week=${addDays(week, -7)}`);
    setDays(prev.days.map((d) => ({ ...d, date: addDays(d.date, 7), items: d.items.map((x) => ({ ...x, logged: false })) })));
  }

  return (
    <>
      {days.map((d, i) => (
        <Card key={d.date}>
          <div className="flex items-center gap-2">
            <b className="shrink-0">{dayLabel(d.date)}</b>
            <input className={inputCls} placeholder="標題" value={d.title} onChange={(e) => update(i, (x) => ({ ...x, title: e.target.value }))} />
            <label className="flex shrink-0 items-center gap-1 text-xs text-muted"><input type="checkbox" checked={d.isD2} onChange={(e) => update(i, (x) => ({ ...x, isD2: e.target.checked }))} />D2</label>
            <button className="shrink-0 text-xs text-muted hover:text-brand" onClick={() => setDays(days.filter((_, n) => n !== i))}>刪除這天</button>
          </div>
          <div className="mt-3 space-y-3">
            {d.items.map((it, j) => (
              <ItemEditor key={j} item={it}
                onChange={(next) => update(i, (x) => ({ ...x, items: x.items.map((y, n) => (n === j ? next : y)) }))}
                onRemove={() => update(i, (x) => ({ ...x, items: x.items.filter((_, n) => n !== j) }))} />
            ))}
          </div>
          <Btn variant="ghost" className="mt-3" onClick={() => update(i, (x) => ({ ...x, items: [...x.items, blank()] }))}>＋ 動作</Btn>
        </Card>
      ))}
      <AddDay week={week} existing={days.map((d) => d.date)} onAdd={(date) => setDays([...days, { date, title: "", isD2: false, items: [blank()] }].sort((a, b) => a.date.localeCompare(b.date)))} />
      <ErrorList message={error.message} details={error.details} />
      <div className="flex items-center gap-3">
        <Btn onClick={save}>儲存這週</Btn>
        <Btn variant="ghost" onClick={copyLast}>複製上一週</Btn>
        <span className="text-sm text-ok">{saved}</span>
      </div>
    </>
  );
}

function AddDay({ week, existing, onAdd }: { week: string; existing: string[]; onAdd: (date: string) => void }) {
  const free = Array.from({ length: 7 }, (_, n) => addDays(week, n)).filter((d) => !existing.includes(d));
  if (free.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {free.map((d) => <Btn key={d} variant="ghost" onClick={() => onAdd(d)}>＋ {dayLabel(d)}</Btn>)}
    </div>
  );
}

function ItemEditor({ item, onChange, onRemove }: { item: PlanItemInput & { logged?: boolean }; onChange: (i: PlanItemInput & { logged?: boolean }) => void; onRemove: () => void }) {
  const set = <K extends keyof PlanItemInput>(k: K, v: PlanItemInput[K]) => onChange({ ...item, [k]: v });
  const n = (k: "sets" | "reps" | "targetRpe" | "loadMinKg" | "loadMaxKg" | "plannedKg" | "maxExtraSets") => (
    <input className={inputCls} inputMode="decimal" value={String(item[k])} onChange={(e) => set(k, Number(e.target.value) || 0)} />
  );
  const cell = (label: string, node: React.ReactNode) => <label className="block text-[11px] text-muted">{label}{node}</label>;
  return (
    <div className="rounded-lg bg-bg p-3">
      <div className="flex items-center gap-2">
        <input className={inputCls} placeholder="動作名稱" value={item.exercise} disabled={item.logged} onChange={(e) => set("exercise", e.target.value)} />
        <label className="flex shrink-0 items-center gap-1 text-xs text-muted"><input type="checkbox" checked={item.isMain} onChange={(e) => set("isMain", e.target.checked)} />主項</label>
        {item.logged ? <span className="shrink-0 text-xs text-muted">已有紀錄</span> : <button className="shrink-0 text-xs text-muted hover:text-brand" onClick={onRemove}>移除</button>}
      </div>
      <div className="mt-2 grid grid-cols-4 gap-2">
        {cell("組數", n("sets"))}{cell("次數", n("reps"))}{cell("目標RPE", n("targetRpe"))}{cell("建議kg", n("plannedKg"))}
        {cell("下限kg", n("loadMinKg"))}{cell("上限kg", n("loadMaxKg"))}
        {cell("模式", (
          <select className={inputCls} value={item.volumeMode} onChange={(e) => set("volumeMode", e.target.value as "anchored" | "capacity")}>
            <option value="anchored">組數固定</option><option value="capacity">容量（可加組）</option>
          </select>))}
        {cell("最多加組", n("maxExtraSets"))}
      </div>
      <input className={`${inputCls} mt-2`} placeholder="備註（選填）" value={item.note} onChange={(e) => set("note", e.target.value)} />
    </div>
  );
}

function EmptyWeek({ studentId, week, onLoaded }: { studentId: string; week: string; onLoaded: () => void }) {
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
  return (
    <Card>
      <h2 className="font-bold">這一週還沒有課表</h2>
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
