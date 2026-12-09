import { describe, expect, it } from "vitest";
import { rpeHint } from "./rpe-definitions";

describe("rpeHint", () => {
  it("整數給單一定義，8 要寫無法加速、還能 2–4 下", () => {
    const hint = rpeHint(8)!;
    expect(hint.title).toBe("RPE 8");
    expect(hint.lines[0]).toContain("無法再拉升速度");
    expect(hint.lines[0]).toContain("2–4");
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
