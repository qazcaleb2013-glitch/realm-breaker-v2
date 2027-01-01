"use client";

import { useEffect, useRef, useState } from "react";
import { api, ApiError } from "@/lib/client";
import { useConnection } from "@/lib/offline-cache";
import { ThemeToggle } from "@/components/theme-toggle";

/** 上次登入用的 Email：登出也保留，下次只要輸入密碼。 */
const LAST_EMAIL = "sl2_last_email";

const inputBaseCls =
  "h-[52px] w-full rounded-[14px] border border-[var(--border-control-strong)] bg-[var(--surface-input)] px-4 text-[15px] text-[var(--text-primary)] placeholder:text-[var(--text-dim)] outline-none transition-colors focus:border-[var(--text-primary)]";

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
      .then((me) => window.location.replace(me.role === "coach" ? "/coach" : "/student"))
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
      const { user } = await api<{ user: { role: "student" | "coach" } }>("/api/auth/login", {
        body: { email, password, remember },
      });
      try {
        window.localStorage.setItem(LAST_EMAIL, email.toLowerCase());
      } catch {
        /* 無痕模式 */
      }
      window.location.href = user.role === "coach" ? "/coach" : "/student";
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "連不上伺服器，請確認網路後再試一次。");
      if (err instanceof ApiError && err.status >= 500) {
        const h = (await fetch("/api/drive/health", { cache: "no-store" })
          .then((r) => r.json())
          .catch(() => null)) as { broken?: boolean } | null;
        setDriveBroken(Boolean(h?.broken));
      }
      setBusy(false);
    }
  }

  function forgetEmail() {
    try {
      window.localStorage.removeItem(LAST_EMAIL);
    } catch {
      /* ignore */
    }
    if (emailRef.current) {
      emailRef.current.value = "";
      emailRef.current.focus();
    }
  }

  return (
    <main className="flex min-h-dvh w-full justify-center bg-[var(--bg)] text-[var(--text-primary)]">
      <div className="fade-up flex min-h-dvh w-full max-w-[420px] flex-col justify-between px-6 pb-[max(32px,env(safe-area-inset-bottom))] pt-[max(20px,env(safe-area-inset-top))]">
        {/* 頂部品牌區：自然呈現官方 Logo 與低調深淺切換 */}
        <div>
          <div className="flex items-start justify-between gap-4 pt-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/rb-logo.svg"
              alt="Realm Breaker"
              width={855}
              height={1086}
              className="rb-logo-auto h-[88px] w-auto"
            />
            <ThemeToggle />
          </div>

          <div className="mt-6">
            <p className="rb-kicker">REALM BREAKER</p>
            <h1 className="mt-2 text-[30px] font-semibold leading-[1.2] tracking-[-0.025em] text-[var(--text-primary)]">
              力量訓練系統
            </h1>
            <p className="mt-2 text-sm text-[var(--text-muted)]">
              記錄每一組重量與體感，追蹤長期力量成長。
            </p>
          </div>
        </div>

        {/* 中段表單區：52px 大輸入框、細線框、記住我與切換帳號 */}
        <form onSubmit={submit} className="mt-8 flex flex-1 flex-col justify-between gap-6">
          <div className="space-y-4">
            {offline && (
              <div
                role="status"
                className="rounded-[14px] border border-[var(--border-control)] bg-[var(--surface-control)] p-3.5 text-sm leading-relaxed text-[var(--text-secondary)]"
              >
                目前沒有網路。登入需要連線；之前登入過、沒有登出的人，可以直接從主畫面打開 App 看課表、記錄訓練。
              </div>
            )}

            <label className="block space-y-2">
              <span className="block font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-[var(--text-muted)]">
                電子郵件
              </span>
              <input
                ref={emailRef}
                className={inputBaseCls}
                type="email"
                name="email"
                autoComplete="username"
                inputMode="email"
                autoCapitalize="none"
                required
                placeholder="you@example.com"
              />
            </label>

            <label className="block space-y-2">
              <span className="block font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-[var(--text-muted)]">
                密碼
              </span>
              <div className="relative">
                <input
                  ref={passwordRef}
                  className={`${inputBaseCls} pr-14`}
                  type={showPw ? "text" : "password"}
                  name="password"
                  autoComplete="current-password"
                  required
                  placeholder="輸入密碼"
                />
                <button
                  type="button"
                  onClick={() => setShowPw((v) => !v)}
                  aria-label={showPw ? "隱藏密碼" : "顯示密碼"}
                  aria-pressed={showPw}
                  className="press absolute inset-y-0 right-1 flex h-[52px] w-11 items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  <EyeIcon open={showPw} />
                </button>
              </div>
            </label>

            <div className="flex items-center justify-between gap-2 pt-0.5">
              <label className="inline-flex min-h-11 cursor-pointer items-center gap-2.5 text-sm text-[var(--text-secondary)]">
                <input
                  type="checkbox"
                  checked={remember}
                  onChange={(e) => setRemember(e.target.checked)}
                  className="h-5 w-5 rounded border-[var(--border-control-strong)] accent-[var(--accent)]"
                />
                <span>保持登入 30 天</span>
              </label>
              <button
                type="button"
                onClick={forgetEmail}
                className="inline-flex min-h-11 items-center text-[13px] text-[var(--text-muted)] underline-offset-4 hover:text-[var(--text-primary)] hover:underline"
              >
                換一個帳號
              </button>
            </div>
            {!remember && (
              <p className="-mt-2 text-xs text-[var(--text-dim)]">關掉瀏覽器就會自動登出</p>
            )}

            {error && (
              <div
                role="alert"
                className="rounded-[14px] border border-[var(--accent)]/40 bg-[var(--accent-soft)] p-3.5 text-sm text-[var(--text-primary)]"
              >
                {error}
              </div>
            )}

            {driveBroken && (
              <div className="rounded-[14px] border border-warn/40 bg-warn/10 p-3.5 text-sm text-[var(--text-primary)]">
                資料庫（Google 雲端硬碟）的授權過期了，所以暫時登入不了。你的資料都還在。請教練到{" "}
                <a href="/api/drive/connect" className="underline">
                  這裡重新授權
                </a>
                ，學員先不用重試。
              </div>
            )}
          </div>

          {/* 底部單一高對比主動作鍵（54px 高、16px 圓角，無 Google 登入） */}
          <div className="space-y-3 pt-4">
            <button
              type="submit"
              disabled={busy}
              className="press btn-primary flex h-[54px] w-full items-center justify-center rounded-[16px] text-[15.5px] font-semibold tracking-[0.02em] disabled:opacity-60"
            >
              {busy ? "登入中…" : "登入帳號"}
            </button>
            <p className="text-center text-[11.5px] leading-relaxed text-[var(--text-dim)]">
              學員與教練皆透過相同入口自動辨識身分
              <br />
              忘記密碼請找教練重設
            </p>
          </div>
        </form>
      </div>
    </main>
  );
}

function EyeIcon({ open }: { open: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
      {!open && <path d="M4 4l16 16" />}
    </svg>
  );
}
