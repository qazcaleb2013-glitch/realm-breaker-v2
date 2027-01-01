"use client";

import { useState } from "react";
import { ImportedHistory } from "@/components/imported-history";
import { PageHeader } from "@/components/shell";
import { ReviewWeek } from "@/components/review-week";
import { TrainingHeatmap } from "@/components/training-heatmap";
import { addDays, todayTaipei, weekStart } from "@/lib/dates";

/** 訓練紀錄：一週一頁，往前翻看過去每一天的課表與自己的記錄。 */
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
    <div className="space-y-3 pb-6">
      <PageHeader kicker="TRAINING LOG" title="訓練紀錄" />
      <TrainingHeatmap selected={picked} onPick={pick} />
      <div className="flex items-center gap-2">
        <button type="button" onClick={() => setBack(back + 1)} aria-label="上一週"
          className="flex h-11 w-11 items-center justify-center rounded-full border border-line bg-card text-lg">‹</button>
        <p className="flex-1 text-center text-sm font-medium">
          {back === 0 ? "本週" : back === 1 ? "上週" : `${back} 週前`}<span className="ml-2 text-muted">{fmt(shown)} 至 {fmt(end)}</span>
        </p>
        <button type="button" onClick={() => setBack(Math.max(0, back - 1))} disabled={back === 0} aria-label="下一週"
          className="flex h-11 w-11 items-center justify-center rounded-full border border-line bg-card text-lg disabled:opacity-30">›</button>
      </div>
      <ReviewWeek key={anchor} date={anchor} />
      <ImportedHistory base="/api/student/imported-history" />
    </div>
  );
}
