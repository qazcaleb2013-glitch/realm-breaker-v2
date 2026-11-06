"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AppHeader } from "@/components/app-header";
import { CoachNav } from "@/components/coach-nav";
import { PageEnter } from "@/components/page-enter";
import { api } from "@/lib/api-client";
import type { NewsFeed } from "@/lib/news/feed";
import { contentKindOf } from "@/lib/news/content-kind";

export const TESTED_BADGE = {
  tested: { label: "藥檢 (IPF/USAPL)", cls: "bg-success/15 text-success" },
  enhanced: { label: "藥物組／非藥檢", cls: "bg-destructive/12 text-destructive" },
  unknown: { label: "藥檢狀態未知", cls: "bg-white/[0.05] text-muted-foreground" },
} as const;
export const ENHANCED_DEFAULT_NOTE = "非藥檢選手（藥物組），成績與訓練量不宜直接和藥檢選手比較。";

type SessionResponse = { user: { role: "student" | "coach"; name: string } | null };

export function NewsBoard({ role }: { role: "student" | "coach" }) {
  const router = useRouter();
  const [feed, setFeed] = useState<NewsFeed | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [key, setKey] = useState(0);
  const [tab, setTab] = useState<"news" | "coach_view">("news");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const session = await api<SessionResponse>("/api/auth/session");
      if (!session.user) return router.replace("/");
      const data = await api<{ feed: NewsFeed | null }>("/api/news");
      setFeed(data.feed);
    } catch (e) {
      setError(e instanceof Error ? e.message : "讀取失敗");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch the news feed after paint
    void load();
  }, [load]);

  async function logout() {
    await api("/api/auth/logout", { method: "POST" });
    router.replace("/");
  }

  const allItems = feed?.items ?? [];
  const newsCount = allItems.filter((i) => contentKindOf(i) === "news").length;
  const coachCount = allItems.length - newsCount;
  const items = allItems.filter((i) => contentKindOf(i) === tab);
  return (
    <PageEnter className="flex min-h-full flex-col" remountKey={key}>
      <AppHeader
        title="訓練新聞"
        meta={feed ? `${feed.date} · 來源 ${feed.source_agent}` : "IPF 每日新聞"}
        studentNav={role === "student"}
        busy={loading}
        onRefresh={() => { setKey((k) => k + 1); void load(); }}
        onLogout={() => void logout()}
      />
      <main className="mx-auto grid w-full max-w-3xl flex-1 content-start gap-3 px-4 py-6">
        {role === "coach" ? <CoachNav /> : null}
        {feed?.days_to_sheffield_v !== undefined ? (
          <section className="glass-card p-4 text-sm">
            距離 Sheffield V（{feed.sheffield_v_date}）還有 <b className="text-brand">{feed.days_to_sheffield_v}</b> 天
          </section>
        ) : null}
        <div role="tablist" className="glass-card flex gap-1 p-1 text-sm">
          {([["news", "訓練新聞", newsCount], ["coach_view", "頂尖教練看法", coachCount]] as const).map(([k, label, n]) => (
            <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
              className={`flex-1 rounded-lg px-3 py-2 font-medium ${tab === k ? "bg-white text-black" : "text-muted-foreground"}`}>
              {label}（{n}）
            </button>
          ))}
        </div>
        {loading ? <p className="text-sm text-muted-foreground">正在讀取新聞…</p> : null}
        {error ? <p className="text-sm text-destructive" role="alert">{error}</p> : null}
        {!loading && !error && items.length === 0 ? (
          <section className="glass-card p-6 text-center text-sm text-muted-foreground">{tab === "news" ? "今天還沒有新的訓練新聞。" : "今天還沒有新的教練看法。"}</section>
        ) : null}
        {items.map((item) => {
          const fact = item.fact_or_inference === "fact";
          const ts = item.tested_status === "tested" || item.tested_status === "enhanced" ? item.tested_status : "unknown";
          const badge = TESTED_BADGE[ts];
          const note = ts === "enhanced" ? (item.tested_note?.trim() || ENHANCED_DEFAULT_NOTE) : item.tested_note?.trim();
          return (
            <article key={item.id} className="glass-card relative grid gap-2 p-4 transition  sm:p-5">
              <div className="flex items-start justify-between gap-3">
                <h2 className="text-[15px] font-semibold leading-6">
                  <Link href={`/${role}/news/${encodeURIComponent(item.id)}`} className="after:absolute after:inset-0 after:content-['']">
                    {item.title_zh || item.title}
                  </Link>
                </h2>
                <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${fact ? "bg-success/15 text-success" : "bg-warning/15 text-warning"}`}>
                  {fact ? "事實" : "推論"}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${badge.cls}`}>{badge.label}</span>
                {note ? (
                  <span className={`text-xs leading-5 ${ts === "enhanced" ? "font-medium text-destructive" : "text-muted-foreground"}`}>
                    {ts === "enhanced" ? "⚠ 備註：" : ""}{note}
                  </span>
                ) : null}
              </div>
              <p className="line-clamp-3 text-sm leading-6">{item.summary}</p>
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
              <div className="flex items-center justify-between gap-3 text-xs">
                <a href={item.source_url} target="_blank" rel="noopener noreferrer" className="relative z-10 text-brand hover:underline">
                  {item.source_name} · {item.source_date} ↗
                </a>
                <span className="text-brand">閱讀全文 →</span>
              </div>
            </article>
          );
        })}
      </main>
    </PageEnter>
  );
}
