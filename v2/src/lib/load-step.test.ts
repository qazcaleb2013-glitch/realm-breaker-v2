import { describe, expect, it } from "vitest";
import { bumpLoad, loadStepFor, normalizeLoadSteps, roundToStep } from "./load-step";

describe("bumpLoad", () => {
  it("在級距上直接加減", () => {
    expect(bumpLoad(100, 1, 2.5)).toBe(102.5);
    expect(bumpLoad(100, -1, 5)).toBe(95);
    expect(bumpLoad(100, 1, 1.25)).toBe(101.25);
  });
  it("不在級距上先對齊", () => {
    expect(bumpLoad(118.75, 1, 2.5)).toBe(120);
    expect(bumpLoad(118.75, -1, 2.5)).toBe(117.5);
    expect(bumpLoad(113.75, 1, 5)).toBe(115);
    expect(bumpLoad(113.75, -1, 5)).toBe(110);
  });
  it("不會低於 0，空值當 0", () => {
    expect(bumpLoad(1, -1, 2.5)).toBe(0);
    expect(bumpLoad(NaN, 1, 2.5)).toBe(2.5);
  });
});

describe("每位學員的重量級距", () => {
  it("先看單項，再看學員預設，都沒有用 2.5", () => {
    expect(loadStepFor({ loadSteps: { bench: 1.25, default: 5 } }, "bench")).toBe(1.25);
    expect(loadStepFor({ loadSteps: { bench: 1.25, default: 5 } }, "squat")).toBe(5);
    expect(loadStepFor({ loadSteps: { bench: 1.25, default: 5 } }, null)).toBe(5);
    expect(loadStepFor(undefined, "squat")).toBe(2.5);
    expect(loadStepFor({ loadSteps: { squat: 3 } }, "squat")).toBe(2.5); // 不在選項裡的不採用
  });
  it("取到級距", () => {
    expect(roundToStep(101.3, 2.5)).toBe(102.5);
    expect(roundToStep(101.3, 0.5)).toBe(101.5);
  });
  it("教練送來的設定要檢查", () => {
    expect(normalizeLoadSteps({ squat: 5, default: 1 })).toEqual({ squat: 5, default: 1 });
    expect(normalizeLoadSteps({ squat: 3 })).toBeNull();
    expect(normalizeLoadSteps("x")).toBeNull();
  });
});
