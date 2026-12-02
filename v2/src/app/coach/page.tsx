"use client";

import { useState } from "react";
import { StudentPicker, useStudents } from "@/components/student-picker";
import { Btn, Card, ErrorList, inputCls } from "@/components/shell";
import { api, ApiError, dayLabel, kg, useRemote } from "@/lib/client";
import type { Adjustment, Readiness, Thread } from "@/lib/types";

type Row = Adjustment & { exercise: string; date: string };
const STATUS = { open: "待處理", accepted: "學員已採用", rejected: "學員拒絕" } as const;

export default function CoachHome() {
  const students = useStudents();
  const [picked, setPicked] = useState("");
  if (!students) return <p className="py-10 text-center text-muted">讀取中…</p>;
  if (students.length === 0) return <Card className="text-center text-muted">目前沒有學員。</Card>;
  const id = picked || students[0].id;
  const student = students.find((s) => s.id === id)!;
  return (
    <div className="space-y-4 pb-6">
      <StudentPicker students={students} value={id} onChange={setPicked} />
      <h1 className="text-xl font-bold">{student.name}
        <span className="ml-2 text-sm font-normal text-muted">{student.lastActivity ? `最近紀錄 ${student.lastActivity.slice(0, 10)}` : "尚無紀錄"}</span>
      </h1>
      <Note key={`n-${id}`} studentId={id} initial={student.coachNote} />
      <ReadinessView key={`r-${id}`} studentId={id} />
      <Adjustments key={`a-${id}`} studentId={id} />
      <Discussion key={`d-${id}`} studentId={id} />
    </div>
  );
}

function Note({ studentId, initial }: { studentId: string; initial: string }) {
  const [note, setNote] = useState(initial);
  const [msg, setMsg] = useState("");
  async function save() {
    try { await api("/api/coach/note", { method: "PUT", body: { studentId, note } }); setMsg("已儲存"); }
    catch (e) { setMsg(e instanceof ApiError ? e.message : "儲存失敗"); }
  }
  return (
    <Card>
      <h2 className="font-bold">給學員的提醒</h2>
      <textarea className={`${inputCls} mt-2`} rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
      <div className="mt-2 flex items-center gap-3"><Btn onClick={save}>儲存</Btn><span className="text-sm text-muted">{msg}</span></div>
    </Card>
  );
}

function Adjustments({ studentId }: { studentId: string }) {
  const { data, reload } = useRemote(() => api<{ adjustments: Row[] }>(`/api/coach/adjustments?studentId=${studentId}`), studentId);
  if (!data) return null;
  const rows = data.adjustments;
  return (
    <Card>
      <h2 className="font-bold">調整建議</h2>
      {rows.length === 0 && <p className="mt-2 text-sm text-muted">沒有建議。</p>}
      <ul className="mt-2 space-y-3">
        {rows.slice(0, 20).map((r) => <AdjustmentItem key={r.id} row={r} onSaved={reload} />)}
      </ul>
    </Card>
  );
}

function AdjustmentItem({ row, onSaved }: { row: Row; onSaved: () => void }) {
  const [reply, setReply] = useState(row.coachReply);
  const [error, setError] = useState("");
  async function send() {
    try { await api("/api/coach/adjustments", { method: "PATCH", body: { id: row.id, reply } }); setError(""); onSaved(); }
    catch (e) { setError(e instanceof ApiError ? e.message : "送出失敗"); }
  }
  return (
    <li className="rounded-lg bg-bg p-3 text-sm">
      <p className="text-xs text-muted">{dayLabel(row.date)}　{row.exercise}　{row.draft.ruleId}　{STATUS[row.status]}</p>
      <p className="mt-1">{row.draft.explanation}</p>
      {row.draft.suggestedLoadKg !== null && <p className="mt-1 font-medium">建議 {kg(row.draft.suggestedLoadKg)} kg</p>}
      <div className="mt-2 flex gap-2">
        <input className={inputCls} value={reply} onChange={(e) => setReply(e.target.value)} placeholder="回覆學員" />
        <Btn onClick={send} disabled={!reply.trim()}>送出</Btn>
      </div>
      {error && <div className="mt-1"><ErrorList message={error} /></div>}
    </li>
  );
}

function Discussion({ studentId }: { studentId: string }) {
  const { data, reload } = useRemote(() => api<{ threads: Thread[] }>(`/api/coach/threads?studentId=${studentId}`), studentId);
  const threads = data?.threads ?? [];
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  async function send() {
    try { await api("/api/coach/threads", { body: { studentId, text } }); setText(""); setError(""); reload(); }
    catch (e) { setError(e instanceof ApiError ? e.message : "送出失敗"); }
  }
  return (
    <Card>
      <h2 className="font-bold">問題討論</h2>
      <ul className="mt-2 space-y-2 text-sm">
        {threads.map((t) => <li key={t.id} className={t.authorRole === "coach" ? "rounded-lg bg-brand-soft p-2" : "rounded-lg bg-bg p-2"}><b>{t.authorName}</b>　{t.text}</li>)}
        {threads.length === 0 && <li className="text-muted">還沒有討論。</li>}
      </ul>
      <textarea className={`${inputCls} mt-2`} rows={2} value={text} onChange={(e) => setText(e.target.value)} />
      <div className="mt-2 flex items-center gap-3"><Btn onClick={send} disabled={!text.trim()}>回覆</Btn><ErrorList message={error} /></div>
    </Card>
  );
}

function ReadinessView({ studentId }: { studentId: string }) {
  const { data } = useRemote(() => api<{ readiness: Readiness[] }>(`/api/coach/readiness?studentId=${studentId}`), studentId);
  const rows = [...(data?.readiness ?? [])].reverse();
  return (
    <Card>
      <h2 className="font-bold">近期狀態</h2>
      {rows.length === 0 ? <p className="mt-2 text-sm text-muted">還沒有紀錄。</p> : (
        <div className="mt-2 overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="text-left text-muted"><tr><th>日期</th><th>睡眠</th><th>HRV</th><th>靜態HR</th><th>握力</th><th>體重</th><th>痠痛</th><th>壓力</th><th>心情</th></tr></thead>
            <tbody>
              {rows.map((r) => (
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
