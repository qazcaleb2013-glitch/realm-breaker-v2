import { describe, expect, it } from "vitest";
import { effortLabel, pastSetLabel, targetLabel } from "./effort";

describe("targetLabel", () => {
  it("RPE、RIR、MRS 各有說法", () => {
    expect(targetLabel("rpe", 7.5, undefined)).toBe("目標 RPE 7.5");
    expect(targetLabel(undefined, 8, undefined)).toBe("目標 RPE 8");
    expect(targetLabel("rir", 8, 2)).toBe("目標 RIR 2");
    expect(targetLabel("mrs", 10, undefined)).toBe("做到技術力竭（MRS）");
  });
});
describe("effortLabel / pastSetLabel", () => {
  it("依強度指標顯示一組", () => {
    expect(effortLabel("rpe", { rpe: 8 })).toBe("@8");
    expect(effortLabel("rir", { rpe: 8, rir: 2 })).toBe("RIR 2");
    expect(effortLabel("mrs", { rpe: 10, mrs: true })).toBe("技術力竭 ✓");
    expect(effortLabel("mrs", { rpe: 0, mrs: false })).toBe("未到力竭");
    expect(pastSetLabel("rir", { loadKg: 5, reps: 8, rpe: 8, rir: 2 })).toBe("5 kg × 8　RIR 2");
  });
});
