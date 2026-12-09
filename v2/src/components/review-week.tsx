"use client";

import { Card, Skeleton } from "@/components/shell";
import { api, kg, useRemote } from "@/lib/client";
import { pastSetLabel, targetLabel } from "@/lib/effort";
import type { ReviewDay } from "@/lib/last-time";

/** 某一週（date 所在週的前一週）的課表與自己的記錄，唯讀。 */
export function ReviewWeek({ date }: { date: string }) {
  const { data, error } = useRemote(() => api<{ weekStart: string; days: ReviewDay[] }>(`/api/student/review?date=${date}`), `review|${date}`);
  if (!data) return (error ? <p className="py-4 text-center text-sm text-muted">{error}</p> : <Skeleton rows={2} />);
  if (data.days.length === 0) return <Card className="mt-2 text-sm text-muted">這一週沒有課表。</Card>;
  return (
    <div className="mt-2 space-y-3">
      {data.days.map((d) => (
        <Card key={d.date}>
          <p className="text-sm font-bold">{d.label}　<span className="font-normal text-muted">{d.title}</span></p>
          <ul className="mt-2 space-y-2.5">
            {d.items.map((it) => (
              <li key={it.exercise} className="text-sm">
                <p><b className={it.isMain ? "text-brand" : ""}>{it.exercise}</b>
                  <span className="ml-2 text-xs text-muted">{it.sets}×{it.reps}　{targetLabel(it.effort, it.targetRpe, it.targetRir)}{it.loadMaxKg > it.loadMinKg ? `　區間 ${kg(it.loadMinKg)}–${kg(it.loadMaxKg)} kg` : ""}</span></p>
                <p className="mt-0.5 flex flex-wrap gap-x-3 text-xs leading-relaxed">
                  {it.logged.length ? it.logged.map((x, i) => <span key={i} className="whitespace-nowrap">{x.isWorking ? "" : "熱身 "}{pastSetLabel(it.effort, x)}</span>) : <span className="text-muted">沒有記錄</span>}
                </p>
              </li>
            ))}
          </ul>
          {d.note && <p className="mt-2 rounded-lg bg-bg px-3 py-2 text-xs"><b>訓練筆記　</b>{d.note}</p>}
        </Card>
      ))}
    </div>
  );
}

