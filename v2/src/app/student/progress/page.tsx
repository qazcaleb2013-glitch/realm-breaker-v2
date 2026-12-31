"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { BodyweightCard } from "@/components/bodyweight-card";
import { CompetitionsPanel } from "@/components/competitions-panel";
import { E1rmCard, E1rmEmptyCard, WeeklyVolumeCard } from "@/components/e1rm-card";
import { FlagBadge } from "@/components/flag-badge";
import { GoalCard } from "@/components/goal-card";
import { HistoryInsights } from "@/components/history-insights";
import { InsightsPanel } from "@/components/insights-panel";
import { Leaderboard } from "@/components/leaderboard";
import { PersonalModelCard } from "@/components/personal-model-card";
import { RecordsPanel } from "@/components/records-panel";
import { RpeTableCard } from "@/components/rpe-table-card";
import { FitnessFatigueCard, RecoveryPerformanceCard, SelfCompareCard, useScience } from "@/components/science-cards";
import { Section, Skeleton } from "@/components/shell";
import { TrainingLoadCard } from "@/components/training-load-card";
import { WeightTrend } from "@/components/weight-trend";
import { liftOf, type Lift, type WeekPoint } from "@/lib/analytics";
import { api } from "@/lib/client";
import { LEADERBOARD_ENABLED } from "@/lib/features";

type Focus = "all" | Lift;
const FOCUS: [Focus, string][] = [
  ["all", "全部"],
  ["squat", "深蹲"],
  ["bench", "臥推"],
  ["deadlift", "硬舉"],
];
const FOCUS_KEY = "sl2_progress_lift";
const FOCUS_EVENT = "sl2-progress-lift";

function readFocus(): Focus {
  try {
    const v = window.localStorage.getItem(FOCUS_KEY);
    return FOCUS.some(([f]) => f === v) ? (v as Focus) : "all";
  } catch {
    return "all";
  }
}
function subscribeFocus(cb: () => void) {
  window.addEventListener(FOCUS_EVENT, cb);
  return () => window.removeEventListener(FOCUS_EVENT, cb);
}
function setFocus(f: Focus) {
  try {
    window.localStorage.setItem(FOCUS_KEY, f);
  } catch {
    /* 無法儲存就只套用這次 */
  }
  window.dispatchEvent(new Event(FOCUS_EVENT));
}

/** 頂部唯一全域項目篩選列（固定於頂欄下方 rb-sticky-below-top）。 */
function FocusBar({ value }: { value: Focus }) {
  return (
    <div className="sticky rb-sticky-below-top z-10 -mx-4 bg-bg/95 px-4 py-1.5 backdrop-blur">
      <div className="grid grid-cols-4 gap-1 rounded-xl border border-line bg-card p-1 text-xs" role="radiogroup" aria-label="篩選主項">
        {FOCUS.map(([f, l]) => (
          <button
            key={f}
            type="button"
            role="radio"
            aria-checked={value === f}
            onClick={() => setFocus(f)}
            className={`h-8 rounded-lg font-extrabold transition ${
              value === f ? "btn-primary" : "text-muted hover:text-ink"
            }`}
          >
            {l}
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * 學員進度與 PR 頁面（對照 mockup 06-student-progress.html 與 15-empty-states.html）：
 * - 全頁保留唯一一組頂部項目篩選器，合併重複的估計 1RM 圖表；
 * - 尚無正式組 e1RM 紀錄時呈現空狀態引導卡片，並直接連動至 PR 基準手動輸入。
 */
export default function Progress() {
  const [weeks, setWeeks] = useState<WeekPoint[] | null>(null);
  const [recordsOpen, setRecordsOpen] = useState(false);
  const [manualPrSeq, setManualPrSeq] = useState(0);

  useEffect(() => {
    void api<{ weeks: WeekPoint[] }>("/api/student/progress").then((r) => setWeeks(r.weeks));
  }, []);

  const { data: sci } = useScience();
  const focus = useSyncExternalStore(subscribeFocus, readFocus, () => "all" as Focus);
  const lift: Lift | undefined = focus === "all" ? undefined : focus;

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
    <div className="space-y-3 pb-6">
      {/* 標題與連續訓練徽章 */}
      <div className="flex items-end justify-between gap-2 pt-1">
        <div>
          <p className="rb-kicker">PROGRESS</p>
          <h1 className="text-xl font-extrabold leading-tight">進度與 PR</h1>
        </div>
        {streakWeeks > 0 || sessions30 > 0 ? (
          <FlagBadge
            tone="green"
            label={`連續 ${streakWeeks} 週・${sessions30} 堂`}
            className="px-2.5 py-1 text-xs"
          />
        ) : (
          <FlagBadge tone="none" label="尚無訓練週次" className="px-2.5 py-1 text-xs" />
        )}
      </div>

      {/* 唯一全域項目切換 */}
      <FocusBar value={focus} />

      {LEADERBOARD_ENABLED && <Leaderboard />}

      {/* 整合版估計 1RM 曲線＋三項總覽磚，或空狀態引導卡片 */}
      {hasE1rmData ? (
        <>
          <E1rmCard
            weeks={weeks}
            lift={lift}
            recentPrLifts={recentPrLifts}
            onSelectLift={(l) => setFocus(l)}
          />
          <WeeklyVolumeCard weeks={weeks} />
        </>
      ) : (
        <E1rmEmptyCard onManualPr={openManualPr} />
      )}

      {/* 可展開進階區塊 */}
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
          {hasE1rmData && <HistoryInsights lift={lift} hideChart />}
        </Section>
      </div>

      <Section title="訓練分析" hint="跟過去比較、個人 RPE 表與負荷">
        {sci && <SelfCompareCard data={sci.self} lift={lift} />}
        <RpeTableCard lift={lift} />
        <PersonalModelCard lift={lift} />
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
  );
}
