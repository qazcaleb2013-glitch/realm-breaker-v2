import { afterEach, describe, expect, it } from "vitest";
import { checkInviteCode, isCoachEmailAllowed, isEmailAllowed } from "./registration";

afterEach(() => {
  delete process.env.STUDENT_INVITE_CODE;
  delete process.env.STUDENT_EMAIL_ALLOWLIST;
  delete process.env.COACH_EMAIL_ALLOWLIST;
});

describe("registration gate", () => {
  it("fails closed when invite code unset", () => {
    expect(checkInviteCode("anything")).toBe("closed");
  });
  it("checks invite code with trim", () => {
    process.env.STUDENT_INVITE_CODE = " abc ";
    expect(checkInviteCode("abc ")).toBe("ok");
    expect(checkInviteCode("abd")).toBe("invalid");
    expect(checkInviteCode(undefined)).toBe("invalid");
  });
  it("merges env and db allowlists, normalized", () => {
    process.env.STUDENT_EMAIL_ALLOWLIST = " A@x.com, b@x.com ";
    expect(isEmailAllowed("a@X.com")).toBe(true);
    expect(isEmailAllowed("c@x.com")).toBe(false);
    expect(isEmailAllowed("c@x.com", [" C@x.com"])).toBe(true);
  });
  it("keeps the coach allowlist fail-closed until ops sets it", () => {
    expect(isCoachEmailAllowed("coach@example.com")).toBe(false);
    expect(isCoachEmailAllowed("")).toBe(false);
    process.env.COACH_EMAIL_ALLOWLIST = " King@example.com ";
    expect(isCoachEmailAllowed("king@example.com")).toBe(true);
    expect(isCoachEmailAllowed("other@example.com")).toBe(false);
  });
});
