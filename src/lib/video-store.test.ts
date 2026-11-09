import { readFileSync, rmSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { readLocalVideo, saveSetVideo, VIDEO_STORAGE_UNAVAILABLE, videoByteResponse } from "@/lib/video-store";

const fixture = readFileSync(new URL("./fixtures/top-set.mp4", import.meta.url));

function mp4DurationSeconds(bytes: Uint8Array): number | null {
  const buf = Buffer.from(bytes);
  const idx = buf.indexOf(Buffer.from("mvhd"));
  if (idx < 0) return null;
  const version = buf[idx + 4];
  if (version === 0) {
    const timescale = buf.readUInt32BE(idx + 16);
    const duration = buf.readUInt32BE(idx + 20);
    return timescale ? duration / timescale : null;
  }
  return null;
}

describe("video storage", () => {
  it("reads a real two-second mp4 and round-trips the same bytes in development", async () => {
    expect(mp4DurationSeconds(fixture)).toBeCloseTo(2, 2);
    const id = "test-top-set";
    const saved = await saveSetVideo(id, fixture, "video/mp4", { env: { NODE_ENV: "development" } });
    expect(saved.stored).toBe("local");
    const back = readLocalVideo(id);
    expect(back?.byteLength).toBe(fixture.byteLength);
    expect(Buffer.compare(back!, fixture)).toBe(0);
    expect(mp4DurationSeconds(back!)).toBeCloseTo(2, 2);
    rmSync(new URL("../../data/media/test-top-set", import.meta.url));
  });

  it("fails closed in production when blob storage is not configured", async () => {
    await expect(
      saveSetVideo("prod-missing", fixture, "video/mp4", { env: { NODE_ENV: "production" } }),
    ).rejects.toThrow(VIDEO_STORAGE_UNAVAILABLE);
    expect(readLocalVideo("prod-missing")).toBeNull();
  });

  it("sends bytes to the blob writer and does not keep a local copy", async () => {
    const put = vi.fn(async (pathname: string, body: Buffer) => ({ pathname, url: `https://blob.test/${pathname}`, body }));
    const saved = await saveSetVideo("blob-top", fixture, "video/mp4", {
      env: { NODE_ENV: "production", BLOB_READ_WRITE_TOKEN: "test-token" },
      put,
    });
    expect(saved).toMatchObject({ stored: "blob", pathname: "videos/blob-top" });
    expect(put).toHaveBeenCalledOnce();
    const body = put.mock.calls[0][1];
    expect(body.byteLength).toBe(fixture.byteLength);
    expect(readLocalVideo("blob-top")).toBeNull();
  });

  it("serves a byte range so a player can seek", async () => {
    const full = videoByteResponse(fixture, null, "video/mp4");
    expect(full.status).toBe(200);
    expect(full.headers.get("accept-ranges")).toBe("bytes");
    const partial = videoByteResponse(fixture, "bytes=10-19", "video/mp4");
    expect(partial.status).toBe(206);
    expect(partial.headers.get("content-range")).toBe(`bytes 10-19/${fixture.length}`);
    const body = Buffer.from(await partial.arrayBuffer());
    expect(Buffer.compare(body, fixture.subarray(10, 20))).toBe(0);
  });
});
