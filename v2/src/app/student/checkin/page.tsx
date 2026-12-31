"use client";

import { Suspense, useState } from "react";
import { FlagBadge, type FlagTone } from "@/components/flag-badge";
import { PainReportCard } from "@/components/pain-panel";
import { ReadinessForm } from "@/components/readiness-form";
import { Skeleton } from "@/components/shell";
import { api, useRemote } from "@/lib/client";
import type { ReadinessLight } from "@/lib/readiness-light";

const LIGHT_HEADER: Record<ReadinessLight["color"], { tone: FlagTone; label: string }> = {
  green: { tone: "green", label: "綠燈・照課表練" },
  yellow: { tone: "yellow", label: "黃燈・適度調整" },
  red: { tone: "red", label: "紅燈・建議減量" },
};

/** 學員選填的身體狀態（晨檢）頁面，不強制攔截登入，缺漏資料一律顯示未記錄。 */
export default function CheckInPage() {
  return <Suspense fallback={<Skeleton />}><CheckIn /></Suspense>;
}

function CheckIn() {
  const [lightVersion, setLightVersion] = useState(0);
  const { data: lightData } = useRemote(
    () => api<{ light: ReadinessLight | null }>("/api/student/light"),
    `checkin-light-${lightVersion}`,
  );
  const light = lightData?.light ?? null;
  const badge = light ? LIGHT_HEADER[light.color] : { tone: "none" as FlagTone, label: "尚未記錄" };

  return (
    <div className="space-y-3 pb-6">
      <div className="flex items-end justify-between gap-2 pt-1">
        <div>
          <p className="rb-kicker">MORNING CHECK-IN</p>
          <h1 className="text-xl font-extrabold leading-tight">身體狀態</h1>
        </div>
        <FlagBadge tone={badge.tone} label={badge.label} className="px-2.5 py-1 text-xs" />
      </div>
      <ReadinessForm onSaved={() => setLightVersion((v) => v + 1)} />
      <PainReportCard />
    </div>
  );
}
