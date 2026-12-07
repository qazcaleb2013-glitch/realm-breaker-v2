"use client";

import { useEffect, useState } from "react";
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { InsightsPanel } from "@/components/insights-panel";
import { RecordsPanel } from "@/components/records-panel";
import { CompetitionsPanel } from "@/components/competitions-panel";
import { WeightTrend } from "@/components/weight-trend";
import { Card } from "@/components/shell";
import { api } from "@/lib/client";
import type { WeekPoint } from "@/lib/analytics";

const LINES = [
  ["squat", "蹲舉", "#c8102e"],
  ["bench", "臥推", "#1f5fbf"],
  ["deadlift", "硬舉", "#1f8a4c"],
] as const;

export default function Progress() {
  const [weeks, setWeeks] = useState<WeekPoint[] | null>(null);
  useEffect(() => { void api<{ weeks: WeekPoint[] }>("/api/student/progress").then((r) => setWeeks(r.weeks)); }, []);
  if (!weeks) return <p className="py-10 text-center text-muted">讀取中…</p>;
  if (weeks.length === 0) return (
    <div className="space-y-4 pb-6">
      <CompetitionsPanel />
      <WeightTrend />
      <RecordsPanel />
      <InsightsPanel />
      <Card className="text-center text-muted">還沒有正式組紀錄。記錄幾組之後，這裡會出現估計 1RM 曲線。</Card>
    </div>
  );

  const rows = weeks.map((w, i) => ({ ...w, label: w.label || `第${i + 1}週` }));
  return (
    <div className="space-y-4 pb-6">
      <CompetitionsPanel />
      <WeightTrend />
      <RecordsPanel />
      <InsightsPanel />
      <Card>
        <h2 className="font-bold">估計 1RM（每週最佳）</h2>
        <p className="text-xs text-muted">重量 ×（1 +（次數 + 保留次數）/ 30）。只算三大項本體，超過 12 次不估。</p>
        <div className="mt-3 h-64">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={rows} margin={{ left: -10, right: 8, top: 8 }}>
              <CartesianGrid stroke="#e4e3df" strokeDasharray="3 3" />
              <XAxis dataKey="label" fontSize={12} />
              <YAxis fontSize={12} domain={["auto", "auto"]} />
              <Tooltip />
              <Legend />
              {LINES.map(([key, name, color]) => <Line key={key} dataKey={key} name={name} stroke={color} strokeWidth={2} connectNulls dot />)}
            </LineChart>
          </ResponsiveContainer>
        </div>
      </Card>
      <Card>
        <h2 className="font-bold">每週訓練量</h2>
        <table className="mt-2 w-full text-sm">
          <thead className="text-left text-xs text-muted"><tr><th>週</th><th>正式組</th><th className="text-right">噸位 kg</th></tr></thead>
          <tbody>{weeks.map((w) => <tr key={w.week} className="border-t border-line"><td className="py-1">{w.label || "—"}</td><td>{w.workingSets}</td><td className="text-right">{Math.round(w.tonnageKg).toLocaleString()}</td></tr>)}</tbody>
        </table>
      </Card>
    </div>
  );
}
