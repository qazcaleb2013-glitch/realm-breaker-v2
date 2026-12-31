import type { InboxItem } from "@/lib/inbox";

export type InboxFilter = "all" | "alert" | "question" | "report";

/**
 * 安全解析 ISO 或日期字串為毫秒時間戳；不合法格式一律回傳 NaN，由上層妥善兜底。
 */
export function parseInboxTimestamp(raw: string | null | undefined): number {
  if (!raw || typeof raw !== "string") return Number.NaN;
  const trimmed = raw.trim();
  if (!trimmed) return Number.NaN;
  // 純日期 YYYY-MM-DD 視為台北時間中午，避免跨時區漂移或瀏覽器解析差異
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return Date.parse(`${trimmed}T12:00:00+08:00`);
  }
  // 空白分隔日期時間（例如 "2026-12-30 09:15:00"）正規化為 ISO 格式
  const normalized = /^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}/.test(trimmed)
    ? trimmed.replace(/\s+/, "T")
    : trimmed;
  return Date.parse(normalized);
}

/**
 * 將事件時間格式化為相對時間（例如「剛剛」、「12 分鐘前」、「3 小時前」、「2 天前」）。
 * 若傳入空白、null、undefined 或無效格式，回傳空字串，絕不出現「NaN 天前」。
 */
export function formatRelativeTime(iso: string | null | undefined, nowMs = Date.now()): string {
  const ts = parseInboxTimestamp(iso);
  if (!Number.isFinite(ts) || !Number.isFinite(nowMs)) return "";
  const diffMs = nowMs - ts;
  if (diffMs < 60_000) return "剛剛";
  const mins = Math.round(diffMs / 60_000);
  if (mins < 60) return `${mins} 分鐘前`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} 小時前`;
  const days = Math.round(mins / 1440);
  return `${days} 天前`;
}

export function categoryOfInboxItem(item: InboxItem): Exclude<InboxFilter, "all"> | "other" {
  switch (item.kind) {
    case "pain":
    case "deload":
    case "rpe":
    case "adjustment":
    case "stall":
    case "competition":
    case "plan":
      return "alert";
    case "question":
    case "video":
      return "question";
    case "weekly-report":
      return "report";
    case "feeling":
      return item.tag === "狀況差" ? "alert" : "other";
    case "pr":
    default:
      return "other";
  }
}

export function priorityOfInboxItem(item: InboxItem): number {
  switch (item.kind) {
    case "pain":
      return 0;
    case "deload":
    case "rpe":
    case "adjustment":
      return 1;
    case "question":
    case "video":
      return 2;
    case "weekly-report":
      return 3;
    case "stall":
    case "plan":
    case "competition":
      return 4;
    case "feeling":
      return item.tag === "狀況差" ? 2 : 6;
    case "pr":
    default:
      return 5;
  }
}

/**
 * 依緊急優先順序排列（不適警示 > 減量/RPE/調整 > 學員提問 > 新出爐週報 > 停練/排課/比賽 > PR/完課回報）；
 * 同優先級內依時間新到舊排列，無效時間安全置後。
 */
export function sortInboxItems(items: readonly InboxItem[]): InboxItem[] {
  return [...items].sort((a, b) => {
    const pDiff = priorityOfInboxItem(a) - priorityOfInboxItem(b);
    if (pDiff !== 0) return pDiff;
    const ta = parseInboxTimestamp(a.at);
    const tb = parseInboxTimestamp(b.at);
    const va = Number.isFinite(ta) ? ta : -Infinity;
    const vb = Number.isFinite(tb) ? tb : -Infinity;
    return vb - va;
  });
}

export function filterInboxItems(items: readonly InboxItem[], filter: InboxFilter): InboxItem[] {
  if (filter === "all") return [...items];
  return items.filter((item) => categoryOfInboxItem(item) === filter);
}

/** 移除開頭多餘的情緒圖示，讓收件匣改以清楚色點與文字呈現。 */
export function cleanInboxText(text: string): string {
  return text.replace(/^[\p{Extended_Pictographic}\uFE0F\u200D]+\s*/u, "").trim();
}
