"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { PageHeader } from "@/components/shell";
import { BreathingArticle, GuideArticle, LiftChips, TechniqueSteps } from "@/components/technique-view";
import type { TechLift } from "@/lib/technique";

const LIFTS: TechLift[] = ["high-bar", "low-bar", "deadlift", "bench"];

function TechniquePage() {
  const params = useSearchParams();
  const asked = params.get("lift") as TechLift | null;
  const [lift, setLift] = useState<TechLift>(asked && LIFTS.includes(asked) ? asked : "high-bar");
  const [tab, setTab] = useState<"cue" | "guide" | "breath">(params.get("tab") === "breath" ? "breath" : "cue");

  return (
    <div className="space-y-4 pb-10">
      <PageHeader kicker="TECHNIQUE" title="技術學習" />

      <div className="-mx-5 border-b border-[var(--rule)] px-5">
        <div className="flex items-center gap-6" role="tablist" aria-label="技術學習分頁">
          {([
            ["cue", "技術口令"],
            ["guide", "完整教材"],
            ["breath", "呼吸建設"],
          ] as const).map(([k, l]) => {
            const active = tab === k;
            return (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(k)}
                className={`relative flex min-h-[44px] items-center px-0.5 text-[14px] transition ${
                  active
                    ? "font-semibold text-[var(--text-primary)]"
                    : "font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                }`}
              >
                <span>{l}</span>
                {active && (
                  <span className="absolute inset-x-0 bottom-0 h-[2px] bg-[var(--text-primary)]" aria-hidden="true" />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {tab === "cue" ? (
        <div className="space-y-4">
          <LiftChips value={lift} onChange={setLift} />
          <TechniqueSteps key={lift} lift={lift} />
          <p className="pt-2 text-center text-xs text-[var(--text-muted)]">
            練到這四個動作時，動作列上方也有「口令」可以直接點開。
          </p>
        </div>
      ) : tab === "guide" ? (
        <GuideArticle />
      ) : (
        <BreathingArticle />
      )}
    </div>
  );
}

export default function Page() {
  return (
    <Suspense>
      <TechniquePage />
    </Suspense>
  );
}
