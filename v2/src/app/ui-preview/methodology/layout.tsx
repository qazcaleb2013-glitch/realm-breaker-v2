"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { AppDrawer, DrawerHandle } from "@/components/app-drawer";
import { ICONS } from "@/components/rail-icons";

/** 方法論的免登入預覽外殼：仿 /ui-preview/mix，模擬頂列、底部 4 個分頁與抽屜。 */
const HREF = "/ui-preview/methodology";
const ITEMS = [
  { href: HREF, label: "總覽", en: "OVERVIEW", icon: ICONS.overview },
  { href: HREF, label: "學員", en: "ATHLETES", icon: ICONS.students },
  { href: HREF, label: "排課", en: "PLAN", icon: ICONS.plan },
  { href: HREF, label: "動作庫", en: "LIBRARY", icon: ICONS.library },
  { href: HREF, label: "方法論", en: "METHOD", icon: ICONS.methodology, active: true },
  { href: HREF, label: "影片", en: "VIDEOS", icon: ICONS.videos },
  { href: HREF, label: "簡報", en: "BRIEF", icon: ICONS.brief },
  { href: HREF, label: "週報", en: "REPORT", icon: ICONS.report },
  { href: HREF, label: "排行", en: "RANKING", icon: ICONS.leaderboard },
];

export default function PreviewLayout({ children }: { children: ReactNode }) {
  const [drawer, setDrawer] = useState(false);
  return (
    <div className="rb-app mx-auto min-h-dvh max-w-2xl pb-[calc(5.5rem+env(safe-area-inset-bottom))]">
      <header className="rb-topbar">
        <DrawerHandle onClick={() => setDrawer(true)} open={drawer} />
        <span className="rb-topbar-title">教練</span>
        <span className="rb-topbar-tools" />
      </header>
      <main className="px-4">
        <p className="mb-2 text-xs text-muted">這是免登入預覽頁</p>
        {children}
      </main>
      <nav aria-label="主選單（示意）" className="rb-tabs fixed inset-x-0 bottom-0 z-20 pb-[env(safe-area-inset-bottom)]">
        <ul className="mx-auto flex max-w-2xl">
          {["總覽", "學員", "排課", "動作庫"].map((t) => (
            <li key={t} className="flex-1"><Link href={HREF} className="rb-tab rb-tab-text flex min-h-14 items-center justify-center text-sm font-bold">{t}</Link></li>
          ))}
        </ul>
      </nav>
      <AppDrawer open={drawer} onClose={() => setDrawer(false)} items={ITEMS} title="教練" onLogout={() => undefined} />
    </div>
  );
}
