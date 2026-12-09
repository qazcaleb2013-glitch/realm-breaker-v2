"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { GymToggle, ThemeToggle } from "@/components/theme-toggle";
import { api, useRemote } from "@/lib/client";
import { haptic } from "@/lib/haptics";
import { confirmLogout } from "@/lib/sync";

/** 從手機左邊邊緣開始往右滑的起點寬度（避開瀏覽器自己的返回手勢以外的部分） */
export const EDGE_PX = 22;

const ITEMS: { href: string; label: string; hint: string; icon: string; match: (p: string) => boolean }[] = [
  { href: "/student/progress", label: "進度", hint: "重量走勢、PR、體重", icon: "📈", match: (p) => p.startsWith("/student/progress") },
  { href: "/student/checkin?edit=1", label: "今天的狀態", hint: "睡眠、HRV、體重、疼痛", icon: "🛌", match: (p) => p === "/student/checkin" },
  { href: "/student/settings", label: "我的設定", hint: "帳號、基本資料、外觀、通知", icon: "⚙️", match: (p) => p.startsWith("/student/settings") },
];

/**
 * 學員側欄：次要的功能收在這裡，從左邊邊緣往右滑、或按底部「選單」打開。
 * 底部分頁只留最常用的（今天、紀錄、學習）。
 */
export function StudentDrawer({ open, onClose, path }: { open: boolean; onClose: () => void; path: string }) {
  const { data: me } = useRemote(() => api<{ name: string }>("/api/me"), "me-drawer");
  const panel = useRef<HTMLElement>(null);
  const drag = useRef<{ x: number; dx: number } | null>(null);
  const [dx, setDx] = useState(0);
  const [dragging, setDragging] = useState(false);

  useEffect(() => { if (open) { panel.current?.querySelector<HTMLElement>("a,button")?.focus(); } }, [open]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  async function logout() {
    if (!confirmLogout()) return;
    try { await api("/api/auth/logout", { method: "POST", body: {} }); } catch { /* 沒網路也先回登入頁 */ }
    window.location.href = "/";
  }

  // 在側欄上往左滑 → 收起
  const onTouchStart = (e: React.TouchEvent) => { drag.current = { x: e.touches[0].clientX, dx: 0 }; setDragging(true); };
  const onTouchMove = (e: React.TouchEvent) => {
    if (!drag.current) return;
    const d = Math.min(0, e.touches[0].clientX - drag.current.x);
    drag.current.dx = d; setDx(d);
  };
  const onTouchEnd = () => {
    const d = drag.current?.dx ?? 0;
    drag.current = null; setDx(0); setDragging(false);
    if (d < -60) onClose();
  };

  return (
    <div className={`fixed inset-0 z-40 ${open ? "" : "pointer-events-none"}`} aria-hidden={!open}>
      <div className={`absolute inset-0 bg-black/50 transition-opacity duration-200 ${open ? "opacity-100" : "opacity-0"}`} onClick={onClose} />
      <aside ref={panel} role="dialog" aria-label="選單" aria-modal={open}
        onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd}
        style={{ transform: open ? `translateX(${dx}px)` : "translateX(-100%)", transition: dragging ? "none" : "transform 220ms ease" }}
        className="absolute inset-y-0 left-0 flex w-[82%] max-w-xs flex-col bg-card pb-[max(1rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))] shadow-2xl">
        <div className="flex items-center justify-between px-4">
          <div>
            <p className="text-xs tracking-[0.2em] text-muted">REALM BREAKER</p>
            <p className="text-lg font-bold">{me?.name ?? "選單"}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="關閉選單" className="flex h-11 w-11 items-center justify-center rounded-full text-xl text-muted">✕</button>
        </div>
        <nav className="mt-3 flex-1 overflow-y-auto px-2" aria-label="更多功能">
          <ul className="space-y-1">
            {ITEMS.map((i) => (
              <li key={i.href}>
                <Link href={i.href} onClick={() => { haptic("tap"); onClose(); }} aria-current={i.match(path) ? "page" : undefined}
                  className={`flex items-center gap-3 rounded-xl px-3 py-3 ${i.match(path) ? "bg-brand-soft" : "active:bg-sub"}`}>
                  <span className="text-xl" aria-hidden>{i.icon}</span>
                  <span className="min-w-0"><b className={`block text-[15px] ${i.match(path) ? "text-brand" : ""}`}>{i.label}</b><span className="block truncate text-xs text-muted">{i.hint}</span></span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="border-t border-line px-3 pt-3">
          <div className="flex items-center justify-between">
            <GymToggle />
            <ThemeToggle />
          </div>
          <button type="button" onClick={logout} className="mt-2 w-full rounded-xl border border-line py-2.5 text-sm text-muted">登出</button>
        </div>
      </aside>
    </div>
  );
}
