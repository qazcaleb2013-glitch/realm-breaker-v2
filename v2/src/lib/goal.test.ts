import { describe, expect, it } from "vitest";
import { goalProgress } from "./goal";
import type { Competition } from "./types";

const w = (squat: number, bench: number) => ({ week: "", label: "", squat, bench, deadlift: null, tonnageKg: 0, workingSets: 0 });
describe("goalProgress", () => {
  it("sums current vs goal", () => {
    const g = goalProgress({ goal: { squat: 200, bench: 120 } } as Competition, [w(180, 100), w(185.2, 110)]);
    expect(g).toMatchObject({ current: 295, goal: 320, pct: 92.2 });
    expect(goalProgress({} as Competition, [])).toBeNull();
  });
});
