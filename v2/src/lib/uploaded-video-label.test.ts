import { describe, expect, it } from "vitest";
import { uploadedTimeTaipei, uploadedVideoLabel } from "./uploaded-video-label";

describe("uploadedVideoLabel", () => {
  it("動作名＋第幾組＋台北時間＋大小", () => {
    // 2026-12-13T06:32:00Z = 台北 14:32
    expect(uploadedVideoLabel({ exercise: "深蹲", setNo: 3, createdAt: "2026-12-13T06:32:00Z", size: 28.4 * 1024 * 1024 }))
      .toBe("深蹲 第3組 · 14:32 · 28.4 MB");
  });
  it("沒有 setNo 就不顯示組別", () => {
    expect(uploadedVideoLabel({ exercise: "臥推", setNo: null, createdAt: "2026-12-13T06:32:00Z", size: 10 * 1024 * 1024 }))
      .toBe("臥推 · 14:32 · 10.0 MB");
  });
  it("欄位全缺回空字串，壞時間不顯示", () => {
    expect(uploadedVideoLabel({})).toBe("");
    expect(uploadedTimeTaipei("not-a-date")).toBe("");
    expect(uploadedTimeTaipei(undefined)).toBe("");
  });
});
