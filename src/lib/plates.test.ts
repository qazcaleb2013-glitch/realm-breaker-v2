import { describe, expect, it } from "vitest";
import { COMPETITION_SETUP, platesPerSide } from "./plates";

describe("platesPerSide", () => {
  it("splits 165 kg on a competition bar into 25+25+20 per side", () => {
    expect(platesPerSide(165)).toEqual({ perSide: [25, 25, 20], totalKg: 165, exact: true });
  });

  it("handles small change plates", () => {
    expect(platesPerSide(172.5)).toEqual({
      perSide: [25, 25, 20, 2.5, 1.25],
      totalKg: 172.5,
      exact: true,
    });
  });

  it("returns an empty list for bar + collars only", () => {
    expect(platesPerSide(25)).toEqual({ perSide: [], totalKg: 25, exact: true });
  });

  it("returns null below bar + collars", () => {
    expect(platesPerSide(20)).toBeNull();
    expect(platesPerSide(Number.NaN)).toBeNull();
  });

  it("supports a gym bar without collars", () => {
    const gym = { ...COMPETITION_SETUP, collarKg: 0 };
    expect(platesPerSide(100, gym)?.perSide).toEqual([25, 15]);
  });

  it("marks loads that cannot be matched exactly", () => {
    const result = platesPerSide(100.3);
    expect(result?.exact).toBe(false);
    expect(result?.totalKg).toBe(100);
  });
});
