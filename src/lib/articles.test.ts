import { describe, expect, it } from "vitest";
import { focusSentences, safeSourceUrl, visibleToStudent } from "@/lib/articles";
import type { Article } from "@/lib/domain";

const article = (status: Article["status"], id = "a"): Article => ({
  id,
  kind: "plan",
  title: "標題",
  summaryZh: "摘要。",
  sourceName: "來源",
  sourceUrl: "https://example.com/a",
  publishedAt: status === "published" ? "2026-11-07T00:00:00.000Z" : null,
  pick: false,
  status,
});

describe("learning articles", () => {
  it("hides drafts from students and keeps only three focus sentences", () => {
    expect(visibleToStudent([article("draft", "d"), article("published", "p")]).map((item) => item.id)).toEqual(["p"]);
    expect(focusSentences("第一句。第二句。第三句。第四句。")).toEqual(["第一句。", "第二句。", "第三句。"]);
    expect(focusSentences("  ")).toEqual([]);
  });

  it("rejects unsafe source urls", () => {
    expect(safeSourceUrl("https://example.com/post")).toBe(true);
    expect(safeSourceUrl("javascript:alert(1)")).toBe(false);
    expect(safeSourceUrl("not a url")).toBe(false);
  });
});
