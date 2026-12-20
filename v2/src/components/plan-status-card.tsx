"use client";

import { useState } from "react";
import { Card } from "@/components/shell";
import { api, useRemote } from "@/lib/client";
import type { PlanLight, StudentPlanStatus } from "@/lib/plan-status";

export interface PlanStatusData { students: StudentPlanStatus[] }

export const LIGHT_DOT: Record<PlanLight, string> = { green: "bg-ok", yellow: "bg-amber-400", red: "bg-brand" };
const LIGHT_NAME: Record<PlanLight, string> = { green: "排好了", yellow: "排了一部分", red: "還沒排" };

/** 每位學員「他的下一週」（最後實際練的那週的下一週）的排課燈號。 */
export function usePlanStatus() {
  const { data, reload } = useRemote(() => api<PlanStatusData>("/api/coach/plan-status"), "plan-status|next-by-training");
  return { data, reload };
}

const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;

/** 「缺 D3、D4」「D2 還沒排動作」「還沒排」 */
function detail(s: StudentPlanStatus): string {
  if (s.light === "red") return s.expected ? `還沒排（之前每週 ${s.expected} 天）` : "還沒排";
  const parts: string[] = [];
  if (s.missingDayNos.length) parts.push(`缺 ${s.missingDayNos.map((n) => `D${n}`).join("、")}`);
  if (s.emptyDayNos.length) parts.push(`${s.emptyDayNos.map((n) => `D${n}`).join("、")} 還沒排動作`);
  if (s.light === "green") return `${s.planned} 天都排好了`;
  return parts.join("・");
}

/** 排課燈號：每位學員的下一週（最後練的那週的下一週）排好了沒，還沒排的列在最前面，點名字就跳到那位學員那一週。 */
export function PlanStatusCard({ data, onOpen }: { data: PlanStatusData | null; onOpen: (studentId: string, week: string) => void }) {
  const [showDone, setShowDone] = useState(false);
  if (!data) return null;
  const todo = data.students.filter((s) => s.light !== "green");
  const done = data.students.filter((s) => s.light === "green");
  return (
    <Card className="space-y-2">
      <h2 className="font-bold">下一週排課狀態</h2>
      <p className="text-sm">
        <span className="font-semibold text-ok">{done.length} 位排好</span>
        {todo.length > 0 && <>　<span className="font-semibold text-brand">{todo.length} 位還沒排好</span></>}
      </p>
      {todo.length > 0 ? (
        <ul className="divide-y divide-line rounded-lg border border-line">
          {todo.map((s) => (
            <li key={s.studentId}>
              <button type="button" onClick={() => onOpen(s.studentId, s.week)} className="flex w-full items-center gap-2 px-3 py-2 text-left">
                <span aria-label={LIGHT_NAME[s.light]} className={`h-2.5 w-2.5 shrink-0 rounded-full ${LIGHT_DOT[s.light]}`} />
                <span className="shrink-0 font-semibold">{s.name}</span>
                <span className="min-w-0 flex-1 truncate text-xs text-muted">{md(s.week)} 起・{detail(s)}</span>
                <span className="shrink-0 text-xs text-brand">去排 ›</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-ok">全部都排好了 ✓</p>
      )}
      {done.length > 0 && (
        <div>
          <button type="button" onClick={() => setShowDone((v) => !v)} className="text-xs text-muted">{showDone ? "▾ 收起排好的" : `▸ 看排好的 ${done.length} 位`}</button>
          {showDone && (
            <ul className="mt-1 flex flex-wrap gap-1.5">
              {done.map((s) => (
                <li key={s.studentId}>
                  <button type="button" onClick={() => onOpen(s.studentId, s.week)} className="flex items-center gap-1.5 rounded-full border border-line px-2.5 py-1 text-xs">
                    <span className={`h-2 w-2 rounded-full ${LIGHT_DOT.green}`} />{s.name}・{md(s.week)} 起
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <p className="text-[11px] text-muted">「下一週」＝每位學員最後實際練的那週的下一週，不看日曆。綠燈＝天數和最近一週一樣、每天都有動作；黃燈＝還缺幾天或有天沒動作；紅燈＝還沒排。</p>
    </Card>
  );
}
