import { DEFAULT_DARK_THEME, DARK_THEMES, darkThemeOf, isDarkThemeId, type DarkThemeId } from "@/lib/dark-themes";

/** 外觀設定，只存在這支手機（localStorage），不上傳。 */
export type Theme = "light" | "dark" | "system";
export type Size = "s" | "m" | "l" | "xl";
export type Accent = "red" | "blue" | "green" | "gold" | "purple";
/** lab = 科學風格（數據等寬、細線、期刊式標題，預設）；classic = 原本的圓角卡片 */
export type Style = "lab" | "classic";
/** 深色主題：11 組，見 src/lib/dark-themes.ts；只在深色模式下生效，預設 00 Realm Breaker（黑＋橘） */
export type { DarkThemeId };
/** gym = 健身房模式：字更大、對比更高、按鈕更大（流汗、戴手套也好按） */
/** logMode = 日誌模式：高密度表格排版，一屏對照上週組數與後續動作（選配，預設關閉） */
/** haptics = 按按鈕時輕震動（Android 震動；iPhone 用系統觸感） */
export interface UiPrefs {
  theme: Theme;
  size: Size;
  accent: Accent;
  style: Style;
  gym: boolean;
  logMode: boolean;
  haptics: boolean;
  darkTheme: DarkThemeId;
}

export const PREFS_KEY = "sl2_ui_prefs";
export const DEFAULT_PREFS: UiPrefs = {
  theme: "dark",
  size: "m",
  accent: "red",
  style: "lab",
  gym: false,
  logMode: false,
  haptics: true,
  darkTheme: DEFAULT_DARK_THEME,
};

export function parsePrefs(raw: string | null): UiPrefs {
  try {
    const o = raw ? JSON.parse(raw) : {};
    return {
      theme: ["light", "dark", "system"].includes(o.theme) ? o.theme : "dark",
      size: ["s", "m", "l", "xl"].includes(o.size) ? o.size : "m",
      accent: ["red", "blue", "green", "gold", "purple"].includes(o.accent) ? o.accent : "red",
      style: o.style === "classic" ? "classic" : "lab",
      gym: o.gym === true,
      logMode: o.logMode === true,
      haptics: o.haptics !== false,
      darkTheme: isDarkThemeId(o.darkTheme) ? o.darkTheme : DEFAULT_DARK_THEME,
    };
  } catch { return DEFAULT_PREFS; }
}

/** 深色主題的背景色（給瀏覽器 chrome 的 theme-color 用）。 */
const DARK_THEME_BG: Record<DarkThemeId, string> = Object.fromEntries(
  DARK_THEMES.map((t) => [t.id, t.bg]),
) as Record<DarkThemeId, string>;

/** 頁面載入前執行的小腳本（字串），和 applyPrefs 做同一件事。 */
export const PREFS_BOOT = `(function(){try{var p=JSON.parse(localStorage.getItem(${JSON.stringify(PREFS_KEY)})||"{}"),d=document.documentElement,m=matchMedia("(prefers-color-scheme: dark)"),B=${JSON.stringify(DARK_THEME_BG)};function t(){var v=p.theme==="light"?"light":p.theme==="system"?(m.matches?"dark":"light"):"dark";d.dataset.theme=v;var id=(p.darkTheme&&B[p.darkTheme])?p.darkTheme:${JSON.stringify(DEFAULT_DARK_THEME)};d.dataset.darkTheme=id;var c=document.querySelector('meta[name="theme-color"]');if(c)c.setAttribute("content",v==="dark"?(B[id]||"#000000"):"#FAF9F7");}t();m.addEventListener("change",function(){try{p=JSON.parse(localStorage.getItem(${JSON.stringify(PREFS_KEY)})||"{}");}catch(e){}t();});if(p.size&&p.size!=="m")d.dataset.size=p.size;if(p.accent&&p.accent!=="red")d.dataset.accent=p.accent;d.dataset.style=p.style==="classic"?"classic":"lab";if(p.gym===true)d.dataset.gym="1";if(p.logMode===true)d.dataset.logMode="1";if(p.haptics===false)d.dataset.haptics="0";}catch(e){}})();`;

/** 實際套用的深淺（system 依手機設定決定）。 */
export function resolvedTheme(p: UiPrefs): "light" | "dark" {
  if (p.theme !== "system") return p.theme;
  return typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function applyPrefs(p: UiPrefs) {
  const d = document.documentElement;
  const t = resolvedTheme(p);
  d.dataset.theme = t;
  d.dataset.darkTheme = p.darkTheme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", t === "dark" ? darkThemeOf(p.darkTheme).bg : "#FAF9F7");
  if (p.size === "m") delete d.dataset.size; else d.dataset.size = p.size;
  if (p.accent === "red") delete d.dataset.accent; else d.dataset.accent = p.accent;
  d.dataset.style = p.style;
  if (p.gym) d.dataset.gym = "1"; else delete d.dataset.gym;
  if (p.logMode) d.dataset.logMode = "1"; else delete d.dataset.logMode;
  if (p.haptics) delete d.dataset.haptics; else d.dataset.haptics = "0";
}
