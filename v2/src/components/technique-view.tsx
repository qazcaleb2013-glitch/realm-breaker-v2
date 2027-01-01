"use client";

import { useState } from "react";
import { BREATH_HTML, BREATH_TOC } from "@/content/breathing-guide";
import { GUIDE_HTML, GUIDE_TOC } from "@/content/technique-guide";
import { TECHNIQUE, techOf, type TechLift } from "@/lib/technique";

/** 一個動作的步驟口令（RB-16 混合方向零卡片 1px 細線手風琴）。 */
export function TechniqueSteps({ lift, compact = false }: { lift: TechLift; compact?: boolean }) {
  const t = techOf(lift);
  const [open, setOpen] = useState<number | null>(compact ? null : 0);
  const [showMistakes, setShowMistakes] = useState(false);

  return (
    <div>
      <p className="text-sm leading-relaxed text-[var(--text-secondary)]">{t.summary}</p>

      <ol className="mt-4 divide-y divide-[var(--rule)] border-y border-[var(--rule)]">
        {t.steps.map((s, i) => {
          const isOpen = open === i;
          return (
            <li key={s.title}>
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => setOpen(isOpen ? null : i)}
                className="flex min-h-[58px] w-full items-start gap-3.5 py-3.5 text-left"
              >
                <span className="mt-0.5 w-6 shrink-0 font-mono text-xs font-semibold tabular-nums text-[var(--text-muted)]">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-semibold text-[var(--text-primary)]">{s.title}</span>
                  <span className="mt-0.5 block text-[14px] font-medium leading-snug text-[var(--accent)]">{s.cue}</span>
                </span>
                <span
                  className={`mt-1 shrink-0 text-sm text-[var(--text-muted)] transition-transform ${isOpen ? "rotate-90" : ""}`}
                  aria-hidden="true"
                >
                  ›
                </span>
              </button>
              {isOpen && (
                <div className="border-t border-[var(--rule)] pb-4 pl-9 pr-1 pt-3 text-sm text-[var(--text-secondary)]">
                  <ul className="space-y-1.5">
                    {s.points.map((p) => (
                      <li key={p} className="leading-relaxed">
                        {p}
                      </li>
                    ))}
                  </ul>
                  {s.why && (
                    <p className="mt-3 border-l-2 border-[var(--rule-strong)] pl-3 text-xs leading-relaxed text-[var(--text-muted)]">
                      <span className="font-semibold text-[var(--text-primary)]">為什麼：</span>
                      {s.why}
                    </p>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ol>

      <button
        type="button"
        onClick={() => setShowMistakes(!showMistakes)}
        className="mt-3 inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-[var(--text-primary)] hover:text-[var(--accent)]"
      >
        <span>{showMistakes ? "▾ 收起常見錯誤" : "▸ 常見錯誤與修正"}</span>
      </button>

      {showMistakes && (
        <ul className="mt-1 divide-y divide-[var(--rule)] border-t border-[var(--rule)]">
          {t.mistakes.map((m) => (
            <li key={m.wrong} className="py-3 text-sm">
              <p className="font-medium text-[var(--accent)]">✗ {m.wrong}</p>
              <p className="mt-1 text-[var(--text-primary)]">✓ {m.fix}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** 選動作的觸控鍵列（>=44px，高對比黑白反白）。 */
export function LiftChips({ value, onChange }: { value: TechLift; onChange: (l: TechLift) => void }) {
  return (
    <div className="grid grid-cols-4 gap-2" role="tablist" aria-label="選動作">
      {TECHNIQUE.map((t) => {
        const active = value === t.id;
        return (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(t.id)}
            className={`min-h-11 rounded-[12px] border px-1.5 text-[13px] font-medium transition ${
              active
                ? "border-transparent bg-[var(--rpe-selected-bg)] font-semibold text-[var(--rpe-selected-text)]"
                : "border-[var(--border-control)] bg-[var(--surface-control)] text-[var(--text-secondary)] hover:bg-[var(--surface-control-hover)] hover:text-[var(--text-primary)]"
            }`}
          >
            {t.name}
          </button>
        );
      })}
    </div>
  );
}

/** 教材原文。上面一排章節可以直接跳。 */
export function GuideArticle() {
  return (
    <div>
      <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto border-b border-[var(--rule)] px-5 pb-3">
        {GUIDE_TOC.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => document.getElementById(t.id)?.scrollIntoView({ behavior: "smooth", block: "start" })}
            className="rb-touch-btn h-10 shrink-0 px-3 text-xs font-medium"
          >
            {t.title.replace(/^[一二三四五六七]、/, "").replace(/（.*?）/, "").replace(/：.*$/, "")}
          </button>
        ))}
      </div>
      {/* 內容是教練提供、放在程式碼裡的固定教材，不是使用者輸入 */}
      <article className="guide mt-3" dangerouslySetInnerHTML={{ __html: GUIDE_HTML }} />
    </div>
  );
}

/** 呼吸建設教材（深蹲與硬舉的筒狀支撐）。 */
export function BreathingArticle() {
  return (
    <div>
      <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto border-b border-[var(--rule)] px-5 pb-3">
        {BREATH_TOC.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => document.getElementById(t.id)?.scrollIntoView({ behavior: "smooth", block: "start" })}
            className="rb-touch-btn h-10 shrink-0 px-3 text-xs font-medium"
          >
            {t.title.replace(/^[一二三四五六七]、/, "").replace(/：.*$/, "")}
          </button>
        ))}
      </div>
      <h2 className="mt-4 text-lg font-semibold text-[var(--text-primary)]">深蹲與硬舉的呼吸建設：建立筒狀支撐</h2>
      {/* 內容是教練提供、放在程式碼裡的固定教材，不是使用者輸入 */}
      <article className="guide mt-2" dangerouslySetInnerHTML={{ __html: BREATH_HTML }} />
    </div>
  );
}

/** 練到這個動作時，從動作列開啟的口令視窗。 */
export function TechniqueSheet({ lift, onClose }: { lift: TechLift; onClose: () => void }) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-[2px]"
      role="dialog"
      aria-label="技術口令"
      onClick={onClose}
    >
      <div
        className="fade-up max-h-[88vh] w-full max-w-md overflow-y-auto rounded-t-[22px] border-t border-[var(--rule-strong)] bg-[var(--surface-nav)] px-5 pb-[calc(20px+var(--rb-safe-bottom))] pt-4 shadow-2xl scroll-pb-[calc(24px+var(--rb-safe-bottom))]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-3 h-1 w-9 rounded-full bg-[var(--rule-strong)]" aria-hidden="true" />
        <div className="flex items-center justify-between border-b border-[var(--rule)] pb-3">
          <div>
            <p className="rb-kicker">TECHNIQUE CUES</p>
            <h2 className="mt-0.5 text-lg font-semibold text-[var(--text-primary)]">{techOf(lift).name} · 技術口令</h2>
          </div>
          <button type="button" onClick={onClose} className="rb-touch-btn h-11 w-11 text-sm" aria-label="關閉">
            ✕
          </button>
        </div>
        <div className="mt-3">
          <TechniqueSteps lift={lift} compact />
        </div>
        <div className="mt-4 flex flex-col gap-2 border-t border-[var(--rule)] pt-4">
          <a
            href={`/student/technique?lift=${lift}`}
            className="rb-touch-btn h-11 w-full rounded-[12px] text-sm font-medium text-[var(--text-primary)]"
          >
            看完整教材
          </a>
          {lift !== "bench" && (
            <a
              href="/student/technique?tab=breath"
              className="rb-touch-btn h-11 w-full rounded-[12px] text-sm font-medium text-[var(--text-secondary)]"
            >
              深蹲、硬舉的呼吸建設
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
