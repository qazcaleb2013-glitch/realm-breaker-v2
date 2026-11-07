"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/coach", label: "學生", icon: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" },
  { href: "/coach/videos", label: "影片", icon: "M4 6h12v12H4zM16 10l4-2v8l-4-2" },
  { href: "/coach/settings", label: "設定", icon: "M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM19.4 15a7.8 7.8 0 0 0 .1-2l2-1.2-2-3.4-2.3.6a8 8 0 0 0-1.7-1L15 5h-4l-.5 2.9a8 8 0 0 0-1.7 1L6.5 8.4l-2 3.4L6.5 13a7.8 7.8 0 0 0 .1 2l-2 1.2 2 3.4 2.3-.6a8 8 0 0 0 1.7 1L11 22h4l.5-2.9a8 8 0 0 0 1.7-1l2.3.6 2-3.4z" },
];

function isCurrent(pathname: string, href: string) {
  if (href === "/coach") return pathname === "/coach";
  return pathname === href || pathname.startsWith(`${href}/`);
}

const subscribeNoop = () => () => {};

/** 教練底部三項。手機優先，桌面也固定在底部。 */
export function CoachBottomNav() {
  const pathname = usePathname();
  const mounted = useSyncExternalStore(subscribeNoop, () => true, () => false);
  if (!mounted) return null;
  return createPortal(
    <nav
      aria-label="教練頁面"
      className="coach-bottom-nav fixed inset-x-0 bottom-0 z-30 border-t border-[#2a2a2f] bg-[#0e0e10] pb-[env(safe-area-inset-bottom)]"
    >
      <div className="mx-auto grid max-w-xl grid-cols-3">
        {LINKS.map((item) => {
          const current = isCurrent(pathname, item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={current ? "page" : undefined}
              className={`flex min-h-14 flex-col items-center justify-center gap-1 text-[12px] ${
                current ? "font-semibold text-brand" : "text-muted-foreground"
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

export function CoachChrome({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-full flex-col">
      <header className="sticky top-0 z-20 border-b border-[#2a2a2f] bg-[#0e0e10]">
        <div className="mx-auto flex max-w-xl items-center px-4 py-3">
          <h1 className="truncate text-[24px] leading-none font-semibold tracking-tight">{title}</h1>
        </div>
      </header>
      <main className="mx-auto grid w-full max-w-xl flex-1 content-start gap-3 px-4 py-4">{children}</main>
      <CoachBottomNav />
    </div>
  );
}
