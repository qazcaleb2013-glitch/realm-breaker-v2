"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { api } from "@/lib/client";
import { ChangePassword } from "@/components/password-panels";

const NAV = [
  { href: "/student", label: "課表" },
  { href: "/student/progress", label: "進度" },
] as const;

/** 團隊標誌（遮罩上色，預設品牌紅）。 */
export function Logo({ className = "" }: { className?: string }) {
  return <div role="img" aria-label="Realm Breaker" className={`logo-mask ${className}`} />;
}

/**
 * 學員端外殼：標誌置中的標題 + 浮動膠囊導覽。
 * 登入後第一個畫面（今天的狀態）用大標誌，其他頁用小標誌，把空間留給內容。
 */
export function StudentShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const hero = path === "/student/checkin";
  async function logout() {
    await api("/api/auth/logout", { method: "POST", body: {} });
    window.location.href = "/";
  }
  return (
    <div className="mx-auto min-h-dvh max-w-2xl pb-28">
      <header className={`relative flex flex-col items-center px-4 ${hero ? "gap-2 pb-3 pt-9" : "gap-1 pb-2 pt-4"}`}>
        <button onClick={logout} className="absolute right-4 top-4 text-sm text-muted underline-offset-2 hover:underline">登出</button>
        <Logo className={hero ? "w-32" : "w-10"} />
        <div className="text-center">
          <p className={`font-bold tracking-wide ${hero ? "text-lg" : "text-sm"}`}>力量訓練紀錄</p>
          {hero && <p className="text-[11px] tracking-[0.25em] text-muted">REALM BREAKER</p>}
        </div>
      </header>
      <div className="mb-2 px-4 text-center"><ChangePassword /></div>
      <main className="px-4">{children}</main>
      <nav className="fixed inset-x-0 bottom-0 z-20 px-5 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <ul className="mx-auto flex max-w-md gap-1 rounded-full border border-line bg-white/95 p-1.5 shadow-[0_8px_24px_rgba(20,20,20,.14)] backdrop-blur">
          {NAV.map((i) => {
            const active = i.href === "/student" ? path === "/student" || path === "/student/checkin" : path.startsWith(i.href);
            return (
              <li key={i.href} className="flex-1">
                <Link href={i.href} className={`block rounded-full py-2.5 text-center text-sm font-medium ${active ? "btn-primary text-white" : "text-muted"}`}>
                  {i.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
