"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";
import { COACH_NAV, isCoachNavActive } from "@/lib/nav";

const subscribeNoop = () => () => {};

/** 教練底部四項。手機優先，桌面也固定在底部。 */
export function CoachBottomNav() {
  const pathname = usePathname();
  const mounted = useSyncExternalStore(subscribeNoop, () => true, () => false);
  if (!mounted) return null;
  return createPortal(
    <nav
      aria-label="教練頁面"
      className="coach-bottom-nav fixed inset-x-0 bottom-0 z-30 border-t border-[#2a2a2f] bg-[#0e0e10] pb-[env(safe-area-inset-bottom)]"
    >
      <div className="mx-auto grid max-w-xl grid-cols-4">
        {COACH_NAV.map((item) => {
          const current = isCoachNavActive(pathname, item.href);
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
