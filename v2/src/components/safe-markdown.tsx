import type { ReactNode } from "react";

export type InlineToken =
  | { kind: "text"; text: string }
  | { kind: "bold"; children: InlineToken[] }
  | { kind: "italic"; children: InlineToken[] }
  | { kind: "code"; text: string }
  | { kind: "link"; text: string; href: string };

export type TableAlign = "left" | "center" | "right";

export type MarkdownBlock =
  | { kind: "heading"; level: 1 | 2 | 3 | 4; text: string }
  | { kind: "paragraph"; text: string }
  | { kind: "ul"; items: string[] }
  | { kind: "ol"; items: string[] }
  | { kind: "blockquote"; lines: string[] }
  | { kind: "code"; language: string; code: string }
  | { kind: "table"; headers: string[]; alignments: TableAlign[]; rows: string[][] }
  | { kind: "hr" };

/** 僅允許 http:// 與 https:// 的安全網址，阻擋 javascript:、data: 等危險協定。 */
export function sanitizeLinkHref(rawHref: string): string | null {
  const trimmed = rawHref.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

/** 解析單行 Markdown 行內語法（粗體、斜體、行內程式碼、安全連結）；所有原始 HTML 標籤一律當作純文字，絕不注入 DOM。 */
export function parseInlineTokens(input: string): InlineToken[] {
  const tokens: InlineToken[] = [];
  const pattern =
    /`([^`\n]+)`|\*\*([^*\n]+)\*\*|__([^_\n]+)__|\[([^\]\n]+)\]\(([^)\n]+)\)|\*([^*\n]+)\*/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(input)) !== null) {
    if (match.index > lastIdx) {
      tokens.push({ kind: "text", text: input.slice(lastIdx, match.index) });
    }
    if (match[1] !== undefined) {
      tokens.push({ kind: "code", text: match[1] });
    } else if (match[2] !== undefined || match[3] !== undefined) {
      tokens.push({ kind: "bold", children: parseInlineTokens(match[2] ?? match[3] ?? "") });
    } else if (match[4] !== undefined && match[5] !== undefined) {
      const safeHref = sanitizeLinkHref(match[5]);
      if (safeHref) {
        tokens.push({ kind: "link", text: match[4], href: safeHref });
      } else {
        tokens.push({ kind: "text", text: match[4] });
      }
    } else if (match[6] !== undefined) {
      tokens.push({ kind: "italic", children: parseInlineTokens(match[6]) });
    }
    lastIdx = pattern.lastIndex;
  }

  if (lastIdx < input.length) {
    tokens.push({ kind: "text", text: input.slice(lastIdx) });
  }
  return tokens;
}

/** 切分 GFM 表格列，支援跳脫管線符號 `\|`。 */
function splitTableRow(line: string): string[] {
  let trimmed = line.trim();
  if (trimmed.startsWith("|")) trimmed = trimmed.slice(1);
  if (trimmed.endsWith("|") && !trimmed.endsWith("\\|")) trimmed = trimmed.slice(0, -1);

  const cells: string[] = [];
  let cur = "";
  for (let idx = 0; idx < trimmed.length; idx += 1) {
    if (trimmed[idx] === "\\" && trimmed[idx + 1] === "|") {
      cur += "|";
      idx += 1;
      continue;
    }
    if (trimmed[idx] === "|") {
      cells.push(cur.trim());
      cur = "";
      continue;
    }
    cur += trimmed[idx];
  }
  cells.push(cur.trim());
  return cells;
}

function parseTableDivider(line: string): TableAlign[] | null {
  const trimmed = line.trim();
  if (!trimmed.includes("|")) return null;
  const cells = splitTableRow(trimmed);
  if (cells.length === 0) return null;
  const alignments: TableAlign[] = [];
  for (const c of cells) {
    if (!/^:?-{1,}:?$/.test(c)) return null;
    if (c.startsWith(":") && c.endsWith(":")) alignments.push("center");
    else if (c.endsWith(":")) alignments.push("right");
    else alignments.push("left");
  }
  return alignments;
}

function normalizeRow(cells: string[], colCount: number): string[] {
  if (cells.length === colCount) return cells;
  if (cells.length > colCount) return cells.slice(0, colCount);
  return [...cells, ...Array.from({ length: colCount - cells.length }, () => "")];
}

/** 將 Markdown 純文字解析為結構化區塊（純函式，方便單元測試驗證安全性與表格結構）。 */
export function parseMarkdownBlocks(markdown: string): MarkdownBlock[] {
  const trimmedAll = markdown.trim();
  if (!trimmedAll) return [];

  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const blocks: MarkdownBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const raw = lines[i];
    const trimmed = raw.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Fenced code block
    const fence = /^```([\w-]*)\s*$/.exec(trimmed);
    if (fence) {
      const language = fence[1] ?? "";
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !/^```\s*$/.test(lines[i].trim())) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push({ kind: "code", language, code: codeLines.join("\n") });
      continue;
    }

    // Horizontal rule
    if (/^(?:-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ kind: "hr" });
      i += 1;
      continue;
    }

    // Heading
    const heading = /^(#{1,6})\s+(.+)$/.exec(trimmed);
    if (heading) {
      const lvl = Math.min(4, heading[1].length) as 1 | 2 | 3 | 4;
      blocks.push({ kind: "heading", level: lvl, text: heading[2].trim() });
      i += 1;
      continue;
    }

    // GFM Table
    const dividerAligns =
      trimmed.includes("|") && i + 1 < lines.length ? parseTableDivider(lines[i + 1]) : null;
    if (dividerAligns) {
      const headers = splitTableRow(raw);
      const colCount = headers.length;
      const alignments: TableAlign[] = headers.map((_, ci) => dividerAligns[ci] ?? "left");
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length) {
        const rowLine = lines[i].trim();
        if (!rowLine || !rowLine.includes("|")) break;
        if (/^(?:#{1,6}\s|```|>\s?)/.test(rowLine)) break;
        rows.push(normalizeRow(splitTableRow(lines[i]), colCount));
        i += 1;
      }
      blocks.push({ kind: "table", headers, alignments, rows });
      continue;
    }

    // Blockquote
    if (/^>\s?/.test(trimmed)) {
      const quoteLines: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i].trim())) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ""));
        i += 1;
      }
      blocks.push({ kind: "blockquote", lines: quoteLines });
      continue;
    }

    // Unordered list
    if (/^(?:[-*•])\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^(?:[-*•])\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^(?:[-*•])\s+/, ""));
        i += 1;
      }
      blocks.push({ kind: "ul", items });
      continue;
    }

    // Ordered list
    if (/^\d+[.)]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+[.)]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+[.)]\s+/, ""));
        i += 1;
      }
      blocks.push({ kind: "ol", items });
      continue;
    }

    // Paragraph (coalesce consecutive plain lines)
    const paraLines: string[] = [trimmed];
    i += 1;
    while (i < lines.length) {
      const next = lines[i].trim();
      if (
        !next ||
        /^```/.test(next) ||
        /^(?:-{3,}|\*{3,}|_{3,})$/.test(next) ||
        /^#{1,6}\s+/.test(next) ||
        /^>\s?/.test(next) ||
        /^(?:[-*•])\s+/.test(next) ||
        /^\d+[.)]\s+/.test(next) ||
        (next.includes("|") && i + 1 < lines.length && parseTableDivider(lines[i + 1]) !== null)
      ) {
        break;
      }
      paraLines.push(next);
      i += 1;
    }
    blocks.push({ kind: "paragraph", text: paraLines.join(" ") });
  }

  return blocks;
}

function renderInline(tokens: readonly InlineToken[], keyPrefix: string): ReactNode[] {
  return tokens.map((tok, idx) => {
    const key = `${keyPrefix}-${idx}`;
    if (tok.kind === "text") return tok.text;
    if (tok.kind === "code") {
      return (
        <code
          key={key}
          className="rounded border border-[var(--rule)] bg-[var(--surface-control)] px-1.5 py-0.5 font-mono text-[0.88em] text-[var(--text-primary)]"
        >
          {tok.text}
        </code>
      );
    }
    if (tok.kind === "bold") {
      return (
        <strong key={key} className="font-semibold text-[var(--text-primary)]">
          {renderInline(tok.children, key)}
        </strong>
      );
    }
    if (tok.kind === "italic") {
      return (
        <em key={key} className="italic">
          {renderInline(tok.children, key)}
        </em>
      );
    }
    return (
      <a
        key={key}
        href={tok.href}
        target="_blank"
        rel="noopener noreferrer"
        className="text-[var(--accent)] underline underline-offset-2"
      >
        {tok.text}
      </a>
    );
  });
}

const ALIGN_CLS: Record<TableAlign, string> = {
  left: "text-left",
  center: "text-center",
  right: "text-right",
};

/** 判斷欄位是否為短數值／變化格（不換行並採等寬字體），長文備註欄則允許安全換行。 */
function isCompactCell(text: string): boolean {
  const plain = text.replace(/\*\*/g, "").replace(/`/g, "").trim();
  return plain.length <= 16;
}

/**
 * 安全 Markdown 渲染元件（RB-16 混合方向升級版）：
 * - 完全使用純 React 元素繪製，不使用 `dangerouslySetInnerHTML`，無 XSS 注入風險；
 * - 完整支援 GFM Markdown 表格（含多欄數據比較表），內建 `overflow-x-auto` 容器，390px 手機絕不水平破版。
 */
export function SafeMarkdown({ markdown }: { markdown: string }) {
  const blocks = parseMarkdownBlocks(markdown);
  if (blocks.length === 0) return null;

  return (
    <div className="min-w-0 max-w-full space-y-3 text-[13.5px] leading-[1.6] text-[var(--text-secondary)]">
      {blocks.map((b, idx) => {
        const key = `md-${idx}`;
        if (b.kind === "hr") {
          return <hr key={key} className="border-[var(--rule)]" />;
        }
        if (b.kind === "heading") {
          if (b.level === 1) {
            return (
              <h2 key={key} className="pt-1 text-[16px] font-semibold tracking-[-0.015em] text-[var(--text-primary)]">
                {renderInline(parseInlineTokens(b.text), key)}
              </h2>
            );
          }
          if (b.level === 2) {
            return (
              <h3
                key={key}
                className="border-t border-[var(--rule)] pt-2.5 text-[14.5px] font-semibold tracking-[-0.01em] text-[var(--text-primary)] first:border-t-0 first:pt-0.5"
              >
                {renderInline(parseInlineTokens(b.text), key)}
              </h3>
            );
          }
          return (
            <h4 key={key} className="pt-1 text-[13.5px] font-semibold text-[var(--text-primary)]">
              {renderInline(parseInlineTokens(b.text), key)}
            </h4>
          );
        }
        if (b.kind === "paragraph") {
          return <p key={key}>{renderInline(parseInlineTokens(b.text), key)}</p>;
        }
        if (b.kind === "blockquote") {
          return (
            <blockquote
              key={key}
              className="space-y-1 border-l-2 border-[var(--rule-strong)] pl-3 py-0.5 text-[12.5px] text-[var(--text-muted)]"
            >
              {b.lines.map((line, li) => (
                <p key={`${key}-q-${li}`}>{renderInline(parseInlineTokens(line), `${key}-q-${li}`)}</p>
              ))}
            </blockquote>
          );
        }
        if (b.kind === "ul") {
          return (
            <ul key={key} className="space-y-1.5">
              {b.items.map((item, li) => (
                <li key={`${key}-u-${li}`} className="flex items-start gap-2.5">
                  <span
                    className="mt-[8px] h-[5px] w-[5px] shrink-0 rounded-full bg-[var(--text-muted)]"
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1">
                    {renderInline(parseInlineTokens(item), `${key}-u-${li}`)}
                  </span>
                </li>
              ))}
            </ul>
          );
        }
        if (b.kind === "ol") {
          return (
            <ol key={key} className="space-y-1.5">
              {b.items.map((item, li) => (
                <li key={`${key}-o-${li}`} className="flex items-start gap-2">
                  <span className="min-w-[18px] shrink-0 font-mono text-[12px] font-medium text-[var(--text-muted)]">
                    {li + 1}.
                  </span>
                  <span className="min-w-0 flex-1">
                    {renderInline(parseInlineTokens(item), `${key}-o-${li}`)}
                  </span>
                </li>
              ))}
            </ol>
          );
        }
        if (b.kind === "code") {
          return (
            <pre
              key={key}
              className="max-w-full overflow-x-auto rounded-[12px] border border-[var(--rule)] bg-[var(--surface-control)] p-3 font-mono text-[12px] text-[var(--text-primary)]"
            >
              <code>{b.code}</code>
            </pre>
          );
        }
        return (
          <div key={key} className="space-y-1">
            <div className="w-full max-w-full overflow-x-auto rounded-[12px] border border-[var(--rule)] [-webkit-overflow-scrolling:touch]">
              <table className="w-full min-w-max border-collapse text-[12px] tabular-nums">
                <thead className="bg-[var(--surface-control)] text-[var(--text-muted)]">
                  <tr>
                    {b.headers.map((h, hi) => (
                      <th
                        key={`${key}-th-${hi}`}
                        className={`whitespace-nowrap border-b border-[var(--rule)] px-2.5 py-2 font-mono text-[11px] font-medium ${ALIGN_CLS[b.alignments[hi] ?? "left"]}`}
                      >
                        {renderInline(parseInlineTokens(h), `${key}-th-${hi}`)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--rule)] bg-[var(--bg)]">
                  {b.rows.map((row, ri) => (
                    <tr key={`${key}-tr-${ri}`}>
                      {row.map((cell, ci) => {
                        const compact = isCompactCell(cell);
                        const isFirst = ci === 0;
                        return (
                          <td
                            key={`${key}-td-${ri}-${ci}`}
                            className={`px-2.5 py-2 align-top ${ALIGN_CLS[b.alignments[ci] ?? "left"]} ${
                              compact ? "whitespace-nowrap" : "min-w-[140px] max-w-[220px] whitespace-normal"
                            } ${isFirst ? "font-medium text-[var(--text-primary)]" : "font-mono text-[var(--text-secondary)]"}`}
                          >
                            {renderInline(parseInlineTokens(cell), `${key}-td-${ri}-${ci}`)}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {b.headers.length >= 4 && (
              <p className="text-right font-mono text-[10.5px] text-[var(--text-dim)]">
                左右滑動檢視完整欄位
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}
