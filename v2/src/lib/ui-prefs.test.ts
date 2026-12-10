import { describe, expect, it, vi } from "vitest";
import { DEFAULT_PREFS, parsePrefs, PREFS_BOOT, PREFS_KEY } from "@/lib/ui-prefs";

describe("parsePrefs", () => {
  it("壞資料回預設", () => {
    expect(parsePrefs(null)).toEqual(DEFAULT_PREFS);
    expect(parsePrefs("{oops")).toEqual(DEFAULT_PREFS);
    expect(parsePrefs('{"theme":"neon","size":"xxl"}')).toEqual(DEFAULT_PREFS);
  });
  it("讀得到合法值", () => {
    expect(parsePrefs('{"theme":"dark","size":"l","accent":"blue"}')).toEqual({ theme: "dark", size: "l", accent: "blue", style: "lab", gym: false, haptics: true, darkTheme: "arena" });
    expect(parsePrefs('{"darkTheme":"frost"}').darkTheme).toBe("frost");
  });
  it("深色主題預設競技場，非法值回預設", () => {
    expect(parsePrefs(null).darkTheme).toBe("arena");
    expect(parsePrefs('{"darkTheme":"neon-x"}').darkTheme).toBe("arena");
    expect(parsePrefs('{"darkTheme":5}').darkTheme).toBe("arena");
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
  it("PREFS_BOOT 是合法 JS，執行後寫對 data-theme / data-dark-theme", () => {
    const store: Record<string, string> = { [PREFS_KEY]: JSON.stringify({ theme: "dark", darkTheme: "frost" }) };
    const dataset: Record<string, string> = {};
    const meta = { setAttribute: vi.fn() };
    const fakeDocument = { documentElement: { dataset }, querySelector: () => meta };
    const fakeStorage = { getItem: (k: string) => store[k] ?? null };
    const fakeMatchMedia = () => ({ matches: false, addEventListener: () => {} });
    const run = new Function("document", "localStorage", "matchMedia", PREFS_BOOT);
    run(fakeDocument, fakeStorage, fakeMatchMedia);
    expect(dataset.theme).toBe("dark");
    expect(dataset.darkTheme).toBe("frost");
    expect(meta.setAttribute).toHaveBeenCalledWith("content", "#0B1220");
  });
});
