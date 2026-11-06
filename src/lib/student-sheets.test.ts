import { describe, expect, it } from "vitest";
import { createSeed } from "@/lib/seed";
import { WEEK_TAB } from "@/lib/week-tab";
import {
  KNOWN_STUDENT_SHEETS,
  ensureStudentSheetLinks,
  resolveStudentSheetUrl,
  sheetEditUrl,
} from "@/lib/student-sheets";

describe("student sheet links", () => {
  it("lists the 14 production students once each", () => {
    const names = KNOWN_STUDENT_SHEETS.map((row) => row.name);
    const ids = KNOWN_STUDENT_SHEETS.map((row) => row.spreadsheetId);
    expect(new Set(names).size).toBe(14);
    expect(new Set(ids).size).toBe(14);
    expect(names).toContain("Cheuk lun Wu");
    expect(names).toContain("仲哲");
  });

  it("prefers an existing sheetUrl, then spreadsheetId, then the sync link", () => {
    expect(
      resolveStudentSheetUrl({
        sheetUrl: "https://docs.google.com/spreadsheets/d/custom/edit",
        spreadsheetId: "other",
      }),
    ).toBe("https://docs.google.com/spreadsheets/d/custom/edit");
    expect(resolveStudentSheetUrl({ spreadsheetId: "abc" })).toBe(sheetEditUrl("abc"));
    expect(
      resolveStudentSheetUrl({
        sheet: { spreadsheetId: "from-sync", tab: "境界滅殺者.改", lastSyncedAt: null, lastError: null },
      }),
    ).toBe(sheetEditUrl("from-sync"));
    expect(resolveStudentSheetUrl({})).toBeNull();
  });

  it("fills local demo ids and named students without touching existing links or other data", () => {
    const db = createSeed();
    const zhongzhe = db.students.find((student) => student.id === "stu-zhongzhe");
    const guanlin = db.students.find((student) => student.id === "stu-guanlin");
    expect(zhongzhe?.spreadsheetId).toBe("14gERc0vcekcq9-LABbKwnRSMyRBTpZrPPrxzymp-5zQ");
    expect(zhongzhe?.sheetUrl).toBe(sheetEditUrl("14gERc0vcekcq9-LABbKwnRSMyRBTpZrPPrxzymp-5zQ"));
    expect(guanlin?.sheetUrl).toContain("18NzdiCzRSA_Zg3jzkIDNd8KeLoS35_AEURHbtWzx4Bs");

    zhongzhe!.spreadsheetId = "keep-this-id";
    zhongzhe!.sheetUrl = "https://docs.google.com/spreadsheets/d/keep-this-id/edit";
    db.students.push({
      id: "stu-lo",
      name: "Lo",
      coachId: "coach-king",
      trainingAgeMonths: 12,
      bodyweightKgBaseline: 80,
      progressionRule: "B",
      active: true,
    });
    db.students.push({
      id: "stu-kept",
      name: "不是名單上的人",
      coachId: "coach-king",
      trainingAgeMonths: 1,
      bodyweightKgBaseline: 70,
      progressionRule: "B",
      active: true,
      spreadsheetId: "already",
      sheetUrl: "https://example.test/sheet",
    });
    const dayCount = db.days.length;
    const userCount = db.users.length;

    ensureStudentSheetLinks(db);
    ensureStudentSheetLinks(db);

    expect(zhongzhe?.spreadsheetId).toBe("keep-this-id");
    expect(zhongzhe?.sheetUrl).toBe("https://docs.google.com/spreadsheets/d/keep-this-id/edit");
    expect(db.students.find((student) => student.id === "stu-lo")?.spreadsheetId).toBe(
      "1-lr4yWIhFK9Pt27GxYyBDxB8pQhBQKz_9ddv2Ql5WMo",
    );
    const kept = db.students.find((student) => student.id === "stu-kept");
    expect(kept?.spreadsheetId).toBe("already");
    expect(kept?.sheetUrl).toBe("https://example.test/sheet");
    expect(db.students).toHaveLength(4);
    expect(db.days).toHaveLength(dayCount);
    expect(db.users).toHaveLength(userCount);
    expect(db.students.find((student) => student.id === "stu-lo")?.sheet).toEqual({
      spreadsheetId: "1-lr4yWIhFK9Pt27GxYyBDxB8pQhBQKz_9ddv2Ql5WMo",
      tab: WEEK_TAB,
      lastSyncedAt: null,
      lastError: null,
    });
  });

  it("points an existing sync tab at 本週 without clearing days or the spreadsheet id", () => {
    const db = createSeed();
    const student = db.students[0];
    student.sheet = {
      spreadsheetId: "keep-sheet-id",
      tab: "境界滅殺者.改",
      lastSyncedAt: "2026-11-01T00:00:00.000Z",
      lastError: "舊分頁讀取失敗",
    };
    const dayCount = db.days.length;
    ensureStudentSheetLinks(db);
    ensureStudentSheetLinks(db);
    expect(student.sheet).toEqual({
      spreadsheetId: "keep-sheet-id",
      tab: WEEK_TAB,
      lastSyncedAt: null,
      lastError: null,
    });
    expect(student.spreadsheetId).toBe("14gERc0vcekcq9-LABbKwnRSMyRBTpZrPPrxzymp-5zQ");
    expect(db.days).toHaveLength(dayCount);
  });

  it("parses spreadsheetId from a stored sheetUrl and does not replace that url", () => {
    const db = createSeed();
    const student = db.students[0];
    student.spreadsheetId = undefined;
    student.sheetUrl = "https://docs.google.com/spreadsheets/d/from-url-only-0123456789/edit?gid=0";
    ensureStudentSheetLinks(db);
    expect(student.spreadsheetId).toBe("from-url-only-0123456789");
    expect(student.sheetUrl).toBe("https://docs.google.com/spreadsheets/d/from-url-only-0123456789/edit?gid=0");
  });
});
