import { readFileSync } from "node:fs";
import path from "node:path";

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

export function readLatestNews(): NewsFeed | null {
  try {
    const raw = readFileSync(path.join(process.cwd(), "data", "ipf-news", "latest.json"), "utf8");
    const feed = JSON.parse(raw) as NewsFeed;
    return { ...feed, items: Array.isArray(feed.items) ? feed.items : [] };
  } catch {
    return null;
  }
}


export function findNewsItem(id: string): { feed: NewsFeed; item: NewsItem } | null {
  const feed = readLatestNews();
  const item = feed?.items.find((i) => i.id === id);
  return feed && item ? { feed, item } : null;
}
