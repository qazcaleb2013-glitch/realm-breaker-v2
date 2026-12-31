import { noDashes, numbersIn, numbersWithUnit, onlyAllowedNumbers, type UnitRule } from "@/lib/ai-text";
import type { AdjustOption, DynamicPlan } from "@/lib/dynamic-adjust";
import { geminiEnabled, geminiJson, geminiReady } from "@/lib/gemini";

/**
 * 選用的 AI 說明層。規則引擎才是依據：AI 只能在規則給的選項裡挑一個、用 2–3 句話解釋。
 * 驗證沒過就整份丟掉。送出去的資料只有代號（學員A、動作1）與規則算出的數字和理由，沒有姓名、ID、備註。
 */

export interface AiAdvice {
  explanation: string;
  /** prescriptionId → AI 挑的選項 */
  choices: Record<string, AdjustOption["id"]>;
}

const SYSTEM = `你是力量訓練教練的助理。輸入是規則引擎算好的今日調整建議。
請做兩件事：1. 為每個動作從它的 options 裡挑一個 id。2. 用 2 到 3 句繁體中文（台灣用語）說明今天為什麼這樣調整。
只能使用輸入裡出現的數字，不可以自己計算或編造任何重量、百分比、組數。不要用破折號。保留「最後由教練決定」的語氣。
只輸出 JSON：{"explanation":"…","choices":[{"code":"動作1","optionId":"…"}]}`;

export function aiPayload(plan: DynamicPlan) {
  const codes = new Map(plan.items.map((i, n) => [`動作${n + 1}`, i]));
  const input = {
    student: "學員A",
    condition: plan.condition ? { score: plan.condition.score, level: plan.condition.level } : null,
    reasons: plan.reasons,
    confidence: plan.confidence,
    items: [...codes].map(([code, i]) => ({
      code, type: i.isMain ? "主項" : "輔助", appliesTo: i.appliesTo, original: i.original, baseKg: i.baseKg,
      changePct: i.changePct, recommended: i.suggested.id, reasons: i.reasons,
      options: i.options.map(({ id, label, loadKg, sets, reps, targetRpe }) => ({ id, label, loadKg, sets, reps, targetRpe })),
    })),
  };
  return { input, codes };
}

/** 公斤、百分比、組數各自只能引用同一類的數字（次數 5 不能被寫成「降 5 公斤」）。 */
function unitRules(plan: DynamicPlan): UnitRule[] {
  const reasons = [...plan.reasons, ...plan.items.flatMap((i) => i.reasons)].join("\n");
  const kg = plan.items.flatMap((i) => [i.baseKg, i.original.loadKg, ...i.options.map((o) => o.loadKg)]).filter((n): n is number => n !== null);
  const sets = plan.items.flatMap((i) => [i.original.sets, ...i.options.map((o) => o.sets), ...i.options.map((o) => i.original.sets - o.sets)]);
  return [
    { unit: "公斤|kg", allowed: new Set([...kg, ...numbersWithUnit(reasons, "公斤|kg")]) },
    { unit: "%|趴", allowed: new Set([...plan.items.map((i) => Math.abs(i.changePct)), ...numbersWithUnit(reasons, "%")]) },
    { unit: "組", allowed: new Set(sets) },
  ];
}

export function validateAdvice(raw: unknown, plan: DynamicPlan): AiAdvice | null {
  if (!raw || typeof raw !== "object") return null;
  const { explanation, choices } = raw as { explanation?: unknown; choices?: unknown };
  if (typeof explanation !== "string" || !Array.isArray(choices)) return null;
  const { input, codes } = aiPayload(plan);
  const picked: AiAdvice["choices"] = {};
  for (const c of choices as { code?: unknown; optionId?: unknown }[]) {
    const item = typeof c?.code === "string" ? codes.get(c.code) : undefined;
    const option = item?.options.find((o) => o.id === c.optionId);
    if (!item || !option) return null;
    picked[item.prescriptionId] = option.id;
  }
  const text = explanation.trim();
  // 代號裡的數字（動作1）不算；先拿掉再檢查
  const bare = text.replace(/動作\s*\d+/g, "").replace(/學員\s*A/g, "");
  if (!text || text.length > 300 || !/[\u4e00-\u9fff]/.test(text)) return null;
  // 允許的數字：送出去的資料（不含代號本身）
  const allowed = numbersIn(JSON.stringify(input).replace(/動作\d+/g, ""));
  if (!onlyAllowedNumbers(bare, allowed, unitRules(plan))) return null;
  // 代號換回真正的動作名稱（只在本機做）
  if ([...text.matchAll(/動作\s*(\d+)/g)].some((m) => !codes.has(`動作${m[1]}`))) return null;
  const named = text.replace(/動作\s*(\d+)/g, (m, n) => codes.get(`動作${n}`)?.exercise ?? m).replace(/學員\s*A/g, "你");
  return { explanation: noDashes(named), choices: picked };
}

/** 每位學員每天留一份；資料沒變不重打，失敗也先記著，避免撞免費層的每分鐘上限。 */
const cache = new Map<string, { hash: string; advice: AiAdvice | null; at: number }>();
const inflight = new Map<string, Promise<AiAdvice | null>>();
const latestHash = new Map<string, string>();
const RETRY_MS = 2 * 60_000;
export const resetAdviceCache = () => { cache.clear(); inflight.clear(); latestHash.clear(); };

const planHash = (plan: DynamicPlan) => JSON.stringify([plan.items.map((i) => i.prescriptionId), aiPayload(plan).input]);

/** 不呼叫外部 API：回傳目前已快取的 AI 說明，以及前端是否值得另外發請求載入 AI 說明。 */
export function peekAdvice(studentId: string, plan: DynamicPlan | null): { ai: AiAdvice | null; aiPending: boolean } {
  if (!plan || plan.status === "none" || !plan.items.length) return { ai: null, aiPending: false };
  const hash = planHash(plan);
  const hit = cache.get(`${studentId}:${plan.date}`);
  if (hit && hit.hash === hash) {
    if (hit.advice) return { ai: hit.advice, aiPending: false };
    if (Date.now() - hit.at < RETRY_MS) return { ai: null, aiPending: false };
  }
  return { ai: null, aiPending: geminiReady() };
}

export async function adviseWithAi(studentId: string, plan: DynamicPlan): Promise<AiAdvice | null> {
  if (!geminiEnabled() || plan.status === "none" || !plan.items.length) return null;
  const hash = planHash(plan);
  const key = `${studentId}:${plan.date}`;
  const hit = cache.get(key);
  if (hit && hit.hash === hash && (hit.advice || Date.now() - hit.at < RETRY_MS)) return hit.advice;
  const flightKey = `${key}:${hash}`;
  const running = inflight.get(flightKey);
  if (running) return running;
  latestHash.set(key, hash);
  const task = (async () => {
    try {
      const advice = validateAdvice(await geminiJson(SYSTEM, aiPayload(plan).input), plan);
      for (const k of cache.keys()) if (!k.endsWith(`:${plan.date}`)) cache.delete(k);
      for (const k of latestHash.keys()) if (!k.endsWith(`:${plan.date}`)) latestHash.delete(k);
      if (!latestHash.has(key) || latestHash.get(key) === hash) {
        cache.set(key, { hash, advice, at: Date.now() });
      }
      return advice;
    } finally {
      inflight.delete(flightKey);
    }
  })();
  inflight.set(flightKey, task);
  return task;
}
