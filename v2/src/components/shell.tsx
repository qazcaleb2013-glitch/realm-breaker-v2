"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { api } from "@/lib/client";

const NAV = {
  student: [
    { href: "/student", label: "課表" },
    { href: "/student/progress", label: "進度" },
    { href: "/student/news", label: "新聞" },
  ],
  coach: [
    { href: "/coach", label: "學員" },
    { href: "/coach/plan", label: "排課" },
  ],
} as const;

export function Shell({ role, children }: { role: "student" | "coach"; children: ReactNode }) {
  const path = usePathname();
  const items = NAV[role];
  async function logout() {
    await api("/api/auth/logout", { method: "POST", body: {} });
    window.location.href = "/";
  }
  return (
    <div className="mx-auto min-h-dvh max-w-2xl pb-24">
      <header className="-mx-4 flex items-center justify-between bg-black px-4 py-2 text-white">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/realm-breaker-bw.png" alt="Realm Breaker" className="h-12 w-auto" />
        <button onClick={logout} className="text-sm text-neutral-300 underline-offset-2 hover:underline">登出</button>
      </header>
      <main className="px-4">{children}</main>
      <nav className="fixed inset-x-0 bottom-0 border-t border-line bg-card pb-[env(safe-area-inset-bottom)]">
        <ul className="mx-auto flex max-w-2xl">
          {items.map((i) => {
            const active = i.href === path || (i.href !== `/${role}` && path.startsWith(i.href));
            return (
              <li key={i.href} className="flex-1">
                <Link href={i.href} className={`block py-3 text-center text-sm font-medium ${active ? "text-brand" : "text-muted"}`}>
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

export const Card = ({ children, className = "" }: { children: ReactNode; className?: string }) => (
  <section className={`rounded-xl border border-line bg-card p-4 ${className}`}>{children}</section>
);

export const Btn = ({ variant = "primary", className = "", ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "ghost" }) => (
  <button
    {...p}
    className={`rounded-lg px-4 py-2 text-sm font-medium disabled:opacity-50 ${
      variant === "primary" ? "bg-brand text-white" : "border border-line bg-card text-ink"
    } ${className}`}
  />
);

export const Field = ({ label, children }: { label: string; children: ReactNode }) => (
  <label className="block text-xs text-muted">
    {label}
    <div className="mt-1 text-base text-ink">{children}</div>
  </label>
);

export const inputCls = "w-full rounded-lg border border-line bg-white px-3 py-2";

export function ErrorList({ message, details }: { message: string; details?: string[] }) {
  if (!message) return null;
  return (
    <div role="alert" className="rounded-lg bg-brand-soft p-3 text-sm text-brand">
      {message}
      {details && details.length > 0 && <ul className="mt-1 list-disc pl-5">{details.map((d) => <li key={d}>{d}</li>)}</ul>}
    </div>
  );
}
