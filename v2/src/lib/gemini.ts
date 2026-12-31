/**
 * Gemini API（Google AI Studio 免費層）的最小呼叫器：只用 fetch，不裝 SDK。
 * 免費層的資料可能被 Google 使用：呼叫端要自己先把姓名、ID、備註拿掉。
 * 任何失敗（沒金鑰、逾時、429、格式不對）都回傳 null，呼叫端退回規則版。
 */
export const DEFAULT_GEMINI_MODEL = "gemini-4-hydrogen";
export const DEFAULT_GEMINI_TIMEOUT_MS = 45_000;
/** 被限流後暫停呼叫多久 */
const COOLDOWN_MS = 60_000;
let blockedUntil = 0;

export function geminiTimeoutMs(): number {
  const raw = process.env.GEMINI_TIMEOUT_MS?.trim();
  if (!raw) return DEFAULT_GEMINI_TIMEOUT_MS;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : DEFAULT_GEMINI_TIMEOUT_MS;
}

export const geminiEnabled = () => !!process.env.GEMINI_API_KEY;
export const geminiReady = () => !!process.env.GEMINI_API_KEY && Date.now() >= blockedUntil;
export const resetGeminiCooldown = () => { blockedUntil = 0; };

export async function geminiJson(system: string, input: unknown): Promise<unknown | null> {
  const key = process.env.GEMINI_API_KEY;
  if (!key || Date.now() < blockedUntil) return null;
  const model = process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL;
  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: [{ text: JSON.stringify(input) }] }],
        generationConfig: { responseMimeType: "application/json" },
      }),
      signal: AbortSignal.timeout(geminiTimeoutMs()),
    });
    if (!res.ok) {
      if (res.status === 429) blockedUntil = Date.now() + COOLDOWN_MS;
      console.error("gemini", res.status);
      return null;
    }
    const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[] };
    const text = (data.candidates?.[0]?.content?.parts ?? []).filter((p) => !p.thought).map((p) => p.text ?? "").join("");
    return text ? (JSON.parse(text) as unknown) : null;
  } catch (e) {
    console.error("gemini", e instanceof Error ? e.name : "error");
    return null;
  }
}
