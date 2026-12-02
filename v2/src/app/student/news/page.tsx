"use client";

import { useEffect, useState } from "react";
import { Card } from "@/components/shell";
import { api } from "@/lib/client";

interface Item { id: string; title: string; summary: string; body: string; kind: string; tested: string; sourceUrl: string; sourceName: string; date: string }

export default function News() {
  const [items, setItems] = useState<Item[] | null>(null);
  const [tab, setTab] = useState<"news" | "coach_view">("news");
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => { void api<{ items: Item[] }>("/api/news").then((r) => setItems(r.items)); }, []);
  if (!items) return <p className="py-10 text-center text-muted">讀取中…</p>;
  const shown = items.filter((i) => i.kind === tab);
  return (
    <div className="space-y-3 pb-6">
      <div className="flex gap-2">
        {([["news", "訓練新聞"], ["coach_view", "頂尖教練看法"]] as const).map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} className={`rounded-full border px-3 py-1 text-sm ${tab === k ? "border-brand bg-brand text-white" : "border-line bg-card"}`}>{l}</button>
        ))}
      </div>
      {shown.map((i) => (
        <Card key={i.id}>
          <button className="w-full text-left" onClick={() => setOpen(open === i.id ? null : i.id)}>
            <h2 className="font-bold">{i.title}</h2>
            <p className="text-xs text-muted">{i.date}　{i.sourceName}{i.tested === "enhanced" ? "　非藥檢賽事" : ""}</p>
            <p className="mt-1 text-sm">{i.summary}</p>
          </button>
          {open === i.id && (
            <div className="mt-3 space-y-2 border-t border-line pt-3 text-sm">
              {(i.body || i.summary).split(/\n\n+/).map((p, n) => <p key={n}>{p}</p>)}
              {/^https?:\/\//.test(i.sourceUrl) && <a className="text-brand underline" href={i.sourceUrl} target="_blank" rel="noreferrer noopener">原文</a>}
            </div>
          )}
        </Card>
      ))}
      {shown.length === 0 && <Card className="text-center text-muted">這一類目前沒有內容。</Card>}
    </div>
  );
}
