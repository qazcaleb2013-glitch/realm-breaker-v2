import { describe, expect, it } from "vitest";
import { capFps, pickCompressMethod, pickRecorderMime, SKIP_UNDER_BYTES, snapFps, targetBitrate, targetSize } from "@/lib/video-compress";

describe("影片壓縮參數", () => {
  it("4K 直式縮到短邊 1080、維持比例、取偶數", () => {
    expect(targetSize(2160, 3840)).toEqual({ width: 1080, height: 1920 });
    expect(targetSize(3840, 2160)).toEqual({ width: 1920, height: 1080 });
  });
  it("本來就不大的不放大", () => {
    expect(targetSize(720, 1280)).toEqual({ width: 720, height: 1280 });
    expect(targetSize(721, 1281).width % 2).toBe(0);
  });
  it("位元率：1080p 約 5M（30 秒約 19MB）、60 幀不再加成、有上下限", () => {
    expect(targetBitrate(1920, 1080, 30)).toBe(5_000_000);
    expect(targetBitrate(1080, 1920, 30)).toBe(5_000_000);
    expect(targetBitrate(1920, 1080, 60)).toBe(5_000_000);
    expect(targetBitrate(320, 240, 30)).toBe(1_200_000);
    expect(targetBitrate(3840, 2160, 120)).toBe(8_000_000);
  });
  it("幀率上限 30", () => {
    expect(capFps(60)).toBe(30);
    expect(capFps(120)).toBe(30);
    expect(capFps(24)).toBe(24);
    expect(capFps(0)).toBe(30);
  });
  it("壓縮門檻 15MB", () => {
    expect(SKIP_UNDER_BYTES).toBe(15 * 1024 * 1024);
  });
  it("壓縮路徑：WebCodecs 優先、退 MediaRecorder、都沒有回 null", () => {
    expect(pickCompressMethod({ webCodecs: true, mediaRecorder: true, captureStream: true })).toBe("webcodecs");
    expect(pickCompressMethod({ webCodecs: false, mediaRecorder: true, captureStream: true })).toBe("mediarecorder");
    expect(pickCompressMethod({ webCodecs: false, mediaRecorder: true, captureStream: false })).toBeNull();
    expect(pickCompressMethod({ webCodecs: false, mediaRecorder: false, captureStream: false })).toBeNull();
  });
  it("MediaRecorder 格式：MP4 優先、退 WebM、都不支援回 null", () => {
    expect(pickRecorderMime(() => true)).toContain("video/mp4");
    expect(pickRecorderMime((m) => m.startsWith("video/webm"))).toContain("video/webm");
    expect(pickRecorderMime(() => false)).toBeNull();
  });
  it("幀率對到常見值", () => {
    expect(snapFps(29.7)).toBe(30);
    expect(snapFps(59.9)).toBe(60);
    expect(snapFps(23.9)).toBe(24);
    expect(snapFps(119)).toBe(120);
  });
});
