import { describe, expect, it } from "vitest";
import { clampRange, defaultRange, isWhole, trimLevel } from "./video-trim";

describe("video trim", () => {
  it("預設：短片整支、長片留最後 15 秒", () => {
    expect(defaultRange(12)).toEqual({ start: 0, end: 12 });
    expect(defaultRange(95.4)).toEqual({ start: 80.4, end: 95.4 });
  });
  it("拖起點會推終點，長度不超過 60 秒", () => {
    expect(clampRange({ start: 10, end: 9 }, 100, "start")).toEqual({ start: 10, end: 10.5 });
    expect(clampRange({ start: 0, end: 90 }, 100, "start")).toEqual({ start: 0, end: 60 });
    expect(clampRange({ start: 0, end: 90 }, 100, "end")).toEqual({ start: 30, end: 90 });
    expect(clampRange({ start: -3, end: 200 }, 50, "end")).toEqual({ start: 0, end: 50 });
  });
  it("提醒等級與整支判斷", () => {
    expect(trimLevel(15)).toBe("ok");
    expect(trimLevel(25)).toBe("long");
    expect(trimLevel(61)).toBe("over");
    expect(isWhole({ start: 0, end: 30 }, 30)).toBe(true);
    expect(isWhole({ start: 1, end: 30 }, 30)).toBe(false);
  });
});
