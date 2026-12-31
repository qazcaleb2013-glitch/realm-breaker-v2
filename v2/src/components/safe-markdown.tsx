import type { ReactNode } from "react";

export type InlineToken =
  | { kind: "text"; text: string }
  | { kind: "bold"; children: InlineToken[] }
  | { kind: "italic"; children: InlineToken[] }
  | { kind: "code"; text: string }
  | { kind: "link"; text: string; href: string };

export type MarkdownBlock =
  | { kind: "heading"; level: 1 | 2 | 3 | 4; text: string }
  | { kind: "paragraph"; text: string }
  | { kind: "ul"; items: string[] }
  | { kind: "ol"; items: string[] }
  | { kind: "blockquote"; lines: string[] }
  | { kind: "code"; language: string; code: string }
  | { kind: "table"; headers: string[]; rows: string[][] }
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

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return trimmed.split("|").map((cell) => cell.trim());
}

function isTableDivider(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes("|")) return false;
  const cells = splitTableRow(trimmed);
  return cells.length > 0 && cells.every((c) => /^:?-{3,}:?$/.test(c));
}

/** 將 Markdown 純文字解析為結構化區塊（純函式，方便單元測試驗證安全性）。 */
export function parseMarkdownBlocks(markdown: string): MarkdownBlock[] {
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
    if (trimmed.includes("|") && i + 1 < lines.length && isTableDivider(lines[i + 1])) {
      const headers = splitTableRow(raw);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i].trim().includes("|") && lines[i].trim() !== "") {
        rows.push(splitTableRow(lines[i]));
        i += 1;
      }
      blocks.push({ kind: "table", headers, rows });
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
        (next.includes("|") && i + 1 < lines.length && isTableDivider(lines[i + 1]))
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
        <code key={key} className="rounded bg-sub px-1.5 py-0.5 font-mono text-[0.9em] text-brand">
          {tok.text}
        </code>
      );
    }
    if (tok.kind === "bold") {
      return (
        <strong key={key} className="font-bold text-ink">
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
        className="text-brand underline underline-offset-2"
      >
        {tok.text}
      </a>
    );
  });
}

/**
 * 安全 Markdown 渲染元件：完全使用純 React 元素繪製，不使用 `dangerouslySetInnerHTML`，
 * 任何原始 HTML（如 `<script>`、`<img onerror=...>`）一律視為純文字輸出，無 XSS 注入風險。
 */
export function SafeMarkdown({ markdown }: { markdown: string }) {
  const blocks = parseMarkdownBlocks(markdown);
  return (
    <div className="space-y-2.5 text-sm leading-relaxed text-ink">
      {blocks.map((b, idx) => {
        const key = `md-${idx}`;
        if (b.kind === "hr") {
          return <hr key={key} className="border-line" />;
        }
        if (b.kind === "heading") {
          const cls =
            b.level === 1
              ? "text-base font-black text-brand pt-1"
              : b.level === 2
                ? "text-sm font-extrabold text-brand pt-1"
                : "text-sm font-bold text-ink pt-0.5";
          return (
            <h3 key={key} className={cls}>
              {renderInline(parseInlineTokens(b.text), key)}
            </h3>
          );
        }
        if (b.kind === "paragraph") {
          return <p key={key}>{renderInline(parseInlineTokens(b.text), key)}</p>;
        }
        if (b.kind === "blockquote") {
          return (
            <blockquote
              key={key}
              className="rounded-r-lg border-l-2 border-brand bg-bg/80 px-3 py-2 text-xs text-muted space-y-1"
            >
              {b.lines.map((line, li) => (
                <p key={`${key}-q-${li}`}>{renderInline(parseInlineTokens(line), `${key}-q-${li}`)}</p>
              ))}
            </blockquote>
          );
        }
        if (b.kind === "ul") {
          return (
            <ul key={key} className="space-y-1 pl-1">
              {b.items.map((item, li) => (
                <li key={`${key}-u-${li}`} className="flex items-start gap-2">
                  <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-brand" aria-hidden />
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
            <ol key={key} className="space-y-1 pl-1">
              {b.items.map((item, li) => (
                <li key={`${key}-o-${li}`} className="flex items-start gap-2">
                  <span className="font-mono text-xs font-bold text-brand">{li + 1}.</span>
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
              className="overflow-x-auto rounded-lg border border-line bg-bg p-2.5 font-mono text-xs text-ink"
            >
              <code>{b.code}</code>
            </pre>
          );
        }
        return (
          <div key={key} className="overflow-x-auto rounded-lg border border-line">
            <table className="w-full border-collapse text-xs">
              <thead className="bg-sub text-left text-muted">
                <tr>
                  {b.headers.map((h, hi) => (
                    <th key={`${key}-th-${hi}`} className="border-b border-line px-2.5 py-1.5 font-bold">
                      {renderInline(parseInlineTokens(h), `${key}-th-${hi}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line bg-bg/60">
                {b.rows.map((row, ri) => (
                  <tr key={`${key}-tr-${ri}`}>
                    {row.map((cell, ci) => (
                      <td key={`${key}-td-${ri}-${ci}`} className="px-2.5 py-1.5">
                        {renderInline(parseInlineTokens(cell), `${key}-td-${ri}-${ci}`)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      })}
    </div>
  );
}
