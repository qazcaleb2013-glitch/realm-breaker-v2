import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
  exerciseInfoAriaLabel,
  ExerciseInfoButton,
} from "@/components/exercise-quick-sheet";

describe("ExerciseInfoButton 無障礙替代入口與面板規格", () => {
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

  it("趨勢折線圖明確設定 connectNulls={false}，絕不把線連過未完成空白週", () => {
    const src = readFileSync(
      path.join(process.cwd(), "src", "components", "exercise-quick-sheet.tsx"),
      "utf8",
    );
    expect(src).toContain("connectNulls={false}");
    // 關鍵數字至少 28px 以上（38px Hero 與 30px 雙欄）
    expect(src).toContain("text-[38px]");
    expect(src).toContain("text-[30px]");
    // 底部安全區與覆蓋底部導覽層級
    expect(src).toContain("z-50");
    expect(src).toContain("rb-sheet-scroll");
  });
});
