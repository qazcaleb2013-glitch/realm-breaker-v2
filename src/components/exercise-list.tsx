"use client";

import { useState, type ReactNode } from "react";
import { exerciseDone } from "@/components/exercise-deck";
import { formatLastSession } from "@/components/lift-card";
import { TIER_LABEL, tierOf } from "@/lib/exercise-tier";
import { formatKg } from "@/lib/labels";
import type { LiftView } from "@/lib/session-view";

function resultText(lift: LiftView): string {
  const working = lift.sets.filter((set) => set.isWorkingSet);
  if (working.length === 0) return "";
  return formatLastSession(working.map((set) => ({ loadKg: set.loadKg, reps: set.reps, rpe: set.rpe })));
}

function planText(lift: LiftView): string {
  const p = lift.prescription;
  const sets = p.volumeMode === "capacity" && p.maxExtraSets > 0 ? `${p.defaultSets}–${p.defaultSets + p.maxExtraSets}` : `${p.defaultSets}`;
  return `${sets}×${p.reps} · RPE ${formatKg(p.targetRpe)}`;
}

/**
 * 一天的動作清單：同時只展開一個動作。
 * 做完一個動作會自動收起並展開下一個；點任何一行可以重新打開。
 * readOnly（過去的天）：全部收成一行，只看結果。
 */
export function ExerciseList({
  lifts,
  summary,
  renderLift,
  readOnly = false,
}: {
  lifts: LiftView[];
  summary: ReactNode;
  renderLift: (lift: LiftView, active: boolean) => ReactNode;
  readOnly?: boolean;
}) {
  const [picked, setPicked] = useState<{ id: string; wasDone: boolean } | null>(null);
  const firstOpen = lifts.find((lift) => !exerciseDone(lift))?.prescription.id ?? null;
  const pickedLift = picked ? lifts.find((lift) => lift.prescription.id === picked.id) : undefined;
  // 預設展開第一個還沒做完的；自己點開的動作做完就讓位給下一個（原本就做完的，維持開著讓你修改）
  let openId: string | null = null;
  if (!readOnly) {
    openId = firstOpen;
    if (picked && pickedLift && (picked.wasDone || !exerciseDone(pickedLift))) openId = picked.id;
  }

  return (
    <section aria-label="動作" className="grid min-w-0 gap-2">
      {lifts.map((lift) => {
        const id = lift.prescription.id;
        const tier = tierOf(lift.prescription);
        if (id === openId) {
          return (
            <div key={id} aria-current="step">
              {renderLift(lift, true)}
            </div>
          );
        }
        const done = exerciseDone(lift);
        const suggestion =
          lift.prescription.loadRangeMaxKg > 0
            ? `建議 ${formatKg(lift.prescription.loadRangeMinKg)}–${formatKg(lift.prescription.loadRangeMaxKg)}`
            : lift.lastSession
              ? `上次 ${formatLastSession(lift.lastSession.sets)}`
              : "";
        return (
          <button
            key={id}
            type="button"
            disabled={readOnly}
            onClick={() => setPicked({ id, wasDone: done })}
            className={`glass-card rb-tier-${tier} flex min-h-14 items-center gap-3 px-4 py-2.5 text-left`}
          >
            <span
              aria-hidden="true"
              className={`flex size-6 shrink-0 items-center justify-center rounded-full ${
                done ? "bg-[#15222f] text-done" : "border border-[#3a3a40]"
              }`}
            >
              {done ? (
                <svg viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M5 12.5l4.5 4.5L19 7" />
                </svg>
              ) : null}
            </span>
            <span className="grid min-w-0 flex-1 gap-0.5">
              <span className={`truncate text-[15px] ${done ? "text-foreground/80" : "font-medium"}`}>
                {lift.prescription.exercise}
                <span className="ml-2 text-[11px] text-muted-foreground">{TIER_LABEL[tier]}</span>
              </span>
              {!done && suggestion ? <span className="rb-num truncate text-[12px] text-muted-foreground">{suggestion}</span> : null}
            </span>
            <span className="rb-num shrink-0 text-right text-[12px] text-muted-foreground">
              {done ? resultText(lift) : planText(lift)}
            </span>
          </button>
        );
      })}
      {summary}
    </section>
  );
}
