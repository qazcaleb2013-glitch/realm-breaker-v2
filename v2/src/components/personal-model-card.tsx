"use client";

import { useState } from "react";
import { Card } from "@/components/shell";
import { api, useRemote } from "@/lib/client";
import { GENERIC_PCT, pctAt, type PersonalModel } from "@/lib/personal-model";

const NAME = { squat: "深蹲", bench: "臥推", deadlift: "硬舉" } as const;
const REPS = [1, 2, 3, 4, 5, 6, 8, 10];
const RPES = [10, 9.5, 9, 8.5, 8, 7.5, 7];

/** 個人化模型：這位學員自己的 RPE 表、疲勞累積速度、今日 1RM。資料越多越準。 */
export function PersonalModelCard({ studentId }: { studentId?: string }) {
  const q = studentId ? `?studentId=${studentId}` : "";
  const { data } = useRemote(() => api<PersonalModel>(`/api/personal-model${q}`), `pmodel|${studentId ?? "me"}`);
  const [pick, setPick] = useState(0);
  if (!data?.lifts.length) return null;
  const m = data.lifts[Math.min(pick, data.lifts.length - 1)];
  const cell = (reps: number, rpe: number) => {
    const n = reps + 10 - rpe;
    const p = pctAt(m.pct, n);
    return p === null ? null : { p: p * 100, g: (pctAt(GENERIC_PCT, n) ?? 0) * 100 };
  };
  const f = (x: number | null, unit = "", sign = true) => (x === null ? "—" : `${sign && x > 0 ? "+" : ""}${x}${unit}`);
  return (
    <Card>
      <div className="flex items-baseline justify-between">
        <h2 className="font-bold">個人化模型</h2>
        <span className="text-xs text-muted">只用{studentId ? "這位學員" : "你"}自己的資料・{m.samples} 組</span>
      </div>
      <div className="mt-2 flex gap-1.5">
        {data.lifts.map((l, i) => (
          <button key={l.lift} type="button" onClick={() => setPick(i)} className={`rounded-md border px-2.5 py-1 text-xs ${i === pick ? "border-ink bg-ink text-white" : "border-line"}`}>{NAME[l.lift]}</button>
        ))}
      </div>
      <div className="mt-3 border-t-2 border-ink pt-2">
        <div className="flex items-baseline justify-between">
          <span className="text-xs tracking-wide text-muted">今日 1RM 預測</span>
          <span className="font-mono text-xl font-semibold tabular-nums">{m.today ? <>{m.today.mean}<span className="text-sm text-muted"> ± {m.today.sd} kg</span></> : "—"}</span>
        </div>
        <p className="text-[11px] text-muted">以近 3 週為起點，今天每記一組就更新；量測誤差 ±{Math.round(m.noise * 1000) / 10}%</p>
      </div>
      <div className="mt-3">
        <p className="text-xs tracking-wide text-muted">個人 RPE 表（%1RM）</p>
        <div className="mt-1 overflow-x-auto">
          <table className="w-full font-mono text-[11px] tabular-nums">
            <thead><tr className="text-muted"><th className="py-1 text-left font-normal">次＼RPE</th>{RPES.map((r) => <th key={r} className="py-1 text-right font-normal">{r}</th>)}</tr></thead>
            <tbody>
              {REPS.map((reps) => (
                <tr key={reps} className="border-t border-line">
                  <td className="py-1">{reps}</td>
                  {RPES.map((rpe) => {
                    const c = cell(reps, rpe);
                    if (!c) return <td key={rpe} className="text-right text-muted">—</td>;
                    const d = c.p - c.g;
                    return <td key={rpe} className={`py-1 text-right ${d >= 1 ? "text-ok font-semibold" : d <= -1 ? "text-brand font-semibold" : ""}`}>{c.p.toFixed(1)}</td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-1 text-[11px] text-muted"><span className="text-ok">綠</span>＝比通用表能扛更高 %（耐力型）、<span className="text-brand">紅</span>＝比通用表低（爆發型）。資料少的格子會接近通用表。</p>
      </div>
      <div className="mt-3 border-t border-line pt-2">
        <p className="text-xs tracking-wide text-muted">疲勞累積速度</p>
        <table className="mt-1 w-full text-xs">
          <tbody className="[&_td]:py-1 [&_td:last-child]:text-right [&_td:last-child]:font-mono [&_td:last-child]:tabular-nums">
            <tr className="border-b border-line"><td>同重量每多做一組，RPE</td><td>{f(m.rpePerSet)}</td></tr>
            <tr className="border-b border-line"><td>同重量每多做一組，表現（e1RM）</td><td>{m.dropPerSetPct === null ? "—" : `${m.dropPerSetPct > 0 ? "−" : "+"}${Math.abs(m.dropPerSetPct)}%`}</td></tr>
            <tr className="border-b border-line"><td>每週 RPE 比目標多出（近 8 週趨勢）</td><td>{f(m.rpeDriftPerWeek)}</td></tr>
            <tr><td>照這個速度，約幾週後需要減量</td><td>{m.weeksToDeload === null ? "目前不需要" : m.weeksToDeload === 0 ? "現在" : `${m.weeksToDeload} 週`}</td></tr>
          </tbody>
        </table>
        <p className="mt-1 text-[11px] text-muted">只計主項（RPE 制）。組間數字需要同一堂同重量做 3 組以上。</p>
      </div>
    </Card>
  );
}
