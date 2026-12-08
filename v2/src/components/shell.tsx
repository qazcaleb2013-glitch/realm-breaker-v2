"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { api, useRemote } from "@/lib/client";
import { isUnseen, useSeenAlerts, type AlertRow } from "@/lib/coach-alerts";
import { ThemeToggle } from "@/components/theme-toggle";
import { TapFeedback } from "@/components/tap-feedback";
import { SyncManager } from "@/components/sync-manager";
import { PullToRefresh } from "@/components/pull-to-refresh";
import { VideoQueueList } from "@/components/offline-support";
import { confirmLogout } from "@/lib/sync";

const NAV = {
  student: [
    { href: "/student", label: "課表" },
    { href: "/student/progress", label: "進度" },
  ],
  coach: [
    { href: "/coach/overview", label: "總覽" },
    { href: "/coach", label: "學員" },
    { href: "/coach/plan", label: "排課" },
    { href: "/coach/library", label: "動作庫" },
  ],
} as const;

export function Shell({ role, children }: { role: "student" | "coach"; children: ReactNode }) {
  const path = usePathname();
  const items = NAV[role];
  // 教練：總覽分頁上的紅點＝有幾位學員出現新的狀況（疼痛、RPE 偏高、太久沒練…）
  const { data: ov } = useRemote(() => (role === "coach" ? api<{ students: AlertRow[] }>("/api/coach/overview") : Promise.resolve(null)), `badge-${role}`);
  const seen = useSeenAlerts();
  const unseen = path === "/coach/overview" ? 0 : (ov?.students ?? []).filter((s) => isUnseen(s, seen)).length;
  async function logout() {
    if (!confirmLogout()) return;
    await api("/api/auth/logout", { method: "POST", body: {} });
    window.location.href = "/";
  }
  return (
    <div className="mx-auto min-h-dvh max-w-2xl pb-24">
      <header className="flex items-center justify-between px-4 py-1.5">
        <span className="text-lg font-bold tracking-tight text-brand">力量訓練紀錄</span>
        <span className="flex items-center gap-1">
          <ThemeToggle />
          <button onClick={logout} className="text-sm text-muted underline-offset-2 hover:underline">登出</button>
        </span>
      </header>
      <main className="px-4"><VideoQueueList /><div key={path} className="page-enter">{children}</div></main>
      <TapFeedback />
      <SyncManager />
      <PullToRefresh />
      <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
        <ul className="mx-auto flex max-w-2xl">
          {items.map((i) => {
            const active = i.href === path || (i.href !== `/${role}` && path.startsWith(i.href));
            return (
              <li key={i.href} className="flex-1">
                <Link href={i.href} className={`relative flex min-h-12 items-center justify-center text-sm font-medium ${active ? "text-brand" : "text-muted"}`}>
                  {i.label}
                  {i.href === "/coach/overview" && unseen > 0 && (
                    <span aria-label={`${unseen} 位學員有新狀況`} className="ml-1 min-w-5 rounded-full bg-brand px-1.5 text-center text-[11px] font-bold leading-5 text-white">{unseen}</span>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}

export const Card = ({ children, className = "", id }: { children: ReactNode; className?: string; id?: string }) => (
  <section id={id} className={`surface rounded-xl border border-line p-4 ${className}`}>{children}</section>
);

export const Btn = ({ variant = "primary", className = "", ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "ghost" }) => (
  <button
    {...p}
    className={`rounded-lg px-4 py-2 text-sm font-medium disabled:opacity-50 ${
      variant === "primary" ? "btn-primary text-white" : "border border-line bg-card text-ink"
    } ${className}`}
  />
);

export const Field = ({ label, children }: { label: string; children: ReactNode }) => (
  <label className="block text-xs text-muted">
    {label}
    <div className="mt-1 text-base text-ink">{children}</div>
  </label>
);

export const inputCls = "w-full rounded-lg border border-line bg-card px-3 py-2";

/** 讀取中的灰色骨架（取代「讀取中…」文字）。 */
export function Skeleton({ rows = 3, className = "" }: { rows?: number; className?: string }) {
  return (
    <section className={`space-y-3 py-2 ${className}`} role="status" aria-label="讀取中">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="surface space-y-2 rounded-xl border border-line p-4">
          <div className="skeleton h-4 w-1/3" />
          <div className="skeleton h-3 w-full" />
          <div className="skeleton h-3 w-2/3" />
        </div>
      ))}
    </section>
  );
}

export function ErrorList({ message, details }: { message: string; details?: string[] }) {
  if (!message) return null;
  return (
    <div role="alert" className="rounded-lg bg-brand-soft p-3 text-sm text-brand">
      {message}
      {details && details.length > 0 && <ul className="mt-1 list-disc pl-5">{details.map((d) => <li key={d}>{d}</li>)}</ul>}
    </div>
  );
}

/** 可收合的區塊：摘要在上，細節點開才展開，讓長頁面好掃。 */
export function Section({ title, hint, defaultOpen = false, children }: { title: string; hint?: string; defaultOpen?: boolean; children: ReactNode }) {
  return (
    <details open={defaultOpen} className="group">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 rounded-xl border border-line bg-card px-4 py-2 [&::-webkit-details-marker]:hidden">
        <span>
          <span className="font-bold">{title}</span>
          {hint && <span className="ml-2 text-xs text-muted">{hint}</span>}
        </span>
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="shrink-0 text-muted transition-transform group-open:rotate-180" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
      </summary>
      <div className="mt-3 space-y-4">{children}</div>
    </details>
  );
}
