"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api-client";
import { DEMO_ACCOUNTS } from "@/lib/demo-accounts";

type Role = "student" | "coach";
const ACCOUNTS_BY_ROLE: Record<Role, typeof DEMO_ACCOUNTS> = {
  student: DEMO_ACCOUNTS.filter((a) => a.role === "student"),
  coach: DEMO_ACCOUNTS.filter((a) => a.role === "coach"),
};
const ROLE_COPY: Record<Role, { tag: string; title: string; sub: string; home: string }> = {
  student: { tag: "學生端", title: "學生登入", sub: "登入查看今日課表與訓練紀錄", home: "/student" },
  coach: { tag: "教練端", title: "教練登入", sub: "登入看學生名單", home: "/coach" },
};
const STUDENT_ONLY_MSG = "此頁面需以學生身分登入";
import { BrandMark } from "@/components/brand-mark";
import { HealthLog } from "@/components/health-log";
import { MEDICAL_DISCLAIMER } from "@/lib/labels";

const MONO = { fontFamily: "var(--font-geist-mono), ui-monospace, SFMono-Regular, Menlo, monospace" };

export function LoginPanel() {
  const router = useRouter();
  const [role, setRole] = useState<Role>("student");
  const [email, setEmail] = useState(ACCOUNTS_BY_ROLE.student[0].email);
  const [password, setPassword] = useState(ACCOUNTS_BY_ROLE.student[0].password);
  const accounts = ACCOUNTS_BY_ROLE[role];
  const copy = ROLE_COPY[role];

  function selectRole(next: Role) {
    if (next === role) return;
    setRole(next);
    setMode("login");
    setEmail(ACCOUNTS_BY_ROLE[next][0].email);
    setPassword(ACCOUNTS_BY_ROLE[next][0].password);
    setError(null);
  }
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [busy, setBusy] = useState(false);
  // 學生登入或註冊後，先在這裡輸入今天的晨間數據，再進課表。
  const [morningStep, setMorningStep] = useState(false);

  useEffect(() => {
    let active = true;
    api<{ user: { role: "student" | "coach" } | null }>("/api/auth/session")
      .then((data) => {
        if (!active) return;
        if (new URLSearchParams(window.location.search).get("notice") === "student-only") {
          setError(STUDENT_ONLY_MSG);
        }
        if (!data.user) return;
        if (data.user.role === "student") router.replace("/student");
        else router.replace("/coach");
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [router]);

  async function submit(nextEmail = email, nextPassword = password) {
    setBusy(true);
    setError(null);
    try {
      const result = await api<{ user: { role: "student" | "coach" } }>(
        "/api/auth/login",
        {
          method: "POST",
          body: JSON.stringify({ email: nextEmail, password: nextPassword }),
        },
      );
      if (result.user.role !== role) {
        await api("/api/auth/logout", { method: "POST" }).catch(() => undefined);
        setError(result.user.role === "coach" ? "此為教練帳號，請切換至「教練」登入" : "此為學生帳號，請切換至「學生」登入");
        setBusy(false);
        return;
      }
      if (result.user.role === "coach") {
        router.replace("/coach");
        return;
      }
      try {
        sessionStorage.setItem("stl-from-login", "1");
      } catch {
        /* private mode */
      }
      setBusy(false);
      setMorningStep(true);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "登入失敗");
      setBusy(false);
    }
  }

  async function register() {
    setBusy(true);
    setError(null);
    try {
      await api<{ user: { role: "student" } }>("/api/auth/register", {
        method: "POST",
        body: JSON.stringify({ name, email, password, inviteCode }),
      });
      try {
        sessionStorage.setItem("stl-from-login", "1");
      } catch {
        /* private mode */
      }
      setBusy(false);
      setMorningStep(true);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "註冊失敗");
      setBusy(false);
    }
  }

  const isRegister = role === "student" && mode === "register";

  if (morningStep) {
    return (
      <main className="mx-auto grid min-h-dvh w-full max-w-md content-start gap-4 px-4 py-8">
        <section className="glass-card grid gap-3 px-5 py-5">
          <h1 className="text-[24px] font-semibold leading-tight">今天的晨間數據</h1>
          <p className="text-sm leading-6 text-muted-foreground">
            先填今天的體重、睡眠和 HRV，之後進度頁會畫出恢復曲線。不想填可以直接略過。
          </p>
          <HealthLog />
          <Button type="button" className="h-12 bg-brand text-black hover:bg-brand/90" onClick={() => router.replace("/student")}>
            進入課表
          </Button>
        </section>
      </main>
    );
  }

  return (
    <div className="relative isolate flex min-h-[100dvh] items-center justify-center overflow-hidden bg-background px-5 py-10 text-foreground">
      {/* subtle tech grid + glow */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10 opacity-100 [mask-image:radial-gradient(ellipse_70%_60%_at_50%_40%,#000_30%,transparent_80%)]"
        style={{
          backgroundImage:
            "linear-gradient(to right, rgba(255,255,255,0.045) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.045) 1px, transparent 1px)",
          backgroundSize: "32px 32px",
        }}
      />
      <div
        aria-hidden
        className="pointer-events-none absolute left-1/2 top-[18%] -z-10 h-[340px] w-[340px] -translate-x-1/2 rounded-full bg-brand/[0.09] blur-3xl"
      />

      <main className="w-full max-w-[380px]">
        <div className="mb-7 flex flex-col items-center text-center">
          <BrandMark variant="dark" size={132} className="mb-2" priority />
          <p className="text-[11px] font-medium uppercase tracking-[0.22em] text-brand-soft" style={MONO}>
            Realm Breaker
          </p>
          <p className="mt-1 text-[11px] uppercase tracking-[0.18em] text-muted-foreground" style={MONO}>
            {copy.tag}
          </p>
        </div>

        <div className="glass-card p-6 sm:p-7">
          <div
            role="tablist"
            aria-label="登入身分"
            className="mb-6 grid grid-cols-2 gap-1 rounded-xl border border-white/[0.08] bg-black/40 p-1"
            style={MONO}
          >
            {(["student", "coach"] as const).map((r) => {
              const active = role === r;
              return (
                <button
                  key={r}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  disabled={busy}
                  onClick={() => selectRole(r)}
                  className={`h-10 rounded-lg text-sm font-medium tracking-[0.12em] transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/15 ${
                    active
                      ? "bg-white/[0.08] text-white ring-1 ring-brand/40"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {r === "student" ? "學生" : "教練"}
                  <span className={`ml-1.5 text-[10px] uppercase ${active ? "text-brand-soft" : "text-subtle-foreground"}`}>
                    {r === "student" ? "Athlete" : "Coach"}
                  </span>
                </button>
              );
            })}
          </div>
          <h1 className="text-[26px] font-semibold tracking-tight text-white">{isRegister ? "學生註冊" : copy.title}</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">{isRegister ? "註冊需邀請碼，且 Email 須已獲教練許可" : copy.sub}</p>

          <form
            className="mt-6 grid gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              if (isRegister) void register();
              else void submit();
            }}
          >
            {isRegister ? (
              <label className="grid gap-1.5">
                <span className="text-[11px] uppercase tracking-[0.14em] text-muted-foreground" style={MONO}>
                  姓名 / Name
                </span>
                <Input
                  type="text"
                  autoComplete="name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  className="h-12 rounded-lg border-white/10 bg-black/40 text-base text-foreground shadow-none transition placeholder:text-subtle-foreground focus-visible:border-brand/60 focus-visible:ring-4 focus-visible:ring-brand/15"
                  required
                />
              </label>
            ) : null}
            {isRegister ? (
              <label className="grid gap-1.5">
                <span className="text-[11px] uppercase tracking-[0.14em] text-muted-foreground" style={MONO}>
                  邀請碼 / Invite code
                </span>
                <Input
                  type="text"
                  autoComplete="off"
                  value={inviteCode}
                  onChange={(event) => setInviteCode(event.target.value)}
                  className="h-12 rounded-lg border-white/10 bg-black/40 text-base text-foreground shadow-none transition placeholder:text-subtle-foreground focus-visible:border-brand/60 focus-visible:ring-4 focus-visible:ring-brand/15"
                  required
                />
              </label>
            ) : null}
            <label className="grid gap-1.5">
              <span className="text-[11px] uppercase tracking-[0.14em] text-muted-foreground" style={MONO}>
                帳號 / Email
              </span>
              <Input
                type="email"
                inputMode="email"
                autoComplete="username"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="h-12 rounded-lg border-white/10 bg-black/40 text-base text-foreground shadow-none transition placeholder:text-subtle-foreground focus-visible:border-brand/60 focus-visible:ring-4 focus-visible:ring-brand/15"
                required
              />
            </label>
            <label className="grid gap-1.5">
              <span className="text-[11px] uppercase tracking-[0.14em] text-muted-foreground" style={MONO}>
                密碼 / Password
              </span>
              <Input
                type="password"
                autoComplete={isRegister ? "new-password" : "current-password"}
                minLength={isRegister ? 8 : undefined}
                placeholder={isRegister ? "至少 8 個字元" : undefined}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="h-12 rounded-lg border-white/10 bg-black/40 text-base text-foreground shadow-none transition placeholder:text-subtle-foreground focus-visible:border-brand/60 focus-visible:ring-4 focus-visible:ring-brand/15"
                required
              />
            </label>
            {error ? (
              <p className="rounded-lg border border-destructive/40 bg-destructive/12 px-3 py-2 text-sm text-destructive" role="alert">
                {error}
              </p>
            ) : null}
            <Button
              type="submit"
              className="mt-1 h-12 rounded-lg bg-white text-base font-medium text-black hover:bg-white/85"
              disabled={busy}
            >
              {busy ? (isRegister ? "註冊中…" : "進入中…") : isRegister ? "註冊" : "進入"}
            </Button>
            {role === "student" ? (
              <button
                type="button"
                disabled={busy}
                className="text-sm text-muted-foreground underline-offset-4 hover:text-brand-soft hover:underline"
                onClick={() => {
                  setError(null);
                  if (mode === "login") {
                    setMode("register");
                    setEmail("");
                    setPassword("");
                  } else {
                    setMode("login");
                  }
                }}
              >
                {isRegister ? "已有帳號？返回登入" : "還沒有帳號？註冊"}
              </button>
            ) : null}
          </form>

          {isRegister ? null : <div className="mt-7">
            <div className="flex items-center gap-3 text-[10px] uppercase tracking-[0.2em] text-muted-foreground" style={MONO}>
              <span className="h-px flex-1 bg-white/10" />
              示範帳號
              <span className="h-px flex-1 bg-white/10" />
            </div>
            <div className="mt-3 grid gap-2">
              {accounts.map((account) => (
                <button
                  key={account.email}
                  type="button"
                  disabled={busy}
                  className="group flex items-center justify-between rounded-lg border border-white/[0.08] bg-white/[0.03] px-3.5 py-3 text-left transition hover:border-brand/40 hover:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/15 disabled:opacity-60"
                  onClick={() => {
                    setEmail(account.email);
                    setPassword(account.password);
                    void submit(account.email, account.password);
                  }}
                >
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-foreground">{account.name}</span>
                    <span className="block truncate text-xs text-muted-foreground" style={MONO}>
                      {account.email}
                    </span>
                  </span>
                  <span className="text-subtle-foreground transition group-hover:translate-x-0.5 group-hover:text-brand-soft">→</span>
                </button>
              ))}
            </div>
          </div>}
        </div>

        <p className="mt-6 px-1 text-center text-[11px] leading-5 text-subtle-foreground">{MEDICAL_DISCLAIMER}</p>
      </main>
    </div>
  );
}
