import { describe, expect, it } from "vitest";
import { DEFAULT_PREFS, parsePrefs } from "@/lib/ui-prefs";

describe("parsePrefs", () => {
  it("壞資料回預設", () => {
    expect(parsePrefs(null)).toEqual(DEFAULT_PREFS);
    expect(parsePrefs("{oops")).toEqual(DEFAULT_PREFS);
    expect(parsePrefs('{"theme":"neon","size":"xxl"}')).toEqual(DEFAULT_PREFS);
  });
  it("讀得到合法值", () => {
    expect(parsePrefs('{"theme":"dark","size":"l","accent":"blue"}')).toEqual({ theme: "dark", size: "l", accent: "blue" });
  });
});
