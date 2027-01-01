/**
 * 恢復力四元素評估（教練用）：單位增益尺度、單位恢復速度（深蹲基準）、浮動微週期恢復上限、抗逆性。
 * 只從「練」的角度看；飲食、睡眠不放進評估。這裡只產生「建議」，不會改任何課表，由教練決定。
 */
export type Lvl3 = "low" | "mid" | "high";
export type NaturalWeight = "low" | "mid" | "high";
export type Aerobic = "poor" | "ok" | "good";
export type Stage = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export interface RecoveryInputs {
  /** 相對身高的骨量：high＝身高相對矮、骨架絕對大；low＝身高相對高、骨量相對小 */
  boneVsHeight: Lvl3;
  /** 基礎力量穩態水平（約 5×5 的能力） */
  strengthBase: Lvl3;
  /** 睾酮水平（教練判斷） */
  testosterone: Lvl3;
  /** 目前體重落在自己這個大週期的哪個區間 */
  naturalWeight: NaturalWeight;
  /** 有氧能力（心臟機能） */
  aerobic: Aerobic;
  /** 力訓水平分階 1 至 7 */
  stage: Stage;
  /** 心理素質（堅忍不拔） */
  mental: Lvl3;
  /** 基礎技術框架穩定度 */
  technique: Lvl3;
  /** 本輪大週期的訓練量厚度 */
  volumeBase: Lvl3;
  /** 深蹲 5×5 根基重量（kg），選填；用來判斷年齡窗口 */
  squatBaseKg: number | null;
  note: string;
}

export const STAGES: Record<Stage, string> = {
  1: "萌新初階－－基礎技術框架",
  2: "萌新進階－－基礎力量破局",
  3: "中階初期－－訓練量循環，拉高做組穩態",
  4: "中階中期－－全方面增肌儲備",
  5: "中階後期－－綜合力量與身體機能",
  6: "專項前期－－力量專項技術弱點攻克",
  7: "專項後期－－天賦篩選",
};

export interface Context { age: number | null; bodyweightKg: number | null; trainingYears: number | null }

const LVL = { low: 0, mid: 1, high: 2 } as const;
export const LVL_LABEL: Record<Lvl3, string> = { low: "低", mid: "中", high: "高" };

export function weightClass(kg: number | null): string | null {
  if (kg === null) return null;
  if (kg < 70) return "70 公斤以下";
  if (kg < 85) return "70 至 85 公斤";
  if (kg < 105) return "85 至 105 公斤";
  if (kg < 120) return "105 至 120 公斤";
  return "120 公斤以上";
}

export function ageBand(age: number | null): { key: "teen" | "young" | "prime" | "adult"; label: string } | null {
  if (age === null) return null;
  if (age < 20) return { key: "teen", label: "14 至 20 歲（青少年）" };
  if (age < 25) return { key: "young", label: "20 至 25 歲（青年）" };
  if (age < 32) return { key: "prime", label: "25 至 32 歲（青壯年）" };
  return { key: "adult", label: "32 歲以上（壯年）" };
}

export interface Assessment {
  gain: { score: number; level: Lvl3; lines: string[] };
  speed: { weightClass: string | null; ageLabel: string | null; recommended: number; min: number; max: number; reasons: string[] };
  ceiling: { lines: string[]; warnings: string[] };
  resilience: { score: number; level: Lvl3; lines: string[] };
  missing: string[];
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const snapHalf = (n: number) => Math.round(n * 2) / 2;

export function assess(i: RecoveryInputs, ctx: Context): Assessment {
  const missing: string[] = [];
  if (ctx.age === null) missing.push("生日（算年齡）");
  if (ctx.bodyweightKg === null) missing.push("體重（算體重級）");

  // 一、單位增益尺度
  const gScore = LVL[i.boneVsHeight] + LVL[i.strengthBase] + LVL[i.testosterone];
  const gLevel: Lvl3 = gScore <= 2 ? "low" : gScore <= 4 ? "mid" : "high";
  const gain = {
    score: gScore,
    level: gLevel,
    lines: [
      gLevel === "high" ? "加重跨度可以排大一些，但仍要貼近他實際能推進的幅度。" : gLevel === "mid" ? "加重跨度排中等，先用幾週的實際推進驗證。" : "加重跨度要排小，不要為了求快排大。",
      "跨度排太大，計畫會提前崩盤（例：能推 12 週，6 週就撐不住）；排太小，還沒練到本輪潛力就出現適應抵抗。",
      "基礎力量水平提高後，下一輪週期的跨度要重新評估，通常可以更大。",
    ],
  };

  // 二、單位恢復速度（深蹲基準）
  const band = ageBand(ctx.age);
  const reasons: string[] = ["起點以每週 2 次深蹲計（一般推進期是 2 或 3 次）。"];
  let rec = 2;
  if (band?.key === "teen") { rec += 0.5; reasons.push("14 至 20 歲疲勞來得快也去得快，可以適當增加頻率。"); }
  if (band?.key === "young") reasons.push("20 至 25 歲側重築基深蹲的力量基礎。");
  if (band?.key === "prime") { rec -= 0.5; reasons.push("25 至 32 歲對訓練量的耐受顯著增加，深蹲頻率可能降低 0.5 至 1 次／週。"); }
  if (band?.key === "adult") reasons.push("32 歲以上若是零基礎才開始，可調空間不大（見第三部分的年齡窗口）。");
  if (i.naturalWeight === "low") { rec += 0.5; reasons.push("自然體重在這個大週期的較低區間，深蹲頻率可能增加 0.5 至 1 次／週。"); }
  if (i.naturalWeight === "high") { rec -= 0.5; reasons.push("自然體重在這個大週期的較高區間，深蹲頻率可能減少 0.5 至 1 次／週。"); }
  rec = clamp(snapHalf(rec), 1.5, 3);
  reasons.push("微週期以 7 至 8 天設定；先定深蹲頻率，再把其他項目放進同一個微週期一起排，不要各自按最高頻率排。");
  const speed = { weightClass: weightClass(ctx.bodyweightKg), ageLabel: band?.label ?? null, recommended: rec, min: clamp(rec - 0.5, 1.5, 3), max: clamp(rec + 0.5, 1.5, 3), reasons };

  // 三、浮動微週期恢復上限
  const lines: string[] = [
    "上限是浮動的：一個中週期含四個微週期，訓練量逐週遞增（例：臥推 10 → 12 → 14 → 17 組），不要拿評估出的最大量當第一週。",
    "低上限要先分辨良性（例：青少年）還是惡性（例：暴飲暴食變虛胖）。",
  ];
  const warnings: string[] = [];
  lines.push(
    i.stage <= 1 ? "初階：以「最佳適應容量」練習基礎力量穩態（約 5×5 的水平）。"
    : i.stage === 2 ? "進階：給力量短週期加一些擴容，幫助進展到廣義中階。"
    : i.stage <= 4 ? "廣義中階前期：要靠主項練習來擴容、提高耐受。"
    : i.stage === 5 ? "廣義中階中後期：靠二級輔助動作增肌，擴充綜合力量與身體機能。"
    : "高級水平：才會出現最高可恢復容量反向降低的情況（只差專項能力）。",
  );
  if (band?.key === "teen") lines.push("14 至 20 歲容量耐受的抵抗力低、易有急性疲勞，這是良性的低上限；趁激素洪流打基礎、擴充肌漿網、補柔韌、做力量體操、控制脂肪細胞數量。");
  if (band?.key === "young") lines.push("20 至 25 歲：達到廣義中階後，可用力量基礎改善身體成分，並逐漸注重擴充高容量耐受。");
  if (band?.key === "prime") lines.push("25 至 32 歲：力量耐力達到一生的巔峰。");
  if (i.aerobic === "poor") warnings.push("有氧能力偏弱：訓練間的恢復要靠有氧能力，需要補低強度有氧鍛鍊。");
  lines.push("有氧只做「鍛鍊」不做「運動訓練」：低強度，每週消耗盡量不超過約 1,500 大卡，否則會增加疲勞、讓肌纖維向慢肌轉化、干擾力量輸出。");
  if (ctx.age !== null && ctx.age > 27 && i.squatBaseKg !== null && i.squatBaseKg < 200) {
    warnings.push("年齡窗口：27 歲後深蹲根基仍低於 200 公斤，不適用長週期分期發展，盡可能用短週期開發力量基礎，之後偏養生層面。");
  }
  if (i.stage >= 3 && i.volumeBase === "low") warnings.push("水平已到中階，但本輪訓練量偏薄：要先把訓練量累積起來。");

  // 四、抗逆性
  const exp: Lvl3 = ctx.trainingYears === null ? "mid" : ctx.trainingYears < 1 ? "low" : ctx.trainingYears < 3 ? "mid" : "high";
  const rScore = LVL[i.mental] + LVL[exp] + LVL[i.technique] + LVL[i.volumeBase];
  const rLevel: Lvl3 = rScore <= 3 ? "low" : rScore <= 5 ? "mid" : "high";
  if (ctx.trainingYears === null) missing.push("開始重訓年份（算訓練經驗）");
  const resilience = {
    score: rScore,
    level: rLevel,
    lines: [
      "不用意志力強撐；把技術框架與本輪訓練量打厚，就是在提高抗逆性。",
      rLevel === "low" ? "目前客觀條件偏弱：優先穩定技術框架、累積訓練量。" : "沿著量化力訓的正道走，長週期是「積健為雄」，不走極端。",
    ],
  };

  return { gain, speed, ceiling: { lines, warnings }, resilience, missing };
}

const L3 = new Set(["low", "mid", "high"]);
export function parseInputs(b: Record<string, unknown>): { value?: RecoveryInputs; errors: string[] } {
  const errors: string[] = [];
  const l3 = (k: string, label: string): Lvl3 => { const v = String(b[k] ?? ""); if (!L3.has(v)) { errors.push(`${label}要選`); return "mid"; } return v as Lvl3; };
  const aerobic = String(b.aerobic ?? "");
  if (!["poor", "ok", "good"].includes(aerobic)) errors.push("有氧能力要選");
  const stage = Number(b.stage);
  if (!Number.isInteger(stage) || stage < 1 || stage > 7) errors.push("力訓水平分階要選");
  const raw = b.squatBaseKg;
  let squat: number | null = null;
  if (raw !== null && raw !== undefined && raw !== "") {
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0 || n > 600) errors.push("深蹲根基重量需在 0 至 600 公斤"); else squat = Math.round(n * 2) / 2;
  }
  const value: RecoveryInputs = {
    boneVsHeight: l3("boneVsHeight", "相對身高骨量"), strengthBase: l3("strengthBase", "基礎力量水平"), testosterone: l3("testosterone", "睾酮水平"),
    naturalWeight: l3("naturalWeight", "自然體重區間"), aerobic: aerobic as Aerobic, stage: stage as Stage,
    mental: l3("mental", "心理素質"), technique: l3("technique", "技術框架穩定度"), volumeBase: l3("volumeBase", "訓練量厚度"),
    squatBaseKg: squat, note: String(b.note ?? "").slice(0, 500),
  };
  return errors.length ? { errors } : { value, errors };
}
