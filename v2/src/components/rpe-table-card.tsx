"use client";

import { useState } from "react";
import { Card } from "@/components/shell";
import { api, useRemote } from "@/lib/client";
import { LOAD_STEP_OPTIONS } from "@/lib/load-step";
import { LIFT_PRIOR_P5, PRIOR_P5_MAX, PRIOR_P5_MIN, type LiftModel, type PersonalModel } from "@/lib/personal-model";
import { TABLE_REPS, TABLE_RPES } from "@/lib/rpe-table";

const NAME = { squat: "深蹲", bench: "臥推", deadlift: "硬舉" } as const;
/** 表格欄位由高 RPE 排到低 RPE，跟一般 RPE 表一樣 */
const COLS = [...TABLE_RPES].reverse();

export function usePersonalModel(studentId?: string) {
  const q = studentId ? `?studentId=${studentId}` : "";
  return useRemote(() => api<PersonalModel>(`/api/personal-model${q}`), `pmodel|${studentId ?? "me"}`);
}

const pctStr = (v: number) => (v * 100).toFixed(1);
const at = (grid: number[][], reps: number, rpe: number) => grid[reps - 1][TABLE_RPES.indexOf(rpe)];

/** 三項並排：同樣的次數 × RPE，各是 1RM 的幾 %（看出三項疲勞速度不同）。 */
function LiftCompare({ lifts }: { lifts: LiftModel[] }) {
  const ROWS: [string, number, number][] = [["1 下 @9", 1, 9], ["5 下 @10", 5, 10], ["5 下 @8", 5, 8], ["8 下 @8", 8, 8]];
  return (
    <div className="mt-3 border-t border-line pt-2">
      <p className="text-xs text-muted">三項比較（同樣次數 × RPE，%1RM 越低 = 疲勞上升越快）</p>
      <table className="mt-1 w-full font-mono text-[11px] tabular-nums">
        <thead><tr className="text-muted"><th className="py-1 text-left font-normal" />{lifts.map((l) => <th key={l.lift} className="py-1 text-right font-normal">{NAME[l.lift]}</th>)}</tr></thead>
        <tbody>
          {ROWS.map(([label, reps, rpe]) => (
            <tr key={label} className="border-t border-line">
              <td className="py-1">{label}</td>
              {lifts.map((l) => <td key={l.lift} className="py-1 text-right">{pctStr(at(l.grid, reps, rpe))}%</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** 重量級距：教練替學員設，學員看。建議重量、區間都取到這個級距的整數倍。 */
function StepControl({ m, studentId, onSaved }: { m: LiftModel; studentId?: string; onSaved: () => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function put(v: number) {
    setBusy(true); setErr("");
    try { await api(`/api/personal-model?studentId=${studentId}`, { method: "PUT", body: { loadSteps: { [m.lift]: v } } }); onSaved(); }
    catch (e) { setErr(e instanceof Error ? e.message : "儲存失敗"); }
    setBusy(false);
  }
  return (
    <div className="mt-2 rounded-lg bg-bg px-3 py-2 text-xs">
      <div className="flex flex-wrap items-center gap-1.5">
        <span>{NAME[m.lift]}重量級距：<b className="font-mono">{m.loadStep} kg</b></span>
        {studentId && (
          <span className="ml-auto flex flex-wrap gap-1" role="radiogroup" aria-label={`${NAME[m.lift]}重量級距`}>
            {LOAD_STEP_OPTIONS.map((v) => (
              <button key={v} type="button" role="radio" aria-checked={m.loadStep === v} disabled={busy} onClick={() => put(v)}
                className={`min-h-8 rounded-md border px-2 font-mono ${m.loadStep === v ? "border-transparent bg-ink text-bg" : "border-line bg-card"}`}>{v}</button>
            ))}
          </span>
        )}
      </div>
      <p className="mt-0.5 text-[11px] text-muted">建議重量、排課區間和{studentId ? "學員" : "你"}記組時加減的預設級距都用這個。{studentId ? "" : "由教練設定。"}</p>
      {err && <p className="text-warn">{err}</p>}
    </div>
  );
}

/** 起點：RPE 10 做 5 下 = 幾 %。只用在還沒存過表的項目（預設表從這條曲線算）。 */
function PriorControl({ m, studentId, onSaved }: { m: LiftModel; studentId?: string; onSaved: () => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const pct = Math.round(m.priorP5 * 1000) / 10;
  const def = Math.round(LIFT_PRIOR_P5[m.lift] * 1000) / 10;
  async function put(p5: number | null) {
    setBusy(true); setErr("");
    try { await api(`/api/personal-model?studentId=${studentId}`, { method: "PUT", body: { lift: m.lift, p5 } }); onSaved(); }
    catch (e) { setErr(e instanceof Error ? e.message : "儲存失敗"); }
    setBusy(false);
  }
  const step = (d: number) => put(Math.min(PRIOR_P5_MAX, Math.max(PRIOR_P5_MIN, Math.round((m.priorP5 + d) * 1000) / 1000)));
  return (
    <div className="mt-2 rounded-lg bg-bg px-3 py-2 text-xs">
      <div className="flex flex-wrap items-center gap-2">
        <span>預設表起點：RPE 10 做 5 下 ＝ <b className="font-mono">{pct}%</b>
          <span className="text-muted">（{m.priorSource === "coach" ? `教練設定，原本 ${def}%` : "預設"}）</span></span>
        {studentId && (
          <span className="ml-auto flex items-center gap-1">
            <button type="button" disabled={busy} onClick={() => step(-0.005)} aria-label="起點降低 0.5%" className="min-h-8 w-8 rounded-md border border-line bg-card">−</button>
            <button type="button" disabled={busy} onClick={() => step(0.005)} aria-label="起點提高 0.5%" className="min-h-8 w-8 rounded-md border border-line bg-card">＋</button>
            {m.priorSource === "coach" && <button type="button" disabled={busy} onClick={() => put(null)} className="min-h-8 rounded-md border border-line bg-card px-2">恢復</button>}
          </span>
        )}
      </div>
      <p className="mt-0.5 text-[11px] text-muted">整張表一起往上或往下移。調高＝同樣 % 能做更多下（疲勞慢）。</p>
      {err && <p className="text-warn">{err}</p>}
    </div>
  );
}

/**
 * 個人 RPE 表：每位學員、三項各一張「次數 × RPE → %1RM」。教練端和學員端看的是同一張，
 * 建議重量、今日 1RM、e1RM 走勢都從這張表算。教練可以改任何一格，或套用紀錄算出來的修正建議。
 */
export function RpeTableCard({ studentId, lift }: { studentId?: string; lift?: LiftModel["lift"] }) {
  const { data, reload } = usePersonalModel(studentId);
  const [pick, setPick] = useState(0);
  const [kgMode, setKgMode] = useState(false);
  const [draft, setDraft] = useState<string[][] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  if (!data?.lifts.length) return null;
  const m = lift ? data.lifts.find((l) => l.lift === lift) : data.lifts[Math.min(pick, data.lifts.length - 1)];
  if (!m) return null;
  const coach = Boolean(studentId);
  const oneRm = m.today?.mean ?? null;
  const showKg = kgMode && oneRm !== null && !draft;
  const sugg = new Map(m.suggestions.map((s) => [`${s.reps}|${s.rpe}`, s]));

  async function put(body: Record<string, unknown>) {
    setBusy(true); setErr("");
    try { await api(`/api/personal-model?studentId=${studentId}`, { method: "PUT", body: { lift: m!.lift, ...body } }); setDraft(null); reload(); }
    catch (e) { setErr(e instanceof Error ? e.message : "儲存失敗"); }
    setBusy(false);
  }
  const startEdit = () => setDraft(m.grid.map((row) => row.map(pctStr)));
  const saveEdit = () => {
    if (!draft) return;
    const grid = draft.map((row) => row.map((v) => Number(v) / 100));
    if (grid.some((row) => row.some((v) => !Number.isFinite(v) || v < 0.4 || v > 1))) return setErr("每格要在 40% 至 100% 之間");
    void put({ grid });
  };
  const switchLift = (i: number) => { setPick(i); setDraft(null); setErr(""); };

  return (
    <Card>
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-bold">個人 RPE 表</h2>
        <span className="text-xs text-muted">{m.samples} 組資料</span>
      </div>
      <p className="text-xs text-muted">做幾下、RPE 多少，是 1RM 的幾 %。{coach ? "學員看到的是同一張表，" : "教練看到的是同一張表，"}建議重量和今日 1RM 都從這裡算。</p>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        {!lift && data.lifts.map((l, i) => (
          <button key={l.lift} type="button" onClick={() => switchLift(i)} aria-pressed={i === pick}
            className={`min-h-9 rounded-md border px-3 text-sm ${i === pick ? "border-transparent btn-primary text-white" : "border-line bg-card"}`}>{NAME[l.lift]}</button>
        ))}
        <span className="ml-auto flex rounded-md border border-line text-xs" role="radiogroup" aria-label="顯示單位">
          <button type="button" role="radio" aria-checked={!kgMode} onClick={() => setKgMode(false)} className={`min-h-9 px-2.5 ${!kgMode ? "bg-ink text-bg" : "text-muted"}`}>%</button>
          <button type="button" role="radio" aria-checked={kgMode} disabled={oneRm === null} onClick={() => setKgMode(true)} className={`min-h-9 px-2.5 disabled:opacity-40 ${kgMode ? "bg-ink text-bg" : "text-muted"}`}>kg</button>
        </span>
      </div>
      <p className="mt-2 text-xs">
        {m.source === "coach"
          ? <>教練調整過的表{m.updatedAt ? `（${m.updatedAt.slice(0, 10)} 更新）` : ""}</>
          : <>預設表：從起點曲線算出來，還沒調整過</>}
      </p>
      {showKg && <p className="mt-1 text-xs text-muted">以今日 1RM 預測 {oneRm} kg 計算，取到 {m.loadStep} kg</p>}
      <div className="mt-2 overflow-x-auto">
        <table className="w-full font-mono text-[11px] tabular-nums">
          <thead><tr className="text-muted"><th className="whitespace-nowrap py-1 pr-1 text-left font-normal">次 \ RPE</th>{COLS.map((r) => <th key={r} className="py-1 text-right font-normal">{r}</th>)}</tr></thead>
          <tbody>
            {TABLE_REPS.map((reps) => (
              <tr key={reps} className="border-t border-line">
                <td className="py-1.5 pr-1">{reps}</td>
                {COLS.map((rpe) => {
                  const ci = TABLE_RPES.indexOf(rpe);
                  if (draft) {
                    return (
                      <td key={rpe} className="py-0.5 pl-0.5">
                        <input aria-label={`${reps} 下 RPE ${rpe} 的百分比`} inputMode="decimal" value={draft[reps - 1][ci]}
                          onChange={(e) => setDraft(draft.map((row, r) => row.map((v, c) => (r === reps - 1 && c === ci ? e.target.value : v))))}
                          className="w-12 rounded border border-line bg-card px-1 py-1 text-right" />
                      </td>
                    );
                  }
                  const v = m.grid[reps - 1][ci];
                  const d = (v - m.defaultGrid[reps - 1][ci]) * 100;
                  const s = sugg.get(`${reps}|${rpe}`);
                  const text = showKg ? String(Math.round((v * (oneRm as number)) / m.loadStep) * m.loadStep) : pctStr(v);
                  return (
                    <td key={rpe} title={`預設表 ${pctStr(m.defaultGrid[reps - 1][ci])}%・這格 ${m.count[reps - 1][ci]} 筆資料${s ? `・紀錄建議 ${pctStr(s.suggested)}%` : ""}`}
                      className={`py-1.5 text-right ${s ? "underline decoration-dotted" : ""} ${d >= 1 ? "font-semibold text-ok" : d <= -1 ? "font-semibold text-warn" : ""} ${rpe <= 7 ? "text-muted" : ""}`}>{text}</td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-1 text-[11px] text-muted"><span className="text-ok">綠</span>＝比預設表高（同樣 % 能做更多下），<span className="text-warn">橘</span>＝比預設表低。RPE 7 以下（灰字）看的是最後一下能不能主動加速，不會用紀錄自動修正，需要時由教練手動調。</p>

      {coach && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {draft ? (
            <>
              <button type="button" disabled={busy} onClick={saveEdit} className="min-h-9 rounded-md btn-primary px-3 text-sm text-white">儲存這張表</button>
              <button type="button" disabled={busy} onClick={() => { setDraft(null); setErr(""); }} className="min-h-9 rounded-md border border-line px-3 text-sm">取消</button>
            </>
          ) : (
            <>
              <button type="button" disabled={busy} onClick={startEdit} className="min-h-9 rounded-md border border-line px-3 text-sm">修改格子</button>
              {m.source === "coach" && <button type="button" disabled={busy} onClick={() => void put({ reset: true })} className="min-h-9 rounded-md border border-line px-3 text-sm">恢復預設表</button>}
            </>
          )}
        </div>
      )}
      {err && <p className="mt-1 text-xs text-warn">{err}</p>}

      {m.suggestions.length > 0 && !draft && (
        <div className="mt-3 rounded-lg border border-line px-3 py-2 text-xs">
          <p className="font-semibold">紀錄建議修改 {m.suggestions.length} 格</p>
          <ul className="mt-1 space-y-0.5 font-mono tabular-nums">
            {m.suggestions.slice(0, 6).map((s) => (
              <li key={`${s.reps}|${s.rpe}`}>{s.reps} 下 @{s.rpe}：{pctStr(s.current)}% → {pctStr(s.suggested)}%<span className="text-muted">（{s.n} 筆）</span></li>
            ))}
            {m.suggestions.length > 6 && <li className="text-muted">還有 {m.suggestions.length - 6} 格</li>}
          </ul>
          <p className="mt-1 text-[11px] text-muted">只用{coach ? "學員" : "你"}自己點的 RPE 8 以上的正式組；按「同上一組」或回拉組沿用的 RPE 不算。{coach ? "" : "教練確認後才會更新表格。"}</p>
          {coach && <button type="button" disabled={busy} onClick={() => void put({ apply: "suggestions" })} className="mt-1.5 min-h-9 rounded-md btn-primary px-3 text-sm text-white">套用建議</button>}
        </div>
      )}

      <StepControl m={m} studentId={studentId} onSaved={reload} />
      {m.source === "default" && <PriorControl m={m} studentId={studentId} onSaved={reload} />}
      {!lift && <LiftCompare lifts={data.lifts} />}
    </Card>
  );
}
