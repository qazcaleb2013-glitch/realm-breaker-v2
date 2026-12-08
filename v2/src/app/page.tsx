"use client";

import { useEffect, useState } from "react";
import { Btn, ErrorList, Field, inputCls } from "@/components/shell";
import { Logo } from "@/components/student-shell";
import { api, ApiError } from "@/lib/client";
import { servedFromCache } from "@/lib/offline-cache";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // 已經登入就直接進去（從主畫面圖示開啟 App 時不用每次重新登入）
  useEffect(() => {
    if (window.self !== window.top) return; // 背景預載用的隱藏頁面不要跳轉
    api<{ role: "student" | "coach" }>("/api/me")
      .then((me) => window.location.replace(me.role === "coach" ? "/coach" : servedFromCache() ? "/student" : "/student/checkin"))
      .catch(() => undefined);
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { user } = await api<{ user: { role: "student" | "coach" } }>("/api/auth/login", { body: { email, password } });
      window.location.href = user.role === "coach" ? "/coach" : "/student/checkin";
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "無法連線");
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 px-6">
      <div className="flex flex-col items-center text-center">
        <Logo className="w-36" />
        <h1 className="mt-3 text-2xl font-bold tracking-wide">力量訓練紀錄</h1>
        <p className="text-[11px] tracking-[0.25em] text-muted">REALM BREAKER</p>
        <p className="mt-3 text-sm text-muted">今日課表、每組紀錄、教練回饋。</p>
      </div>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Email"><input className={inputCls} type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        <Field label="密碼"><input className={inputCls} type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        <ErrorList message={error} />
        <Btn type="submit" disabled={busy} className="w-full py-3">{busy ? "登入中…" : "登入"}</Btn>
      </form>
    </main>
  );
}
