import { Suspense } from "react";
import type { Metadata } from "next";
import { CoachBoard } from "@/components/coach-board";

export const metadata: Metadata = { title: "教練覆核" };

export default function CoachPage() {
  return (
    <Suspense
      fallback={<p className="px-4 py-6 text-sm text-muted-foreground">正在讀取學員課表…</p>}
    >
      <CoachBoard />
    </Suspense>
  );
}
