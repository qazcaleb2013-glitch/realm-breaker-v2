"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";
import { STUDENT_NAV, isStudentNavActive } from "@/lib/nav";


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
          const active = isStudentNavActive(pathname, item.href);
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
