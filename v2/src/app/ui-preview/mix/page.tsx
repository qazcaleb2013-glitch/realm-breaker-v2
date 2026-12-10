"use client";

import { useState } from "react";
import { AppDrawer, DrawerHandle } from "@/components/app-drawer";
import { ICONS } from "@/components/rail-icons";
import { Btn, Card } from "@/components/shell";
import { ThemePicker } from "@/components/theme-picker";

/**
 * 新介面（#14 版面＋#12 抽屜＋#1 配色）的免登入預覽：
 * 底部欄位是主要導覽；左上角小按鈕彈出選單抽屜。用的是正式版同一套外殼元件與全域樣式，資料全是範例。
 */
const E1RM = [190, 192, 195, 194, 198, 201, 203, 202, 206, 208, 210, 212];

function Line() {
  const W = 320, H = 140, mn = 186, mx = 216;
  const pts = E1RM.map((v, i) => [10 + (i * (W - 20)) / (E1RM.length - 1), H - 10 - ((v - mn) / (mx - mn)) * (H - 20)]);
  const d = pts.map(([x, y], i) => (i ? "L" : "M") + x.toFixed(1) + " " + y.toFixed(1)).join(" ");
  return (
    <svg viewBox={"0 0 " + W + " " + H} className="mt-2 w-full" aria-hidden="true">
      <defs><linearGradient id="mix-a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style={{ stopColor: "var(--color-brand)", stopOpacity: 0.4 }} /><stop offset="1" style={{ stopColor: "var(--color-brand)", stopOpacity: 0 }} /></linearGradient></defs>
      <path d={d + " L" + pts[pts.length - 1][0] + " " + H + " L" + pts[0][0] + " " + H + " Z"} fill="url(#mix-a)" />
      <path d={d} fill="none" style={{ stroke: "var(--color-brand)" }} strokeWidth="3" />
      {pts.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={i === pts.length - 1 ? 5 : 2.5} style={{ fill: "var(--color-brand)" }} />)}
    </svg>
  );
}

export default function MixPreview() {
  const [drawer, setDrawer] = useState(false);
  const items = [
    { href: "/ui-preview/mix", label: "總覽", en: "OVERVIEW", icon: ICONS.overview, active: true },
    { href: "/ui-preview/mix", label: "學員", en: "ATHLETES", icon: ICONS.students },
    { href: "/ui-preview/mix", label: "排課", en: "PLAN", icon: ICONS.plan },
    { href: "/ui-preview/mix", label: "影片", en: "VIDEOS", icon: ICONS.videos },
    { href: "/ui-preview/mix", label: "簡報", en: "BRIEF", icon: ICONS.brief },
    { href: "/ui-preview/mix", label: "週報", en: "REPORT", icon: ICONS.report },
    { href: "/ui-preview/mix", label: "排行", en: "RANKING", icon: ICONS.leaderboard, badge: 2 },
  ];
  return (
    <div className="rb-app mx-auto min-h-dvh max-w-2xl pb-[calc(5.5rem+env(safe-area-inset-bottom))]">
      <header className="rb-topbar">
        <DrawerHandle onClick={() => setDrawer(true)} open={drawer} />
        <span className="rb-topbar-title">教練</span>
        <span className="rb-topbar-tools" />
      </header>
      <main className="space-y-4 px-4">
        <p className="text-xs text-muted">這是免登入預覽頁：底部欄位是主要導覽，左上角的小按鈕會彈出完整選單。數字與姓名都是範例資料。</p>
        <Card>
          <p className="text-xs text-muted">備賽週期（範例）・第 3 / 12 週・D2</p>
          <h1 className="mt-1 text-2xl font-bold">下肢 強度日</h1>
          <button type="button" className="btn-primary mt-3 min-h-14 w-full rounded-xl text-lg font-bold text-white">繼續訓練</button>
        </Card>
        <Card className="border-brand">
          <div className="flex items-center justify-between"><h2 className="text-lg font-bold">深蹲</h2><span className="rounded-full bg-brand-soft px-2 py-0.5 text-xs font-bold text-brand">回拉 第 2 組</span></div>
          <p className="text-sm text-muted">Top 1×3 @RPE 8・回拉 3×4 @RPE 7.5</p>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-line bg-sub p-3 text-center"><p className="text-xs text-muted">重量 kg</p><p className="text-3xl font-bold">160</p></div>
            <div className="rounded-xl border border-line bg-sub p-3 text-center"><p className="text-xs text-muted">次數</p><p className="text-3xl font-bold">4</p></div>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2"><Btn className="min-h-12">記錄這組</Btn><Btn variant="ghost" className="min-h-12">一鍵照上次</Btn></div>
        </Card>
        <Card><div className="flex items-baseline justify-between"><h2 className="text-lg font-bold">估計 1RM・深蹲</h2><span className="text-sm font-bold text-ok">+22 kg</span></div>
          <p className="text-5xl font-bold">212<span className="text-base text-muted"> kg</span></p><Line /></Card>
        <Card><h2 className="text-lg font-bold">深色主題</h2><div className="mt-2"><ThemePicker /></div></Card>
      </main>
      <nav aria-label="主選單（示意）" className="rb-tabs shell-nav fixed inset-x-0 bottom-0 z-20 pb-[env(safe-area-inset-bottom)]">
        <ul className="mx-auto flex max-w-2xl">
          {["總覽", "學員", "排課"].map((t, i) => (
            <li key={t} className="flex-1"><span className={"rb-tab rb-tab-text flex min-h-14 items-center justify-center text-sm font-bold" + (i === 0 ? " on" : "")}>{t}</span></li>
          ))}
        </ul>
      </nav>
      <AppDrawer open={drawer} onClose={() => setDrawer(false)} items={items} title="教練" onLogout={() => undefined} />
    </div>
  );
}
