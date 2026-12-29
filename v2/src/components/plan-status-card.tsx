"use client";

import { useState } from "react";
import { Card } from "@/components/shell";
import { api, useRemote } from "@/lib/client";
import { FATIGUE_LABEL, type FatigueLevel, type TeamFatigue } from "@/lib/fatigue";
import type { PlanLight, StudentPlanStatus } from "@/lib/plan-status";

export interface PlanStatusData { week: string; settling: boolean; students: StudentPlanStatus[]; fatigue: TeamFatigue }

export const LIGHT_DOT: Record<PlanLight, string> = { green: "bg-ok", yellow: "bg-amber-400", red: "bg-brand" };
const LIGHT_NAME: Record<PlanLight, string> = { green: "排好了", yellow: "排了一部分", red: "還沒排" };

/** 排課燈號：平常看本週，週六晚上起看下週；附最近一次結算週的整體疲勞。 */
export function usePlanStatus() {
  const { data, reload } = useRemote(() => api<PlanStatusData>("/api/coach/plan-status"), "plan-status|by-calendar");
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

const LEVEL_TONE: Record<FatigueLevel, string> = { tired: "text-brand", watch: "text-warn", ok: "text-ok", none: "text-muted" };

/** 整體疲勞結算：幾位偏累／留意／正常，偏累和留意的列出原因。週末結算中預設展開。 */
function FatigueSummary({ fatigue, settling }: { fatigue: TeamFatigue; settling: boolean }) {
  const flagged = fatigue.students.filter((s) => s.level === "tired" || s.level === "watch");
  const levels = (["tired", "watch", "ok", "none"] as const).filter((l) => fatigue.counts[l] > 0);
  return (
    <details key={String(settling)} open={settling} className="rounded-lg border border-line px-3 py-2">
      <summary className="cursor-pointer select-none text-sm">
        <b>{settling ? "本週" : "上週"}整體疲勞</b>
        <span className="text-xs text-muted">（{md(fatigue.week)} 起）</span>
        <span className="mt-0.5 block text-xs">
          {levels.map((l) => <span key={l} className={`mr-3 ${LEVEL_TONE[l]}`}>{FATIGUE_LABEL[l]} {fatigue.counts[l]}</span>)}
        </span>
      </summary>
      {flagged.length > 0 ? (
        <ul className="mt-2 space-y-1.5 text-xs">
          {flagged.map((s) => (
            <li key={s.studentId}>
              <b>{s.name}</b> <span className={LEVEL_TONE[s.level]}>{FATIGUE_LABEL[s.level]}</span>
              <span className="block text-muted">{s.reasons.join("；")}</span>
            </li>
          ))}
        </ul>
      ) : <p className="mt-2 text-xs text-muted">沒有人出現疲勞訊號。</p>}
      <p className="mt-2 text-[11px] text-muted">每個人和自己前 4 週比：主項 RPE、總噸位、整堂課感覺、不適回報、恢復數據。一個訊號＝留意，兩個以上＝偏累。只是參考。</p>
    </details>
  );
}

/** 排課燈號：本週（週六晚上起是下週）排好了沒，還沒排的列在最前面，點名字就跳到那位學員那一週。 */
export function PlanStatusCard({ data, onOpen }: { data: PlanStatusData | null; onOpen: (studentId: string, week: string) => void }) {
  const [showDone, setShowDone] = useState(false);
  if (!data) return null;
  const todo = data.students.filter((s) => s.light !== "green");
  const done = data.students.filter((s) => s.light === "green");
  return (
    <Card className="space-y-2">
      <h2 className="font-bold">{data.settling ? "下週" : "本週"}排課狀態<span className="ml-1 text-xs font-normal text-muted">（{md(data.week)} 起）</span></h2>
      {data.settling && <p className="rounded-lg bg-brand-soft px-3 py-2 text-sm font-semibold text-brand">📅 本週結算了{todo.length > 0 ? `，下週還有 ${todo.length} 位要排` : "，下週都排好了"}</p>}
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
                <span className="min-w-0 flex-1 truncate text-xs text-muted">{detail(s)}</span>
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
                    <span className={`h-2 w-2 rounded-full ${LIGHT_DOT.green}`} />{s.name}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <p className="text-[11px] text-muted">平常看本週，週六晚上 8 點起看下週；學員這週練了幾天不影響。綠燈＝天數和最近一週一樣、每天都有動作；黃燈＝還缺幾天或有天沒動作；紅燈＝還沒排。</p>
      <FatigueSummary fatigue={data.fatigue} settling={data.settling} />
    </Card>
  );
}
