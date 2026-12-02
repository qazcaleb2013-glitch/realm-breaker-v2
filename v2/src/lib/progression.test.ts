import { describe, expect, it } from "vitest";
import { DEFAULT_PROGRESSION as P, isDeloadWeek, progressLoad, progressSets, stepFor } from "./progression";

describe("progressLoad", () => {
  it("主項每週加重，以第 1 週為基準", () => {
    expect(progressLoad(100, 1, 2.5, P)).toBe(100);
    expect(progressLoad(100, 2, 2.5, P)).toBe(102.5);
    expect(progressLoad(100, 3, 2.5, P)).toBe(105);
  });
  it("每 4 週減載（第 4、8、12 週）為九折", () => {
    expect(isDeloadWeek(4, P)).toBe(true);
    expect(isDeloadWeek(3, P)).toBe(false);
    expect(progressLoad(100, 4, 2.5, P)).toBe(107.5 * 0.9 - (107.5 * 0.9) % 1.25);
  });
  it("減載比例 0 表示不減載", () => {
    expect(isDeloadWeek(4, { ...P, deloadEvery: 0 })).toBe(false);
  });
  it("結果一律四捨五入到 1.25 kg", () => {
    expect(progressLoad(81, 2, 1.25, P) % 1.25).toBe(0);
  });
});

describe("stepFor", () => {
  it("蹲、臥、硬用各自的加重；輔助與變化式不加重", () => {
    expect(stepFor("背蹲", true, P)).toBe(2.5);
    expect(stepFor("槓鈴臥推", true, P)).toBe(1.25);
    expect(stepFor("硬舉", true, P)).toBe(2.5);
    expect(stepFor("腿推", false, P)).toBe(0);
    expect(stepFor("羅馬尼亞硬舉", true, P)).toBe(0);
  });
});

describe("progressSets", () => {
  it("輔助項從設定的週數起多 1 組；主項不加", () => {
    expect(progressSets(3, 4, false, P)).toBe(3);
    expect(progressSets(3, 5, false, P)).toBe(4);
    expect(progressSets(4, 5, true, P)).toBe(4);
    expect(progressSets(3, 9, false, { ...P, accessoryExtraSetFromWeek: 0 })).toBe(3);
  });
});
