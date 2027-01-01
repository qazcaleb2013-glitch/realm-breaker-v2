"use client";

import { usePrefs } from "@/lib/use-prefs";
import { resolvedTheme } from "@/lib/ui-prefs";

/** 深淺色快速切換（太陽／月亮），44×44px 觸控鍵。 */
export function ThemeToggle({ className = "" }: { className?: string }) {
  const [prefs, update] = usePrefs();
  if (!prefs) return <span className={`inline-block h-11 w-11 ${className}`} aria-hidden="true" />;
  const dark = resolvedTheme(prefs) === "dark";
  return (
    <button
      type="button"
      onClick={() => update({ theme: dark ? "light" : "dark" })}
      aria-label={dark ? "切換成淺色模式" : "切換成深色模式"}
      title={dark ? "淺色模式" : "深色模式"}
      className={`rb-touch-btn h-11 w-11 shrink-0 ${className}`}
    >
      {dark ? (
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true">
          <circle cx="12" cy="12" r="4.5" />
          <path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
        </svg>
      ) : (
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />
        </svg>
      )}
    </button>
  );
}

/** 健身房大字模式開關（置於抽屜內，避免頁首重複），44px 觸控高度。 */
export function GymToggle({ className = "" }: { className?: string }) {
  const [prefs, update] = usePrefs();
  if (!prefs) return <span className={`inline-block h-11 w-20 ${className}`} aria-hidden="true" />;
  const on = prefs.gym;
  return (
    <button
      type="button"
      onClick={() => update({ gym: !on })}
      aria-pressed={on}
      aria-label={on ? "關閉健身房模式" : "開啟健身房模式（字更大、按鈕更大）"}
      title="健身房模式"
      className={`rb-touch-btn h-11 shrink-0 whitespace-nowrap px-3 text-xs font-medium ${on ? "border-[var(--accent)] text-[var(--accent)]" : ""} ${className}`}
    >
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
        <path d="M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11" />
      </svg>
      <span>大字</span>
    </button>
  );
}
