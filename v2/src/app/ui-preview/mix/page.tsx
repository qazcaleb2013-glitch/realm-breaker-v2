import type { Metadata } from "next";
import { AppRail, PageHead, type RailItem } from "@/components/app-rail";
import { ICONS } from "@/components/rail-icons";
import { Btn, Card } from "@/components/shell";

export const metadata: Metadata = { title: "新介面預覽（範例資料）", robots: { index: false, follow: false } };

/**
 * 新介面（#14 版面＋#12 側欄＋#1 配色）的免登入預覽：
 * 用的是正式頁面同一套外殼元件（AppRail、PageHead、Card、Btn）與全域樣式，資料全是範例。
 */
const items: RailItem[] = [
  { href: "/ui-preview/mix", label: "今天", en: "TODAY", icon: ICONS.today, active: true },
  { href: "/ui-preview/mix#status", label: "狀態", en: "STATUS", icon: ICONS.status, active: false },
  { href: "/ui-preview/mix#log", label: "紀錄", en: "LOG", icon: ICONS.history, active: false },
  { href: "/ui-preview/mix#progress", label: "進度", en: "PROGRESS", icon: ICONS.progress, active: false },
  { href: "/ui-preview/mix#coach", label: "教練", en: "COACH", icon: ICONS.overview, active: false, badge: 2, badgeLabel: "2 位學員有新狀況" },
];
const E1RM = [190, 192, 195, 194, 198, 201, 203, 202, 206, 208, 210, 212];

function Line() {
  const W = 320, H = 140, mn = 186, mx = 216;
  const pts = E1RM.map((v, i) => [10 + (i * (W - 20)) / (E1RM.length - 1), H - 10 - ((v - mn) / (mx - mn)) * (H - 20)]);
  const d = pts.map(([x, y], i) => (i ? "L" : "M") + x.toFixed(1) + " " + y.toFixed(1)).join(" ");
  return (
    <svg viewBox={"0 0 " + W + " " + H} className="mt-2 w-full" aria-hidden="true">
      <defs><linearGradient id="mix-a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ff5a1f" stopOpacity=".4" /><stop offset="1" stopColor="#ff5a1f" stopOpacity="0" /></linearGradient></defs>
      <path d={d + " L" + pts[pts.length - 1][0] + " " + H + " L" + pts[0][0] + " " + H + " Z"} fill="url(#mix-a)" />
      <path d={d} fill="none" stroke="#ff5a1f" strokeWidth="3" />
      {pts.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={i === pts.length - 1 ? 5 : 2.5} fill="#ff5a1f" />)}
    </svg>
  );
}

function Ring({ v, max }: { v: number; max: number }) {
  const r = 44, c = 2 * Math.PI * r;
  return (
    <svg width="104" height="104" viewBox="0 0 104 104" aria-hidden="true" style={{ filter: "drop-shadow(0 0 10px rgba(255,90,31,.45))" }}>
      <circle cx="52" cy="52" r={r} stroke="var(--color-sub)" strokeWidth="10" fill="none" />
      <circle cx="52" cy="52" r={r} stroke="#ff5a1f" strokeWidth="10" fill="none" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - v / max)} transform="rotate(-90 52 52)" />
      <text x="52" y="58" textAnchor="middle" fontSize="20" fontWeight="900" fill="currentColor">{v}/{max}</text>
    </svg>
  );
}

export default function MixPreview() {
  return (
    <div className="rb-app">
      <AppRail label="預覽選單" items={items} />
      <div className="rb-content pb-10">
        <div className="mx-auto max-w-2xl">
          <PageHead en="TODAY" title="今天" />
          <main className="space-y-4 px-3">
            <p className="text-xs text-muted">這是免登入預覽頁，畫面元件和正式版相同，數字與姓名都是範例資料。</p>
            <Card>
              <p className="text-xs text-muted">備賽週期（範例）・第 3 / 12 週・D2</p>
              <div className="mt-1 flex items-center gap-4">
                <Ring v={6} max={14} />
                <div>
                  <h1 className="text-2xl font-bold">下肢 強度日</h1>
                  <p className="text-sm text-muted">4 個動作・14 組正式組</p>
                </div>
              </div>
              <button type="button" className="btn-primary mt-3 min-h-14 w-full rounded-xl text-lg font-bold text-white">繼續訓練</button>
            </Card>

            <Card className="border-brand">
              <div className="flex items-center justify-between"><h2 className="text-lg font-bold">深蹲</h2><span className="rounded-full bg-brand-soft px-2 py-0.5 text-xs font-bold text-brand">回拉 第 2 組</span></div>
              <p className="text-sm text-muted">Top 1×3 @RPE 8・回拉 3×4 @RPE 7.5</p>
              <div className="mt-3 grid grid-cols-2 gap-3">
                <div className="rounded-xl border border-line bg-sub p-3 text-center"><p className="text-xs text-muted">重量 kg</p><p className="text-3xl font-bold">160</p></div>
                <div className="rounded-xl border border-line bg-sub p-3 text-center"><p className="text-xs text-muted">次數</p><p className="text-3xl font-bold">4</p></div>
              </div>
              <p className="mt-3 text-xs text-muted">RPE（目標 7.5）</p>
              <div className="mt-1 grid grid-cols-5 gap-2">
                {[6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10].map((r) => (
                  <span key={r} className={"flex h-11 items-center justify-center rounded-lg border text-sm font-bold " + (r === 7.5 ? "border-brand bg-brand text-white" : "border-line bg-card")}>{r}</span>
                ))}
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2"><Btn className="min-h-12">記錄這組</Btn><Btn variant="ghost" className="min-h-12">一鍵照上次</Btn></div>
              <div className="mt-3 flex items-baseline justify-between rounded-xl bg-sub px-3 py-2"><span className="text-xs text-muted">休息</span><span className="text-3xl font-bold">02:14</span></div>
            </Card>

            <section id="status"><Card><h2 className="text-lg font-bold">身體狀態</h2>
              <div className="mt-2 grid grid-cols-3 gap-2 text-center">
                {[["睡眠", "7.2 h"], ["壓力", "2 / 5"], ["痠痛", "3 / 5"], ["體重", "82.4"], ["靜態HR", "54"], ["握力", "52"]].map(([k, v]) => (
                  <div key={k} className="rounded-lg bg-sub p-2"><p className="text-xs text-muted">{k}</p><p className="font-bold">{v}</p></div>
                ))}
              </div></Card></section>

            <section id="progress"><Card><div className="flex items-baseline justify-between"><h2 className="text-lg font-bold">估計 1RM・深蹲</h2><span className="text-sm font-bold text-ok">+22 kg</span></div>
              <p className="text-5xl font-bold">212<span className="text-base text-muted"> kg</span></p><Line /></Card></section>

            <section id="coach"><Card><h2 className="text-lg font-bold">學員總覽</h2>
              <ul className="mt-2 divide-y divide-[var(--color-line)]">
                {[["陳柏宇", "今天完成 6/14 組", "var(--color-ok)"], ["王怡婷", "睡眠 5.1 小時", "var(--color-warn)"], ["林志豪", "膝蓋痠痛 4/5", "#ff4d5e"]].map(([n, s, c]) => (
                  <li key={n} className="flex items-center gap-3 py-2.5"><span className="h-3 w-3 rounded-full" style={{ background: c, boxShadow: "0 0 8px " + c }} /><b className="flex-1">{n}</b><span className="text-xs text-muted">{s}</span></li>
                ))}
              </ul></Card></section>
          </main>
        </div>
      </div>
    </div>
  );
}
