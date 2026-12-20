import { describe, expect, it } from "vitest";
import { rpeHint } from "./rpe-definitions";

describe("rpeHint", () => {
  it("整數給 RB RTS 量表原文", () => {
    const hint = rpeHint(8)!;
    expect(hint.title).toBe("RPE 8");
    expect(hint.lines[0]).toBe("向心階段已無法主動加速，仍保留約 2 至 4 次");
    expect(rpeHint(4)!.lines[0]).toBe("幾乎沒有壓力，次數可做很多，但仍可能造成延遲性痠痛");
  });
  it("半格給兩邊的定義", () => {
    const hint = rpeHint(6.5)!;
    expect(hint.title).toContain("介於 6 與 7");
    expect(hint.lines).toHaveLength(2);
  });
  it("沒有定義的值回 null", () => {
    expect(rpeHint(3)).toBeNull();
    expect(rpeHint(10.5)).toBeNull();
    expect(rpeHint(NaN)).toBeNull();
  });
});
