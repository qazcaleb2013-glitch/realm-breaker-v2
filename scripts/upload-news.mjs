/**
 * 把一份訓練新聞 JSON 合併進 Vercel Blob，不用改程式、不用重新部署。
 *
 *   node scripts/upload-news.mjs data/ipf-news/2026-11-09.json
 *
 * 需要環境變數 BLOB_READ_WRITE_TOKEN（與正式資料庫同一個 Blob）。
 * 寫入（access: private，允許覆寫，路徑固定）：
 *   - ipf-news/latest.json          合併後的完整 feed，網站讀這一份
 *   - ipf-news/YYYY-MM-DD.json      這次上傳的當日檔（日期取 JSON 的 date）
 *
 * 合併：保留 Blob 裡較舊、且沒有撞到本次 id 或 source_url 的項目；
 * 同一個 id 以本次檔案為準；本次檔案裡 id 不同但網址相同的兩則都保留。
 * 排序：source_date 新的在前（沒有 source_date 時用 id 開頭的 YYYY-MM-DD）。
 */
import { readFileSync, realpathSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const NEWS_BLOB_ACCESS = "private";
export const NEWS_LATEST_PATH = "ipf-news/latest.json";
const CACHE_CONTROL_MAX_AGE = 300;

export function datedNewsBlobPath(date) {
  return `ipf-news/${date}.json`;
}

function isDirectRun() {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return import.meta.url === pathToFileURL(realpathSync(entry)).href;
  } catch {
    return import.meta.url === pathToFileURL(path.resolve(entry)).href;
  }
}

function text(value) {
  return typeof value === "string" ? value.trim() : "";
}

export function isIsoDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function isUrlSafeId(value) {
  return /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(value) && value.length <= 200;
}

/**
 * @param {unknown} data
 * @returns {{ ok: true, feed: Record<string, unknown> & { date: string, items: object[] } } | { ok: false, errors: string[] }}
 */
export function validateNewsFeed(data) {
  const errors = [];
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return { ok: false, errors: ["根節點必須是物件"] };
  }
  const feed = /** @type {Record<string, unknown>} */ (data);
  if (!isIsoDate(feed.date)) errors.push("date 必須是 YYYY-MM-DD");
  if (feed.timezone != null && typeof feed.timezone !== "string") errors.push("timezone 必須是字串");
  if (feed.source_agent != null && typeof feed.source_agent !== "string") errors.push("source_agent 必須是字串");
  if (feed.days_to_sheffield_v != null && typeof feed.days_to_sheffield_v !== "number") {
    errors.push("days_to_sheffield_v 必須是數字");
  }
  if (feed.sheffield_v_date != null && !isIsoDate(feed.sheffield_v_date)) {
    errors.push("sheffield_v_date 必須是 YYYY-MM-DD");
  }
  if (!Array.isArray(feed.items)) {
    errors.push("items 必須是陣列");
    return { ok: false, errors };
  }

  const seenIds = new Set();
  feed.items.forEach((item, index) => {
    const where = `items[${index}]`;
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      errors.push(`${where} 必須是物件`);
      return;
    }
    const row = /** @type {Record<string, unknown>} */ (item);
    const id = text(row.id);
    const label = id ? `${where} (${id})` : where;
    if (!isUrlSafeId(id)) errors.push(`${label} 的 id 必須是網址安全的非空字串`);
    else if (seenIds.has(id)) errors.push(`${label} 的 id 重複`);
    else seenIds.add(id);
    if (!text(row.title)) errors.push(`${label} 缺少 title`);
    if (typeof row.summary !== "string" || !row.summary.trim()) errors.push(`${label} 缺少 summary`);
    if (typeof row.body_zh !== "string" || !row.body_zh.trim()) errors.push(`${label} 缺少 body_zh`);
    if (row.content_kind !== "news" && row.content_kind !== "coach_view") {
      errors.push(`${label} 的 content_kind 必須是 news 或 coach_view`);
    }
    if (row.tested_status !== "tested" && row.tested_status !== "enhanced" && row.tested_status !== "unknown") {
      errors.push(`${label} 的 tested_status 必須是 tested、enhanced 或 unknown`);
    } else if (row.tested_status === "enhanced" && !text(row.tested_note)) {
      errors.push(`${label} 的 tested_status 為 enhanced 時必須有 tested_note`);
    }
    if (row.tested_note != null && typeof row.tested_note !== "string") errors.push(`${label} 的 tested_note 必須是字串`);
    if (row.title_zh != null && typeof row.title_zh !== "string") errors.push(`${label} 的 title_zh 必須是字串`);
    if (row.inference_note != null && typeof row.inference_note !== "string") errors.push(`${label} 的 inference_note 必須是字串`);
    const sourceUrl = text(row.source_url);
    if (!/^https?:\/\//.test(sourceUrl)) errors.push(`${label} 的 source_url 必須是 http(s) 網址`);
    if (!text(row.source_name)) errors.push(`${label} 缺少 source_name`);
    if (row.source_date != null && !isIsoDate(row.source_date)) errors.push(`${label} 的 source_date 必須是 YYYY-MM-DD 或省略`);
    if (row.fact_or_inference != null && !["fact", "inference", "mixed"].includes(String(row.fact_or_inference))) {
      errors.push(`${label} 的 fact_or_inference 必須是 fact、inference 或 mixed`);
    }
    if (!Array.isArray(row.athletes)) errors.push(`${label} 的 athletes 必須是陣列`);
    if (!Array.isArray(row.tags) || row.tags.some((tag) => typeof tag !== "string")) {
      errors.push(`${label} 的 tags 必須是字串陣列`);
    }
  });

  if (errors.length) return { ok: false, errors };
  return { ok: true, feed: /** @type {Record<string, unknown> & { date: string, items: object[] }} */ (feed) };
}

/**
 * Existing Blob may predate a field the uploader now requires. Refuse only when it is not a feed.
 * @param {unknown} data
 */
export function readExistingNewsFeed(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("Blob ipf-news/latest.json 不是物件，已停止以免覆寫。");
  }
  const feed = /** @type {Record<string, unknown>} */ (data);
  if (!Array.isArray(feed.items)) {
    throw new Error("Blob ipf-news/latest.json 沒有 items 陣列，已停止以免覆寫。");
  }
  for (const item of feed.items) {
    if (!item || typeof item !== "object" || !text(/** @type {{ id?: unknown }} */ (item).id)) {
      throw new Error("Blob ipf-news/latest.json 有缺少 id 的項目，已停止以免覆寫。");
    }
  }
  return feed;
}

export function itemRecency(item) {
  const source = text(item?.source_date).slice(0, 10);
  if (isIsoDate(source)) return source;
  const id = text(item?.id).slice(0, 10);
  if (isIsoDate(id)) return id;
  return "0000-00-00";
}

/** Keep older items. Incoming wins on the same id or the same source_url. Newest source_date first. */
export function mergeNewsItems(existing, incoming) {
  const fresh = [];
  const freshIds = new Set();
  for (const item of incoming ?? []) {
    const id = text(item?.id);
    if (!id || freshIds.has(id)) continue;
    freshIds.add(id);
    fresh.push(item);
  }
  const freshUrls = new Set(fresh.map((item) => text(item?.source_url)).filter(Boolean));
  const kept = [];
  const seenIds = new Set(freshIds);
  for (const item of existing ?? []) {
    const id = text(item?.id);
    const url = text(item?.source_url);
    if ((id && freshIds.has(id)) || (url && freshUrls.has(url))) continue;
    if (id && seenIds.has(id)) continue;
    if (id) seenIds.add(id);
    kept.push(item);
  }
  return [...fresh, ...kept].sort((a, b) => itemRecency(b).localeCompare(itemRecency(a)));
}

export function mergeNewsFeeds(existing, incoming) {
  const previous = existing && Array.isArray(existing.items) ? existing.items : [];
  return { ...incoming, items: mergeNewsItems(previous, incoming.items) };
}

function jsonBody(value) {
  return `${JSON.stringify(value, null, 2)}\n`;
}

async function readBlobLatest(get, BlobNotFoundError) {
  try {
    const res = await get(NEWS_LATEST_PATH, { access: NEWS_BLOB_ACCESS, useCache: false });
    if (!res || res.statusCode !== 200 || !res.stream) return null;
    const textBody = await new Response(res.stream).text();
    let parsed;
    try {
      parsed = JSON.parse(textBody);
    } catch {
      throw new Error("Blob ipf-news/latest.json 不是合法 JSON，已停止以免覆寫。");
    }
    return readExistingNewsFeed(parsed);
  } catch (error) {
    if (error instanceof BlobNotFoundError) return null;
    throw error;
  }
}

async function main() {
  const filePath = process.argv[2];
  if (!filePath || filePath === "--help" || filePath === "-h" || process.argv.length > 3) {
    console.error("用法：node scripts/upload-news.mjs <path-to-json>");
    process.exitCode = 1;
    return;
  }

  let raw;
  try {
    raw = readFileSync(filePath, "utf8");
  } catch {
    console.error(`讀不到檔案：${filePath}`);
    process.exitCode = 1;
    return;
  }

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    console.error("檔案不是合法 JSON。");
    process.exitCode = 1;
    return;
  }

  const validated = validateNewsFeed(parsed);
  if (!validated.ok) {
    console.error("JSON 不符合訓練新聞 schema：");
    for (const error of validated.errors.slice(0, 30)) console.error(`- ${error}`);
    if (validated.errors.length > 30) console.error(`- …還有 ${validated.errors.length - 30} 個錯誤`);
    process.exitCode = 1;
    return;
  }

  if (!process.env.BLOB_READ_WRITE_TOKEN?.trim()) {
    console.error("需要環境變數 BLOB_READ_WRITE_TOKEN（與正式資料庫同一個 Vercel Blob）。");
    process.exitCode = 1;
    return;
  }

  const { BlobNotFoundError, get, put } = await import("@vercel/blob");
  const incoming = validated.feed;
  const existing = await readBlobLatest(get, BlobNotFoundError);
  const merged = mergeNewsFeeds(existing, incoming);
  const datedPath = datedNewsBlobPath(incoming.date);
  const putOptions = {
    access: NEWS_BLOB_ACCESS,
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: "application/json",
    cacheControlMaxAge: CACHE_CONTROL_MAX_AGE,
  };

  const previousCount = existing?.items?.length ?? 0;
  console.log(`已驗證 ${incoming.items.length} 則（${incoming.date}）。Blob 目前 ${previousCount} 則。`);
  await put(NEWS_LATEST_PATH, jsonBody(merged), putOptions);
  console.log(`已寫入 ${NEWS_BLOB_ACCESS} ${NEWS_LATEST_PATH}（合併後 ${merged.items.length} 則，最新在前）`);
  try {
    await put(datedPath, jsonBody(incoming), putOptions);
  } catch (error) {
    const message = error instanceof Error ? error.message : "未知錯誤";
    throw new Error(`${NEWS_LATEST_PATH} 已更新，但當日檔 ${datedPath} 寫入失敗：${message}`);
  }
  console.log(`已寫入 ${NEWS_BLOB_ACCESS} ${datedPath}（這次上傳的當日檔）`);
}

if (isDirectRun()) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : "上傳失敗");
    process.exitCode = 1;
  });
}
