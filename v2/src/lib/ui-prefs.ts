/** 外觀設定，只存在這支手機（localStorage），不上傳。 */
export type Theme = "light" | "dark" | "system";
export type Size = "s" | "m" | "l" | "xl";
export type Accent = "red" | "blue" | "green" | "gold" | "purple";
export interface UiPrefs { theme: Theme; size: Size; accent: Accent }

export const PREFS_KEY = "sl2_ui_prefs";
export const DEFAULT_PREFS: UiPrefs = { theme: "light", size: "m", accent: "red" };

export function parsePrefs(raw: string | null): UiPrefs {
  try {
    const o = raw ? JSON.parse(raw) : {};
    return {
      theme: ["light", "dark", "system"].includes(o.theme) ? o.theme : "light",
      size: ["s", "m", "l", "xl"].includes(o.size) ? o.size : "m",
      accent: ["red", "blue", "green", "gold", "purple"].includes(o.accent) ? o.accent : "red",
    };
  } catch { return DEFAULT_PREFS; }
}

/** 頁面載入前執行的小腳本（字串），和 applyPrefs 做同一件事。 */
export const PREFS_BOOT = `(function(){try{var p=JSON.parse(localStorage.getItem(${JSON.stringify(PREFS_KEY)})||"{}"),d=document.documentElement;var t=p.theme==="system"?(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"):p.theme==="dark"?"dark":"light";d.dataset.theme=t;if(p.size&&p.size!=="m")d.dataset.size=p.size;if(p.accent&&p.accent!=="red")d.dataset.accent=p.accent;}catch(e){}})();`;

export function applyPrefs(p: UiPrefs) {
  const d = document.documentElement;
  d.dataset.theme = p.theme === "system" ? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light") : p.theme;
  if (p.size === "m") delete d.dataset.size; else d.dataset.size = p.size;
  if (p.accent === "red") delete d.dataset.accent; else d.dataset.accent = p.accent;
}
