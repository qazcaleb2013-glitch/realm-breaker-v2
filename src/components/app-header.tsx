"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BrandMark } from "@/components/brand-mark";
import { Button } from "@/components/ui/button";

const STUDENT_NAV = [
  { href: "/student", label: "今日課表" },
  { href: "/student/progress", label: "進度" },
  { href: "/student/calendar", label: "行事曆" },
  { href: "/student/news", label: "訓練新聞" },
  { href: "/student/settings", label: "設定" },
];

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
    <nav aria-label="學生頁面" className="mx-auto max-w-6xl overflow-x-auto px-4 pb-0 [scrollbar-width:none]">
      <div className="flex gap-6">
        {STUDENT_NAV.map((item) => {
          const active = pathname === item.href || (item.href !== "/student" && pathname.startsWith(item.href + "/"));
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
  );
}
