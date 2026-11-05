import { describe, expect, it } from "vitest";
import { normalizeSheetTab, quoteTab, quotedSheetRange } from "./google-sheets";

describe("normalizeSheetTab", () => {
  it("turns the fullwidth period in 境界滅殺者．改 into a halfwidth dot", () => {
    expect(normalizeSheetTab("境界滅殺者．改")).toBe("境界滅殺者.改");
    expect(quotedSheetRange("境界滅殺者．改", "A1:Z1500")).toBe("'境界滅殺者.改'!A1:Z1500");
  });

  it("folds other fullwidth ASCII punctuation, digits, and ideographic spaces", () => {
    expect(normalizeSheetTab("Ｗｅｅｋ１．（改）")).toBe("Week1.(改)");
    expect(normalizeSheetTab("境界滅殺者．改　二")).toBe("境界滅殺者.改 二");
    expect(normalizeSheetTab("　境界滅殺者．改　")).toBe("境界滅殺者.改");
  });

  it("leaves Chinese punctuation that is not a fullwidth ASCII form", () => {
    expect(normalizeSheetTab("境界滅殺者。改")).toBe("境界滅殺者。改");
    expect(normalizeSheetTab("境界滅殺者・改")).toBe("境界滅殺者・改");
    expect(normalizeSheetTab("境界滅殺者、改")).toBe("境界滅殺者、改");
  });

  it("quotes the normalized name and escapes apostrophes", () => {
    expect(quoteTab("境界滅殺者.改")).toBe("'境界滅殺者.改'");
    expect(quoteTab("a'b")).toBe("'a''b'");
    expect(quoteTab("境界＇改")).toBe("'境界''改'");
  });
});
