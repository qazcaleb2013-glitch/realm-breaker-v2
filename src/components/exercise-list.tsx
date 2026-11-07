"use client";

import { useState, type ReactNode } from "react";
import { exerciseDone } from "@/components/exercise-deck";
import { formatLastSession } from "@/components/lift-card";
import { TIER_LABEL, tierOf, type ExerciseTier } from "@/lib/exercise-tier";
import { formatKg } from "@/lib/labels";
import type { LiftView } from "@/lib/session-view";

/** 同一個動作的不同組別（頂組、降重組）會合併成一張卡。 */
const GROUP_SUFFIX = /^(.+?)\s+(頂組|back-?off|降重組|降組)$/i;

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

interface Block {
  /** 合併的動作名稱（例：低槓深蹲）；單獨的動作是 null。 */
  groupName: string | null;
  items: { lift: LiftView; label: string }[];
}

function blocksOf(lifts: LiftView[]): Block[] {
  const blocks: Block[] = [];
  for (const lift of lifts) {
    const match = lift.prescription.exercise.trim().match(GROUP_SUFFIX);
    const groupName = match ? match[1] : null;
    const last = blocks[blocks.length - 1];
    if (groupName && last && last.groupName === groupName) {
      last.items.push({ lift, label: match ? match[2] : "" });
    } else {
      blocks.push({ groupName, items: [{ lift, label: match ? match[2] : "" }] });
    }
  }
  return blocks;
}

/**
 * 一天的動作清單：一個動作（或一組合併的動作）一張卡。
 * 點標題收合／展開，同時只展開一個；做完會自動展開下一個。
 * readOnly（過去的天）：不能展開，只看結果。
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

  function toggle(lift: LiftView) {
    const id = lift.prescription.id;
    const done = exerciseDone(lift);
    if (id === openId) setPicked({ id, wasDone: done, closed: true });
    else setPicked({ id, wasDone: done });
  }

  return (
    <section aria-label="動作" className="grid min-w-0 gap-2.5">
      {blocksOf(lifts).map((block) => {
        const first = block.items[0].lift;
        const tier: ExerciseTier = tierOf(first.prescription);
        const isGroup = block.groupName !== null;
        const anyOpen = block.items.some((item) => item.lift.prescription.id === openId);
        return (
          <section
            key={first.prescription.id}
            className={`glass-card rb-tier-${tier} ${anyOpen ? "rb-card-now" : ""} min-w-0 overflow-hidden`}
          >
            {isGroup ? (
              <div className="flex items-center gap-2 px-4 pb-1 pt-3">
                <h3 className="text-[18px] font-semibold leading-snug">{block.groupName}</h3>
                <span className="rounded-md bg-black/30 px-1.5 py-0.5 text-[12px]">{TIER_LABEL[tier]}</span>
              </div>
            ) : null}
            {block.items.map(({ lift, label }, index) => {
              const id = lift.prescription.id;
              const open = id === openId;
              const done = exerciseDone(lift);
              const suggestion =
                lift.prescription.loadRangeMaxKg > 0
                  ? `建議 ${formatKg(lift.prescription.loadRangeMinKg)}–${formatKg(lift.prescription.loadRangeMaxKg)}`
                  : lift.lastSession
                    ? `上次 ${formatLastSession(lift.lastSession.sets)}`
                    : "";
              return (
                <div
                  key={id}
                  aria-current={open ? "step" : undefined}
                  className={isGroup && index > 0 ? "border-t border-white/10" : ""}
                >
                  <button
                    type="button"
                    disabled={readOnly}
                    aria-expanded={open}
                    onClick={() => toggle(lift)}
                    className="flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left"
                  >
                    <span
                      aria-hidden="true"
                      className={`flex size-7 shrink-0 items-center justify-center rounded-full ${
                        done ? "bg-[#15222f] text-done" : "border border-white/40"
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
                        {isGroup ? label || lift.prescription.exercise : lift.prescription.exercise}
                        {!isGroup ? <span className="ml-2 rounded-md bg-black/30 px-1.5 py-0.5 align-middle text-[12px] font-normal">{TIER_LABEL[tier]}</span> : null}
                      </span>
                      <span className="rb-num text-[14px] text-muted-foreground">{done ? resultText(lift) : planText(lift)}</span>
                      {!done && !open && suggestion ? <span className="rb-num text-[14px] text-muted-foreground">{suggestion}</span> : null}
                    </span>
                    <span aria-hidden="true" className="shrink-0 text-muted-foreground">
                      {readOnly ? null : open ? "▴" : "▾"}
                    </span>
                  </button>
                  {open ? <div className="border-t border-white/10 px-4 pb-4 pt-3">{renderLift(lift, true)}</div> : null}
                </div>
              );
            })}
          </section>
        );
      })}
      {summary}
    </section>
  );
}
