import { describe, expect, it } from "vitest";
import { cycleOptionLabel, cycleStartChoices, fmtDate, publishNotice, readStoredWeek, startWeekWarnings, weekRange, writeStoredWeek } from "./plan-nav";

const c = (id: string, startWeek: string, weeks: number, name = id) => ({ id, name, startWeek, weeks });

describe("開新週期的起點", () => {
  it("提供本週與接在最後週期後面兩個選擇", () => {
    const cycles = [c("a", "2026-12-07", 1), c("b", "2026-12-14", 12)];
    expect(cycleStartChoices(cycles, "2026-12-16")).toEqual({ thisWeek: "2026-12-14", afterLast: "2027-03-08" });
    expect(cycleStartChoices([], "2026-12-16")).toEqual({ thisWeek: "2026-12-14", afterLast: "2026-12-14" });
  });
  it("起點離今天很遠時提醒，避免課表排到幾個月後", () => {
    const w = startWeekWarnings("2027-03-08", 12, [c("b", "2026-12-14", 12, "高容量")], "2026-12-14");
    expect(w[0]).toContain("12 週後");
    expect(w[0]).toContain("2027/3/8");
    expect(w.some((s) => s.includes("重疊"))).toBe(false);
  });
  it("和既有週期重疊時提醒", () => {
    const w = startWeekWarnings("2026-12-14", 4, [c("b", "2026-12-14", 12, "高容量")], "2026-12-15");
    expect(w).toHaveLength(1);
    expect(w[0]).toContain("高容量");
  });
  it("本週開始、沒有重疊就沒有提醒", () => {
    expect(startWeekWarnings("2026-12-14", 4, [c("a", "2026-11-09", 4)], "2026-12-16")).toEqual([]);
  });
});

describe("日期顯示", () => {
  it("不同年要寫年份", () => {
    expect(fmtDate("2026-12-14", "2026-12-14")).toBe("12/14");
    expect(fmtDate("2027-03-08", "2026-12-14")).toBe("2027/3/8");
    expect(weekRange("2026-12-14", "2026-12-14")).toBe("12/14 至 12/20");
    expect(weekRange("2026-12-28", "2026-12-14")).toBe("12/28 至 2027/1/3");
    expect(weekRange("2027-03-08", "2026-12-14")).toBe("2027/3/8 至 3/14");
    expect(cycleOptionLabel(c("x", "2027-03-08", 12, "高容量耐受"), "2026-12-14")).toBe("高容量耐受（2027/3/8 起，12 週）");
  });
});

describe("發布成功的提示", () => {
  it("寫出哪一週、幾天，跨年要寫年份", () => {
    expect(publishNotice("2026-12-14", 5, "2026-12-14")).toBe("已發布 12/14 至 12/20 的課表，共 5 天，學員那邊已經看得到。");
    expect(publishNotice("2027-03-08", 4, "2026-12-14")).toBe("已發布 2027/3/8 至 3/14 的課表，共 4 天，學員那邊已經看得到。");
  });
});

describe("記住上次看的週", () => {
  it("12 小時內有效，過期或格式錯就不用", () => {
    const now = 1_000_000_000_000;
    const s = writeStoredWeek(null, "stu", "2027-03-08", now);
    expect(readStoredWeek(s, "stu", now + 1000)).toBe("2027-03-08");
    expect(readStoredWeek(s, "stu", now + 13 * 3600 * 1000)).toBeNull();
    expect(readStoredWeek(s, "other", now)).toBeNull();
    expect(readStoredWeek({ stu: { week: "bad", at: now } }, "stu", now)).toBeNull();
    expect(writeStoredWeek(s, "stu", null, now)).toEqual({});
  });
});
