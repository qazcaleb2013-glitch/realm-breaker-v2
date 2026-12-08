import { describe, expect, it } from "vitest";
import { makeToken, readToken } from "./auth";

describe("session token", () => {
  const now = Date.UTC(2026, 0, 1);
  it("簽出來的 token 讀得回 userId", () => {
    expect(readToken(makeToken("user-1", now), now + 1000)).toBe("user-1");
  });
  it("竄改 userId 會失敗", () => {
    const [, exp, sig] = makeToken("user-1", now).split(".");
    expect(readToken(`user-2.${exp}.${sig}`, now)).toBeNull();
  });
  it("過期失敗", () => {
    expect(readToken(makeToken("user-1", now), now + 31 * 24 * 3600 * 1000)).toBeNull();
    expect(readToken(makeToken("user-1", now), now + 29 * 24 * 3600 * 1000)).toBe("user-1");
    expect(readToken(makeToken("user-1", now, 12 * 3600), now + 13 * 3600 * 1000)).toBeNull();
  });
  it("亂字串失敗", () => expect(readToken("abc", now)).toBeNull());
});
