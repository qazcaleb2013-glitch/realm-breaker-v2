"use client";

import { useState } from "react";
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, Skeleton } from "@/components/shell";
import { api, useRemote } from "@/lib/client";
import { LIFT_LABEL } from "@/lib/analytics";
import type { FamilyTrend } from "@/lib/lift-family";
import type { ExerciseTrend } from "@/lib/weight-trend";

const kg = (n: number) => String(Math.round(n * 100) / 100);

/**
 * 實際記錄的重量走勢（每週）：這週最重的一組（Top set）和這週正式組的平均重量。
 * 虛線是教練那週設的重量區間，方便看實際重量落在哪裡；輔助項沒有區間。學員與教練共用。
 */
export function WeightTrend({ studentId }: { studentId?: string }) {
  const { data, error } = useRemote(
    () => api<{ exercises: ExerciseTrend[]; families: FamilyTrend[] }>(`/api/weights${studentId ? `?studentId=${studentId}` : ""}`),
    `weights|${studentId ?? "me"}`,
  );
  const [picked, setPicked] = useState<string | null>(null);
  if (!data) return (error ? <Card className="text-sm text-muted">{error}</Card> : <Skeleton rows={1} />);
  // 大項走勢（變化式依動作庫比例折回比賽動作）排在最前面
  const fam = new Map<string, FamilyTrend["weeks"]>();
  const familyList: (ExerciseTrend & { family: true })[] = data.families.map((f) => {
    const name = `${LIFT_LABEL[f.lift]}（折算）`;
    fam.set(name, f.weeks);
    return {
      name, isMain: true, family: true as const,
      weeks: f.weeks.map((w) => ({ weekStart: w.weekStart, label: w.label, topKg: w.topKg, avgKg: w.avgKg, sets: w.sets, days: w.convertedSets, avgReps: 0, rangeMin: 0, rangeMax: 0 })),
    };
  });
  const list: (ExerciseTrend & { family?: boolean })[] = [...familyList, ...data.exercises];
  if (list.length === 0) {
    return (
      <Card>
        <h2 className="font-bold">重量走勢</h2>
        <p className="mt-2 text-sm text-muted">還沒有正式組的紀錄。記錄幾天之後，這裡會畫出每天最重的一組和平均重量。</p>
      </Card>
    );
  }
  const ex = list.find((e) => e.name === picked) ?? list[0];
  const rows = ex.weeks.map((w, i) => ({ ...w, label: w.label || `第${i + 1}週` }));
  const hasRange = rows.some((r) => r.rangeMax > 0);
  const isFamily = fam.has(ex.name);
  const first = ex.weeks[0], last = ex.weeks[ex.weeks.length - 1];

  return (
    <Card>
      <h2 className="font-bold">重量走勢</h2>
      <p className="text-xs text-muted">每週一個點，熱身不算。Top set = 這週最重的一組；平均 = 這週正式組的平均重量。{isFamily && "「折算」= 變化式依動作庫比例換回比賽動作的估計值，只看趨勢。"}</p>

      <div className="-mx-1 mt-3 flex gap-2 overflow-x-auto px-1 pb-1">
        {list.map((e) => (
          <button key={e.name} onClick={() => setPicked(e.name)}
            className={`shrink-0 rounded-full border px-3 py-1 text-sm ${e.name === ex.name ? "border-brand bg-brand text-white" : "border-line bg-white"}`}>
            {e.name}
          </button>
        ))}
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg bg-bg p-2"><p className="text-xs text-muted">最近一週 Top set</p><p className="text-lg font-bold">{kg(last.topKg)}</p></div>
        <div className="rounded-lg bg-bg p-2"><p className="text-xs text-muted">最近一週平均</p><p className="text-lg font-bold">{kg(last.avgKg)}</p></div>
        <div className="rounded-lg bg-bg p-2">
          <p className="text-xs text-muted">Top set 變化</p>
          <p className="text-lg font-bold">{ex.weeks.length > 1 ? `${last.topKg - first.topKg > 0 ? "+" : ""}${kg(last.topKg - first.topKg)}` : "－"}</p>
        </div>
      </div>

      <div className="mt-3 h-56">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={rows} margin={{ left: -14, right: 8, top: 6 }}>
            <CartesianGrid stroke="var(--color-line)" strokeDasharray="3 3" />
            <XAxis dataKey="label" fontSize={11} />
            <YAxis fontSize={11} domain={["auto", "auto"]} />
            <Tooltip formatter={(v) => `${v} kg`} />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <Line dataKey="topKg" name="Top set" stroke="#c8102e" strokeWidth={2.5} dot={{ r: 3 }} isAnimationActive={false} />
            <Line dataKey="avgKg" name="當天平均" stroke="var(--color-chart-blue)" strokeWidth={2} dot={{ r: 3 }} isAnimationActive={false} />
            {hasRange && <Line dataKey="rangeMax" name="區間上限" stroke="#b8b7b2" strokeWidth={1.5} strokeDasharray="4 4" dot={false} isAnimationActive={false} />}
            {hasRange && <Line dataKey="rangeMin" name="區間下限" stroke="#b8b7b2" strokeWidth={1.5} strokeDasharray="4 4" dot={false} isAnimationActive={false} />}
          </LineChart>
        </ResponsiveContainer>
      </div>

      <div className="mt-3 overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="text-left text-muted"><tr><th className="py-1">週</th><th>Top set</th><th>平均</th><th>組數</th><th>{isFamily ? "折算組" : "練幾天"}</th><th>區間</th></tr></thead>
          <tbody>
            {[...ex.weeks].reverse().slice(0, 12).map((s) => (
              <tr key={s.weekStart} className="border-t border-line">
                <td className="py-1.5">{s.label || "－"}</td>
                <td className="font-semibold">{kg(s.topKg)}</td><td>{kg(s.avgKg)}</td><td>{s.sets}</td><td>{s.days}</td>
                <td className="text-muted">{s.rangeMax > 0 ? `${kg(s.rangeMin)} 至 ${kg(s.rangeMax)}` : "－"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
