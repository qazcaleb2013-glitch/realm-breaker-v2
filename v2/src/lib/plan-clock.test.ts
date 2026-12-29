import { describe, expect, it } from "vitest";
import { planClock } from "./plan-clock";

const at = (taipei: string) => planClock(new Date(`${taipei}+08:00`));

describe("排課要看哪一週", () => {
  it("週一到週六 19:59 看本週", () => {
    for (const t of ["2026-12-28T00:00:00", "2026-12-29T14:00:00", "2027-01-02T19:59:00"]) {
      expect(at(t)).toEqual({ settling: false, planWeek: "2026-12-28", settledWeek: "2026-12-21" });
    }
  });
  it("週六 20:00 起到週日結束：結算本週、排下週", () => {
    for (const t of ["2027-01-02T20:00:00", "2027-01-03T23:59:00"]) {
      expect(at(t)).toEqual({ settling: true, planWeek: "2027-01-04", settledWeek: "2026-12-28" });
    }
  });
  it("週一 00:00 換回看新的本週", () => {
    expect(at("2027-01-04T00:00:00")).toMatchObject({ settling: false, planWeek: "2027-01-04" });
  });
});
