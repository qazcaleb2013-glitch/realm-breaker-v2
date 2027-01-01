"use client";

import { useState, useSyncExternalStore } from "react";
import { VIDEO_ENABLED } from "@/lib/features";

/** 第一次登入時的簡短導覽（看過或略過就不再出現，只記在這支手機）。 */
const KEY = "sl2_onboarded";
const EVENT = "sl2-onboarded";

function subscribe(cb: () => void) { window.addEventListener(EVENT, cb); return () => window.removeEventListener(EVENT, cb); }
function needed(): boolean {
  try { return window.self === window.top && !window.localStorage.getItem(KEY); } catch { return false; }
}
function isStandalone(): boolean {
  const nav = navigator as Navigator & { standalone?: boolean };
  return nav.standalone === true || window.matchMedia?.("(display-mode: standalone)").matches === true;
}
const isIos = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.userAgent.includes("Mac") && navigator.maxTouchPoints > 1);

export function finishOnboarding() {
  try { window.localStorage.setItem(KEY, String(Date.now())); } catch { /* ignore */ }
  window.dispatchEvent(new Event(EVENT));
}

interface Step { icon: string; title: string; body: React.ReactNode }

export function Onboarding() {
  const show = useSyncExternalStore(subscribe, needed, () => false);
  const [i, setI] = useState(0);
  if (!show) return null;

  const steps: Step[] = [
    { icon: "logo", title: "歡迎加入 Realm Breaker", body: <>這裡是你的訓練紀錄：今天練什麼、每組記多少，教練都看得到。花 20 秒看完這幾張就會用了。</> },
    { icon: "🏋️", title: "每做完一組，按一下「記錄」", body: <>重量、次數用大大的 ＋／− 調整，RPE 點一下（<b>按住數字</b>可以看這一級的定義）。記錄後馬上打勾、開始休息計時。<br />上次做過的動作，按「<b>照上次</b>」就把重量次數帶進來。</> },
    { icon: "👆", title: "滑一滑就能操作", body: <>今天頁<b>左右滑</b>換 D1／D2／D3；在最上面<b>往下拉</b>更新資料。底部四個分頁：今天、紀錄、學習、選單。</> },
    { icon: "📶", title: "健身房沒網路也沒關係", body: <>記錄的組、身體狀態、筆記{VIDEO_ENABLED ? "、影片" : ""}會先存在手機，<b>有網路時自動上傳</b>。上方會顯示還有幾筆沒傳。</> },
    {
      icon: "📱", title: isStandalone() ? "你已經把 App 加到主畫面了 👍" : "把 App 加到主畫面",
      body: isStandalone() ? <>之後從主畫面圖示打開就好，會自動登入。</>
        : isIos() ? <>用 Safari 打開這個網站 → 下方<b>分享按鈕</b> → <b>加入主畫面</b>。之後從圖示打開，像 App 一樣全螢幕，也能收到休息結束通知。</>
        : <>瀏覽器右上角選單 → <b>加到主畫面</b>／<b>安裝應用程式</b>。之後從圖示打開，像 App 一樣全螢幕。</>,
    },
  ];
  const step = steps[i];
  const last = i === steps.length - 1;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-3 pb-[calc(16px+var(--rb-safe-bottom))] sm:items-center" role="dialog" aria-modal="true" aria-label="使用導覽">
      <div key={i} className="pop-in max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-3xl bg-card p-5 shadow-2xl">
        <div className="flex justify-center">
          {step.icon === "logo" ? (
            <div className="flex h-24 w-24 items-center justify-center rounded-3xl bg-[#0a0a0b] p-3 shadow-md">
              <img src="/rb-logo.svg" alt="Realm Breaker" width={855} height={1086} className="h-full w-auto" />
            </div>
          ) : (
            <span className="text-5xl" aria-hidden="true">{step.icon}</span>
          )}
        </div>
        <h2 className="mt-3 text-center text-xl font-bold">{step.title}</h2>
        <p className="mt-2 text-center text-sm leading-relaxed text-muted">{step.body}</p>
        <div className="mt-4 flex justify-center gap-1.5" aria-hidden="true">
          {steps.map((_, k) => <span key={k} className={`h-1.5 rounded-full transition-all ${k === i ? "w-5 bg-brand" : "w-1.5 bg-line"}`} />)}
        </div>
        <div className="mt-5 flex gap-2">
          {!last && <button type="button" onClick={finishOnboarding} className="press rounded-xl px-4 py-3 text-sm text-muted">略過</button>}
          <button type="button" onClick={() => (last ? finishOnboarding() : setI(i + 1))} className="press btn-primary flex-1 rounded-xl py-3 text-base font-semibold text-white">
            {last ? "開始使用" : "下一步"}
          </button>
        </div>
        <p className="mt-2 text-center text-[11px] text-muted">第 {i + 1} / {steps.length} 張</p>
      </div>
    </div>
  );
}
