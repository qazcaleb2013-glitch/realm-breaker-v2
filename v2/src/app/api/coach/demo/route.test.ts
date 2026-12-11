import { afterEach, describe, expect, it, vi } from "vitest";

// 不讓測試碰到登入或雲端硬碟：只要有呼叫到就算失敗
vi.mock("@/lib/auth", () => ({ requireRole: vi.fn(async () => { throw new Error("不該走到登入檢查"); }) }));
vi.mock("@/lib/db", () => ({ mutateDb: vi.fn(async () => { throw new Error("不該寫資料庫"); }) }));

describe("POST /api/coach/demo", () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });

  it("沒開示範資料功能時直接回 403，不碰資料庫", async () => {
    vi.stubEnv("NEXT_PUBLIC_DEMO_DATA", "");
    const { POST } = await import("./route");
    const res = await POST(new Request("http://x/api/coach/demo", { method: "POST", body: JSON.stringify({ studentId: "s1", confirm: true }) }));
    expect(res.status).toBe(403);
  });

  it("預設是關閉的", async () => {
    vi.stubEnv("NEXT_PUBLIC_DEMO_DATA", undefined as unknown as string);
    const { DEMO_DATA_ENABLED } = await import("@/lib/features");
    expect(DEMO_DATA_ENABLED).toBe(false);
  });

  it("設成 1 才打開", async () => {
    vi.stubEnv("NEXT_PUBLIC_DEMO_DATA", "1");
    const { DEMO_DATA_ENABLED } = await import("@/lib/features");
    expect(DEMO_DATA_ENABLED).toBe(true);
  });
});
