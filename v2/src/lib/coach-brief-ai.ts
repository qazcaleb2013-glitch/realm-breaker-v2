import Anthropic from "@anthropic-ai/sdk";
import { noDashes, numbersIn, onlyAllowedNumbers } from "@/lib/ai-text";
import type { StudentBrief } from "@/lib/coach-brief";
import { geminiEnabled, geminiJson } from "@/lib/gemini";

const SYSTEM = `你是一位世界級力量訓練教練的助理。教練會給你每位學員本週的數據摘要（事實與規則算出的建議）。
請為每位學員寫 2–3 句繁體中文白話摘要給教練看：先說狀態，再說最值得做的一件事。
只能使用提供的數據，不可以編造數字；建議要保守，並保留「由教練決定」的語氣。
輸出 JSON：{"items":[{"studentId":"...","text":"..."}]}，不要其他文字。`;

/** 一天只改寫一次（同一份資料），避免重複花費。 */
const cache = new Map<string, Record<string, string>>();

/**
 * Gemini 版：免費層的資料可能被 Google 使用，所以姓名、ID 換成代號，比賽名稱也拿掉。
 * 文字裡有摘要以外的數字就不採用那一位的。
 */
export function geminiBriefInput(briefs: StudentBrief[]) {
  const names = briefs.map((b) => b.name).filter(Boolean).sort((a, b) => b.length - a.length);
  const scrub = (text: string) => names.reduce((t, n) => t.split(n).join("學員"), text.replace(/距離 .+? 還有/g, "距離比賽還有"));
  return briefs.map((b, i) => ({
    studentId: `學員${i + 1}`, headline: scrub(b.headline), facts: b.facts.map(scrub),
    suggestions: b.suggestions.map((s) => ({ text: scrub(s.text), because: scrub(s.because), confidence: s.confidence })),
  }));
}

const geminiCache = new Map<string, { texts: Record<string, string>; at: number }>();

async function withGeminiText(briefs: StudentBrief[], day: string): Promise<{ briefs: StudentBrief[]; ai: boolean }> {
  const input = geminiBriefInput(briefs);
  const key = `${day}:${JSON.stringify([briefs.map((b) => b.studentId), input])}`;
  let hit = geminiCache.get(key);
  // 失敗的結果只記兩分鐘
  if (!hit || (!Object.keys(hit.texts).length && Date.now() - hit.at > 120_000)) {
    const parsed = (await geminiJson(SYSTEM, input)) as { items?: { studentId?: unknown; text?: unknown }[] } | null;
    const texts: Record<string, string> = {};
    for (const it of Array.isArray(parsed?.items) ? parsed.items : []) {
      const i = input.findIndex((x) => x.studentId === it?.studentId);
      if (i < 0 || typeof it.text !== "string" || it.text.length > 600) continue;
      const own = numbersIn(JSON.stringify({ ...input[i], studentId: "" }));
      if (onlyAllowedNumbers(it.text, own)) texts[briefs[i].studentId] = noDashes(it.text);
    }
    geminiCache.clear();
    geminiCache.set(key, (hit = { texts, at: Date.now() }));
  }
  const { texts } = hit;
  return { briefs: briefs.map((b) => (texts[b.studentId] ? { ...b, aiText: texts[b.studentId] } : b)), ai: Object.keys(texts).length > 0 };
}

/**
 * 有設定 ANTHROPIC_API_KEY 用 Claude 改寫；沒有但有 GEMINI_API_KEY 用 Gemini。
 * 都沒設定或失敗就回傳原本的規則版（不影響功能）。
 */
export async function withAiText(briefs: StudentBrief[], day: string): Promise<{ briefs: StudentBrief[]; ai: boolean }> {
  if (!briefs.length) return { briefs, ai: false };
  if (!process.env.ANTHROPIC_API_KEY) return geminiEnabled() ? withGeminiText(briefs, day) : { briefs, ai: false };
  const input = briefs.map(({ studentId, name, headline, facts, suggestions }) => ({ studentId, name, headline, facts, suggestions }));
  const key = `${day}:${JSON.stringify(input)}`;
  let texts = cache.get(key);
  if (!texts) {
    try {
      const client = new Anthropic();
      const res = await client.beta.messages.create({
        model: "claude-opus-5-5",
        max_tokens: 8000,
        output_config: { effort: "low" },
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        system: SYSTEM,
        messages: [{ role: "user", content: JSON.stringify(input) }],
      });
      if (res.stop_reason === "refusal") return { briefs, ai: false };
      const raw = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
      const json = raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1);
      const parsed = JSON.parse(json) as { items?: { studentId?: unknown; text?: unknown }[] };
      texts = {};
      for (const it of parsed.items ?? []) if (typeof it.studentId === "string" && typeof it.text === "string") texts[it.studentId] = it.text.slice(0, 600);
      cache.clear();
      cache.set(key, texts);
    } catch (e) {
      if (e instanceof Anthropic.APIError) console.error("coach brief AI", e.status, e.message);
      else console.error("coach brief AI", e);
      return { briefs, ai: false };
    }
  }
  return { briefs: briefs.map((b) => (texts![b.studentId] ? { ...b, aiText: texts![b.studentId] } : b)), ai: true };
}
