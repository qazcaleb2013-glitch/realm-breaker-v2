"use client";

import { useState } from "react";
import { BREATH_HTML, BREATH_TOC } from "@/content/breathing-guide";
import { GUIDE_HTML, GUIDE_TOC } from "@/content/technique-guide";
import { TECHNIQUE, techOf, type TechLift } from "@/lib/technique";

/** 一個動作的步驟口令。每一步先看一句口令，點開看細節與原因。 */
export function TechniqueSteps({ lift, compact = false }: { lift: TechLift; compact?: boolean }) {
  const t = techOf(lift);
  const [open, setOpen] = useState<number | null>(compact ? null : 0);
  const [showMistakes, setShowMistakes] = useState(false);
  return (
    <div>
      <p className="text-sm text-muted">{t.summary}</p>
      <ol className="mt-3 space-y-2">
        {t.steps.map((s, i) => {
          const isOpen = open === i;
          return (
            <li key={s.title} className="overflow-hidden rounded-xl border border-line bg-card">
              <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : i)} className="flex w-full items-start gap-3 px-3 py-3 text-left">
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand text-xs font-bold text-white">{i + 1}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-bold">{s.title}</span>
                  <span className="mt-0.5 block text-[15px] font-semibold leading-snug text-brand">{s.cue}</span>
                </span>
                <span className={`mt-1 shrink-0 text-muted transition-transform ${isOpen ? "rotate-90" : ""}`} aria-hidden>›</span>
              </button>
              {isOpen && (
                <div className="border-t border-line bg-bg px-3 py-3 text-sm">
                  <ul className="space-y-1.5">
                    {s.points.map((p) => <li key={p} className="leading-relaxed">{p}</li>)}
                  </ul>
                  {s.why && <p className="mt-2 rounded-lg bg-card p-2 text-xs text-muted"><b className="text-ink">為什麼：</b>{s.why}</p>}
                </div>
              )}
            </li>
          );
        })}
      </ol>
      <button type="button" onClick={() => setShowMistakes(!showMistakes)} className="mt-3 text-sm font-semibold text-warn">
        {showMistakes ? "▾ 收起常見錯誤" : "▸ 常見錯誤與修正"}
      </button>
      {showMistakes && (
        <ul className="mt-2 space-y-2">
          {t.mistakes.map((m) => (
            <li key={m.wrong} className="rounded-xl border border-line bg-card p-3 text-sm">
              <p className="font-semibold text-warn">✗ {m.wrong}</p>
              <p className="mt-0.5 text-ok">✓ {m.fix}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** 選動作的小按鈕列。 */
export function LiftChips({ value, onChange }: { value: TechLift; onChange: (l: TechLift) => void }) {
  return (
    <div className="grid grid-cols-4 gap-1.5" role="tablist" aria-label="選動作">
      {TECHNIQUE.map((t) => (
        <button key={t.id} type="button" role="tab" aria-selected={value === t.id} onClick={() => onChange(t.id)}
          className={`rounded-lg border py-2 text-[13px] font-semibold ${value === t.id ? "border-brand bg-brand text-white" : "border-line bg-card"}`}>{t.name}</button>
      ))}
    </div>
  );
}

/** 教材原文。上面一排章節可以直接跳。 */
export function GuideArticle() {
  return (
    <div>
      <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4 pb-2">
        {GUIDE_TOC.map((t) => (
          <button key={t.id} type="button" onClick={() => document.getElementById(t.id)?.scrollIntoView({ behavior: "smooth", block: "start" })}
            className="shrink-0 rounded-full border border-line bg-card px-3 py-1.5 text-xs font-medium">{t.title.replace(/^[一二三四五六七]、/, "").replace(/（.*?）/, "").replace(/：.*$/, "")}</button>
        ))}
      </div>
      {/* 內容是教練提供、放在程式碼裡的固定教材，不是使用者輸入 */}
      <article className="guide mt-2" dangerouslySetInnerHTML={{ __html: GUIDE_HTML }} />
    </div>
  );
}

/** 呼吸建設教材（深蹲與硬舉的筒狀支撐）。 */
export function BreathingArticle() {
  return (
    <div>
      <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4 pb-2">
        {BREATH_TOC.map((t) => (
          <button key={t.id} type="button" onClick={() => document.getElementById(t.id)?.scrollIntoView({ behavior: "smooth", block: "start" })}
            className="shrink-0 rounded-full border border-line bg-card px-3 py-1.5 text-xs font-medium">{t.title.replace(/^[一二三四五六七]、/, "").replace(/：.*$/, "")}</button>
        ))}
      </div>
      <h2 className="mt-2 text-lg font-bold">深蹲與硬舉的呼吸建設：建立筒狀支撐</h2>
      {/* 內容是教練提供、放在程式碼裡的固定教材，不是使用者輸入 */}
      <article className="guide mt-2" dangerouslySetInnerHTML={{ __html: BREATH_HTML }} />
    </div>
  );
}

/** 練到這個動作時，從動作卡開的口令視窗。 */
export function TechniqueSheet({ lift, onClose }: { lift: TechLift; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60" role="dialog" aria-label="技術口令" onClick={onClose}>
      <div className="fade-up max-h-[88vh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-bg p-4 pb-[max(1rem,env(safe-area-inset-bottom))]" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-baseline justify-between">
          <h2 className="text-lg font-bold">📖 {techOf(lift).name}・技術口令</h2>
          <button type="button" onClick={onClose} className="text-sm text-muted">關閉</button>
        </div>
        <div className="mt-3"><TechniqueSteps lift={lift} compact /></div>
        <a href={`/student/technique?lift=${lift}`} className="mt-4 block text-center text-sm text-brand underline">看完整教材</a>
        {lift !== "bench" && <a href="/student/technique?tab=breath" className="mt-2 block text-center text-sm text-brand underline">深蹲、硬舉的呼吸建設</a>}
      </div>
    </div>
  );
}
