"use client";

import { useState } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card } from "@/components/shell";
import type { Lift, WeekPoint } from "@/lib/analytics";

const TABS: [Lift, string][] = [["squat", "深蹲"], ["bench", "臥推"], ["deadlift", "硬舉"]];
const r = (n: number) => Math.round(n * 10) / 10;

/** 主項估計 1RM：分蹲／臥／硬，大字顯示目前估計與近 12 週變化。 */
export function E1rmCard({ weeks, lift: fixed }: { weeks: WeekPoint[]; lift?: Lift }) {
  const has = (l: Lift) => weeks.some((w) => w[l] !== null);
  const [picked, setLift] = useState<Lift>(() => TABS.find(([l]) => has(l))?.[0] ?? "squat");
  const lift = fixed ?? picked;
  const recent = weeks.slice(-12).map((w, i) => ({ label: w.label || `第${i + 1}週`, kg: w[lift] }));
  const pts = recent.filter((x) => x.kg !== null) as { label: string; kg: number }[];
  const now = pts.at(-1)?.kg ?? null;
  const diff = pts.length >= 2 ? r(pts.at(-1)!.kg - pts[0].kg) : null;
  return (
    <Card>
      <h2 className="font-bold">我的進度 · 估計 1RM</h2>
      {!fixed && <div className="mt-2 flex gap-1.5">
        {TABS.map(([l, name]) => (
          <button key={l} onClick={() => setLift(l)} disabled={!has(l)}
            className={`flex-1 rounded-lg border py-1.5 text-sm disabled:opacity-40 ${lift === l ? "border-brand bg-brand text-white" : "border-line bg-card"}`}>{name}</button>
        ))}
      </div>}
      {now === null ? <p className="mt-3 text-sm text-muted">這個動作還沒有可以估計的正式組（1–12 下）。</p> : (
        <>
          <div className="mt-3 flex items-end justify-between">
            <div><p className="text-xs text-muted">目前估計</p><p className="text-3xl font-extrabold">{now} kg</p></div>
            {diff !== null && <p className={`text-sm ${diff >= 0 ? "text-ok" : "text-brand"}`}>{diff >= 0 ? "▲" : "▼"} {Math.abs(diff)} kg（{pts.length} 週）</p>}
          </div>
          <div className="mt-2 h-48">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={recent} margin={{ left: -14, right: 8, top: 8 }}>
                <CartesianGrid stroke="var(--color-line)" strokeDasharray="3 3" />
                <XAxis dataKey="label" fontSize={11} />
                <YAxis fontSize={11} domain={["auto", "auto"]} />
                <Tooltip formatter={(v) => [`${v} kg`, "估計 1RM"]} />
                <Line dataKey="kg" stroke="var(--color-brand)" strokeWidth={3} connectNulls dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </>
      )}
      <p className="mt-2 text-[11px] text-muted">每週最佳正式組推算：重量 ×（1 +（次數 + 保留次數）/ 30）。高槓、SSB、窄推等變化式會依動作庫比例折回比賽動作。</p>
    </Card>
  );
}
