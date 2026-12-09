import { describe, expect, it } from "vitest";
import { parseThree, suggestAttempts } from "./attempts";

const w = (squat: number | null) => ({ week: "", label: "", squat, bench: null, deadlift: null, tonnageKg: 0, workingSets: 0 });

describe("suggestAttempts", () => {
  it("uses best of last 4 weeks", () => {
    const s = suggestAttempts([w(300), w(200), w(198), w(190), w(195)]);
    expect(s.squat).toEqual([180, 192.5, 200]);
    expect(s.bench).toBeNull();
  });
  it("parseThree validates", () => {
    expect(parseThree([1, 2, 3])).toEqual([1, 2, 3]);
    expect(parseThree([1, 2])).toBeUndefined();
    expect(parseThree([1, "x", 3])).toBeUndefined();
  });
});
