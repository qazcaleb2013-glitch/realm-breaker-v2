import { beforeEach, describe, expect, it } from "vitest";
import { clearOfflineCache, loadCached, markLive, markServedFromCache, saveCached, servedFromCache } from "@/lib/offline-cache";

/** 簡易 localStorage；maxKeys 模擬空間滿了（超過就丟錯）。 */
function fakeStorage(maxKeys = Infinity) {
  const m = new Map<string, string>();
  return {
    get length() { return m.size; },
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => { if (!m.has(k) && m.size >= maxKeys) throw new Error("QuotaExceededError"); m.set(k, v); },
    removeItem: (k: string) => { m.delete(k); },
  };
}
function setup(maxKeys?: number) {
  const ls = fakeStorage(maxKeys);
  (globalThis as unknown as { window: unknown }).window = { localStorage: ls, dispatchEvent: () => true, addEventListener: () => undefined, removeEventListener: () => undefined };
  return ls;
}

describe("offline-cache", () => {
  beforeEach(() => { setup(); markLive(); });

  it("存下來的資料可以讀回，沒存過的是 null", () => {
    saveCached("/api/x", { a: 1 });
    expect(loadCached("/api/x")?.d).toEqual({ a: 1 });
    expect(loadCached("/api/y")).toBeNull();
  });

  it("壞掉的資料當作沒有", () => {
    const ls = setup();
    ls.setItem("sl2c:/api/x", "{壞掉");
    expect(loadCached("/api/x")).toBeNull();
  });

  it("太大的資料不存", () => {
    saveCached("/api/big", { s: "x".repeat(500_000) });
    expect(loadCached("/api/big")).toBeNull();
  });

  it("空間滿了：丟掉最舊的幾筆，新資料還是存得進去", () => {
    const ls = setup(3);
    ls.setItem("sl2c:/old1", JSON.stringify({ t: 1, d: 1 }));
    ls.setItem("sl2c:/old2", JSON.stringify({ t: 2, d: 2 }));
    ls.setItem("sl2c:/new", JSON.stringify({ t: 3, d: 3 }));
    saveCached("/fresh", { ok: true });
    expect(loadCached("/fresh")?.d).toEqual({ ok: true });
    expect(loadCached("/old1")).toBeNull(); // 最舊的先被丟掉
  });

  it("清除只清快取，不動別的資料（例如還沒上傳的組）", () => {
    const ls = setup();
    saveCached("/api/x", 1);
    ls.setItem("sl2_pending_sets", "[1]");
    ls.setItem("sl2_warm_at", "123");
    clearOfflineCache();
    expect(loadCached("/api/x")).toBeNull();
    expect(ls.getItem("sl2_warm_at")).toBeNull();
    expect(ls.getItem("sl2_pending_sets")).toBe("[1]");
  });

  it("標記用了舊資料／恢復連線", () => {
    expect(servedFromCache()).toBe(false);
    markServedFromCache(1000);
    markServedFromCache(2000);
    expect(servedFromCache()).toBe(true);
    markLive();
    expect(servedFromCache()).toBe(false);
  });
});
