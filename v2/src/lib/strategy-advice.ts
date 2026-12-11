import type { Lift } from "@/lib/analytics";
import type { RpeAccuracy } from "@/lib/rpe-accuracy";
import type { Stage } from "@/lib/recovery-assessment";

/**
 * 短週期工具建議（RB 週期化方法論：單元七教練檢核清單、單元十一～二十與第四部分結尾的「選策略對照」）。
 * 先看階段與缺口、再看前提、最後才選工具；短週期只是長週期區塊裡的執行手段。
 * 只產生建議與理由，不會改課表；教練決定。純函式。
 */

export type StrategyKey = "ab" | "micro" | "texas" | "pyramid" | "pendulum" | "twoone" | "bear" | "gtg" | "vbt";
export type Verdict = "best" | "ok" | "check" | "avoid";

export const STRATEGIES: Record<StrategyKey, { name: string; scale: string }> = {
  ab: { name: "AB 輪線性增重", scale: "3–5 個月一輪猛漲" },
  micro: { name: "微週期遞進（整合式）", scale: "以一週為單位" },
  texas: { name: "容量強度轉化（德州）", scale: "微週期 7–8 天循環" },
  pyramid: { name: "基礎力量疊量（金字塔）", scale: "4–8 週疊量＋3–5 週衝刺" },
  pendulum: { name: "鐘擺循環", scale: "一週內高低中循環" },
  twoone: { name: "進二／三退一", scale: "3–5 週一輪" },
  bear: { name: "巨熊法（5 次組擴容）", scale: "中週期，量越練越多" },
  gtg: { name: "GTG 非疲勞訓練法", scale: "只用在區塊 4、5" },
  vbt: { name: "力速共軛", scale: "需速度監控" },
};
export const STRATEGY_ORDER: StrategyKey[] = ["ab", "micro", "texas", "pyramid", "pendulum", "twoone", "bear", "gtg", "vbt"];

export const VERDICT_LABEL: Record<Verdict, string> = { best: "優先考慮", ok: "可用", check: "要先確認", avoid: "先不要" };

export type CheckKey = "gap" | "premise" | "focus" | "fatigue" | "stop";
export const CHECK_LABEL: Record<CheckKey, string> = {
  gap: "缺口對準了嗎",
  premise: "前提齊了嗎",
  focus: "主次定了嗎",
  fatigue: "疲勞帳算過嗎",
  stop: "停點寫進計畫了嗎",
};

/** 教練自己填的前提與檢核（存在學員發展檔案裡） */
export interface Review {
  /** 場館有速度監控設備（智能槓鈴、測速裝置、影像辨識 App） */
  vbt: boolean;
  /** 專項運動員、技術練習量大（摔角、橄欖球、舉重…） */
  specialist: boolean;
  /** 有記錄碳水／熱量的習慣（進二退一的前提） */
  nutrition: boolean;
  focusMain: string;
  focusHold: string;
  fatigueNote: string;
  stopRule: string;
  confirmed: Partial<Record<CheckKey, boolean>>;
  /** 教練選定的工具 */
  chosen: StrategyKey | null;
}

export const EMPTY_REVIEW: Review = { vbt: false, specialist: false, nutrition: false, focusMain: "", focusHold: "", fatigueNote: "", stopRule: "", confirmed: {}, chosen: null };

export interface AdviceInput {
  stage: Stage | null;
  primaryGap: "technique" | "volume" | "intensity" | "recovery" | "speed" | null;
  cue: Partial<Record<Lift, "cognitive" | "cue" | "auto">>;
  /** 現在所在區塊；沒有路線圖＝null */
  blockKind: 1 | 2 | 3 | 4 | 5 | null;
  /** 路線圖裡區塊 2（高容量耐受）已標記完成 */
  volumeToleranceDone: boolean;
  rpe: RpeAccuracy[];
  review: Review;
}

export interface StrategyAdvice {
  key: StrategyKey;
  verdict: Verdict;
  /** 依據（白話） */
  reasons: string[];
  /** 派課前還要教練確認的前提 */
  prerequisite: string;
}

export interface CheckItem { key: CheckKey; label: string; state: "ok" | "todo" | "warn"; detail: string; manual: boolean }

export interface AdviceResult {
  checks: CheckItem[];
  confirmedCount: number;
  strategies: StrategyAdvice[];
  /** 全部策略共通的提醒（例如橋接中不排短週期） */
  notes: string[];
  rpe: { ok: boolean | null; text: string };
}

const GAP_TEXT = { technique: "技術", volume: "容量", intensity: "強度", recovery: "恢復", speed: "速度" } as const;

/** 近 4 週 RPE 準確度：各項平均差距都在 ±0.5 內＝穩（巨熊法的前提）。沒有足夠資料＝null。 */
export function rpeStable(rpe: RpeAccuracy[]): { ok: boolean | null; text: string } {
  if (!rpe.length) return { ok: null, text: "近 4 週資料不足，無法判斷 RPE 回報是否穩定" };
  const off = rpe.filter((r) => Math.abs(r.diff) > 0.5);
  if (!off.length) return { ok: true, text: "近 4 週各主項回報 RPE 與課表差距都在 0.5 內" };
  return { ok: false, text: `近 4 週 ${off.map((r) => `${r.lift === "squat" ? "蹲舉" : r.lift === "bench" ? "臥推" : "硬舉"}差 ${r.diff > 0 ? "+" : ""}${r.diff}`).join("、")}，RPE 回報還不穩` };
}

export function advise(x: AdviceInput): AdviceResult {
  const { stage, review: rv } = x;
  const rpe = rpeStable(x.rpe);
  const allAuto = (["squat", "bench", "deadlift"] as Lift[]).every((l) => x.cue[l] === "auto");
  const volumeReady = x.volumeToleranceDone || (stage !== null && stage >= 4);
  const newbie = stage !== null && stage <= 2;
  const mid = stage !== null && stage >= 3 && stage <= 5;
  const out: Record<StrategyKey, StrategyAdvice> = {} as never;
  const set = (key: StrategyKey, verdict: Verdict, reasons: string[], prerequisite: string) => { out[key] = { key, verdict, reasons, prerequisite }; };
  const noStage = "還沒做恢復力評估（訓練水平分階），先到下方「學員檔案」填寫";

  // AB 輪
  if (stage === null) set("ab", "check", [noStage], "熱量盈餘與技術框架同步建立");
  else if (stage === 1) set("ab", "best", ["萌新初階：用最少的決策把基礎力量與體格一次拉起來。"], "熱量盈餘與技術框架同步建立");
  else if (stage === 2) set("ab", "ok", ["萌新進階：AB 輪仍可用，但要看是不是還能每次都加重。"], "熱量盈餘與技術框架同步建立");
  else set("ab", "avoid", ["AB 輪是新手工具（前 3–6 個月）；已到中階，壓力恢復節奏不是每次都能加重。"], "熱量盈餘與技術框架同步建立");

  // 微週期遞進
  const microNote = rpe.ok === false ? [`推進準繩是 RPE，不是百分比；${rpe.text}。`] : ["推進準繩是 RPE，不是百分比。"];
  if (stage === null) set("micro", "check", [noStage], "學員能用 RPE 估計當天強度");
  else if (stage === 2) set("micro", "best", ["初階、正在學漸進超負荷：整合式微週期遞進最合適。", ...microNote], "學員能用 RPE 估計當天強度");
  else if (stage === 1 || mid) set("micro", rpe.ok === false ? "check" : "ok", ["整合式（練休練休練休休）推進較慢，適合穩住技術與累積漸進超負荷經驗。", ...microNote], "學員能用 RPE 估計當天強度");
  else set("micro", "ok", ["可用，但專項階段通常有更貼近專項的安排。", ...microNote], "學員能用 RPE 估計當天強度");

  // 德州
  if (stage === null) set("texas", "check", [noStage], "容量耐受已備，沒有容量儲備就硬上會失敗");
  else if (newbie) set("texas", "avoid", ["德州是中階訓練者突破力量穩態的工具，不適合還在初階的學員。"], "容量耐受已備");
  else if (!volumeReady) set("texas", "avoid", ["容量耐受還沒備好（區塊 2 未完成）：在沒有容量儲備時硬上任何短週期會失敗，先回區塊 2。"], "容量耐受已備");
  else set("texas", x.primaryGap === "intensity" || x.primaryGap === "volume" ? "best" : "ok", ["中階、容量耐受已備：把積累、轉化、實現壓進一個 7–8 天微週期，把容量轉成強度。", "專項運動員用德州時，先把專項訓練量算進恢復帳。"], "容量耐受已備");

  // 金字塔
  if (stage === null) set("pyramid", "check", [noStage], "已有中階基礎");
  else if (newbie) set("pyramid", "avoid", ["金字塔要先有 AB 輪與德州兩階段的基礎。"], "已有中階基礎");
  else set("pyramid", "ok", ["中階想用一季換一波進步；4–8 週疊量、約 2 週緩衝、3–5 週強度衝刺。", "不要把它當成長期唯一路線，放回長週期區塊裡用。"], "已有中階基礎");

  // 鐘擺
  if (rv.specialist) set("pendulum", "best", ["專項運動員技術練習量大：用鐘擺把力量守住，把恢復留給專項。"], "接受進步緩慢");
  else if (x.primaryGap && x.blockKind !== null && x.blockKind >= 2) set("pendulum", "ok", ["主項突破期時，次要項目可排單向鐘擺（先用 3–5 週拉到小峰值，下一個 3–7 週再拉下一個）。"], "接受進步緩慢");
  else set("pendulum", "ok", ["回答的是「怎麼用最低恢復成本守住一個項目」，不是「怎麼最快變強」。"], "接受進步緩慢");

  // 進二退一
  if (stage === null) set("twoone", "check", [noStage], "碳水與營養操作有記錄習慣");
  else if (!(stage >= 3 && stage <= 4)) set("twoone", "avoid", ["適用面窄：中階前期、懂營養操作的人才用。"], "碳水與營養操作有記錄習慣");
  else if (!rv.nutrition) set("twoone", "avoid", ["沒有碳水記錄基礎時不要用：前進週壓碳、緩衝週積極補碳是這個模型的一半。"], "碳水與營養操作有記錄習慣");
  else set("twoone", "ok", ["中階前期、有記錄習慣。前進週累積、緩衝週強度略降（容量 6–7 折）、突破週超高強度。", "前進週只有 2–3 週就累積不出足夠壓力的人不適合。"], "碳水與營養操作有記錄習慣");

  // 巨熊法
  const bearPre = "學員能用剩餘次數估計 RPE，並理解疲勞停止點";
  if (stage === null) set("bear", "check", [noStage], bearPre);
  else if (newbie) set("bear", "avoid", ["RPE 能力未建立前先不要用：巨熊法的前提知識要求是八種策略裡最高的。"], bearPre);
  else if (rpe.ok === false) set("bear", "avoid", [`RPE 能力未建立：${rpe.text}。先用微週期遞進把 RPE 回報練穩。`], bearPre);
  else if (rpe.ok === null) set("bear", "check", [rpe.text + "。要先確認學員懂 RPE 與疲勞停止點。"], bearPre);
  else set("bear", x.primaryGap === "volume" || x.primaryGap === "intensity" ? "best" : "ok", ["RPE 回報穩定：同一個重量錨定 RPE，到疲勞停止點就停，組數一週一週擴，擴到他自己的上限才換重量。", rpe.text + "。"], bearPre);

  // GTG
  const gtgPre = "每組不超過最大次數的一半，停點在執行前講清楚";
  if (x.blockKind !== null && x.blockKind !== 4 && x.blockKind !== 5) set("gtg", "avoid", [`GTG 只適用於區塊 4、5；現在在區塊 ${x.blockKind}。`], gtgPre);
  else if (x.blockKind === null) set("gtg", "check", ["還沒排路線圖：GTG 只適用於區塊 4（穩態推進）與區塊 5（波形疊量）。"], gtgPre);
  else if (rpe.ok !== true) set("gtg", "check", ["懂 RPE 與疲勞停止點才用；" + rpe.text + "。"], gtgPre);
  else set("gtg", x.primaryGap === "technique" ? "best" : "ok", ["神經易化：用同一個重量反覆高品質完成動作；強度 65–85%、不練力竭、組間歇 5–15 分鐘；一個中週期只攻 1–2 個主項。"], gtgPre);

  // 力速共軛
  const vbtPre = "技術框架穩定、廣義中階以上、場館有速度監控設備";
  const vbtWhy: string[] = [];
  if (!rv.vbt) vbtWhy.push("沒有速度監控設備：沒有速度數據就無法取得速度訓練參數，靠目測不算量化。");
  if (stage !== null && stage < 3) vbtWhy.push("速度訓練不是新手入門工具，要廣義中階以上。");
  if (!allAuto) vbtWhy.push("三大項還沒都到「自動實現」：速度訓練會放大動作問題，框架不穩先回基礎力量。");
  if (stage === null) set("vbt", "check", [noStage], vbtPre);
  else if (vbtWhy.length) set("vbt", "avoid", vbtWhy, vbtPre);
  else set("vbt", "ok", ["三個條件都到了：爆發日選「力爆」區間，不選「速爆」。"], vbtPre);

  // 全部策略共通：階段與區塊
  const notes: string[] = [];
  if (x.blockKind === 1) {
    notes.push("現在是橋接區塊：橋接不是訓練，不排短週期工具；等脫離橋接再選。");
    for (const k of STRATEGY_ORDER) if (out[k].verdict !== "avoid") out[k] = { ...out[k], verdict: "avoid", reasons: ["橋接區塊不排短週期工具。", ...out[k].reasons] };
  }
  if (x.blockKind === null) notes.push("還沒排長週期路線圖：短週期最適合放回長週期區塊裡當推進手段，建議先排路線圖。");
  if (x.primaryGap === null) notes.push("還沒定主要缺口：先判斷缺口，再選工具。");
  if (x.primaryGap && x.primaryGap !== "speed") notes.push(`目前主要缺口：${GAP_TEXT[x.primaryGap]}。策略要對準這個缺口。`);

  const rank: Record<Verdict, number> = { best: 0, ok: 1, check: 2, avoid: 3 };
  const strategies = STRATEGY_ORDER.map((k) => out[k]).sort((a, b) => rank[a.verdict] - rank[b.verdict] || STRATEGY_ORDER.indexOf(a.key) - STRATEGY_ORDER.indexOf(b.key));

  const top = strategies.find((s) => s.verdict === "best") ?? strategies.find((s) => s.verdict === "ok");
  const c = rv.confirmed;
  const checks: CheckItem[] = [
    { key: "gap", label: CHECK_LABEL.gap, manual: false, state: x.primaryGap ? "ok" : "todo", detail: x.primaryGap ? `主要缺口：${GAP_TEXT[x.primaryGap]}（取自發展檔案）` : "還沒在發展檔案設主要缺口" },
    { key: "premise", label: CHECK_LABEL.premise, manual: false, state: stage === null ? "todo" : top ? (top.verdict === "best" ? "ok" : "warn") : "warn", detail: stage === null ? noStage : top ? `${STRATEGIES[top.key].name}：${top.prerequisite}。${rpe.text}。` : "沒有合適的短週期工具：前提都還沒備齊，先補前提。" },
    { key: "focus", label: CHECK_LABEL.focus, manual: true, state: c.focus ? "ok" : "todo", detail: rv.focusMain || rv.focusHold ? `主攻：${rv.focusMain || "－"}｜維持：${rv.focusHold || "－"}` : "這週期主攻哪一到兩個項目，其他是維持還是緩攻？" },
    { key: "fatigue", label: CHECK_LABEL.fatigue, manual: true, state: c.fatigue ? "ok" : "todo", detail: rv.fatigueNote || "專項練習、軸向負荷與神經疲勞有沒有跟槓鈴量一起算？" },
    { key: "stop", label: CHECK_LABEL.stop, manual: true, state: c.stop ? "ok" : "todo", detail: rv.stopRule || "RPE 上限、疲勞停止點、GTG 的半次數規則，執行前先講清楚" },
  ];
  const confirmedCount = checks.filter((k) => k.state === "ok").length;
  return { checks, confirmedCount, strategies, notes, rpe };
}

const text = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
const KEYS = new Set<string>(STRATEGY_ORDER);

export function parseReview(raw: unknown): Review {
  const o = (raw ?? {}) as Record<string, unknown>;
  const cf = (o.confirmed ?? {}) as Record<string, unknown>;
  const confirmed: Review["confirmed"] = {};
  for (const k of ["focus", "fatigue", "stop"] as CheckKey[]) if (cf[k] === true) confirmed[k] = true;
  return {
    vbt: o.vbt === true,
    specialist: o.specialist === true,
    nutrition: o.nutrition === true,
    focusMain: text(o.focusMain, 100),
    focusHold: text(o.focusHold, 100),
    fatigueNote: text(o.fatigueNote, 300),
    stopRule: text(o.stopRule, 300),
    confirmed,
    chosen: typeof o.chosen === "string" && KEYS.has(o.chosen) ? (o.chosen as StrategyKey) : null,
  };
}
