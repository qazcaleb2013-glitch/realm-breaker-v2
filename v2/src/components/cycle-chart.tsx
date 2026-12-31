"use client";

import { Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card } from "@/components/shell";
import { api, useRemote } from "@/lib/client";
import type { CycleWeekBar } from "@/lib/cycle-chart";

/** 教練排課頁：整個週期每週的主項量（長條）與平均目標 RPE（線），一眼看出有沒有漸進、減量週在哪。 */
export function CycleChart({ cycleId, weekNo, version }: { cycleId: string; weekNo: number; version: string }) {
  const { data } = useRemote(() => api<{ weeks: CycleWeekBar[] }>(`/api/coach/cycle-chart?cycleId=${cycleId}`), `cc|${cycleId}|${version}`);
  const weeks = data?.weeks ?? [];
  if (!weeks.some((w) => w.volumeKg > 0)) return null;
  const rows = weeks.map((w) => ({ ...w, tons: Math.round(w.volumeKg / 100) / 10 }));
  return (
    <Card>
      <div className="flex items-baseline justify-between">
        <h2 className="font-bold">週期總覽</h2>
        <span className="text-xs text-muted">長條＝主項量（噸）・線＝平均 RPE</span>
      </div>
      <div className="mt-2 h-44">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={rows} margin={{ top: 6, right: 0, left: -24, bottom: 0 }}>
            <CartesianGrid stroke="var(--color-line)" vertical={false} />
            <XAxis dataKey="label" tick={{ fontSize: 10, fill: "var(--color-muted)" }} interval={0} />
            <YAxis yAxisId="v" tick={{ fontSize: 10, fill: "var(--color-muted)" }} />
            <YAxis yAxisId="r" orientation="right" domain={[(dataMin: number) => Math.min(4, Math.floor(dataMin)), 10]} hide />
            <Tooltip formatter={(v, n) => (n === "tons" ? [`${v} 噸`, "主項量"] : [v, "平均 RPE"])} />
            <Bar yAxisId="v" dataKey="tons" fill="var(--color-brand)" radius={[3, 3, 0, 0]}
              shape={(p: { x?: number; y?: number; width?: number; height?: number; index?: number }) => (
                <rect x={p.x} y={p.y} width={p.width} height={p.height} rx={3} fill="var(--color-brand)" opacity={p.index === weekNo - 1 ? 1 : 0.35} />
              )} />
            <Line yAxisId="r" dataKey="avgRpe" stroke="var(--color-ink)" strokeWidth={2} dot={{ r: 2 }} connectNulls />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <p className="text-xs text-muted">深色那根是你正在看的 W{weekNo}。只看排的課，不是實際做的。</p>
    </Card>
  );
}
