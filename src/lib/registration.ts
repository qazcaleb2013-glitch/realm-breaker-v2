import { timingSafeEqual } from "node:crypto";

export function normalizeEmails(list: Iterable<string>): string[] {
  return [...list].map((e) => e.trim().toLowerCase()).filter(Boolean);
}

export function envAllowlist(): string[] {
  return normalizeEmails((process.env.STUDENT_EMAIL_ALLOWLIST ?? "").split(","));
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
