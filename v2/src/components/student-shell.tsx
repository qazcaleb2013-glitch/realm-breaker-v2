"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { EDGE_PX, StudentDrawer } from "@/components/student-drawer";
import { OfflineBanner, WarmOffline } from "@/components/offline-support";
import { SyncManager } from "@/components/sync-manager";
import { PullToRefresh } from "@/components/pull-to-refresh";
import { Onboarding } from "@/components/onboarding";
import { GymToggle, ThemeToggle } from "@/components/theme-toggle";
import { TapFeedback } from "@/components/tap-feedback";

type IconName = "today" | "history" | "learn" | "menu" | "progress" | "me";
const NAV: { href: string; label: string; icon: IconName; match: (p: string) => boolean }[] = [
  { href: "/student", label: "今天", icon: "today", match: (p) => p === "/student" || p === "/student/checkin" },
  { href: "/student/history", label: "紀錄", icon: "history", match: (p) => p.startsWith("/student/history") },
  { href: "/student/technique", label: "學習", icon: "learn", match: (p) => p.startsWith("/student/technique") },
];

export function NavIcon({ name }: { name: IconName }) {
  const common = { width: 22, height: 22, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
  if (name === "today") return <svg {...common}><path d="M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11" /></svg>;
  if (name === "history") return <svg {...common}><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M4 10h16M9 3v4M15 3v4" /></svg>;
  if (name === "learn") return <svg {...common}><path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H11v15H5.5A1.5 1.5 0 0 0 4 20.5zM20 5.5A1.5 1.5 0 0 0 18.5 4H13v15h5.5a1.5 1.5 0 0 1 1.5 1.5z" /></svg>;
  if (name === "menu") return <svg {...common}><path d="M4 7h16M4 12h16M4 17h16" /></svg>;
  if (name === "progress") return <svg {...common}><path d="M4 19h16M6 15l4-4 3 3 5-6" /></svg>;
  return <svg {...common}><circle cx="12" cy="8" r="4" /><path d="M4 20a8 8 0 0 1 16 0" /></svg>;
}

/** 團隊標誌（遮罩上色，預設品牌紅）。 */
export function Logo({ className = "" }: { className?: string }) {
  return (
    <div role="img" aria-label="Realm Breaker" className={`logo-badge ${className}`}>
      <div className="logo-mask" />
    </div>
  );
}

/**
 * 學員端外殼：精簡標題列（左：深淺切換、中：標誌）＋ 底部固定四個分頁，單手拇指就按得到。
 * 登入後第一個畫面（今天的狀態）用大標誌。
 */
export function StudentShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const hero = path === "/student/checkin";
  const [drawer, setDrawer] = useState(false);
  // 從左邊邊緣往右滑 → 打開側欄（其他地方的左右滑照舊，例如換天）
  const edge = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => {
    const start = (e: TouchEvent) => { const t = e.touches[0]; edge.current = e.touches.length === 1 && t.clientX <= EDGE_PX ? { x: t.clientX, y: t.clientY } : null; };
    const end = (e: TouchEvent) => {
      const s0 = edge.current; edge.current = null;
      if (!s0) return;
      const t = e.changedTouches[0];
      if (t.clientX - s0.x > 60 && Math.abs(t.clientY - s0.y) < 50) setDrawer(true);
    };
    window.addEventListener("touchstart", start, { passive: true });
    window.addEventListener("touchend", end, { passive: true });
    return () => { window.removeEventListener("touchstart", start); window.removeEventListener("touchend", end); };
  }, []);
  return (
    <div className="mx-auto min-h-dvh max-w-2xl pb-[calc(5.5rem+env(safe-area-inset-bottom))]">
      <header className={`relative flex flex-col items-center px-4 ${hero ? "gap-2 pb-3 pt-9" : "gap-1 pb-2 pt-3"}`}>
        <GymToggle className="absolute left-2 top-1.5" />
        <ThemeToggle className="absolute right-2 top-1.5" />
        <Logo className={hero ? "w-32" : "w-10"} />
        {hero ? (
          <div className="text-center">
            <p className="text-lg font-bold tracking-wide">力量訓練紀錄</p>
            <p className="text-[11px] tracking-[0.25em] text-muted">REALM BREAKER</p>
          </div>
        ) : null}
      </header>
      <main className="px-4"><OfflineBanner /><div key={path} className="page-enter">{children}</div></main>
      <WarmOffline />
      <TapFeedback />
      <SyncManager />
      <PullToRefresh />
      {path === "/student" && <Onboarding />}
      <nav aria-label="主選單" className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
        <ul className="mx-auto flex max-w-2xl">
          {NAV.map((i) => {
            const active = i.match(path);
            return (
              <li key={i.href} className="flex-1">
                <Link href={i.href} aria-current={active ? "page" : undefined}
                  className={`flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${active ? "text-brand" : "text-muted"}`}>
                  <NavIcon name={i.icon} />
                  {i.label}
                </Link>
              </li>
            );
          })}
          <li className="flex-1">
            <button type="button" onClick={() => setDrawer(true)} aria-haspopup="dialog" aria-expanded={drawer}
              className={`flex min-h-14 w-full flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${/^\/student\/(progress|settings)/.test(path) ? "text-brand" : "text-muted"}`}>
              <NavIcon name="menu" />
              選單
            </button>
          </li>
        </ul>
      </nav>
      <StudentDrawer open={drawer} onClose={() => setDrawer(false)} path={path} />
    </div>
  );
}
