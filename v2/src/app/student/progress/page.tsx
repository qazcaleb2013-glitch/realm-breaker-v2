"use client";

import { useEffect, useState } from "react";
import { InsightsPanel } from "@/components/insights-panel";
import { RecordsPanel } from "@/components/records-panel";
import { Leaderboard } from "@/components/leaderboard";
import { TrainingLoadCard } from "@/components/training-load-card";
import { GoalCard } from "@/components/goal-card";
import { BodyweightCard } from "@/components/bodyweight-card";
import { CompetitionsPanel } from "@/components/competitions-panel";
import { WeightTrend } from "@/components/weight-trend";
import { E1rmCard } from "@/components/e1rm-card";
import { PersonalModelCard } from "@/components/personal-model-card";
import { Card } from "@/components/shell";
import { LEADERBOARD_ENABLED } from "@/lib/features";
import { api } from "@/lib/client";
import type { WeekPoint } from "@/lib/analytics";

export default function Progress() {
  const [weeks, setWeeks] = useState<WeekPoint[] | null>(null);
  useEffect(() => { void api<{ weeks: WeekPoint[] }>("/api/student/progress").then((r) => setWeeks(r.weeks)); }, []);
  if (!weeks) return <p className="py-10 text-center text-muted">讀取中…</p>;
  if (weeks.length === 0) return (
    <div className="space-y-4 pb-6">
      {LEADERBOARD_ENABLED && <Leaderboard />}
      <CompetitionsPanel />
      <BodyweightCard />
      <TrainingLoadCard />
      <GoalCard />
      <WeightTrend />
      <RecordsPanel />
      <InsightsPanel />
      <Card className="text-center text-muted">還沒有正式組紀錄。記錄幾組之後，這裡會出現估計 1RM 曲線。</Card>
    </div>
  );

  return (
    <div className="space-y-4 pb-6">
      {LEADERBOARD_ENABLED && <Leaderboard />}
      <E1rmCard weeks={weeks} />
      <PersonalModelCard />
      <CompetitionsPanel />
      <BodyweightCard />
      <TrainingLoadCard />
      <GoalCard />
      <WeightTrend />
      <RecordsPanel />
      <InsightsPanel />
      <Card>
        <h2 className="font-bold">每週訓練量</h2>
        <table className="mt-2 w-full text-sm">
          <thead className="text-left text-xs text-muted"><tr><th>週</th><th>正式組</th><th className="text-right">噸位 kg</th></tr></thead>
          <tbody>{weeks.map((w) => <tr key={w.week} className="border-t border-line"><td className="py-1">{w.label || "—"}</td><td>{w.workingSets}</td><td className="text-right">{Math.round(w.tonnageKg).toLocaleString()}</td></tr>)}</tbody>
        </table>
      </Card>
    </div>
  );
}
