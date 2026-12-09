"use client";

import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card } from "@/components/shell";
import { api, useRemote } from "@/lib/client";
import type { BodyweightStatus } from "@/lib/bodyweight";

const sign = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : "±"}${Math.abs(n)}`;

/** 體重 7 天平均與比賽量級。沒有體重紀錄就不顯示。 */
export function BodyweightCard({ studentId }: { studentId?: string }) {
  const { data } = useRemote(() => api<BodyweightStatus>(`/api/bodyweight${studentId ? `?studentId=${studentId}` : ""}`), `bw|${studentId ?? "me"}`);
  if (!data || data.avg7 === null) return null;
  const c = data.comp;
  const ok = c?.projected !== null && c?.projected !== undefined && c.projected <= c.weightClass;
  const ys = [...data.points.map((p) => p.kg), ...(c ? [c.weightClass] : [])];
  return (
    <Card>
      <div className="flex items-baseline justify-between">
        <h2 className="font-bold">體重</h2>
        {c && <span className="text-xs text-muted">{c.name} {c.weightClass} kg 級・還有 {c.days} 天</span>}
      </div>
      <div className="mt-2 flex items-end justify-between">
        <div>
          <p className="text-xs text-muted">7 天平均</p>
          <p className="text-3xl font-extrabold">{data.avg7}</p>
        </div>
        <div className="text-right text-sm">
          {c && c.diff !== null && <p>距離量級 <b className={c.diff > 0 ? "text-brand" : "text-ok"}>{sign(c.diff)} kg</b></p>}
          {data.perWeek !== null && <p className="text-xs text-muted">每週 {sign(data.perWeek)} kg</p>}
        </div>
      </div>
      {data.points.length >= 2 && (
        <div className="mt-2 h-32">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data.points} margin={{ top: 4, right: 4, left: -26, bottom: 0 }}>
              <CartesianGrid stroke="var(--color-line)" vertical={false} />
              <XAxis dataKey="date" tickFormatter={(d: string) => d.slice(5).replace("-", "/")} tick={{ fontSize: 10, fill: "var(--color-muted)" }} minTickGap={24} />
              <YAxis domain={[Math.floor(Math.min(...ys) - 1), Math.ceil(Math.max(...ys) + 1)]} tick={{ fontSize: 10, fill: "var(--color-muted)" }} />
              <Tooltip formatter={(v, n) => [`${v} kg`, n === "avg" ? "7 天平均" : "當天"]} />
              {c && <ReferenceLine y={c.weightClass} stroke="var(--color-ok)" strokeDasharray="4 4" />}
              <Line dataKey="kg" stroke="var(--color-muted)" strokeWidth={1} dot={{ r: 1.5 }} />
              <Line dataKey="avg" stroke="var(--color-brand)" strokeWidth={2.5} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
      {c && c.projected !== null && (
        <p className="mt-1 text-xs text-muted">照目前速度：比賽日約 <b className={ok ? "text-ok" : "text-brand"}>{c.projected} kg {ok ? "✓" : "（超過量級）"}</b></p>
      )}
    </Card>
  );
}
