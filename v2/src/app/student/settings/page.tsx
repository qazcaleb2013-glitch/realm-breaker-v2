"use client";

import { useEffect, useState, type ReactNode } from "react";
import { PageHeader } from "@/components/shell";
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
const ACCENTS: [Accent, string, string][] = [
  ["red", "品牌橘紅", "#FF5A1F"],
  ["blue", "藍", "#1f6feb"],
  ["green", "綠", "#1f8a4c"],
  ["gold", "金", "#b7791f"],
  ["purple", "紫", "#6e40c9"],
];

function Seg<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: [T, string][];
  onChange: (v: T) => void;
}) {
  return (
    <div
      className="flex gap-1 rounded-[12px] border border-[var(--border-control)] bg-[var(--surface-control)] p-1 text-xs"
      role="radiogroup"
    >
      {options.map(([v, l]) => {
        const active = value === v;
        return (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(v)}
            className={`min-h-10 flex-1 rounded-[9px] px-2 font-medium transition ${
              active
                ? "bg-[var(--rpe-selected-bg)] font-semibold text-[var(--rpe-selected-text)]"
                : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            }`}
          >
            {l}
          </button>
        );
      })}
    </div>
  );
}

/** 混合方向極簡 1px 細線收合列（預設收起，點擊展開）。 */
function HairlineFold({
  title,
  sub,
  children,
}: {
  title: string;
  sub?: string;
  children: ReactNode;
}) {
  return (
    <details className="group border-b border-[var(--rule)]">
      <summary className="flex min-h-[52px] cursor-pointer list-none items-center justify-between gap-2 py-3 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0">
          <span className="text-[15px] font-medium text-[var(--text-primary)]">{title}</span>
          {sub && <span className="ml-2 text-xs text-[var(--text-muted)]">{sub}</span>}
        </span>
        <span className="shrink-0 text-xs text-[var(--text-muted)] transition-transform group-open:rotate-180" aria-hidden="true">
          ▾
        </span>
      </summary>
      <div className="pb-4 pt-1">{children}</div>
    </details>
  );
}

export default function SettingsPage() {
  const [prefs, update] = usePrefs();
  const [me, setMe] = useState<{ name: string; email: string } | null>(null);
  useEffect(() => {
    api<{ name: string; email: string }>("/api/me").then(setMe).catch(() => undefined);
  }, []);

  async function logout() {
    if (!confirmLogout()) return;
    await api("/api/auth/logout", { method: "POST", body: {} });
    window.location.href = "/";
  }
  const p = prefs ?? parsePrefs(null);

  return (
    <div className="space-y-7 pb-10">
      <PageHeader kicker="SETTINGS" title="我的設定" />

      {/* 分組 1：帳號與資料（基本資料與修改密碼預設收合） */}
      <section>
        <h2 className="rb-kicker border-b border-[var(--rule)] pb-2">帳號與資料</h2>
        <div className="divide-y divide-[var(--rule)] border-b border-[var(--rule)] text-sm">
          <div className="flex min-h-[48px] items-center justify-between gap-3 py-2.5">
            <span className="text-[var(--text-secondary)]">名字</span>
            <span className="font-medium text-[var(--text-primary)]">{me?.name ?? "…"}</span>
          </div>
          <div className="flex min-h-[48px] items-center justify-between gap-3 py-2.5">
            <span className="text-[var(--text-secondary)]">登入 Email</span>
            <span className="font-mono text-xs text-[var(--text-muted)]">{me?.email ?? "…"}</span>
          </div>
        </div>
        <p className="border-b border-[var(--rule)] py-2.5 text-xs text-[var(--text-muted)]">
          Email 由教練建立，要更改請找教練。
        </p>

        <HairlineFold title="基本資料" sub="用來評估恢復力">
          <ProfileForm />
        </HairlineFold>

        <HairlineFold title="修改密碼">
          <div className="[&>section]:!border-0 [&>section]:!bg-transparent [&>section]:!p-0 [&>section]:!shadow-none [&>section>h2]:hidden">
            <ChangePassword />
          </div>
        </HairlineFold>
      </section>

      {/* 分組 2：外觀（11 組深色主題預設收合，展開可立即切換） */}
      <section>
        <h2 className="rb-kicker border-b border-[var(--rule)] pb-2">外觀 · 只套用在這支手機</h2>
        <div className="divide-y divide-[var(--rule)] border-b border-[var(--rule)]">
          <div className="space-y-2 py-4">
            <p className="text-[14px] font-medium text-[var(--text-primary)]">深淺模式</p>
            <Seg value={p.theme} options={THEMES} onChange={(theme) => update({ theme })} />
          </div>

          <DarkThemeRow />

          <div className="space-y-2 py-4">
            <p className="text-[14px] font-medium text-[var(--text-primary)]">風格</p>
            <Seg value={p.style} options={STYLES} onChange={(style) => update({ style })} />
          </div>

          <div className="space-y-2 py-4">
            <p className="text-[14px] font-medium text-[var(--text-primary)]">文字大小</p>
            <Seg value={p.size} options={SIZES} onChange={(size) => update({ size })} />
          </div>

          <div className="space-y-2.5 py-4">
            <p className="text-[14px] font-medium text-[var(--text-primary)]">淺色主色</p>
            <div className="flex gap-3">
              {ACCENTS.map(([v, l, c]) => (
                <button
                  key={v}
                  type="button"
                  aria-label={l}
                  title={l}
                  onClick={() => update({ accent: v })}
                  className={`h-9 w-9 rounded-full transition ${
                    p.accent === v ? "ring-2 ring-[var(--text-primary)] ring-offset-2 ring-offset-[var(--bg)]" : ""
                  }`}
                  style={{ background: c }}
                />
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 分組 3：訓練畫面 */}
      <section>
        <h2 className="rb-kicker border-b border-[var(--rule)] pb-2">訓練畫面</h2>
        <div className="divide-y divide-[var(--rule)] border-b border-[var(--rule)]">
          <div className="space-y-2 py-4">
            <p className="text-[14px] font-medium text-[var(--text-primary)]">今日課表版面</p>
            <Seg
              value={p.logMode ? "on" : "off"}
              options={[
                ["off", "標準版面（預設）"],
                ["on", "日誌模式（表格）"],
              ]}
              onChange={(v) => update({ logMode: v === "on" })}
            />
            <p className="text-xs text-[var(--text-muted)]">
              日誌模式改用高密度表格，一屏對照上週組數並原地改組。
            </p>
          </div>

          <div className="space-y-2 py-4">
            <p className="text-[14px] font-medium text-[var(--text-primary)]">健身房模式（大字大鍵）</p>
            <Seg
              value={p.gym ? "on" : "off"}
              options={[
                ["off", "關"],
                ["on", "開"],
              ]}
              onChange={(v) => update({ gym: v === "on" })}
            />
            <p className="text-xs text-[var(--text-muted)]">
              字更大、按鈕更大，流汗或戴手套也好按。側邊抽屜底部也能快速切換。
            </p>
          </div>

          <RestPushSetting />

          <div className="space-y-2 py-4">
            <p className="text-[14px] font-medium text-[var(--text-primary)]">按鈕震動回饋</p>
            <Seg
              value={p.haptics ? "on" : "off"}
              options={[
                ["off", "關"],
                ["on", "開"],
              ]}
              onChange={(v) => update({ haptics: v === "on" })}
            />
            <p className="text-xs text-[var(--text-muted)]">
              Android 用震動，iPhone（iOS 18 以上）用系統觸感。
            </p>
          </div>
        </div>
      </section>

      <button
        type="button"
        onClick={logout}
        className="rb-touch-btn h-12 w-full rounded-[14px] text-sm font-medium text-[var(--accent)]"
      >
        登出
      </button>
    </div>
  );
}

/** 深色主題：預設收合只顯示目前主題，展開顯示全部 11 組。 */
function DarkThemeRow() {
  const [prefs] = usePrefs();
  const [open, setOpen] = useState(false);
  const current = darkThemeOf(prefs?.darkTheme ?? DEFAULT_DARK_THEME);

  return (
    <div className="py-4">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[14px] font-medium text-[var(--text-primary)]">深色主題</p>
          <p className="mt-1 flex items-center gap-2 truncate text-xs text-[var(--text-muted)]">
            <span
              className="inline-block h-3 w-3 shrink-0 rounded-full border border-[var(--border-control-strong)]"
              style={{ background: current.brand }}
              aria-hidden="true"
            />
            <span>{current.name}</span>
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="rb-touch-btn h-11 shrink-0 px-3.5 text-xs font-medium"
        >
          {open ? "收起 ▴" : "更換（11 組）▾"}
        </button>
      </div>
      {open && (
        <div className="mt-3">
          <ThemePicker />
        </div>
      )}
    </div>
  );
}

/** 休息結束通知：開了之後，輔助項倒數結束時螢幕關著也會跳通知。 */
function RestPushSetting() {
  const on = useRestPush();
  const [msg, setMsg] = useState("");
  return (
    <div className="space-y-2 py-4">
      <p className="text-[14px] font-medium text-[var(--text-primary)]">休息結束通知</p>
      <Seg
        value={on ? "on" : "off"}
        options={[
          ["off", "關"],
          ["on", "開"],
        ]}
        onChange={async (v) => {
          setMsg("");
          if (v === "on") setMsg((await enableRestPush()) || "✓ 已開啟");
          else await disableRestPush();
        }}
      />
      <p className="text-xs text-[var(--text-muted)]">
        {msg ||
          (on === null
            ? "iPhone 要先把 App 加到主畫面，從圖示打開後才能開啟。"
            : "輔助項休息倒數結束時，螢幕關著也會跳通知。")}
      </p>
    </div>
  );
}
