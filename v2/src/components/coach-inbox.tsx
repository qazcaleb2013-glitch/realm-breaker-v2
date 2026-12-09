"use client";

import Link from "next/link";
import { useState } from "react";
import { Card } from "@/components/shell";
import { api, useRemote } from "@/lib/client";
import type { InboxItem } from "@/lib/inbox";

function ago(iso: string): string {
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (m < 1) return "剛剛";
  if (m < 60) return `${m} 分鐘前`;
  if (m < 60 * 24) return `${Math.round(m / 60)} 小時前`;
  return `${Math.round(m / 1440)} 天前`;
}
const LIVE = new Set(["competition", "plan"]); // 這兩種是狀態，不顯示「多久前」

/** 總覽最上方：今天要處理的事。按 ✓ 處理完就消失。 */
export function CoachInbox() {
  const { data, reload } = useRemote(() => api<{ items: InboxItem[] }>("/api/coach/inbox"), "inbox");
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const items = (data?.items ?? []).filter((i) => !hidden.has(i.key));
  async function done(key: string) {
    setHidden((h) => new Set(h).add(key)); // 先拿掉，感覺比較快
    try { await api("/api/coach/inbox", { body: { key } }); } catch { setHidden((h) => { const n = new Set(h); n.delete(key); return n; }); }
    reload();
  }
  if (!data) return null;
  return (
    <Card>
      <h2 className="text-lg font-bold">今天要處理 {items.length > 0 && <span className="text-brand">{items.length}</span>}</h2>
      {items.length === 0 ? <p className="mt-1 text-sm text-muted">都處理完了 👍</p> : (
        <ul className="mt-2 divide-y divide-line">
          {items.map((i) => (
            <li key={i.key} className="flex items-center gap-2 py-2 text-sm">
              <Link href={i.href} className="min-w-0 flex-1 hover:text-brand">{i.text}</Link>
              {i.tag ? <span className="shrink-0 rounded-full bg-brand-soft px-2 py-0.5 text-[11px] text-brand">{i.tag}</span>
                : !LIVE.has(i.kind) && <span className="shrink-0 text-[11px] text-muted">{ago(i.at)}</span>}
              <button aria-label="處理完" title="處理完" onClick={() => done(i.key)} className="shrink-0 rounded-full border border-line px-2 py-0.5 text-xs text-muted hover:border-brand hover:text-brand">✓</button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
