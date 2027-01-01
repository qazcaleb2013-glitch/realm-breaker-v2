"use client";

import { useEffect, useState } from "react";
import { Card, PageHeader } from "@/components/shell";
import { ChangePassword } from "@/components/password-panels";
import { ProfileForm } from "@/components/profile-form";
import { confirmLogout } from "@/lib/sync";
import { disableRestPush, enableRestPush, useRestPush } from "@/lib/push-client";
import { api } from "@/lib/client";
import { parsePrefs, type Accent, type Size, type Style, type Theme } from "@/lib/ui-prefs";
import { usePrefs } from "@/lib/use-prefs";
import { ThemePicker } from "@/components/theme-picker";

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
    <div className="space-y-4 pb-6">
      <PageHeader kicker="SETTINGS" title="我的設定" />

      <section>
        <h2 className="mb-1 px-1 text-xs tracking-wide text-muted">帳號</h2>
        <Card className="space-y-2 text-sm">
          <div className="flex justify-between"><span>名字</span><span className="text-muted">{me?.name ?? "…"}</span></div>
          <div className="flex justify-between"><span>登入 Email</span><span className="text-muted">{me?.email ?? "…"}</span></div>
          <p className="text-xs text-muted">Email 由教練建立，要更改請找教練。</p>
        </Card>
      </section>
      <section>
        <h2 className="mb-1 px-1 text-xs tracking-wide text-muted">基本資料（用來評估恢復力）</h2>
        <Card><ProfileForm /></Card>
      </section>
      <ChangePassword />

      <section>
        <h2 className="mb-1 px-1 text-xs tracking-wide text-muted">外觀（只套用在這支手機）</h2>
        <Card className="space-y-4">
          <div><p className="mb-1 text-sm">風格</p><Seg value={p.style} options={STYLES} onChange={(style) => update({ style })} /></div>
          <div><p className="mb-1 text-sm">主題</p><Seg value={p.theme} options={THEMES} onChange={(theme) => update({ theme })} /></div>
          <div>
            <p className="mb-2 text-sm">深色主題（11 組，點了馬上換）</p>
            <ThemePicker />
          </div>
          <div><p className="mb-1 text-sm">文字大小</p><Seg value={p.size} options={SIZES} onChange={(size) => update({ size })} /></div>
          <div>
            <p className="mb-1 text-sm">今日課表版面（日誌模式）</p>
            <Seg value={p.logMode ? "on" : "off"} options={[["off", "標準卡片（預設）"], ["on", "日誌模式（表格）"]]} onChange={(v) => update({ logMode: v === "on" })} />
            <p className="mt-1 text-xs text-muted">日誌模式改用高密度表格，一屏對照上週組數、原地改組並預覽後續動作；預設維持標準卡片版。</p>
          </div>
          <div>
            <p className="mb-1 text-sm">健身房模式（大字大鍵）</p>
            <Seg value={p.gym ? "on" : "off"} options={[["off", "關"], ["on", "開"]]} onChange={(v) => update({ gym: v === "on" })} />
            <p className="mt-1 text-xs text-muted">字更大、純黑高對比、按鈕更大，流汗或戴手套也好按。頂部右上角的「大字」也能快速切換。</p>
          </div>
          <RestPushSetting />
          <div>
            <p className="mb-1 text-sm">按鈕震動回饋</p>
            <Seg value={p.haptics ? "on" : "off"} options={[["off", "關"], ["on", "開"]]} onChange={(v) => update({ haptics: v === "on" })} />
            <p className="mt-1 text-xs text-muted">按按鈕時輕輕震一下。Android 用震動，iPhone（iOS 18 以上）用系統觸感。</p>
          </div>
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
