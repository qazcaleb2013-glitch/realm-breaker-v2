"use client";

import { useState } from "react";
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card } from "@/components/shell";
import { api, useRemote } from "@/lib/client";
import type { ExerciseTrend } from "@/lib/weight-trend";

const kg = (n: number) => String(Math.round(n * 100) / 100);

/**
 * 實際記錄的重量走勢：每天最重的一組（top set）和當天正式組的平均重量。
 * 虛線是教練當天設的重量區間，方便看實際重量落在哪裡。學員與教練共用。
 */
export function WeightTrend({ studentId }: { studentId?: string }) {
  const { data, error } = useRemote(
    () => api<{ exercises: ExerciseTrend[] }>(`/api/weights${studentId ? `?studentId=${studentId}` : ""}`),
    `weights|${studentId ?? "me"}`,
  );
  const [picked, setPicked] = useState<string | null>(null);
  if (!data) return <Card className="text-sm text-muted">{error || "讀取中…"}</Card>;
  const list = data.exercises;
  if (list.length === 0) {
    return (
      <Card>
        <h2 className="font-bold">重量走勢</h2>
        <p className="mt-2 text-sm text-muted">還沒有正式組的紀錄。記錄幾天之後，這裡會畫出每天最重的一組和平均重量。</p>
      </Card>
    );
  }
  const ex = list.find((e) => e.name === picked) ?? list[0];
  const rows = ex.sessions.map((s) => ({ ...s, label: s.date.slice(5).replace("-", "/") }));
  const hasRange = rows.some((r) => r.rangeMax > 0);
  const first = ex.sessions[0], last = ex.sessions[ex.sessions.length - 1];

  return (
    <Card>
      <h2 className="font-bold">重量走勢</h2>
      <p className="text-xs text-muted">實際記錄的正式組（熱身不算）。Top set = 當天最重的一組；平均 = 當天正式組的平均重量。</p>

      <div className="-mx-1 mt-3 flex gap-2 overflow-x-auto px-1 pb-1">
        {list.map((e) => (
          <button key={e.name} onClick={() => setPicked(e.name)}
            className={`shrink-0 rounded-full border px-3 py-1 text-sm ${e.name === ex.name ? "border-brand bg-brand text-white" : "border-line bg-white"}`}>
            {e.name}
          </button>
        ))}
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg bg-bg p-2"><p className="text-xs text-muted">最近 top set</p><p className="text-lg font-bold">{kg(last.topKg)}</p></div>
        <div className="rounded-lg bg-bg p-2"><p className="text-xs text-muted">最近平均</p><p className="text-lg font-bold">{kg(last.avgKg)}</p></div>
        <div className="rounded-lg bg-bg p-2">
          <p className="text-xs text-muted">top set 變化</p>
          <p className="text-lg font-bold">{ex.sessions.length > 1 ? `${last.topKg - first.topKg > 0 ? "+" : ""}${kg(last.topKg - first.topKg)}` : "－"}</p>
        </div>
      </div>

      <div className="mt-3 h-56">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={rows} margin={{ left: -14, right: 8, top: 6 }}>
            <CartesianGrid stroke="#e4e3df" strokeDasharray="3 3" />
            <XAxis dataKey="label" fontSize={11} />
            <YAxis fontSize={11} domain={["auto", "auto"]} />
            <Tooltip formatter={(v) => `${v} kg`} />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <Line dataKey="topKg" name="Top set" stroke="#c8102e" strokeWidth={2.5} dot={{ r: 3 }} isAnimationActive={false} />
            <Line dataKey="avgKg" name="當天平均" stroke="#1f5fbf" strokeWidth={2} dot={{ r: 3 }} isAnimationActive={false} />
            {hasRange && <Line dataKey="rangeMax" name="區間上限" stroke="#b8b7b2" strokeWidth={1.5} strokeDasharray="4 4" dot={false} isAnimationActive={false} />}
            {hasRange && <Line dataKey="rangeMin" name="區間下限" stroke="#b8b7b2" strokeWidth={1.5} strokeDasharray="4 4" dot={false} isAnimationActive={false} />}
          </LineChart>
        </ResponsiveContainer>
      </div>

      <div className="mt-3 overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="text-left text-muted"><tr><th className="py-1">日期</th><th>Top set</th><th>平均</th><th>組數</th><th>平均次數</th><th>區間</th></tr></thead>
          <tbody>
            {[...ex.sessions].reverse().slice(0, 12).map((s) => (
              <tr key={s.date} className="border-t border-line">
                <td className="py-1.5">{s.date.slice(5).replace("-", "/")}</td>
                <td className="font-semibold">{kg(s.topKg)}</td><td>{kg(s.avgKg)}</td><td>{s.sets}</td><td>{kg(s.avgReps)}</td>
                <td className="text-muted">{s.rangeMax > 0 ? `${kg(s.rangeMin)}–${kg(s.rangeMax)}` : "－"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
