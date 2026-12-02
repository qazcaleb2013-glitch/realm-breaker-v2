import { describe, expect, it } from "vitest";
import { DEFAULT_PROGRESSION as P, normalizeProgression, stepRangeFor, suggestedRange } from "./progression";

describe("suggestedRange（百分比）", () => {
  it("上週重量 ×（1 + %），四捨五入到 1.25 kg", () => {
    expect(suggestedRange(100, [0, 2.5])).toEqual({ min: 100, max: 102.5 });
    expect(suggestedRange(200, [0, 2.5])).toEqual({ min: 200, max: 205 });
    expect(suggestedRange(60, [0, 2.5])).toEqual({ min: 60, max: 61.25 });
  });
  it("同樣的百分比，重量越大加得越多", () => {
    expect(suggestedRange(60, [2, 2]).max - 60).toBeLessThan(suggestedRange(200, [2, 2]).max - 200);
  });
  it("大幅度（30%）與減載（負數）都可以", () => {
    expect(suggestedRange(100, [0, 30])).toEqual({ min: 100, max: 130 });
    expect(suggestedRange(100, [-10, -10])).toEqual({ min: 90, max: 90 });
  });
});

describe("stepRangeFor", () => {
  it("蹲、臥、硬各用自己的區間；輔助與變化式沒有", () => {
    expect(stepRangeFor("背蹲", true, P)).toEqual([0, 2.5]);
    expect(stepRangeFor("腿推", false, P)).toBeNull();
    expect(stepRangeFor("羅馬尼亞硬舉", true, P)).toBeNull();
  });
});

describe("normalizeProgression", () => {
  it("新格式照用", () => {
    const x = { stepRangePct: { squat: [1, 5], bench: [0, 2], deadlift: [2.5, 30] } };
    expect(normalizeProgression(x)).toEqual(x);
  });
  it("舊的 kg 格式或壞資料退回預設", () => {
    expect(normalizeProgression({ stepRangeKg: { squat: [0, 2.5], bench: [0, 1], deadlift: [0, 2.5] } })).toEqual(P);
    expect(normalizeProgression(undefined)).toEqual(P);
    expect(normalizeProgression({ stepRangePct: { squat: [5, 1], bench: [0, 1], deadlift: [0, 1] } })).toEqual(P);
  });
});
