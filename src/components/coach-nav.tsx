"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/coach", label: "課表覆核" },
  { href: "/coach/calendar", label: "行事曆" },
  { href: "/coach/news", label: "訓練新聞" },
];

function isCurrent(pathname: string, href: string) {
  if (href === "/coach") return pathname === "/coach";
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** 教練頁面切換。手機上可換行，點擊區域至少 44px。 */
export function CoachNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="教練頁面" className="flex flex-wrap gap-2">
      {LINKS.map((item) => {
        const current = isCurrent(pathname, item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={current ? "page" : undefined}
            className={`inline-flex h-11 items-center rounded-full px-4 text-sm font-medium ${
              current
                ? "bg-primary text-primary-foreground"
                : "border border-white/20 text-foreground hover:bg-white/10"
            }`}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
