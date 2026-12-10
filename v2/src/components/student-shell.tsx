"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useState, type ReactNode } from "react";
import { OfflineBanner, WarmOffline } from "@/components/offline-support";
import { SyncManager } from "@/components/sync-manager";
import { PullToRefresh } from "@/components/pull-to-refresh";
import { Onboarding } from "@/components/onboarding";
import { AppDrawer, DrawerHandle, useEdgeSwipe } from "@/components/app-drawer";
import { ICONS } from "@/components/rail-icons";
import { api, useRemote } from "@/lib/client";
import { confirmLogout } from "@/lib/sync";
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
  const [drawer, setDrawer] = useState(false);
  useEdgeSwipe(useCallback(() => setDrawer(true), []));
  const { data: me } = useRemote(() => api<{ name: string }>("/api/me"), "me-drawer");
  async function logout() {
    if (!confirmLogout()) return;
    try { await api("/api/auth/logout", { method: "POST", body: {} }); } catch { /* 沒網路也先回登入頁 */ }
    window.location.href = "/";
  }
  const drawerItems = [
    { href: "/student", label: "今天", en: "TODAY", icon: ICONS.today, active: path === "/student" },
    { href: "/student/checkin?edit=1", label: "身體狀態", en: "STATUS", icon: ICONS.status, active: path === "/student/checkin" },
    { href: "/student/history", label: "紀錄", en: "LOG", icon: ICONS.history, active: path.startsWith("/student/history") },
    { href: "/student/progress", label: "進度", en: "PROGRESS", icon: ICONS.progress, active: path.startsWith("/student/progress") },
    { href: "/student/technique", label: "學習", en: "LEARN", icon: ICONS.learn, active: path.startsWith("/student/technique") },
    { href: "/student/settings", label: "我的設定", en: "SETTINGS", icon: ICONS.settings, active: path.startsWith("/student/settings") },
  ];
  return (
    <div className="rb-app mx-auto min-h-dvh max-w-2xl pb-[calc(5.5rem+env(safe-area-inset-bottom))]">
      <header className="rb-topbar">
        <DrawerHandle onClick={() => setDrawer(true)} open={drawer} />
        <span className="rb-topbar-title">REALM BREAKER</span>
        <span className="rb-topbar-tools"><GymToggle /><ThemeToggle /></span>
      </header>
      <main className="px-4"><OfflineBanner /><div key={path} className="page-enter">{children}</div></main>
      <WarmOffline />
      <TapFeedback />
      <SyncManager />
      <PullToRefresh />
      {path === "/student" && <Onboarding />}
      <nav aria-label="主選單" className="rb-tabs shell-nav fixed inset-x-0 bottom-0 z-20 pb-[env(safe-area-inset-bottom)]">
        <ul className="mx-auto flex max-w-2xl">
          {NAV.map((i) => {
            const active = i.match(path);
            return (
              <li key={i.href} className="flex-1">
                <Link href={i.href} aria-current={active ? "page" : undefined}
                  className={"rb-tab flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-bold" + (active ? " on" : "")}>
                  <NavIcon name={i.icon} />
                  {i.label}
                </Link>
              </li>
            );
          })}
          <li className="flex-1">
            <button type="button" onClick={() => setDrawer(true)} aria-haspopup="dialog" aria-expanded={drawer}
              className={"rb-tab flex min-h-14 w-full flex-col items-center justify-center gap-0.5 text-[11px] font-bold" + (/^\/student\/(progress|settings)/.test(path) ? " on" : "")}>
              <NavIcon name="menu" />
              選單
            </button>
          </li>
        </ul>
      </nav>
      <AppDrawer open={drawer} onClose={() => setDrawer(false)} items={drawerItems} title={me?.name} onLogout={logout} tools={<><GymToggle /><ThemeToggle /></>} />
    </div>
  );
}
