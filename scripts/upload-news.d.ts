export const NEWS_BLOB_ACCESS: "private";
export const NEWS_LATEST_PATH: string;

export function datedNewsBlobPath(date: string): string;
export function isIsoDate(value: unknown): boolean;

export type NewsUploadFeed = {
  date: string;
  items: Array<Record<string, unknown>>;
} & Record<string, unknown>;

export function validateNewsFeed(
  data: unknown,
): { ok: true; feed: NewsUploadFeed } | { ok: false; errors: string[] };

export function readExistingNewsFeed(data: unknown): NewsUploadFeed;
export function itemRecency(item: { source_date?: unknown; id?: unknown } | null | undefined): string;
export function mergeNewsItems(
  existing: Array<Record<string, unknown>>,
  incoming: Array<Record<string, unknown>>,
): Array<Record<string, unknown>>;
export function mergeNewsFeeds(
  existing: { items?: Array<Record<string, unknown>> } | null,
  incoming: NewsUploadFeed,
): NewsUploadFeed;
