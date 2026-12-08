"use client";

import { Card, Skeleton } from "@/components/shell";
import { api, kg, useRemote } from "@/lib/client";
import type { SubstitutionEntry } from "@/lib/substitutions";

/** 學員沒器材時用替代動作做的課。只是紀錄，不影響原動作的 PR 與走勢。 */
export function SubstitutionsPanel({ studentId }: { studentId: string }) {
  const { data, error } = useRemote(() => api<{ entries: SubstitutionEntry[] }>(`/api/coach/substitutions?studentId=${studentId}`), `subs|${studentId}`);
  if (!data) return (error ? <Card className="text-sm text-muted">{error}</Card> : <Skeleton rows={1} />);
  return (
    <Card>
      <h2 className="font-bold">替代動作紀錄</h2>
      <p className="text-xs text-muted">學員沒器材時改做的動作。這些組不計入原動作的 PR、走勢與「上次做的」。</p>
      {data.entries.length === 0 ? (
        <p className="mt-2 text-sm text-muted">最近沒有用替代動作。</p>
      ) : (
        <ul className="mt-2 divide-y divide-line text-sm">
          {data.entries.map((e, i) => (
            <li key={i} className="py-2">
              <p><span className="text-muted">{e.label}　</span>{e.original} → <b>{e.substitute}</b></p>
              <p className="text-xs text-muted">{e.sets} 組{e.top ? `，最重 ${kg(e.top.loadKg)} kg × ${e.top.reps}` : ""}</p>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
