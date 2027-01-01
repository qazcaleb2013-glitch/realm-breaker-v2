import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
  exerciseInfoAriaLabel,
  ExerciseInfoButton,
} from "@/components/exercise-quick-sheet";

describe("ExerciseInfoButton 無障礙替代入口與長按改版面板規格", () => {
  it("渲染原生 button、正確 aria-label、44x44 觸控區與 data-no-long-press 標記", () => {
    const html = renderToStaticMarkup(
      createElement(ExerciseInfoButton, {
        exercise: "低槓深蹲",
        onOpen: vi.fn(),
      }),
    );

    expect(html).toContain("<button");
    expect(html).toContain('type="button"');
    expect(html).toContain('aria-label="檢視 低槓深蹲 上週紀錄與趨勢"');
    expect(html).toContain('data-no-long-press="true"');
    expect(html).toContain("h-[44px]");
    expect(html).toContain("w-[44px]");
    expect(html).toContain("<svg");
  });

  it("動作名稱為空時提供清楚的預設無障礙標籤", () => {
    expect(exerciseInfoAriaLabel("")).toBe("檢視 這個動作 上週紀錄與趨勢");
    expect(exerciseInfoAriaLabel(" 羅馬尼亞硬舉 ")).toBe("檢視 羅馬尼亞硬舉 上週紀錄與趨勢");
  });

  it("雙線趨勢圖、逐週比較圖、降級 e1RM 與底部安全區皆符合 RB-16 改版規格", () => {
    const src = readFileSync(
      path.join(process.cwd(), "src", "components", "exercise-quick-sheet.tsx"),
      "utf8",
    );
    // 雙線趨勢圖兩條線皆不跨空週連線，且具備左軸 kg、右軸 rpe、目標 RPE 參考線
    const connectNullsMatches = src.match(/connectNulls=\{false\}/g) ?? [];
    expect(connectNullsMatches.length).toBeGreaterThanOrEqual(2);
    expect(src).toContain('yAxisId="kg"');
    expect(src).toContain('yAxisId="rpe"');
    expect(src).toContain('dataKey="topKg"');
    expect(src).toContain('dataKey="topRpe"');
    expect(src).toContain("ReferenceLine");

    // 雙線不能只靠顏色區分：實線圓點 vs 虛線菱形
    expect(src).toContain('strokeDasharray="5 4"');
    expect(src).toContain("<circle");
    expect(src).toContain("<polygon");

    // 新增整個週期逐週總組數與總噸位比較圖
    expect(src).toContain("BarChart");
    expect(src).toContain('metric="sets"');
    expect(src).toContain('metric="tonnageKg"');

    // e1RM 退為次要參考，且逐組清單不再於每列顯示 1RM
    expect(src).toContain("次要參考 · 估計 1RM");
    expect(src).not.toContain("最佳估計 1RM");
    expect(src).not.toContain("1RM {fmtKg(s.e1rm)}");

    // 大字數值、底部安全區與覆蓋底部導覽層級
    expect(src).toContain("text-[28px]");
    expect(src).toContain("z-50");
    expect(src).toContain("rb-sheet-scroll");
  });
});
