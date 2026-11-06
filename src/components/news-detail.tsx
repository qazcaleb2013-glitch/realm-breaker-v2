"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AppHeader } from "@/components/app-header";
import { PageEnter } from "@/components/page-enter";
import { ENHANCED_DEFAULT_NOTE, TESTED_BADGE } from "@/components/news-board";
import { api } from "@/lib/api-client";
import type { NewsItem } from "@/lib/news/feed";

type SessionResponse = { user: { role: "student" | "coach"; name: string } | null };

export function NewsDetail({ role, id }: { role: "student" | "coach"; id: string }) {
  const router = useRouter();
  const [item, setItem] = useState<NewsItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const session = await api<SessionResponse>("/api/auth/session");
      if (!session.user) return router.replace("/");
      const data = await api<{ item: NewsItem }>(`/api/news/${encodeURIComponent(id)}`);
      setItem(data.item);
    } catch (e) {
      setError(e instanceof Error ? e.message : "讀取失敗");
    } finally {
      setLoading(false);
    }
  }, [router, id]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch the article after paint
    void load();
  }, [load]);

  async function logout() {
    await api("/api/auth/logout", { method: "POST" });
    router.replace("/");
  }

  const backHref = `/${role}/news`;
  const ts = item && (item.tested_status === "tested" || item.tested_status === "enhanced") ? item.tested_status : "unknown";
  const badge = TESTED_BADGE[ts];
  const note = item ? (ts === "enhanced" ? (item.tested_note?.trim() || ENHANCED_DEFAULT_NOTE) : item.tested_note?.trim()) : "";
  const paragraphs = item?.body_zh?.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean) ?? [];

  return (
    <PageEnter className="flex min-h-full flex-col">
      <AppHeader title="新聞內容" meta="IPF 每日新聞" studentNav={role === "student"} busy={loading}
        onRefresh={() => void load()} onLogout={() => void logout()} />
      <main className="mx-auto grid w-full max-w-3xl flex-1 content-start gap-3 px-4 py-6">
        <Link href={backHref} className="text-sm text-brand">← 返回訓練新聞</Link>
        {loading ? <p className="text-sm text-muted-foreground">正在讀取…</p> : null}
        {error ? <p className="text-sm text-destructive" role="alert">{error}</p> : null}
        {item ? (
          <article className="glass-card grid gap-3 p-4 sm:p-6">
            <h1 className="text-lg font-semibold leading-7">{item.title_zh || item.title}</h1>
            <div className="flex flex-wrap items-center gap-2">
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${item.fact_or_inference === "fact" ? "bg-success/15 text-success" : "bg-warning/15 text-warning"}`}>
                {item.fact_or_inference === "fact" ? "事實" : "推論"}
              </span>
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${badge.cls}`}>{badge.label}</span>
              {note ? (
                <span className={`text-xs leading-5 ${ts === "enhanced" ? "font-medium text-destructive" : "text-muted-foreground"}`}>
                  {ts === "enhanced" ? "⚠ 備註：" : ""}{note}
                </span>
              ) : null}
            </div>
            <p className="text-xs text-muted-foreground">{item.source_name} · {item.source_date}</p>
            {paragraphs.length ? (
              <div className="grid gap-3 text-[15px] leading-7">
                {paragraphs.map((p, i) => <p key={i} className="whitespace-pre-line">{p}</p>)}
              </div>
            ) : (
              <div className="grid gap-2">
                <p className="text-sm leading-6">{item.summary}</p>
                <p className="rounded-lg bg-white/[0.05] px-3 py-2 text-xs leading-5 text-muted-foreground">
                  這則新聞尚無完整中文內文，請點下方連結閱讀原文。
                </p>
              </div>
            )}
            {item.inference_note ? (
              <p className="rounded-lg bg-white/[0.05] px-3 py-2 text-xs leading-5 text-muted-foreground">分析：{item.inference_note}</p>
            ) : null}
            {item.athletes?.length ? (
              <div className="flex flex-wrap gap-1.5">
                {item.athletes.map((a) => (
                  <span key={a.name} className="rounded-full bg-brand/10 px-2.5 py-0.5 text-xs text-brand">
                    {a.name_zh || a.name}{a.weight_class_kg ? ` · ${a.weight_class_kg}kg` : ""}
                  </span>
                ))}
              </div>
            ) : null}
            <a href={item.source_url} target="_blank" rel="noopener noreferrer" className="text-sm text-brand hover:underline">
              閱讀原文：{item.source_name} ↗
            </a>
          </article>
        ) : null}
      </main>
    </PageEnter>
  );
}
