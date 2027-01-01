"use client";

import { Card } from "@/components/shell";
import { api, useRemote } from "@/lib/client";
import type { CalDay, TrainingCalendar } from "@/lib/calendar";

const SHADE = ["bg-line/60", "bg-brand/25", "bg-brand/45", "bg-brand/70", "bg-brand"];
const WEEKDAYS = ["一", "二", "三", "四", "五", "六", "日"];
const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;

/** 訓練紀錄頁上方：最近 12 週的訓練日曆。點一天 → 下面跳到那一週。 */
export function TrainingHeatmap({ selected, onPick }: { selected: string | null; onPick: (date: string) => void }) {
  const { data } = useRemote(() => api<TrainingCalendar>("/api/student/calendar"), "calendar");
  if (!data) return <div className="h-[132px] animate-pulse rounded-xl bg-card" />;
  const weeks: CalDay[][] = [];
  for (let i = 0; i < data.days.length; i += 7) weeks.push(data.days.slice(i, i + 7));
  const sel = data.days.find((d) => d.date === selected);
  return (
    <Card className="!px-3 !py-3">
      <div className="flex items-baseline justify-between gap-2 px-1">
        <h2 className="text-sm font-bold">最近 12 週</h2>
        <p className="text-[11px] text-muted">
          {data.streakWeeks >= 2 ? <span className="font-semibold text-ink">連續 {data.streakWeeks} 週有練・</span> : null}
          共 {data.activeDays} 天・每週 {data.perWeek} 天
        </p>
      </div>
      <div className="mt-2 flex gap-1">
        {/* RB-16：格子改成矮長方形，整張圖高度約減半，紀錄不會被擠到首屏外 */}
        <div className="grid grid-rows-7 gap-[3px] pr-0.5 text-[9px] leading-none text-muted">
          {WEEKDAYS.map((w, i) => <span key={w} className="flex h-full items-center">{i % 2 === 0 ? w : ""}</span>)}
        </div>
        <div className="grid flex-1 grid-cols-12 gap-[3px]">
          {weeks.map((w) => (
            <div key={w[0].date} className="grid grid-rows-7 gap-[3px]">
              {w.map((d) => {
                const future = d.date > data.today;
                const isSel = d.date === selected;
                return (
                  <button key={d.date} type="button" disabled={future} onClick={() => onPick(d.date)}
                    aria-label={`${md(d.date)}${d.sets ? `，${d.sets} 組` : "，沒練"}`}
                    className={`h-3 rounded-[2px] ${future ? "bg-transparent" : SHADE[d.level]} ${isSel ? "ring-2 ring-ink ring-offset-1 ring-offset-card" : ""} ${d.date === data.today ? "outline outline-1 outline-brand" : ""}`} />
                );
              })}
            </div>
          ))}
        </div>
      </div>
      <div className="mt-2 flex items-center justify-between gap-2 px-1 text-[11px] text-muted">
        <span>{sel ? (sel.sets ? <><b className="text-ink">{md(sel.date)}</b>　{sel.sets} 組正式組・總量 {sel.volume.toLocaleString()} kg</> : <><b className="text-ink">{md(sel.date)}</b>　這天沒練</>) : "點一格看那天，下面會跳到那一週"}</span>
        <span className="flex shrink-0 items-center gap-0.5">少{SHADE.map((c) => <i key={c} className={`inline-block h-2.5 w-2.5 rounded-[2px] ${c}`} />)}多</span>
      </div>
    </Card>
  );
}
