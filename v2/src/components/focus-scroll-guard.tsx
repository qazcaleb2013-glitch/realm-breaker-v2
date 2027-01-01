"use client";

import { useEffect } from "react";
import { computeFocusScrollDelta } from "@/lib/bottom-clearance";

/**
 * 監聽表單欄位的 focusin，確保取得焦點的 input / textarea / select
 * 不會被漂浮底部導覽列、位於導覽上方的 sticky/fixed 操作列或頂部頁首遮擋。
 */
export function BottomNavFocusGuard() {
  useEffect(() => {
    let rafId = 0;

    const handleFocusIn = (e: FocusEvent) => {
      const target = e.target;
      if (
        !(
          target instanceof HTMLInputElement ||
          target instanceof HTMLTextAreaElement ||
          target instanceof HTMLSelectElement
        )
      ) {
        return;
      }
      if (target.closest('[role="dialog"]')) return;
      if (!target.closest(".rb-app main")) return;

      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        const rect = target.getBoundingClientRect();
        if (rect.width === 0 && rect.height === 0) return;

        const topbar = document.querySelector<HTMLElement>(".rb-topbar");
        const stickyBelowTop = document.querySelector<HTMLElement>(".rb-sticky-below-top");
        let safeTop = topbar ? topbar.getBoundingClientRect().bottom : 0;
        if (stickyBelowTop) {
          const stRect = stickyBelowTop.getBoundingClientRect();
          if (stRect.bottom > safeTop && stRect.top <= safeTop + 8) {
            safeTop = stRect.bottom;
          }
        }

        let safeBottom = window.innerHeight;
        const obstructions = document.querySelectorAll<HTMLElement>(
          ".rb-float-nav, .rb-sticky-bottom-bar, .rb-fixed-above-nav",
        );
        obstructions.forEach((el) => {
          const r = el.getBoundingClientRect();
          if (r.height > 0 && r.top > safeTop && r.top < safeBottom) {
            safeBottom = r.top;
          }
        });

        const delta = computeFocusScrollDelta({
          targetTop: rect.top,
          targetBottom: rect.bottom,
          safeTop,
          safeBottom,
          gap: 16,
        });
        if (delta !== 0) {
          const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
          window.scrollBy({ top: delta, behavior: reduced ? "auto" : "smooth" });
        }
      });
    };

    document.addEventListener("focusin", handleFocusIn, { passive: true });
    return () => {
      cancelAnimationFrame(rafId);
      document.removeEventListener("focusin", handleFocusIn);
    };
  }, []);

  return null;
}
