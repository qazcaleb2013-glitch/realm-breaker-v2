"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { CoachChrome } from "@/components/coach-nav";
import { CoachStudents } from "@/components/coach-students";
import { api } from "@/lib/api-client";

export function CoachSettings() {
  const router = useRouter();

  async function logout() {
    await api("/api/auth/logout", { method: "POST" });
    router.replace("/");
  }

  return (
    <CoachChrome title="設定">
      <div className="grid gap-3">
        <Link href="/coach/news" className="glass-card flex h-12 items-center px-4 text-[15px]">
          訓練新聞
        </Link>
        <Link href="/coach/calendar" className="glass-card flex h-12 items-center px-4 text-[15px]">
          比賽月曆
        </Link>
        <button type="button" className="glass-card h-12 text-[15px]" onClick={() => void logout()}>
          登出
        </button>
      </div>
      <CoachStudents />
    </CoachChrome>
  );
}
