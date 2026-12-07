"use client";

import { useState } from "react";
import { Btn, Card, ErrorList, Field, inputCls } from "@/components/shell";
import { api, ApiError, useRemote } from "@/lib/client";
import { daysBetween, nextCompetition, phaseOf, weeksToCompetition } from "@/lib/competitions";
import { todayTaipei } from "@/lib/dates";
import type { Competition } from "@/lib/types";
import { CoachAttempts, StudentAttempts } from "@/components/attempt-plan";

const url = (studentId?: string) => `/api/competitions${studentId ? `?studentId=${studentId}` : ""}`;

function useCompetitions(studentId?: string) {
  const { data, reload } = useRemote(() => api<{ competitions: Competition[] }>(url(studentId)), `comp|${studentId ?? "me"}`);
  return { list: data?.competitions ?? null, reload };
}

const PHASE_STYLE = {
  far: "bg-bg text-muted",
  build: "bg-amber-50 text-warn",
  taper: "bg-brand-soft text-brand",
  week: "bg-brand text-white",
  today: "bg-brand text-white",
  past: "bg-bg text-muted",
} as const;

/**
 * 常駐提醒：下一場比賽還有幾天、現在在比賽前第幾週。
 * 排課頁帶 week（正在看的那一週），會多顯示「這週距離比賽所在週還有幾週」。只是提示，不會改課表。
 */
export function CompetitionBanner({ studentId, week }: { studentId?: string; week?: string }) {
  const { list } = useCompetitions(studentId);
  const today = todayTaipei();
  const next = list ? nextCompetition(list, today) : null;
  if (!next) return null;
  const days = daysBetween(today, next.date);
  const ph = phaseOf(days);
  const weeksFromViewed = week ? weeksToCompetition(week, next.date) : null;
  return (
    <div className={`rounded-xl px-4 py-2.5 text-sm ${PHASE_STYLE[ph.phase]}`}>
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-bold">{next.name}　{next.date.slice(5).replace("-", "/")}</span>
        <span className="font-bold">{days === 0 ? "今天" : `還有 ${days} 天`}</span>
      </div>
      <p className="text-xs opacity-90">
        {ph.label}{next.weightClass ? `　${next.weightClass}kg 級` : ""}
        {weeksFromViewed !== null ? `　｜　你正在看的這週：${weeksFromViewed === 0 ? "比賽週" : weeksFromViewed > 0 ? `距離比賽所在週還有 ${weeksFromViewed} 週` : "比賽已過"}` : ""}
      </p>
    </div>
  );
}

/** 比賽清單與新增／修改。學員管理自己的；教練傳 studentId 管理該學員的。 */
export function CompetitionsPanel({ studentId }: { studentId?: string }) {
  const { list, reload } = useCompetitions(studentId);
  const [editing, setEditing] = useState<Competition | "new" | null>(null);
  const [planning, setPlanning] = useState<string | null>(null);
  return (
    <Card>
      <div className="flex items-center justify-between">
        <h2 className="font-bold">比賽日期</h2>
        {!editing && <Btn variant="ghost" onClick={() => setEditing("new")}>＋ 新增比賽</Btn>}
      </div>
      {editing && (
        <CompetitionForm
          key={editing === "new" ? "new" : editing.id}
          studentId={studentId}
          initial={editing === "new" ? null : editing}
          onDone={() => { setEditing(null); reload(); }}
          onCancel={() => setEditing(null)}
        />
      )}
      {!list ? <p className="mt-2 text-sm text-muted">讀取中…</p> : list.length === 0 ? (
        <p className="mt-2 text-sm text-muted">還沒有比賽。新增之後，教練排課時會看到倒數提醒。</p>
      ) : (
        <ul className="mt-2 divide-y divide-line text-sm">
          {[...list].reverse().map((c) => {
            const days = daysBetween(todayTaipei(), c.date);
            return (
              <li key={c.id} className="py-2">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-medium">{c.name}</p>
                  <p className="text-xs text-muted">{c.date}{c.weightClass ? `　${c.weightClass}kg 級` : ""}{c.note ? `　${c.note}` : ""}</p>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  <span className={`rounded-full px-2 py-0.5 text-xs ${days < 0 ? "bg-bg text-muted" : "bg-brand-soft text-brand"}`}>{days < 0 ? "已結束" : days === 0 ? "今天" : `${days} 天後`}</span>
                  {studentId && days >= 0 && <button className="text-xs text-brand" onClick={() => setPlanning(planning === c.id ? null : c.id)}>試舉</button>}
                  <button className="text-xs text-muted hover:text-brand" onClick={() => setEditing(c)}>修改</button>
                </div>
              </div>
              {studentId && planning === c.id && <CoachAttempts key={c.updatedAt} comp={c} studentId={studentId} onSaved={reload} />}
              {!studentId && c.attemptsPublished && days >= -14 && days <= 14 && <StudentAttempts comp={c} onSaved={reload} />}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

function CompetitionForm({ studentId, initial, onDone, onCancel }: { studentId?: string; initial: Competition | null; onDone: () => void; onCancel: () => void }) {
  const [name, setName] = useState(initial?.name ?? "");
  const [date, setDate] = useState(initial?.date ?? "");
  const [weightClass, setWeightClass] = useState(initial?.weightClass ?? "");
  const [note, setNote] = useState(initial?.note ?? "");
  const [goal, setGoal] = useState<Record<string, string>>(() => Object.fromEntries((["squat", "bench", "deadlift"] as const).map((k) => [k, initial?.goal?.[k] ? String(initial.goal[k]) : ""])));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true); setError("");
    try {
      await api(url(), { method: "PUT", body: { id: initial?.id, studentId, name, date, weightClass, note, goal } });
      onDone();
    } catch (e) { setError(e instanceof ApiError ? e.message : "儲存失敗"); }
    setBusy(false);
  }
  async function remove() {
    if (!initial || !confirm(`確定刪除「${initial.name}」？`)) return;
    setBusy(true); setError("");
    try {
      await api(`/api/competitions?id=${initial.id}${studentId ? `&studentId=${studentId}` : ""}`, { method: "DELETE" });
      onDone();
    } catch (e) { setError(e instanceof ApiError ? e.message : "刪除失敗"); }
    setBusy(false);
  }
  return (
    <div className="mt-3 space-y-2 rounded-lg bg-bg p-3">
      <Field label="比賽名稱"><input className={inputCls} value={name} placeholder="例如：全國盃" onChange={(e) => setName(e.target.value)} /></Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="日期"><input className={inputCls} type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label="體重級（kg，選填）"><input className={inputCls} inputMode="decimal" value={weightClass} placeholder="83" onChange={(e) => setWeightClass(e.target.value)} /></Field>
      </div>
      <p className="text-xs text-muted">比賽目標（kg，選填）</p>
      <div className="grid grid-cols-3 gap-2">
        {([["squat", "深蹲"], ["bench", "臥推"], ["deadlift", "硬舉"]] as const).map(([k, label]) => (
          <Field key={k} label={label}><input className={inputCls} inputMode="decimal" value={goal[k]} placeholder="kg" onChange={(e) => setGoal((g) => ({ ...g, [k]: e.target.value }))} /></Field>
        ))}
      </div>
      <Field label="備註（選填）"><input className={inputCls} value={note} placeholder="例如：報名截止 2/20" onChange={(e) => setNote(e.target.value)} /></Field>
      <div className="flex items-center gap-2">
        <Btn onClick={save} disabled={busy}>{busy ? "儲存中…" : initial ? "儲存" : "新增比賽"}</Btn>
        <Btn variant="ghost" onClick={onCancel}>取消</Btn>
        {initial && <button type="button" onClick={remove} disabled={busy} className="ml-auto text-sm text-muted hover:text-brand">刪除</button>}
      </div>
      <ErrorList message={error} />
    </div>
  );
}
