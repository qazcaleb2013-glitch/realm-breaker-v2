"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";
import { BrandMark } from "@/components/brand-mark";
import { Button } from "@/components/ui/button";

const STUDENT_NAV = [
  { href: "/student", label: "今日課表", short: "課表", icon: "M6.5 6.5h11M6.5 17.5h11M3 9.5v5M21 9.5v5M6.5 4v16M17.5 4v16" },
  { href: "/student/progress", label: "進度", short: "進度", icon: "M22 7l-8.5 8.5-5-5L2 17M16 7h6v6" },
  { href: "/student/calendar", label: "行事曆", short: "行事曆", icon: "M3 6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM16 2v4M8 2v4M3 10h18" },
  { href: "/student/news", label: "訓練新聞", short: "新聞", icon: "M4 4h16v16H4zM8 8h8M8 12h8M8 16h5" },
  { href: "/student/settings", label: "設定", short: "我的", icon: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 4-6 8-6s8 2 8 6" },
];

const isActive = (pathname: string, href: string) =>
  pathname === href || (href !== "/student" && pathname.startsWith(href + "/"));

const subscribeNoop = () => () => {};

/** 手機版學生選單：固定在畫面底部。用 portal 掛到 body，避免進場動畫的 transform 讓 fixed 失效。 */
export function StudentBottomNav() {
  const pathname = usePathname();
  const mounted = useSyncExternalStore(subscribeNoop, () => true, () => false);
  if (!mounted) return null;
  return createPortal(
    <nav
      aria-label="學生頁面"
      className="student-bottom-nav fixed inset-x-0 bottom-0 z-30 border-t border-white/10 bg-black/90 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
    >
      <div className="mx-auto grid max-w-xl grid-cols-5">
        {STUDENT_NAV.map((item) => {
          const active = isActive(pathname, item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`flex min-h-14 flex-col items-center justify-center gap-1 text-[11px] ${
                active ? "font-semibold text-brand" : "text-muted-foreground"
              }`}
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" className="size-[22px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d={item.icon} />
              </svg>
              {item.short}
            </Link>
          );
        })}
      </div>
    </nav>,
    document.body,
  );
}

function RefreshIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M21 12a9 9 0 1 1-2.6-6.4" />
      <path d="M21 3v6h-6" />
    </svg>
  );
}

export function StudentNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="學生頁面（桌面）" className="mx-auto hidden max-w-6xl overflow-x-auto px-4 pb-0 [scrollbar-width:none] lg:block">
      <div className="flex gap-6">
        {STUDENT_NAV.map((item) => {
          const active = isActive(pathname, item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`relative shrink-0 py-3 text-sm tracking-wide whitespace-nowrap transition-colors duration-300 ${
                active ? "text-foreground" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {item.label}
              <span
                aria-hidden
                className={`absolute inset-x-0 bottom-0 h-px bg-white transition-opacity duration-300 ${active ? "opacity-100" : "opacity-0"}`}
              />
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

export function AppHeader({
  kicker = "Realm Breaker",
  title,
  meta,
  onLogout,
  onRefresh,
  busy,
  studentNav = false,
}: {
  studentNav?: boolean;
  kicker?: string;
  title: string;
  meta: string;
  onLogout: () => void;
  /** Soft reload of current page data + remount animations. */
  onRefresh?: () => void;
  busy: boolean;
}) {
  return (
    <>
    <header className="sticky top-0 z-20 glass-bar border-b border-white/10">
      <div className="mx-auto flex max-w-6xl items-start justify-between gap-3 px-4 py-3 sm:items-center">
        <div className="flex min-w-0 items-start gap-3">
          <BrandMark variant="dark" size={36} className="mt-0.5 shrink-0" />
          <div className="min-w-0">
            <p className="text-[11px] font-medium tracking-[0.28em] text-brand uppercase">
              {kicker}
            </p>
            <h1 className="truncate text-xl font-medium tracking-tight text-white">{title}</h1>
            <p className="text-sm text-muted-foreground">{meta}</p>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
          {onRefresh ? (
            <Button
              type="button"
              variant="outline"
              className="h-11 min-w-11 rounded-full border-white/30 bg-transparent px-4 text-white hover:bg-white/10 hover:text-white"
              disabled={busy}
              onClick={onRefresh}
              aria-label="重整頁面"
              title="重整頁面：重新載入資料並播放進入動畫"
            >
              <RefreshIcon className="size-4" />
              重整
            </Button>
          ) : null}
          <Button
            type="button"
            variant="outline"
            className="h-11 rounded-full border-white/30 bg-transparent px-4 text-white hover:bg-white/10 hover:text-white"
            disabled={busy}
            onClick={onLogout}
          >
            登出
          </Button>
        </div>
      </div>
      {studentNav ? <StudentNav /> : null}
    </header>
    {/* 放在 header 外：header 的 backdrop-filter 會讓 fixed 失效 */}
    {studentNav ? <StudentBottomNav /> : null}
    </>
  );
}
