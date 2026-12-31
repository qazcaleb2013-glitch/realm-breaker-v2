import type { DynamicPlan } from "@/lib/dynamic-adjust";
import type { AiAdvice } from "@/lib/dynamic-adjust-ai";

/** 失敗後在前端暫停重試多久，避免慢模型失敗時元件重繪或切換分頁連續重打。 */
export const AI_CLIENT_RETRY_MS = 2 * 60_000;
/** 前端等待 AI 端點的上限（略大於伺服器 maxDuration，避免請求永遠掛著）。 */
const AI_CLIENT_TIMEOUT_MS = 65_000;

interface CacheEntry {
  ai: AiAdvice | null;
  at: number;
}

const memory = new Map<string, CacheEntry>();
const inflight = new Map<string, Promise<AiAdvice | null>>();

export function resetClientAiCache() {
  memory.clear();
  inflight.clear();
}

/** 用規則計畫內容產生穩定的快取鍵；計畫有變（例如新記一組 RPE）才會重抓。 */
export function planAiKey(scope: string, plan: DynamicPlan | null | undefined): string | null {
  if (!plan || plan.status === "none" || !plan.items.length) return null;
  return JSON.stringify([
    scope,
    plan.dayId,
    plan.date,
    plan.status,
    plan.condition?.score ?? null,
    plan.confidence,
    plan.reasons,
    plan.items.map((i) => [
      i.prescriptionId,
      i.appliesTo,
      i.baseKg,
      i.changePct,
      i.suggested.id,
      i.reasons,
      i.options.map((o) => [o.id, o.loadKg, o.sets, o.reps, o.targetRpe]),
    ]),
  ]);
}

export function rememberClientAi(cacheKey: string, ai: AiAdvice) {
  memory.set(cacheKey, { ai, at: Date.now() });
}

/** 同步檢查前端快取：hit=true 代表已有結果（或剛失敗還在冷卻期），不用再發請求。 */
export function peekClientAi(cacheKey: string | null): { hit: boolean; ai: AiAdvice | null } {
  if (!cacheKey) return { hit: true, ai: null };
  const entry = memory.get(cacheKey);
  if (!entry) return { hit: false, ai: null };
  if (entry.ai || Date.now() - entry.at < AI_CLIENT_RETRY_MS) {
    return { hit: true, ai: entry.ai };
  }
  return { hit: false, ai: null };
}

/**
 * 背景載入 AI 說明。任何錯誤、逾時、非 200 都吞掉並回傳 null，絕不影響規則卡，
 * 且失敗後在冷卻期內不會在緊密迴圈中重試。
 */
export function loadAdjustAi(url: string, cacheKey: string): Promise<AiAdvice | null> {
  const cached = peekClientAi(cacheKey);
  if (cached.hit) return Promise.resolve(cached.ai);
  if (typeof navigator !== "undefined" && navigator.onLine === false) return Promise.resolve(null);
  const existing = inflight.get(cacheKey);
  if (existing) return existing;
  const task = (async (): Promise<AiAdvice | null> => {
    try {
      const res = await fetch(url, {
        method: "GET",
        cache: "no-store",
        signal: AbortSignal.timeout(AI_CLIENT_TIMEOUT_MS),
      });
      if (!res.ok) {
        memory.set(cacheKey, { ai: null, at: Date.now() });
        return null;
      }
      const data = (await res.json().catch(() => null)) as { ai?: AiAdvice | null } | null;
      const ai = data?.ai && typeof data.ai.explanation === "string" && data.ai.choices && typeof data.ai.choices === "object"
        ? data.ai
        : null;
      memory.set(cacheKey, { ai, at: Date.now() });
      return ai;
    } catch {
      memory.set(cacheKey, { ai: null, at: Date.now() });
      return null;
    } finally {
      inflight.delete(cacheKey);
    }
  })();
  inflight.set(cacheKey, task);
  return task;
}
