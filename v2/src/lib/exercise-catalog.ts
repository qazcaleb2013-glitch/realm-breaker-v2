import type { MovementCategory } from "@/lib/six-patterns";

/**
 * 動作庫分類鍵：
 * 前 6 個直接對應週報六大動作模式（squat / hinge / hpush / vpush / hpull / vpull），
 * 其餘 6 個為輔助與孤立類別（單腳/弓步、核心、手臂、肩膀/後三角、小腿、下肢孤立）。
 */
export type CatalogPatternKey =
  | "squat"
  | "hinge"
  | "hpush"
  | "vpush"
  | "hpull"
  | "vpull"
  | "unilateral"
  | "core"
  | "arms"
  | "shoulders"
  | "calves"
  | "leg_iso";

export type CatalogRole = "main" | "accessory";

export type CatalogEquipment =
  | "槓鈴"
  | "啞鈴"
  | "繩索"
  | "機械"
  | "徒手"
  | "壺鈴"
  | "特殊槓"
  | "彈力帶";

export interface CatalogEntry {
  id: string;
  /** 繁體中文（台灣）標準名稱 */
  name: string;
  /** 英文名稱 */
  en: string;
  /** 常見別名、縮寫與俗稱 */
  aliases: string[];
  /** 主項或輔助項 */
  role: CatalogRole;
  /** 是否為比賽主項（選擇時若教練尚未手動切換主項，可帶入主項預設） */
  isCompetition?: boolean;
  /** 器材 */
  equipment: CatalogEquipment;
  /** 主要分組模式（供下拉分組顯示） */
  primaryPattern: CatalogPatternKey;
  /** 所屬動作模式與類別（可多個，例如保加利亞分腿蹲同時屬單腳與深蹲） */
  patterns: CatalogPatternKey[];
  /** 對應週報 six-patterns.ts 的分類結果 */
  reportCategory: MovementCategory;
}

export interface CatalogPatternMeta {
  key: CatalogPatternKey;
  label: string;
  shortLabel: string;
  keywords: string[];
  /** 顯示在搜尋框快速模式篩選列 */
  quickChip?: boolean;
}

export const CATALOG_PATTERNS: readonly CatalogPatternMeta[] = [
  { key: "squat", label: "深蹲", shortLabel: "深蹲", keywords: ["深蹲", "蹲", "squat", "股四頭", "下肢推"], quickChip: true },
  { key: "hinge", label: "髖鉸鏈", shortLabel: "髖鉸鏈", keywords: ["髖鉸鏈", "鉸鏈", "硬舉", "硬拉", "hinge", "deadlift", "後側鏈", "腿後", "臀"], quickChip: true },
  { key: "hpush", label: "水平推", shortLabel: "水平推", keywords: ["水平推", "臥推", "胸推", "胸", "hpush", "horizontal push", "bench", "chest"], quickChip: true },
  { key: "vpush", label: "垂直推", shortLabel: "垂直推", keywords: ["垂直推", "肩推", "過頭推", "vpush", "vertical push", "overhead"], quickChip: true },
  { key: "hpull", label: "水平拉", shortLabel: "水平拉", keywords: ["水平拉", "划船", "上背", "hpull", "horizontal pull", "row"], quickChip: true },
  { key: "vpull", label: "垂直拉", shortLabel: "垂直拉", keywords: ["垂直拉", "引體", "下拉", "背闊", "vpull", "vertical pull", "pulldown", "pullup"], quickChip: true },
  { key: "unilateral", label: "單腳 / 弓步", shortLabel: "單腳", keywords: ["單腳", "單腿", "弓步", "分腿", "單邊", "unilateral", "lunge", "split"], quickChip: true },
  { key: "core", label: "核心", shortLabel: "核心", keywords: ["核心", "腹肌", "腹部", "棒式", "core", "abs"], quickChip: true },
  { key: "arms", label: "手臂", shortLabel: "手臂", keywords: ["手臂", "二頭", "三頭", "arms", "arm", "bicep", "tricep"] },
  { key: "shoulders", label: "肩膀 / 後三角", shortLabel: "肩膀", keywords: ["肩膀", "三角肌", "後三角", "側三角", "中束", "後束", "shoulders", "shoulder", "delt", "rear delt"] },
  { key: "calves", label: "小腿", shortLabel: "小腿", keywords: ["小腿", "提踵", "calves", "calf"] },
  { key: "leg_iso", label: "下肢孤立", shortLabel: "下肢孤立", keywords: ["下肢孤立", "腿部孤立", "腿屈伸", "腿彎舉", "股四頭孤立", "腿後孤立"] },
] as const;

export const CATALOG_PATTERN_LABEL: Record<CatalogPatternKey, string> = Object.fromEntries(
  CATALOG_PATTERNS.map((p) => [p.key, p.label]),
) as Record<CatalogPatternKey, string>;

const PATTERN_ORDER: Record<CatalogPatternKey, number> = Object.fromEntries(
  CATALOG_PATTERNS.map((p, idx) => [p.key, idx]),
) as Record<CatalogPatternKey, number>;

export const EXERCISE_CATALOG: readonly CatalogEntry[] = [
  // === 深蹲（squat） ===
  {
    id: "sq-low-bar", name: "低槓深蹲", en: "Low Bar Squat",
    aliases: ["低槓", "LBBS", "低槓背蹲", "比賽深蹲", "賽蹲"],
    role: "main", isCompetition: true, equipment: "槓鈴",
    primaryPattern: "squat", patterns: ["squat"], reportCategory: "squat",
  },
  {
    id: "sq-high-bar", name: "高槓深蹲", en: "High Bar Squat",
    aliases: ["高槓", "HBBS", "高槓背蹲"],
    role: "main", equipment: "槓鈴",
    primaryPattern: "squat", patterns: ["squat"], reportCategory: "squat",
  },
  {
    id: "sq-back", name: "背蹲", en: "Back Squat",
    aliases: ["槓鈴深蹲", "BS", "SQ"],
    role: "main", isCompetition: true, equipment: "槓鈴",
    primaryPattern: "squat", patterns: ["squat"], reportCategory: "squat",
  },
  {
    id: "sq-front", name: "前蹲", en: "Front Squat",
    aliases: ["前蹲舉", "槓鈴前蹲", "FS"],
    role: "main", equipment: "槓鈴",
    primaryPattern: "squat", patterns: ["squat"], reportCategory: "squat",
  },
  {
    id: "sq-ssb", name: "安全槓深蹲", en: "Safety Bar Squat",
    aliases: ["SSB深蹲", "SSB", "安全槓", "安全深蹲槓"],
    role: "main", equipment: "特殊槓",
    primaryPattern: "squat", patterns: ["squat"], reportCategory: "squat",
  },
  {
    id: "sq-pause", name: "暫停深蹲", en: "Pause Squat",
    aliases: ["底部暫停深蹲", "停頓深蹲", "Paused Squat"],
    role: "main", equipment: "槓鈴",
    primaryPattern: "squat", patterns: ["squat"], reportCategory: "squat",
  },
  {
    id: "sq-box", name: "箱蹲", en: "Box Squat",
    aliases: ["箱式深蹲", "坐箱深蹲"],
    role: "main", equipment: "槓鈴",
    primaryPattern: "squat", patterns: ["squat"], reportCategory: "squat",
  },
  {
    id: "sq-heel-elevated", name: "腳跟墊高深蹲", en: "Heel Elevated Squat",
    aliases: ["墊高深蹲", "高腳跟深蹲", "Cyclist Squat"],
    role: "accessory", equipment: "槓鈴",
    primaryPattern: "squat", patterns: ["squat"], reportCategory: "squat",
  },
  {
    id: "sq-tempo", name: "節奏深蹲", en: "Tempo Squat",
    aliases: ["慢速離心深蹲", "離心控制深蹲"],
    role: "main", equipment: "槓鈴",
    primaryPattern: "squat", patterns: ["squat"], reportCategory: "squat",
  },
  {
    id: "sq-beltless", name: "無腰帶深蹲", en: "Beltless Squat",
    aliases: ["無帶深蹲", "不繫腰帶深蹲"],
    role: "main", equipment: "槓鈴",
    primaryPattern: "squat", patterns: ["squat"], reportCategory: "squat",
  },
  {
    id: "sq-pin", name: "針式深蹲", en: "Pin Squat",
    aliases: ["銷釘深蹲", "底點啟動深蹲"],
    role: "main", equipment: "槓鈴",
    primaryPattern: "squat", patterns: ["squat"], reportCategory: "squat",
  },
  {
    id: "sq-leg-press", name: "腿推", en: "Leg Press",
    aliases: ["腿推機", "坐姿腿推", "45度腿推", "倒蹬"],
    role: "accessory", equipment: "機械",
    primaryPattern: "squat", patterns: ["squat"], reportCategory: "squat",
  },
  {
    id: "sq-hack", name: "哈克深蹲", en: "Hack Squat",
    aliases: ["哈克機深蹲", "機械哈克蹲"],
    role: "accessory", equipment: "機械",
    primaryPattern: "squat", patterns: ["squat"], reportCategory: "squat",
  },
  {
    id: "sq-pendulum", name: "鐘擺深蹲", en: "Pendulum Squat",
    aliases: ["擺錘深蹲"],
    role: "accessory", equipment: "機械",
    primaryPattern: "squat", patterns: ["squat"], reportCategory: "squat",
  },
  {
    id: "sq-goblet", name: "酒杯深蹲", en: "Goblet Squat",
    aliases: ["高腳杯深蹲", "啞鈴酒杯蹲"],
    role: "accessory", equipment: "啞鈴",
    primaryPattern: "squat", patterns: ["squat"], reportCategory: "squat",
  },

  // === 單腳 / 弓步（unilateral） ===
  {
    id: "uni-bulgarian", name: "保加利亞分腿蹲", en: "Bulgarian Split Squat",
    aliases: ["保加利亞蹲", "後腳抬高分腿蹲", "BSS", "RFESS"],
    role: "accessory", equipment: "啞鈴",
    primaryPattern: "unilateral", patterns: ["unilateral", "squat"], reportCategory: "squat",
  },
  {
    id: "uni-split-squat", name: "分腿蹲", en: "Split Squat",
    aliases: ["靜態分腿蹲", "啞鈴分腿蹲"],
    role: "accessory", equipment: "啞鈴",
    primaryPattern: "unilateral", patterns: ["unilateral", "squat"], reportCategory: "squat",
  },
  {
    id: "uni-walking-lunge", name: "啞鈴弓步蹲", en: "Dumbbell Lunge",
    aliases: ["行走弓步", "箭步蹲", "弓步走", "Walking Lunge"],
    role: "accessory", equipment: "啞鈴",
    primaryPattern: "unilateral", patterns: ["unilateral", "squat"], reportCategory: "squat",
  },
  {
    id: "uni-reverse-lunge", name: "後跨弓步蹲", en: "Reverse Lunge",
    aliases: ["向後弓步", "後撤箭步蹲"],
    role: "accessory", equipment: "啞鈴",
    primaryPattern: "unilateral", patterns: ["unilateral", "squat"], reportCategory: "squat",
  },
  {
    id: "uni-step-up", name: "登階", en: "Step Up",
    aliases: ["負重登階", "箱上登階", "啞鈴登階"],
    role: "accessory", equipment: "啞鈴",
    primaryPattern: "unilateral", patterns: ["unilateral", "squat"], reportCategory: "squat",
  },
  {
    id: "uni-single-leg-press", name: "單腿腿推", en: "Single Leg Press",
    aliases: ["單腳腿推"],
    role: "accessory", equipment: "機械",
    primaryPattern: "unilateral", patterns: ["unilateral", "squat"], reportCategory: "squat",
  },
  {
    id: "uni-sl-rdl", name: "單腿羅馬尼亞硬舉", en: "Single Leg RDL",
    aliases: ["單腳RDL", "單腿硬舉", "SLRDL"],
    role: "accessory", equipment: "啞鈴",
    primaryPattern: "unilateral", patterns: ["unilateral", "hinge"], reportCategory: "hinge",
  },

  // === 髖鉸鏈（hinge） ===
  {
    id: "dl-conv", name: "傳統硬舉", en: "Conventional Deadlift",
    aliases: ["傳統", "傳統硬拉", "CVDL", "DL", "硬舉"],
    role: "main", isCompetition: true, equipment: "槓鈴",
    primaryPattern: "hinge", patterns: ["hinge"], reportCategory: "hinge",
  },
  {
    id: "dl-sumo", name: "相撲硬舉", en: "Sumo Deadlift",
    aliases: ["相撲", "相撲硬拉", "Sumo DL"],
    role: "main", isCompetition: true, equipment: "槓鈴",
    primaryPattern: "hinge", patterns: ["hinge"], reportCategory: "hinge",
  },
  {
    id: "dl-rdl", name: "羅馬尼亞硬舉", en: "Romanian Deadlift",
    aliases: ["RDL", "槓鈴RDL", "羅馬尼亞"],
    role: "main", equipment: "槓鈴",
    primaryPattern: "hinge", patterns: ["hinge"], reportCategory: "hinge",
  },
  {
    id: "dl-deficit", name: "赤字硬舉", en: "Deficit Deadlift",
    aliases: ["墊高硬舉", "赤字傳統硬舉"],
    role: "main", equipment: "槓鈴",
    primaryPattern: "hinge", patterns: ["hinge"], reportCategory: "hinge",
  },
  {
    id: "dl-rack-pull", name: "架上拉", en: "Rack Pull",
    aliases: ["架上硬舉", "區塊拉", "Block Pull", "墊片硬舉"],
    role: "main", equipment: "槓鈴",
    primaryPattern: "hinge", patterns: ["hinge"], reportCategory: "hinge",
  },
  {
    id: "dl-pause", name: "暫停硬舉", en: "Pause Deadlift",
    aliases: ["過膝暫停硬舉", "停頓硬舉", "Paused Deadlift"],
    role: "main", equipment: "槓鈴",
    primaryPattern: "hinge", patterns: ["hinge"], reportCategory: "hinge",
  },
  {
    id: "dl-stiff-leg", name: "直腿硬舉", en: "Stiff Leg Deadlift",
    aliases: ["SLDL", "直腿", "直腿硬拉"],
    role: "main", equipment: "槓鈴",
    primaryPattern: "hinge", patterns: ["hinge"], reportCategory: "hinge",
  },
  {
    id: "dl-trap-bar", name: "六角槓硬舉", en: "Trap Bar Deadlift",
    aliases: ["六角槓", "Hex Bar Deadlift"],
    role: "main", equipment: "特殊槓",
    primaryPattern: "hinge", patterns: ["hinge", "squat"], reportCategory: "hinge",
  },
  {
    id: "hinge-db-rdl", name: "啞鈴羅馬尼亞硬舉", en: "Dumbbell RDL",
    aliases: ["啞鈴RDL", "DB RDL"],
    role: "accessory", equipment: "啞鈴",
    primaryPattern: "hinge", patterns: ["hinge"], reportCategory: "hinge",
  },
  {
    id: "hinge-good-morning", name: "早安運動", en: "Good Morning",
    aliases: ["槓鈴早安", "早安式體前屈", "SSB早安"],
    role: "accessory", equipment: "槓鈴",
    primaryPattern: "hinge", patterns: ["hinge"], reportCategory: "hinge",
  },
  {
    id: "hinge-hip-thrust", name: "槓鈴臀推", en: "Barbell Hip Thrust",
    aliases: ["臀推", "髖推", "Hip Thrust"],
    role: "accessory", equipment: "槓鈴",
    primaryPattern: "hinge", patterns: ["hinge"], reportCategory: "hinge",
  },
  {
    id: "hinge-glute-bridge", name: "臀橋", en: "Glute Bridge",
    aliases: ["槓鈴臀橋", "橋式"],
    role: "accessory", equipment: "槓鈴",
    primaryPattern: "hinge", patterns: ["hinge"], reportCategory: "hinge",
  },
  {
    id: "hinge-back-ext", name: "羅馬椅背屈伸", en: "Back Extension",
    aliases: ["45度背屈伸", "背伸展", "羅馬椅挺身", "Hyperextension"],
    role: "accessory", equipment: "機械",
    primaryPattern: "hinge", patterns: ["hinge"], reportCategory: "hinge",
  },
  {
    id: "hinge-reverse-hyper", name: "反向背屈伸", en: "Reverse Hyperextension",
    aliases: ["反向挺身", "Reverse Hyper"],
    role: "accessory", equipment: "機械",
    primaryPattern: "hinge", patterns: ["hinge"], reportCategory: "hinge",
  },
  {
    id: "hinge-kb-swing", name: "壺鈴擺盪", en: "Kettlebell Swing",
    aliases: ["壺鈴甩盪", "KB Swing"],
    role: "accessory", equipment: "壺鈴",
    primaryPattern: "hinge", patterns: ["hinge"], reportCategory: "hinge",
  },

  // === 水平推（hpush） ===
  {
    id: "bp-comp", name: "競技臥推", en: "Competition Bench Press",
    aliases: ["賽推", "比賽臥推", "比賽推", "Comp Bench", "BP"],
    role: "main", isCompetition: true, equipment: "槓鈴",
    primaryPattern: "hpush", patterns: ["hpush"], reportCategory: "hpush",
  },
  {
    id: "bp-barbell", name: "槓鈴臥推", en: "Barbell Bench Press",
    aliases: ["平板臥推", "臥推", "觸胸臥推", "TNG臥推"],
    role: "main", isCompetition: true, equipment: "槓鈴",
    primaryPattern: "hpush", patterns: ["hpush"], reportCategory: "hpush",
  },
  {
    id: "bp-close", name: "窄握臥推", en: "Close Grip Bench Press",
    aliases: ["窄距臥推", "窄推", "CGBP"],
    role: "main", equipment: "槓鈴",
    primaryPattern: "hpush", patterns: ["hpush", "arms"], reportCategory: "hpush",
  },
  {
    id: "bp-medium", name: "中距臥推", en: "Medium Grip Bench Press",
    aliases: ["中握臥推", "中握距臥推"],
    role: "main", equipment: "槓鈴",
    primaryPattern: "hpush", patterns: ["hpush"], reportCategory: "hpush",
  },
  {
    id: "bp-wide", name: "寬握臥推", en: "Wide Grip Bench Press",
    aliases: ["寬距臥推", "寬推"],
    role: "main", equipment: "槓鈴",
    primaryPattern: "hpush", patterns: ["hpush"], reportCategory: "hpush",
  },
  {
    id: "bp-pause", name: "暫停臥推", en: "Pause Bench Press",
    aliases: ["長暫停臥推", "停頓臥推", "2秒暫停臥推", "3秒暫停臥推"],
    role: "main", equipment: "槓鈴",
    primaryPattern: "hpush", patterns: ["hpush"], reportCategory: "hpush",
  },
  {
    id: "bp-floor", name: "地板臥推", en: "Floor Press",
    aliases: ["地板推", "槓鈴地板推"],
    role: "main", equipment: "槓鈴",
    primaryPattern: "hpush", patterns: ["hpush", "arms"], reportCategory: "hpush",
  },
  {
    id: "bp-incline", name: "上斜臥推", en: "Incline Bench Press",
    aliases: ["上斜槓鈴臥推", "上斜推"],
    role: "main", equipment: "槓鈴",
    primaryPattern: "hpush", patterns: ["hpush"], reportCategory: "hpush",
  },
  {
    id: "bp-spoto", name: "Spoto 臥推", en: "Spoto Press",
    aliases: ["Spoto推", "懸空暫停臥推", "胸前懸停臥推"],
    role: "main", equipment: "槓鈴",
    primaryPattern: "hpush", patterns: ["hpush"], reportCategory: "hpush",
  },
  {
    id: "bp-larsen", name: "無腿臥推", en: "Larsen Press",
    aliases: ["拉森臥推", "舉腳臥推", "無腳驅動臥推"],
    role: "main", equipment: "槓鈴",
    primaryPattern: "hpush", patterns: ["hpush"], reportCategory: "hpush",
  },
  {
    id: "bp-tempo", name: "節奏臥推", en: "Tempo Bench Press",
    aliases: ["慢速離心臥推"],
    role: "main", equipment: "槓鈴",
    primaryPattern: "hpush", patterns: ["hpush"], reportCategory: "hpush",
  },
  {
    id: "bp-db-flat", name: "啞鈴平板臥推", en: "Dumbbell Bench Press",
    aliases: ["啞鈴臥推", "DB Bench", "平躺啞鈴推胸"],
    role: "accessory", equipment: "啞鈴",
    primaryPattern: "hpush", patterns: ["hpush"], reportCategory: "hpush",
  },
  {
    id: "bp-db-incline", name: "啞鈴上斜臥推", en: "Incline Dumbbell Press",
    aliases: ["上斜啞鈴臥推", "上斜啞鈴胸推"],
    role: "accessory", equipment: "啞鈴",
    primaryPattern: "hpush", patterns: ["hpush"], reportCategory: "hpush",
  },
  {
    id: "bp-machine", name: "機械胸推", en: "Machine Chest Press",
    aliases: ["坐姿胸推機", "推胸機"],
    role: "accessory", equipment: "機械",
    primaryPattern: "hpush", patterns: ["hpush"], reportCategory: "hpush",
  },
  {
    id: "bp-dip", name: "雙槓撐體", en: "Dip",
    aliases: ["雙槓臂屈伸", "負重雙槓撐體", "胸式雙槓", "Dips"],
    role: "accessory", equipment: "徒手",
    primaryPattern: "hpush", patterns: ["hpush", "arms"], reportCategory: "hpush",
  },
  {
    id: "bp-pushup", name: "伏地挺身", en: "Push Up",
    aliases: ["掌上壓", "俯臥撐", "負重伏地挺身"],
    role: "accessory", equipment: "徒手",
    primaryPattern: "hpush", patterns: ["hpush"], reportCategory: "hpush",
  },
  {
    id: "bp-pec-deck", name: "蝴蝶機夾胸", en: "Pec Deck Fly",
    aliases: ["機械夾胸", "胸肌飛鳥"],
    role: "accessory", equipment: "機械",
    primaryPattern: "hpush", patterns: ["hpush"], reportCategory: "single",
  },
  {
    id: "bp-cable-fly", name: "繩索夾胸", en: "Cable Chest Fly",
    aliases: ["滑輪夾胸", "繩索胸飛鳥"],
    role: "accessory", equipment: "繩索",
    primaryPattern: "hpush", patterns: ["hpush"], reportCategory: "single",
  },

  // === 垂直推（vpush） ===
  {
    id: "vp-ohp", name: "槓鈴肩推", en: "Overhead Press",
    aliases: ["實力推", "站姿肩推", "軍事推舉", "OHP", "軍推", "過頭推"],
    role: "main", equipment: "槓鈴",
    primaryPattern: "vpush", patterns: ["vpush", "shoulders"], reportCategory: "vpush",
  },
  {
    id: "vp-seated-bb", name: "坐姿槓鈴肩推", en: "Seated Barbell Overhead Press",
    aliases: ["坐姿實力推", "坐姿軍推"],
    role: "accessory", equipment: "槓鈴",
    primaryPattern: "vpush", patterns: ["vpush", "shoulders"], reportCategory: "vpush",
  },
  {
    id: "vp-seated-db", name: "坐姿啞鈴肩推", en: "Seated Dumbbell Shoulder Press",
    aliases: ["啞鈴肩推", "坐姿啞鈴推舉", "DB OHP"],
    role: "accessory", equipment: "啞鈴",
    primaryPattern: "vpush", patterns: ["vpush", "shoulders"], reportCategory: "vpush",
  },
  {
    id: "vp-standing-db", name: "站姿啞鈴肩推", en: "Standing Dumbbell Shoulder Press",
    aliases: ["單臂啞鈴肩推"],
    role: "accessory", equipment: "啞鈴",
    primaryPattern: "vpush", patterns: ["vpush", "shoulders"], reportCategory: "vpush",
  },
  {
    id: "vp-arnold", name: "阿諾推舉", en: "Arnold Press",
    aliases: ["阿諾肩推"],
    role: "accessory", equipment: "啞鈴",
    primaryPattern: "vpush", patterns: ["vpush", "shoulders"], reportCategory: "vpush",
  },
  {
    id: "vp-push-press", name: "借力推舉", en: "Push Press",
    aliases: ["上挺推舉", "爆發力肩推"],
    role: "accessory", equipment: "槓鈴",
    primaryPattern: "vpush", patterns: ["vpush"], reportCategory: "vpush",
  },
  {
    id: "vp-landmine", name: "地雷管單臂推舉", en: "Landmine Press",
    aliases: ["地雷管肩推", "砲管推舉"],
    role: "accessory", equipment: "槓鈴",
    primaryPattern: "vpush", patterns: ["vpush", "shoulders"], reportCategory: "vpush",
  },
  {
    id: "vp-machine", name: "機械肩推", en: "Machine Shoulder Press",
    aliases: ["肩推機", "坐姿肩推機"],
    role: "accessory", equipment: "機械",
    primaryPattern: "vpush", patterns: ["vpush", "shoulders"], reportCategory: "vpush",
  },

  // === 水平拉（hpull） ===
  {
    id: "hp-bb-row", name: "槓鈴划船", en: "Barbell Row",
    aliases: ["俯身槓鈴划船", "曲體划船", "Bent Over Row"],
    role: "accessory", equipment: "槓鈴",
    primaryPattern: "hpull", patterns: ["hpull"], reportCategory: "hpull",
  },
  {
    id: "hp-pendlay", name: "潘德雷划船", en: "Pendlay Row",
    aliases: ["落地槓鈴划船", "爆發力划船"],
    role: "accessory", equipment: "槓鈴",
    primaryPattern: "hpull", patterns: ["hpull"], reportCategory: "hpull",
  },
  {
    id: "hp-seal", name: "海豹划船", en: "Seal Row",
    aliases: ["俯臥椅划船", "胸靠槓鈴划船"],
    role: "accessory", equipment: "槓鈴",
    primaryPattern: "hpull", patterns: ["hpull"], reportCategory: "hpull",
  },
  {
    id: "hp-db-row", name: "單臂啞鈴划船", en: "Single Arm Dumbbell Row",
    aliases: ["單手啞鈴划船", "啞鈴划船", "單手划船", "DB Row"],
    role: "accessory", equipment: "啞鈴",
    primaryPattern: "hpull", patterns: ["hpull"], reportCategory: "hpull",
  },
  {
    id: "hp-cable-row", name: "坐姿繩索划船", en: "Seated Cable Row",
    aliases: ["繩索划船", "滑輪划船", "坐姿划船", "Cable Row"],
    role: "accessory", equipment: "繩索",
    primaryPattern: "hpull", patterns: ["hpull"], reportCategory: "hpull",
  },
  {
    id: "hp-wide-cable-row", name: "寬距坐姿划船", en: "Wide Grip Seated Row",
    aliases: ["寬握划船", "上背繩索划船"],
    role: "accessory", equipment: "繩索",
    primaryPattern: "hpull", patterns: ["hpull"], reportCategory: "hpull",
  },
  {
    id: "hp-tbar", name: "T 槓划船", en: "T-Bar Row",
    aliases: ["T槓划船", "地雷管划船", "胸靠T槓划船"],
    role: "accessory", equipment: "特殊槓",
    primaryPattern: "hpull", patterns: ["hpull"], reportCategory: "hpull",
  },
  {
    id: "hp-chest-supported", name: "胸靠機械划船", en: "Chest Supported Machine Row",
    aliases: ["機械划船", "坐姿胸靠划船", "划船機"],
    role: "accessory", equipment: "機械",
    primaryPattern: "hpull", patterns: ["hpull"], reportCategory: "hpull",
  },
  {
    id: "hp-inverted", name: "反向划船", en: "Inverted Row",
    aliases: ["澳式引體", "仰臥划船", "TRX划船"],
    role: "accessory", equipment: "徒手",
    primaryPattern: "hpull", patterns: ["hpull"], reportCategory: "hpull",
  },
  {
    id: "hp-face-pull", name: "繩索面拉", en: "Face Pull",
    aliases: ["臉拉", "滑輪面拉", "面拉"],
    role: "accessory", equipment: "繩索",
    primaryPattern: "hpull", patterns: ["hpull", "shoulders"], reportCategory: "hpull",
  },
  {
    id: "hp-rear-delt-fly", name: "俯身啞鈴反向飛鳥", en: "Bent Over Rear Delt Fly",
    aliases: ["後三角飛鳥", "俯身飛鳥", "反向飛鳥"],
    role: "accessory", equipment: "啞鈴",
    primaryPattern: "hpull", patterns: ["hpull", "shoulders"], reportCategory: "hpull",
  },

  // === 垂直拉（vpull） ===
  {
    id: "vp-pullup", name: "引體向上", en: "Pull Up",
    aliases: ["正握引體", "拉單槓", "寬握引體", "Pull-up"],
    role: "accessory", equipment: "徒手",
    primaryPattern: "vpull", patterns: ["vpull"], reportCategory: "vpull",
  },
  {
    id: "vp-lat-pulldown", name: "滑輪下拉", en: "Lat Pulldown",
    aliases: ["高位下拉", "背闊下拉", "正握下拉", "Pulldown"],
    role: "accessory", equipment: "繩索",
    primaryPattern: "vpull", patterns: ["vpull"], reportCategory: "vpull",
  },
  {
    id: "vp-chinup", name: "反握引體向上", en: "Chin Up",
    aliases: ["反手引體", "二頭引體", "Chin-up"],
    role: "accessory", equipment: "徒手",
    primaryPattern: "vpull", patterns: ["vpull", "arms"], reportCategory: "vpull",
  },
  {
    id: "vp-neutral-pullup", name: "對握引體向上", en: "Neutral Grip Pull Up",
    aliases: ["平行握引體", "中性握引體"],
    role: "accessory", equipment: "徒手",
    primaryPattern: "vpull", patterns: ["vpull"], reportCategory: "vpull",
  },
  {
    id: "vp-weighted-pullup", name: "負重引體向上", en: "Weighted Pull Up",
    aliases: ["加負重引體", "負重拉單槓"],
    role: "accessory", equipment: "徒手",
    primaryPattern: "vpull", patterns: ["vpull"], reportCategory: "vpull",
  },
  {
    id: "vp-wide-pulldown", name: "寬距滑輪下拉", en: "Wide Grip Lat Pulldown",
    aliases: ["寬握下拉"],
    role: "accessory", equipment: "繩索",
    primaryPattern: "vpull", patterns: ["vpull"], reportCategory: "vpull",
  },
  {
    id: "vp-neutral-pulldown", name: "窄握對握下拉", en: "Close Neutral Grip Pulldown",
    aliases: ["V把下拉", "窄距下拉", "對握下拉"],
    role: "accessory", equipment: "繩索",
    primaryPattern: "vpull", patterns: ["vpull"], reportCategory: "vpull",
  },
  {
    id: "vp-single-pulldown", name: "單臂滑輪下拉", en: "Single Arm Lat Pulldown",
    aliases: ["單手下拉", "跪姿單臂下拉"],
    role: "accessory", equipment: "繩索",
    primaryPattern: "vpull", patterns: ["vpull"], reportCategory: "vpull",
  },
  {
    id: "vp-assisted-pullup", name: "機械輔助引體", en: "Assisted Pull Up",
    aliases: ["輔助引體機", "機械下拉"],
    role: "accessory", equipment: "機械",
    primaryPattern: "vpull", patterns: ["vpull"], reportCategory: "vpull",
  },

  // === 核心（core） ===
  {
    id: "core-ab-wheel", name: "腹肌滾輪", en: "Ab Wheel Rollout",
    aliases: ["健腹輪", "滾輪", "Ab Wheel"],
    role: "accessory", equipment: "徒手",
    primaryPattern: "core", patterns: ["core"], reportCategory: "core",
  },
  {
    id: "core-plank", name: "平板支撐", en: "Plank",
    aliases: ["棒式", "負重棒式"],
    role: "accessory", equipment: "徒手",
    primaryPattern: "core", patterns: ["core"], reportCategory: "core",
  },
  {
    id: "core-side-plank", name: "側棒式", en: "Side Plank",
    aliases: ["側平板支撐"],
    role: "accessory", equipment: "徒手",
    primaryPattern: "core", patterns: ["core"], reportCategory: "core",
  },
  {
    id: "core-dead-bug", name: "死蟲式", en: "Dead Bug",
    aliases: ["死蟲核心", "抗伸展核心"],
    role: "accessory", equipment: "徒手",
    primaryPattern: "core", patterns: ["core"], reportCategory: "core",
  },
  {
    id: "core-hlr", name: "懸吊舉腿", en: "Hanging Leg Raise",
    aliases: ["吊單槓舉腿", "懸吊抬腿", "HLR"],
    role: "accessory", equipment: "徒手",
    primaryPattern: "core", patterns: ["core"], reportCategory: "core",
  },
  {
    id: "core-pallof", name: "帕洛夫抗旋轉推舉", en: "Pallof Press",
    aliases: ["抗旋轉推舉", "繩索抗旋轉", "Pallof"],
    role: "accessory", equipment: "繩索",
    primaryPattern: "core", patterns: ["core"], reportCategory: "core",
  },
  {
    id: "core-cable-crunch", name: "繩索捲腹", en: "Cable Crunch",
    aliases: ["跪姿繩索捲腹", "滑輪捲腹"],
    role: "accessory", equipment: "繩索",
    primaryPattern: "core", patterns: ["core"], reportCategory: "core",
  },
  {
    id: "core-copenhagen", name: "哥本哈根內收棒式", en: "Copenhagen Plank",
    aliases: ["哥本哈根側棒", "內收肌棒式"],
    role: "accessory", equipment: "徒手",
    primaryPattern: "core", patterns: ["core"], reportCategory: "core",
  },
  {
    id: "core-farmers-walk", name: "農夫走路", en: "Farmer's Walk",
    aliases: ["農夫行走", "單邊農夫走路", "負重行走", "手提箱行走"],
    role: "accessory", equipment: "啞鈴",
    primaryPattern: "core", patterns: ["core"], reportCategory: "core",
  },

  // === 手臂（arms） ===
  {
    id: "arm-bb-curl", name: "槓鈴二頭彎舉", en: "Barbell Bicep Curl",
    aliases: ["槓鈴彎舉", "二頭彎舉", "W槓彎舉", "EZ Bar Curl"],
    role: "accessory", equipment: "槓鈴",
    primaryPattern: "arms", patterns: ["arms"], reportCategory: "single",
  },
  {
    id: "arm-db-curl", name: "啞鈴二頭彎舉", en: "Dumbbell Bicep Curl",
    aliases: ["啞鈴彎舉", "交替彎舉", "DB Curl"],
    role: "accessory", equipment: "啞鈴",
    primaryPattern: "arms", patterns: ["arms"], reportCategory: "single",
  },
  {
    id: "arm-hammer-curl", name: "啞鈴錘式彎舉", en: "Hammer Curl",
    aliases: ["錘式彎舉", "鎚式彎舉"],
    role: "accessory", equipment: "啞鈴",
    primaryPattern: "arms", patterns: ["arms"], reportCategory: "single",
  },
  {
    id: "arm-incline-curl", name: "斜板啞鈴彎舉", en: "Incline Dumbbell Curl",
    aliases: ["上斜彎舉"],
    role: "accessory", equipment: "啞鈴",
    primaryPattern: "arms", patterns: ["arms"], reportCategory: "single",
  },
  {
    id: "arm-preacher-curl", name: "牧師椅彎舉", en: "Preacher Curl",
    aliases: ["傳教士彎舉", "機械二頭彎舉"],
    role: "accessory", equipment: "機械",
    primaryPattern: "arms", patterns: ["arms"], reportCategory: "single",
  },
  {
    id: "arm-tricep-pushdown", name: "繩索三頭下壓", en: "Cable Tricep Pushdown",
    aliases: ["三頭下壓", "滑輪下壓", "繩索下壓", "Tricep Pushdown"],
    role: "accessory", equipment: "繩索",
    primaryPattern: "arms", patterns: ["arms"], reportCategory: "single",
  },
  {
    id: "arm-oh-cable-ext", name: "過頭繩索三頭伸展", en: "Overhead Cable Tricep Extension",
    aliases: ["過頭三頭伸展", "法式繩索伸展", "三頭過頭伸展"],
    role: "accessory", equipment: "繩索",
    primaryPattern: "arms", patterns: ["arms"], reportCategory: "single",
  },
  {
    id: "arm-skull-crusher", name: "仰臥槓鈴臂屈伸", en: "Skull Crusher",
    aliases: ["碎顱者", "法式推舉", "躺姿三頭伸展", "EZ槓臂屈伸"],
    role: "accessory", equipment: "槓鈴",
    primaryPattern: "arms", patterns: ["arms"], reportCategory: "single",
  },
  {
    id: "arm-db-oh-ext", name: "啞鈴過頭三頭伸展", en: "Dumbbell Overhead Tricep Extension",
    aliases: ["坐姿啞鈴頸後臂屈伸", "頸後三頭伸展"],
    role: "accessory", equipment: "啞鈴",
    primaryPattern: "arms", patterns: ["arms"], reportCategory: "single",
  },
  {
    id: "arm-straight-arm-pd", name: "直臂下壓", en: "Straight Arm Pulldown",
    aliases: ["繩索直臂下壓", "直臂下拉"],
    role: "accessory", equipment: "繩索",
    primaryPattern: "arms", patterns: ["arms", "vpull"], reportCategory: "single",
  },

  // === 肩膀 / 後三角（shoulders） ===
  {
    id: "sh-db-lat-raise", name: "啞鈴側平舉", en: "Dumbbell Lateral Raise",
    aliases: ["側平舉", "中束側平舉", "Lateral Raise"],
    role: "accessory", equipment: "啞鈴",
    primaryPattern: "shoulders", patterns: ["shoulders"], reportCategory: "single",
  },
  {
    id: "sh-cable-lat-raise", name: "繩索側平舉", en: "Cable Lateral Raise",
    aliases: ["滑輪側平舉", "單手繩索側平舉"],
    role: "accessory", equipment: "繩索",
    primaryPattern: "shoulders", patterns: ["shoulders"], reportCategory: "single",
  },
  {
    id: "sh-machine-lat-raise", name: "機械側平舉", en: "Machine Lateral Raise",
    aliases: ["側平舉機"],
    role: "accessory", equipment: "機械",
    primaryPattern: "shoulders", patterns: ["shoulders"], reportCategory: "single",
  },
  {
    id: "sh-front-raise", name: "啞鈴前平舉", en: "Dumbbell Front Raise",
    aliases: ["前平舉"],
    role: "accessory", equipment: "啞鈴",
    primaryPattern: "shoulders", patterns: ["shoulders"], reportCategory: "single",
  },
  {
    id: "sh-reverse-pec", name: "反向蝴蝶機飛鳥", en: "Reverse Pec Deck",
    aliases: ["蝴蝶機後飛鳥", "機械後三角", "後飛鳥機"],
    role: "accessory", equipment: "機械",
    primaryPattern: "shoulders", patterns: ["shoulders", "hpull"], reportCategory: "hpull",
  },
  {
    id: "sh-shrug", name: "槓鈴聳肩", en: "Barbell Shrug",
    aliases: ["聳肩", "啞鈴聳肩", "斜方聳肩"],
    role: "accessory", equipment: "槓鈴",
    primaryPattern: "shoulders", patterns: ["shoulders"], reportCategory: "single",
  },

  // === 小腿（calves） ===
  {
    id: "calf-standing", name: "站姿提踵", en: "Standing Calf Raise",
    aliases: ["站姿小腿提踵", "史密斯提踵"],
    role: "accessory", equipment: "機械",
    primaryPattern: "calves", patterns: ["calves"], reportCategory: "single",
  },
  {
    id: "calf-seated", name: "坐姿提踵", en: "Seated Calf Raise",
    aliases: ["坐姿小腿提踵"],
    role: "accessory", equipment: "機械",
    primaryPattern: "calves", patterns: ["calves"], reportCategory: "single",
  },
  {
    id: "calf-leg-press", name: "腿推機提踵", en: "Leg Press Calf Raise",
    aliases: ["小腿推舉"],
    role: "accessory", equipment: "機械",
    primaryPattern: "calves", patterns: ["calves"], reportCategory: "single",
  },

  // === 下肢孤立（leg_iso） ===
  {
    id: "leg-ext", name: "坐姿腿屈伸", en: "Leg Extension",
    aliases: ["腿伸展", "股四頭伸展", "腿屈伸機"],
    role: "accessory", equipment: "機械",
    primaryPattern: "leg_iso", patterns: ["leg_iso"], reportCategory: "single",
  },
  {
    id: "leg-curl-lying", name: "俯臥腿彎舉", en: "Lying Leg Curl",
    aliases: ["趴姿腿彎舉", "俯臥腿後勾"],
    role: "accessory", equipment: "機械",
    primaryPattern: "leg_iso", patterns: ["leg_iso"], reportCategory: "single",
  },
  {
    id: "leg-curl-seated", name: "坐姿腿彎舉", en: "Seated Leg Curl",
    aliases: ["坐姿腿後勾", "腿彎舉機"],
    role: "accessory", equipment: "機械",
    primaryPattern: "leg_iso", patterns: ["leg_iso"], reportCategory: "single",
  },
  {
    id: "leg-abduction", name: "機械髖外展", en: "Hip Abduction Machine",
    aliases: ["坐姿髖外展", "外展機"],
    role: "accessory", equipment: "機械",
    primaryPattern: "leg_iso", patterns: ["leg_iso"], reportCategory: "single",
  },
  {
    id: "leg-adduction", name: "機械髖內收", en: "Hip Adduction Machine",
    aliases: ["坐姿髖內收", "內收機"],
    role: "accessory", equipment: "機械",
    primaryPattern: "leg_iso", patterns: ["leg_iso"], reportCategory: "single",
  },
];

const norm = (s: string) => s.trim().replace(/\s+/g, "").toLowerCase();

/** 快速查詢表：標準化名稱／英文／別名 → 動作庫項目（供分類器與比對共用） */
const EXACT_INDEX: Map<string, CatalogEntry> = (() => {
  const m = new Map<string, CatalogEntry>();
  for (const entry of EXERCISE_CATALOG) {
    const keys = [entry.name, entry.en, ...entry.aliases];
    for (const k of keys) {
      const nk = norm(k);
      if (nk && !m.has(nk)) m.set(nk, entry);
    }
  }
  return m;
})();

/** 用名稱或別名精確查詢動作庫項目；找不到回傳 null。 */
export function findCatalogEntry(exercise: string): CatalogEntry | null {
  const nk = norm(exercise);
  if (!nk) return null;
  return EXACT_INDEX.get(nk) ?? null;
}

/** 該名稱是否已存在於內建動作庫（包含標準名稱與別名）。 */
export function isCatalogExerciseName(exercise: string): boolean {
  return findCatalogEntry(exercise) !== null;
}

/**
 * 供週報 six-patterns.ts 呼叫：先精確比對動作庫名稱與別名；
 * 若 allowSubstring 為 true，再嘗試比對名稱中包含的動作庫標準名稱（取最長者）。
 */
export function lookupCatalogCategory(exercise: string, allowSubstring = false): MovementCategory | null {
  const exact = findCatalogEntry(exercise);
  if (exact) return exact.reportCategory;
  if (!allowSubstring) return null;
  const nk = norm(exercise);
  if (nk.length < 2) return null;
  let best: { len: number; cat: MovementCategory } | null = null;
  for (const entry of EXERCISE_CATALOG) {
    const enNorm = norm(entry.en);
    const candidates = [norm(entry.name), ...(enNorm.length >= 4 ? [enNorm] : [])];
    for (const c of candidates) {
      if (c.length < 2) continue;
      if (nk.includes(c) && (!best || c.length > best.len)) {
        best = { len: c.length, cat: entry.reportCategory };
      }
    }
  }
  return best?.cat ?? null;
}

export interface SearchResultItem {
  id: string;
  name: string;
  en?: string;
  aliases?: string[];
  role: CatalogRole;
  isCompetition?: boolean;
  equipment?: CatalogEquipment;
  primaryPattern: CatalogPatternKey | "custom";
  patterns: CatalogPatternKey[];
  isCustom: boolean;
  /** 排序分數（高者優先） */
  score: number;
  /** 命中的別名提示（例如輸入 SSB 時顯示別名 SSB） */
  matchedAlias?: string;
  /** 原始動作庫項目（自訂項目為 undefined） */
  entry?: CatalogEntry;
}

export interface SearchResultGroup {
  groupKey: CatalogPatternKey | "custom";
  groupLabel: string;
  items: SearchResultItem[];
}

/** 找出查詢字串精確或部分對應到的動作模式（例如輸入「垂直拉」、「深蹲」、「核心」、「單腳」）。 */
export function matchPatternKeys(rawQuery: string): { exact: CatalogPatternKey[]; partial: CatalogPatternKey[] } {
  const q = norm(rawQuery);
  if (!q) return { exact: [], partial: [] };
  const exact: CatalogPatternKey[] = [];
  const partial: CatalogPatternKey[] = [];
  for (const meta of CATALOG_PATTERNS) {
    const kws = [meta.label, meta.shortLabel, ...meta.keywords].map(norm);
    if (kws.includes(q)) {
      exact.push(meta.key);
    } else if (q.length >= 2 && kws.some((kw) => kw.startsWith(q) || kw.includes(q))) {
      partial.push(meta.key);
    }
  }
  return { exact, partial };
}

function scoreEntry(
  entry: CatalogEntry,
  q: string,
  exactPatterns: Set<CatalogPatternKey>,
  partialPatterns: Set<CatalogPatternKey>,
): { score: number; matchedAlias?: string; matchedViaPattern?: CatalogPatternKey } | null {
  const nName = norm(entry.name);
  const nEn = norm(entry.en);
  let base = 0;
  let matchedAlias: string | undefined;
  let matchedViaPattern: CatalogPatternKey | undefined;

  if (nName === q) {
    base = 1000;
  } else {
    const exactAlias = entry.aliases.find((a) => norm(a) === q);
    if (exactAlias || nEn === q) {
      base = 920;
      if (exactAlias) matchedAlias = exactAlias;
    } else if (nName.startsWith(q)) {
      base = 820;
    } else {
      const prefixAlias = entry.aliases.find((a) => norm(a).startsWith(q));
      if (prefixAlias || nEn.startsWith(q)) {
        base = 740;
        if (prefixAlias) matchedAlias = prefixAlias;
      } else if (nName.includes(q)) {
        base = 660;
      } else {
        const subAlias = entry.aliases.find((a) => norm(a).includes(q));
        if (subAlias || nEn.includes(q)) {
          base = 580;
          if (subAlias) matchedAlias = subAlias;
        }
      }
    }
  }

  // 模式／類別比對（例如打「垂直拉」、「水平推」、「髖鉸鏈」、「深蹲」、「核心」、「單腳」）
  const hitExactPat = entry.patterns.find((p) => exactPatterns.has(p));
  const hitPartialPat = entry.patterns.find((p) => partialPatterns.has(p));
  if (hitExactPat) {
    matchedViaPattern = hitExactPat;
    // 若本身文字已直接命中，保留較高分並加權；若未文字命中，也給予高分讓該模式所有動作完整呈現
    base = Math.max(base, 480) + (entry.primaryPattern === hitExactPat ? 40 : 15);
  } else if (hitPartialPat) {
    matchedViaPattern = hitPartialPat;
    base = Math.max(base, 360) + (entry.primaryPattern === hitPartialPat ? 20 : 5);
  }

  // 器材關鍵字比對（例如「啞鈴」、「繩索」、「壺鈴」）
  if (base === 0 && q.length >= 2 && norm(entry.equipment).includes(q)) {
    base = 300;
  }

  if (base === 0) return null;

  // 同層級細分：比賽主項 > 一般主項 > 輔助項
  const tieBoost = (entry.isCompetition ? 30 : 0) + (entry.role === "main" ? 15 : 0);
  return { score: base + tieBoost, matchedAlias, matchedViaPattern };
}

/**
 * 搜尋內建動作庫與教練常用自訂名稱，並依動作模式分組回傳。
 * - 空查詢時：回傳「教練常用自訂」（若有）加上常用主項分組，方便快速選取。
 * - 模式查詢時（例如「垂直拉」）：列出該模式所有動作並集中在該模式分組中。
 * - 名稱／別名查詢時：依精確 > 前綴 > 子字串 > 別名／英文 > 模式 排序並分組。
 */
export function searchExerciseCatalog(
  rawQuery: string,
  customNames: readonly string[] = [],
): SearchResultGroup[] {
  const q = norm(rawQuery);
  const cleanCustom: string[] = [];
  const seenCustom = new Set<string>();
  for (const raw of customNames) {
    const trimmed = raw.trim();
    const nk = norm(trimmed);
    if (!trimmed || !nk || trimmed === "新動作" || seenCustom.has(nk) || EXACT_INDEX.has(nk)) continue;
    seenCustom.add(nk);
    cleanCustom.push(trimmed);
  }

  // 空查詢：顯示教練近期自訂（最多 6 筆）＋ 核心三大主項與六大模式代表動作
  if (!q) {
    const groups: SearchResultGroup[] = [];
    if (cleanCustom.length > 0) {
      groups.push({
        groupKey: "custom",
        groupLabel: "教練常用自訂",
        items: cleanCustom.slice(0, 6).map((name, idx) => ({
          id: `custom-${idx}-${name}`,
          name,
          role: "accessory",
          primaryPattern: "custom",
          patterns: [],
          isCustom: true,
          score: 500 - idx,
        })),
      });
    }
    const featuredIds = new Set([
      "sq-low-bar", "sq-high-bar", "sq-front", "sq-ssb",
      "bp-comp", "bp-close", "bp-pause", "bp-incline",
      "dl-conv", "dl-sumo", "dl-rdl", "dl-pause",
      "vp-ohp", "hp-bb-row", "vp-pullup", "vp-lat-pulldown",
    ]);
    const byPat = new Map<CatalogPatternKey, SearchResultItem[]>();
    EXERCISE_CATALOG.forEach((entry, idx) => {
      if (!featuredIds.has(entry.id)) return;
      const list = byPat.get(entry.primaryPattern) ?? [];
      list.push({
        id: entry.id,
        name: entry.name,
        en: entry.en,
        aliases: entry.aliases,
        role: entry.role,
        isCompetition: entry.isCompetition,
        equipment: entry.equipment,
        primaryPattern: entry.primaryPattern,
        patterns: entry.patterns,
        isCustom: false,
        score: 400 - idx,
        entry,
      });
      byPat.set(entry.primaryPattern, list);
    });
    for (const pat of CATALOG_PATTERNS) {
      const items = byPat.get(pat.key);
      if (items?.length) {
        groups.push({ groupKey: pat.key, groupLabel: pat.label, items });
      }
    }
    return groups;
  }

  const { exact: exactPats, partial: partialPats } = matchPatternKeys(q);
  const exactSet = new Set(exactPats);
  const partialSet = new Set(partialPats);
  // 若使用者直接打一個動作模式（例如「垂直拉」），把該模式所有動作收在同一個模式分組下
  const singleExactPattern = exactPats.length === 1 ? exactPats[0] : null;

  const grouped = new Map<CatalogPatternKey | "custom", { maxScore: number; items: SearchResultItem[] }>();
  const addToGroup = (key: CatalogPatternKey | "custom", item: SearchResultItem) => {
    const bucket = grouped.get(key) ?? { maxScore: -1, items: [] };
    bucket.items.push(item);
    if (item.score > bucket.maxScore) bucket.maxScore = item.score;
    grouped.set(key, bucket);
  };

  EXERCISE_CATALOG.forEach((entry, idx) => {
    const res = scoreEntry(entry, q, exactSet, partialSet);
    if (!res) return;
    // 用微小索引差維持同分時的自然順序
    const stableScore = res.score - idx * 0.001;
    const groupKey: CatalogPatternKey =
      singleExactPattern && entry.patterns.includes(singleExactPattern)
        ? singleExactPattern
        : entry.primaryPattern;
    addToGroup(groupKey, {
      id: entry.id,
      name: entry.name,
      en: entry.en,
      aliases: entry.aliases,
      role: entry.role,
      isCompetition: entry.isCompetition,
      equipment: entry.equipment,
      primaryPattern: entry.primaryPattern,
      patterns: entry.patterns,
      isCustom: false,
      score: stableScore,
      matchedAlias: res.matchedAlias,
      entry,
    });
  });

  // 比對教練常用自訂名稱
  cleanCustom.forEach((name, idx) => {
    const nk = norm(name);
    let score = 0;
    if (nk === q) score = 960;
    else if (nk.startsWith(q)) score = 780;
    else if (nk.includes(q)) score = 620;
    if (score === 0) return;
    addToGroup("custom", {
      id: `custom-${idx}-${name}`,
      name,
      role: "accessory",
      primaryPattern: "custom",
      patterns: [],
      isCustom: true,
      score: score - idx * 0.001,
    });
  });

  return [...grouped.entries()]
    .sort(([ka, a], [kb, b]) => {
      if (Math.abs(b.maxScore - a.maxScore) > 0.5) return b.maxScore - a.maxScore;
      const oa = ka === "custom" ? 999 : PATTERN_ORDER[ka];
      const ob = kb === "custom" ? 999 : PATTERN_ORDER[kb];
      return oa - ob;
    })
    .map(([groupKey, bucket]) => ({
      groupKey,
      groupLabel: groupKey === "custom" ? "教練常用自訂" : CATALOG_PATTERN_LABEL[groupKey],
      items: bucket.items.sort((a, b) => b.score - a.score),
    }));
}
