import { describe, expect, it } from "vitest";
import {
  applySuggestion,
  buildCalibration,
  checkPersonalRpe,
  defaultRpeProfile,
  resolveRpeProfile,
  validateRpeProfile,
  velocityToRpe,
  type CalibrationSample,
} from "./rpe-profile";

const sample = (feel: number, speed: CalibrationSample["speed"], rir: CalibrationSample["rir"], velocityMs: number | null = null): CalibrationSample => ({
  date: "2026-11-01",
  feel,
  speed,
  rir,
  velocityMs,
});

describe("per-lift defaults", () => {
  it("gives squat, bench and deadlift different scales", () => {
    expect(defaultRpeProfile("squat").speedMap.slow).toBe(9);
    expect(defaultRpeProfile("bench").speedMap.slow).toBe(8.5);
    expect(defaultRpeProfile("deadlift").tolerance.speed).toBe(1.5);
    expect(defaultRpeProfile("deadlift").feelAnchors[8]).not.toBe(defaultRpeProfile("squat").feelAnchors[8]);
  });

  it("fills missing fields of a stored profile from the lift default", () => {
    const resolved = resolveRpeProfile({ bench: { rirOffset: 1 } }, "bench");
    expect(resolved.rirOffset).toBe(1);
    expect(resolved.speedMap).toEqual(defaultRpeProfile("bench").speedMap);
    expect(resolveRpeProfile(undefined, "squat")).toEqual(defaultRpeProfile("squat"));
  });
});

describe("checkPersonalRpe hierarchy: feel > speed > reps in reserve", () => {
  const squat = defaultRpeProfile("squat");

  it("always keeps the feel as the final RPE", () => {
    expect(checkPersonalRpe(squat, { feel: 8, speed: "grind", rir: "0" }).rpe).toBe(8);
  });

  it("is aligned when all three agree", () => {
    expect(checkPersonalRpe(squat, { feel: 8, speed: "normal", rir: "2-4" }).verdict).toBe("aligned");
  });

  it("treats a reps-only mismatch as estimation bias, not an inconsistency", () => {
    const result = checkPersonalRpe(squat, { feel: 8, speed: "normal", rir: "0" });
    expect(result.verdict).toBe("rir_only");
    expect(result.consistent).toBe(true);
  });

  it("flags a speed mismatch even when reps agree", () => {
    const result = checkPersonalRpe(squat, { feel: 7, speed: "slow", rir: "4+" });
    expect(result.verdict).toBe("speed_off");
    expect(result.consistent).toBe(false);
  });

  it("flags the feel itself when speed and reps both point the same way", () => {
    expect(checkPersonalRpe(squat, { feel: 7, speed: "grind", rir: "0" }).verdict).toBe("both_off");
  });

  it("reads the same bar speed differently on bench", () => {
    // 臥推「慢」= 8.5，體感 8 不算不一致；深蹲「慢」= 9，同樣差 1 就算。
    expect(checkPersonalRpe(defaultRpeProfile("bench"), { feel: 8, speed: "slow", rir: "2-4" }).verdict).toBe("aligned");
    expect(checkPersonalRpe(squat, { feel: 8, speed: "slow", rir: "2-4" }).verdict).toBe("speed_off");
  });

  it("applies the personal reps offset", () => {
    const sandbagger = { ...squat, rirOffset: 1 };
    // 這位學員說還有 2–4 下時，實際常是 9。
    expect(checkPersonalRpe(sandbagger, { feel: 9, speed: "slow", rir: "2-4" }).verdict).toBe("aligned");
  });

  it("prefers measured velocity over the speed descriptor", () => {
    const vbt = { ...squat, velocity: { at8: 0.5, at10: 0.3 } };
    expect(velocityToRpe(vbt, 0.4)).toBe(9);
    const result = checkPersonalRpe(vbt, { feel: 9, speed: "fast", rir: "1", velocityMs: 0.4 });
    expect(result.speedSource).toBe("velocity");
    expect(result.verdict).toBe("aligned");
  });
});

describe("validateRpeProfile", () => {
  it("rejects a non-monotonic speed map", () => {
    const base = defaultRpeProfile("squat");
    expect(validateRpeProfile("squat", { ...base, speedMap: { ...base.speedMap, slow: 7 } })).toEqual({ error: "速度對照要由輕到重遞增（越慢 RPE 越高）" });
  });

  it("requires reps tolerance to be at least the speed tolerance", () => {
    const base = defaultRpeProfile("squat");
    expect("error" in validateRpeProfile("squat", { ...base, tolerance: { speed: 2, rir: 1 } })).toBe(true);
  });

  it("keeps coach-written anchors", () => {
    const result = validateRpeProfile("bench", { feelAnchors: { 8: "  離胸後第二下開始變慢 " } });
    expect("value" in result && result.value.feelAnchors[8]).toBe("離胸後第二下開始變慢");
  });
});

describe("buildCalibration", () => {
  it("suggests a speed mapping from this student's own feel", () => {
    const squat = defaultRpeProfile("squat");
    // 這位學員覺得「慢」的時候體感只有 8。
    const result = buildCalibration(squat, [sample(8, "slow", "2-4"), sample(8, "slow", "2-4"), sample(8.5, "slow", "1")]);
    const suggestion = result.suggestions.find((item) => item.field === "speedMap");
    expect(suggestion).toMatchObject({ key: "slow", current: 9, suggested: 8 });
    const next = applySuggestion(squat, suggestion!);
    expect(next.speedMap.slow).toBe(8);
    expect(next.speedMap.grind).toBe(10);
  });

  it("does not suggest anything with too few samples", () => {
    expect(buildCalibration(defaultRpeProfile("squat"), [sample(8, "slow", "2-4")]).suggestions).toEqual([]);
  });

  it("suggests a reps offset when the student keeps over-reporting reps left", () => {
    const result = buildCalibration(defaultRpeProfile("deadlift"), [
      sample(9, "slow", "2-4"),
      sample(9, "slow", "2-4"),
      sample(10, "grind", "1"),
      sample(9.5, "slow", "1"),
    ]);
    expect(result.suggestions.find((item) => item.field === "rirOffset")).toMatchObject({ current: 0, suggested: 1 });
  });

  it("fits velocity anchors from measured sets", () => {
    const result = buildCalibration(defaultRpeProfile("squat"), [
      sample(7, "fast", "4+", 0.6),
      sample(8, "normal", "2-4", 0.5),
      sample(9, "slow", "1", 0.4),
      sample(10, "grind", "0", 0.3),
    ]);
    expect(result.suggestions.find((item) => item.field === "velocity")?.suggested).toBe("0.5 / 0.3");
  });
});

import { chartPct, chartTable, fatigueOfSet, fitChart, loadForTarget } from "./rpe-chart";

describe("rpe-chart (fatigue percentage by lift)", () => {
  it("anchors at 100% for a true single at RPE 10 on every lift", () => {
    for (const lift of ["squat", "bench", "deadlift"] as const) expect(chartPct(lift, 1, 10)).toBe(100);
  });

  it("gives different percentages per lift for the same reps and RPE", () => {
    const squat = chartPct("squat", 5, 8);
    const bench = chartPct("bench", 5, 8);
    const deadlift = chartPct("deadlift", 5, 8);
    expect(new Set([squat, bench, deadlift]).size).toBe(3);
    expect(squat).toBeCloseTo(85.1, 0);
  });

  it("drops as RPE gets lower or reps get higher", () => {
    expect(chartPct("squat", 5, 9)).toBeGreaterThan(chartPct("squat", 5, 8));
    expect(chartPct("squat", 3, 8)).toBeGreaterThan(chartPct("squat", 5, 8));
    expect(chartTable("bench")).toHaveLength(9);
  });

  it("applies the personal offset and converts to kg", () => {
    expect(chartPct("squat", 5, 8, 2)).toBeCloseTo(chartPct("squat", 5, 8) + 2, 1);
    expect(loadForTarget("squat", 200, 5, 8)).toBe(170);
  });

  it("recovers the chart RPE from a finished set", () => {
    const fatigue = fatigueOfSet("squat", 200, 170, 5, 8);
    expect(fatigue.chartRpe).toBe(8);
    expect(Math.abs(fatigue.gapPts)).toBeLessThan(0.5);
    expect(fatigueOfSet("squat", 200, 180, 5, 8).chartRpe).toBeGreaterThan(8);
  });

  it("measures how far a student sits from the chart", () => {
    const fit = fitChart("squat", 200, [{ loadKg: 180, reps: 5, rpe: 8 }, { loadKg: 180, reps: 5, rpe: 8 }]);
    expect(fit.n).toBe(2);
    expect(fit.medianGapPts).toBeCloseTo(4.9, 0);
  });
});
