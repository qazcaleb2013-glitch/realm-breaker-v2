"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useState, type ReactNode } from "react";
import { api, useRemote } from "@/lib/client";
import { isUnseen, useSeenAlerts, type AlertRow } from "@/lib/coach-alerts";
import { ThemeToggle } from "@/components/theme-toggle";
import { ThemePicker } from "@/components/theme-picker";
import { TapFeedback } from "@/components/tap-feedback";
import { BottomNavFocusGuard } from "@/components/focus-scroll-guard";
import { SyncManager } from "@/components/sync-manager";
import { PullToRefresh } from "@/components/pull-to-refresh";
import { VideoQueueList } from "@/components/offline-support";
import { confirmLogout } from "@/lib/sync";
import { LEADERBOARD_ENABLED, VIDEO_ENABLED } from "@/lib/features";
import { AppDrawer, DrawerHandle, useEdgeSwipe, type DrawerItem } from "@/components/app-drawer";
import { ICONS } from "@/components/rail-icons";
import { COACH_TABS, coachDrawer } from "@/lib/nav";

const NAV = {
  student: [
    { href: "/student", label: "今天", icon: ICONS.today },
    { href: "/student/history", label: "紀錄", icon: ICONS.history },
    { href: "/student/progress", label: "進度", icon: ICONS.progress },
  ],
  coach: COACH_TABS,
} as const;

function TabIcon({ d, active }: { d: string; active: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="19"
      height="19"
      fill="none"
      stroke="currentColor"
      strokeWidth={active ? 2.1 : 1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={d} />
    </svg>
  );
}

export function Shell({ role, children }: { role: "student" | "coach"; children: ReactNode }) {
  const path = usePathname();
  const items = NAV[role];
  // 教練：總覽分頁上的計數＝有幾位學員出現新的狀況（疼痛、RPE 偏高、太久沒練…）
  const { data: ov } = useRemote(
    () => (role === "coach" ? api<{ students: AlertRow[] }>("/api/coach/overview") : Promise.resolve(null)),
    `badge-${role}`,
  );
  const seen = useSeenAlerts();
  const unseen = path === "/coach/overview" ? 0 : (ov?.students ?? []).filter((s) => isUnseen(s, seen)).length;
  async function logout() {
    if (!confirmLogout()) return;
    await api("/api/auth/logout", { method: "POST", body: {} });
    window.location.href = "/";
  }
  const coachItems: DrawerItem[] = coachDrawer({ video: VIDEO_ENABLED, leaderboard: LEADERBOARD_ENABLED }).map(
    ({ match, ...d }) => ({
      ...d,
      active: match(path),
      ...(d.href === "/coach/overview" ? { badge: unseen, badgeLabel: unseen + " 位學員有新狀況" } : {}),
    }),
  );
  const [drawer, setDrawer] = useState(false);
  const [themeOpen, setThemeOpen] = useState(false);
  useEdgeSwipe(useCallback(() => setDrawer(true), []));

  const onDrawerOnlyPage =
    role === "coach" && !items.some((i) => i.href === path || (i.href !== "/" + role && path.startsWith(i.href)));

  return (
    <div className="rb-app mx-auto min-h-dvh max-w-2xl">
      <header className="rb-topbar">
        <DrawerHandle onClick={() => setDrawer(true)} open={drawer} active={onDrawerOnlyPage} />
        <span className="rb-topbar-title">{role === "coach" ? "COACH" : "REALM BREAKER"}</span>
        <span className="rb-topbar-tools">
          <ThemeToggle />
        </span>
      </header>
      <main className="px-5">
        <VideoQueueList />
        <div key={path} className="page-enter">
          {children}
        </div>
      </main>
      <TapFeedback />
      <BottomNavFocusGuard />
      <SyncManager />
      <PullToRefresh />
      <div className="rb-float-nav-wrap">
        <nav aria-label="主選單" className="rb-float-nav shell-nav">
          <ul>
            {items.map((i) => {
              const active = i.href === path || (i.href !== "/" + role && path.startsWith(i.href));
              return (
                <li key={i.href} className="flex-1">
                  <Link
                    href={i.href}
                    aria-current={active ? "page" : undefined}
                    className={"rb-float-tab" + (active ? " on" : "")}
                  >
                    <span className="relative inline-flex items-center justify-center">
                      <TabIcon d={i.icon} active={active} />
                      {i.href === "/coach/overview" && unseen > 0 && (
                        <span
                          aria-label={unseen + " 位學員有新狀況"}
                          className="absolute -right-2.5 -top-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--accent)] px-1 font-mono text-[10px] font-semibold leading-none text-white"
                        >
                          {unseen}
                        </span>
                      )}
                    </span>
                    <span>{i.label}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </div>
      {role === "coach" && (
        <AppDrawer
          open={drawer}
          onClose={() => setDrawer(false)}
          items={coachItems}
          title="教練"
          onLogout={logout}
          tools={
            <div className="w-full space-y-2">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setThemeOpen((v) => !v)}
                  aria-expanded={themeOpen}
                  className="rb-touch-btn px-3 text-xs font-medium"
                >
                  <span>外觀主題 (11 組)</span>
                  <span aria-hidden="true">{themeOpen ? "▴" : "▾"}</span>
                </button>
                <ThemeToggle />
              </div>
              {themeOpen && (
                <div className="max-h-48 overflow-y-auto overscroll-contain rounded-xl border border-line bg-bg p-2 pb-4 scroll-pb-4">
                  <ThemePicker />
                </div>
              )}
            </div>
          }
        />
      )}
    </div>
  );
}

/**
 * 統一頁首（RB-16 混合方向）：微標籤 kicker ＋ 26 至 28px 標題 ＋ 可選副標，右側最多放一個低調動作。
 */
export function PageHeader({
  kicker,
  title,
  sub,
  right,
}: {
  kicker?: string;
  title: ReactNode;
  sub?: ReactNode;
  right?: ReactNode;
}) {
  return (
    <div className="flex items-end justify-between gap-3 pb-1 pt-2.5">
      <div className="min-w-0">
        {kicker && <p className="rb-kicker">{kicker}</p>}
        <h1 className="rb-page-title mt-0.5 truncate">{title}</h1>
        {sub && <p className="mt-1 text-xs text-muted">{sub}</p>}
      </div>
      {right && <div className="flex shrink-0 items-center gap-2">{right}</div>}
    </div>
  );
}

export const Card = ({ children, className = "", id }: { children: ReactNode; className?: string; id?: string }) => (
  <section id={id} className={`surface rounded-[14px] border border-line p-4 ${className}`}>
    {children}
  </section>
);

export const Btn = ({
  variant = "primary",
  className = "",
  ...p
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "ghost" }) => (
  <button
    {...p}
    className={`min-h-11 rounded-[12px] px-4 py-2 text-sm font-medium disabled:opacity-50 ${
      variant === "primary"
        ? "btn-primary"
        : "border border-[var(--border-control)] bg-[var(--surface-control)] text-ink hover:bg-[var(--surface-control-hover)]"
    } ${className}`}
  />
);

export const Field = ({ label, children }: { label: string; children: ReactNode }) => (
  <label className="block text-xs text-muted">
    {label}
    <div className="mt-1 text-base text-ink">{children}</div>
  </label>
);

export const inputCls =
  "w-full min-h-11 rounded-[14px] border border-[var(--border-control-strong)] bg-[var(--surface-input)] px-3.5 py-2 text-ink";

/** 讀取中的灰色骨架（取代「讀取中…」文字）。 */
export function Skeleton({ rows = 3, className = "" }: { rows?: number; className?: string }) {
  return (
    <section className={`space-y-3 py-2 ${className}`} role="status" aria-label="讀取中">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="surface space-y-2 rounded-[14px] border border-line p-4">
          <div className="skeleton h-4 w-1/3" />
          <div className="skeleton h-3 w-full" />
          <div className="skeleton h-3 w-2/3" />
        </div>
      ))}
    </section>
  );
}

export function ErrorList({ message, details }: { message: string; details?: string[] }) {
  if (!message) return null;
  return (
    <div role="alert" className="rounded-xl bg-brand-soft p-3 text-sm text-brand">
      {message}
      {details && details.length > 0 && (
        <ul className="mt-1 list-disc pl-5">
          {details.map((d) => (
            <li key={d}>{d}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** 可收合的區塊：摘要在上，細節點開才展開，讓長頁面好掃。 */
export function Section({
  title,
  hint,
  defaultOpen = false,
  children,
}: {
  title: string;
  hint?: string;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  return (
    <details open={defaultOpen} className="group">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 rounded-[14px] border border-line bg-card px-4 py-2 [&::-webkit-details-marker]:hidden">
        <span>
          <span className="font-semibold">{title}</span>
          {hint && <span className="ml-2 text-xs text-muted">{hint}</span>}
        </span>
        <svg
          viewBox="0 0 24 24"
          width="18"
          height="18"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          className="shrink-0 text-muted transition-transform group-open:rotate-180"
          aria-hidden="true"
        >
          <path d="M6 9l6 6 6-6" />
        </svg>
      </summary>
      <div className="mt-3 space-y-4">{children}</div>
    </details>
  );
}

/** 收合區：預設收起，畫面只留最常用的，參考資料要看再打開。 */
/** lazy：第一次打開才載入裡面的內容（裡面的卡片會各自抓資料，收著時不用先抓）。 */
export function Fold({
  title,
  sub,
  children,
  defaultOpen = false,
  lazy = false,
}: {
  title: string;
  sub?: string;
  children: ReactNode;
  defaultOpen?: boolean;
  lazy?: boolean;
}) {
  const [opened, setOpened] = useState(defaultOpen);
  return (
    <details
      className="group rounded-[14px] border border-line bg-card"
      open={defaultOpen}
      onToggle={(e) => {
        if ((e.currentTarget as HTMLDetailsElement).open) setOpened(true);
      }}
    >
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 px-4 py-3">
        <span className="min-w-0">
          <b>{title}</b>
          {sub && <span className="ml-2 text-xs text-muted">{sub}</span>}
        </span>
        <span className="shrink-0 text-muted transition-transform group-open:rotate-180" aria-hidden>
          ▾
        </span>
      </summary>
      <div className="space-y-4 border-t border-line p-3">{!lazy || opened ? children : null}</div>
    </details>
  );
}
