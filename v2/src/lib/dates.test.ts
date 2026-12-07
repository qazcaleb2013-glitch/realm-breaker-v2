import { describe, expect, it } from "vitest";
import { addDays, weekStart } from "./dates";

describe("無效日期不會丟例外", () => {
  it("weekStart / addDays 遇到壞日期原樣回傳", () => {
    expect(weekStart("undefined")).toBe("undefined");
    expect(addDays("", 3)).toBe("");
    expect(addDays("2026-12-07", 1)).toBe("2026-12-08");
  });
});
