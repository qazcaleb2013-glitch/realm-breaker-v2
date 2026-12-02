import { Suspense } from "react";
import type { Metadata } from "next";
import { CoachWeekPlan } from "@/components/coach-week-plan";

export const metadata: Metadata = { title: "課表" };

export default function CoachPlanPage() {
  return (
    <Suspense fallback={<p className="px-4 py-6 text-sm text-muted-foreground">正在讀取課表…</p>}>
      <CoachWeekPlan />
    </Suspense>
  );
}
