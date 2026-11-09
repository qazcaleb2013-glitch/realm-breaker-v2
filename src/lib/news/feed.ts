import { readFileSync } from "node:fs";
import path from "node:path";
import { BlobNotFoundError, get } from "@vercel/blob";

export type NewsAthlete = { name: string; name_zh?: string; weight_class_kg?: number | string; sheffield_status?: string; sheffield_status_note?: string };
export type NewsItem = {
  id: string; title: string; summary: string; fact_or_inference: string; inference_note?: string;
  athletes: NewsAthlete[]; source_url: string; source_date: string; source_name: string; tags: string[];
  tested_status?: "tested" | "enhanced" | "unknown"; tested_note?: string;
  content_kind?: "news" | "coach_view";
  /** Full Traditional Chinese article body (paragraphs separated by blank lines). Required going forward for the detail view. */
  body_zh?: string;
  /** Traditional Chinese title; only needed when `title` is not already Chinese. */
  title_zh?: string;
};
export type NewsFeed = {
  date: string; timezone: string; days_to_sheffield_v?: number; sheffield_v_date?: string;
  source_agent: string; items: NewsItem[]; watchlist?: unknown; gaps?: unknown;
};

/** Same pathname and access as scripts/upload-news.mjs. Private, like db/db.json. */
export const NEWS_BLOB_ACCESS = "private" as const;
export const NEWS_LATEST_PATH = "ipf-news/latest.json";
/** Server memory only. HTTP responses stay private, no-store. */
export const NEWS_REVALIDATE_MS = 5 * 60 * 1000;

const BUNDLED_PATH = path.join(process.cwd(), "data", "ipf-news", "latest.json");

let cached: { at: number; feed: NewsFeed | null } | null = null;

export function clearNewsFeedCache(): void {
  cached = null;
}

function parseNewsFeed(raw: string): NewsFeed | null {
  try {
    const data = JSON.parse(raw) as unknown;
    if (!data || typeof data !== "object" || Array.isArray(data)) return null;
    const feed = data as NewsFeed;
    if (!Array.isArray(feed.items)) return null;
    const itemsOk = feed.items.every(
      (item) => Boolean(item) && typeof item === "object" && typeof item.id === "string" && item.id.trim().length > 0,
    );
    if (!itemsOk) return null;
    return { ...feed, items: feed.items };
  } catch {
    return null;
  }
}

function readBundledNews(): NewsFeed | null {
  try {
    return parseNewsFeed(readFileSync(BUNDLED_PATH, "utf8"));
  } catch {
    return null;
  }
}

async function readBlobNews(): Promise<NewsFeed | null> {
  if (!process.env.BLOB_READ_WRITE_TOKEN?.trim()) return null;
  try {
    // useCache: false so an overwrite is visible on the next uncached read.
    // Private matches the store used by db/db.json; public CDN cache cannot be bypassed.
    const res = await get(NEWS_LATEST_PATH, { access: NEWS_BLOB_ACCESS, useCache: false });
    if (!res || res.statusCode !== 200 || !res.stream) return null;
    const text = await new Response(res.stream).text();
    const feed = parseNewsFeed(text);
    if (!feed) {
      console.error("[news] Blob ipf-news/latest.json 無法解析，改讀專案內建 JSON。");
      return null;
    }
    return feed;
  } catch (error) {
    if (error instanceof BlobNotFoundError) return null;
    const name = error instanceof Error ? error.name : "Error";
    console.error(`[news] 讀取 Blob 失敗（${name}），改讀專案內建 JSON。`);
    return null;
  }
}

/** Blob first. Missing token, missing blob, or a bad payload falls back to data/ipf-news/latest.json. */
export async function loadNewsFeed(): Promise<NewsFeed | null> {
  const fromBlob = await readBlobNews();
  if (fromBlob) return fromBlob;
  return readBundledNews();
}

export async function readLatestNews(): Promise<NewsFeed | null> {
  const now = Date.now();
  if (cached && now - cached.at < NEWS_REVALIDATE_MS) return cached.feed;
  const feed = await loadNewsFeed();
  cached = { at: now, feed };
  return feed;
}

export async function findNewsItem(id: string): Promise<{ feed: NewsFeed; item: NewsItem } | null> {
  const feed = await readLatestNews();
  const item = feed?.items.find((entry) => entry.id === id);
  return feed && item ? { feed, item } : null;
}
