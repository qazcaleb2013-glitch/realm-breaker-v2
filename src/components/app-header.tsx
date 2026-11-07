"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";

const STUDENT_NAV = [
  { href: "/student", label: "課表", icon: "M6.5 6.5h11M6.5 17.5h11M3 9.5v5M21 9.5v5M6.5 4v16M17.5 4v16" },
  { href: "/student/calendar", label: "月曆", icon: "M3 6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM16 2v4M8 2v4M3 10h18" },
  { href: "/student/progress", label: "進度", icon: "M4 16l4.5-5 3.5 3.5L20 6" },
  { href: "/student/settings", label: "我的", icon: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 4-6 8-6s8 2 8 6" },
];

const isActive = (pathname: string, href: string) =>
  pathname === href || (href !== "/student" && pathname.startsWith(href + "/"));

const subscribeNoop = () => () => {};

/** 學生底部四項。portal 掛到 body，避免進場動畫的 transform 讓 fixed 失效。 */
export function StudentBottomNav() {
  const pathname = usePathname();
  const mounted = useSyncExternalStore(subscribeNoop, () => true, () => false);
  if (!mounted) return null;
  return createPortal(
    <nav
      aria-label="學生頁面"
      className="student-bottom-nav fixed inset-x-0 bottom-0 z-30 border-t border-[#2a2a2f] bg-[#0e0e10] pb-[env(safe-area-inset-bottom)]"
    >
      <div className="mx-auto grid max-w-xl grid-cols-4">
        {STUDENT_NAV.map((item) => {
          const active = isActive(pathname, item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`flex min-h-14 flex-col items-center justify-center gap-1 text-[12px] ${
                active ? "font-semibold text-brand" : "text-muted-foreground"
              }`}
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" className="size-[22px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d={item.icon} />
              </svg>
              {item.label}
            </Link>
          );
        })}
      </div>
    </nav>,
    document.body,
  );
}

/** 頁首只留標題。重整與登出在「我的」。 */
export function AppHeader({
  title,
  busy = false,
  studentNav = false,
}: {
  studentNav?: boolean;
  title: string;
  busy?: boolean;
}) {
  return (
    <>
      <header className="sticky top-0 z-20 border-b border-[#2a2a2f] bg-[#0e0e10]" aria-busy={busy}>
        <div className="mx-auto flex max-w-xl items-center px-4 py-3">
          <h1 className="truncate text-[24px] leading-none font-semibold tracking-tight text-white">{title}</h1>
        </div>
      </header>
      {studentNav ? <StudentBottomNav /> : null}
    </>
  );
}
