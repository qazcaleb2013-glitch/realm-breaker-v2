"use client";

import { useState } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, Skeleton } from "@/components/shell";
import { api, useRemote } from "@/lib/client";
import type { Lift } from "@/lib/analytics";
import type { HistoryInsights as Data, LiftInsight } from "@/lib/history-insights";

const NAME: Record<Lift, string> = { squat: "深蹲", bench: "臥推", deadlift: "硬舉" };
const ym = (m: string) => `${m.slice(2, 4)}/${Number(m.slice(5, 7))}`;
const ymd = (d: string) => d.replace(/-/g, "/");
const signed = (n: number) => `${n > 0 ? "+" : ""}${n}`;

function LiftView({ x, planning, hideChart = false }: { x: LiftInsight; planning: boolean; hideChart?: boolean }) {
  const first = x.curve[0];
  const growth = first && x.bestE1rm ? Math.round((x.bestE1rm.kg / first.e1rm - 1) * 1000) / 10 : null;
  return (
    <div className="mt-3 space-y-4">
      {x.bestE1rm && (
        <div className="flex items-end justify-between gap-2">
          <div>
            <p className="text-xs text-muted">歷史最佳估計 1RM</p>
            <p className="text-3xl font-extrabold tabular-nums">{x.bestE1rm.kg} kg</p>
            <p className="text-xs text-muted">{x.bestE1rm.exercise} {x.bestE1rm.loadKg}kg×{x.bestE1rm.reps}・{ymd(x.bestE1rm.date)}{x.bestE1rm.fromHistory ? "（舊課表）" : ""}</p>
          </div>
          <div className="text-right text-sm">
            {x.latestE1rm !== null && <p>最近一個月 <b className="tabular-nums">{x.latestE1rm} kg</b></p>}
            {growth !== null && first && <p className="text-xs text-muted">從 {ym(first.month)} 的 {first.e1rm} kg 起 {signed(growth)}%</p>}
          </div>
        </div>
      )}

      {!hideChart && x.curve.length > 1 && (
        <div>
          <p className="text-sm font-semibold">成長曲線（每月最佳估計 1RM）</p>
          <div className="mt-1 h-52">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={x.curve.map((p) => ({ label: ym(p.month), kg: p.e1rm, src: p.fromHistory ? "舊課表" : "網站紀錄" }))} margin={{ left: -14, right: 8, top: 8 }}>
                <CartesianGrid stroke="var(--rule)" vertical={false} />
                <XAxis dataKey="label" fontSize={11} minTickGap={16} axisLine={false} tickLine={false} />
                <YAxis fontSize={11} domain={["auto", "auto"]} axisLine={false} tickLine={false} />
                <Tooltip formatter={(v, _n, item) => [`${v} kg（${(item?.payload as { src?: string })?.src ?? ""}）`, "估計 1RM"]} />
                <Line dataKey="kg" stroke="var(--text-primary)" strokeWidth={1.85} connectNulls dot={{ r: 2.5, fill: "var(--accent)", stroke: "none" }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {x.bests.length > 0 && (
        <div>
          <p className="text-sm font-semibold">做過最重的一組</p>
          <table className="mt-1 w-full text-sm tabular-nums">
            <thead className="text-left text-xs text-muted"><tr><th className="font-normal">次數</th><th className="font-normal">重量</th><th className="text-right font-normal">日期</th></tr></thead>
            <tbody>
              {x.bests.map((b) => (
                <tr key={b.reps} className="border-t border-line">
                  <td className="py-1">{b.reps}RM</td>
                  <td>{b.kg} kg{b.actualReps !== b.reps && <span className="text-xs text-muted">（做了 {b.actualReps} 下）</span>}</td>
                  <td className="text-right text-xs text-muted">{ymd(b.date)}{b.fromHistory ? "・舊課表" : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {planning && (x.advice.length > 0 || x.blocks.length > 0) && (
        <div>
          <p className="text-sm font-semibold">排課參考</p>
          {x.advice.length > 0 && <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">{x.advice.map((a) => <li key={a}>{a}</li>)}</ul>}
          {x.blocks.length > 0 && (
            <details className="mt-2">
              <summary className="cursor-pointer text-sm text-muted">每個週期的數字（{x.blocks.length} 個）</summary>
              <div className="mt-1 overflow-x-auto">
                <table className="w-full min-w-[30rem] text-sm tabular-nums">
                  <thead className="text-left text-xs text-muted">
                    <tr><th className="font-normal">週期</th><th className="font-normal">週數</th><th className="font-normal">次／週</th><th className="font-normal">組／週</th><th className="font-normal">頂組</th><th className="text-right font-normal">頂峰 1RM（比上個週期）</th></tr>
                  </thead>
                  <tbody>
                    {[...x.blocks].reverse().map((b) => (
                      <tr key={b.cycleId} className="border-t border-line">
                        <td className="py-1">{b.name}</td>
                        <td>{b.weeks}</td>
                        <td>{b.sessionsPerWeek}</td>
                        <td>{b.setsPerWeek}</td>
                        <td>{b.topReps} 下</td>
                        <td className={`text-right ${b.gainPct !== null && b.gainPct > 1 ? "text-ok" : b.gainPct !== null && b.gainPct < 0 ? "text-brand" : ""}`}>{b.peakE1rm}{b.gainPct !== null && `（${signed(b.gainPct)}%）`}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * 歷史分析：過去紀錄、整段成長曲線；教練端另外顯示排課參考（哪種週期進步最多、歷史推進速率）。
 * 估計 1RM 包含匯入的舊課表；舊課表沒記 RPE 的組當作做到力竭來估，所以偏保守。
 */
export function HistoryInsights({
  studentId,
  planning = false,
  lift: fixedLift,
  hideChart = false,
}: {
  studentId?: string;
  planning?: boolean;
  lift?: Lift;
  hideChart?: boolean;
}) {
  const q = studentId ? `?studentId=${studentId}` : "";
  const { data, error } = useRemote(() => api<Data>(`/api/history-insights${q}`), `hist-insights|${studentId ?? "me"}`);
  const [picked, setPicked] = useState<Lift | null>(null);
  if (!data) return error ? <Card className="text-sm text-muted">{error}</Card> : <Skeleton rows={2} />;
  if (!data.lifts.length) return null;
  const lift =
    fixedLift && data.lifts.some((l) => l.lift === fixedLift)
      ? fixedLift
      : picked && data.lifts.some((l) => l.lift === picked)
        ? picked
        : data.lifts[0].lift;
  const x = data.lifts.find((l) => l.lift === lift)!;
  return (
    <Card>
      <h2 className="font-bold">{hideChart ? "歷史最佳紀錄" : "歷史紀錄與成長曲線"}</h2>
      <p className="text-xs text-muted">{data.hasHistory ? "包含匯入的舊課表。舊課表沒記 RPE 的組當作做到力竭來估 1RM（偏保守），日期依分頁順序推估。" : "從網站上的正式組計算。"}</p>
      {!fixedLift && (
        <div className="mt-2 flex gap-2">
          {data.lifts.map((l) => (
            <button key={l.lift} type="button" onClick={() => setPicked(l.lift)}
              className={`min-h-11 flex-1 rounded-[12px] border py-1.5 text-sm font-medium ${lift === l.lift ? "border-transparent bg-[var(--rpe-selected-bg)] font-semibold text-[var(--rpe-selected-text)]" : "border-[var(--border-control)] bg-[var(--surface-control)] text-[var(--text-secondary)]"}`}>{NAME[l.lift]}</button>
          ))}
        </div>
      )}
      <LiftView key={lift} x={x} planning={planning} hideChart={hideChart} />
    </Card>
  );
}
