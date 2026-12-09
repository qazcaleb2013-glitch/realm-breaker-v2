"use client";

import { useEffect, useRef, useState } from "react";
import { refreshAll } from "@/lib/client";
import { haptic } from "@/lib/haptics";
import { syncAll } from "@/lib/sync";

const TRIGGER = 72;
const MAX = 110;

/** 在頁面最上方往下拉：先補送手機裡的資料，再把畫面上的資料全部重抓。 */
export function PullToRefresh() {
  const [pull, setPull] = useState(0);
  const [busy, setBusy] = useState(false);
  const start = useRef<{ y: number; x: number } | null>(null);
  const armed = useRef(false);
  const pullRef = useRef(0);

  useEffect(() => {
    const onStart = (e: TouchEvent) => {
      const el = e.target as Element | null;
      if (window.scrollY > 2 || e.touches.length !== 1 || el?.closest?.("input, textarea, select, [role=dialog], [data-noswipe]")) { start.current = null; return; }
      start.current = { y: e.touches[0].clientY, x: e.touches[0].clientX };
      armed.current = false;
    };
    const onMove = (e: TouchEvent) => {
      if (!start.current) return;
      const dy = e.touches[0].clientY - start.current.y;
      const dx = Math.abs(e.touches[0].clientX - start.current.x);
      if (dy <= 0 || dx > dy || window.scrollY > 2) { if (pullRef.current) { pullRef.current = 0; setPull(0); } return; }
      const d = Math.min(MAX, dy * 0.55);
      if (d >= TRIGGER && !armed.current) { armed.current = true; haptic("tap"); }
      if (d < TRIGGER) armed.current = false;
      pullRef.current = d;
      setPull(d);
    };
    const onEnd = () => {
      if (!start.current) return;
      start.current = null;
      const go = pullRef.current >= TRIGGER;
      pullRef.current = 0;
      setPull(0);
      if (!go) return;
      setBusy(true);
      void syncAll().catch(() => undefined).finally(() => {
        refreshAll();
        setTimeout(() => setBusy(false), 700);
      });
    };
    window.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchmove", onMove, { passive: true });
    window.addEventListener("touchend", onEnd, { passive: true });
    window.addEventListener("touchcancel", onEnd, { passive: true });
    return () => {
      window.removeEventListener("touchstart", onStart);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onEnd);
      window.removeEventListener("touchcancel", onEnd);
    };
  }, []);

  const shown = busy ? TRIGGER * 0.75 : pull;
  if (shown <= 4) return null;
  const ready = pull >= TRIGGER;
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 top-0 z-40 flex justify-center" style={{ transform: `translateY(${shown - 36}px)`, transition: pull ? "none" : "transform .2s ease" }}>
      <div className="flex items-center gap-2 rounded-full border border-line bg-card px-3 py-1.5 text-xs font-medium shadow-md">
        <span className={busy ? "ptr-spin inline-block" : "inline-block transition-transform"} style={busy ? undefined : { transform: `rotate(${ready ? 180 : (pull / TRIGGER) * 180}deg)` }}>↓</span>
        {busy ? "更新中…" : ready ? "放開更新" : "往下拉更新"}
      </div>
    </div>
  );
}
