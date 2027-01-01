"use client";

import { useState } from "react";
import { PageHeader } from "@/components/shell";
import { ImportedHistory } from "@/components/imported-history";
import { ReviewWeek } from "@/components/review-week";
import { TrainingHeatmap } from "@/components/training-heatmap";
import { addDays, todayTaipei, weekStart } from "@/lib/dates";

/** 訓練紀錄：矮版 12 週熱力圖＋清晰週次切換＋零外框細線訓練清單。 */
export default function HistoryPage() {
  // ReviewWeek 顯示「anchor 的前一週」，所以 anchor = 下週一 時顯示本週
  const thisWeek = weekStart(todayTaipei());
  const [back, setBack] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const pick = (date: string) => {
    setPicked(date);
    const diff = Math.round((Date.parse(`${thisWeek}T00:00:00Z`) - Date.parse(`${weekStart(date)}T00:00:00Z`)) / (7 * 86400e3));
    setBack(Math.max(0, diff));
  };
  const shown = addDays(thisWeek, -7 * back);
  const anchor = addDays(shown, 7);
  const end = addDays(shown, 6);
  const fmt = (d: string) => d.slice(5).replace("-", "/");

  return (
    <div className="space-y-3 pb-10">
      <PageHeader kicker="TRAINING LOG" title="訓練紀錄" />

      <TrainingHeatmap selected={picked} onPick={pick} />

      <div className="flex items-center justify-between gap-2 border-b border-[var(--rule)] py-2.5">
        <button
          type="button"
          onClick={() => setBack(back + 1)}
          aria-label="上一週"
          className="rb-touch-btn h-11 w-11 shrink-0"
        >
          <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M15 6l-6 6 6 6" />
          </svg>
        </button>
        <p className="flex-1 text-center font-mono text-[13px] font-medium tabular-nums text-[var(--text-primary)]">
          <span>{back === 0 ? "本週" : back === 1 ? "上週" : `${back} 週前`}</span>
          <span className="mx-2 text-[var(--text-dim)]">·</span>
          <span className="text-[var(--text-secondary)]">
            {fmt(shown)} 至 {fmt(end)}
          </span>
        </p>
        <button
          type="button"
          onClick={() => setBack(Math.max(0, back - 1))}
          disabled={back === 0}
          aria-label="下一週"
          className="rb-touch-btn h-11 w-11 shrink-0 disabled:opacity-30"
        >
          <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M9 6l6 6-6 6" />
          </svg>
        </button>
      </div>

      <ReviewWeek key={anchor} date={anchor} />
      <ImportedHistory base="/api/student/imported-history" />
    </div>
  );
}
