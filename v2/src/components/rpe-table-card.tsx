"use client";

import { useState } from "react";
import { Card } from "@/components/shell";
import { api, useRemote } from "@/lib/client";
import { GENERIC_PCT, pctAt, type PersonalModel } from "@/lib/personal-model";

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
export function RpeTableCard({ studentId }: { studentId?: string }) {
  const { data } = usePersonalModel(studentId);
  const [pick, setPick] = useState(0);
  const [kgMode, setKgMode] = useState(false);
  if (!data?.lifts.length) return null;
  const m = data.lifts[Math.min(pick, data.lifts.length - 1)];
  const oneRm = m.today?.mean ?? null;
  const showKg = kgMode && oneRm !== null;
  const cell = (reps: number, rpe: number) => {
    const n = reps + 10 - rpe;
    const p = pctAt(m.pct, n), g = pctAt(GENERIC_PCT, n);
    return p === null || g === null ? null : { p: p * 100, g: g * 100, cnt: m.count[Math.round(n) - 1] ?? 0 };
  };
  return (
    <Card>
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-bold">個人 RPE 表</h2>
        <span className="text-xs text-muted">{m.samples} 組資料</span>
      </div>
      <p className="text-xs text-muted">做幾下、RPE 多少，大約是 1RM 的幾 %。用{studentId ? "這位學員" : "你"}自己的紀錄修正通用表。</p>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        {data.lifts.map((l, i) => (
          <button key={l.lift} type="button" onClick={() => setPick(i)} aria-pressed={i === pick}
            className={`min-h-9 rounded-md border px-3 text-sm ${i === pick ? "border-transparent btn-primary text-white" : "border-line bg-card"}`}>{NAME[l.lift]}</button>
        ))}
        <span className="ml-auto flex rounded-md border border-line text-xs" role="radiogroup" aria-label="顯示單位">
          <button type="button" role="radio" aria-checked={!kgMode} onClick={() => setKgMode(false)} className={`min-h-9 px-2.5 ${!kgMode ? "bg-ink text-bg" : "text-muted"}`}>%</button>
          <button type="button" role="radio" aria-checked={kgMode} disabled={oneRm === null} onClick={() => setKgMode(true)} className={`min-h-9 px-2.5 disabled:opacity-40 ${kgMode ? "bg-ink text-bg" : "text-muted"}`}>kg</button>
        </span>
      </div>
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
                  return <td key={rpe} title={`通用表 ${c.g.toFixed(1)}%・這格附近 ${c.cnt} 筆資料`} className={`py-1.5 text-right ${d >= 1 ? "font-semibold text-ok" : d <= -1 ? "font-semibold text-warn" : ""}`}>{v}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-1 text-[11px] text-muted"><span className="text-ok">綠</span>＝比通用表能扛更高 %（耐力型），<span className="text-warn">橘</span>＝比通用表低（爆發型）。只計主項 RPE 制的正式組。</p>
    </Card>
  );
}
