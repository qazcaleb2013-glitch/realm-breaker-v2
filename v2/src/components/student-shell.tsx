"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { EDGE_PX, StudentDrawer } from "@/components/student-drawer";
import { OfflineBanner, WarmOffline } from "@/components/offline-support";
import { SyncManager } from "@/components/sync-manager";
import { PullToRefresh } from "@/components/pull-to-refresh";
import { Onboarding } from "@/components/onboarding";
import { GymToggle, ThemeToggle } from "@/components/theme-toggle";
import { AppRail, ICONS, PageHead, RailIcon, type RailItem } from "@/components/app-rail";
import { TapFeedback } from "@/components/tap-feedback";

type IconName = "today" | "history" | "learn" | "menu" | "progress" | "me";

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
  const items: RailItem[] = [
    { href: "/student", label: "今天", en: "TODAY", icon: ICONS.today, active: path === "/student" },
    { href: "/student/checkin?edit=1", label: "狀態", en: "STATUS", icon: ICONS.status, active: path === "/student/checkin" },
    { href: "/student/history", label: "紀錄", en: "LOG", icon: ICONS.history, active: path.startsWith("/student/history") },
    { href: "/student/progress", label: "進度", en: "PROGRESS", icon: ICONS.progress, active: path.startsWith("/student/progress") },
    { href: "/student/technique", label: "學習", en: "LEARN", icon: ICONS.learn, active: path.startsWith("/student/technique") },
    { href: "/student/settings", label: "設定", en: "SETTINGS", icon: ICONS.settings, active: path.startsWith("/student/settings") },
  ];
  const cur = items.find((i) => i.active) ?? items[0];
  return (
    <div className="rb-app">
      <AppRail
        label="學員選單"
        items={items}
        footer={
          <button type="button" onClick={() => setDrawer(true)} aria-haspopup="dialog" aria-expanded={drawer} className="rb-rail-item" title="更多">
            <span className="rb-rail-ic"><RailIcon d={ICONS.menu} /></span>
            <span className="rb-rail-lb">更多</span>
            <span className="rb-rail-en">MORE</span>
          </button>
        }
      />
      <div className="rb-content pb-[calc(2rem+env(safe-area-inset-bottom))]">
        <div className="mx-auto max-w-2xl">
          {hero ? (
            <header className="rb-hero">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/rb-logo.svg" alt="Realm Breaker" width={855} height={1086} className="rb-hero-logo" />
              <span className="rb-hero-tools"><GymToggle /><ThemeToggle /></span>
            </header>
          ) : (
            <PageHead en={cur.en} title={cur.label} right={<><GymToggle /><ThemeToggle /></>} />
          )}
          <main className="px-3"><OfflineBanner /><div key={path} className="page-enter">{children}</div></main>
        </div>
      </div>
      <WarmOffline />
      <TapFeedback />
      <SyncManager />
      <PullToRefresh />
      {path === "/student" && <Onboarding />}
      <StudentDrawer open={drawer} onClose={() => setDrawer(false)} path={path} />
    </div>
  );
}
