import { describe, expect, it } from "vitest";
import { e1rm, liftOf } from "./analytics";

describe("liftOf", () => {
  it("只認三大項本體", () => {
    expect(liftOf("背蹲")).toBe("squat");
    expect(liftOf("槓鈴臥推")).toBe("bench");
    expect(liftOf("硬舉")).toBe("deadlift");
    expect(liftOf("羅馬尼亞硬舉")).toBeNull();
    expect(liftOf("腿推")).toBeNull();
    expect(liftOf("前蹲")).toBeNull();
    expect(liftOf("引體向上")).toBeNull();
  });
});

describe("e1rm", () => {
  it("1 下 @10 就是該重量", () => expect(e1rm(180, 1, 10)).toBe(180));
  it("100×5 @8 = 100×(1+7/30)", () => expect(e1rm(100, 5, 8)).toBe(123.3));
  it("超過 12 次不估", () => expect(e1rm(60, 13, 8)).toBeNull());
  it("重量 0 不估", () => expect(e1rm(0, 5, 8)).toBeNull());
});
