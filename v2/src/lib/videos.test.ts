import { describe, expect, it } from "vitest";
import { downloadName, lastVideoFor, rangeResponse, resolveTopSet, videoRejectReason } from "./videos";
import { daysUntilPurge, expiredVideos } from "./video-retention";
import type { Database, Video } from "./types";

const v = (over: Partial<Video>): Video => ({
  id: "v", studentId: "s", prescriptionId: null, exercise: "背蹲", date: "2026-11-20", mime: "video/mp4", size: 10,
  note: "", uploadedBy: "student", createdAt: "2026-11-20T00:00:00Z", status: "ready", driveFileId: null, ...over,
});
const db = (videos: Video[]) => ({ videos } as unknown as Database);

describe("lastVideoFor", () => {
  it("取同動作、日期較早的最新一支，跳過上傳中與別的學員", () => {
    const list = [
      v({ id: "old", date: "2026-11-10" }),
      v({ id: "new", date: "2026-11-24" }),
      v({ id: "today", date: "2026-12-02" }),
      v({ id: "uploading", date: "2026-11-30", status: "uploading" }),
      v({ id: "other", date: "2026-11-30", studentId: "x" }),
      v({ id: "bench", date: "2026-11-30", exercise: "臥推" }),
    ];
    expect(lastVideoFor(db(list), "s", "背蹲", "2026-12-02")?.id).toBe("new");
    expect(lastVideoFor(db(list), "s", "硬舉", "2026-12-02")).toBeNull();
  });
});

describe("videoRejectReason", () => {
  it("只收影片、不收空檔與過大的檔", () => {
    expect(videoRejectReason("image/png", 10)).toBeTruthy();
    expect(videoRejectReason("video/mp4", 0)).toBeTruthy();
    expect(videoRejectReason("video/mp4", 400 * 1024 * 1024)).toBeTruthy();
    expect(videoRejectReason("video/quicktime", 5_000_000)).toBeNull();
  });
});

describe("rangeResponse", () => {
  const bytes = Buffer.from("0123456789");
  it("沒有 Range 回整檔", () => expect(rangeResponse(bytes, null, "video/mp4").status).toBe(200));
  it("bytes=0-1 回 206 與正確的 content-range", async () => {
    const r = rangeResponse(bytes, "bytes=0-1", "video/mp4");
    expect(r.status).toBe(206);
    expect(r.headers.get("content-range")).toBe("bytes 0-1/10");
    expect(await r.text()).toBe("01");
  });
  it("超出範圍回 416", () => expect(rangeResponse(bytes, "bytes=20-", "video/mp4").status).toBe(416));
});

describe("downloadName", () => {
  it("補上正確副檔名，去掉不能用在檔名的字元", () => {
    expect(downloadName({ date: "2026-11-30", exercise: "背蹲/測試", note: "頂組:110", mime: "video/quicktime", id: "x" }))
      .toBe("2026-11-30_背蹲測試_頂組110.mov");
    expect(downloadName({ date: "2026-11-30", exercise: "背蹲", note: "", mime: "video/mp4", id: "x" })).toBe("2026-11-30_背蹲.mp4");
  });
});

describe("影片保留期", () => {
  const NOW = Date.parse("2026-12-02T00:00:00Z");
  const daysAgo = (n: number) => new Date(NOW - n * 86_400_000).toISOString();
  it("非 Top set 超過 60 天才會被選中", () => {
    const list = [{ id: "old", createdAt: daysAgo(61), topSet: false }, { id: "edge", createdAt: daysAgo(59), topSet: false }, { id: "new", createdAt: daysAgo(1), topSet: false }];
    expect(expiredVideos(list, NOW).map((v) => v.id)).toEqual(["old"]);
  });
  it("Top set 永遠不會被選中；沒標記的（未判斷）超過 60 天會被選中", () => {
    const list = [{ id: "top", createdAt: daysAgo(400), topSet: true }, { id: "legacy", createdAt: daysAgo(400) }];
    expect(expiredVideos(list, NOW).map((v) => v.id)).toEqual(["legacy"]);
  });
  it("舊影片沒標記時：綁在 Top set 主項的算 Top set，其他算非 Top set", () => {
    const d = { prescriptions: [{ id: "t", isMain: true, scheme: "topset" }, { id: "s", isMain: true, scheme: "straight" }, { id: "a", isMain: false, scheme: "topset" }] } as unknown as Database;
    expect(resolveTopSet(d, { prescriptionId: "t" })).toBe(true);
    expect(resolveTopSet(d, { prescriptionId: "s" })).toBe(false);
    expect(resolveTopSet(d, { prescriptionId: "a" })).toBe(false);
    expect(resolveTopSet(d, { prescriptionId: null })).toBe(false);
    expect(resolveTopSet(d, { prescriptionId: "gone" })).toBe(false);
    expect(resolveTopSet(d, { prescriptionId: "s", topSet: true })).toBe(true);
    expect(resolveTopSet(d, { prescriptionId: "t", topSet: false })).toBe(false);
  });
  it("剩餘天數：非 Top set 剛上傳是 60 天，過期後是 0；Top set 是 null", () => {
    expect(daysUntilPurge({ createdAt: daysAgo(0), topSet: false }, NOW)).toBe(60);
    expect(daysUntilPurge({ createdAt: daysAgo(59), topSet: false }, NOW)).toBe(1);
    expect(daysUntilPurge({ createdAt: daysAgo(70), topSet: false }, NOW)).toBe(0);
    expect(daysUntilPurge({ createdAt: daysAgo(70), topSet: true }, NOW)).toBeNull();
  });
});
