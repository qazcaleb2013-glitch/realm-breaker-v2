/**
 * 深色主題：11 組。00 Realm Breaker（純黑極簡＋信號橘 #ff5a1f，混合方向基底）是預設；
 * 01 至 10 的色票逐字取自「深色模式 UI 樣本」頁（artifact shen-se-mo-shi-ui-yang-ben）
 * 的實際渲染 CSS 變數（.t1 至 .t10）與 SAMPLES 資料，經 artifact.inspect 驗證。
 *
 * 缺口（照實記錄，不要自己編顏色）：
 * - 只有 01 定義了輔助色 #FFB38A、08 定義了 #22D3EE，但樣本 CSS 裡沒有任何元素使用
 *   var(--ac2)，所以這兩個值沒有真的渲染出來；這裡不收錄，正式站也不用它們。
 *   08 實際呈現的漸層是寫死的 #7C3AED → #06B6D4，收在 gradient。
 * - 02 至 07、09、10 沒有輔助色；onBrand（主色上的文字色）只有 03（#111）、06（#1A1400）、
 *   10（#082F49）在樣本裡有明確規則，其餘沿用本站既有慣例（主色按鈕白字）。
 * - 字體：06 樣本程式把襯線字套到整支手機，但樣本自己的說明文字寫「襯線字只用在標題」；
 *   這裡採說明文字的做法（只套 h1/h2），01／05 的 Oswald 也只套 h1。
 *   Oswald 沒有自架字體，離線時會 fallback 到 Noto Sans TC。
 */

export type DarkThemeId =
  | "realm"
  | "arena"
  | "iron"
  | "carbon"
  | "emerald"
  | "crimson"
  | "gold"
  | "slate"
  | "neon"
  | "forge"
  | "frost";

export interface DarkTheme {
  id: DarkThemeId;
  /** 樣本編號 + 中文名 */
  name: string;
  /** 適用情境（樣本原文摘要） */
  tag: string;
  /** 背景 */
  bg: string;
  /** 卡片 */
  card: string;
  /** 次表面（小卡片、輸入框底） */
  sub: string;
  /** 主色 */
  brand: string;
  /** 文字 */
  ink: string;
  /** 次要文字 */
  muted: string;
  /** 邊框 */
  line: string;
  /** 底部導覽（不透明純色） */
  nav: string;
  /** 卡片圓角 px */
  radius: number;
  /** 字體：sans 全黑體；serif 標題襯線；oswald 標題 Oswald */
  font: "sans" | "serif" | "oswald";
  /** 主色按鈕上的文字色 */
  onBrand: string;
  /** 漸層 CTA（只有 08 有，樣本寫死的 #7C3AED → #06B6D4） */
  gradient?: { from: string; to: string };
}

export const DARK_THEMES: DarkTheme[] = [
  { id: "realm", name: "00 Realm Breaker", tag: "純黑極簡＋信號橘，Realm Breaker 預設", bg: "#000000", card: "#0F0F12", sub: "#17171C", brand: "#ff5a1f", ink: "#FFFFFF", muted: "#7C7C82", line: "#212126", nav: "#0E0E11", radius: 14, font: "sans", onBrand: "#000000" },
  { id: "arena", name: "01 競技場", tag: "延續黑＋橘品牌，最有競技感", bg: "#0A0A0B", card: "#171412", sub: "#26201C", brand: "#FF6B1A", ink: "#FFF7ED", muted: "#A8A29E", line: "#2E2620", nav: "#0F0E0D", radius: 12, font: "oswald", onBrand: "#FFFFFF" },
  { id: "iron", name: "02 深夜鐵館", tag: "數據派、理性派，數字最易讀", bg: "#070B14", card: "#0F172A", sub: "#1E293B", brand: "#38BDF8", ink: "#F1F5F9", muted: "#94A3B8", line: "#1E293B", nav: "#0B1220", radius: 16, font: "sans", onBrand: "#FFFFFF" },
  { id: "carbon", name: "03 極簡碳黑", tag: "極度乾淨、最耐看", bg: "#0A0A0A", card: "#141414", sub: "#262626", brand: "#FAFAFA", ink: "#FAFAFA", muted: "#A3A3A3", line: "#262626", nav: "#0A0A0A", radius: 6, font: "sans", onBrand: "#111111" },
  { id: "emerald", name: "04 翡翠恢復", tag: "重視恢復、睡眠與身體狀態", bg: "#071512", card: "#0D2420", sub: "#16382F", brand: "#34D399", ink: "#ECFDF5", muted: "#8FB8AB", line: "#1A3A32", nav: "#081B17", radius: 18, font: "sans", onBrand: "#FFFFFF" },
  { id: "crimson", name: "05 深紅力量", tag: "健力、比賽導向，最兇", bg: "#140708", card: "#220D0F", sub: "#38181C", brand: "#E11D48", ink: "#FFF1F2", muted: "#C4A0A3", line: "#3A1A1E", nav: "#100607", radius: 10, font: "oswald", onBrand: "#FFFFFF" },
  { id: "gold", name: "06 金黑菁英", tag: "高價一對一、最貴氣", bg: "#0C0A07", card: "#1A160F", sub: "#2A2317", brand: "#D4AF37", ink: "#FEFCE8", muted: "#B8A88A", line: "#332B1A", nav: "#0C0A07", radius: 8, font: "serif", onBrand: "#1A1400" },
  { id: "slate", name: "07 石板專業", tag: "學員多、每天看大量數據", bg: "#111827", card: "#1F2937", sub: "#374151", brand: "#F59E0B", ink: "#F9FAFB", muted: "#9CA3AF", line: "#2B3548", nav: "#0F172A", radius: 14, font: "sans", onBrand: "#FFFFFF" },
  { id: "neon", name: "08 霓虹脈衝", tag: "年輕、靠社群招生", bg: "#0D0716", card: "#1A1030", sub: "#2A1A4D", brand: "#A78BFA", ink: "#F5F3FF", muted: "#B8AEDD", line: "#2E2150", nav: "#0A0512", radius: 20, font: "sans", onBrand: "#FFFFFF", gradient: { from: "#7C3AED", to: "#06B6D4" } },
  { id: "forge", name: "09 暖爐鍛造", tag: "長期陪伴、夜間最護眼", bg: "#17110C", card: "#241A12", sub: "#38281A", brand: "#F59E0B", ink: "#FFFBEB", muted: "#C2AB8F", line: "#3A2A1A", nav: "#120D08", radius: 16, font: "sans", onBrand: "#FFFFFF" },
  { id: "frost", name: "10 冰霜冷調", tag: "最清爽、深色入門首選", bg: "#0B1220", card: "#162032", sub: "#24344F", brand: "#7DD3FC", ink: "#F0F9FF", muted: "#9DB4CC", line: "#23344E", nav: "#0A101D", radius: 12, font: "sans", onBrand: "#082F49" },
];

export const DEFAULT_DARK_THEME: DarkThemeId = "realm";

export function isDarkThemeId(v: unknown): v is DarkThemeId {
  return typeof v === "string" && DARK_THEMES.some((t) => t.id === v);
}

export function darkThemeOf(id: DarkThemeId): DarkTheme {
  return DARK_THEMES.find((t) => t.id === id) ?? DARK_THEMES[0];
}
