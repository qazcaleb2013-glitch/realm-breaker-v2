import { EXERCISE_CATALOG_DATA } from "@/lib/exercise-catalog-data";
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

/** 動作庫六大器材分類 */
export type EquipmentGroupKey =
  | "barbell"
  | "machine"
  | "cable"
  | "dumbbell"
  | "kettlebell"
  | "other";

export type CatalogEquipment =
  | "槓鈴"
  | "器械"
  | "Cable"
  | "啞鈴"
  | "壺鈴"
  | "徒手"
  | "彈力帶"
  | "史密斯"
  | "特殊槓"
  | "雪橇";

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
  /** 所屬六大器材大類（槓鈴 / 器械 / Cable / 啞鈴 / 壺鈴 / 其他） */
  equipmentGroup: EquipmentGroupKey;
  /** 細項器材標籤（例如：槓鈴、器械、Cable、史密斯、特殊槓、徒手、彈力帶） */
  equipment: CatalogEquipment;
  /** 主要分組模式（供下拉分組顯示） */
  primaryPattern: CatalogPatternKey;
  /** 所屬動作模式與類別（可多個，例如保加利亞分腿蹲同時屬單腳與深蹲） */
  patterns: CatalogPatternKey[];
  /** 對應週報 six-patterns.ts 的分類結果 */
  reportCategory: MovementCategory;
}

export interface EquipmentGroupMeta {
  key: EquipmentGroupKey;
  label: string;
  shortLabel: string;
  desc?: string;
  keywords: string[];
}

export const EQUIPMENT_GROUPS: readonly EquipmentGroupMeta[] = [
  { key: "barbell", label: "槓鈴", shortLabel: "槓鈴", keywords: ["槓鈴", "barbell", "bb"] },
  { key: "machine", label: "器械", shortLabel: "器械", keywords: ["器械", "機械", "machine"] },
  { key: "cable", label: "Cable（滑輪）", shortLabel: "Cable", keywords: ["cable", "滑輪", "繩索", "纜繩"] },
  { key: "dumbbell", label: "啞鈴", shortLabel: "啞鈴", keywords: ["啞鈴", "dumbbell", "db"] },
  { key: "kettlebell", label: "壺鈴", shortLabel: "壺鈴", keywords: ["壺鈴", "kettlebell", "kb"] },
  {
    key: "other",
    label: "其他",
    shortLabel: "其他",
    desc: "自體重、彈力帶、史密斯、特殊槓、雪橇",
    keywords: ["其他", "徒手", "自體重", "彈力帶", "史密斯", "特殊槓", "雪橇", "smith", "band", "bodyweight"],
  },
] as const;

export const EQUIPMENT_GROUP_LABEL: Record<EquipmentGroupKey, string> = Object.fromEntries(
  EQUIPMENT_GROUPS.map((g) => [g.key, g.label]),
) as Record<EquipmentGroupKey, string>;

export const EQUIPMENT_GROUP_DEFAULT_DETAIL: Record<EquipmentGroupKey, CatalogEquipment> = {
  barbell: "槓鈴",
  machine: "器械",
  cable: "Cable",
  dumbbell: "啞鈴",
  kettlebell: "壺鈴",
  other: "徒手",
};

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

export const EXERCISE_CATALOG: readonly CatalogEntry[] = EXERCISE_CATALOG_DATA;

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

/** 教練自訂動作的結構化輸入（向下相容純字串）。 */
export interface CustomExerciseInput {
  id?: string;
  name: string;
  en?: string;
  aliases?: string[];
  equipmentGroup?: EquipmentGroupKey;
  equipment?: string;
  patterns?: CatalogPatternKey[];
  role?: CatalogRole;
}

export interface SearchResultItem {
  id: string;
  name: string;
  en?: string;
  aliases?: string[];
  role: CatalogRole;
  isCompetition?: boolean;
  equipmentGroup?: EquipmentGroupKey;
  equipment?: string;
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

export interface BrowseCatalogOptions {
  /** 器材篩選："all" 全部、"custom" 僅教練自訂，或六大器材之一 */
  equipmentGroup?: EquipmentGroupKey | "all" | "custom";
  /** 動作模式篩選："all" 全部，或指定單一動作模式／類別 */
  pattern?: CatalogPatternKey | "all";
  /** 教練自訂動作清單（可傳純字串陣列或結構化自訂動作） */
  customEntries?: readonly (string | CustomExerciseInput)[];
  /** 空查詢且無篩選時是否僅回傳精選（行內下拉用 true，動作庫頁與底部選擇器用 false） */
  featuredOnlyOnEmpty?: boolean;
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

/** 找出查詢字串是否對應六大器材關鍵字（例如「槓鈴」、「Cable」、「壺鈴」、「器械」）。 */
export function matchEquipmentKeys(rawQuery: string): EquipmentGroupKey[] {
  const q = norm(rawQuery);
  if (q.length < 2) return [];
  const hits: EquipmentGroupKey[] = [];
  for (const meta of EQUIPMENT_GROUPS) {
    const kws = [meta.label, meta.shortLabel, ...meta.keywords].map(norm);
    if (kws.some((kw) => kw === q || kw.startsWith(q) || kw.includes(q))) {
      hits.push(meta.key);
    }
  }
  return hits;
}

function normalizeCustomEntries(rawList: readonly (string | CustomExerciseInput)[]): CustomExerciseInput[] {
  const out: CustomExerciseInput[] = [];
  const seen = new Set<string>();
  for (const raw of rawList) {
    const obj: CustomExerciseInput = typeof raw === "string" ? { name: raw } : raw;
    const trimmed = obj.name.trim();
    const nk = norm(trimmed);
    if (!trimmed || !nk || trimmed === "新動作" || seen.has(nk) || EXACT_INDEX.has(nk)) continue;
    seen.add(nk);
    out.push({
      id: obj.id,
      name: trimmed,
      en: obj.en?.trim() || undefined,
      aliases: obj.aliases?.map((a) => a.trim()).filter(Boolean),
      equipmentGroup: obj.equipmentGroup,
      equipment: obj.equipment?.trim() || (obj.equipmentGroup ? EQUIPMENT_GROUP_DEFAULT_DETAIL[obj.equipmentGroup] : undefined),
      patterns: obj.patterns?.length ? obj.patterns : undefined,
      role: obj.role ?? "accessory",
    });
  }
  return out;
}

function scoreEntry(
  entry: CatalogEntry,
  q: string,
  exactPatterns: Set<CatalogPatternKey>,
  partialPatterns: Set<CatalogPatternKey>,
  matchedEquip: Set<EquipmentGroupKey>,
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
    base = Math.max(base, 480) + (entry.primaryPattern === hitExactPat ? 40 : 15);
  } else if (hitPartialPat) {
    matchedViaPattern = hitPartialPat;
    base = Math.max(base, 360) + (entry.primaryPattern === hitPartialPat ? 20 : 5);
  }

  // 器材關鍵字比對（例如「Cable」、「啞鈴」、「壺鈴」、「史密斯」、「特殊槓」）
  if (base === 0 && q.length >= 2) {
    if (norm(entry.equipment).includes(q) || matchedEquip.has(entry.equipmentGroup)) {
      base = 300;
    }
  }

  if (base === 0) return null;

  // 同層級細分：比賽主項 > 一般主項 > 輔助項
  const tieBoost = (entry.isCompetition ? 45 : 0) + (entry.role === "main" ? 20 : 0);
  // 垂直拉常見基本動作（引體向上、滑輪下拉）維持在前列
  const vpullBoost = entry.id === "bw-vp-pullup" || entry.id === "cb-vp-lat-pulldown" ? 25 : 0;
  return { score: base + tieBoost + vpullBoost, matchedAlias, matchedViaPattern };
}

function scoreCustomEntry(
  custom: CustomExerciseInput,
  q: string,
  exactPatterns: Set<CatalogPatternKey>,
  partialPatterns: Set<CatalogPatternKey>,
  matchedEquip: Set<EquipmentGroupKey>,
): { score: number; matchedAlias?: string } | null {
  const nName = norm(custom.name);
  const nEn = custom.en ? norm(custom.en) : "";
  const aliases = custom.aliases ?? [];
  let base = 0;
  let matchedAlias: string | undefined;

  if (nName === q) base = 960;
  else if (aliases.some((a) => norm(a) === q) || (nEn && nEn === q)) {
    base = 880;
    matchedAlias = aliases.find((a) => norm(a) === q);
  } else if (nName.startsWith(q)) base = 780;
  else if (aliases.some((a) => norm(a).startsWith(q)) || (nEn && nEn.startsWith(q))) {
    base = 700;
    matchedAlias = aliases.find((a) => norm(a).startsWith(q));
  } else if (nName.includes(q)) base = 620;
  else if (aliases.some((a) => norm(a).includes(q)) || (nEn && nEn.includes(q))) {
    base = 540;
    matchedAlias = aliases.find((a) => norm(a).includes(q));
  }

  const pats = custom.patterns ?? [];
  if (pats.some((p) => exactPatterns.has(p))) base = Math.max(base, 460);
  else if (pats.some((p) => partialPatterns.has(p))) base = Math.max(base, 350);

  if (base === 0 && q.length >= 2) {
    if ((custom.equipment && norm(custom.equipment).includes(q)) || (custom.equipmentGroup && matchedEquip.has(custom.equipmentGroup))) {
      base = 290;
    }
  }
  return base > 0 ? { score: base, matchedAlias } : null;
}

const FEATURED_IDS = new Set([
  "bb-sq-low-bar", "bb-sq-high-bar", "bb-sq-front", "sp-sq-ssb",
  "bb-bp-comp", "bb-bp-close", "bb-bp-pause", "bb-bp-incline",
  "bb-dl-conv", "bb-dl-sumo", "bb-dl-rdl", "bb-dl-pause",
  "bb-vp-ohp", "bb-hp-row", "bw-vp-pullup", "cb-vp-lat-pulldown",
]);

/**
 * 依器材、動作模式與關鍵字瀏覽／搜尋動作庫與教練自訂動作，並依動作模式分組回傳。
 * 供教練「動作庫」頁、排課「從動作庫選」底部抽屜、以及行內自動完成共用。
 */
export function browseExerciseCatalog(
  rawQuery: string,
  options: BrowseCatalogOptions = {},
): SearchResultGroup[] {
  const q = norm(rawQuery);
  const equipFilter = options.equipmentGroup ?? "all";
  const patternFilter = options.pattern ?? "all";
  const featuredOnlyOnEmpty = options.featuredOnlyOnEmpty ?? false;
  const cleanCustom = normalizeCustomEntries(options.customEntries ?? []);

  const matchesEquip = (eg?: EquipmentGroupKey) =>
    equipFilter === "all" ? true : equipFilter === "custom" ? false : eg === equipFilter;
  const matchesPattern = (pats: readonly CatalogPatternKey[]) =>
    patternFilter === "all" ? true : pats.includes(patternFilter);

  const customMatchesEquip = (c: CustomExerciseInput) => {
    if (equipFilter === "all" || equipFilter === "custom") return true;
    return (c.equipmentGroup ?? "other") === equipFilter;
  };
  const customMatchesPattern = (c: CustomExerciseInput) => {
    if (patternFilter === "all") return true;
    return (c.patterns ?? []).includes(patternFilter);
  };

  // 空查詢情境
  if (!q) {
    const groups: SearchResultGroup[] = [];
    const visibleCustom = cleanCustom.filter((c) => customMatchesEquip(c) && customMatchesPattern(c));
    if (visibleCustom.length > 0) {
      const limit = featuredOnlyOnEmpty && equipFilter === "all" && patternFilter === "all" ? 6 : visibleCustom.length;
      groups.push({
        groupKey: "custom",
        groupLabel: "教練常用自訂",
        items: visibleCustom.slice(0, limit).map((c, idx) => ({
          id: c.id ?? `custom-${idx}-${c.name}`,
          name: c.name,
          en: c.en,
          aliases: c.aliases,
          role: c.role ?? "accessory",
          equipmentGroup: c.equipmentGroup,
          equipment: c.equipment,
          primaryPattern: c.patterns?.[0] ?? "custom",
          patterns: c.patterns ?? [],
          isCustom: true,
          score: 500 - idx,
        })),
      });
    }

    if (equipFilter !== "custom") {
      const byPat = new Map<CatalogPatternKey, SearchResultItem[]>();
      const useFeatured = featuredOnlyOnEmpty && equipFilter === "all" && patternFilter === "all";
      EXERCISE_CATALOG.forEach((entry, idx) => {
        if (useFeatured && !FEATURED_IDS.has(entry.id)) return;
        if (!matchesEquip(entry.equipmentGroup)) return;
        if (!matchesPattern(entry.patterns)) return;
        const groupKey: CatalogPatternKey = patternFilter !== "all" ? patternFilter : entry.primaryPattern;
        const list = byPat.get(groupKey) ?? [];
        const vpullBoost = entry.id === "bw-vp-pullup" || entry.id === "cb-vp-lat-pulldown" ? 25 : 0;
        const score = 400 + (entry.isCompetition ? 30 : 0) + (entry.role === "main" ? 15 : 0) + vpullBoost - idx * 0.01;
        list.push({
          id: entry.id,
          name: entry.name,
          en: entry.en,
          aliases: entry.aliases,
          role: entry.role,
          isCompetition: entry.isCompetition,
          equipmentGroup: entry.equipmentGroup,
          equipment: entry.equipment,
          primaryPattern: entry.primaryPattern,
          patterns: entry.patterns,
          isCustom: false,
          score,
          entry,
        });
        byPat.set(groupKey, list);
      });
      for (const pat of CATALOG_PATTERNS) {
        const items = byPat.get(pat.key);
        if (items?.length) {
          items.sort((a, b) => b.score - a.score);
          groups.push({ groupKey: pat.key, groupLabel: pat.label, items });
        }
      }
    }
    return groups;
  }

  // 有搜尋關鍵字
  const { exact: exactPats, partial: partialPats } = matchPatternKeys(q);
  const exactSet = new Set(exactPats);
  const partialSet = new Set(partialPats);
  const matchedEquip = new Set(matchEquipmentKeys(q));
  const singleExactPattern = exactPats.length === 1 ? exactPats[0] : null;

  const grouped = new Map<CatalogPatternKey | "custom", { maxScore: number; items: SearchResultItem[] }>();
  const addToGroup = (key: CatalogPatternKey | "custom", item: SearchResultItem) => {
    const bucket = grouped.get(key) ?? { maxScore: -1, items: [] };
    bucket.items.push(item);
    if (item.score > bucket.maxScore) bucket.maxScore = item.score;
    grouped.set(key, bucket);
  };

  if (equipFilter !== "custom") {
    EXERCISE_CATALOG.forEach((entry, idx) => {
      if (!matchesEquip(entry.equipmentGroup)) return;
      if (!matchesPattern(entry.patterns)) return;
      const res = scoreEntry(entry, q, exactSet, partialSet, matchedEquip);
      if (!res) return;
      const stableScore = res.score - idx * 0.001;
      const groupKey: CatalogPatternKey =
        patternFilter !== "all"
          ? patternFilter
          : singleExactPattern && entry.patterns.includes(singleExactPattern)
            ? singleExactPattern
            : entry.primaryPattern;
      addToGroup(groupKey, {
        id: entry.id,
        name: entry.name,
        en: entry.en,
        aliases: entry.aliases,
        role: entry.role,
        isCompetition: entry.isCompetition,
        equipmentGroup: entry.equipmentGroup,
        equipment: entry.equipment,
        primaryPattern: entry.primaryPattern,
        patterns: entry.patterns,
        isCustom: false,
        score: stableScore,
        matchedAlias: res.matchedAlias,
        entry,
      });
    });
  }

  cleanCustom.forEach((c, idx) => {
    if (!customMatchesEquip(c) || !customMatchesPattern(c)) return;
    const res = scoreCustomEntry(c, q, exactSet, partialSet, matchedEquip);
    if (!res) return;
    addToGroup("custom", {
      id: c.id ?? `custom-${idx}-${c.name}`,
      name: c.name,
      en: c.en,
      aliases: c.aliases,
      role: c.role ?? "accessory",
      equipmentGroup: c.equipmentGroup,
      equipment: c.equipment,
      primaryPattern: c.patterns?.[0] ?? "custom",
      patterns: c.patterns ?? [],
      isCustom: true,
      score: res.score - idx * 0.001,
      matchedAlias: res.matchedAlias,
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

/** 計算各器材分組在動作庫（含自訂動作）中的數量，供器材分頁徽章顯示。 */
export function countCatalogByEquipment(
  customEntries: readonly (string | CustomExerciseInput)[] = [],
  patternFilter: CatalogPatternKey | "all" = "all",
): Record<EquipmentGroupKey | "all" | "custom", number> {
  const cleanCustom = normalizeCustomEntries(customEntries);
  const counts: Record<EquipmentGroupKey | "all" | "custom", number> = {
    all: 0,
    barbell: 0,
    machine: 0,
    cable: 0,
    dumbbell: 0,
    kettlebell: 0,
    other: 0,
    custom: 0,
  };
  for (const e of EXERCISE_CATALOG) {
    if (patternFilter !== "all" && !e.patterns.includes(patternFilter)) continue;
    counts[e.equipmentGroup] += 1;
    counts.all += 1;
  }
  for (const c of cleanCustom) {
    if (patternFilter !== "all" && !(c.patterns ?? []).includes(patternFilter)) continue;
    counts.custom += 1;
    counts[c.equipmentGroup ?? "other"] += 1;
    counts.all += 1;
  }
  return counts;
}

/**
 * 搜尋內建動作庫與教練常用自訂名稱（行內自動完成使用，空查詢僅呈現精選主項與常用自訂）。
 */
export function searchExerciseCatalog(
  rawQuery: string,
  customNames: readonly (string | CustomExerciseInput)[] = [],
): SearchResultGroup[] {
  return browseExerciseCatalog(rawQuery, {
    customEntries: customNames,
    featuredOnlyOnEmpty: true,
  });
}
