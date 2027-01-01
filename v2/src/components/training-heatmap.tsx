"use client";

import { api, useRemote } from "@/lib/client";
import type { CalDay, TrainingCalendar } from "@/lib/calendar";

/** 混合方向單色階層熱度（不干擾首屏訓練紀錄焦點） */
const SHADE = [
  "bg-[var(--rule)]",
  "bg-[var(--text-primary)]/20",
  "bg-[var(--text-primary)]/42",
  "bg-[var(--text-primary)]/68",
  "bg-[var(--text-primary)]",
];
const WEEKDAYS = ["一", "二", "三", "四", "五", "六", "日"];
const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;

/** 訓練紀錄頁上方：矮版最近 12 週熱力圖（零卡片外框，首屏直接可見訓練紀錄）。 */
export function TrainingHeatmap({ selected, onPick }: { selected: string | null; onPick: (date: string) => void }) {
  const { data } = useRemote(() => api<TrainingCalendar>("/api/student/calendar"), "calendar");
  if (!data) {
    return (
      <div className="border-y border-[var(--rule)] py-3.5">
        <div className="skeleton h-[96px] w-full" />
      </div>
    );
  }
  const weeks: CalDay[][] = [];
  for (let i = 0; i < data.days.length; i += 7) weeks.push(data.days.slice(i, i + 7));
  const sel = data.days.find((d) => d.date === selected);

  return (
    <section className="border-y border-[var(--rule)] py-3">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="rb-kicker">最近 12 週</h2>
        <p className="font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
          {data.streakWeeks >= 2 ? (
            <span className="font-medium text-[var(--text-primary)]">連續 {data.streakWeeks} 週 · </span>
          ) : null}
          共 {data.activeDays} 天 · 每週 {data.perWeek} 天
        </p>
      </div>

      <div className="mt-2.5 flex gap-1.5">
        <div className="grid grid-rows-7 gap-[3px] pr-0.5 font-mono text-[9px] leading-none text-[var(--text-muted)]">
          {WEEKDAYS.map((w, i) => (
            <span key={w} className="flex h-full items-center">
              {i % 2 === 0 ? w : ""}
            </span>
          ))}
        </div>
        <div className="grid flex-1 grid-cols-12 gap-[3px]">
          {weeks.map((w) => (
            <div key={w[0].date} className="grid grid-rows-7 gap-[3px]">
              {w.map((d) => {
                const future = d.date > data.today;
                const isSel = d.date === selected;
                const isToday = d.date === data.today;
                return (
                  <button
                    key={d.date}
                    type="button"
                    disabled={future}
                    onClick={() => onPick(d.date)}
                    aria-label={`${md(d.date)}${d.sets ? `，${d.sets} 組` : "，沒練"}`}
                    className={`h-2.5 rounded-[2px] transition ${future ? "bg-transparent" : SHADE[d.level]} ${
                      isSel ? "ring-2 ring-[var(--text-primary)] ring-offset-1 ring-offset-[var(--bg)]" : ""
                    } ${isToday ? "outline outline-1 outline-[var(--accent)]" : ""}`}
                  />
                );
              })}
            </div>
          ))}
        </div>
      </div>

      <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
        <span className="min-w-0 truncate">
          {sel ? (
            sel.sets ? (
              <>
                <b className="font-mono text-[var(--text-primary)]">{md(sel.date)}</b> · {sel.sets} 組正式組 · 總量{" "}
                {sel.volume.toLocaleString()} kg
              </>
            ) : (
              <>
                <b className="font-mono text-[var(--text-primary)]">{md(sel.date)}</b> · 這天沒練
              </>
            )
          ) : (
            "點一格可跳至該週紀錄"
          )}
        </span>
        <span className="flex shrink-0 items-center gap-1 font-mono text-[10px]">
          <span>少</span>
          {SHADE.map((c) => (
            <i key={c} className={`inline-block h-2 w-2 rounded-[2px] ${c}`} />
          ))}
          <span>多</span>
        </span>
      </div>
    </section>
  );
}
