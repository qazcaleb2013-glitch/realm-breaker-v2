import type { Article, ArticleKind, Database } from "@/lib/domain";

export const ARTICLE_KINDS: { key: ArticleKind; label: string }[] = [
  { key: "coach_view", label: "教練觀點" },
  { key: "plan", label: "訓練安排" },
  { key: "athlete", label: "選手動態" },
  { key: "podcast", label: "Podcast" },
];

export function safeSourceUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

export function visibleToStudent(articles: Article[] | undefined): Article[] {
  return (articles ?? []).filter((article) => article.status === "published");
}

export function focusSentences(text: string | undefined): string[] {
  const trimmed = (text ?? "").trim();
  if (!trimmed) return [];
  return trimmed.split(/(?<=。)/).map((part) => part.trim()).filter(Boolean).slice(0, 3);
}

export function readArticle(body: Record<string, unknown>, id: string): Article {
  const kind = ARTICLE_KINDS.some((item) => item.key === body.kind) ? (body.kind as ArticleKind) : null;
  const title = typeof body.title === "string" ? body.title.trim() : "";
  const summaryZh = typeof body.summaryZh === "string" ? body.summaryZh.trim() : "";
  const sourceName = typeof body.sourceName === "string" ? body.sourceName.trim() : "";
  const sourceUrl = typeof body.sourceUrl === "string" ? body.sourceUrl.trim() : "";
  if (!kind) throw new Error("分類不正確");
  if (!title || title.length > 120) throw new Error("標題不正確");
  if (!summaryZh || summaryZh.length > 800) throw new Error("摘要不正確");
  if (!sourceName || sourceName.length > 80) throw new Error("來源不正確");
  if (!safeSourceUrl(sourceUrl)) throw new Error("來源網址只接受 http 或 https");
  const status = body.status === "published" ? "published" : "draft";
  return {
    id,
    kind,
    title,
    summaryZh,
    sourceName,
    sourceUrl,
    publishedAt: status === "published" ? new Date().toISOString() : null,
    pick: body.pick === true,
    status,
  };
}

export function upsertArticle(db: Database, article: Article) {
  db.articles ??= [];
  const index = db.articles.findIndex((item) => item.id === article.id);
  if (index >= 0) db.articles[index] = article;
  else db.articles.push(article);
}
