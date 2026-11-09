import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { get } from "@vercel/blob";
import { NEWS_BLOB_ACCESS as scriptAccess, NEWS_LATEST_PATH as scriptPath } from "../../../scripts/upload-news.mjs";
import { contentKindOf } from "./content-kind";
import {
  NEWS_BLOB_ACCESS,
  NEWS_LATEST_PATH,
  NEWS_REVALIDATE_MS,
  clearNewsFeedCache,
  findNewsItem,
  loadNewsFeed,
  readLatestNews,
} from "./feed";

vi.mock("@vercel/blob", () => ({
  get: vi.fn(),
  BlobNotFoundError: class BlobNotFoundError extends Error {
    override name = "BlobNotFoundError";
  },
}));

const tokenBefore = process.env.BLOB_READ_WRITE_TOKEN;

function blobOk(body: unknown) {
  return {
    statusCode: 200 as const,
    stream: new Blob([JSON.stringify(body)]).stream(),
    headers: new Headers(),
    blob: { pathname: NEWS_LATEST_PATH },
  };
}

const blobFeed = {
  date: "2026-11-09",
  timezone: "Asia/Taipei",
  source_agent: "test",
  items: [
    {
      id: "2026-11-09-blob-only",
      title: "Blob 新聞",
      summary: "來自 Blob",
      body_zh: "這是 Blob 上的完整內文。\n\n第二段。",
      content_kind: "news",
      tested_status: "tested",
      tested_note: "IPF",
      fact_or_inference: "fact",
      athletes: [],
      source_url: "https://example.com/blob-only",
      source_name: "Example",
      source_date: "2026-11-09",
      tags: ["news"],
    },
    {
      id: "2026-11-09-coach",
      title: "教練看法",
      summary: "方法",
      body_zh: "教練怎麼看這次備賽。",
      content_kind: "coach_view",
      tested_status: "enhanced",
      tested_note: "非藥檢選手",
      fact_or_inference: "inference",
      athletes: [],
      source_url: "https://example.com/coach",
      source_name: "Example",
      source_date: "2026-11-08",
      tags: ["coaching"],
    },
  ],
};

beforeEach(() => {
  clearNewsFeedCache();
  delete process.env.BLOB_READ_WRITE_TOKEN;
  vi.mocked(get).mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  clearNewsFeedCache();
  vi.useRealTimers();
  if (tokenBefore === undefined) delete process.env.BLOB_READ_WRITE_TOKEN;
  else process.env.BLOB_READ_WRITE_TOKEN = tokenBefore;
  vi.restoreAllMocks();
});

describe("news feed source", () => {
  it("uses the same private blob pathname as the upload script", () => {
    expect(NEWS_BLOB_ACCESS).toBe("private");
    expect(NEWS_LATEST_PATH).toBe("ipf-news/latest.json");
    expect(scriptAccess).toBe(NEWS_BLOB_ACCESS);
    expect(scriptPath).toBe(NEWS_LATEST_PATH);
  });

  it("falls back to the bundled file when the token is missing", async () => {
    const feed = await loadNewsFeed();
    expect(get).not.toHaveBeenCalled();
    expect(feed?.items.some((item) => item.id === "2026-11-05-perkins-sheffield4")).toBe(true);
    const news = feed?.items.filter((item) => contentKindOf(item) === "news") ?? [];
    const coach = feed?.items.filter((item) => contentKindOf(item) === "coach_view") ?? [];
    expect(news.length).toBeGreaterThan(0);
    expect(coach.length).toBeGreaterThan(0);
    const perkins = feed?.items.find((item) => item.id === "2026-11-05-perkins-sheffield4");
    expect(perkins?.tested_status).toBe("tested");
    expect(perkins?.body_zh).toContain("341kg");
    const bundled = JSON.parse(readFileSync(path.join(process.cwd(), "data", "ipf-news", "latest.json"), "utf8"));
    expect(feed?.items).toHaveLength(bundled.items.length);
  });

  it("reads Blob first and keeps drug-tested labels, coach views, and body_zh", async () => {
    process.env.BLOB_READ_WRITE_TOKEN = "test-token";
    vi.mocked(get).mockResolvedValue(blobOk(blobFeed) as never);
    const feed = await loadNewsFeed();
    expect(get).toHaveBeenCalledWith(NEWS_LATEST_PATH, { access: "private", useCache: false });
    expect(feed?.items.map((item) => item.id)).toEqual(["2026-11-09-blob-only", "2026-11-09-coach"]);
    expect(feed?.items[0]?.body_zh).toContain("完整內文");
    expect(feed?.items[0]?.tested_status).toBe("tested");
    expect(contentKindOf(feed!.items[1]!)).toBe("coach_view");
    expect(feed?.items[1]?.tested_status).toBe("enhanced");
  });

  it("falls back when the blob is missing, unreadable, or invalid", async () => {
    process.env.BLOB_READ_WRITE_TOKEN = "test-token";
    vi.mocked(get).mockResolvedValue(null);
    const missing = await loadNewsFeed();
    expect(missing?.items.some((item) => item.id === "2026-11-05-perkins-sheffield4")).toBe(true);

    vi.mocked(get).mockResolvedValue(blobOk({ items: "nope" }) as never);
    const badShape = await loadNewsFeed();
    expect(badShape?.items.some((item) => item.id === "2026-11-05-perkins-sheffield4")).toBe(true);

    vi.mocked(get).mockRejectedValue(new Error("network"));
    const thrown = await loadNewsFeed();
    expect(thrown?.items.some((item) => item.id === "2026-11-05-perkins-sheffield4")).toBe(true);
  });

  it("serves a detail item from the cached feed and refreshes after five minutes", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-09T00:00:00Z"));
    process.env.BLOB_READ_WRITE_TOKEN = "test-token";
    vi.mocked(get).mockResolvedValue(blobOk(blobFeed) as never);
    const found = await findNewsItem("2026-11-09-blob-only");
    expect(found?.item.body_zh).toContain("第二段");
    expect((await findNewsItem("missing"))).toBeNull();
    expect(get).toHaveBeenCalledTimes(1);
    vi.setSystemTime(new Date(Date.now() + NEWS_REVALIDATE_MS));
    await readLatestNews();
    expect(get).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });
});
