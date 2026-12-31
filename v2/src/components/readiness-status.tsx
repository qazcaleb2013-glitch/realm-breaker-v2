"use client";

import Link from "next/link";
import { api, useRemote } from "@/lib/client";
import { todayTaipei } from "@/lib/dates";
import type { Readiness } from "@/lib/types";

/** 今天頁的「身體狀態」卡：晨檢維持選填，缺漏時只顯示未記錄，不提醒或催促學員填寫。 */
export function ReadinessStatusCard() {
  const { data } = useRemote(() => api<{ readiness: Readiness[] }>("/api/student/readiness"), "readiness-status");
  if (!data) return null;
  const today = todayTaipei();
  const row = data.readiness.find((r) => r.date === today);
  const bits = row ? [
    row.sleepHours != null && `睡眠 ${row.sleepHours} 小時`,
    row.bodyweightKg != null && `體重 ${row.bodyweightKg} kg`,
    row.hrv != null && `HRV ${row.hrv}`,
    row.soreness != null && `痠痛 ${row.soreness}/5`,
    row.stress != null && `壓力 ${row.stress}/5`,
    row.bodyFeel != null && `體感 ${row.bodyFeel}/5`,
  ].filter(Boolean) as string[] : [];
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-card p-3">
      <div className="min-w-0 text-sm">
        <p className="font-medium">身體狀態 <span className={row ? "text-ok" : "text-muted"}>{row ? "已記錄" : "未記錄"}</span></p>
        <p className="break-words text-xs text-muted">{row ? (bits.join("・") || "已儲存") : "選填（睡眠、體重、HRV 等）"}</p>
      </div>
      <Link href="/student/checkin?edit=1" className="shrink-0 rounded-lg border border-line bg-bg px-3 py-2 text-sm font-medium">{row ? "修改" : "記錄"}</Link>
    </div>
  );
}
