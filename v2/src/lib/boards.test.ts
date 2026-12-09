import { describe, expect, it } from "vitest";
import { progressPct, totalAsOf } from "@/lib/boards";
import type { WeekPoint } from "@/lib/analytics";

const w = (week: string, s: number | null, b: number | null, d: number | null): WeekPoint => ({ week, label: "", squat: s, bench: b, deadlift: d, tonnageKg: 0, workingSets: 1 });

describe("進步排行", () => {
  const weeks = [w("2026-09-07", 180, 120, 220), w("2026-11-30", 190, null, null), w("2026-12-07", null, 125, 230)];
  it("缺的項目沿用最近一次", () => {
    expect(totalAsOf(weeks, "2026-11-30")).toBe(190 + 120 + 220);
    expect(totalAsOf(weeks, "2026-12-07")).toBe(545);
    expect(totalAsOf(weeks, "2026-01-01")).toBeNull();
  });
  it("週與 3 個月進步百分比", () => {
    expect(progressPct(weeks, "2026-12-09", 1)).toBeCloseTo(((545 - 530) / 530) * 100, 1);
    expect(progressPct(weeks, "2026-12-09", 13)).toBeCloseTo(((545 - 520) / 520) * 100, 1);
  });
  it("最近兩週沒練或起點沒資料就不排名", () => {
    expect(progressPct(weeks, "2027-02-01", 1)).toBeNull();
    expect(progressPct(weeks, "2026-12-09", 52)).toBeNull();
  });
});
