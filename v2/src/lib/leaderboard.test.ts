import { describe, expect, it } from "vitest";
import { dots } from "./leaderboard";

describe("dots", () => {
  it("matches known values", () => {
    expect(dots(700, 83, "M")).toBeCloseTo(472.6, 1);
    expect(dots(400, 63, "F")).toBeGreaterThan(400);
  });
});
