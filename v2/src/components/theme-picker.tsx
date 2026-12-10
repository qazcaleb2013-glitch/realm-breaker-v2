"use client";

import { DARK_THEMES, DEFAULT_DARK_THEME, type DarkTheme } from "@/lib/dark-themes";
import { usePrefs } from "@/lib/use-prefs";

/**
 * 深色主題選擇器：11 組全列出來，點了馬上切換。
 * 選主題會同時把模式切到深色（深色主題只在深色模式下生效），
 * 選擇存在 localStorage（跟著現有的外觀設定走，見 src/lib/ui-prefs.ts）。
 */
export function ThemePicker() {
  const [prefs, update] = usePrefs();
  const current = prefs?.darkTheme ?? DEFAULT_DARK_THEME;
  return (
    <div>
      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="深色主題">
        {DARK_THEMES.map((t) => (
          <ThemeOption key={t.id} theme={t} selected={t.id === current}
            onSelect={() => update({ darkTheme: t.id, theme: "dark" })} />
        ))}
      </div>
      <p className="mt-2 text-xs text-muted">深色主題只在深色模式下生效，點選會直接切到深色。只儲存在這支手機。</p>
    </div>
  );
}

function ThemeOption({ theme: t, selected, onSelect }: { theme: DarkTheme; selected: boolean; onSelect: () => void }) {
  return (
    <button type="button" role="radio" aria-checked={selected} onClick={onSelect}
      aria-label={`${t.name}：${t.tag}`}
      className={`overflow-hidden rounded-xl border text-left ${selected ? "border-brand ring-2 ring-brand/40" : "border-line"}`}
      style={{ background: t.bg, color: t.ink }}>
      {/* 小預覽：背景、卡片、主色線、文字行，用該主題的真實色票畫 */}
      <span className="block px-2.5 pb-2 pt-2.5" aria-hidden="true">
        <span className="block rounded-md border px-2 py-1.5" style={{ background: t.card, borderColor: t.line }}>
          <span className="block h-1 w-8 rounded-full" style={{ background: t.brand }} />
          <span className="mt-1.5 block h-2 w-4/5 rounded-full" style={{ background: t.ink, opacity: 0.9 }} />
          <span className="mt-1 block h-2 w-3/5 rounded-full" style={{ background: t.muted, opacity: 0.7 }} />
        </span>
        <span className="mt-2 flex items-center justify-between">
          <span className="block h-1.5 w-10 rounded-full" style={{ background: t.brand }} />
          <span className="flex gap-1">
            <span className="block h-2.5 w-2.5 rounded-full" style={{ background: t.brand }} />
            <span className="block h-2.5 w-2.5 rounded-full" style={{ background: t.card, border: `1px solid ${t.line}` }} />
          </span>
        </span>
      </span>
      <span className="block border-t px-2.5 py-1.5" style={{ borderColor: t.line, background: t.nav }}>
        <span className="flex items-center gap-1.5 text-[13px] font-bold leading-tight">
          {selected && <span aria-hidden="true" style={{ color: t.brand }}>✓</span>}{t.name}
        </span>
        <span className="mt-0.5 block text-[11px] leading-tight" style={{ color: t.muted }}>{t.tag}</span>
      </span>
    </button>
  );
}
