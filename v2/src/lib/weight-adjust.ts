/** 教練「快速調整主項重量」用的計算（只動有勾選的項目，不會一次全部加）。 */
export const round25 = (n: number) => Math.round(n / 2.5) * 2.5;

export type AdjustOp = { kind: "kg"; value: number } | { kind: "pct"; value: number };

export function adjustRange(min: number, max: number, op: AdjustOp): { min: number; max: number } {
  const f = (x: number) => (op.kind === "kg" ? x + op.value : x * (1 + op.value / 100));
  const lo = Math.max(0, round25(f(min)));
  const hi = Math.max(lo, round25(f(max)));
  return { min: lo, max: hi };
}
