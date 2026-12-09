/** 外觀設定，只存在這支手機（localStorage），不上傳。 */
export type Theme = "light" | "dark" | "system";
export type Size = "s" | "m" | "l" | "xl";
export type Accent = "red" | "blue" | "green" | "gold" | "purple";
/** lab = 科學風格（數據等寬、細線、期刊式標題，預設）；classic = 原本的圓角卡片 */
export type Style = "lab" | "classic";
/** gym = 健身房模式：字更大、對比更高、按鈕更大（流汗、戴手套也好按） */
/** haptics = 按按鈕時輕震動（Android 震動；iPhone 用系統觸感） */
export interface UiPrefs { theme: Theme; size: Size; accent: Accent; style: Style; gym: boolean; haptics: boolean }

export const PREFS_KEY = "sl2_ui_prefs";
export const DEFAULT_PREFS: UiPrefs = { theme: "dark", size: "m", accent: "red", style: "lab", gym: false, haptics: true };

export function parsePrefs(raw: string | null): UiPrefs {
  try {
    const o = raw ? JSON.parse(raw) : {};
    return {
      theme: ["light", "dark", "system"].includes(o.theme) ? o.theme : "dark",
      size: ["s", "m", "l", "xl"].includes(o.size) ? o.size : "m",
      accent: ["red", "blue", "green", "gold", "purple"].includes(o.accent) ? o.accent : "red",
      style: o.style === "classic" ? "classic" : "lab",
      gym: o.gym === true,
      haptics: o.haptics !== false,
    };
  } catch { return DEFAULT_PREFS; }
}

/** 頁面載入前執行的小腳本（字串），和 applyPrefs 做同一件事。 */
export const PREFS_BOOT = `(function(){try{var p=JSON.parse(localStorage.getItem(${JSON.stringify(PREFS_KEY)})||"{}"),d=document.documentElement,m=matchMedia("(prefers-color-scheme: dark)");function t(){var v=p.theme==="light"?"light":p.theme==="system"?(m.matches?"dark":"light"):"dark";d.dataset.theme=v;var c=document.querySelector('meta[name="theme-color"]');if(c)c.setAttribute("content",v==="dark"?"#0a0a0b":"#f4f3ef");}t();m.addEventListener("change",function(){try{p=JSON.parse(localStorage.getItem(${JSON.stringify(PREFS_KEY)})||"{}");}catch(e){}t();});if(p.size&&p.size!=="m")d.dataset.size=p.size;if(p.accent&&p.accent!=="red")d.dataset.accent=p.accent;d.dataset.style=p.style==="classic"?"classic":"lab";if(p.gym===true)d.dataset.gym="1";if(p.haptics===false)d.dataset.haptics="0";}catch(e){}})();`;

/** 實際套用的深淺（system 依手機設定決定）。 */
export function resolvedTheme(p: UiPrefs): "light" | "dark" {
  if (p.theme !== "system") return p.theme;
  return typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function applyPrefs(p: UiPrefs) {
  const d = document.documentElement;
  const t = resolvedTheme(p);
  d.dataset.theme = t;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", t === "dark" ? "#0a0a0b" : "#f4f3ef");
  if (p.size === "m") delete d.dataset.size; else d.dataset.size = p.size;
  if (p.accent === "red") delete d.dataset.accent; else d.dataset.accent = p.accent;
  d.dataset.style = p.style;
  if (p.gym) d.dataset.gym = "1"; else delete d.dataset.gym;
  if (p.haptics) delete d.dataset.haptics; else d.dataset.haptics = "0";
}
