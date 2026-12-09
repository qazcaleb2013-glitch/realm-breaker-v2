import { describe, expect, it } from "vitest";
import { openText, sealText } from "@/lib/secret-box";

describe("secret-box", () => {
  it("加密後能還原，且密文不含明文", () => {
    const s = sealText("abc123密碼", "k");
    expect(s).not.toContain("abc123");
    expect(openText(s, "k")).toBe("abc123密碼");
  });
  it("金鑰不對或被改過就讀不出來", () => {
    const s = sealText("abc123", "k");
    expect(openText(s, "other")).toBeNull();
    expect(openText(s.slice(0, -2) + "xx", "k")).toBeNull();
    expect(openText("garbage", "k")).toBeNull();
  });
});
