import { describe, expect, it } from "vitest";
import { bumpLoad } from "./load-step";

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
