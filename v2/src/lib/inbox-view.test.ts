import { describe, expect, it } from "vitest";
import type { InboxItem } from "@/lib/inbox";
import {
  categoryOfInboxItem,
  cleanInboxText,
  filterInboxItems,
  formatRelativeTime,
  sortInboxItems,
} from "@/lib/inbox-view";

const NOW = Date.parse("2026-12-31T06:00:00.000Z");

describe("formatRelativeTime", () => {
  it("空白、undefined、null 或非法時間字串回傳空字串，絕不回傳 NaN 天前", () => {
    expect(formatRelativeTime("", NOW)).toBe("");
    expect(formatRelativeTime("   ", NOW)).toBe("");
    expect(formatRelativeTime(null, NOW)).toBe("");
    expect(formatRelativeTime(undefined, NOW)).toBe("");
    expect(formatRelativeTime("not-a-date", NOW)).toBe("");
    expect(formatRelativeTime("2026/99/99", NOW)).toBe("");
  });

  it("正確格式化剛剛、分鐘前、小時前、天前，且未來時間視為剛剛", () => {
    expect(formatRelativeTime("2026-12-31T05:59:45.000Z", NOW)).toBe("剛剛");
    expect(formatRelativeTime("2026-12-31T06:05:00.000Z", NOW)).toBe("剛剛");
    expect(formatRelativeTime("2026-12-31T05:48:00.000Z", NOW)).toBe("12 分鐘前");
    expect(formatRelativeTime("2026-12-31T03:00:00.000Z", NOW)).toBe("3 小時前");
    expect(formatRelativeTime("2026-12-29T06:00:00.000Z", NOW)).toBe("2 天前");
  });

  it("支援純日期 YYYY-MM-DD 與空白分隔日期時間字串", () => {
    expect(formatRelativeTime("2026-12-29", NOW)).toBe("2 天前");
    expect(formatRelativeTime("2026-12-31 05:30:00Z", NOW)).toBe("30 分鐘前");
  });
});

describe("sortInboxItems & filterInboxItems", () => {
  const sample: InboxItem[] = [
    { key: "feel", kind: "feeling", studentId: "s1", text: "💪 林佳穎 練完 W6 D3", at: "2026-12-31T05:50:00Z", href: "/coach?studentId=s1" },
    { key: "rep", kind: "weekly-report", studentId: "s1", text: "📊 林佳穎 學員週報已出爐", at: "2026-12-31T05:40:00Z", href: "/coach/report?studentId=s1", tag: "週報" },
    { key: "q1", kind: "question", studentId: "s2", text: "💬 陳柏宇：第三組可上 167.5 嗎？", at: "2026-12-31T05:45:00Z", href: "/coach?studentId=s2" },
    { key: "pain", kind: "pain", studentId: "s3", text: "🩹 吳宗翰 下背不適 3 天", at: "2026-12-30T12:00:00Z", href: "/coach?studentId=s3", tag: "注意" },
    { key: "rpe", kind: "rpe", studentId: "s3", text: "⚠️ 吳宗翰 硬舉 RPE 9.5", at: "2026-12-30T08:00:00Z", href: "/coach/plan?studentId=s3", tag: "偏高" },
    { key: "bad-ts", kind: "pr", studentId: "s1", text: "🏆 林佳穎 新紀錄", at: "invalid-date", href: "/coach?studentId=s1" },
  ];

  it("依風險優先順序排列，疼痛與 RPE 警示置頂，日常完課置後", () => {
    const sorted = sortInboxItems(sample);
    expect(sorted.map((x) => x.key)).toEqual(["pain", "rpe", "q1", "rep", "bad-ts", "feel"]);
  });

  it("依分類正確篩選警示、提問、週報", () => {
    expect(filterInboxItems(sample, "alert").map((x) => x.key)).toEqual(["pain", "rpe"]);
    expect(filterInboxItems(sample, "question").map((x) => x.key)).toEqual(["q1"]);
    expect(filterInboxItems(sample, "report").map((x) => x.key)).toEqual(["rep"]);
    expect(categoryOfInboxItem({ ...sample[0], tag: "狀況差" })).toBe("alert");
  });

  it("清理前導表情圖示並保留核心中文內容", () => {
    expect(cleanInboxText("⚠️ 吳宗翰 硬舉 RPE 9.5")).toBe("吳宗翰 硬舉 RPE 9.5");
    expect(cleanInboxText("陳柏宇 提問")).toBe("陳柏宇 提問");
  });
});
