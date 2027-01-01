"use client";

import { Card } from "@/components/shell";
import { api, useRemote } from "@/lib/client";
import type { AccessoryMove, PatternRow, WeekCompare } from "@/lib/week-compare";

const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
const signed = (n: number) => `${n > 0 ? "+" : ""}${n}`;
const percent = (now: number, prev: number) => (prev > 0 ? `${signed(Math.round(((now - prev) / prev) * 1000) / 10)}%` : "－");

function moveText(m: AccessoryMove): string {
  if (m.trend === "none") return `${m.name}：還沒做過`;
  if (m.trend === "first") return `${m.name}：只練過一週（${m.to} ${m.unit}）`;
  if (m.trend === "same") return `${m.name}：維持 ${m.to} ${m.unit}`;
  return `${m.name}：${m.from} → ${m.to} ${m.unit}`;
}

/** 一類輔助項的結論：有退步就說退步，否則看有沒有比得出來的。 */
function verdict(row: PatternRow): { text: string; tone: string } {
  if (!row.sets) return { text: "這週沒排", tone: row.prevSets ? "text-warn" : "text-muted" };
  const down = row.moves.filter((m) => m.trend === "down").length;
  if (down) return { text: `${down} 個退步`, tone: "text-brand" };
  const up = row.moves.filter((m) => m.trend === "up").length;
  if (up) return { text: up === row.moves.length ? "都進步" : `${up} 個進步，沒有退步`, tone: "text-ok" };
  if (row.moves.some((m) => m.trend === "same")) return { text: "維持", tone: "text-ok" };
  return { text: "還沒得比", tone: "text-muted" };
}

/** 排完課後的對比：總組數、容量比前一週多多少，輔助項推拉和核心有沒有維持或進步。version 改變（存檔後）就重算。 */
export function WeekCompareCard({ studentId, week, version }: { studentId: string; week: string; version: string }) {
  const { data } = useRemote(
    () => api<WeekCompare>(`/api/coach/week-compare?studentId=${studentId}&week=${week}`),
    `week-compare|${studentId}|${week}|${version}`,
  );
  if (!data || data.week !== week || data.status.light === "red") return null;
  const { now, prev, status } = data;
  const missing = [...status.missingDayNos, ...status.emptyDayNos].map((n) => `D${n}`);
  const rows = data.patterns;
  return (
    <Card className="space-y-2 text-sm">
      <h2 className="font-bold">{md(week)} 那週排的課・和前一週比</h2>
      {status.light !== "green" && <p className="text-xs text-warn">這週還沒排完{missing.length ? `（缺 ${missing.join("、")}）` : ""}，數字只算已排的。</p>}
      {prev.sets === 0 ? <p className="text-muted">前一週沒有排課，沒得比。本週 {now.sets} 組、容量約 {now.volumeKg} kg。</p> : (
        <ul className="space-y-0.5 tabular-nums">
          <li>總組數 <b>{now.sets}</b> 組（前一週 {prev.sets}，{signed(now.sets - prev.sets)} 組）</li>
          <li>總容量約 <b>{now.volumeKg}</b> kg（前一週 {prev.volumeKg}，{percent(now.volumeKg, prev.volumeKg)}）</li>
          <li>三大項 {now.mainSets} 組、{now.mainVolumeKg} kg（前一週 {prev.mainSets} 組、{prev.mainVolumeKg} kg，{percent(now.mainVolumeKg, prev.mainVolumeKg)}）</li>
        </ul>
      )}
      {(
        <ul className="divide-y divide-line rounded-lg border border-line">
          {rows.map((r) => {
            const v = verdict(r);
            return (
              <li key={r.pattern} className="px-3 py-1.5">
                <details>
                  <summary className="flex cursor-pointer select-none items-center justify-between gap-2">
                    <span><b>{r.label}</b> {r.sets} 組<span className="text-xs text-muted">（{signed(r.sets - r.prevSets)}）</span></span>
                    <span className={`text-xs ${v.tone}`}>{v.text}</span>
                  </summary>
                  <ul className="mt-1 space-y-0.5 text-xs text-muted">
                    {r.moves.map((m) => <li key={m.name} className={m.trend === "down" ? "text-brand" : ""}>{moveText(m)}</li>)}
                  </ul>
                </details>
              </li>
            );
          })}
        </ul>
      )}
      {data.unknown.length > 0 && <p className="text-xs text-warn">分不出類別：{data.unknown.join("、")}</p>}
      <p className="text-[11px] text-muted">組數和容量是兩週排的課互比。主項用建議重量，輔助項用他實際做過的重量估；自重和沒紀錄的動作不算容量。進退比他最近兩次有練那週的最重一組。</p>
    </Card>
  );
}
