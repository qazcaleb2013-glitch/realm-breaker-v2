import { describe, expect, it } from "vitest";
import { cycleEnd, cycleWeekOf, parseCycle } from "./cycles";
import type { Cycle } from "./types";

const c = (over: Partial<Cycle>): Cycle => ({ id: "c", studentId: "s", name: "基礎期", startWeek: "2026-11-02", weeks: 4, ...over });

describe("cycleWeekOf", () => {
  it("算出第幾週", () => {
    expect(cycleWeekOf([c({})], "s", "2026-11-02")?.weekNo).toBe(1);
    expect(cycleWeekOf([c({})], "s", "2026-11-12")?.weekNo).toBe(2);
    expect(cycleWeekOf([c({})], "s", "2026-11-29")?.weekNo).toBe(4);
  });
  it("超出週期或別的學員回傳 null", () => {
    expect(cycleWeekOf([c({})], "s", "2026-11-30")).toBeNull();
    expect(cycleWeekOf([c({})], "x", "2026-11-10")).toBeNull();
  });
  it("重疊時以較晚開始的為準", () => {
    const r = cycleWeekOf([c({ id: "a" }), c({ id: "b", startWeek: "2026-11-16", name: "強度期" })], "s", "2026-11-18");
    expect(r?.cycle.id).toBe("b");
    expect(r?.weekNo).toBe(1);
  });
  it("cycleEnd 是最後一週的週日", () => expect(cycleEnd(c({}))).toBe("2026-11-29"));
});

describe("parseCycle", () => {
  it("開始日對齊到週一", () => {
    expect(parseCycle({ name: "A", startWeek: "2026-11-05", weeks: 6 }).value?.startWeek).toBe("2026-11-02");
  });
  it("長度限制 1–26 週", () => {
    expect(parseCycle({ name: "A", startWeek: "2026-11-02", weeks: 0 }).error).toBeTruthy();
    expect(parseCycle({ name: "A", startWeek: "2026-11-02", weeks: 27 }).error).toBeTruthy();
    expect(parseCycle({ name: "A", startWeek: "2026-11-02", weeks: 2.5 }).error).toBeTruthy();
  });
  it("開始日可以省略（由伺服器自動排）", () => {
    const r = parseCycle({ name: "A", weeks: 4 });
    expect(r.error).toBeUndefined();
    expect(r.value?.startWeek).toBeUndefined();
  });
  it("要有名稱", () => expect(parseCycle({ name: " ", startWeek: "2026-11-02", weeks: 4 }).error).toBeTruthy());
});
