/**
 * 影片測槓速（VBT）。全部在瀏覽器算，不上傳任何東西。
 * 1. 使用者點槓片中心＋槓片邊緣 → 用槓片直徑（預設 45 cm）換算 公尺/像素
 * 2. 每一幀用灰階小區塊比對（SAD）追蹤槓片中心
 * 3. 找出每一下的向心段（往上），算平均向心速度（MCV）、最高速度、行程、速度損失
 */

export interface Gray { data: Uint8ClampedArray | Uint8Array; w: number; h: number }
export interface Point { x: number; y: number }

/** RGBA → 灰階 */
export function toGray(rgba: Uint8ClampedArray, w: number, h: number): Gray {
  const data = new Uint8ClampedArray(w * h);
  for (let i = 0, j = 0; i < data.length; i++, j += 4) data[i] = (rgba[j] * 77 + rgba[j + 1] * 150 + rgba[j + 2] * 29) >> 8;
  return { data, w, h };
}

function patchAt(g: Gray, cx: number, cy: number, r: number): Float32Array | null {
  const x0 = Math.round(cx) - r, y0 = Math.round(cy) - r, n = 2 * r + 1;
  if (x0 < 0 || y0 < 0 || x0 + n > g.w || y0 + n > g.h) return null;
  const p = new Float32Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) p[y * n + x] = g.data[(y0 + y) * g.w + x0 + x];
  return p;
}

/** 區塊比對追蹤器：每一幀在上一個位置附近找最像的地方，樣板慢慢更新以適應光線變化。 */
export class PatchTracker {
  private tpl: Float32Array;
  pos: Point;
  constructor(first: Gray, start: Point, private r = 10, private search = 18) {
    const p = patchAt(first, start.x, start.y, r);
    if (!p) throw new Error("點的位置太靠近邊緣");
    this.tpl = p; this.pos = { ...start };
  }
  step(g: Gray): Point {
    const n = 2 * this.r + 1;
    let best = Infinity, bx = this.pos.x, by = this.pos.y;
    const cx = Math.round(this.pos.x), cy = Math.round(this.pos.y);
    for (let dy = -this.search; dy <= this.search; dy++) {
      for (let dx = -this.search; dx <= this.search; dx++) {
        const x0 = cx + dx - this.r, y0 = cy + dy - this.r;
        if (x0 < 0 || y0 < 0 || x0 + n > g.w || y0 + n > g.h) continue;
        let sad = 0;
        for (let y = 0; y < n && sad < best; y++) {
          const row = (y0 + y) * g.w + x0;
          for (let x = 0; x < n; x++) sad += Math.abs(g.data[row + x] - this.tpl[y * n + x]);
        }
        if (sad < best) { best = sad; bx = cx + dx; by = cy + dy; }
      }
    }
    this.pos = { x: bx, y: by };
    const p = patchAt(g, bx, by, this.r);
    if (p) for (let i = 0; i < p.length; i++) this.tpl[i] = this.tpl[i] * 0.85 + p[i] * 0.15;
    return this.pos;
  }
}

export interface VbtRep { mcv: number; peak: number; romM: number; startT: number; endT: number }
export interface VbtResult { reps: VbtRep[]; lossPct: number | null; best: number | null }

const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * ys：每一幀槓的 y（像素，往下為正）；ts：秒；pxPerM：每公尺幾像素。
 * 向心段 = 連續往上（速度 > 0.05 m/s，可容忍 2 幀小停頓）且行程 ≥ minRomM。
 */
export function analyzeReps(ys: number[], ts: number[], pxPerM: number, minRomM = 0.1): VbtResult {
  const n = ys.length;
  if (n < 5 || !(pxPerM > 0)) return { reps: [], lossPct: null, best: null };
  const up = ys.map((y) => -(y - ys[0]) / pxPerM);
  const sm = up.map((_, i) => { let s = 0, c = 0; for (let k = Math.max(0, i - 2); k <= Math.min(n - 1, i + 2); k++) { s += up[k]; c++; } return s / c; });
  const v = sm.map((_, i) => (i === 0 || i === n - 1 ? 0 : (sm[i + 1] - sm[i - 1]) / (ts[i + 1] - ts[i - 1])));
  const reps: VbtRep[] = [];
  let i = 0;
  while (i < n) {
    if (v[i] <= 0.05) { i++; continue; }
    let j = i, gap = 0;
    while (j + 1 < n && (v[j + 1] > 0.05 || (gap < 2 && v[j + 1] > -0.02))) { j++; gap = v[j] > 0.05 ? 0 : gap + 1; }
    while (j > i && v[j] <= 0.05) j--;
    const rom = sm[j] - sm[i];
    const dur = ts[j] - ts[i];
    if (rom >= minRomM && dur > 0) reps.push({ mcv: r2(rom / dur), peak: r2(Math.max(...v.slice(i, j + 1))), romM: r2(rom), startT: r2(ts[i]), endT: r2(ts[j]) });
    i = j + 1;
  }
  const best = reps.length ? Math.max(...reps.map((r) => r.mcv)) : null;
  const last = reps.at(-1)?.mcv ?? null;
  return { reps, best, lossPct: best && last !== null && reps.length >= 2 ? Math.round(((best - last) / best) * 100) : null };
}

/** 速度損失建議（一般肌力訓練常用 20% 當停止門檻） */
export function lossAdvice(lossPct: number | null): string {
  if (lossPct === null) return "";
  if (lossPct >= 30) return "速度掉很多，這組已經很接近力竭";
  if (lossPct >= 20) return "速度損失超過 20%，這組可以停了";
  return "速度維持得不錯";
}
