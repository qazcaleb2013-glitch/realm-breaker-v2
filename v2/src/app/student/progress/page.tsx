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
import { RpeTableCard } from "@/components/rpe-table-card";
import { FitnessFatigueCard, RecoveryPerformanceCard, SelfCompareCard, useScience } from "@/components/science-cards";
import { RecoveryCapacityCard } from "@/components/recovery-capacity-card";
import { Card, Section, Skeleton } from "@/components/shell";
import { LEADERBOARD_ENABLED } from "@/lib/features";
import { api } from "@/lib/client";
import type { WeekPoint } from "@/lib/analytics";

/** 進度：摘要（跟自己比、估計 1RM）在上面，其他依主題收在可展開的區塊裡。 */
export default function Progress() {
  const [weeks, setWeeks] = useState<WeekPoint[] | null>(null);
  useEffect(() => { void api<{ weeks: WeekPoint[] }>("/api/student/progress").then((r) => setWeeks(r.weeks)); }, []);
  const { data: sci } = useScience();
  if (!weeks) return <Skeleton />;
  const hasMeet = !!sci?.ff.meet;

  return (
    <div className="space-y-4 pb-6">
      <h1 className="text-xl font-bold">進度</h1>
      {LEADERBOARD_ENABLED && <Leaderboard />}
      {sci ? <SelfCompareCard data={sci.self} /> : <Skeleton rows={1} />}
      {weeks.length > 0 ? <E1rmCard weeks={weeks} /> : <Card className="text-center text-muted">還沒有正式組紀錄。記錄幾組之後，這裡會出現估計 1RM 曲線。</Card>}

      <Section title="比賽與狀態" hint={hasMeet ? `比賽倒數 ${sci!.ff.meet!.daysLeft} 天` : "體能－疲勞模型"} defaultOpen={hasMeet}>
        <CompetitionsPanel />
        {sci && <FitnessFatigueCard data={sci.ff} />}
      </Section>

      <Section title="訓練分析" hint="個人 RPE 表、今日 1RM、負荷">
        <RpeTableCard />
        <PersonalModelCard />
        <TrainingLoadCard />
        {weeks.length > 0 && (
          <Card>
            <h2 className="font-bold">每週訓練量</h2>
            <table className="mt-2 w-full text-sm tabular-nums">
              <thead className="text-left text-xs text-muted"><tr><th>週</th><th>正式組</th><th className="text-right">噸位 kg</th></tr></thead>
              <tbody>{weeks.map((w) => <tr key={w.week} className="border-t border-line"><td className="py-1">{w.label || "—"}</td><td>{w.workingSets}</td><td className="text-right">{Math.round(w.tonnageKg).toLocaleString()}</td></tr>)}</tbody>
            </table>
          </Card>
        )}
      </Section>

      <Section title="身體與恢復" hint="恢復力四要素、睡眠壓力 vs 表現、體重">
        <RecoveryCapacityCard />
        {sci && <RecoveryPerformanceCard data={sci.recovery} />}
        <InsightsPanel />
        <BodyweightCard />
        <GoalCard />
        <WeightTrend />
      </Section>

      <Section title="最佳紀錄" hint="PR／1–10RM">
        <RecordsPanel />
      </Section>
    </div>
  );
}
