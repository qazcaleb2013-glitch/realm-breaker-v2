"use client";

import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis } from "recharts";
import { Card } from "@/components/shell";
import { api, useRemote } from "@/lib/client";
import type { TrainingLoad } from "@/lib/training-load";

/** 訓練負荷（sRPE × 分鐘）。比值 0.8 至 1.3 安全、1.5 以上偏高。 */
export function TrainingLoadCard({ studentId }: { studentId?: string }) {
  const { data } = useRemote(() => api<TrainingLoad>(`/api/training-load${studentId ? `?studentId=${studentId}` : ""}`), `load|${studentId ?? "me"}`);
  if (!data || !data.weeks.some((w) => w.load > 0)) return null;
  const r = data.ratio;
  const tone = r === null ? "" : r > 1.5 ? "text-brand" : r > 1.3 || r < 0.8 ? "text-warn" : "text-ok";
  return (
    <Card>
      <div className="flex items-baseline justify-between"><h2 className="font-bold">訓練負荷</h2><span className="text-xs text-muted">整堂課感覺 × 分鐘</span></div>
      <div className="mt-2 flex items-end justify-between">
        <div><p className="text-xs text-muted">本週</p><p className="text-3xl font-extrabold">{data.thisWeek.toLocaleString()}</p></div>
        <div className="text-right text-sm">
          <p className="text-xs text-muted">前 4 週平均 {data.avg4?.toLocaleString() ?? "－"}</p>
          <p>比值 <b className={tone}>{r ?? "－"}</b></p>
        </div>
      </div>
      <div className="mt-2 h-24">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data.weeks} margin={{ top: 4, right: 0, left: 0, bottom: 0 }}>
            <XAxis dataKey="week" tickFormatter={(w: string) => w.slice(5).replace("-", "/")} tick={{ fontSize: 10, fill: "var(--color-muted)" }} interval={0} />
            <Tooltip formatter={(v) => [v, "負荷"]} labelFormatter={(w) => `${String(w).slice(5)} 那週`} />
            <Bar dataKey="load" fill="var(--color-brand)" radius={[3, 3, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <p className="text-[11px] text-muted">比值 0.8 至 1.3 算穩定，超過 1.5 代表這週突然加很多，受傷風險較高。練完按「完成課表」填寫單次 RPE 與時長。</p>
    </Card>
  );
}
