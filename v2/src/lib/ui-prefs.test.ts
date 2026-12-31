import { describe, expect, it, vi } from "vitest";
import { DEFAULT_PREFS, parsePrefs, PREFS_BOOT, PREFS_KEY } from "@/lib/ui-prefs";

describe("parsePrefs", () => {
  it("壞資料回預設", () => {
    expect(parsePrefs(null)).toEqual(DEFAULT_PREFS);
    expect(parsePrefs("{oops")).toEqual(DEFAULT_PREFS);
    expect(parsePrefs('{"theme":"neon","size":"xxl"}')).toEqual(DEFAULT_PREFS);
  });
  it("讀得到合法值", () => {
    expect(parsePrefs('{"theme":"dark","size":"l","accent":"blue"}')).toEqual({ theme: "dark", size: "l", accent: "blue", style: "lab", gym: false, logMode: false, haptics: true, darkTheme: "realm" });
    expect(parsePrefs('{"darkTheme":"frost"}').darkTheme).toBe("frost");
  });
  it("深色主題預設 Realm Breaker，非法值回預設", () => {
    expect(parsePrefs(null).darkTheme).toBe("realm");
    expect(parsePrefs('{"darkTheme":"neon-x"}').darkTheme).toBe("realm");
    expect(parsePrefs('{"darkTheme":5}').darkTheme).toBe("realm");
  });
  it("新使用者預設深色；舊的 system／light 設定照舊生效", () => {
    expect(DEFAULT_PREFS.theme).toBe("dark");
    expect(parsePrefs('{"theme":"system"}').theme).toBe("system");
    expect(parsePrefs('{"theme":"light"}').theme).toBe("light");
  });
  it("PREFS_BOOT：沒有儲存設定→深色＋realm；system 跟手機；light 維持淺色", () => {
    const boot = (stored: object | null, dark: boolean) => {
      const dataset: Record<string, string> = {};
      const fakeDocument = { documentElement: { dataset }, querySelector: () => ({ setAttribute: () => {} }) };
      const fakeStorage = { getItem: () => (stored ? JSON.stringify(stored) : null) };
      new Function("document", "localStorage", "matchMedia", PREFS_BOOT)(fakeDocument, fakeStorage, () => ({ matches: dark, addEventListener: () => {} }));
      return dataset;
    };
    expect(boot(null, false)).toMatchObject({ theme: "dark", darkTheme: "realm" });
    expect(boot({ theme: "system" }, false).theme).toBe("light");
    expect(boot({ theme: "system" }, true).theme).toBe("dark");
    expect(boot({ theme: "light" }, true).theme).toBe("light");
  });
  it("風格預設科學，可切回經典", () => {
    expect(parsePrefs(null).style).toBe("lab");
    expect(parsePrefs('{"style":"classic"}').style).toBe("classic");
  });
  it("健身房模式與日誌模式只接受 true，預設皆關閉", () => {
    expect(DEFAULT_PREFS.gym).toBe(false);
    expect(DEFAULT_PREFS.logMode).toBe(false);
    expect(parsePrefs('{"gym":true}').gym).toBe(true);
    expect(parsePrefs('{"gym":"yes"}').gym).toBe(false);
    expect(parsePrefs('{"logMode":true}').logMode).toBe(true);
    expect(parsePrefs('{"logMode":"yes"}').logMode).toBe(false);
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
