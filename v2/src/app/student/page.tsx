"use client";

import { useState } from "react";
import { Btn, Card, ErrorList, Field, inputCls } from "@/components/shell";
import { VideoToggle, VideoUploader } from "@/components/video";
import { api, ApiError, dayLabel, kg, useRemote } from "@/lib/client";
import { READINESS_FIELDS, SUBJECTIVE_FIELDS } from "@/lib/readiness";
import { todayTaipei } from "@/lib/dates";
import type { Readiness as ReadinessRow } from "@/lib/types";
import type { Adjustment, Day, Prescription, SetLog } from "@/lib/types";

interface DayData {
  date: string;
  coachNote: string;
  day: Day | null;
  prescriptions: Prescription[];
  sets: SetLog[];
  adjustments: Adjustment[];
  weekDates: { date: string; title: string }[];
  cycle: { name: string; weekNo: number; weeks: number } | null;
  videos: Record<string, RxVideos>;
}

interface VideoRef { id: string; date: string; note: string }
interface RxVideos { here: VideoRef[]; last: VideoRef | null }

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
          <div>
            <h1 className="text-xl font-bold">{data.day.title || "今日課表"}</h1>
            <p className="text-sm text-muted">{dayLabel(data.date)}{data.cycle ? `　${data.cycle.name} 第 ${data.cycle.weekNo} / ${data.cycle.weeks} 週` : ""}</p>
          </div>
          {data.prescriptions.map((rx) => (
            <ExerciseCard key={rx.id} rx={rx}
              sets={data.sets.filter((s) => s.prescriptionId === rx.id)}
              adjustments={data.adjustments.filter((a) => a.prescriptionId === rx.id)}
              videos={data.videos?.[rx.id] ?? { here: [], last: null }}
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

function ExerciseCard({ rx, sets, adjustments, videos, reload }: { rx: Prescription; sets: SetLog[]; adjustments: Adjustment[]; videos: RxVideos; reload: () => void }) {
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
    <Card className={`border-l-4 ${rx.isMain ? "border-l-brand" : "border-l-line"}`}>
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
          {a.draft.suggestedLoadKg !== null && <p className="font-bold">建議 {kg(a.draft.suggestedLoadKg)} kg</p>}
          <p>{a.draft.explanation}</p>
          <p className="mt-1 text-xs text-muted">{a.draft.ruleId}</p>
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

      <div className="mt-3 border-t border-line pt-3">
        {videos.last && <VideoToggle id={videos.last.id} label={`▶ 上一次訓練影片（${videos.last.date.slice(5).replace("-", "/")}）`} />}
        {videos.here.map((v, i) => <VideoToggle key={v.id} id={v.id} label={`▶ 這堂的影片 ${i + 1}${v.note ? `：${v.note}` : ""}`} />)}
        <VideoUploader prescriptionId={rx.id} onDone={reload} label="上傳這個動作的影片" />
      </div>
    </Card>
  );
}

function Readiness() {
  const { data, reload } = useRemote(() => api<{ readiness: ReadinessRow[] }>("/api/student/readiness"), "readiness");
  const rows = data?.readiness ?? [];
  const today = todayTaipei();
  const existing = rows.find((r) => r.date === today);
  const [form, setForm] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const val = (k: string) => (k in form ? form[k] : existing ? (existing[k as keyof ReadinessRow] ?? "")?.toString() ?? "" : "");
  const set = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }));

  async function save() {
    setMsg(""); setError("");
    const body: Record<string, string> = {};
    for (const k of [...Object.keys(READINESS_FIELDS), ...Object.keys(SUBJECTIVE_FIELDS)]) body[k] = val(k);
    try {
      await api("/api/student/readiness", { body: { ...body, date: today } });
      setForm({}); setMsg("已儲存"); reload();
    } catch (e) { setError(e instanceof ApiError ? e.message : "儲存失敗"); }
  }

  const recentRows = [...rows].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 7);
  return (
    <Card>
      <h2 className="font-bold">今天的狀態</h2>
      <p className="text-xs text-muted">客觀數據為主，全部選填。只做紀錄，不會自動改重量。</p>
      <div className="mt-3 grid grid-cols-2 gap-3">
        {(Object.keys(READINESS_FIELDS) as (keyof typeof READINESS_FIELDS)[]).map((k) => (
          <Field key={k} label={READINESS_FIELDS[k].label}>
            <input className={inputCls} inputMode="decimal" placeholder={READINESS_FIELDS[k].hint} value={val(k)} onChange={(e) => set(k, e.target.value)} />
          </Field>
        ))}
      </div>
      <p className="mt-4 text-xs text-muted">補充（1–5，可留空）</p>
      <div className="mt-2 grid grid-cols-3 gap-3">
        {(Object.keys(SUBJECTIVE_FIELDS) as (keyof typeof SUBJECTIVE_FIELDS)[]).map((k) => (
          <Field key={k} label={SUBJECTIVE_FIELDS[k].label}>
            <select className={inputCls} value={val(k)} onChange={(e) => set(k, e.target.value)}>
              <option value="">—</option>
              {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </Field>
        ))}
      </div>
      <div className="mt-3 flex items-center gap-3"><Btn onClick={save}>{existing ? "更新今天" : "儲存"}</Btn><span className="text-sm text-muted">{msg}</span></div>
      <ErrorList message={error} />
      {recentRows.length > 0 && (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="text-left text-muted"><tr><th>日期</th><th>睡眠</th><th>HRV</th><th>靜態HR</th><th>握力</th><th>體重</th><th>痠痛</th><th>壓力</th><th>心情</th></tr></thead>
            <tbody>
              {recentRows.map((r) => (
                <tr key={r.id} className="border-t border-line">
                  <td className="py-1">{r.date.slice(5)}</td><td>{r.sleepHours ?? "－"}</td><td>{r.hrv ?? "－"}</td><td>{r.restingHr ?? "－"}</td>
                  <td>{r.gripKg ?? "－"}</td><td>{r.bodyweightKg ?? "－"}</td><td>{r.soreness ?? "－"}</td><td>{r.stress ?? "－"}</td><td>{r.mood ?? "－"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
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
