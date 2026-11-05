"use client";

import { usePathname } from "next/navigation";
import { useLayoutEffect, useRef, type ReactNode } from "react";

/**
 * Remounts on route change (and optional remountKey) so CSS enter animations re-fire
 * (今日課表 ↔ 進度, or after 「重整」). After login, adds a slightly stronger push.
 */
export function PageEnter({
  children,
  className = "",
  remountKey = 0,
}: {
  children: ReactNode;
  className?: string;
  /** Bump to remount and replay enter animations without a route change. */
  remountKey?: number | string;
}) {
  const pathname = usePathname();
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    try {
      if (sessionStorage.getItem("stl-from-login") === "1") {
        sessionStorage.removeItem("stl-from-login");
        node.classList.add("page-enter--from-login");
      }
    } catch {
      /* private mode */
    }
  }, [pathname, remountKey]);

  return (
    <div
      key={`${pathname}:${remountKey}`}
      ref={ref}
      className={`page-enter ${className}`.trim()}
    >
      {children}
    </div>
  );
}
