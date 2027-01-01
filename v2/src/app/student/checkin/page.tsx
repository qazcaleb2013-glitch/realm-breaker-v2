"use client";

import { Suspense, useState } from "react";
import { PainReportCard } from "@/components/pain-panel";
import { ReadinessForm } from "@/components/readiness-form";
import { PageHeader, Skeleton } from "@/components/shell";
import { api, useRemote } from "@/lib/client";
import type { ReadinessLight } from "@/lib/readiness-light";

const LIGHT_HEADER: Record<ReadinessLight["color"], { dot: string; label: string }> = {
  green: { dot: "bg-[var(--status-ok)]", label: "綠燈 · 照課表練" },
  yellow: { dot: "bg-[var(--status-watch)]", label: "黃燈 · 適度調整" },
  red: { dot: "bg-[var(--status-alert)]", label: "紅燈 · 建議減量" },
};

/** 學員選填的身體狀態（晨檢）頁面，不催促不提醒，缺漏資料一律顯示未記錄。 */
export default function CheckInPage() {
  return (
    <Suspense fallback={<Skeleton />}>
      <CheckIn />
    </Suspense>
  );
}

function CheckIn() {
  const [lightVersion, setLightVersion] = useState(0);
  const { data: lightData } = useRemote(
    () => api<{ light: ReadinessLight | null }>("/api/student/light"),
    `checkin-light-${lightVersion}`,
  );
  const light = lightData?.light ?? null;
  const status = light ? LIGHT_HEADER[light.color] : { dot: "bg-[var(--text-dim)]", label: "尚未記錄" };

  return (
    <div className="space-y-4 pb-10">
      <PageHeader
        kicker="MORNING CHECK-IN"
        title="身體狀態"
        right={
          <span className="inline-flex items-center gap-2 font-mono text-xs text-[var(--text-secondary)]">
            <span className={`h-1.5 w-1.5 rounded-full ${status.dot}`} aria-hidden="true" />
            <span>{status.label}</span>
          </span>
        }
      />
      <ReadinessForm onSaved={() => setLightVersion((v) => v + 1)} />
      <PainReportCard />
    </div>
  );
}
