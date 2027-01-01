"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";

export type DrawerItem = {
  href: string;
  label: string;
  en: string;
  icon: string;
  active?: boolean;
  badge?: number;
  badgeLabel?: string;
  group?: string;
};

export const EDGE_PX = 22;

function Ic({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

/**
 * 從左側滑出的選單抽屜（平時收起且不外漏陰影）。
 * 由左上角按鈕或從左緣往右滑打開；點外面、往左滑或按 Esc 關閉。
 */
export function AppDrawer({
  open,
  onClose,
  items,
  title,
  tools,
  onLogout,
}: {
  open: boolean;
  onClose: () => void;
  items: DrawerItem[];
  title?: string;
  tools?: ReactNode;
  onLogout: () => void;
}) {
  const panel = useRef<HTMLElement>(null);
  const drag = useRef<{ x: number; dx: number } | null>(null);
  const [dx, setDx] = useState(0);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    if (open) {
      panel.current?.querySelector<HTMLElement>("a,button")?.focus();
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const onTouchStart = (e: React.TouchEvent) => {
    drag.current = { x: e.touches[0].clientX, dx: 0 };
    setDragging(true);
  };
  const onTouchMove = (e: React.TouchEvent) => {
    if (!drag.current) return;
    drag.current.dx = Math.min(0, e.touches[0].clientX - drag.current.x);
    setDx(drag.current.dx);
  };
  const onTouchEnd = () => {
    const d = drag.current?.dx ?? 0;
    drag.current = null;
    setDx(0);
    setDragging(false);
    if (d < -60) onClose();
  };

  return (
    <div className={"rb-drawer-root" + (open ? " open" : "")} aria-hidden={!open} inert={!open ? true : undefined}>
      <div className="rb-drawer-overlay" onClick={onClose} />
      <aside
        ref={panel}
        role="dialog"
        aria-label="選單"
        aria-modal={open}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        style={{ transform: open ? "translateX(" + dx + "px)" : "translateX(-105%)", transition: dragging ? "none" : undefined }}
        className="rb-drawer"
      >
        <div className="rb-drawer-head">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/rb-logo.svg" alt="Realm Breaker" width={855} height={1086} className="rb-logo-auto" />
          <div className="min-w-0">
            <p className="rb-drawer-word">REALM BREAKER</p>
            {title && <p className="rb-drawer-who truncate">{title}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label="關閉選單" className="rb-drawer-close">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
        <nav className="rb-drawer-nav" aria-label="全部功能">
          <ul>
            {items.map((i, idx) => (
              <li key={i.href}>
                {i.group && i.group !== items[idx - 1]?.group && (
                  <p className={"rb-drawer-group" + (idx > 0 ? " mt" : "")}>{i.group}</p>
                )}
                <Link
                  href={i.href}
                  onClick={onClose}
                  aria-current={i.active ? "page" : undefined}
                  className={"rb-drawer-item" + (i.active ? " on" : "")}
                >
                  <Ic d={i.icon} />
                  <span className="rb-drawer-lb">{i.label}</span>
                  <span className="rb-drawer-en">{i.en}</span>
                  {!!i.badge && (
                    <b className="rb-badge" aria-label={i.badgeLabel}>
                      {i.badge}
                    </b>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="rb-drawer-foot">
          {tools && <div className="rb-drawer-tools">{tools}</div>}
          <button type="button" onClick={onLogout} className="rb-drawer-logout">
            登出
          </button>
        </div>
      </aside>
    </div>
  );
}

/** 左上角選單鈕（>=44px 觸控區）：官方 Realm Breaker Logo ＋ 選單圖示，點一下展開抽屜。 */
export function DrawerHandle({ onClick, open, active }: { onClick: () => void; open: boolean; active?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-label="打開選單"
      className="rb-handle"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/rb-logo.svg" alt="" width={855} height={1086} className="rb-logo-auto" />
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" aria-hidden="true">
        <path d="M4 7h16M4 12h16M4 17h16" />
      </svg>
      {active && <span className="rb-handle-dot" aria-hidden="true" />}
    </button>
  );
}

/** 左緣往右滑 → 打開選單（只在螢幕最左邊 EDGE_PX 內起手）。 */
export function useEdgeSwipe(onOpen: () => void) {
  useEffect(() => {
    let start: { x: number; y: number } | null = null;
    const s = (e: TouchEvent) => {
      const t = e.touches[0];
      start = e.touches.length === 1 && t.clientX <= EDGE_PX ? { x: t.clientX, y: t.clientY } : null;
    };
    const end = (e: TouchEvent) => {
      const s0 = start;
      start = null;
      if (!s0) return;
      const t = e.changedTouches[0];
      if (t.clientX - s0.x > 60 && Math.abs(t.clientY - s0.y) < 50) onOpen();
    };
    window.addEventListener("touchstart", s, { passive: true });
    window.addEventListener("touchend", end, { passive: true });
    return () => {
      window.removeEventListener("touchstart", s);
      window.removeEventListener("touchend", end);
    };
  }, [onOpen]);
}
