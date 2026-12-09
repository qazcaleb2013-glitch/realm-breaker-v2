/**
 * 教練的 RPE 定義（學生按住 RPE 數字時顯示）。
 * 7 以下看「最後一下能不能主動加速」，不用剩餘次數判斷；9、10 才以剩餘次數為主。
 */
export const RPE_DEFINITIONS: Record<number, string> = {
  4: "完全熱身的體感；沒什麼壓力，高次數後會有痠脹感",
  5: "熱身重量的上緣，熱身組的邊緣範圍",
  6: "不需要任何努力就能加速，想多快都可以",
  7: "最後一下還能用速度拉升功率，願意的話可以飛速完成",
  8: "很吃力，最後一下無法再拉升速度，但還能做 2–4 下",
  9: "最後一下明顯大幅減速，但肯定還能再做 1 下",
  10: "完全力竭，沒辦法再做一下",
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
export const RPE_LEVELS = [10, 9, 8, 7, 6, 5, 4] as const;
