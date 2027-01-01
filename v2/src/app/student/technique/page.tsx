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
    <div className="space-y-3 pb-6">
      <PageHeader kicker="TECHNIQUE" title="技術學習" />
      <div className="grid grid-cols-3 rounded-lg bg-sub p-1 text-sm" role="tablist">
        {([["cue", "技術口令"], ["guide", "完整教材"], ["breath", "呼吸建設"]] as const).map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={`rounded-md py-2 font-semibold ${tab === k ? "bg-card shadow-sm" : "text-muted"}`}>{l}</button>
        ))}
      </div>
      {tab === "cue" ? (
        <>
          <LiftChips value={lift} onChange={setLift} />
          <TechniqueSteps key={lift} lift={lift} />
          <p className="px-1 text-center text-xs text-muted">練到這四個動作時，動作卡上也有「📖 口令」可以直接看。</p>
        </>
      ) : tab === "guide" ? <GuideArticle /> : <BreathingArticle />}
    </div>
  );
}

export default function Page() {
  return <Suspense><TechniquePage /></Suspense>;
}
