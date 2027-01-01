import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  SafeMarkdown,
  parseInlineTokens,
  parseMarkdownBlocks,
  sanitizeLinkHref,
} from "@/components/safe-markdown";

describe("SafeMarkdown 解析、表格渲染與防 XSS 安全保證", () => {
  it("正確解析標題、清單、表格、引言與行內粗體／程式碼", () => {
    const md = [
      "# W6 訓練總評",
      "## 本週評估摘要",
      "深蹲頂組 **150 kg** 表現穩定，組間 `RPE 8`。",
      "",
      "- 維持下週深蹲區間",
      "- 補強水平拉容量",
      "",
      "1. 下週主項微調 +2.5 kg",
      "2. 監控睡眠時數",
      "",
      "---",
      "",
      "| 項目 | 建議 |",
      "| --- | --- |",
      "| 深蹲 | +2.5 kg |",
    ].join("\n");

    const blocks = parseMarkdownBlocks(md);
    expect(blocks.map((b) => b.kind)).toEqual(["heading", "heading", "paragraph", "ul", "ol", "hr", "table"]);
    const inline = parseInlineTokens("深蹲頂組 **150 kg**，組間 `RPE 8`");
    expect(inline.some((t) => t.kind === "bold")).toBe(true);
    expect(inline.some((t) => t.kind === "code" && t.text === "RPE 8")).toBe(true);
  });

  it("完整解析並渲染 Gemini 多欄數據比較表（本週 / 上週 / 近 4 週平均 / 變化）且包在橫向捲動容器內", () => {
    const reportMd = [
      "## 主項數據比較",
      "",
      "| 指標 | 本週 | 上週 | 近 4 週平均 | 變化 |",
      "| :--- | ---: | ---: | ---: | ---: |",
      "| 低槓深蹲 e1RM | **156.5 kg** | 154.0 kg | 151.2 kg | +2.5 kg (+1.6%) |",
      "| 競技臥推平均 RPE | 8.2 | 7.6 | 7.5 | +0.6 |",
      "| 傳統硬舉總噸位 | 2,420 kg | 2,350 kg | 2,280 kg | +3.0% |",
      "",
      "### 下週排課建議",
      "- 深蹲可依原曲線推進 **+2.5 kg**",
      "- 臥推維持現有重量區間，觀察恢復",
    ].join("\n");

    const blocks = parseMarkdownBlocks(reportMd);
    expect(blocks.map((b) => b.kind)).toEqual(["heading", "table", "heading", "ul"]);
    const tbl = blocks[1];
    expect(tbl.kind).toBe("table");
    if (tbl.kind === "table") {
      expect(tbl.headers).toEqual(["指標", "本週", "上週", "近 4 週平均", "變化"]);
      expect(tbl.alignments).toEqual(["left", "right", "right", "right", "right"]);
      expect(tbl.rows).toHaveLength(3);
      expect(tbl.rows[0][4]).toBe("+2.5 kg (+1.6%)");
    }

    const html = renderToStaticMarkup(createElement(SafeMarkdown, { markdown: reportMd }));
    expect(html).toContain("overflow-x-auto");
    expect(html).toContain("<table");
    expect(html).toContain("<thead");
    expect(html).toContain("<tbody");
    expect(html).toContain("本週");
    expect(html).toContain("上週");
    expect(html).toContain("近 4 週平均");
    expect(html).toContain("變化");
    expect(html).toContain("<strong");
    expect(html).toContain("156.5 kg");
    expect(html).toContain("+2.5 kg (+1.6%)");
    expect(html).toContain("<ul");
    expect(html).toContain("下週排課建議");
  });

  it("空字串或僅空白內容不報錯且回傳空區塊", () => {
    expect(parseMarkdownBlocks("")).toEqual([]);
    expect(parseMarkdownBlocks("   \n\t\n  ")).toEqual([]);
    expect(renderToStaticMarkup(createElement(SafeMarkdown, { markdown: "   " }))).toBe("");
  });

  it("阻擋 javascript: 與 data: 危險連結，且原始 HTML 標籤僅保留為純文字節點", () => {
    expect(sanitizeLinkHref("https://example.com/report")).toBe("https://example.com/report");
    expect(sanitizeLinkHref("javascript:alert(1)")).toBeNull();
    expect(sanitizeLinkHref("data:text/html,<script>alert(1)</script>")).toBeNull();

    const xssTokens = parseInlineTokens(
      '<script>alert("xss")</script> [惡意連結](javascript:alert(1)) <img src=x onerror=alert(1)>',
    );
    expect(xssTokens.some((t) => t.kind === "link")).toBe(false);
    expect(xssTokens.every((t) => t.kind === "text")).toBe(true);

    const html = renderToStaticMarkup(
      createElement(SafeMarkdown, { markdown: '<script>alert("xss")</script>' }),
    );
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
  });
});
