"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api-client";
import { ARTICLE_KINDS, focusSentences } from "@/lib/articles";
import type { Article, ArticleKind } from "@/lib/domain";

type Feed = { weeklyFocus: string; articles: Article[] };

/** 教練手寫的學習文章（已發布）與本週重點。沒有內容就不顯示。 */
export function CoachArticles() {
  const [feed, setFeed] = useState<Feed>({ weeklyFocus: "", articles: [] });
  const [kind, setKind] = useState<ArticleKind | "all">("all");

  useEffect(() => {
    let active = true;
    api<Feed>("/api/learn")
      .then((next) => {
        if (active) setFeed(next);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const focus = focusSentences(feed.weeklyFocus);
  const articles = feed.articles.filter((a) => kind === "all" || a.kind === kind);
  if (feed.articles.length === 0 && focus.length === 0) return null;

  return (
    <>
      <div className="flex gap-2 overflow-x-auto [scrollbar-width:none]">
        {([{ key: "all", label: "全部" }, ...ARTICLE_KINDS] as { key: ArticleKind | "all"; label: string }[]).map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setKind(item.key)}
            className={`shrink-0 rounded-full border px-3 py-1 text-[12px] ${kind === item.key ? "border-brand text-brand" : "border-border text-muted-foreground"}`}
          >
            {item.label}
          </button>
        ))}
      </div>
      {focus.length > 0 ? (
        <section className="glass-card px-4 py-4">
          <h2 className="text-[15px] font-medium">本週重點</h2>
          {focus.map((s) => (
            <p key={s} className="mt-2 text-[15px] leading-6">{s}</p>
          ))}
        </section>
      ) : null}
      {articles.map((article) => (
        <article key={article.id} className="glass-card grid gap-2 px-4 py-4">
          <p className="text-[12px] text-muted-foreground">
            {ARTICLE_KINDS.find((i) => i.key === article.kind)?.label}
            {article.pick ? " · King 精選" : ""}
            {article.publishedAt ? ` · ${article.publishedAt.slice(0, 10)}` : ""}
          </p>
          <h2 className="text-[15px] font-medium">{article.title}</h2>
          <p className="text-[15px] leading-6">{article.summaryZh}</p>
          <a href={article.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-[12px] text-brand">
            看原文 · {article.sourceName}
          </a>
        </article>
      ))}
    </>
  );
}
