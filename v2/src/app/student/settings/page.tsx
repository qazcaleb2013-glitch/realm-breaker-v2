"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Card } from "@/components/shell";
import { ChangePassword } from "@/components/password-panels";
import { api } from "@/lib/client";
import { applyPrefs, parsePrefs, PREFS_KEY, type Accent, type Size, type Style, type Theme, type UiPrefs } from "@/lib/ui-prefs";

const STYLES: [Style, string][] = [["lab", "科學"], ["classic", "經典"]];
const THEMES: [Theme, string][] = [["light", "淺色"], ["dark", "深色"], ["system", "跟隨手機"]];
const SIZES: [Size, string][] = [["s", "小"], ["m", "標準"], ["l", "大"], ["xl", "特大"]];
const ACCENTS: [Accent, string, string][] = [["red", "品牌紅", "#c8102e"], ["blue", "藍", "#1f6feb"], ["green", "綠", "#1f8a4c"], ["gold", "金", "#b7791f"], ["purple", "紫", "#6e40c9"]];

function Seg<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="flex rounded-lg bg-brand-soft/40 p-1 text-sm" role="radiogroup">
      {options.map(([v, l]) => (
        <button key={v} role="radio" aria-checked={value === v} onClick={() => onChange(v)}
          className={`flex-1 rounded-md px-2 py-1.5 ${value === v ? "bg-card font-bold shadow-sm" : "text-muted"}`}>{l}</button>
      ))}
    </div>
  );
}

const EVENT = "sl2-ui-prefs";
let cached: { raw: string | null; value: UiPrefs } | null = null;
function snapshot(): UiPrefs {
  let raw: string | null = null;
  try { raw = window.localStorage.getItem(PREFS_KEY); } catch { /* 無法讀取就用預設 */ }
  if (!cached || cached.raw !== raw) cached = { raw, value: parsePrefs(raw) };
  return cached.value;
}
function subscribe(cb: () => void) { window.addEventListener(EVENT, cb); return () => window.removeEventListener(EVENT, cb); }

export default function SettingsPage() {
  const prefs = useSyncExternalStore(subscribe, snapshot, () => null);
  const [me, setMe] = useState<{ name: string; email: string } | null>(null);
  useEffect(() => { api<{ name: string; email: string }>("/api/me").then(setMe).catch(() => undefined); }, []);

  function update(patch: Partial<UiPrefs>) {
    const next = { ...(prefs ?? parsePrefs(null)), ...patch };
    try { window.localStorage.setItem(PREFS_KEY, JSON.stringify(next)); } catch { /* 無法儲存就只套用這次 */ }
    applyPrefs(next);
    window.dispatchEvent(new Event(EVENT));
  }
  async function logout() {
    await api("/api/auth/logout", { method: "POST", body: {} });
    window.location.href = "/";
  }
  const p = prefs ?? parsePrefs(null);

  return (
    <div className="space-y-4 pb-6">
      <h1 className="text-xl font-bold">設定</h1>

      <section>
        <h2 className="mb-1 px-1 text-xs tracking-wide text-muted">帳號</h2>
        <Card className="space-y-2 text-sm">
          <div className="flex justify-between"><span>名字</span><span className="text-muted">{me?.name ?? "…"}</span></div>
          <div className="flex justify-between"><span>登入 Email</span><span className="text-muted">{me?.email ?? "…"}</span></div>
          <p className="text-xs text-muted">Email 由教練建立，要更改請找教練。</p>
        </Card>
      </section>
      <ChangePassword />

      <section>
        <h2 className="mb-1 px-1 text-xs tracking-wide text-muted">外觀（只套用在這支手機）</h2>
        <Card className="space-y-4">
          <div><p className="mb-1 text-sm">風格</p><Seg value={p.style} options={STYLES} onChange={(style) => update({ style })} /></div>
          <div><p className="mb-1 text-sm">主題</p><Seg value={p.theme} options={THEMES} onChange={(theme) => update({ theme })} /></div>
          <div><p className="mb-1 text-sm">文字大小</p><Seg value={p.size} options={SIZES} onChange={(size) => update({ size })} /></div>
          <div>
            <p className="mb-2 text-sm">主色</p>
            <div className="flex gap-3">
              {ACCENTS.map(([v, l, c]) => (
                <button key={v} aria-label={l} title={l} onClick={() => update({ accent: v })}
                  className={`h-8 w-8 rounded-full ${p.accent === v ? "ring-2 ring-ink ring-offset-2 ring-offset-card" : ""}`} style={{ background: c }} />
              ))}
            </div>
          </div>
        </Card>
      </section>

      <button onClick={logout} className="w-full rounded-xl border border-line bg-card py-3 text-brand">登出</button>
    </div>
  );
}
