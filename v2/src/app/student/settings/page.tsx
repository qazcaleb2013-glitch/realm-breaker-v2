"use client";

import { useEffect, useState } from "react";
import { Card, Fold, PageHeader } from "@/components/shell";
import { ChangePassword } from "@/components/password-panels";
import { ProfileForm } from "@/components/profile-form";
import { confirmLogout } from "@/lib/sync";
import { disableRestPush, enableRestPush, useRestPush } from "@/lib/push-client";
import { api } from "@/lib/client";
import { parsePrefs, type Accent, type Size, type Style, type Theme } from "@/lib/ui-prefs";
import { usePrefs } from "@/lib/use-prefs";
import { ThemePicker } from "@/components/theme-picker";
import { DEFAULT_DARK_THEME, darkThemeOf } from "@/lib/dark-themes";

const STYLES: [Style, string][] = [["lab", "科學"], ["classic", "經典"]];
const THEMES: [Theme, string][] = [["system", "跟隨手機"], ["light", "淺色日光"], ["dark", "深色"]];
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

export default function SettingsPage() {
  const [prefs, update] = usePrefs();
  const [me, setMe] = useState<{ name: string; email: string } | null>(null);
  useEffect(() => { api<{ name: string; email: string }>("/api/me").then(setMe).catch(() => undefined); }, []);

  async function logout() {
    if (!confirmLogout()) return;
    await api("/api/auth/logout", { method: "POST", body: {} });
    window.location.href = "/";
  }
  const p = prefs ?? parsePrefs(null);

  return (
    <div className="space-y-3 pb-6">
      <PageHeader kicker="SETTINGS" title="我的設定" />

      {/* RB-16：分成「帳號與資料」「外觀」「訓練畫面」三組；長表單與 11 組主題預設收起 */}
      <section className="space-y-2">
        <h2 className="px-1 text-xs font-bold tracking-wide text-muted">帳號與資料</h2>
        <Card className="space-y-2 text-sm">
          <div className="flex justify-between"><span>名字</span><span className="text-muted">{me?.name ?? "…"}</span></div>
          <div className="flex justify-between"><span>登入 Email</span><span className="text-muted">{me?.email ?? "…"}</span></div>
          <p className="text-xs text-muted">Email 由教練建立，要更改請找教練。</p>
        </Card>
        <Fold title="基本資料" sub="用來評估恢復力">
          <ProfileForm />
        </Fold>
        <Fold title="修改密碼">
          <div className="[&>section]:!border-0 [&>section]:!bg-transparent [&>section]:!p-0 [&>section]:!shadow-none [&>section>h2]:hidden">
            <ChangePassword />
          </div>
        </Fold>
      </section>

      <section className="space-y-2">
        <h2 className="px-1 text-xs font-bold tracking-wide text-muted">外觀（只套用在這支手機）</h2>
        <Card className="space-y-4">
          <div><p className="mb-1 text-sm">深淺模式</p><Seg value={p.theme} options={THEMES} onChange={(theme) => update({ theme })} /></div>
          <DarkThemeRow />
          <div><p className="mb-1 text-sm">風格</p><Seg value={p.style} options={STYLES} onChange={(style) => update({ style })} /></div>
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

      <section className="space-y-2">
        <h2 className="px-1 text-xs font-bold tracking-wide text-muted">訓練畫面</h2>
        <Card className="space-y-4">
          <div>
            <p className="mb-1 text-sm">今日課表版面</p>
            <Seg value={p.logMode ? "on" : "off"} options={[["off", "標準卡片（預設）"], ["on", "日誌模式（表格）"]]} onChange={(v) => update({ logMode: v === "on" })} />
            <p className="mt-1 text-xs text-muted">日誌模式是高密度表格，一屏對照上週組數。</p>
          </div>
          <div>
            <p className="mb-1 text-sm">健身房模式（大字大鍵）</p>
            <Seg value={p.gym ? "on" : "off"} options={[["off", "關"], ["on", "開"]]} onChange={(v) => update({ gym: v === "on" })} />
            <p className="mt-1 text-xs text-muted">字更大、按鈕更大，流汗或戴手套也好按。選單底部的「大字」也能快速切換。</p>
          </div>
          <RestPushSetting />
          <div>
            <p className="mb-1 text-sm">按鈕震動回饋</p>
            <Seg value={p.haptics ? "on" : "off"} options={[["off", "關"], ["on", "開"]]} onChange={(v) => update({ haptics: v === "on" })} />
            <p className="mt-1 text-xs text-muted">Android 用震動，iPhone（iOS 18 以上）用系統觸感。</p>
          </div>
        </Card>
      </section>

      <button onClick={logout} className="w-full rounded-xl border border-line bg-card py-3 text-brand">登出</button>
    </div>
  );
}

/** 深色主題：平常只顯示目前用哪一組，點「更換」才列出 11 組（RB-16）。 */
function DarkThemeRow() {
  const [prefs] = usePrefs();
  const [open, setOpen] = useState(false);
  const current = darkThemeOf(prefs?.darkTheme ?? DEFAULT_DARK_THEME);
  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm">深色主題</p>
          <p className="flex items-center gap-1.5 truncate text-xs text-muted">
            <span className="inline-block h-3 w-3 shrink-0 rounded-full border border-line" style={{ background: current.brand }} aria-hidden="true" />
            {current.name}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="shrink-0 rounded-lg border border-line px-2.5 py-1.5 text-xs font-bold text-ink hover:border-brand/50"
        >
          {open ? "收起 ▴" : "更換（11 組）▾"}
        </button>
      </div>
      {open && <div className="mt-2"><ThemePicker /></div>}
    </div>
  );
}

/** 休息結束通知：開了之後，輔助項倒數結束時螢幕關著也會跳通知。 */
function RestPushSetting() {
  const on = useRestPush();
  const [msg, setMsg] = useState("");
  return (
    <div>
      <p className="mb-1 text-sm">休息結束通知</p>
      <Seg value={on ? "on" : "off"} options={[["off", "關"], ["on", "開"]]}
        onChange={async (v) => { setMsg(""); if (v === "on") setMsg((await enableRestPush()) || "✓ 已開啟"); else await disableRestPush(); }} />
      <p className="mt-1 text-xs text-muted">{msg || (on === null ? "iPhone 要先把 App 加到主畫面，從圖示打開後才能開啟。" : "輔助項休息倒數結束時，螢幕關著也會跳通知。")}</p>
    </div>
  );
}
