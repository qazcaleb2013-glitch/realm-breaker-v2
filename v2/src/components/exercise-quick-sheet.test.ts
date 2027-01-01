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

  it("頂部同日逐組比較主圖、三項關鍵數據、雙線趨勢、逐週比較與次要 e1RM 皆符合規格", () => {
    const src = readFileSync(
      path.join(process.cwd(), "src", "components", "exercise-quick-sheet.tsx"),
      "utf8",
    );

    // 1. 面板最上方為同一訓練日逐組比較主圖（支援排課草稿處方即時套用），其下為三項關鍵數據，再接雙線與逐週柱狀圖
    const sameDayRenderIdx = src.indexOf("<SameDayComparisonSection");
    const metricsRenderIdx = src.indexOf("<KeyMetricsSection");
    const dualIdx = src.indexOf('aria-label="頂組重量與 RPE 雙線趨勢"');
    const setsBarIdx = src.indexOf('aria-label="週期總組數比較圖"');
    const tonnageBarIdx = src.indexOf('aria-label="週期總噸位比較圖"');
    expect(sameDayRenderIdx).toBeGreaterThan(-1);
    expect(metricsRenderIdx).toBeGreaterThan(sameDayRenderIdx);
    expect(dualIdx).toBeGreaterThan(metricsRenderIdx);
    expect(setsBarIdx).toBeGreaterThan(dualIdx);
    expect(tonnageBarIdx).toBeGreaterThan(setsBarIdx);
    expect(src).toContain('aria-label="同一訓練日逐組比較"');
    expect(src).toContain('aria-label="關鍵強度數據"');

    expect(src).toContain("ComposedChart");
    expect(src).toContain("applyLivePrescriptionToSameDay");
    expect(src).toContain("rb-hatch-");

    // 2. 三項關鍵數據：相對強度（明示基準）、RPE 偏差（每組與平均）、平均重量
    expect(src).toContain("相對強度");
    expect(src).toContain("RPE 偏差");
    expect(src).toContain("平均重量");
    expect(src).toContain("每組 RPE 偏差");
    expect(src).toContain("相對強度基準");

    // 3. 雙線趨勢圖與同日圖皆不跨空值連線，且不單靠顏色區分系列
    const connectNullsMatches = src.match(/connectNulls=\{false\}/g) ?? [];
    expect(connectNullsMatches.length).toBeGreaterThanOrEqual(4);
    expect(src).toContain('yAxisId="kg"');
    expect(src).toContain('yAxisId="rpe"');
    expect(src).toContain('dataKey="topKg"');
    expect(src).toContain('dataKey="topRpe"');
    expect(src).toContain("ReferenceLine");
    expect(src).toContain('strokeDasharray="5 4"');
    expect(src).toContain("<circle");
    expect(src).toContain("<polygon");

    // 4. 逐週總組數與總噸位比較圖保留
    expect(src).toContain("BarChart");
    expect(src).toContain('metric="sets"');
    expect(src).toContain('metric="tonnageKg"');

    // 5. e1RM 維持次要參考，且逐組清單不於每列顯示 1RM
    expect(src).toContain("次要參考 · 估計 1RM");
    expect(src).not.toContain("1RM {fmtKg(s.e1rm)}");

    // 6. 介面文案絕不含破折號（— 或 –）
    expect(/[\u2013\u2014]/.test(src)).toBe(false);

    // 7. 大字數值、底部安全區與覆蓋底部導覽層級
    expect(src).toContain("text-[28px]");
    expect(src).toContain("z-50");
    expect(src).toContain("rb-sheet-scroll");
  });
});
