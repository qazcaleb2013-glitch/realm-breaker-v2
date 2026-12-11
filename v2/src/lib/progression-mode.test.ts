import { describe, expect, it } from "vitest";
import type { BlockDetail } from "./history-insights";
import { decideMode, profileOf, profileText, type ModeInput, type PersonalProfile } from "./progression-mode";

/** 一個週期：每週 sets 組、頂組 topKg、估計 1RM e1rm */
function block(o: { id: string; gainPct: number | null; ratePct: number; weeks: { sets: number; e1rm: number }[] }): BlockDetail {
  const series = o.weeks.map((w, i) => ({ week: `2026-0${1 + Math.floor(i / 4)}-${String(5 + (i % 4) * 7).padStart(2, "0")}`, e1rm: w.e1rm, sets: w.sets, topKg: 100 + i }));
  return {
    cycleId: o.id, name: o.id, fromHistory: true, startWeek: series[0].week, weeks: series.length, sessionsPerWeek: 2,
    setsPerWeek: series.reduce((s, w) => s + w.sets, 0) / series.length, topReps: 5, peakE1rm: Math.max(...series.map((w) => w.e1rm)),
    prevPeakE1rm: null, gainPct: o.gainPct, ratePct: o.ratePct, series,
  };
}

const PROFILE: PersonalProfile = { blocks: 2, basedOn: "productive", span: { typical: 1.5, high: 2.5 }, sets: { typical: 10, max: 12 }, setStep: 2, progressWeeks: 5 };
const input = (o: Partial<ModeInput>): ModeInput => ({ status: "on_track", profile: PROFILE, cycleWeek: 3, recentRatePct: 1.5, latestSets: 9, warnings: 0, reserveUse: false, ...o });

describe("個人輪廓", () => {
  it("只用比前一個週期進步的週期：推進幅度、做得住的組數、加組幅度、到頂週數", () => {
    const p = profileOf([
      block({ id: "A", gainPct: null, ratePct: 4, weeks: [{ sets: 20, e1rm: 100 }, { sets: 20, e1rm: 101 }, { sets: 20, e1rm: 102 }] }),
      block({ id: "B", gainPct: 3, ratePct: 1, weeks: [{ sets: 8, e1rm: 100 }, { sets: 10, e1rm: 103 }, { sets: 12, e1rm: 105 }, { sets: 12, e1rm: 104 }] }),
      block({ id: "C", gainPct: 2, ratePct: 2, weeks: [{ sets: 9, e1rm: 104 }, { sets: 9, e1rm: 106 }, { sets: 11, e1rm: 108 }, { sets: 11, e1rm: 107 }] }),
      block({ id: "D", gainPct: -1, ratePct: 3, weeks: [{ sets: 4, e1rm: 100 }, { sets: 4, e1rm: 100 }, { sets: 4, e1rm: 100 }] }),
    ]);
    expect(p.basedOn).toBe("productive");
    expect(p.blocks).toBe(2);
    expect(p.span).toEqual({ typical: 1.5, high: 2 });
    expect(p.sets).toEqual({ typical: 10, max: 11 });
    expect(p.setStep).toBe(2);
    expect(p.progressWeeks).toBe(3);
    expect(profileText(p).join("、")).toContain("通常第 3 週到頂");
  });

  it("還沒有比前一個週期進步的週期 → 先用往上推的週期；什麼都沒有就不給尺度", () => {
    const only = profileOf([block({ id: "A", gainPct: null, ratePct: 2, weeks: [{ sets: 6, e1rm: 100 }, { sets: 6, e1rm: 102 }, { sets: 6, e1rm: 101 }] })]);
    expect(only.basedOn).toBe("all");
    expect(only.span?.typical).toBe(2);
    const none = profileOf([]);
    expect(none).toMatchObject({ basedOn: "none", span: null, sets: null });
    expect(profileText(none)[0]).toContain("還沒有");
  });
});

describe("推進模式", () => {
  it("頂組在目標 → 強度推進，幅度用他自己的典型值；還有空間 → 用他最快的", () => {
    expect(decideMode(input({}))).toMatchObject({ kind: "intensity", ratePct: 1.5 });
    expect(decideMode(input({ status: "room" }))).toMatchObject({ kind: "intensity", ratePct: 2.5 });
  });

  it("加重後估計 1RM 沒跟上（相對強度升高）→ 就算還有空間也只用典型幅度", () => {
    const m = decideMode(input({ status: "room", reserveUse: true }));
    expect(m.ratePct).toBe(1.5);
    expect(m.reasons.join()).toContain("1RM 沒跟上");
  });

  it("這幾週推得比他過去最快的還快 → 穩住", () => {
    expect(decideMode(input({ recentRatePct: 3.5 }))).toMatchObject({ kind: "hold", ratePct: 0 });
  });

  it("停滯、RPE 沒超出、組數低於他做得住的 → 擴容，照他的加組幅度、不超過最多", () => {
    expect(decideMode(input({ status: "stall", latestSets: 9 }))).toMatchObject({ kind: "volume", ratePct: 0, sets: { now: 9, target: 11, step: 2 } });
    expect(decideMode(input({ status: "stall", latestSets: 11 })).sets).toEqual({ now: 11, target: 12, step: 2 });
  });

  it("停滯而且組數已到他做得住的最多 → 轉換刺激；過了他平常到頂的週數也是", () => {
    expect(decideMode(input({ status: "stall", latestSets: 12 })).kind).toBe("pivot");
    const late = decideMode(input({ status: "stall", latestSets: 6, cycleWeek: 7 }));
    expect(late.kind).toBe("pivot");
    expect(late.reasons.join()).toContain("通常第 5 週到頂");
  });

  it("超出目標、疲勞或兩項以上警示 → 穩住，不加重也不加量", () => {
    expect(decideMode(input({ status: "over" })).kind).toBe("hold");
    expect(decideMode(input({ status: "fatigue" })).kind).toBe("hold");
    expect(decideMode(input({ status: "fatigue", cycleWeek: 8 })).kind).toBe("pivot");
    expect(decideMode(input({ warnings: 2 }))).toMatchObject({ kind: "hold", ratePct: 0 });
  });

  it("沒有他過去的週期：看這幾週自己的速度；也沒有就不給數字", () => {
    const none: PersonalProfile = { blocks: 0, basedOn: "none", span: null, sets: null, setStep: null, progressWeeks: null };
    expect(decideMode(input({ profile: none, recentRatePct: 1.2 }))).toMatchObject({ kind: "intensity", ratePct: 1.2 });
    expect(decideMode(input({ profile: none, recentRatePct: null }))).toMatchObject({ kind: "unknown", ratePct: null });
    expect(decideMode(input({ profile: none, status: "stall" })).kind).toBe("hold");
  });
});
