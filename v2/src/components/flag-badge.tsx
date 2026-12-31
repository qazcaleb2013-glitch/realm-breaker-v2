"use client";

import type { ReactNode } from "react";

export type FlagTone = "green" | "yellow" | "red" | "info" | "none";

export interface FlagToneStyle {
  badge: string;
  dot: string;
  border: string;
  defaultLabel: string;
}

/**
 * 全站共用的綠 / 黃 / 紅狀態旗標樣式，嚴格獨立於品牌橘 #FF5A1F。
 * 任何狀態提示皆以「實心色點 + 清楚文字」呈現，兼顧色弱與強光辨識。
 */
export const FLAG_TONE_STYLE: Record<FlagTone, FlagToneStyle> = {
  green: {
    badge: "border border-ok/35 bg-ok/15 text-ok",
    dot: "bg-ok",
    border: "border-ok/35",
    defaultLabel: "正常",
  },
  yellow: {
    badge: "border border-warn/40 bg-warn/15 text-warn",
    dot: "bg-warn",
    border: "border-warn/35",
    defaultLabel: "留意",
  },
  red: {
    badge: "border border-[#ef4444]/45 bg-[#ef4444]/15 text-danger",
    dot: "bg-[#ef4444]",
    border: "border-[#ef4444]/45",
    defaultLabel: "警示",
  },
  info: {
    badge: "border border-info/40 bg-info/15 text-info",
    dot: "bg-info",
    border: "border-info/35",
    defaultLabel: "資訊",
  },
  none: {
    badge: "border border-line bg-sub text-muted",
    dot: "bg-muted/50",
    border: "border-line",
    defaultLabel: "無資料",
  },
};

export function FlagBadge({
  tone,
  label,
  children,
  className = "",
  dot = true,
}: {
  tone: FlagTone;
  label?: string;
  children?: ReactNode;
  className?: string;
  dot?: boolean;
}) {
  const st = FLAG_TONE_STYLE[tone];
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-bold leading-tight whitespace-nowrap ${st.badge} ${className}`}
    >
      {dot && <span className={`h-2 w-2 shrink-0 rounded-full ${st.dot}`} aria-hidden="true" />}
      {children ?? label ?? st.defaultLabel}
    </span>
  );
}
