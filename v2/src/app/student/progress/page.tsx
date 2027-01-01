"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { BodyweightCard } from "@/components/bodyweight-card";
import { CompetitionsPanel } from "@/components/competitions-panel";
import { E1rmCard, E1rmEmptyCard, WeeklyVolumeCard } from "@/components/e1rm-card";
import { GoalCard } from "@/components/goal-card";
import { HistoryInsights } from "@/components/history-insights";
import { InsightsPanel } from "@/components/insights-panel";
import { Leaderboard } from "@/components/leaderboard";
import { PersonalModelCard } from "@/components/personal-model-card";
import { RecordsPanel } from "@/components/records-panel";
import { RpeTableCard } from "@/components/rpe-table-card";
import { FitnessFatigueCard, RecoveryPerformanceCard, SelfCompareCard, useScience } from "@/components/science-cards";
import { PageHeader, Section, Skeleton } from "@/components/shell";
import { TrainingLoadCard } from "@/components/training-load-card";
import { WeightTrend } from "@/components/weight-trend";
import { liftOf, type Lift, type WeekPoint } from "@/lib/analytics";
import { api } from "@/lib/client";
import { LEADERBOARD_ENABLED } from "@/lib/features";

const LIFTS: [Lift, string][] = [
  ["squat", "深蹲"],
  ["bench", "臥推"],
  ["deadlift", "硬舉"],
];
const FOCUS_KEY = "sl2_progress_lift";
const FOCUS_EVENT = "sl2-progress-lift";

function readFocus(): Lift {
  try {
    const v = window.localStorage.getItem(FOCUS_KEY);
    return LIFTS.some(([f]) => f === v) ? (v as Lift) : "squat";
  } catch {
    return "squat";
  }
}
function subscribeFocus(cb: () => void) {
  window.addEventListener(FOCUS_EVENT, cb);
  return () => window.removeEventListener(FOCUS_EVENT, cb);
}
function setFocus(f: Lift) {
  try {
    window.localStorage.setItem(FOCUS_KEY, f);
  } catch {
    /* 無法儲存就只套用這次 */
  }
  window.dispatchEvent(new Event(FOCUS_EVENT));
}

/** 單一頂部三項底線切換列（固定於頂欄下方，44px 觸控高）。 */
function LiftTabBar({ value }: { value: Lift }) {
  return (
    <div className="sticky rb-sticky-below-top z-10 -mx-5 border-b border-[var(--rule)] bg-[var(--bg)] px-5">
      <div className="flex items-center gap-6" role="tablist" aria-label="篩選主項">
        {LIFTS.map(([f, label]) => {
          const active = value === f;
          return (
            <button
              key={f}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setFocus(f)}
              className={`relative flex min-h-[44px] items-center px-0.5 text-[14px] transition ${
                active
                  ? "font-semibold text-[var(--text-primary)]"
                  : "font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              <span>{label}</span>
              {active && (
                <span className="absolute inset-x-0 bottom-0 h-[2px] bg-[var(--text-primary)]" aria-hidden="true" />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * 學員力量趨勢與進度頁（RB-16 混合方向）：
 * - 單一頂部三項底線切換、46px 輕量 Hero e1RM 大字、黑白折線圖＋橘點、三項總覽細線清單；
 * - 無紀錄時保留優雅空狀態並連動手動 PR 輸入。
 */
export default function Progress() {
  const [weeks, setWeeks] = useState<WeekPoint[] | null>(null);
  const [recordsOpen, setRecordsOpen] = useState(false);
  const [manualPrSeq, setManualPrSeq] = useState(0);

  useEffect(() => {
    void api<{ weeks: WeekPoint[] }>("/api/student/progress").then((r) => setWeeks(r.weeks));
  }, []);

  const { data: sci } = useScience();
  const focus = useSyncExternalStore(subscribeFocus, readFocus, () => "squat" as Lift);

  const recentPrLifts = useMemo(() => {
    const out = new Set<Lift>();
    for (const p of sci?.self.recentPrs ?? []) {
      const l = liftOf(p.exercise);
      if (l) out.add(l);
    }
    return out;
  }, [sci]);

  if (!weeks) return <Skeleton />;

  const hasE1rmData = weeks.some((w) => w.squat !== null || w.bench !== null || w.deadlift !== null);
  const hasMeet = Boolean(sci?.ff.meet);
  const streakWeeks = sci?.self.streakWeeks ?? 0;
  const sessions30 = sci?.self.sessions30 ?? 0;

  const openManualPr = () => {
    setRecordsOpen(true);
    setManualPrSeq((n) => n + 1);
    setTimeout(() => {
      document.getElementById("student-records-section")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 60);
  };

  return (
    <div className="space-y-4 pb-10">
      <PageHeader
        kicker="PROGRESS · E1RM"
        title="力量趨勢"
        right={
          <span className="font-mono text-xs tabular-nums text-[var(--text-muted)]">
            {streakWeeks > 0 || sessions30 > 0 ? `連續 ${streakWeeks} 週 · ${sessions30} 堂` : "尚無訓練週次"}
          </span>
        }
      />

      {/* 單一頂部三項底線切換 */}
      <LiftTabBar value={focus} />

      {LEADERBOARD_ENABLED && <Leaderboard />}

      {/* Hero e1RM 大字＋極簡折線圖＋三項總覽細線清單，或空狀態 */}
      {hasE1rmData ? (
        <>
          <E1rmCard
            weeks={weeks}
            lift={focus}
            recentPrLifts={recentPrLifts}
            onSelectLift={(l) => setFocus(l)}
          />
          <WeeklyVolumeCard weeks={weeks} />
        </>
      ) : (
        <E1rmEmptyCard onManualPr={openManualPr} />
      )}

      {/* 可展開進階分析區塊 */}
      <div className="space-y-3 pt-2">
        <Section
          title="比賽倒數與體能模型"
          hint={
            hasMeet
              ? `${sci!.ff.meet!.name.replace(/^20\d{2}\s*/, "").replace(/健力錦標賽$|健力賽$|錦標賽$|邀請賽$/, "").trim().slice(0, 6)} ${sci!.ff.meet!.daysLeft} 天`
              : "體能與疲勞模型"
          }
          defaultOpen={false}
        >
          <CompetitionsPanel />
          {sci && <FitnessFatigueCard data={sci.ff} />}
        </Section>

        <div id="student-records-section" className="scroll-mt-20">
          <Section
            key={`rec-sec-${recordsOpen ? "open" : "closed"}-${manualPrSeq}`}
            title="最佳紀錄（PR 與 1 至 10RM）"
            hint="自動統計與手動 PR 基準"
            defaultOpen={recordsOpen}
          >
            <RecordsPanel key={`rec-panel-${manualPrSeq}`} startAdding={manualPrSeq > 0} />
            {hasE1rmData && <HistoryInsights lift={focus} hideChart />}
          </Section>
        </div>

        <Section title="訓練分析" hint="跟過去比較、個人 RPE 表與負荷">
          {sci && <SelfCompareCard data={sci.self} lift={focus} />}
          <RpeTableCard lift={focus} />
          <PersonalModelCard lift={focus} />
          <TrainingLoadCard />
        </Section>

        <Section title="身體與恢復" hint="睡眠壓力對表現、體重與目標">
          {sci && <RecoveryPerformanceCard data={sci.recovery} />}
          <InsightsPanel />
          <BodyweightCard />
          <GoalCard />
          <WeightTrend />
        </Section>
      </div>
    </div>
  );
}
