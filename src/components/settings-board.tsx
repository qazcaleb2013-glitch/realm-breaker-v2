"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { AppHeader } from "@/components/app-header";
import { PageEnter } from "@/components/page-enter";
import { Button } from "@/components/ui/button";
import {
  LIFTS, WORK_TYPES, isOtherWork, toBody, toDraft, type Draft, type ProfileResponse,
} from "@/components/profile-gate";
import { api } from "@/lib/api-client";

type SessionResponse = { user: { role: "student" | "coach"; name: string; email: string } | null };

const inputCls =
  "h-11 w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 text-[15px] outline-none transition placeholder:text-muted-foreground/60 focus:border-brand/60 focus:ring-2 focus:ring-brand/15";

function NumField({ id, label, unit, step = "0.5", value, onChange }: {
  id: string; label: string; unit: string; step?: string; value: string; onChange: (v: string) => void;
}) {
  return (
    <label htmlFor={id} className="grid gap-1.5">
      <span className="text-xs text-muted-foreground">{label}</span>
      <div className="relative">
        <input id={id} type="number" inputMode="decimal" step={step} min={0} value={value} placeholder="—"
          onChange={(e) => onChange(e.target.value)} className={`${inputCls} pr-11`} />
        <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs text-muted-foreground">{unit}</span>
      </div>
    </label>
  );
}

export function SettingsBoard() {
  const router = useRouter();
  const [user, setUser] = useState<NonNullable<SessionResponse["user"]> | null>(null);
  const [profile, setProfile] = useState<ProfileResponse | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [remountKey, setRemountKey] = useState(0);

  const load = useCallback(async () => {
    const session = await api<SessionResponse>("/api/auth/session");
    if (!session.user) { router.replace("/"); return; }
    if (session.user.role !== "student") { router.replace("/?notice=student-only"); return; }
    setUser(session.user);
    const prof = await api<ProfileResponse>("/api/student/profile");
    setProfile(prof);
    setDraft(toDraft(prof.profile));
  }, [router]);

  useEffect(() => {
    let active = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch after paint
    load()
      .catch((e) => { if (active) setError(e instanceof Error ? e.message : "讀取失敗"); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [load]);

  const set = (k: string) => (v: string) => { setSaved(false); setDraft((d) => (d ? { ...d, [k]: v } : d)); };

  async function save() {
    if (!draft) return;
    setBusy(true); setError(null); setSaved(false);
    try {
      const next = await api<ProfileResponse>("/api/student/profile", { method: "PUT", body: JSON.stringify(toBody(draft)) });
      setProfile(next); setDraft(toDraft(next.profile)); setSaved(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "儲存失敗");
    } finally { setBusy(false); }
  }

  async function logout() {
    await api("/api/auth/logout", { method: "POST" });
    router.replace("/");
  }

  async function refresh() {
    setBusy(true); setError(null);
    try { setRemountKey((k) => k + 1); await load(); } catch (e) {
      setError(e instanceof Error ? e.message : "重整失敗");
    } finally { setBusy(false); }
  }

  return (
    <PageEnter className="flex min-h-full flex-col" remountKey={remountKey}>
      <AppHeader title="設定" meta={user ? `${user.name} · ${user.email}` : "學生"} busy={busy || loading} studentNav
        onLogout={() => void logout()} onRefresh={() => void refresh()} />
      <main className="mx-auto grid w-full max-w-3xl flex-1 gap-6 px-4 py-6">
        {loading ? <p className="text-sm text-muted-foreground">正在讀取設定…</p> : null}

        {draft && profile ? (
          <form className="ios-stagger grid gap-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
            <div className="flex items-end justify-between gap-3">
              <div>
                <h2 id="profile" className="text-lg font-semibold tracking-tight">個人資料</h2>
                <p className="text-sm text-muted-foreground">可隨時更新，教練會看到最新版本。</p>
                {profile.missing.length ? (
                  <p className="text-sm text-warning">尚未填寫：{profile.missing.join("、")}</p>
                ) : null}
              </div>
            </div>

            <section className="glass-card grid gap-4 px-5 py-4">
              <p className="text-sm font-medium">身體與訓練年資</p>
              <div className="grid grid-cols-3 gap-3">
                <NumField id="st-height" label="身高" unit="cm" value={draft.heightCm} onChange={set("heightCm")} />
                <NumField id="st-bw" label="體重" unit="kg" step="0.1" value={draft.bodyweightKg} onChange={set("bodyweightKg")} />
                <NumField id="st-years" label="訓練年限" unit="年" value={draft.trainingYears} onChange={set("trainingYears")} />
              </div>
            </section>

            <section className="glass-card grid gap-4 px-5 py-4">
              <p className="text-sm font-medium">SBD 最高／做組穩態（kg）</p>
              {LIFTS.map(({ key, label }) => (
                <div key={key} className="grid grid-cols-3 gap-3">
                  <NumField id={`st-${key}-pr`} label={`${label} PR`} unit="kg" value={draft[`${key}.prKg`]} onChange={set(`${key}.prKg`)} />
                  <NumField id={`st-${key}-3`} label={`${label} 3次組`} unit="kg" value={draft[`${key}.set3Kg`]} onChange={set(`${key}.set3Kg`)} />
                  <NumField id={`st-${key}-5`} label={`${label} 5次組`} unit="kg" value={draft[`${key}.set5Kg`]} onChange={set(`${key}.set5Kg`)} />
                </div>
              ))}
            </section>

            <section className="glass-card grid gap-4 px-5 py-4">
              <p className="text-sm font-medium">工作與病史</p>
              <div className="grid gap-2">
                <span className="text-xs text-muted-foreground">工作類型</span>
                <div className="flex flex-wrap gap-2">
                  {WORK_TYPES.map((w) => {
                    const on = w === "其他" ? isOtherWork(draft.workType) : draft.workType === w;
                    return (
                      <button key={w} type="button" aria-pressed={on}
                        onClick={() => set("workType")(w === "其他" ? (isOtherWork(draft.workType) ? draft.workType : "其他：") : w)}
                        className={`h-9 rounded-full border px-4 text-sm transition ${on ? "border-brand/50 bg-brand/10 text-brand" : "border-white/10 bg-white/[0.04] text-muted-foreground hover:text-foreground"}`}>
                        {w}
                      </button>
                    );
                  })}
                </div>
                {isOtherWork(draft.workType) ? (
                  <input value={draft.workType} onChange={(e) => set("workType")(e.target.value)} maxLength={100}
                    aria-label="工作類型（其他）" placeholder="其他：例如 外送" className={inputCls} />
                ) : null}
              </div>
              <label className="grid gap-1.5">
                <span className="text-xs text-muted-foreground">訓練史</span>
                <textarea rows={4} value={draft.trainingHistory} onChange={(e) => set("trainingHistory")(e.target.value)}
                  placeholder="例如：健力 2 年、曾參加比賽…" className={`${inputCls} h-auto py-2.5 leading-6`} />
              </label>
              <label className="grid gap-1.5">
                <span className="text-xs text-muted-foreground">傷病史</span>
                <textarea rows={3} value={draft.injuryHistory} onChange={(e) => set("injuryHistory")(e.target.value)}
                  placeholder="無則填「無」" className={`${inputCls} h-auto py-2.5 leading-6`} />
              </label>
            </section>

            <div className="flex items-center justify-end gap-3">
              {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
              {saved ? <p role="status" className="text-sm text-success">已儲存</p> : null}
              <Button type="submit" disabled={busy} className="h-11 rounded-full bg-white px-6 text-black hover:bg-white/90">
                {busy ? "儲存中…" : "儲存個人資料"}
              </Button>
            </div>
          </form>
        ) : error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}

        {user ? (
          <section className="grid gap-3">
            <h2 className="text-lg font-semibold tracking-tight">帳號</h2>
            <div className="glass-card flex items-center justify-between gap-3 px-5 py-4">
              <div className="min-w-0">
                <p className="text-sm font-medium">{user.name}</p>
                <p className="truncate text-sm text-muted-foreground">{user.email}</p>
              </div>
              <Button type="button" variant="secondary" className="h-11 rounded-full px-4" disabled={busy} onClick={() => void logout()}>
                登出
              </Button>
            </div>
            <PasswordForm />
          </section>
        ) : null}
      </main>
    </PageEnter>
  );
}

/** 修改密碼：輸入目前密碼與新密碼（至少 8 字）。 */
function PasswordForm() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setDone(false);
    if (next !== confirm) {
      setError("兩次輸入的新密碼不一樣");
      return;
    }
    setBusy(true);
    try {
      await api("/api/auth/password", { method: "POST", body: JSON.stringify({ current, next }) });
      setCurrent("");
      setNext("");
      setConfirm("");
      setDone(true);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "修改失敗");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="glass-card grid gap-3 px-5 py-4" onSubmit={submit}>
      <p className="text-sm font-medium">修改密碼</p>
      <label htmlFor="pw-current" className="grid gap-1.5">
        <span className="text-xs text-muted-foreground">目前密碼</span>
        <input id="pw-current" type="password" autoComplete="current-password" value={current}
          onChange={(e) => setCurrent(e.target.value)} className={inputCls} required />
      </label>
      <label htmlFor="pw-next" className="grid gap-1.5">
        <span className="text-xs text-muted-foreground">新密碼（至少 8 個字元）</span>
        <input id="pw-next" type="password" autoComplete="new-password" minLength={8} value={next}
          onChange={(e) => setNext(e.target.value)} className={inputCls} required />
      </label>
      <label htmlFor="pw-confirm" className="grid gap-1.5">
        <span className="text-xs text-muted-foreground">再輸入一次新密碼</span>
        <input id="pw-confirm" type="password" autoComplete="new-password" minLength={8} value={confirm}
          onChange={(e) => setConfirm(e.target.value)} className={inputCls} required />
      </label>
      <div className="flex items-center justify-end gap-3">
        {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
        {done ? <p role="status" className="text-sm text-success">密碼已更新</p> : null}
        <Button type="submit" disabled={busy} className="h-11 rounded-full bg-white px-6 text-black hover:bg-white/90">
          {busy ? "更新中…" : "更新密碼"}
        </Button>
      </div>
    </form>
  );
}
