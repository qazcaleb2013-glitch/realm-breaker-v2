import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { afterEach, describe, expect, it } from "vitest";
import {
  datedNewsBlobPath,
  mergeNewsFeeds,
  mergeNewsItems,
  readExistingNewsFeed,
  validateNewsFeed,
} from "../../../scripts/upload-news.mjs";

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function item(overrides: Record<string, unknown>) {
  return {
    id: "2026-11-09-a",
    title: "標題",
    summary: "摘要",
    body_zh: "內文第一段。\n\n第二段。",
    content_kind: "news",
    tested_status: "tested",
    tested_note: "IPF",
    fact_or_inference: "fact",
    athletes: [],
    tags: ["news"],
    source_url: "https://example.com/a",
    source_name: "Example",
    source_date: "2026-11-09",
    ...overrides,
  };
}

function feed(items: Array<Record<string, unknown>>, date = "2026-11-09") {
  return {
    date,
    timezone: "Asia/Taipei",
    source_agent: "test",
    items,
  };
}

function runUpload(args: string[]) {
  const env = { ...process.env };
  delete env.BLOB_READ_WRITE_TOKEN;
  return spawnSync(process.execPath, ["scripts/upload-news.mjs", ...args], {
    cwd: process.cwd(),
    encoding: "utf8",
    env,
  });
}

describe("upload-news merge", () => {
  it("keeps older items, replaces the same id or url, and sorts newest first", () => {
    const existing = [
      item({ id: "2026-11-01-old", title: "舊聞", source_url: "https://example.com/old", source_date: "2026-11-01" }),
      item({ id: "2026-11-08-same", title: "舊標題", source_url: "https://example.com/same", source_date: "2026-11-08" }),
      item({ id: "2026-11-07-url", title: "舊網址", source_url: "https://example.com/shared", source_date: "2026-11-07" }),
      item({ id: "2026-11-06-pair-a", title: "配對甲", source_url: "https://example.com/pair", source_date: "2026-11-06" }),
      item({ id: "2026-11-06-pair-b", title: "配對乙", source_url: "https://example.com/pair", source_date: "2026-11-06" }),
    ];
    const incoming = [
      item({ id: "2026-11-09-new", title: "新聞", source_url: "https://example.com/new", source_date: "2026-11-09", content_kind: "coach_view" }),
      item({ id: "2026-11-08-same", title: "新標題", source_url: "https://example.com/same", source_date: "2026-11-08", body_zh: "更新後的內文" }),
      item({ id: "2026-11-09-shared", title: "新網址", source_url: "https://example.com/shared", source_date: "2026-11-04" }),
      item({ id: "2026-11-09-dup", title: "第一則", source_url: "https://example.com/dup", source_date: "2026-11-03" }),
      item({ id: "2026-11-09-dup", title: "重複 id", source_url: "https://example.com/dup-2", source_date: "2026-11-03" }),
    ];
    const merged = mergeNewsItems(existing, incoming);
    expect(merged.map((entry) => entry.id)).toEqual([
      "2026-11-09-new",
      "2026-11-08-same",
      "2026-11-06-pair-a",
      "2026-11-06-pair-b",
      "2026-11-09-shared",
      "2026-11-09-dup",
      "2026-11-01-old",
    ]);
    expect(merged.find((entry) => entry.id === "2026-11-08-same")?.title).toBe("新標題");
    expect(merged.find((entry) => entry.id === "2026-11-08-same")?.body_zh).toBe("更新後的內文");
    expect(merged.some((entry) => entry.id === "2026-11-07-url")).toBe(false);
    expect(merged.find((entry) => entry.id === "2026-11-09-new")?.content_kind).toBe("coach_view");

    const combined = mergeNewsFeeds(
      { date: "2026-11-01", items: existing },
      feed(incoming, "2026-11-09"),
    );
    expect(combined.date).toBe("2026-11-09");
    expect(combined.items).toHaveLength(merged.length);
  });

  it("keeps two incoming items that share a url and drops the archived copy", () => {
    const merged = mergeNewsItems(
      [item({ id: "old", source_url: "https://example.com/same", source_date: "2026-11-01" })],
      [
        item({ id: "left", title: "左", source_url: "https://example.com/same", source_date: "2026-11-02" }),
        item({ id: "right", title: "右", source_url: "https://example.com/same", source_date: "2026-11-02" }),
      ],
    );
    expect(merged.map((entry) => entry.id)).toEqual(["left", "right"]);
  });

  it("uses the id date when source_date is missing", () => {
    const merged = mergeNewsItems(
      [item({ id: "2026-11-01-old", source_date: "2026-11-01" })],
      [item({ id: "2026-11-10-undated", source_date: null, source_url: "https://example.com/undated" })],
    );
    expect(merged.map((entry) => entry.id)).toEqual(["2026-11-10-undated", "2026-11-01-old"]);
  });
});

describe("upload-news validation", () => {
  it("accepts the bundled feeds and names the dated blob", () => {
    for (const file of ["latest.json", "2026-11-05.json"]) {
      const parsed = JSON.parse(readFileSync(path.join(process.cwd(), "data", "ipf-news", file), "utf8"));
      const result = validateNewsFeed(parsed);
      expect(result.ok, file).toBe(true);
    }
    expect(datedNewsBlobPath("2026-11-09")).toBe("ipf-news/2026-11-09.json");
  });

  it("rejects a broken feed and an unreadable existing blob", () => {
    const missingBody = validateNewsFeed(feed([item({ body_zh: "  " })]));
    expect(missingBody.ok).toBe(false);
    const badKind = validateNewsFeed(feed([item({ content_kind: "rumor" })]));
    expect(badKind.ok).toBe(false);
    const enhanced = validateNewsFeed(feed([item({ tested_status: "enhanced", tested_note: " " })]));
    expect(enhanced.ok).toBe(false);
    const duplicate = validateNewsFeed(feed([
      item({ id: "same-id" }),
      item({ id: "same-id", source_url: "https://example.com/other" }),
    ]));
    expect(duplicate.ok).toBe(false);
    if (!duplicate.ok) expect(duplicate.errors.some((error) => error.includes("重複"))).toBe(true);

    expect(() => readExistingNewsFeed({ items: [{ title: "no id" }] })).toThrow(/id/);
    expect(readExistingNewsFeed({ items: [{ id: "keep-me" }] }).items).toHaveLength(1);
  });
});

describe("upload-news command", () => {
  it("prints usage, rejects invalid JSON, and refuses to upload without a token", () => {
    const usage = runUpload([]);
    expect(usage.status).not.toBe(0);
    expect(usage.stderr).toContain("node scripts/upload-news.mjs");

    const dir = mkdtempSync(path.join(tmpdir(), "news-upload-"));
    tempDirs.push(dir);
    const bad = path.join(dir, "bad.json");
    writeFileSync(bad, "{");
    const invalid = runUpload([bad]);
    expect(invalid.status).not.toBe(0);
    expect(invalid.stderr).toContain("不是合法 JSON");
    expect(invalid.stderr).not.toContain("已寫入");

    const good = runUpload(["data/ipf-news/latest.json"]);
    expect(good.status).not.toBe(0);
    expect(good.stderr).toContain("BLOB_READ_WRITE_TOKEN");
    expect(good.stderr).not.toContain("已寫入");
    expect(good.stdout).not.toContain("已寫入");
  });
});
