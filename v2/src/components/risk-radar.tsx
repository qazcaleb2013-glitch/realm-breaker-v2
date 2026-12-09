"use client";

import { useState } from "react";
import { PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, ResponsiveContainer } from "recharts";
import { Card } from "@/components/shell";
import { api, useRemote } from "@/lib/client";
import { AXIS_LABEL, type RiskAxis, type RiskProfile } from "@/lib/risk";

const TONE = { high: "text-brand", mid: "text-warn", low: "text-ok" } as const;
const LABEL = { high: "高", mid: "中", low: "低" } as const;

/** 教練總覽：全部學員的傷害／過度疲勞風險，點名字看雷達圖。 */
export function RiskRadar() {
  const { data } = useRemote(() => api<{ students: RiskProfile[] }>("/api/coach/risk"), "risk");
  const list = data?.students.filter((s) => s.score !== null) ?? [];
  const [pick, setPick] = useState<string | null>(null);
  if (!list.length) return null;
  const sel = list.find((s) => s.studentId === pick) ?? list[0];
  const chart = (Object.keys(AXIS_LABEL) as RiskAxis[]).map((k) => ({ axis: AXIS_LABEL[k], v: sel.axes[k] ?? 0, missing: sel.axes[k] === null }));
  return (
    <Card>
      <div className="flex items-baseline justify-between"><h2 className="font-bold">風險雷達</h2><span className="text-xs text-muted">越外圈越要注意・只當參考</span></div>
      <div className="mt-1 h-52">
        <ResponsiveContainer width="100%" height="100%">
          <RadarChart data={chart} outerRadius="72%">
            <PolarGrid stroke="var(--color-line)" />
            <PolarAngleAxis dataKey="axis" tick={{ fontSize: 11, fill: "var(--color-muted)" }} />
            <PolarRadiusAxis domain={[0, 100]} tick={false} axisLine={false} />
            <Radar dataKey="v" stroke="var(--color-brand)" fill="var(--color-brand)" fillOpacity={0.25} strokeWidth={2} isAnimationActive={false} />
          </RadarChart>
        </ResponsiveContainer>
      </div>
      <ul className="divide-y divide-line text-sm">
        {list.map((s) => (
          <li key={s.studentId}>
            <button type="button" onClick={() => setPick(s.studentId)} className={`flex w-full items-center justify-between py-2 text-left ${s.studentId === sel.studentId ? "font-bold" : ""}`}>
              <span>{s.name}<span className="ml-2 text-xs font-normal text-muted">{s.reasons.join("・")}</span></span>
              <span className={`shrink-0 font-bold ${TONE[s.level!]}`}>{LABEL[s.level!]} {s.score}</span>
            </button>
          </li>
        ))}
      </ul>
      <p className="text-[11px] text-muted">由負荷比、RPE 偏差、睡眠、HRV、痠痛／壓力加權計算；資料少於兩項的學員不顯示。</p>
    </Card>
  );
}
