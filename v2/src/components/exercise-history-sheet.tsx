"use client";

import { useEffect, useRef, useState } from "react";
import { useLongPress } from "@/components/use-long-press";
import { kg } from "@/lib/client";
import { effortLabel } from "@/lib/effort";
import type { ExerciseHistory } from "@/lib/exercise-history";

const md = (d: string) => d.slice(5).replace("-", "/");

/** 按住才打開的「上週紀錄」按鈕；短按只提示要按住，避免滑畫面時誤開。鍵盤 Enter / 空白鍵直接開。 */
export function LastWeekButton({ exercise, onOpen, className = "" }: { exercise: string; onOpen: () => void; className?: string }) {
  const [hint, setHint] = useState(false);
  const { pressing, handlers } = useLongPress({
    onLongPress: () => {
      setHint(false);
      onOpen();
    },
    allowInteractive: true,
  });
  useEffect(() => {
    if (!hint) return;
    const t = setTimeout(() => setHint(false), 1500);
    return () => clearTimeout(t);
  }, [hint]);

  return (
    <button
      type="button"
      {...handlers}
      onClick={(e) => (e.detail === 0 ? onOpen() : setHint(true))}
      aria-label={`${exercise} 上週紀錄（長按）`}
      style={{ WebkitTouchCallout: "none", WebkitUserSelect: "none", touchAction: "manipulation" }}
      className={`min-h-11 shrink-0 select-none whitespace-nowrap rounded-[12px] border border-[var(--border-control)] px-3.5 text-[0.8125rem] font-semibold text-[var(--text-primary)] ${
        pressing ? "bg-[var(--surface-control-hover)]" : "bg-[var(--surface-control)]"
      } ${className}`}
    >
      {hint ? "按住不放" : "長按看上週"}
    </button>
  );
}

/** 長按後打開的底部面板：上週這個動作每一組的重量、次數、強度與日期（唯讀）。 */
export function ExerciseHistorySheet({ exercise, history, onClose }: { exercise: string; history: ExerciseHistory; onClose: () => void }) {
  // 長按打開後放開手指，不能因此馬上關掉：背景要「按下和放開都在背景上」才關
  const downOnBackdrop = useRef(false);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex select-none items-end justify-center bg-black/65 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label={`${exercise} 上週紀錄`}
      onPointerDown={(e) => {
        downOnBackdrop.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (downOnBackdrop.current && e.target === e.currentTarget) onClose();
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="flex max-h-[85dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-[22px] border-t border-[var(--rule-strong)] bg-[var(--bg)] sm:rounded-[22px] sm:border">
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--rule)] px-5 py-3">
          <div className="min-w-0">
            <p className="rb-kicker">{history.kind === "earlier" ? "最近一次紀錄" : "上週紀錄"}</p>
            <h2 className="mt-0.5 break-words text-[1.25rem] font-semibold leading-snug text-[var(--text-primary)]">{exercise}</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="關閉" className="rb-touch-btn h-11 w-11 shrink-0 text-[var(--text-primary)]">
            ✕
          </button>
        </div>
        <div className="rb-sheet-scroll min-h-0 overflow-y-auto overscroll-contain px-5 pt-3">
          {history.kind === "earlier" && (
            <p className="mb-2 text-[0.875rem] text-[var(--text-secondary)]">上週沒有做這個動作，下面是最近一次。</p>
          )}
          {history.kind === "none" && <p className="py-4 text-[1rem] text-[var(--text-secondary)]">還沒有這個動作的紀錄。</p>}
          {history.sessions.map((session) => {
            let no = 0;
            return (
              <section key={session.date} className="mb-4">
                <p className="font-mono text-[0.8125rem] text-[var(--text-muted)]">
                  {md(session.date)} · {session.label}
                </p>
                <ul className="mt-1 divide-y divide-[var(--rule)] border-y border-[var(--rule)]">
                  {session.sets.map((s, i) => (
                    <li key={i} className="flex items-baseline gap-3 py-2.5 tabular-nums">
                      <span className="w-9 shrink-0 font-mono text-[0.8125rem] text-[var(--text-muted)]">
                        {s.isWorking ? String(++no).padStart(2, "0") : "熱身"}
                      </span>
                      <span className={`min-w-0 flex-1 text-[1.25rem] font-semibold ${s.isWorking ? "text-[var(--text-primary)]" : "text-[var(--text-secondary)]"}`}>
                        {kg(s.loadKg)} kg × {s.reps}
                      </span>
                      <span className="shrink-0 font-mono text-[1rem] text-[var(--text-secondary)]">{effortLabel(session.effort, s)}</span>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
