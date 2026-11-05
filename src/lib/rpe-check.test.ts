import { describe, expect, it } from "vitest";
import { checkRpe } from "./rpe-check";

describe("checkRpe", () => {
  it("is consistent when feel, speed and reps-in-reserve agree", () => {
    expect(checkRpe(8, 8, "2-4")).toEqual({
      rpe: 8,
      consistent: true,
      message: "體感、速度、次數指向同一個 RPE",
    });
  });

  it("keeps the feel as the final RPE when speed disagrees", () => {
    const result = checkRpe(8, 9, "2-4");
    expect(result.rpe).toBe(8);
    expect(result.consistent).toBe(false);
    expect(result.message).toBe("體感 8，但速度像 RPE 9");
  });

  it("flags both speed and reps-in-reserve", () => {
    expect(checkRpe(8, 9, "1").message).toBe("體感 8，但速度像 RPE 9、次數像 RPE 9");
  });

  it("treats 4+ reps in reserve as RPE 7 or lower", () => {
    expect(checkRpe(6, 6, "4+").consistent).toBe(true);
    expect(checkRpe(8, 8, "4+").message).toBe("體感 8，但次數像 RPE ≤7");
  });
});
