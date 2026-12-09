"use client";

import { useEffect, useRef, useState } from "react";
import "./login-v5.css";
import { api, ApiError } from "@/lib/client";
import { servedFromCache, useConnection } from "@/lib/offline-cache";

/** 上次登入用的 Email：登出也保留，下次只要輸入密碼。 */
const LAST_EMAIL = "sl2_last_email";

const fieldCls =
  "w-full rounded-xl border border-white/15 bg-white/[0.07] px-4 py-3 text-base text-white placeholder:text-white/35 outline-none transition-colors focus:border-white/70 focus:bg-white/[0.1]";

export default function LoginPage() {
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const [showPw, setShowPw] = useState(false);
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState("");
  const [driveBroken, setDriveBroken] = useState(false);
  const [busy, setBusy] = useState(false);
  const { offline } = useConnection();

  // 已經登入就直接進去（從主畫面圖示開啟 App 時不用每次重新登入）
  useEffect(() => {
    if (window.self !== window.top) return; // 背景預載用的隱藏頁面不要跳轉
    const saved = window.localStorage.getItem(LAST_EMAIL);
    if (saved && emailRef.current && !emailRef.current.value) {
      emailRef.current.value = saved;
      passwordRef.current?.focus({ preventScroll: true });
    }
    api<{ role: "student" | "coach" }>("/api/me")
      .then((me) => window.location.replace(me.role === "coach" ? "/coach" : servedFromCache() ? "/student" : "/student/checkin"))
      .catch(() => undefined);
  }, []);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const email = (emailRef.current?.value ?? "").trim();
    const password = passwordRef.current?.value ?? "";
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      setError("現在沒有網路，連上後再登入。");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const { user } = await api<{ user: { role: "student" | "coach" } }>("/api/auth/login", { body: { email, password, remember } });
      try { window.localStorage.setItem(LAST_EMAIL, email.toLowerCase()); } catch { /* 無痕模式 */ }
      window.location.href = user.role === "coach" ? "/coach" : "/student/checkin";
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "連不上伺服器，請確認網路後再試一次。");
      if (err instanceof ApiError && err.status >= 500) {
        const h = await fetch("/api/drive/health", { cache: "no-store" }).then((r) => r.json()).catch(() => null) as { broken?: boolean } | null;
        setDriveBroken(Boolean(h?.broken));
      }
      setBusy(false);
    }
  }

  function forgetEmail() {
    try { window.localStorage.removeItem(LAST_EMAIL); } catch { /* ignore */ }
    if (emailRef.current) { emailRef.current.value = ""; emailRef.current.focus(); }
  }

  return (
    <main className="lv5-screen flex min-h-dvh w-full flex-col items-center justify-center px-6 py-8 text-white">
      <div className="lv5-wall" aria-hidden="true">
        <div className="lv5-row r1"><span>200 300 400 500 200 300 400 500</span><span>200 300 400 500 200 300 400 500</span></div>
        <div className="lv5-row r2 fill"><span>PR 200 PR 300 PR 400 PR 500</span><span>PR 200 PR 300 PR 400 PR 500</span></div>
        <div className="lv5-row r3"><span>300 400 500 600 300 400 500 600</span><span>300 400 500 600 300 400 500 600</span></div>
        <div className="lv5-row r4"><span>KG 200 KG 300 KG 400 KG 500</span><span>KG 200 KG 300 KG 400 KG 500</span></div>
        <div className="lv5-row r5"><span>400 500 600 200 400 500 600 200</span><span>400 500 600 200 400 500 600 200</span></div>
      </div>
      <div className="lv5-veil" aria-hidden="true" />

      <div className="fade-up lv5-content w-full max-w-sm">
        <div className="flex flex-col items-center text-center">
          <img src="/rb-logo.svg" alt="Realm Breaker" width={855} height={1086} className="lv5-logo" />
          <h1 className="sr-only">Realm Breaker</h1>
        </div>

        {offline && (
          <div role="status" className="mt-6 rounded-xl border border-white/15 bg-white/[0.06] p-3 text-sm leading-relaxed text-white/80">
            目前沒有網路。登入需要連線；之前登入過、沒有登出的人，可以直接從主畫面打開 App 看課表、記錄訓練。
          </div>
        )}

        <form onSubmit={submit} className="lv5-form mt-6 space-y-4">
          <label className="block text-xs text-white/60">
            Email
            <input ref={emailRef} className={`${fieldCls} lv5-input mt-1`} type="email" name="email" autoComplete="username" inputMode="email" autoCapitalize="none" required placeholder="you@example.com" />
          </label>
          <label className="block text-xs text-white/60">
            密碼
            <div className="relative mt-1">
              <input ref={passwordRef} className={`${fieldCls} lv5-input pr-14`} type={showPw ? "text" : "password"} name="password" autoComplete="current-password" required />
              <button
                type="button"
                onClick={() => setShowPw((v) => !v)}
                aria-label={showPw ? "隱藏密碼" : "顯示密碼"}
                aria-pressed={showPw}
                className="press absolute inset-y-0 right-0 flex w-12 items-center justify-center text-white/60"
              >
                <EyeIcon open={showPw} />
              </button>
            </div>
          </label>

          <label className="flex items-center gap-2 text-sm text-white/80">
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="h-5 w-5 accent-[#ff5a1f]" />
            保持登入 30 天
            {!remember && <span className="text-xs text-white/45">（關掉瀏覽器就登出）</span>}
          </label>

          {error && <div role="alert" className="rounded-xl bg-[#3a0d12] p-3 text-sm text-[#ffb3ba]">{error}</div>}
          {driveBroken && (
            <div className="rounded-xl bg-[#3a2a0d] p-3 text-sm text-[#ffd98a]">
              資料庫（Google 雲端硬碟）的授權過期了，所以暫時登入不了。你的資料都還在。請教練到
              {" "}<a href="/api/drive/connect" className="underline">這裡重新授權</a>，學員先不用重試。
            </div>
          )}

          <button type="submit" disabled={busy} className="press lv5-btn w-full rounded-xl py-3.5 text-base font-semibold text-white disabled:opacity-60">
            {busy ? "登入中…" : "登入"}
          </button>
        </form>

        <div className="lv5-links mt-4 flex items-center justify-between text-xs">
          <button type="button" onClick={forgetEmail} className="underline-offset-2 hover:underline">換一個帳號</button>
          <span>忘記密碼請找教練重設</span>
        </div>
      </div>
    </main>
  );
}

function EyeIcon({ open }: { open: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
      {!open && <path d="M4 4l16 16" />}
    </svg>
  );
}
