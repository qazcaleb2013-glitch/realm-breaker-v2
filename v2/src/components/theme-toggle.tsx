"use client";

import { usePrefs } from "@/lib/use-prefs";
import { resolvedTheme } from "@/lib/ui-prefs";

/** 頂部的深淺色快速切換（太陽／月亮）。點一下就固定成另一種；要跟隨手機可到設定改。 */
export function ThemeToggle({ className = "" }: { className?: string }) {
  const [prefs, update] = usePrefs();
  if (!prefs) return <span className={`inline-block h-11 w-11 ${className}`} aria-hidden="true" />;
  const dark = resolvedTheme(prefs) === "dark";
  return (
    <button type="button" onClick={() => update({ theme: dark ? "light" : "dark" })}
      aria-label={dark ? "切換成淺色模式" : "切換成深色模式"} title={dark ? "淺色模式" : "深色模式"}
      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-muted hover:text-ink ${className}`}>
      {dark ? (
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <circle cx="12" cy="12" r="4.5" /><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
        </svg>
      ) : (
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />
        </svg>
      )}
    </button>
  );
}

/** 頂部的健身房模式快速開關：字更大、對比更高、按鈕更大。 */
export function GymToggle({ className = "" }: { className?: string }) {
  const [prefs, update] = usePrefs();
  if (!prefs) return <span className={`inline-block h-11 w-14 ${className}`} aria-hidden="true" />;
  const on = prefs.gym;
  return (
    <button type="button" onClick={() => update({ gym: !on })} aria-pressed={on}
      aria-label={on ? "關閉健身房模式" : "開啟健身房模式（字更大、按鈕更大）"} title="健身房模式"
      className={`flex h-10 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 text-xs font-bold ${on ? "text-brand" : "text-muted hover:text-ink"} ${className}`}>
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
        <path d="M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11" />
      </svg>
      大字
    </button>
  );
}
