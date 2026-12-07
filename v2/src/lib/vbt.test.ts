import { describe, expect, it } from "vitest";
import { analyzeReps, PatchTracker, type Gray } from "./vbt";

/** 合成：槓上下 3 下，每下向心 0.5 m，速度 0.6 → 0.5 → 0.45 m/s */
function synth() {
  const ys: number[] = [], ts: number[] = [];
  const pxPerM = 400, fps = 30;
  let t = 0, y = 300;
  const push = () => { ys.push(y); ts.push(t); t += 1 / fps; };
  for (let k = 0; k < 10; k++) push();
  for (const v of [0.6, 0.5, 0.45]) {
    for (let f = 0; f < 30; f++) { y += (0.5 / 1) * pxPerM / fps; push(); } // 離心 1 秒下降 0.5 m
    const frames = Math.round((0.5 / v) * fps);
    for (let f = 0; f < frames; f++) { y -= (0.5 / frames) * pxPerM; push(); }
    for (let k = 0; k < 10; k++) push();
  }
  return { ys, ts, pxPerM };
}

describe("analyzeReps", () => {
  it("finds 3 reps with velocities and loss", () => {
    const { ys, ts, pxPerM } = synth();
    const r = analyzeReps(ys, ts, pxPerM);
    expect(r.reps.length).toBe(3);
    expect(r.reps[0].mcv).toBeGreaterThan(0.5);
    expect(r.reps[2].mcv).toBeLessThan(r.reps[0].mcv);
    expect(r.lossPct).toBeGreaterThan(15);
    expect(r.reps[0].romM).toBeGreaterThan(0.4);
  });
});

describe("PatchTracker", () => {
  it("follows a moving bright square", () => {
    const frame = (cx: number, cy: number): Gray => {
      const w = 120, h = 120, data = new Uint8ClampedArray(w * h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data[y * w + x] = Math.abs(x - cx) < 6 && Math.abs(y - cy) < 6 ? 250 : (x * 7 + y * 3) % 40;
      return { data, w, h };
    };
    const tr = new PatchTracker(frame(60, 80), { x: 60, y: 80 }, 8, 10);
    let p = { x: 0, y: 0 };
    for (let k = 1; k <= 10; k++) p = tr.step(frame(60, 80 - k * 4));
    expect(Math.abs(p.y - 40)).toBeLessThanOrEqual(1);
    expect(Math.abs(p.x - 60)).toBeLessThanOrEqual(1);
  });
});
