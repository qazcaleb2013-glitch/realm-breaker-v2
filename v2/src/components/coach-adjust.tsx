"use client";

import Link from "next/link";
import { useState } from "react";
import { APPLIES, decisionLabel, targetText, useAdjustAi } from "@/components/dynamic-adjust-card";
import { Btn, Card, ErrorList, inputCls } from "@/components/shell";
import type { AdjustView } from "@/lib/adjust-decision";
import { api, ApiError, useRemote } from "@/lib/client";
import type { AdjustItem } from "@/lib/dynamic-adjust";
import type { AiAdvice } from "@/lib/dynamic-adjust-ai";
import type { AdjustDecision } from "@/lib/types";

type Row = AdjustView & { studentId: string; name: string; ai: AiAdvice | null; aiPending?: boolean };

/** 教練端的今日動態調整：帶 studentId 只看那位；不帶就列出今天有建議的學員。 */
export function CoachAdjust({ studentId }: { studentId?: string }) {
  const { data, reload } = useRemote(
    () => api<{ students: Row[] }>(`/api/coach/adjust${studentId ? `?studentId=${encodeURIComponent(studentId)}` : ""}`),
    `coach-adjust|${studentId ?? "all"}`,
  );
  const rows = (data?.students ?? []).filter((r) => r.plan && (r.plan.items.length || r.plan.status === "none"));
  const single = studentId ? rows.find((r) => r.studentId === studentId) : undefined;
  const { ai: singleAi, loading: singleAiLoading } = useAdjustAi(
    studentId && single ? `/api/coach/adjust/ai?studentId=${encodeURIComponent(studentId)}` : null,
    `coach:${studentId ?? ""}`,
    single?.plan,
    single?.ai,
    single?.aiPending,
  );
  if (!rows.length) return null;
  return (
    <Card className="space-y-3">
      <div>
        <h2 className="font-bold">今日動態調整</h2>
        <p className="text-xs text-muted">依晨檢、過去表現和今天的 RPE 算出的建議。由你決定，原課表不會被改寫。</p>
      </div>
      {rows.map((r) => {
        const plan = r.plan!;
        const ai = studentId && r.studentId === studentId ? singleAi : r.ai;
        const aiLoading = Boolean(studentId && r.studentId === studentId && singleAiLoading);
        return (
          <section key={r.studentId} className="space-y-2 border-t border-line pt-2">
            <div className="flex items-baseline justify-between gap-2">
              {studentId ? <span /> : <Link className="font-bold hover:text-brand" href={`/coach?studentId=${r.studentId}&tab=week`}>{r.name}</Link>}
              {plan.status !== "none" && <span className="text-xs text-muted">{plan.condition ? `狀態分數 ${plan.condition.score}・` : ""}信心 {plan.confidence}</span>}
            </div>
            <ul className="text-xs text-muted">{plan.reasons.map((x) => <li key={x}>・{x}</li>)}</ul>
            {ai ? (
              <p className="text-sm">{ai.explanation}<span className="ml-1 text-[11px] text-muted">AI 說明</span></p>
            ) : aiLoading ? (
              <p className="text-xs text-muted">AI 說明產生中…</p>
            ) : null}
            {plan.items.map((item) => (
              <ItemDecision key={item.prescriptionId} studentId={r.studentId} item={item} aiPick={ai?.choices[item.prescriptionId]}
                decision={r.decisions.find((d) => d.prescriptionId === item.prescriptionId) ?? null} reload={reload} />
            ))}
          </section>
        );
      })}
    </Card>
  );
}

function ItemDecision({ studentId, item, aiPick, decision, reload }: { studentId: string; item: AdjustItem; aiPick?: string; decision: AdjustDecision | null; reload: () => void }) {
  const [optionId, setOptionId] = useState<string | null>(null);
  const [custom, setCustom] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const selected = item.options.find((o) => o.id === (optionId ?? item.suggested.id)) ?? item.suggested;
  async function decide(body: Record<string, unknown>) {
    setBusy(true); setError("");
    try {
      await api("/api/coach/adjust", { method: "POST", body: { studentId, prescriptionId: item.prescriptionId, ...body } });
      setCustom("");
    } catch (e) { setError(e instanceof ApiError ? e.message : "儲存失敗，請再按一次"); }
    reload();
    setBusy(false);
  }
  return (
    <div className="rounded-lg bg-bg p-2.5 text-sm">
      <p><b>{item.exercise}</b>{APPLIES[item.appliesTo] && <span className="ml-1 text-xs text-muted">{APPLIES[item.appliesTo]}</span>}</p>
      <p className="text-xs text-muted">原課表 {targetText({ ...item.original, loadKg: item.baseKg }, item.isMain)}</p>
      {item.reasons.length > 0 && <p className="text-xs text-muted">{item.reasons.join("；")}</p>}
      {decision ? (
        <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
          <p className="font-semibold text-ok">{decisionLabel[decision.action]}：{targetText(decision, item.isMain || decision.targetRpe !== item.original.targetRpe)}</p>
          <button type="button" disabled={busy} onClick={() => decide({ action: "clear" })} className="text-xs text-muted underline underline-offset-2 hover:text-brand">改決定</button>
        </div>
      ) : (
        <>
          <div className="mt-1.5 space-y-1" role="radiogroup" aria-label={`${item.exercise} 的選項`}>
            {item.options.map((o) => (
              <button key={o.id} type="button" role="radio" aria-checked={o.id === selected.id} onClick={() => setOptionId(o.id)}
                className={`block w-full rounded-lg border px-2.5 py-1.5 text-left ${o.id === selected.id ? "border-brand bg-brand-soft" : "border-line bg-card"}`}>
                <span className="font-medium">{o.label}</span>
                {o.id === item.suggested.id && <span className="ml-1 text-[11px] text-brand">規則建議</span>}
                {o.id === aiPick && <span className="ml-1 text-[11px] text-muted">AI 傾向</span>}
                <span className="block text-xs text-muted">{targetText(o, item.isMain || o.targetRpe !== item.original.targetRpe)}</span>
              </button>
            ))}
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            <Btn disabled={busy} onClick={() => decide({ action: "accept", optionId: selected.id, seenLoadKg: selected.loadKg })}>採用選取的</Btn>
            <Btn variant="ghost" disabled={busy} onClick={() => decide({ action: "keep" })}>照原課表</Btn>
          </div>
          <div className="mt-2 flex gap-2">
            <input className={`${inputCls} min-w-0 flex-1`} inputMode="decimal" placeholder="自己指定重量 kg" aria-label={`${item.exercise} 指定重量`} value={custom} onChange={(e) => setCustom(e.target.value)} />
            <Btn variant="ghost" disabled={busy || custom.trim() === ""} onClick={() => decide({ action: "custom", loadKg: Number(custom) })}>指定</Btn>
          </div>
        </>
      )}
      <ErrorList message={error} />
    </div>
  );
}
