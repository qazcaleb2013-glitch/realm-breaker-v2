"use client";

import { formatKg } from "@/lib/labels";
import type { LiftView } from "@/lib/session-view";
import { summarizeToday } from "@/lib/today-summary";

function summaryOf(lifts: LiftView[]) {
  return summarizeToday(
    lifts.map((lift) => ({
      prescription: {
        exercise: lift.prescription.exercise,
        isMainLift: lift.prescription.isMainLift,
        defaultSets: lift.prescription.defaultSets,
      },
      sets: lift.sets,
      acceptedEarlyStop: lift.acceptedEarlyStop,
    })),
  );
}

function formatVolume(kg: number): string {
  return kg.toLocaleString("zh-TW", { maximumFractionDigits: 1 });
}

export function TodayProgress({ lifts }: { lifts: LiftView[] }) {
  const summary = summaryOf(lifts);
  return (
    <section aria-label="今日進度" className="glass-card px-5 py-4">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-base font-semibold">今日進度</h2>
        <p className="text-sm tabular-nums text-muted-foreground">
          {summary.exercisesDone}/{summary.exercisesTotal} 個動作
        </p>
      </div>
      <div
        className="mt-3 h-2 overflow-hidden rounded-full bg-white/10"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={summary.percent}
        aria-label="今日正式組進度"
      >
        <div className="h-full rounded-full bg-brand" style={{ width: `${summary.percent}%` }} />
      </div>
      <p className="mt-2 text-sm text-muted-foreground">
        正式組 {summary.workingDone}/{summary.workingTarget}
        {summary.allComplete ? " · 最低組數都記完了" : ""}
      </p>
    </section>
  );
}

export function TodaySummary({ lifts }: { lifts: LiftView[] }) {
  const summary = summaryOf(lifts);
  const top = summary.e1rms[0];
  return (
    <section aria-label="今日總結" className="glass-card px-4 py-4">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-[24px] leading-tight font-semibold">今日總結</h2>
        {summary.allComplete ? (
          <span className="text-sm font-medium text-brand">最低組數已完成</span>
        ) : null}
      </div>
      {summary.loggedSets === 0 ? (
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          記完組數後，這裡會顯示今天的訓練量、平均 RPE 和主項 e1RM。
        </p>
      ) : (
        <>
          <dl className="mt-4 grid grid-cols-2 gap-3">
            <Stat label="訓練量" value={formatVolume(summary.volumeKg)} unit="kg" hint="正式組重量 × 次數" />
            <Stat
              label="完成組數"
              value={String(summary.loggedSets)}
              unit="組"
              hint={
                summary.warmupSets > 0
                  ? `正式 ${summary.workingDone} · 熱身 ${summary.warmupSets}`
                  : `正式組 ${summary.workingDone}`
              }
            />
            <Stat
              label="平均 RPE"
              value={summary.avgRpe == null ? "—" : formatKg(summary.avgRpe)}
              hint="正式組"
            />
            <Stat
              label="主項 e1RM"
              value={top ? formatKg(top.kg) : "—"}
              unit={top ? "kg" : undefined}
              hint={top ? top.exercise : "這一堂還沒有能估算的正式組"}
            />
          </dl>
          {summary.e1rms.length > 1 ? (
            <ul className="mt-3 grid gap-1.5">
              {summary.e1rms.map((item) => (
                <li key={item.exercise} className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="text-muted-foreground">{item.exercise}</span>
                  <span className="tabular-nums">{formatKg(item.kg)} kg</span>
                </li>
              ))}
            </ul>
          ) : null}
        </>
      )}
    </section>
  );
}

function Stat({
  label,
  value,
  unit,
  hint,
}: {
  label: string;
  value: string;
  unit?: string;
  hint: string;
}) {
  return (
    <div className="rounded-xl bg-white/[0.04] px-3 py-3 ring-1 ring-white/10">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="rb-num mt-1 text-[24px] font-semibold tracking-tight">
        {value}
        {unit ? <span className="ml-1 text-sm font-medium text-muted-foreground">{unit}</span> : null}
      </dd>
      <p className="mt-1 text-xs leading-5 text-muted-foreground">{hint}</p>
    </div>
  );
}
