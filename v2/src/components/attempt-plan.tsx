"use client";

import { useState } from "react";
import { Btn, ErrorList, inputCls } from "@/components/shell";
import { api, ApiError, useRemote } from "@/lib/client";
import { ATTEMPT_LIFTS, LIFT_NAME, suggestAttempts, type AttemptLift } from "@/lib/attempts";
import type { WeekPoint } from "@/lib/analytics";
import type { Competition } from "@/lib/types";

type Grid = Record<AttemptLift, string[]>;

/** 教練：排三把試舉（預填 e1RM 建議），公布後學員才看得到。 */
export function CoachAttempts({ comp, studentId, onSaved }: { comp: Competition; studentId: string; onSaved: () => void }) {
  const { data } = useRemote(() => api<{ weeks: WeekPoint[] }>(`/api/student/progress?studentId=${studentId}`), `prog|${studentId}`);
  const sug = data ? suggestAttempts(data.weeks) : null;
  const [grid, setGrid] = useState<Grid>(() => {
    const g = {} as Grid;
    for (const l of ATTEMPT_LIFTS) g[l] = (comp.attempts?.[l] ?? [0, 0, 0]).map((n) => (n ? String(n) : ""));
    return g;
  });
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const fill = () => sug && setGrid((g) => {
    const n = { ...g };
    for (const l of ATTEMPT_LIFTS) if (sug[l] && n[l].every((x) => !x)) n[l] = sug[l]!.map(String);
    return n;
  });
  async function save(published: boolean) {
    setError(""); setMsg("");
    const attempts: Record<string, number[]> = {};
    for (const l of ATTEMPT_LIFTS) if (grid[l].every((x) => x)) attempts[l] = grid[l].map(Number);
    try {
      await api("/api/competitions/attempts", { method: "PUT", body: { id: comp.id, studentId, attempts, published } });
      setMsg(published ? "已公布給學員" : "已存（學員還看不到）"); onSaved();
    } catch (e) { setError(e instanceof ApiError ? e.message : "儲存失敗"); }
  }
  const total = (i: number) => ATTEMPT_LIFTS.reduce((s, l) => s + (Number(grid[l][i]) || 0), 0);
  return (
    <div className="mt-2 space-y-2 rounded-lg bg-bg p-3 text-sm">
      <div className="flex items-center justify-between">
        <b>試舉計畫</b>
        <span className={`rounded-full px-2 py-0.5 text-xs ${comp.attemptsPublished ? "bg-brand text-white" : "bg-line text-muted"}`}>{comp.attemptsPublished ? "已公布" : "未公布"}</span>
      </div>
      {sug && <button type="button" className="text-xs text-brand underline" onClick={fill}>用最近 e1RM 建議填空白（90% / 96% / 100%）</button>}
      <div className="grid grid-cols-[3rem_1fr_1fr_1fr] items-center gap-1.5">
        <span />{["第一把", "第二把", "第三把"].map((h) => <span key={h} className="text-center text-xs text-muted">{h}</span>)}
        {ATTEMPT_LIFTS.map((l) => [
          <span key={l} className="font-medium">{LIFT_NAME[l]}</span>,
          ...[0, 1, 2].map((i) => (
            <input key={`${l}${i}`} className={`${inputCls} text-center`} inputMode="decimal" placeholder={sug?.[l]?.[i]?.toString() ?? "kg"} value={grid[l][i]}
              onChange={(e) => setGrid((g) => ({ ...g, [l]: g[l].map((x, j) => (j === i ? e.target.value : x)) }))} />
          )),
        ])}
        <span className="text-xs text-muted">總和</span>
        {[0, 1, 2].map((i) => <span key={i} className="text-center text-xs font-bold">{total(i) || "—"}</span>)}
      </div>
      <div className="flex gap-2">
        <Btn variant="ghost" onClick={() => save(false)}>{comp.attemptsPublished ? "收回" : "先存"}</Btn>
        <Btn onClick={() => save(true)}>公布給學員</Btn>
      </div>
      {msg && <p className="text-xs text-ok">{msg}</p>}
      <ErrorList message={error} />
    </div>
  );
}

/** 學員：看已公布的試舉，賽後點每把 ✓ / ✗。 */
export function StudentAttempts({ comp, onSaved }: { comp: Competition; onSaved: () => void }) {
  const [res, setRes] = useState(comp.results ?? {});
  const [error, setError] = useState("");
  if (!comp.attempts) return null;
  async function toggle(l: AttemptLift, i: number) {
    const cur = res[l] ?? [null, null, null];
    const nextVal = cur[i] === null || cur[i] === undefined ? true : cur[i] ? false : null;
    const next = { ...res, [l]: cur.map((x, j) => (j === i ? nextVal : x ?? null)) };
    setRes(next); setError("");
    try { await api("/api/competitions/attempts", { method: "PUT", body: { id: comp.id, results: next } }); onSaved(); }
    catch (e) { setError(e instanceof ApiError ? e.message : "儲存失敗"); }
  }
  return (
    <div className="mt-2 rounded-lg bg-bg p-3 text-sm">
      <b>教練排的試舉</b>
      <p className="text-xs text-muted">比完點每一把：一下 ✓ 成功，再一下 ✗ 失敗，再一下清除。</p>
      <div className="mt-2 grid grid-cols-[3rem_1fr_1fr_1fr] items-center gap-1.5">
        {ATTEMPT_LIFTS.filter((l) => comp.attempts?.[l]).map((l) => [
          <span key={l} className="font-medium">{LIFT_NAME[l]}</span>,
          ...comp.attempts![l]!.map((kg, i) => {
            const r = res[l]?.[i];
            return (
              <button key={`${l}${i}`} type="button" onClick={() => toggle(l, i)}
                className={`rounded-lg border px-1 py-2 text-center font-bold ${r === true ? "border-ok bg-ok/10 text-ok" : r === false ? "border-brand bg-brand-soft text-brand line-through" : "border-line bg-card"}`}>
                {kg}{r === true ? " ✓" : r === false ? " ✗" : ""}
              </button>
            );
          }),
        ])}
      </div>
      <ErrorList message={error} />
    </div>
  );
}
