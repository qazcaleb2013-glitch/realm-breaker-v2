/**
 * RB RTS 主觀響應式訓練法的 RPE 評分量表（0 或 4 至 10），學員端所有 RPE 提示都用這一份。
 * 0 代表低於 4 的非常輕鬆體感；判定標準看槓速與能不能主動加速，剩餘次數只放在描述最後。
 */
export const RPE_DEFINITIONS: Record<number, string> = {
  10: "完全力竭，沒有任何保留",
  9: "末次槓速明顯減慢，約剩 1 次",
  8: "向心階段已無法主動加速，仍保留約 2 至 4 次",
  7: "全力募集時槓速仍可保持快速",
  6: "速度型訓練，不需要高度專注",
  5: "熱身邊緣的強度",
  4: "幾乎沒有壓力，次數可做很多，但仍可能造成延遲性痠痛",
  0: "低於 4 / 極輕鬆（熱身或極低負荷，不計入 e1RM 與 RPE 偏差）",
};

/** 某個 RPE（含半格）的說明。半格回傳「介於 X 與 X+1 之間」加上兩邊的定義。沒有定義就回 null。 */
export function rpeHint(value: number): { title: string; lines: string[] } | null {
  if (!Number.isFinite(value)) return null;
  const low = Math.floor(value);
  if (value === low) {
    const text = RPE_DEFINITIONS[low];
    return text ? { title: `RPE ${low}`, lines: [text] } : null;
  }
  const a = RPE_DEFINITIONS[low];
  const b = RPE_DEFINITIONS[low + 1];
  if (!a || !b) return null;
  return { title: `RPE ${value}（介於 ${low} 與 ${low + 1}）`, lines: [`${low}：${a}`, `${low + 1}：${b}`] };
}

/** 完整定義列表（由高到低），給「RPE 定義」展開用。 */
export const RPE_LEVELS = [10, 9, 8, 7, 6, 5, 4, 0] as const;

/**
 * 一行（或多行）的 RPE 白話說明，給學員端每個顯示 RPE 的地方共用。
 * 整數：量表原文。半格（例如 7.5）：「介於 7 與 8 之間」加上兩邊的定義，各一行。
 * 沒有定義的值回 null。
 */
export function rpeText(value: number): string | null {
  const h = rpeHint(value);
  if (!h) return null;
  if (h.lines.length === 1) return h.lines[0];
  const low = Math.floor(value);
  return [`介於 ${low} 與 ${low + 1} 之間`, ...h.lines].join("\n");
}
