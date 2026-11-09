import { describe, expect, it } from "vitest";
import {
  durationMismatch,
  fits1080,
  frameSize,
  processBudgetMs,
  uploadPlan,
  VIDEO_PROCESS_MAX_MS,
} from "@/lib/video-frame";
import { videoRejectReason } from "@/lib/video-store";

describe("1080p frame size", () => {
  it("keeps landscape 1080p and scales 4k down without changing aspect", () => {
    expect(frameSize(1920, 1080)).toEqual({ width: 1920, height: 1080 });
    expect(frameSize(3840, 2160)).toEqual({ width: 1920, height: 1080 });
    expect(fits1080(1920, 1080)).toBe(true);
    expect(fits1080(3840, 2160)).toBe(false);
  });

  it("keeps portrait 1080-wide video and scales a taller frame on the long side", () => {
    expect(frameSize(1080, 1920)).toEqual({ width: 1080, height: 1920 });
    expect(frameSize(2160, 3840)).toEqual({ width: 1080, height: 1920 });
    expect(fits1080(1080, 1920)).toBe(true);
    const wide = frameSize(4000, 3000);
    expect(wide.height).toBeLessThanOrEqual(1080);
    expect(wide.width).toBeLessThanOrEqual(1920);
    expect(wide.width / wide.height).toBeCloseTo(4000 / 3000, 2);
  });

  it("refuses a clip that cannot be finished whole inside the time bound", () => {
    expect(processBudgetMs(2)).toBeGreaterThan(2_000);
    expect(processBudgetMs((VIDEO_PROCESS_MAX_MS / 1000))).toBeNull();
    expect(uploadPlan({ width: 3840, height: 2160, bytes: 1000, durationSeconds: 2 }).action).toBe("compress");
    expect(uploadPlan({ width: 640, height: 360, bytes: 1000, durationSeconds: 2 }).action).toBe("original");
    const tooLong = uploadPlan({ width: 3840, height: 2160, bytes: 1000, durationSeconds: 300 });
    expect(tooLong.action).toBe("reject");
    if (tooLong.action === "reject") expect(tooLong.message).toMatch(/整支/);
  });

  it("rejects a shortened result instead of treating it as success", () => {
    expect(durationMismatch(8, 8)).toBeNull();
    expect(durationMismatch(8, 7.8)).toBeNull();
    expect(durationMismatch(8, 2)).toMatch(/整支/);
    expect(durationMismatch(Number.NaN, 8)).toMatch(/沒有上傳/);
  });

  it("rejects empty, oversized, wrong type, and non-top sets", () => {
    expect(videoRejectReason({ bytes: 10, type: "video/mp4", top: true })).toBeNull();
    expect(videoRejectReason({ bytes: 10, type: "video/webm", top: false })).toMatch(/頂組/);
    expect(videoRejectReason({ bytes: 0, type: "video/mp4", top: true })).toMatch(/空/);
    expect(videoRejectReason({ bytes: 10, type: "image/png", top: true })).toMatch(/mp4/);
    expect(videoRejectReason({ bytes: 13 * 1024 * 1024, type: "video/mp4", top: true })).toMatch(/12MB/);
  });
});
