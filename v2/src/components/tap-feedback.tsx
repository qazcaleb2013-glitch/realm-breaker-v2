"use client";

import { useEffect } from "react";
import { haptic } from "@/lib/haptics";

const TAPPABLE = 'button:not(:disabled), a[href], [role="button"], [role="radio"], [role="tab"]';

/** 點任何按鈕、分頁、連結時輕震一下（設定可關）。 */
export function TapFeedback() {
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const t = e.target as Element | null;
      if (t?.closest?.(TAPPABLE)) haptic("tap");
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);
  return null;
}
