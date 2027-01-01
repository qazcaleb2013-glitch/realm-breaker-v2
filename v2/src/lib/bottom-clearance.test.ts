import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { computeFocusScrollDelta } from "./bottom-clearance";

describe("漂浮底部導覽避讓與捲動計算（RB-16）", () => {
  it("輸入欄已經位於頂部頁首與漂浮導覽之間時不額外捲動", () => {
    expect(
      computeFocusScrollDelta({
        targetTop: 320,
        targetBottom: 372,
        safeTop: 58,
        safeBottom: 766,
      }),
    ).toBe(0);
  });

  it("輸入欄被漂浮底部導覽遮住時回傳正確往下捲動距離", () => {
    // 390x844 viewport，導覽上緣在 766px，保留 16px 間隙 -> maxBottom = 750
    // 輸入欄下緣在 815px -> 需往下捲 65px
    expect(
      computeFocusScrollDelta({
        targetTop: 763,
        targetBottom: 815,
        safeTop: 58,
        safeBottom: 766,
      }),
    ).toBe(65);
  });

  it("模擬 safe-area-inset-bottom（34px）時以更低的安全下界捲動", () => {
    // 844 - (60 + 18 + 34) = 732，保留 16px -> maxBottom = 716
    expect(
      computeFocusScrollDelta({
        targetTop: 720,
        targetBottom: 772,
        safeTop: 58,
        safeBottom: 732,
      }),
    ).toBe(56);
  });

  it("當頁面有位於導覽上方的 sticky/fixed 操作列時會一併避開操作列", () => {
    // 操作列上緣在 684px -> maxBottom = 668
    expect(
      computeFocusScrollDelta({
        targetTop: 650,
        targetBottom: 702,
        safeTop: 58,
        safeBottom: 684,
      }),
    ).toBe(34);
  });

  it("輸入欄被頂部頁首遮住時往上捲出安全距離", () => {
    expect(
      computeFocusScrollDelta({
        targetTop: 40,
        targetBottom: 92,
        safeTop: 58,
        safeBottom: 766,
      }),
    ).toBe(-34);
  });

  it("globals.css 定義完整共用底部導覽變數與 scroll-padding / scroll-margin", () => {
    const css = readFileSync(path.join(process.cwd(), "src", "app", "globals.css"), "utf8");
    for (const token of [
      "--rb-safe-bottom",
      "--rb-nav-h",
      "--rb-nav-bottom-gap",
      "--rb-nav-extra-gap",
      "--rb-nav-offset",
      "--rb-page-pb",
      "--rb-above-nav",
      "--rb-page-pb-with-sticky",
      "--rb-no-nav-pb",
      "scroll-padding-bottom",
      "scroll-margin-bottom",
    ]) {
      expect(css).toContain(token);
    }
  });
});
