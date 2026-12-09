"use client";

import Link from "next/link";
import type { ReactNode } from "react";

/**
 * Realm Breaker v2 介面：左側直立導覽（#12 側欄）。
 * 手機（窄螢幕）：60px 圖示列＋小字標籤；寬螢幕（≥1024px）：完整側欄，含中英文標籤。
 */
export type RailItem = { href: string; label: string; en: string; icon: string; active: boolean; badge?: number; badgeLabel?: string };

export function RailIcon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

export { ICONS } from "./rail-icons";

export function AppRail({ items, footer, label }: { items: RailItem[]; footer?: ReactNode; label: string }) {
  return (
    <aside className="rb-rail" aria-label={label}>
      <Link href={items[0]?.href ?? "/"} className="rb-rail-brand" aria-label="Realm Breaker 首頁">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/rb-logo.svg" alt="" width={855} height={1086} />
        <span className="rb-rail-word">REALM<br />BREAKER</span>
      </Link>
      <nav className="rb-rail-nav" aria-label="主選單">
        <ul>
          {items.map((i) => (
            <li key={i.href}>
              <Link href={i.href} aria-current={i.active ? "page" : undefined} className={"rb-rail-item" + (i.active ? " on" : "")} title={i.label}>
                <span className="rb-rail-ic"><RailIcon d={i.icon} />{!!i.badge && <b className="rb-badge" aria-label={i.badgeLabel}>{i.badge}</b>}</span>
                <span className="rb-rail-lb">{i.label}</span>
                <span className="rb-rail-en">{i.en}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {footer && <div className="rb-rail-foot">{footer}</div>}
    </aside>
  );
}

/** 每頁上方的大標：英文斜體小標（#14 運動海報風）＋中文大字。 */
export function PageHead({ en, title, right }: { en: string; title: string; right?: ReactNode }) {
  return (
    <header className="rb-pagehead">
      <div className="min-w-0">
        <p className="rb-kicker">{en}</p>
        <p className="rb-title">{title}</p>
      </div>
      {right && <div className="rb-pagehead-right">{right}</div>}
    </header>
  );
}
