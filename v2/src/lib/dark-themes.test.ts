import { describe, expect, it } from "vitest";
import { DARK_THEMES, DEFAULT_DARK_THEME, darkThemeOf, isDarkThemeId } from "@/lib/dark-themes";

const HEX = /^#[0-9A-Fa-f]{6}$/;

describe("dark-themes", () => {
  it("11 組齊全，id 不重複，預設是 00 Realm Breaker 且排第一", () => {
    expect(DARK_THEMES).toHaveLength(11);
    expect(new Set(DARK_THEMES.map((t) => t.id)).size).toBe(11);
    expect(DEFAULT_DARK_THEME).toBe("realm");
    expect(DARK_THEMES[0].id).toBe("realm");
    expect(darkThemeOf("realm").brand).toBe("#ff5a1f");
  });
  it("每組色票都是合法 hex、圓角在樣本範圍內", () => {
    for (const t of DARK_THEMES) {
      for (const k of ["bg", "card", "sub", "brand", "ink", "muted", "line", "nav", "onBrand"] as const) {
        expect(t[k], `${t.id}.${k}`).toMatch(HEX);
      }
      expect(t.radius).toBeGreaterThanOrEqual(6);
      expect(t.radius).toBeLessThanOrEqual(20);
      expect(t.name).toBeTruthy();
      expect(t.tag).toBeTruthy();
    }
  });
  it("07 與 09 主色相同、03 與 06 導覽與背景同色（樣本原樣，不要『修正』）", () => {
    expect(darkThemeOf("slate").brand).toBe(darkThemeOf("forge").brand);
    expect(darkThemeOf("carbon").nav).toBe(darkThemeOf("carbon").bg);
    expect(darkThemeOf("gold").nav).toBe(darkThemeOf("gold").bg);
  });
  it("只有 08 有漸層，且是樣本寫死的紫→青", () => {
    expect(darkThemeOf("neon").gradient).toEqual({ from: "#7C3AED", to: "#06B6D4" });
    expect(DARK_THEMES.filter((t) => t.gradient)).toHaveLength(1);
  });
  it("isDarkThemeId 只認 11 個 id", () => {
    expect(isDarkThemeId("frost")).toBe(true);
    expect(isDarkThemeId("neon-x")).toBe(false);
    expect(isDarkThemeId(null)).toBe(false);
  });
});
