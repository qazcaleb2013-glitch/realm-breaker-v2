import { describe, expect, it } from "vitest";
import { etaLabel, queueSummary, type QueuedVideo } from "@/lib/video-queue";

const MB = 1024 * 1024;
const v = (sizeMb: number, state: QueuedVideo["state"], sentMb = 0): QueuedVideo => ({
  id: `q${sizeMb}-${state}`, exercise: "傳統硬舉", size: sizeMb * MB, queuedAt: 0,
  state, pct: 0, attempts: 0, sentBytes: sentMb * MB,
});

describe("上傳佇列整體進度", () => {
  it("4 支大檔：第幾支、總量、剩餘、依速率估時間", () => {
    const videos = [v(113, "uploading", 1), v(90, "waiting"), v(108, "waiting"), v(104, "waiting")];
    const sum = queueSummary(videos, 1 * MB); // 1MB/s
    expect(sum.total).toBe(4);
    expect(sum.currentIndex).toBe(1);
    expect(sum.totalBytes).toBe(415 * MB);
    expect(sum.remainingBytes).toBe(414 * MB);
    expect(sum.etaSec).toBe(414);
    expect(etaLabel(sum.etaSec)).toBe("約 7 分鐘");
  });
  it("失敗的不計入、沒速率不估時間", () => {
    const sum = queueSummary([v(50, "failed"), v(20, "waiting")], 0);
    expect(sum.total).toBe(1);
    expect(sum.currentIndex).toBe(0);
    expect(sum.etaSec).toBeNull();
    expect(etaLabel(null)).toBe("");
    expect(etaLabel(30)).toBe("約 30 秒");
    expect(etaLabel(3900)).toBe("約 1 小時 5 分");
  });
});
