import { timingSafeEqual } from "node:crypto";

export function normalizeEmails(list: Iterable<string>): string[] {
  return [...list].map((e) => e.trim().toLowerCase()).filter(Boolean);
}

export function envAllowlist(): string[] {
  return normalizeEmails((process.env.STUDENT_EMAIL_ALLOWLIST ?? "").split(","));
}

/**
 * 教練 Email 允許名單。未設定就是空的（fail closed）。
 * 公開的 `/api/auth/register` 不會讀這份名單，也不會建立教練帳號。
 * 新教練只由 King 核准後，用這份環境變數或直接寫入資料庫。
 */
export function coachEmailAllowlist(): string[] {
  return normalizeEmails((process.env.COACH_EMAIL_ALLOWLIST ?? "").split(","));
}

export function isCoachEmailAllowed(email: string): boolean {
  const target = email.trim().toLowerCase();
  if (!target) return false;
  return coachEmailAllowlist().includes(target);
}

/** "closed" = 未設定邀請碼（fail closed）；"invalid" = 邀請碼錯誤。 */
export function checkInviteCode(input: unknown): "ok" | "closed" | "invalid" {
  const expected = (process.env.STUDENT_INVITE_CODE ?? "").trim();
  if (!expected) return "closed";
  const given = typeof input === "string" ? input.trim() : "";
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b) ? "ok" : "invalid";
}

export function isEmailAllowed(email: string, dbList?: string[]): boolean {
  const target = email.trim().toLowerCase();
  return [...envAllowlist(), ...normalizeEmails(dbList ?? [])].includes(target);
}
