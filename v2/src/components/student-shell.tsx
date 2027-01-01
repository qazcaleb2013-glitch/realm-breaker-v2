"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useState, type ReactNode } from "react";
import { OfflineBanner, WarmOffline } from "@/components/offline-support";
import { SyncManager } from "@/components/sync-manager";
import { PullToRefresh } from "@/components/pull-to-refresh";
import { Onboarding } from "@/components/onboarding";
import { AppDrawer, DrawerHandle, useEdgeSwipe } from "@/components/app-drawer";
import { api, useRemote } from "@/lib/client";
import { STUDENT_DRAWER, STUDENT_TABS, studentMenuActive } from "@/lib/nav";
import { confirmLogout } from "@/lib/sync";
import { GymToggle, ThemeToggle } from "@/components/theme-toggle";
import { TapFeedback } from "@/components/tap-feedback";
import { BottomNavFocusGuard } from "@/components/focus-scroll-guard";

type IconName = "today" | "history" | "learn" | "menu" | "progress" | "me";

export function NavIcon({ name, active = false }: { name: IconName; active?: boolean }) {
  const common = {
    width: 19,
    height: 19,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: active ? 2.1 : 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };
  if (name === "today") return <svg {...common}><path d="M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11" /></svg>;
  if (name === "history") return <svg {...common}><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M4 10h16M9 3v4M15 3v4" /></svg>;
  if (name === "learn") return <svg {...common}><path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H11v15H5.5A1.5 1.5 0 0 0 4 20.5zM20 5.5A1.5 1.5 0 0 0 18.5 4H13v15h5.5a1.5 1.5 0 0 1 1.5 1.5z" /></svg>;
  if (name === "menu") return <svg {...common}><path d="M4 7h16M4 12h16M4 17h16" /></svg>;
  if (name === "progress") return <svg {...common}><path d="M4 19h16M6 15l4-4 3 3 5-6" /></svg>;
  return <svg {...common}><circle cx="12" cy="8" r="4" /><path d="M4 20a8 8 0 0 1 16 0" /></svg>;
}

/** 團隊標誌（遮罩上色）。 */
export function Logo({ className = "" }: { className?: string }) {
  return (
    <div role="img" aria-label="Realm Breaker" className={`logo-badge ${className}`}>
      <div className="logo-mask" />
    </div>
  );
}

/**
 * 學員端外殼（RB-16 混合方向）：
 * - 頂部不透明頁首：左上抽屜鈕（含官方 Logo，一鍵開啟身體狀態、學習、我的設定與大字模式）、中品牌標、右深淺切換。
 * - 底部漂浮柔角膠囊導覽：今天／紀錄／進度 3 頁籤，單頁籤 46px 高，底部預留足夠空間不遮內容。
 */
export function StudentShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const [drawer, setDrawer] = useState(false);
  useEdgeSwipe(useCallback(() => setDrawer(true), []));
  const { data: me } = useRemote(() => api<{ name: string }>("/api/me"), "me-drawer");
  async function logout() {
    if (!confirmLogout()) return;
    try {
      await api("/api/auth/logout", { method: "POST", body: {} });
    } catch {
      /* 沒網路也先回登入頁 */
    }
    window.location.href = "/";
  }
  const drawerItems = STUDENT_DRAWER.map(({ match, ...d }) => ({ ...d, active: match(path) }));

  return (
    <div className="rb-app mx-auto min-h-dvh max-w-2xl">
      <header className="rb-topbar">
        <DrawerHandle onClick={() => setDrawer(true)} open={drawer} active={studentMenuActive(path)} />
        <span className="rb-topbar-title">REALM BREAKER</span>
        <span className="rb-topbar-tools">
          <ThemeToggle />
        </span>
      </header>
      <main className="px-5">
        <OfflineBanner />
        <div key={path} className="page-enter">
          {children}
        </div>
      </main>
      <WarmOffline />
      <TapFeedback />
      <BottomNavFocusGuard />
      <SyncManager />
      <PullToRefresh />
      {path === "/student" && <Onboarding />}
      <div className="rb-float-nav-wrap">
        <nav aria-label="主選單" className="rb-float-nav shell-nav">
          <ul>
            {STUDENT_TABS.map((i) => {
              const active = i.match(path);
              return (
                <li key={i.href} className="flex-1">
                  <Link
                    href={i.href}
                    aria-current={active ? "page" : undefined}
                    className={"rb-float-tab" + (active ? " on" : "")}
                  >
                    <NavIcon name={i.icon} active={active} />
                    <span>{i.label}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </div>
      <AppDrawer
        open={drawer}
        onClose={() => setDrawer(false)}
        items={drawerItems}
        title={me?.name}
        onLogout={logout}
        tools={
          <>
            <GymToggle />
            <ThemeToggle />
          </>
        }
      />
    </div>
  );
}
