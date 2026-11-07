"use client";

import { useEffect, useRef, useState, type ReactNode, type UIEvent } from "react";
import { tierOf } from "@/lib/exercise-tier";
import type { LiftView } from "@/lib/session-view";

export function exerciseDone(lift: LiftView): boolean {
  if (lift.acceptedEarlyStop) return true;
  const working = lift.sets.filter((set) => set.isWorkingSet).length;
  return working >= lift.prescription.defaultSets;
}

/** 一頁一個動作，左右滑。最後一頁是今日總結。 */
export function ExerciseDeck({
  lifts,
  summary,
  renderLift,
}: {
  lifts: LiftView[];
  summary: ReactNode;
  renderLift: (lift: LiftView, active: boolean) => ReactNode;
}) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const started = useRef(false);
  const [index, setIndex] = useState(0);
  const count = lifts.length + 1;

  useEffect(() => {
    if (started.current || lifts.length === 0) return;
    started.current = true;
    const firstOpen = lifts.findIndex((lift) => !exerciseDone(lift));
    const start = firstOpen === -1 ? 0 : firstOpen;
    const frame = requestAnimationFrame(() => go(start));
    return () => cancelAnimationFrame(frame);
    // 只在這一堂動作清單第一次出現時定位，記組不要把畫面彈走。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lifts.map((lift) => lift.prescription.id).join("|")]);

  function go(next: number) {
    const el = scrollerRef.current;
    const clamped = Math.max(0, Math.min(count - 1, next));
    setIndex(clamped);
    if (!el) return;
    el.scrollTo({ left: clamped * el.clientWidth, behavior: "smooth" });
  }

  function onScroll(event: UIEvent<HTMLDivElement>) {
    const el = event.currentTarget;
    const width = el.clientWidth || 1;
    const next = Math.round(el.scrollLeft / width);
    setIndex((current) => (current === next ? current : next));
  }

  return (
    <section aria-label="今日動作" className="grid min-w-0 gap-3">
      <div role="tablist" aria-label="動作" className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
        {lifts.map((lift, itemIndex) => {
          const selected = index === itemIndex;
          const done = exerciseDone(lift);
          const tone = selected
            ? "border-brand text-brand"
            : done
              ? "border-done/40 text-done"
              : `rb-tier-chip-${tierOf(lift.prescription)} text-foreground/80`;
          return (
            <button
              key={lift.prescription.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => go(itemIndex)}
              className={`shrink-0 rounded-full border px-3 py-1.5 text-[12px] ${tone}`}
            >
              {lift.prescription.exercise}
            </button>
          );
        })}
        <button
          type="button"
          role="tab"
          aria-selected={index === lifts.length}
          onClick={() => go(lifts.length)}
          className={`shrink-0 rounded-full border px-3 py-1.5 text-[12px] ${
            index === lifts.length ? "border-brand text-brand" : "border-[#2a2a2f] text-muted-foreground"
          }`}
        >
          總結
        </button>
      </div>
      <div
        ref={scrollerRef}
        onScroll={onScroll}
        onKeyDown={(event) => {
          if (event.key === "ArrowRight") go(index + 1);
          if (event.key === "ArrowLeft") go(index - 1);
        }}
        tabIndex={0}
        className="flex min-w-0 snap-x snap-mandatory overflow-x-auto scroll-smooth outline-none [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {lifts.map((lift, itemIndex) => (
          <div key={lift.prescription.id} className="w-full shrink-0 snap-start" aria-hidden={index !== itemIndex}>
            {renderLift(lift, index === itemIndex)}
          </div>
        ))}
        <div className="w-full shrink-0 snap-start">{summary}</div>
      </div>
      <p className="text-center text-[12px] text-muted-foreground">
        {index + 1} / {count}
        <span className="mx-2">·</span>
        左右滑換動作
      </p>
    </section>
  );
}
