"use client";

import { useState } from "react";
import { Btn, Card, ErrorList, Field, inputCls } from "@/components/shell";
import { api, ApiError, dayLabel, kg, useRemote } from "@/lib/client";
import type { Adjustment, Day, Prescription, SetLog } from "@/lib/types";

interface DayData {
  date: string;
  coachNote: string;
  day: Day | null;
  prescriptions: Prescription[];
  sets: SetLog[];
  adjustments: Adjustment[];
  weekDates: { date: string; title: string }[];
}

export default function StudentToday() {
  const [date, setDate] = useState<string | null>(null);
  const { data, error, reload } = useRemote(
    () => api<DayData>(`/api/student/day${date ? `?date=${date}` : ""}`),
    date ?? "today",
  );

  if (!data) return <p className="py-10 text-center text-muted">{error || "讀取中…"}</p>;

  return (
    <div className="space-y-4 pb-6">
      <DatePicker data={data} onPick={setDate} />
      {data.coachNote && (
        <Card className="border-brand/30 bg-brand-soft text-sm">
          <b className="text-brand">教練提醒　</b>{data.coachNote}
        </Card>
      )}
      {!data.day ? (
        <Card className="text-center text-muted">{dayLabel(data.date)}沒有排課。</Card>
      ) : (
        <>
          <h1 className="text-xl font-bold">{data.day.title || "今日課表"}<span className="ml-2 text-sm font-normal text-muted">{dayLabel(data.date)}</span></h1>
          {data.prescriptions.map((rx) => (
            <ExerciseCard key={rx.id} rx={rx}
              sets={data.sets.filter((s) => s.prescriptionId === rx.id)}
              adjustments={data.adjustments.filter((a) => a.prescriptionId === rx.id)}
              reload={reload} />
          ))}
        </>
      )}
      <Readiness />
      <Questions />
    </div>
  );
}

function DatePicker({ data, onPick }: { data: DayData; onPick: (d: string) => void }) {
  const dates = [...data.weekDates].sort((a, b) => a.date.localeCompare(b.date)).slice(-14);
  if (dates.length === 0) return null;
  return (
    <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
      {dates.map((d) => (
        <button key={d.date} onClick={() => onPick(d.date)}
          className={`shrink-0 rounded-full border px-3 py-1 text-sm ${d.date === data.date ? "border-brand bg-brand text-white" : "border-line bg-card"}`}>
          {dayLabel(d.date)}
        </button>
      ))}
    </div>
  );
}

function ExerciseCard({ rx, sets, adjustments, reload }: { rx: Prescription; sets: SetLog[]; adjustments: Adjustment[]; reload: () => void }) {
  const last = sets[sets.length - 1];
  const [load, setLoad] = useState(String(last?.loadKg ?? rx.plannedKg));
  const [reps, setReps] = useState(String(last?.reps ?? rx.reps));
  const [rpe, setRpe] = useState(String(last?.rpe ?? rx.targetRpe));
  const [working, setWorking] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const done = sets.filter((s) => s.isWorking).length;
  const need = rx.sets;

  async function add() {
    setBusy(true); setError("");
    try {
      await api("/api/student/sets", { body: { prescriptionId: rx.id, loadKg: Number(load), reps: Number(reps), rpe: Number(rpe), isWorking: working } });
      await reload();
    } catch (e) { setError(e instanceof ApiError ? e.message : "儲存失敗"); }
    setBusy(false);
  }
  async function remove(id: string) {
    await api(`/api/student/sets?id=${id}`, { method: "DELETE" });
    await reload();
  }
  async function decide(id: string, status: "accepted" | "rejected") {
    await api("/api/student/adjustments", { body: { id, status } });
    await reload();
  }

  return (
    <Card className={rx.isMain ? "border-l-4 border-l-brand" : ""}>
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-lg font-bold">{rx.exercise}</h2>
        <span className={`text-sm font-medium ${done >= need ? "text-ok" : "text-muted"}`}>{done}/{need} 組</span>
      </div>
      <p className="text-sm text-muted">
        {rx.sets}×{rx.reps}　目標 RPE {rx.targetRpe}　區間 {kg(rx.loadMinKg)}–{kg(rx.loadMaxKg)} kg　建議 {kg(rx.plannedKg)} kg
        {rx.volumeMode === "capacity" && rx.maxExtraSets > 0 ? `　可加 ${rx.maxExtraSets} 組` : ""}
      </p>
      {rx.note && <p className="mt-1 text-sm">{rx.note}</p>}

      {sets.length > 0 && (
        <ol className="mt-3 divide-y divide-line text-sm">
          {sets.map((s) => (
            <li key={s.id} className="flex items-center justify-between py-1.5">
              <span>{s.setNo}. {kg(s.loadKg)} kg × {s.reps}　@{s.rpe}{!s.isWorking && <em className="ml-1 text-muted">熱身</em>}</span>
              <button onClick={() => remove(s.id)} className="text-xs text-muted hover:text-brand" aria-label={`刪除第 ${s.setNo} 組`}>刪除</button>
            </li>
          ))}
        </ol>
      )}

      {adjustments.map((a) => (
        <div key={a.id} className="mt-3 rounded-lg bg-bg p-3 text-sm">
          <p>{a.draft.explanation}</p>
          {a.draft.suggestedLoadKg !== null && <p className="mt-1 font-medium">建議重量 {kg(a.draft.suggestedLoadKg)} kg</p>}
          {a.coachReply && <p className="mt-1 text-muted">教練：{a.coachReply}</p>}
          {a.status === "open" ? (
            <div className="mt-2 flex gap-2">
              <Btn onClick={() => decide(a.id, "accepted")} className="py-1">採用</Btn>
              <Btn variant="ghost" onClick={() => decide(a.id, "rejected")} className="py-1">拒絕並通知教練</Btn>
            </div>
          ) : (
            <p className="mt-1 text-xs text-muted">{a.status === "accepted" ? "已採用" : "已拒絕，教練會看到"}</p>
          )}
        </div>
      ))}

      <div className="mt-3 grid grid-cols-3 gap-2">
        <Field label="重量 kg"><input className={inputCls} inputMode="decimal" value={load} onChange={(e) => setLoad(e.target.value)} /></Field>
        <Field label="次數"><input className={inputCls} inputMode="numeric" value={reps} onChange={(e) => setReps(e.target.value)} /></Field>
        <Field label="RPE"><input className={inputCls} inputMode="decimal" value={rpe} onChange={(e) => setRpe(e.target.value)} /></Field>
      </div>
      <div className="mt-2 flex items-center justify-between">
        <label className="flex items-center gap-2 text-sm text-muted">
          <input type="checkbox" checked={working} onChange={(e) => setWorking(e.target.checked)} />正式組
        </label>
        <Btn onClick={add} disabled={busy}>{busy ? "儲存中…" : "記錄這一組"}</Btn>
      </div>
      {error && <div className="mt-2"><ErrorList message={error} /></div>}
    </Card>
  );
}

function Readiness() {
  const [v, setV] = useState({ sleep: 3, soreness: 3, stress: 3, mood: 3 });
  const [bw, setBw] = useState("");
  const [msg, setMsg] = useState("");
  async function save() {
    try {
      await api("/api/student/readiness", { body: { ...v, bodyweightKg: bw ? Number(bw) : null } });
      setMsg("已儲存");
    } catch (e) { setMsg(e instanceof ApiError ? e.message : "儲存失敗"); }
  }
  const rows: [keyof typeof v, string][] = [["sleep", "睡眠"], ["soreness", "痠痛"], ["stress", "壓力"], ["mood", "心情"]];
  return (
    <Card>
      <h2 className="font-bold">今天的狀態</h2>
      <p className="text-xs text-muted">1–5 分，只做紀錄，不會自動改重量。</p>
      <div className="mt-2 grid grid-cols-2 gap-3">
        {rows.map(([k, label]) => (
          <Field key={k} label={label}>
            <select className={inputCls} value={v[k]} onChange={(e) => setV({ ...v, [k]: Number(e.target.value) })}>
              {[1, 2, 3, 4, 5].map((n) => <option key={n}>{n}</option>)}
            </select>
          </Field>
        ))}
        <Field label="體重 kg（選填）"><input className={inputCls} inputMode="decimal" value={bw} onChange={(e) => setBw(e.target.value)} /></Field>
      </div>
      <div className="mt-3 flex items-center gap-3"><Btn onClick={save}>儲存</Btn><span className="text-sm text-muted">{msg}</span></div>
    </Card>
  );
}

function Questions() {
  const { data, reload } = useRemote(() => api<{ threads: { id: string; authorRole: string; authorName: string; text: string }[] }>("/api/student/threads"), "threads");
  const threads = data?.threads ?? [];
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  async function send() {
    try { await api("/api/student/threads", { body: { text } }); setText(""); setError(""); reload(); }
    catch (e) { setError(e instanceof ApiError ? e.message : "送出失敗"); }
  }
  return (
    <Card>
      <h2 className="font-bold">問教練</h2>
      <ul className="mt-2 space-y-2 text-sm">
        {threads.map((t) => (
          <li key={t.id} className={t.authorRole === "coach" ? "rounded-lg bg-brand-soft p-2" : "rounded-lg bg-bg p-2"}>
            <b>{t.authorName}</b>　{t.text}
          </li>
        ))}
      </ul>
      <textarea className={`${inputCls} mt-2`} rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder="例如：今天蹲舉底部不穩，要降重嗎？" />
      <div className="mt-2 flex items-center gap-3"><Btn onClick={send} disabled={!text.trim()}>送出</Btn><ErrorList message={error} /></div>
    </Card>
  );
}
