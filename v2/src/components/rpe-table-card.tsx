"use client";

import { useState } from "react";
import { Card } from "@/components/shell";
import { api, useRemote } from "@/lib/client";
import { LIFT_PRIOR_P5, pctAt, PRIOR_P5_MAX, PRIOR_P5_MIN, type LiftModel, type PersonalModel } from "@/lib/personal-model";

const NAME = { squat: "深蹲", bench: "臥推", deadlift: "硬舉" } as const;
const REPS = [1, 2, 3, 4, 5, 6, 8, 10];
const RPES = [10, 9.5, 9, 8.5, 8, 7.5, 7];

export function usePersonalModel(studentId?: string) {
  const q = studentId ? `?studentId=${studentId}` : "";
  return useRemote(() => api<PersonalModel>(`/api/personal-model${q}`), `pmodel|${studentId ?? "me"}`);
}

/**
 * 個人 RPE 表：用自己的紀錄算出「次數 × RPE → %1RM」，可切換成公斤（乘上今日 1RM 預測）。
 * 和通用表差 1% 以上的格子會標色。資料少的格子會接近通用表。
 */
/** 三項並排：同樣的次數 × RPE，各是 1RM 的幾 %（看出三項疲勞速度不同）。 */
function LiftCompare({ lifts }: { lifts: LiftModel[] }) {
  const ROWS: [string, number][] = [["1 下 @9", 2], ["5 下 @10", 5], ["5 下 @8", 7], ["8 下 @8", 10]];
  if (lifts.length < 2) return null;
  return (
    <div className="mt-3 border-t border-line pt-2">
      <p className="text-xs text-muted">三項比較（同樣次數 × RPE，%1RM 越低 = 疲勞上升越快）</p>
      <table className="mt-1 w-full font-mono text-[11px] tabular-nums">
        <thead><tr className="text-muted"><th className="py-1 text-left font-normal" />{lifts.map((l) => <th key={l.lift} className="py-1 text-right font-normal">{NAME[l.lift]}</th>)}</tr></thead>
        <tbody>
          {ROWS.map(([label, n]) => (
            <tr key={label} className="border-t border-line">
              <td className="py-1">{label}</td>
              {lifts.map((l) => <td key={l.lift} className="py-1 text-right">{((pctAt(l.pct, n) ?? 0) * 100).toFixed(1)}%</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** 起點：RPE 10 做 5 下 = 幾 %。學員只看；教練可以替這位學員調整（只影響資料少時的估計，不會改課表）。 */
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
        <span>{NAME[m.lift]}起點：RPE 10 做 5 下 ＝ <b className="font-mono">{pct}%</b>
          <span className="text-muted">（{m.priorSource === "coach" ? `教練設定，預設 ${def}%` : "預設"}）</span></span>
        {studentId && (
          <span className="ml-auto flex items-center gap-1">
            <button type="button" disabled={busy} onClick={() => step(-0.005)} aria-label="起點降低 0.5%" className="min-h-8 w-8 rounded-md border border-line bg-card">−</button>
            <button type="button" disabled={busy} onClick={() => step(0.005)} aria-label="起點提高 0.5%" className="min-h-8 w-8 rounded-md border border-line bg-card">＋</button>
            {m.priorSource === "coach" && <button type="button" disabled={busy} onClick={() => put(null)} className="min-h-8 rounded-md border border-line bg-card px-2">恢復預設</button>}
          </span>
        )}
      </div>
      <p className="mt-0.5 text-[11px] text-muted">只在資料少時有影響；這一項資料越多，越以{studentId ? "學員" : "你"}自己的紀錄為準。{studentId ? "調高＝同樣 % 能做更多下（疲勞慢）。" : ""}</p>
      {err && <p className="text-warn">{err}</p>}
    </div>
  );
}

export function RpeTableCard({ studentId, lift }: { studentId?: string; lift?: LiftModel["lift"] }) {
  const { data, reload } = usePersonalModel(studentId);
  const [pick, setPick] = useState(0);
  const [kgMode, setKgMode] = useState(false);
  if (!data?.lifts.length) return null;
  const m = lift ? data.lifts.find((l) => l.lift === lift) : data.lifts[Math.min(pick, data.lifts.length - 1)];
  if (!m) return null;
  const oneRm = m.today?.mean ?? null;
  const showKg = kgMode && oneRm !== null;
  const cell = (reps: number, rpe: number) => {
    const n = reps + 10 - rpe;
    const p = pctAt(m.pct, n), g = pctAt(m.prior, n);
    return p === null || g === null ? null : { p: p * 100, g: g * 100, cnt: m.count[Math.round(n) - 1] ?? 0 };
  };
  return (
    <Card>
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-bold">個人 RPE 表</h2>
        <span className="text-xs text-muted">{m.samples} 組資料</span>
      </div>
      <p className="text-xs text-muted">做幾下、RPE 多少，大約是 1RM 的幾 %。深蹲、臥推、硬舉疲勞上升的速度不同，三項各有自己的表，再用{studentId ? "這位學員" : "你"}自己的紀錄修正。</p>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        {!lift && data.lifts.map((l, i) => (
          <button key={l.lift} type="button" onClick={() => setPick(i)} aria-pressed={i === pick}
            className={`min-h-9 rounded-md border px-3 text-sm ${i === pick ? "border-transparent btn-primary text-white" : "border-line bg-card"}`}>{NAME[l.lift]}</button>
        ))}
        <span className="ml-auto flex rounded-md border border-line text-xs" role="radiogroup" aria-label="顯示單位">
          <button type="button" role="radio" aria-checked={!kgMode} onClick={() => setKgMode(false)} className={`min-h-9 px-2.5 ${!kgMode ? "bg-ink text-bg" : "text-muted"}`}>%</button>
          <button type="button" role="radio" aria-checked={kgMode} disabled={oneRm === null} onClick={() => setKgMode(true)} className={`min-h-9 px-2.5 disabled:opacity-40 ${kgMode ? "bg-ink text-bg" : "text-muted"}`}>kg</button>
        </span>
      </div>
      <PriorControl m={m} studentId={studentId} onSaved={reload} />
      {showKg && <p className="mt-1 text-xs text-muted">以今日 1RM 預測 {oneRm} kg 計算，取到 2.5 kg</p>}
      <div className="mt-2 overflow-x-auto">
        <table className="w-full font-mono text-[11px] tabular-nums">
          <thead><tr className="text-muted"><th className="whitespace-nowrap py-1 pr-1 text-left font-normal">次 \ RPE</th>{RPES.map((r) => <th key={r} className="py-1 text-right font-normal">{r}</th>)}</tr></thead>
          <tbody>
            {REPS.map((reps) => (
              <tr key={reps} className="border-t border-line">
                <td className="py-1.5 pr-1">{reps}</td>
                {RPES.map((rpe) => {
                  const c = cell(reps, rpe);
                  if (!c) return <td key={rpe} className="text-right text-muted">—</td>;
                  const d = c.p - c.g;
                  const v = showKg ? String(Math.round((c.p / 100) * (oneRm as number) / 2.5) * 2.5) : c.p.toFixed(1);
                  return <td key={rpe} title={`起點表 ${c.g.toFixed(1)}%・這格附近 ${c.cnt} 筆資料`} className={`py-1.5 text-right ${d >= 1 ? "font-semibold text-ok" : d <= -1 ? "font-semibold text-warn" : ""}`}>{v}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-1 text-[11px] text-muted"><span className="text-ok">綠</span>＝比這一項的起點能扛更高 %（耐力型），<span className="text-warn">橘</span>＝比起點低（爆發型）。只計主項 RPE 制的正式組。</p>
      <LiftCompare lifts={data.lifts} />
    </Card>
  );
}
