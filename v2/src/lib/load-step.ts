const r2 = (x: number) => Math.round(x * 100) / 100;

/**
 * 重量按 ＋／− 一次一個級距，並對齊級距的整數倍：
 * 已經在級距上就直接加減；不在（例如 118.75 搭配 2.5）就先走到上一個／下一個整數倍，
 * 避免出現 121.25 這種怪數字。不會低於 0。
 */
export function bumpLoad(value: number, dir: 1 | -1, step: number): number {
  const n = Number.isFinite(value) ? value : 0;
  const q = n / step;
  const onGrid = Math.abs(q - Math.round(q)) < 1e-6;
  const next = onGrid ? n + dir * step : (dir > 0 ? Math.ceil(q) : Math.floor(q)) * step;
  return Math.max(0, r2(next));
}
