import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";

/**
 * 常數時間比對字串：先各自取 SHA-256 固定 32-byte 雜湊做 timingSafeEqual，再確認原始 byte 長度一致，
 * 避免因長度不同提早拋錯或洩漏長度時序資訊。
 */
export function constantTimeTokenEquals(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  const hashEqual = timingSafeEqual(ha, hb);
  return hashEqual && a.length === b.length;
}

export function verifyBearerHeader(
  authHeader: string | null | undefined,
  expectedToken: string,
): boolean {
  if (!authHeader || !expectedToken) return false;
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  if (!match) return false;
  const token = match[1].trim();
  if (!token) return false;
  return constantTimeTokenEquals(token, expectedToken);
}

/**
 * 驗證 Agent API 的 `Authorization: Bearer <RB_AGENT_TOKEN>`：
 * - 環境變數 `RB_AGENT_TOKEN` 未設定或空白：回傳 503
 * - Header 缺漏、格式不符或 Token 不一致：回傳 401
 */
export function requireAgentAuth(
  req: Request,
  tokenOverride?: string,
): { ok: true } | { error: NextResponse } {
  const expected = (tokenOverride ?? process.env.RB_AGENT_TOKEN ?? "").trim();
  if (!expected) {
    return {
      error: NextResponse.json(
        { error: "Agent authentication is not configured" },
        { status: 503 },
      ),
    };
  }
  const authHeader = req.headers.get("authorization");
  if (!verifyBearerHeader(authHeader, expected)) {
    return {
      error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }
  return { ok: true };
}
