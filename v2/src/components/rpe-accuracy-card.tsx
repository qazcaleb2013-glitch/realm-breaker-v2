"use client";

import { Card } from "@/components/shell";
import { api, useRemote } from "@/lib/client";
import { LIFT_NAME } from "@/lib/attempts";
import { rpeVerdict, type RpeAccuracy } from "@/lib/rpe-accuracy";

/** 教練：學員 RPE 回報跟課表目標差多少（近 4 週）。只是參考，不會自動改重量。 */
export function RpeAccuracyCard({ studentId }: { studentId: string }) {
  const { data } = useRemote(() => api<{ lifts: RpeAccuracy[] }>(`/api/coach/rpe-accuracy?studentId=${studentId}`), `rpeacc|${studentId}`);
  if (!data?.lifts.length) return null;
  return (
    <Card>
      <div className="flex items-baseline justify-between">
        <h2 className="font-bold">RPE 準確度</h2>
        <span className="text-xs text-muted">近 4 週主項・只當參考</span>
      </div>
      <ul className="mt-2 divide-y divide-line text-sm">
        {data.lifts.map((l) => {
          const v = rpeVerdict(l.diff);
          return (
            <li key={l.lift} className="py-2">
              <div className="flex justify-between"><span className="font-medium">{LIFT_NAME[l.lift]}</span><span>排 {l.planned.toFixed(1)} → 報 <b className={v.tone === "ok" ? "" : "text-brand"}>{l.reported.toFixed(1)}</b></span></div>
              <p className="text-xs text-muted">{v.text}（{l.sets} 組）</p>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
