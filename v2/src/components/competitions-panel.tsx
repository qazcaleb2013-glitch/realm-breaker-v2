"use client";

import { useState } from "react";
import { Btn, Card, ErrorList, Field, inputCls } from "@/components/shell";
import { api, ApiError, useRemote } from "@/lib/client";
import { daysBetween, nextCompetition, phaseOf, weeksToCompetition } from "@/lib/competitions";
import { todayTaipei } from "@/lib/dates";
import type { Competition } from "@/lib/types";
import { CoachAttempts, StudentAttempts } from "@/components/attempt-plan";
import { ATTEMPT_LIFTS, LIFT_NAME, type AttemptLift } from "@/lib/attempts";

const url = (studentId?: string) => `/api/competitions${studentId ? `?studentId=${studentId}` : ""}`;

function useCompetitions(studentId?: string) {
  const { data, reload } = useRemote(() => api<{ competitions: Competition[] }>(url(studentId)), `comp|${studentId ?? "me"}`);
  return { list: data?.competitions ?? null, reload };
}

/** 比賽階段的小圓點顏色：越接近比賽越橘，遠或已過是灰。 */
const PHASE_DOT = {
  far: "bg-muted",
  build: "bg-warn",
  taper: "bg-brand",
  week: "bg-brand",
  today: "bg-brand",
  past: "bg-muted",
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
  // RB-16：改成中性底色的精簡資訊列，顏色只留在左側小圓點（原本整張黃底卡太搶眼）
  const meta = [
    ph.label,
    next.weightClass ? `${next.weightClass}kg 級` : "",
    weeksFromViewed !== null ? (weeksFromViewed === 0 ? "這週是比賽週" : weeksFromViewed > 0 ? `這週距比賽週 ${weeksFromViewed} 週` : "比賽已過") : "",
  ].filter(Boolean);
  return (
    <div className="surface rounded-xl border border-line px-3 py-2 text-xs">
      <div className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-2">
          <span className={`h-2 w-2 shrink-0 rounded-full ${PHASE_DOT[ph.phase]}`} aria-hidden="true" />
          <span className="truncate font-bold text-ink">{next.name}</span>
          <span className="shrink-0 tabular-nums text-muted">{next.date.slice(5).replace("-", "/")}</span>
        </span>
        <span className="shrink-0 font-extrabold tabular-nums text-ink">{days === 0 ? "今天" : `還有 ${days} 天`}</span>
      </div>
      <p className="mt-0.5 truncate pl-4 text-[11px] text-muted">{meta.join("・")}</p>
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
      {!list ? <div className="skeleton mt-2 h-10" /> : list.length === 0 ? (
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
              {days <= 0 && <ResultBox comp={c} studentId={studentId} onSaved={reload} />}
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


/** 賽後成績：每項成功的最好一把＋過磅體重。排行榜只用這裡的成績。學員登錄自己的，教練可替學員登錄／修改。 */
function ResultBox({ comp, studentId, onSaved }: { comp: Competition; studentId?: string; onSaved: () => void }) {
  const [open, setOpen] = useState(false);
  const r = comp.result;
  // 預填：試舉計畫裡學員回報「成功」的最重那把；沒有就留空
  const guess = (l: AttemptLift) => {
    const kgs = comp.attempts?.[l] ?? [];
    const ok = kgs.filter((_, i) => comp.results?.[l]?.[i] === true);
    return ok.length ? String(Math.max(...ok)) : "";
  };
  const [f, setF] = useState<Record<string, string>>(() => ({
    bodyweightKg: r ? String(r.bodyweightKg) : comp.weightClass && /^\d+(\.\d+)?$/.test(comp.weightClass) ? comp.weightClass : "",
    ...Object.fromEntries(ATTEMPT_LIFTS.map((l) => [l, r ? String(r[l]) : guess(l)])),
  }));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function save(clear = false) {
    if (clear && !confirm("確定清除這場比賽的成績？排行榜會不再計入。")) return;
    setBusy(true); setError("");
    try {
      await api("/api/competitions/result", { method: "PUT", body: { id: comp.id, studentId, clear, ...f } });
      setOpen(false); onSaved();
    } catch (e) { setError(e instanceof ApiError ? e.message : "儲存失敗"); }
    setBusy(false);
  }
  const total = r ? r.squat + r.bench + r.deadlift : 0;
  return (
    <div className="mt-2 rounded-lg bg-bg p-3 text-sm">
      <div className="flex items-baseline justify-between gap-2">
        <b>比賽成績</b>
        <button type="button" className="text-xs text-brand" onClick={() => setOpen(!open)}>{open ? "收起" : r ? "修改" : "登錄成績"}</button>
      </div>
      {r && !open && (
        <p className="mt-1">蹲 {r.squat} ＋ 推 {r.bench} ＋ 拉 {r.deadlift} ＝ <b>{total} kg</b>　體重 {r.bodyweightKg} kg
          {r.squat > 0 && r.bench > 0 && r.deadlift > 0 ? "" : <em className="ml-1 text-xs not-italic text-warn">三項沒有都成功，不計入排行榜</em>}</p>
      )}
      {!r && !open && <p className="mt-1 text-xs text-muted">還沒登錄。排行榜只看比賽成績，登錄後才會排名。</p>}
      {open && (
        <div className="mt-2 space-y-2">
          <p className="text-xs text-muted">每項填「成功的最好一把」（kg），沒有成功的填 0。體重是過磅體重。</p>
          <div className="grid grid-cols-2 gap-2">
            {ATTEMPT_LIFTS.map((l) => (
              <Field key={l} label={LIFT_NAME[l]}><input className={inputCls} inputMode="decimal" value={f[l]} placeholder="kg" onChange={(e) => setF((x) => ({ ...x, [l]: e.target.value }))} /></Field>
            ))}
            <Field label="過磅體重 kg"><input className={inputCls} inputMode="decimal" value={f.bodyweightKg} placeholder="83" onChange={(e) => setF((x) => ({ ...x, bodyweightKg: e.target.value }))} /></Field>
          </div>
          <div className="flex items-center gap-2">
            <Btn onClick={() => save()} disabled={busy}>{busy ? "儲存中…" : "儲存成績"}</Btn>
            {r && <button type="button" onClick={() => save(true)} disabled={busy} className="ml-auto text-sm text-muted hover:text-brand">清除成績</button>}
          </div>
          <ErrorList message={error} />
        </div>
      )}
    </div>
  );
}
