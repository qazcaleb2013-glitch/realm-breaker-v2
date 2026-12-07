"use client";

import { api, useRemote } from "@/lib/client";
import type { ReadinessLight } from "@/lib/readiness-light";

const STYLE = { green: ["bg-ok", "綠燈"], yellow: ["bg-warn", "黃燈"], red: ["bg-brand", "紅燈"] } as const;

/** 今天的準備度紅黃綠燈（填完今天狀態才會有）。version 變了就重新讀。 */
export function ReadinessLightCard({ version }: { version?: string }) {
  const { data } = useRemote(() => api<{ light: ReadinessLight | null }>("/api/student/light"), `light|${version ?? ""}`);
  const l = data?.light;
  if (!l) return null;
  const [bg, label] = STYLE[l.color];
  return (
    <div className="flex items-center gap-3 rounded-xl border border-line bg-card p-3">
      <div className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white ${bg}`}>{label}</div>
      <div className="min-w-0 text-sm">
        <p className="font-medium">{l.advice}</p>
        {l.reasons.length > 0 && <p className="text-xs text-muted">{l.reasons.join("・")}</p>}
        <p className="text-[11px] text-muted">只是參考，不會自動改重量</p>
      </div>
    </div>
  );
}

/** 教練總覽用的小圓點 */
export function LightDot({ color }: { color: ReadinessLight["color"] }) {
  const [bg, label] = STYLE[color];
  return <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold text-white ${bg}`}>{label}</span>;
}
