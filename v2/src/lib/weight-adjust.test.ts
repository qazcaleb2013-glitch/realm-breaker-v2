import { describe, expect, it } from "vitest";
import { adjustRange, round25 } from "@/lib/weight-adjust";

describe("adjustRange", () => {
  it("加公斤、加百分比，對齊 2.5 kg", () => {
    expect(adjustRange(150, 160, { kind: "kg", value: 2.5 })).toEqual({ min: 152.5, max: 162.5 });
    expect(adjustRange(80, 90, { kind: "pct", value: 2.5 })).toEqual({ min: 82.5, max: 92.5 });
    expect(adjustRange(100, 105, { kind: "pct", value: -5 })).toEqual({ min: 95, max: 100 });
  });
  it("不會變負數、上限不低於下限", () => {
    expect(adjustRange(0, 2.5, { kind: "kg", value: -5 })).toEqual({ min: 0, max: 0 });
    expect(round25(101.2)).toBe(100);
  });
});
