import { describe, expect, it } from "vitest";
import { DEFAULT_PROGRESSION as P, normalizeProgression, stepRangeFor, suggestedRange } from "./progression";

describe("suggestedRange", () => {
  it("上週重量 + 區間，四捨五入到 1.25 kg", () => {
    expect(suggestedRange(105, [0, 2.5])).toEqual({ min: 105, max: 107.5 });
    expect(suggestedRange(80, [1.25, 2.5])).toEqual({ min: 81.25, max: 82.5 });
    expect(suggestedRange(100, [1, 3])).toEqual({ min: 101.25, max: 102.5 });
  });
});

describe("stepRangeFor", () => {
  it("蹲、臥、硬各用自己的區間；輔助與變化式沒有", () => {
    expect(stepRangeFor("背蹲", true, P)).toEqual([0, 2.5]);
    expect(stepRangeFor("槓鈴臥推", true, P)).toEqual([0, 1.25]);
    expect(stepRangeFor("硬舉", true, P)).toEqual([0, 2.5]);
    expect(stepRangeFor("腿推", false, P)).toBeNull();
    expect(stepRangeFor("羅馬尼亞硬舉", true, P)).toBeNull();
  });
});

describe("normalizeProgression", () => {
  it("新格式照用", () => {
    const x = { stepRangeKg: { squat: [1, 5], bench: [0, 2], deadlift: [2.5, 5] } };
    expect(normalizeProgression(x)).toEqual(x);
  });
  it("舊的固定步進格式或壞資料退回預設", () => {
    expect(normalizeProgression({ stepKg: { squat: 2.5 } })).toEqual(P);
    expect(normalizeProgression(undefined)).toEqual(P);
    expect(normalizeProgression({ stepRangeKg: { squat: [5, 1], bench: [0, 1], deadlift: [0, 1] } })).toEqual(P);
  });
});
