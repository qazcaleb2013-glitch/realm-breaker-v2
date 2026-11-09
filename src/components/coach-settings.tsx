"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CoachChrome } from "@/components/coach-nav";
import { CoachStudents } from "@/components/coach-students";
import { api } from "@/lib/api-client";
import { ARTICLE_KINDS } from "@/lib/articles";
import type { Article, ArticleKind } from "@/lib/domain";

export function CoachSettings() {
  const router = useRouter();

  async function logout() {
    await api("/api/auth/logout", { method: "POST" });
    router.replace("/");
  }

  return (
    <CoachChrome title="設定">
      <div className="grid gap-3">
        <Link href="/coach/news" className="glass-card flex h-12 items-center px-4 text-[15px]">
          訓練新聞
        </Link>
        <Link href="/coach/calendar" className="glass-card flex h-12 items-center px-4 text-[15px]">
          比賽月曆
        </Link>
        <button type="button" className="glass-card h-12 text-[15px]" onClick={() => void logout()}>
          登出
        </button>
      </div>
      <ArticleDesk />
      <CoachStudents />
    </CoachChrome>
  );
}

function ArticleDesk() {
  const [articles, setArticles] = useState<Article[]>([]);
  const [focus, setFocus] = useState("");
  const [title, setTitle] = useState("");
  const [summaryZh, setSummaryZh] = useState("");
  const [sourceName, setSourceName] = useState("");
  const [sourceUrl, setSourceUrl] = useState("https://");
  const [kind, setKind] = useState<ArticleKind>("coach_view");
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [status, setStatus] = useState<"draft" | "published">("draft");
  const [message, setMessage] = useState<string | null>(null);

  async function reload() {
    const feed = await api<{ articles: Article[]; weeklyFocus: string }>("/api/learn");
    setArticles(feed.articles);
    setFocus(feed.weeklyFocus);
  }

  useEffect(() => {
    void reload().catch(() => setMessage("讀不到文章"));
  }, []);

  async function save(extra: Record<string, unknown> = {}) {
    setMessage(null);
    try {
      const saved = await api<{ articles: Article[]; weeklyFocus: string }>("/api/coach/articles", {
        method: "POST",
        body: JSON.stringify({ id: currentId, title, summaryZh, sourceName, sourceUrl, kind, status, weeklyFocus: focus, ...extra }),
      });
      setArticles(saved.articles);
      setFocus(saved.weeklyFocus);
      setMessage("已存成草稿");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "沒有存進去");
    }
  }

  return (
    <section className="glass-card grid gap-3 px-4 py-4">
      <h2 className="text-[24px] leading-tight font-semibold">學習文章</h2>
      <p className="text-[12px] text-muted-foreground">只手寫。草稿學生看不到。不抓新聞。</p>
      <label className="grid gap-1 text-[12px] text-muted-foreground">
        本週重點（最多三句）
        <textarea value={focus} onChange={(event) => setFocus(event.target.value)} className="min-h-16 rounded-lg border border-[#2a2a2f] bg-[#1c1c20] px-3 py-2 text-[15px] text-foreground" />
      </label>
      <input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="標題" className="h-11 rounded-lg border border-[#2a2a2f] bg-[#1c1c20] px-3 text-[15px]" />
      <textarea value={summaryZh} onChange={(event) => setSummaryZh(event.target.value)} placeholder="中文摘要" className="min-h-20 rounded-lg border border-[#2a2a2f] bg-[#1c1c20] px-3 py-2 text-[15px]" />
      <input value={sourceName} onChange={(event) => setSourceName(event.target.value)} placeholder="來源名稱" className="h-11 rounded-lg border border-[#2a2a2f] bg-[#1c1c20] px-3 text-[15px]" />
      <input value={sourceUrl} onChange={(event) => setSourceUrl(event.target.value)} placeholder="https://" className="h-11 rounded-lg border border-[#2a2a2f] bg-[#1c1c20] px-3 text-[15px]" />
      <select value={kind} onChange={(event) => setKind(event.target.value as ArticleKind)} className="h-11 rounded-lg border border-[#2a2a2f] bg-[#1c1c20] px-3 text-[15px]">
        {ARTICLE_KINDS.map((item) => <option key={item.key} value={item.key}>{item.label}</option>)}
      </select>
      <button type="button" className="h-11 rounded-xl bg-brand text-[15px] text-black" onClick={() => void save()}>存草稿</button>
      {message ? <p className="text-[12px]">{message}</p> : null}
      <ul className="grid gap-2">
        {articles.map((article) => (
          <li key={article.id} className="flex items-center justify-between gap-3 text-[12px]">
            <span>{article.status === "draft" ? "草稿" : "已發布"} · {article.title}</span>
            <button type="button" className="text-muted-foreground" onClick={() => { setCurrentId(article.id); setTitle(article.title); setSummaryZh(article.summaryZh); setSourceName(article.sourceName); setSourceUrl(article.sourceUrl); setKind(article.kind); setStatus(article.status); }}>編輯</button>
            {article.status === "draft" ? (
              <button type="button" className="text-brand" onClick={() => void save({ id: article.id, title: article.title, summaryZh: article.summaryZh, sourceName: article.sourceName, sourceUrl: article.sourceUrl, kind: article.kind, action: "publish" })}>發布</button>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
