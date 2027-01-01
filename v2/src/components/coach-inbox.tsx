"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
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
const PREVIEW_COUNT = 2;

function dotColor(item: InboxItem): string {
  switch (item.kind) {
    case "pain":
    case "deload":
    case "rpe":
    case "adjustment":
      return "bg-[var(--status-alert)]";
    case "stall":
    case "plan":
    case "competition":
    case "question":
    case "video":
      return "bg-[var(--status-watch)]";
    case "weekly-report":
    case "pr":
      return "bg-[var(--status-ok)]";
    case "feeling":
      return item.tag === "狀況差" ? "bg-[var(--status-alert)]" : "bg-[var(--status-watch)]";
    default:
      return "bg-[var(--status-watch)]";
  }
}

/**
 * 總覽「優先處理」收件匣（RB-16 混合方向）：
 * - 零外框 1px 細線區塊，以 6px 實心狀態點取代刺眼彩條；
 * - 篩選與已處理按鈕皆 >=44px 觸控尺寸，保留完整分類篩選與展開收合功能。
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
    <section aria-label="優先處理" className="border-b border-[var(--rule)] py-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="font-mono text-[11px] font-medium tracking-[0.09em] text-[var(--text-muted)]">
            優先處理
          </h2>
          {sorted.length > 0 && (
            <span className="font-mono text-[11px] text-[var(--text-dim)] tabular-nums">
              · {sorted.length} 筆
            </span>
          )}
        </div>
        <span className="font-mono text-[11px] text-[var(--text-muted)]">依優先序</span>
      </div>

      {sorted.length > 0 && (
        <div
          className="no-scrollbar mt-2 flex items-center gap-1.5 overflow-x-auto pb-0.5"
          role="tablist"
          aria-label="篩選待處理類別"
        >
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
                className={`inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-[12px] border px-3 text-[12.5px] font-medium tabular-nums transition ${
                  active
                    ? "border-[var(--text-primary)] bg-[var(--cta-bg)] text-[var(--cta-text)]"
                    : "border-[var(--border-control)] bg-[var(--surface-control)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                <span>{t.label}</span>
                <span className="font-mono text-[11.5px] opacity-80">{t.count}</span>
              </button>
            );
          })}
        </div>
      )}

      {filtered.length === 0 ? (
        <p className="mt-3 text-[13px] text-[var(--text-muted)]">
          {sorted.length === 0 ? "目前沒有待處理項目，全部處理完成。" : "這個分類目前沒有待處理項目。"}
        </p>
      ) : (
        <ul className="mt-1 divide-y divide-[var(--rule)]">
          {visible.map((i) => {
            const rel = LIVE.has(i.kind) ? "" : formatRelativeTime(i.at);
            const subParts = [rel, i.tag].filter(Boolean);
            return (
              <li key={i.key} className="flex min-h-[54px] items-center gap-3 py-2.5">
                <Link href={i.href} className="min-w-0 flex-1 py-0.5">
                  <div className="flex items-start gap-2">
                    <span
                      className={`mt-[7px] h-[6px] w-[6px] shrink-0 rounded-full ${dotColor(i)}`}
                      aria-hidden="true"
                    />
                    <span className="min-w-0 text-[15px] font-semibold leading-[1.38] text-[var(--text-primary)]">
                      {cleanInboxText(i.text)}
                    </span>
                  </div>
                  {subParts.length > 0 && (
                    <span className="mt-1 block pl-[14px] text-[12.5px] text-[var(--text-muted)]">
                      {subParts.join(" · ")}
                    </span>
                  )}
                </Link>
                <button
                  type="button"
                  aria-label="標記已處理"
                  title="標記已處理"
                  onClick={() => void done(i.key)}
                  className="rb-touch-btn h-[44px] w-[44px] shrink-0 text-[14px] font-medium"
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
          className="mt-1 flex min-h-[44px] w-full items-center justify-center border-t border-[var(--rule)] text-[12.5px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          {expanded ? "收合待處理項目 ▴" : `展開其餘 ${restCount} 筆 ▾`}
        </button>
      )}
    </section>
  );
}
