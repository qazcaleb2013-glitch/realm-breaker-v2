"use client";

import { api, useRemote } from "@/lib/client";

interface DailyMaxRes { max: { mean: number; sd: number; todaySets: number; reps: number; rpe: number; kg: number | null; personal: boolean } | null }

/** 主項卡片上的一行：今天的 1RM 預測（記越多組越準）與建議重量。只是參考。 */
export function DailyMax({ prescriptionId, version }: { prescriptionId: string; version: number }) {
  const { data } = useRemote(() => api<DailyMaxRes>(`/api/student/daily-max?prescriptionId=${prescriptionId}`), `dmax|${prescriptionId}|${version}`);
  const m = data?.max;
  if (!m) return null;
  return (
    <div className="mt-2 rounded-md border border-line bg-bg px-3 py-2 text-xs">
      <div className="flex items-baseline justify-between">
        <span className="tracking-wide text-muted">今日 1RM 預測{m.todaySets ? `・已用今天 ${m.todaySets} 組更新` : ""}</span>
        <span className="font-mono text-sm font-semibold tabular-nums">{m.mean} <span className="text-muted">± {m.sd} kg</span></span>
      </div>
      {m.kg !== null && <p className="mt-0.5">建議 {m.reps} 下 @RPE {m.rpe}：<b className="font-mono tabular-nums">{m.kg} kg</b><span className="text-muted">　{m.personal ? "依你的個人 RPE 表" : "資料還少，先用預設表"}・今天 RPE 8 以上的組會即時更新</span></p>}
    </div>
  );
}
