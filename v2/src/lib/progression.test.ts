import { describe, expect, it } from "vitest";
import { DEFAULT_PROGRESSION as P, midpoint, normalizeProgression, scaleRange, stepRangeFor } from "./progression";

describe("scaleRange（整段區間套百分比）", () => {
  it("下限與上限各自 ×(1 + %)，四捨五入到 1.25 kg", () => {
    expect(scaleRange(100, 110, 0)).toEqual({ min: 100, max: 110 });
    expect(scaleRange(100, 110, 2.5)).toEqual({ min: 102.5, max: 112.5 });
    expect(scaleRange(60, 70, 2.5)).toEqual({ min: 61.25, max: 71.25 });
  });
  it("同樣的百分比，重量越大加得越多", () => {
    expect(scaleRange(60, 60, 2).max - 60).toBeLessThan(scaleRange(200, 200, 2).max - 200);
  });
  it("大幅度（30%）與減載（負數）都可以", () => {
    expect(scaleRange(100, 110, 30)).toEqual({ min: 130, max: 142.5 });
    expect(scaleRange(100, 110, -10)).toEqual({ min: 90, max: 98.75 });
  });
});

describe("midpoint", () => {
  it("區間中點四捨五入到 1.25 kg", () => {
    expect(midpoint(100, 110)).toBe(105);
    expect(midpoint(80, 87.5)).toBe(83.75);
    expect(midpoint(0, 10)).toBe(5);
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

describe("suggestRange（以上週平均為基準）", () => {
  it("平均 × (1+下限%) ～ 平均 × (1+上限%)，四捨五入到 1.25 kg", async () => {
    const { suggestRange } = await import("./progression");
    expect(suggestRange(100, [0, 2.5])).toEqual({ min: 100, max: 102.5 });
    expect(suggestRange(142.5, [1, 3])).toEqual({ min: 143.75, max: 146.25 });
    expect(suggestRange(100, [-10, -5])).toEqual({ min: 90, max: 95 });
  });
});

describe("backoffKg（Top set 回拉重量）", () => {
  it("Top × 百分比，四捨五入到 1.25 kg", async () => {
    const { backoffKg } = await import("./progression");
    expect(backoffKg(120, 85)).toBe(102.5); // 102 → 102.5（最近的 1.25 倍數）
    expect(backoffKg(100, 80)).toBe(80);
    expect(backoffKg(150, 90)).toBe(135);
  });
});
