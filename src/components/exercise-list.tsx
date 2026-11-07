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
  const [picked, setPicked] = useState<{ id: string; wasDone: boolean; closed?: boolean } | null>(null);
  const firstOpen = lifts.find((lift) => !exerciseDone(lift))?.prescription.id ?? null;
  const pickedLift = picked ? lifts.find((lift) => lift.prescription.id === picked.id) : undefined;
  // 預設展開第一個還沒做完的；自己點開的動作做完就讓位給下一個（原本就做完的，維持開著讓你修改）
  let openId: string | null = null;
  if (!readOnly) {
    openId = firstOpen;
    if (picked?.closed) openId = null; // 使用者自己收合的，不要自動又打開
    else if (picked && pickedLift && (picked.wasDone || !exerciseDone(pickedLift))) openId = picked.id;
  }

  return (
    <section aria-label="動作" className="grid min-w-0 gap-2.5">
      {lifts.map((lift) => {
        const id = lift.prescription.id;
        const tier = tierOf(lift.prescription);
        const open = id === openId;
        const done = exerciseDone(lift);
        const suggestion =
          lift.prescription.loadRangeMaxKg > 0
            ? `建議 ${formatKg(lift.prescription.loadRangeMinKg)}–${formatKg(lift.prescription.loadRangeMaxKg)}`
            : lift.lastSession
              ? `上次 ${formatLastSession(lift.lastSession.sets)}`
              : "";
        // 一個動作一張卡：標題列點一下收合／展開，展開的內容也在同一張卡裡。
        return (
          <section
            key={id}
            aria-current={open ? "step" : undefined}
            className={`glass-card rb-tier-${tier} ${open ? "rb-card-now" : ""} min-w-0 overflow-hidden`}
          >
            <button
              type="button"
              disabled={readOnly}
              aria-expanded={open}
              onClick={() => {
                if (open) setPicked({ id, wasDone: done, closed: true });
                else setPicked({ id, wasDone: done });
              }}
              className="flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left"
            >
              <span
                aria-hidden="true"
                className={`flex size-7 shrink-0 items-center justify-center rounded-full ${
                  done ? "bg-[#15222f] text-done" : "border border-[#3a3a40]"
                }`}
              >
                {done ? (
                  <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M5 12.5l4.5 4.5L19 7" />
                  </svg>
                ) : null}
              </span>
              <span className="grid min-w-0 flex-1 gap-1">
                <span className={`break-words text-[17px] leading-snug ${done ? "text-foreground/80" : "font-semibold"}`}>
                  {lift.prescription.exercise}
                </span>
                <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[14px] text-muted-foreground">
                  <span className="rounded-md bg-black/30 px-1.5 py-0.5 text-[12px]">{TIER_LABEL[tier]}</span>
                  <span className="rb-num">{done ? resultText(lift) : planText(lift)}</span>
                </span>
                {!done && !open && suggestion ? (
                  <span className="rb-num text-[14px] text-muted-foreground">{suggestion}</span>
                ) : null}
              </span>
              <span aria-hidden="true" className="shrink-0 text-muted-foreground">
                {readOnly ? null : open ? "▴" : "▾"}
              </span>
            </button>
            {open ? <div className="border-t border-white/10 px-4 pb-4 pt-3">{renderLift(lift, true)}</div> : null}
          </section>
        );
      })}
      {summary}
    </section>
  );
}
