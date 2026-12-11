"use client";

import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useState } from "react";
import { CyclePicker } from "@/components/imported-history";
import { Card, Skeleton } from "@/components/shell";
import { api, useRemote } from "@/lib/client";
import type { CycleOverview, LiftWeek } from "@/lib/cycle-overview";
import type { Lift } from "@/lib/analytics";

const LIFTS: Lift[] = ["squat", "bench", "deadlift"];
const COLORS: Record<Lift, string> = { squat: "#c8102e", bench: "var(--color-chart-blue)", deadlift: "#1f8a4c" };
const v = (n: number | null, unit = "") => (n === null ? "－" : `${n}${unit}`);

/** 中週期逐週數據：計畫與實際並列。只呈現，判讀交給教練。 */
export function CycleOverviewView({ studentId }: { studentId: string }) {
  const [pick, setPick] = useState<string | null>(null);
  const q = pick ? `&cycleId=${encodeURIComponent(pick)}` : "";
  const { data, error } = useRemote(() => api<CycleOverview>(`/api/coach/cycle-overview?studentId=${studentId}${q}`), `co|${studentId}|${pick ?? ""}`);
  if (!data) return (error ? <Card className="text-sm text-muted">{error}</Card> : <Skeleton rows={1} />);
  const { cycle, weeks } = data;
  const chart = weeks.map((w) => ({
    label: `W${w.weekNo}`,
    squat: w.lifts.squat.e1rm, bench: w.lifts.bench.e1rm, deadlift: w.lifts.deadlift.e1rm,
  }));
  const isCurrent = (n: number) => cycle?.currentWeek === n;

  return (
    <div className="space-y-4">
      <CyclePicker cycles={data.cycles ?? []} value={cycle?.id ?? null} onChange={setPick} />
      <Card>
        {cycle ? (
          <>
            <p className="text-xs text-muted">訓練週期</p>
            <h2 className="text-lg font-bold">{cycle.name}</h2>
            <p className="text-sm text-muted">{cycle.startWeek} 起，共 {cycle.weeks} 週{cycle.currentWeek ? `　目前第 ${cycle.currentWeek} 週` : "（已結束或尚未開始）"}</p>
          </>
        ) : (
          <>
            <h2 className="font-bold">最近 6 週</h2>
            <p className="text-sm text-muted">這位學員還沒有設定訓練週期。到「排課」頁新增週期後，這裡會改成整個週期的逐週數據。</p>
          </>
        )}
      </Card>

      <Card>
        <h2 className="font-bold">估計 1RM 走勢</h2>
        <p className="text-xs text-muted">每週正式組的最佳估計 1RM（依學員自評 RPE 計算）。</p>
        <div className="mt-3 h-52">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chart} margin={{ left: -14, right: 8, top: 6 }}>
              <CartesianGrid stroke="var(--color-line)" strokeDasharray="3 3" />
              <XAxis dataKey="label" fontSize={11} />
              <YAxis fontSize={11} domain={["auto", "auto"]} />
              <Tooltip />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              {LIFTS.map((l) => <Line key={l} dataKey={l} name={data.liftLabels[l]} stroke={COLORS[l]} strokeWidth={2} connectNulls dot={{ r: 3 }} />)}
            </LineChart>
          </ResponsiveContainer>
        </div>
      </Card>

      {LIFTS.map((lift) => (
        <Card key={lift}>
          <h2 className="font-bold" style={{ color: COLORS[lift] }}>{data.liftLabels[lift]}</h2>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-left text-muted">
                <tr><th className="py-1">週</th><th>頂組 計畫／實際</th><th>RPE 目標／實際</th><th>e1RM</th><th>組數</th></tr>
              </thead>
              <tbody>
                {weeks.map((w) => <LiftRow key={w.weekStart} n={w.weekNo} current={isCurrent(w.weekNo)} x={w.lifts[lift]} />)}
              </tbody>
            </table>
          </div>
        </Card>
      ))}

      <Card>
        <h2 className="font-bold">每週總量與恢復</h2>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="text-left text-muted">
              <tr><th className="py-1">週</th><th>完成組數</th><th>噸位</th><th>HRV</th><th>靜態HR</th><th>睡眠</th><th>步數</th><th>體重</th></tr>
            </thead>
            <tbody>
              {weeks.map((w) => (
                <tr key={w.weekStart} className={`border-t border-line ${isCurrent(w.weekNo) ? "bg-brand-soft" : ""}`}>
                  <td className="py-1.5">W{w.weekNo}</td>
                  <td>{w.doneSets}/{w.plannedSets}</td>
                  <td>{w.tonnageKg ? w.tonnageKg.toLocaleString() : "－"}</td>
                  <td>{v(w.hrv)}</td><td>{v(w.restingHr)}</td><td>{v(w.sleepHours)}</td><td>{w.steps === null ? "－" : w.steps.toLocaleString()}</td><td>{v(w.bodyweightKg)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-[11px] text-muted">HRV、靜態心跳、睡眠、步數、體重為該週平均。</p>
      </Card>

      <Card>
        <h2 className="font-bold">學員訓練筆記</h2>
        {weeks.every((w) => w.notes.length === 0) && <p className="mt-2 text-sm text-muted">這段期間還沒有筆記。</p>}
        <ul className="mt-2 space-y-3">
          {[...weeks].reverse().flatMap((w) => [...w.notes].reverse().map((n) => (
            <li key={n.date} className="rounded-lg bg-bg p-3 text-sm">
              <p className="text-xs text-muted">{n.label}{n.title ? `　${n.title}` : ""}</p>
              <p className="mt-1 whitespace-pre-wrap">{n.text}</p>
            </li>
          )))}
        </ul>
      </Card>
    </div>
  );
}

function LiftRow({ n, current, x }: { n: number; current: boolean; x: LiftWeek }) {
  const empty = x.plannedSets === 0 && x.doneSets === 0;
  return (
    <tr className={`border-t border-line ${current ? "bg-brand-soft" : ""}`}>
      <td className="py-1.5">W{n}</td>
      {empty ? <td colSpan={4} className="text-muted">沒有排這個動作</td> : (
        <>
          <td>{v(x.plannedTopKg)}／<b>{v(x.actualTopKg)}</b></td>
          <td>{v(x.targetRpe)}／<b>{v(x.actualRpe)}</b></td>
          <td>{v(x.e1rm)}</td>
          <td>{x.doneSets}/{x.plannedSets}</td>
        </>
      )}
    </tr>
  );
}
