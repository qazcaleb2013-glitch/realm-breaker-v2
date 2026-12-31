"use client";

import { FlagBadge, type FlagTone } from "@/components/flag-badge";
import { api, useRemote } from "@/lib/client";
import type { ReadinessLight } from "@/lib/readiness-light";

const LIGHT_META: Record<ReadinessLight["color"], { tone: FlagTone; circle: string; label: string }> = {
  green: { tone: "green", circle: "border-ok/40 bg-ok/15 text-ok", label: "綠燈" },
  yellow: { tone: "yellow", circle: "border-warn/45 bg-warn/15 text-warn", label: "黃燈" },
  red: { tone: "red", circle: "border-[#ef4444]/45 bg-[#ef4444]/15 text-danger", label: "紅燈" },
};

/** 今天的準備度紅黃綠燈（填完今天狀態才會有）。version 變了就重新讀。 */
export function ReadinessLightCard({ version }: { version?: string }) {
  const { data } = useRemote(() => api<{ light: ReadinessLight | null }>("/api/student/light"), `light|${version ?? ""}`);
  const l = data?.light;
  if (!l) return null;
  const meta = LIGHT_META[l.color];
  return (
    <div className="flex items-center gap-3 rounded-xl border border-line bg-card p-3">
      <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full border text-sm font-extrabold ${meta.circle}`}>
        {meta.label}
      </div>
      <div className="min-w-0 text-sm">
        <p className="font-semibold">{l.advice}</p>
        {l.reasons.length > 0 && <p className="text-xs text-muted">{l.reasons.join("・")}</p>}
        <p className="text-[11px] text-muted">只是參考，不會自動改重量</p>
      </div>
    </div>
  );
}

/** 教練總覽用的紅黃綠燈旗標（與品牌橘分離） */
export function LightDot({ color }: { color: ReadinessLight["color"] }) {
  const meta = LIGHT_META[color];
  return <FlagBadge tone={meta.tone} label={meta.label} />;
}
