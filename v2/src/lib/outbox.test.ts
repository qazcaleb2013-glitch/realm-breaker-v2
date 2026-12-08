import { beforeEach, describe, expect, it, vi } from "vitest";
import { flushOutbox, outboxCount, sendOrQueue } from "./outbox";

function setup() {
  const m = new Map<string, string>();
  const ls = {
    get length() { return m.size; },
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => { m.set(k, v); },
    removeItem: (k: string) => { m.delete(k); },
  };
  (globalThis as unknown as { window: unknown }).window = { localStorage: ls, dispatchEvent: () => true, addEventListener: () => undefined, removeEventListener: () => undefined, location: { pathname: "/student", href: "" } };
}

const ok = (body: unknown = {}) => new Response(JSON.stringify(body), { status: 200 });

describe("outbox", () => {
  beforeEach(() => {
    setup();
    vi.restoreAllMocks();
    Object.defineProperty(navigator, "onLine", { value: true, configurable: true });
  });

  it("網路不通：存手機，回傳 queued", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("Failed to fetch"));
    const r = await sendOrQueue({ key: "a", method: "PUT", url: "/api/x", body: { n: 1 } });
    expect(r.queued).toBe(true);
    expect(outboxCount()).toBe(1);
  });

  it("離線時不嘗試送出，直接存", async () => {
    Object.defineProperty(navigator, "onLine", { value: false, configurable: true });
    const f = vi.spyOn(globalThis, "fetch");
    const r = await sendOrQueue({ key: "a", method: "PUT", url: "/api/x" });
    expect(r.queued).toBe(true);
    expect(f).not.toHaveBeenCalled();
  });

  it("同一個 key 只留最新一筆", async () => {
    Object.defineProperty(navigator, "onLine", { value: false, configurable: true });
    await sendOrQueue({ key: "note", method: "PUT", url: "/api/n", body: { text: "1" } });
    await sendOrQueue({ key: "note", method: "PUT", url: "/api/n", body: { text: "2" } });
    await sendOrQueue({ key: "other", method: "PUT", url: "/api/o" });
    expect(outboxCount()).toBe(2);
    const sent: string[] = [];
    Object.defineProperty(navigator, "onLine", { value: true, configurable: true });
    vi.spyOn(globalThis, "fetch").mockImplementation(async (_u, init) => { sent.push(String(init?.body)); return ok(); });
    expect(await flushOutbox()).toBe(2);
    expect(sent[0]).toContain('"2"');
    expect(outboxCount()).toBe(0);
  });

  it("補送時網路又斷：保留，下次再送", async () => {
    Object.defineProperty(navigator, "onLine", { value: false, configurable: true });
    await sendOrQueue({ key: "a", method: "POST", url: "/api/x" });
    Object.defineProperty(navigator, "onLine", { value: true, configurable: true });
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("net"));
    expect(await flushOutbox()).toBe(0);
    expect(outboxCount()).toBe(1);
  });

  it("伺服器明確拒絕（400）：丟掉，不卡住後面的", async () => {
    Object.defineProperty(navigator, "onLine", { value: false, configurable: true });
    await sendOrQueue({ key: "bad", method: "POST", url: "/api/bad" });
    await sendOrQueue({ key: "good", method: "POST", url: "/api/good" });
    Object.defineProperty(navigator, "onLine", { value: true, configurable: true });
    vi.spyOn(globalThis, "fetch").mockImplementation(async (u) => (String(u).includes("bad") ? new Response(JSON.stringify({ error: "資料錯誤" }), { status: 400 }) : ok()));
    expect(await flushOutbox()).toBe(1);
    expect(outboxCount()).toBe(0);
  });

  it("伺服器回 400 時直接丟出錯誤，不存手機", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ error: "格式不對" }), { status: 400 }));
    await expect(sendOrQueue({ key: "a", method: "POST", url: "/api/x" })).rejects.toThrow("格式不對");
    expect(outboxCount()).toBe(0);
  });

  it("直接送成功後，清掉手機裡同 key 的舊版本", async () => {
    Object.defineProperty(navigator, "onLine", { value: false, configurable: true });
    await sendOrQueue({ key: "k", method: "PUT", url: "/api/x", body: { v: 1 } });
    Object.defineProperty(navigator, "onLine", { value: true, configurable: true });
    vi.spyOn(globalThis, "fetch").mockResolvedValue(ok());
    await sendOrQueue({ key: "k", method: "PUT", url: "/api/x", body: { v: 2 } });
    expect(outboxCount()).toBe(0);
  });
});
