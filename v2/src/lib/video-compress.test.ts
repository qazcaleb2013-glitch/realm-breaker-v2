import { describe, expect, it } from "vitest";
import { snapFps, targetBitrate, targetSize } from "@/lib/video-compress";

describe("影片壓縮參數", () => {
  it("4K 直式縮到短邊 1080、維持比例、取偶數", () => {
    expect(targetSize(2160, 3840)).toEqual({ width: 1080, height: 1920 });
    expect(targetSize(3840, 2160)).toEqual({ width: 1920, height: 1080 });
  });
  it("本來就不大的不放大", () => {
    expect(targetSize(720, 1280)).toEqual({ width: 720, height: 1280 });
    expect(targetSize(721, 1281).width % 2).toBe(0);
  });
  it("位元率：1080p30 約 8M、60 幀較高、有上下限", () => {
    expect(targetBitrate(1920, 1080, 30)).toBe(8_000_000);
    expect(targetBitrate(1920, 1080, 60)).toBe(12_000_000);
    expect(targetBitrate(320, 240, 30)).toBe(1_500_000);
    expect(targetBitrate(3840, 2160, 120)).toBe(14_000_000);
  });
  it("幀率對到常見值", () => {
    expect(snapFps(29.7)).toBe(30);
    expect(snapFps(59.9)).toBe(60);
    expect(snapFps(23.9)).toBe(24);
    expect(snapFps(119)).toBe(120);
  });
});
