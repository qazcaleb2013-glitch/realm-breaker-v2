"use client";

import Link from "next/link";
import { useState } from "react";
import { Btn, Card, inputCls } from "@/components/shell";
import { STRATEGIES, VERDICT_LABEL, type CheckKey, type Review, type StrategyAdvice, type Verdict } from "@/lib/strategy-advice";
import type { DevelopmentView, PlanBody } from "@/lib/development";

const VERDICT_CLS: Record<Verdict, string> = {
  best: "border-ok/60 bg-ok/10",
  ok: "border-line bg-card",
  check: "border-warn/50 bg-warn/10",
  avoid: "border-line bg-bg opacity-70",
};
const BADGE_CLS: Record<Verdict, string> = {
  best: "bg-ok/20 text-ok",
  ok: "bg-line text-muted",
  check: "bg-warn/20 text-warn",
  avoid: "bg-brand-soft text-brand",
};
const ICON = { ok: "✓", warn: "!", todo: "·" } as const;
const ICON_CLS = { ok: "bg-ok/20 text-ok", warn: "bg-warn/25 text-warn", todo: "bg-line text-muted" } as const;

/** 開新週期前：教練檢核清單（單元七）＋短週期工具建議。只給建議，不改課表。 */
export function ReviewCard({ studentId, view, plan, busy, save }: { studentId: string; view: DevelopmentView; plan: PlanBody; busy: boolean; save: (p: PlanBody) => Promise<boolean> }) {
  const rv: Review = view.review;
  const adv = view.advice;
  const [open, setOpen] = useState<string | null>(null);
  const [draft, setDraft] = useState<Review>(rv);
  const patch = (r: Partial<Review>) => save({ ...plan, review: { ...rv, ...r } });
  const confirm = (k: CheckKey, v: boolean) => patch({ confirmed: { ...rv.confirmed, [k]: v } });

  return (
    <>
      <Card>
        <div className="flex items-baseline justify-between"><h2 className="font-bold">開新週期前的檢核</h2><span className="text-xs text-muted">{adv.confirmedCount}／5 已確認</span></div>
        <p className="mt-1 text-xs text-muted">五項有一項答不出來，先補那一項，不要直接派課表。沒答完不會擋住你，只是標出來。</p>
        <ul className="mt-2 divide-y divide-line">
          {adv.checks.map((c) => (
            <li key={c.key} className="py-2">
              <div className="flex items-start gap-2">
                <span className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-bold ${ICON_CLS[c.state]}`}>{ICON[c.state]}</span>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold">{c.label}</div>
                  <div className="text-xs text-muted">{c.detail}</div>
                  {c.manual && (
                    <button type="button" className="mt-1 text-xs text-brand underline" onClick={() => { setDraft(rv); setOpen(open === c.key ? null : c.key); }}>{open === c.key ? "收起" : "填寫"}</button>
                  )}
                  {open === c.key && (
                    <div className="mt-2 space-y-2">
                      {c.key === "focus" && (
                        <>
                          <input value={draft.focusMain} onChange={(e) => setDraft({ ...draft, focusMain: e.target.value })} placeholder="主攻（例：深蹲、臥推）" className={`${inputCls} py-1 text-sm`} />
                          <input value={draft.focusHold} onChange={(e) => setDraft({ ...draft, focusHold: e.target.value })} placeholder="維持／緩攻（例：硬拉）" className={`${inputCls} py-1 text-sm`} />
                        </>
                      )}
                      {c.key === "fatigue" && <textarea value={draft.fatigueNote} onChange={(e) => setDraft({ ...draft, fatigueNote: e.target.value })} rows={2} placeholder="例：週六球隊練習 2 小時，已算進恢復帳；腰背硬拉類合併計" className={`${inputCls} text-sm`} />}
                      {c.key === "stop" && <textarea value={draft.stopRule} onChange={(e) => setDraft({ ...draft, stopRule: e.target.value })} rows={2} placeholder="例：RPE 上限 8.5，到疲勞停止點就停；GTG 每組不超過最大次數一半" className={`${inputCls} text-sm`} />}
                      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!draft.confirmed[c.key]} onChange={(e) => setDraft({ ...draft, confirmed: { ...draft.confirmed, [c.key]: e.target.checked } })} />我確認過了</label>
                      <div className="flex gap-2">
                        <Btn variant="ghost" className="flex-1" onClick={() => setOpen(null)}>取消</Btn>
                        <Btn className="flex-1" disabled={busy} onClick={async () => { if (await save({ ...plan, review: { ...rv, focusMain: draft.focusMain, focusHold: draft.focusHold, fatigueNote: draft.fatigueNote, stopRule: draft.stopRule, confirmed: draft.confirmed } })) setOpen(null); }}>儲存</Btn>
                      </div>
                    </div>
                  )}
                  {!c.manual && c.state !== "ok" && <span className="sr-only">尚未完成</span>}
                </div>
                {c.manual && open !== c.key && (
                  <input type="checkbox" aria-label={`${c.label} 已確認`} checked={!!rv.confirmed[c.key]} disabled={busy} onChange={(e) => confirm(c.key, e.target.checked)} className="mt-1" />
                )}
              </div>
            </li>
          ))}
        </ul>
      </Card>

      <Card>
        <div className="flex items-baseline justify-between"><h2 className="font-bold">短週期工具建議</h2><span className="text-xs text-muted">只放在區塊裡用</span></div>
        <p className="mt-1 text-xs text-muted">先看階段與缺口，再看前提，最後才選工具。這裡只是建議，你決定用哪個。</p>
        <div className="mt-2 space-y-1.5 text-xs">
          <div className="font-semibold">教練填的前提（系統不知道，要你告訴它）</div>
          {([["specialist", "專項運動員，技術練習量大"], ["vbt", "場館有速度監控設備"], ["nutrition", "有記錄碳水／熱量的習慣"]] as const).map(([k, label]) => (
            <label key={k} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={rv[k]} disabled={busy} onChange={(e) => patch({ [k]: e.target.checked })} />{label}</label>
          ))}
        </div>
        {adv.notes.length > 0 && (
          <ul className="mt-2 space-y-1">{adv.notes.map((n, i) => <li key={i} className="rounded-lg border border-line bg-bg px-2.5 py-1.5 text-xs">{n}</li>)}</ul>
        )}
        <div className="mt-2 space-y-2">
          {adv.strategies.map((s) => <StrategyRow key={s.key} s={s} chosen={rv.chosen === s.key} busy={busy} studentId={studentId} onChoose={() => patch({ chosen: rv.chosen === s.key ? null : s.key })} />)}
        </div>
        <p className="mt-2 text-[11px] text-muted">GTG 只用在區塊 4、5；Russian Bear 原版與巨熊法是兩套不同參數，不要混為一談。</p>
      </Card>
    </>
  );
}

function StrategyRow({ s, chosen, busy, studentId, onChoose }: { s: StrategyAdvice; chosen: boolean; busy: boolean; studentId: string; onChoose: () => void }) {
  const [more, setMore] = useState(s.verdict === "best");
  const info = STRATEGIES[s.key];
  return (
    <div className={`rounded-xl border p-2.5 ${chosen ? "border-brand bg-brand-soft" : VERDICT_CLS[s.verdict]}`}>
      <button type="button" className="flex w-full items-start justify-between gap-2 text-left" onClick={() => setMore(!more)} aria-expanded={more}>
        <div><div className="text-sm font-bold">{info.name}{chosen ? "（已選）" : ""}</div><div className="text-[11px] text-muted">{info.scale}</div></div>
        <span className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold ${BADGE_CLS[s.verdict]}`}>{VERDICT_LABEL[s.verdict]}</span>
      </button>
      {more && (
        <div className="mt-1.5 space-y-1 text-xs">
          <ul className="list-disc space-y-0.5 pl-4">{s.reasons.map((r, i) => <li key={i}>{r}</li>)}</ul>
          <p className="text-muted">派課前要確認：{s.prerequisite}</p>
          {s.verdict !== "avoid" && (
            <div className="flex gap-2 pt-1">
              <Btn variant="ghost" className="flex-1" disabled={busy} onClick={onChoose}>{chosen ? "取消選定" : "選這個工具"}</Btn>
              {chosen && <Link href={`/coach/plan?studentId=${studentId}`} className="flex flex-1 items-center justify-center rounded-lg bg-brand px-3 py-2 text-sm font-semibold text-white">去排課</Link>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

