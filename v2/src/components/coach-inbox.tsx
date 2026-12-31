"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Card } from "@/components/shell";
import { api, useRemote } from "@/lib/client";
import type { InboxItem } from "@/lib/inbox";
import {
  categoryOfInboxItem,
  cleanInboxText,
  filterInboxItems,
  formatRelativeTime,
  sortInboxItems,
  type InboxFilter,
} from "@/lib/inbox-view";

const LIVE = new Set(["competition", "plan"]);
const PREVIEW_COUNT = 3;

function dotColor(item: InboxItem): string {
  switch (item.kind) {
    case "pain":
    case "deload":
    case "rpe":
    case "adjustment":
      return "bg-[#ef4444]";
    case "stall":
    case "plan":
    case "competition":
      return "bg-warn";
    case "question":
    case "video":
      return "bg-brand";
    case "weekly-report":
    case "pr":
      return "bg-ok";
    case "feeling":
      return item.tag === "狀況差" ? "bg-[#ef4444]" : "bg-muted";
    default:
      return "bg-muted";
  }
}

/**
 * 總覽「今天要處理」優先收件匣（對照 mockup 03-coach-overview.html）：
 * - 依優先順序排列（不適警示 > 減量/RPE > 學員提問 > 新出爐週報 > 日常紀錄）；
 * - 預設收合顯示前 3 筆，附分類篩選膠囊（全部 / 警示 / 提問 / 週報）與展開其餘筆數切換；
 * - 徹底修復無效時間造成的 NaN 天前問題。
 */
export function CoachInbox({
  items: externalItems,
  onMarkDone,
}: {
  items?: InboxItem[];
  onMarkDone?: (key: string) => Promise<void> | void;
}) {
  const { data, reload } = useRemote(
    () => (externalItems ? Promise.resolve(null) : api<{ items: InboxItem[] }>("/api/coach/inbox")),
    externalItems ? "inbox-ext" : "inbox",
  );
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState<InboxFilter>("all");
  const [expanded, setExpanded] = useState(false);

  const rawItems = externalItems ?? data?.items ?? null;

  const sorted = useMemo(() => {
    if (!rawItems) return [];
    return sortInboxItems(rawItems.filter((i) => !hidden.has(i.key)));
  }, [rawItems, hidden]);

  const counts = useMemo(() => {
    let alert = 0;
    let question = 0;
    let report = 0;
    for (const item of sorted) {
      const c = categoryOfInboxItem(item);
      if (c === "alert") alert++;
      else if (c === "question") question++;
      else if (c === "report") report++;
    }
    return { all: sorted.length, alert, question, report };
  }, [sorted]);

  const filtered = useMemo(() => filterInboxItems(sorted, filter), [sorted, filter]);
  const visible = expanded ? filtered : filtered.slice(0, PREVIEW_COUNT);
  const restCount = Math.max(0, filtered.length - visible.length);

  async function done(key: string) {
    setHidden((h) => new Set(h).add(key));
    try {
      if (onMarkDone) {
        await onMarkDone(key);
      } else {
        await api("/api/coach/inbox", { body: { key } });
        reload();
      }
    } catch {
      setHidden((h) => {
        const n = new Set(h);
        n.delete(key);
        return n;
      });
    }
  }

  if (!rawItems) return null;

  const filterTabs: { id: InboxFilter; label: string; count: number }[] = [
    { id: "all", label: "全部", count: counts.all },
    { id: "alert", label: "警示", count: counts.alert },
    { id: "question", label: "提問", count: counts.question },
    { id: "report", label: "週報", count: counts.report },
  ];

  return (
    <Card className="p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-extrabold text-ink">今天要處理</h2>
          <span className="rounded-full border border-line bg-sub px-2 py-0.5 text-[11px] font-bold tabular-nums text-muted">
            {sorted.length} 筆
          </span>
        </div>
        <span className="text-[11px] text-muted">依優先順序排列</span>
      </div>

      {sorted.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5" role="tablist" aria-label="篩選待處理類別">
          {filterTabs.map((t) => {
            const active = filter === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setFilter(t.id);
                  setExpanded(false);
                }}
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold tabular-nums transition ${
                  active
                    ? "border-brand/50 bg-sub text-ink"
                    : "border-line bg-bg text-muted hover:text-ink"
                }`}
              >
                {t.label} {t.count}
              </button>
            );
          })}
        </div>
      )}

      {filtered.length === 0 ? (
        <p className="mt-2.5 text-xs text-muted">
          {sorted.length === 0 ? "目前沒有待處理項目，全部處理完成。" : "這個分類目前沒有待處理項目。"}
        </p>
      ) : (
        <ul className="mt-2 divide-y divide-line/80">
          {visible.map((i) => {
            const rel = LIVE.has(i.kind) ? "" : formatRelativeTime(i.at);
            const subParts = [rel, i.tag].filter(Boolean);
            return (
              <li key={i.key} className="flex items-center gap-2.5 py-2">
                <span className={`h-2 w-2 shrink-0 rounded-full ${dotColor(i)}`} aria-hidden="true" />
                <Link href={i.href} className="min-w-0 flex-1 hover:text-brand">
                  <span className="block text-[13px] font-semibold leading-snug text-ink">
                    {cleanInboxText(i.text)}
                  </span>
                  {subParts.length > 0 && (
                    <span className="mt-0.5 block text-[11px] text-muted">{subParts.join("・")}</span>
                  )}
                </Link>
                <button
                  type="button"
                  aria-label="標記已處理"
                  title="標記已處理"
                  onClick={() => void done(i.key)}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-line bg-sub text-xs font-extrabold text-muted hover:border-brand hover:text-brand"
                >
                  ✓
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {filtered.length > PREVIEW_COUNT && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="mt-1 w-full border-t border-line/80 pt-2 text-center text-xs font-bold text-muted hover:text-brand"
        >
          {expanded ? "收合待處理項目 ▴" : `展開其餘 ${restCount} 筆（含日常完課紀錄）▾`}
        </button>
      )}
    </Card>
  );
}
