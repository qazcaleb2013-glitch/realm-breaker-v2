import { describe, expect, it } from "vitest";
import { guessTier, tierFromFill, tierOf } from "@/lib/exercise-tier";

describe("tierFromFill", () => {
  it("試算表三種底色", () => {
    expect(tierFromFill({ red: 0.85, green: 0.92, blue: 0.97 })).toBe(1); // 淡藍
    expect(tierFromFill({ red: 0.85, green: 0.93, blue: 0.83 })).toBe(2); // 淡綠
    expect(tierFromFill({ red: 0.99, green: 0.9, blue: 0.8 })).toBe(3); // 淡橘
  });
  it("白色、灰色、沒塗色不判斷", () => {
    expect(tierFromFill({ red: 1, green: 1, blue: 1 })).toBeNull();
    expect(tierFromFill({ red: 0.8, green: 0.8, blue: 0.8 })).toBeNull();
    expect(tierFromFill(undefined)).toBeNull();
    expect(tierFromFill({})).toBeNull();
  });
});

describe("guessTier / tierOf", () => {
  it("名稱推測", () => {
    expect(guessTier("Cable臂屈伸", false)).toBe(3);
    expect(guessTier("啞鈴平板臥推", false)).toBe(2);
    expect(guessTier("賽推 單次", true)).toBe(1);
  });
  it("tier 欄位優先", () => {
    expect(tierOf({ exercise: "DIP", tier: 3, isMainLift: false })).toBe(3);
    expect(tierOf({ exercise: "DIP", isMainLift: false })).toBe(2);
  });
});
