import { describe, expect, it } from "vitest";
import { STATUS_THRESHOLDS } from "@/lib/coach/status-thresholds";
import {
  combineSignals,
  judgeHrv,
  judgeRpeBias,
  judgeSleep,
  judgeWeightChange,
} from "@/lib/coach/status";

describe("coach status lamps", () => {
  it("keeps the thresholds in one place", () => {
    expect(STATUS_THRESHOLDS.hrvYellowDrop).toBe(0.1);
    expect(STATUS_THRESHOLDS.hrvRedDrop).toBe(0.2);
    expect(STATUS_THRESHOLDS.sleepYellowHours).toBe(6.5);
    expect(STATUS_THRESHOLDS.sleepRedHours).toBe(5.5);
    expect(STATUS_THRESHOLDS.rpeBiasYellow).toBe(0.5);
    expect(STATUS_THRESHOLDS.rpeBiasRed).toBe(1);
    expect(STATUS_THRESHOLDS.weightYellowPct).toBe(1.5);
    expect(STATUS_THRESHOLDS.weightRedPct).toBe(3);
    expect(STATUS_THRESHOLDS.minBaselineDays).toBe(4);
  });

  it("skips HRV until four prior days, then flags 10% and 20%", () => {
    expect(judgeHrv(50, [60, 60, 60])).toBe("skip");
    expect(judgeHrv(null, [60, 60, 60, 60])).toBe("skip");
    expect(judgeHrv(54, [60, 60, 60, 60])).toBe("yellow");
    expect(judgeHrv(48, [60, 60, 60, 60])).toBe("red");
    expect(judgeHrv(58, [60, 60, 60, 60])).toBe("green");
  });

  it("flags short sleep and a second yellow day", () => {
    expect(judgeSleep(null, 7)).toBe("skip");
    expect(judgeSleep(7, 7)).toBe("green");
    expect(judgeSleep(6.4, 8)).toBe("yellow");
    expect(judgeSleep(6.4, 6.2)).toBe("red");
    expect(judgeSleep(5.4, 8)).toBe("red");
  });

  it("flags weekly RPE bias and weight change", () => {
    expect(judgeRpeBias(null)).toBe("skip");
    expect(judgeRpeBias(0.4)).toBe("green");
    expect(judgeRpeBias(0.5)).toBe("yellow");
    expect(judgeRpeBias(1)).toBe("red");
    expect(judgeWeightChange(1.4)).toBe("green");
    expect(judgeWeightChange(-1.5)).toBe("yellow");
    expect(judgeWeightChange(3)).toBe("red");
  });

  it("combines signals", () => {
    expect(combineSignals(["skip", "skip"])).toBe("unknown");
    expect(combineSignals(["green", "skip"])).toBe("green");
    expect(combineSignals(["yellow", "green"])).toBe("yellow");
    expect(combineSignals(["yellow", "yellow"])).toBe("red");
    expect(combineSignals(["red", "green"])).toBe("red");
  });
});
