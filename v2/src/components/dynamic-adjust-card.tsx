"use client";

import { useEffect, useState } from "react";
import { Card } from "@/components/shell";
import { loadAdjustAi, peekClientAi, planAiKey, rememberClientAi } from "@/lib/adjust-ai-client";
import type { AdjustView } from "@/lib/adjust-decision";
import { api, kg, useRemote } from "@/lib/client";
import type { AdjustItem, AdjustOption, DynamicPlan } from "@/lib/dynamic-adjust";
import type { AiAdvice } from "@/lib/dynamic-adjust-ai";
import type { AdjustDecision } from "@/lib/types";

/** 一行目標：102.5 kg・4 組 × 5 下・RPE 7.5 */
export function targetText(t: { loadKg: number | null; sets: number; reps: number; targetRpe: number; skipTop?: boolean }, isMain: boolean): string {
  return [
    t.loadKg === null ? "重量自選" : `${kg(t.loadKg)} kg`,
    `${t.sets} 組 × ${t.reps} 下`,
    isMain ? `RPE ${t.targetRpe}` : "",
  ].filter(Boolean).join("・") + (t.skipTop ? "（跳過 Top set）" : "");
}

export const APPLIES: Record<AdjustItem["appliesTo"], string> = { all: "", top: "Top set", backoff: "回拉組" };

export const isChange = (item: AdjustItem, o: AdjustOption) =>
  o.id !== "plan" && (o.loadKg !== item.baseKg || o.sets !== item.original.sets || o.id === "lower-rpe" || o.skipTop);

export const decisionLabel: Record<AdjustDecision["action"], string> = { accept: "教練已採用建議", keep: "教練決定照原課表", custom: "教練指定重量" };

/** 規則卡先顯示，AI 說明另外在背景載入；失敗或逾時就安靜退回純規則版，不會重試迴圈。 */
export function useAdjustAi(
  url: string | null,
  scope: string,
  plan: DynamicPlan | null | undefined,
  serverAi: AiAdvice | null | undefined,
  aiPending: boolean | undefined,
): { ai: AiAdvice | null; loading: boolean } {
  const cacheKey = url ? planAiKey(scope, plan) : null;
  const [resolved, setResolved] = useState<{ key: string; ai: AiAdvice | null }>({ key: "", ai: null });
  const cached = peekClientAi(cacheKey);
  const immediate = serverAi ?? (cached.hit ? cached.ai : null);
  const shouldFetch = Boolean(url && cacheKey && !serverAi && !cached.hit && aiPending && resolved.key !== cacheKey);

  useEffect(() => {
    if (cacheKey && serverAi) rememberClientAi(cacheKey, serverAi);
  }, [cacheKey, serverAi]);

  useEffect(() => {
    if (!shouldFetch || !url || !cacheKey) return;
    let alive = true;
    void loadAdjustAi(url, cacheKey).then((ai) => {
      if (alive) setResolved({ key: cacheKey, ai });
    });
    return () => { alive = false; };
  }, [shouldFetch, url, cacheKey]);

  const ai = immediate ?? (cacheKey && resolved.key === cacheKey ? resolved.ai : null);
  return { ai, loading: shouldFetch };
}

/** 學員今天頁：今日動態調整。只是建議，課表不會改；教練有決定就顯示教練的。 */
export function DynamicAdjustCard({ dayId, version }: { dayId: string; version: string }) {
  const { data } = useRemote(() => api<AdjustView & { ai: AiAdvice | null; aiPending?: boolean }>("/api/student/adjust"), `adjust|${dayId}|${version}`);
  const plan = data?.plan;
  const active = Boolean(data && plan && plan.dayId === dayId && plan.status !== "none");
  const { ai, loading: aiLoading } = useAdjustAi(
    active ? "/api/student/adjust/ai" : null,
    "student",
    active ? plan : null,
    data?.ai,
    data?.aiPending,
  );
  if (!data || !plan || plan.dayId !== dayId) return null;
  if (plan.status === "none") return <p className="px-1 text-xs text-muted">今日調整：{plan.reasons.join("、")}。</p>;
  const decided = new Map(data.decisions.map((d) => [d.prescriptionId, d]));
  const rows = plan.items.filter((i) => isChange(i, i.suggested) || decided.has(i.prescriptionId));
  return (
    <Card className={rows.length ? "space-y-2 border-brand/40" : "space-y-2"}>
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-bold">今日調整{plan.condition && <span className="ml-2 text-xs font-normal text-muted">狀態分數 {plan.condition.score}</span>}</h2>
        <span className="shrink-0 text-xs text-muted">信心 {plan.confidence}</span>
      </div>
      <ul className="text-xs text-muted">{plan.reasons.map((r) => <li key={r}>・{r}</li>)}</ul>
      {ai ? (
        <p className="text-sm">{ai.explanation}<span className="ml-1 text-[11px] text-muted">AI 說明</span></p>
      ) : aiLoading ? (
        <p className="text-xs text-muted">AI 說明產生中…</p>
      ) : null}
      {rows.length === 0 && <p className="text-sm font-medium">照課表練。</p>}
      {rows.map((i) => {
        const d = decided.get(i.prescriptionId);
        const shown = d ?? i.suggested;
        return (
          <div key={i.prescriptionId} className="rounded-lg bg-bg p-2.5 text-sm">
            <div className="flex items-start justify-between gap-2">
              <b className="min-w-0 break-words">{i.exercise}{APPLIES[i.appliesTo] && <span className="ml-1 text-xs font-normal text-muted">{APPLIES[i.appliesTo]}</span>}</b>
              <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${d ? "bg-ok/15 text-ok" : "bg-brand-soft text-brand"}`}>{d ? decisionLabel[d.action] : "建議，教練尚未確認"}</span>
            </div>
            <p className="mt-1 text-xs text-muted">原課表 {targetText({ ...i.original, loadKg: i.baseKg }, i.isMain)}</p>
            <p className="font-semibold text-brand">{d ? "今天目標" : "建議"} {targetText(shown, i.isMain || shown.targetRpe !== i.original.targetRpe)}</p>
            {i.reasons.length > 0 && <p className="mt-0.5 text-xs text-muted">{i.reasons.join("；")}</p>}
          </div>
        );
      })}
      <p className="text-[11px] text-muted">只是建議，課表不會自動改。身體不舒服以安全為先，先跟教練說。</p>
    </Card>
  );
}
