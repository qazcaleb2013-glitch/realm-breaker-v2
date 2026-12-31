import { describe, expect, it } from "vitest";
import {
  parseInlineTokens,
  parseMarkdownBlocks,
  sanitizeLinkHref,
} from "@/components/safe-markdown";

describe("SafeMarkdown 解析與防 XSS 安全保證", () => {
  it("正確解析標題、清單、表格、引言與行內粗體／程式碼", () => {
    const md = [
      "## 本週評估摘要",
      "深蹲頂組 **150 kg** 表現穩定，組間 `RPE 8`。",
      "",
      "- 維持下週深蹲區間",
      "- 補強水平拉容量",
      "",
      "| 項目 | 建議 |",
      "| --- | --- |",
      "| 深蹲 | +2.5 kg |",
    ].join("\n");

    const blocks = parseMarkdownBlocks(md);
    expect(blocks.map((b) => b.kind)).toEqual(["heading", "paragraph", "ul", "table"]);
    const inline = parseInlineTokens("深蹲頂組 **150 kg**，組間 `RPE 8`");
    expect(inline.some((t) => t.kind === "bold")).toBe(true);
    expect(inline.some((t) => t.kind === "code" && t.text === "RPE 8")).toBe(true);
  });

  it("阻擋 javascript: 與 data: 危險連結，且原始 HTML 標籤僅保留為純文字節點", () => {
    expect(sanitizeLinkHref("https://example.com/report")).toBe("https://example.com/report");
    expect(sanitizeLinkHref("javascript:alert(1)")).toBeNull();
    expect(sanitizeLinkHref("data:text/html,<script>alert(1)</script>")).toBeNull();

    const xssTokens = parseInlineTokens(
      '<script>alert("xss")</script> [惡意連結](javascript:alert(1)) <img src=x onerror=alert(1)>',
    );
    // 危險協定連結會退化為純文字節點，不會產生 link 節點
    expect(xssTokens.some((t) => t.kind === "link")).toBe(false);
    expect(xssTokens.every((t) => t.kind === "text")).toBe(true);
  });
});
