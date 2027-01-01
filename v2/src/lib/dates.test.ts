import { describe, expect, it } from "vitest";
import { addDays, weekStart } from "./dates";

describe("無效日期不會丟例外", () => {
  it("weekStart / addDays 遇到壞日期原樣回傳", () => {
    expect(weekStart("undefined")).toBe("undefined");
    expect(addDays("", 3)).toBe("");
    expect(addDays("2026-12-07", 1)).toBe("2026-12-08");
  });

  it("跨年週界（2026-12-28 週一到 2027-01-03 週日）對齊正確", () => {
    expect(weekStart("2026-12-28")).toBe("2026-12-28");
    expect(weekStart("2026-12-31")).toBe("2026-12-28");
    expect(weekStart("2027-01-01")).toBe("2026-12-28");
    expect(weekStart("2027-01-02")).toBe("2026-12-28");
    expect(weekStart("2027-01-03")).toBe("2026-12-28");
    expect(weekStart("2027-01-04")).toBe("2027-01-04");
    expect(addDays("2026-12-28", 7)).toBe("2027-01-04");
    expect(addDays("2027-01-04", -7)).toBe("2026-12-28");
  });
});
