"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { Skeleton } from "@/components/shell";
import { PlanWeek } from "@/components/plan-week";

/** 排課頁：開新週期、排未來的週、推進策略與週期設定。從總覽點進來時帶 ?studentId=，直接選好那位學員。 */
export default function PlanPageRoute() {
  return <Suspense fallback={<Skeleton />}><PlanPageInner /></Suspense>;
}

function PlanPageInner() {
  const fromUrl = useSearchParams().get("studentId") ?? "";
  return <PlanWeek initialStudentId={fromUrl} />;
}
