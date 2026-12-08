import { describe, expect, it } from "vitest";
import { DEFAULT_PREFS, parsePrefs } from "@/lib/ui-prefs";

describe("parsePrefs", () => {
  it("壞資料回預設", () => {
    expect(parsePrefs(null)).toEqual(DEFAULT_PREFS);
    expect(parsePrefs("{oops")).toEqual(DEFAULT_PREFS);
    expect(parsePrefs('{"theme":"neon","size":"xxl"}')).toEqual(DEFAULT_PREFS);
  });
  it("讀得到合法值", () => {
    expect(parsePrefs('{"theme":"dark","size":"l","accent":"blue"}')).toEqual({ theme: "dark", size: "l", accent: "blue", style: "lab", gym: false, haptics: true });
  });
  it("風格預設科學，可切回經典", () => {
    expect(parsePrefs(null).style).toBe("lab");
    expect(parsePrefs('{"style":"classic"}').style).toBe("classic");
  });
  it("健身房模式只接受 true", () => {
    expect(parsePrefs('{"gym":true}').gym).toBe(true);
    expect(parsePrefs('{"gym":"yes"}').gym).toBe(false);
    expect(parsePrefs('{"haptics":false}').haptics).toBe(false);
    expect(parsePrefs('{"haptics":"no"}').haptics).toBe(true);
  });
});
