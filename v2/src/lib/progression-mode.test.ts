import { describe, expect, it } from "vitest";
import { addDays } from "./dates";
import type { AnchorWeek, BlockDetail } from "./history-insights";
import { concentrateText, decideConcentrate, decideMode, profileOf, profileText, runsOf, setsText, type ConcentrateInput, type ModeInput, type PersonalProfile } from "./progression-mode";

/** 從 2026-01-05 起每週一筆：[錨定重量, 組數]；null＝那週沒練 */
function weeks(list: ([number, number] | null)[], from = "2026-01-05"): AnchorWeek[] {
  return list.flatMap((w, i) => (w ? [{ week: addDays(from, i * 7), anchorKg: w[0], sets: w[1], fromHistory: true }] : []));
}

function block(e1rms: number[]): BlockDetail {
  const series = e1rms.map((e1rm, i) => ({ week: addDays("2026-01-05", i * 7), e1rm, sets: 5, topKg: 100 }));
  return { cycleId: "b", name: "b", fromHistory: true, startWeek: series[0].week, weeks: series.length, sessionsPerWeek: 2, setsPerWeek: 5, topReps: 5, peakE1rm: Math.max(...e1rms), prevPeakE1rm: null, gainPct: null, ratePct: 0, series };
}

const PROFILE: PersonalProfile = { expansions: 3, basedOn: "history", mav: { start: 5, ceiling: 8 }, weightStep: { typical: 2.5, high: 4 }, setStep: 1, progressWeeks: 6 };
const input = (o: Partial<ModeInput>): ModeInput => ({ status: "on_track", profile: PROFILE, cycleWeek: 3, run: { anchorKg: 130, weeks: 2, sets: [5, 6] }, warnings: 0, reserveUse: false, ...o });

describe("個人 MAV 輪廓", () => {
  it("同一個重量擴到幾組才換、換多少、換完回到幾組，都從他自己的紀錄量", () => {
    // 130：5→6→8 組，換 133.75（+2.9%）：5→7→8 組，換 137.5（+2.8%）：5 組
    const w = weeks([[130, 5], [130, 6], [130, 8], [133.75, 5], [133.75, 7], [133.75, 8], [137.5, 5]]);
    expect(runsOf(w).map((r) => r.length)).toEqual([3, 3, 1]);
    const p = profileOf(w, [block([100, 103, 106, 105]), block([100, 102, 104, 106, 105])]);
    expect(p).toMatchObject({ expansions: 2, basedOn: "history", mav: { start: 5, ceiling: 8 }, setStep: 2, progressWeeks: 4 });
    expect(p.weightStep).toEqual({ typical: 2.8, high: 2.9 });
    expect(profileText(p).join("、")).toContain("從 5 組擴到 8 組才換");
  });

  it("斷超過 3 週不接成同一段；重量變輕（換週期）不算換重量", () => {
    const w = weeks([[130, 5], [130, 6], null, null, null, null, [135, 5], [120, 5], [120, 6]]);
    const p = profileOf(w, []);
    expect(p.expansions).toBe(0);
    expect(p.mav).toBeNull();
    expect(profileText(p)[0]).toContain("還沒有");
  });
});

describe("推進模式（MAV）", () => {
  it("組數還沒到他的上限 → 擴容，重量不動，最多到他的上限", () => {
    const m = decideMode(input({}));
    expect(m).toMatchObject({ kind: "volume", ratePct: 0, sets: { now: 6, min: 6, max: 8 } });
    expect(setsText(m)).toBe("每次 6～8 組，照錨定 RPE 停（上週 6 組）");
  });

  it("頂組低於目標也一樣先擴容，不先加重量", () => {
    expect(decideMode(input({ status: "room" })).kind).toBe("volume");
  });

  it("組數到了他的上限 → 換重量，用他的典型幅度，組數回到起點；還有空間用他做過最多的", () => {
    const full = { anchorKg: 130, weeks: 4, sets: [5, 6, 7, 8] };
    expect(decideMode(input({ run: full }))).toMatchObject({ kind: "intensity", ratePct: 2.5, sets: { now: 8, min: 5, max: 8 } });
    expect(decideMode(input({ status: "room", run: full })).ratePct).toBe(4);
    expect(decideMode(input({ status: "room", reserveUse: true, run: full })).ratePct).toBe(2.5);
  });

  it("組數兩週沒長 → 穩住；過了他平常到頂的週數 → 轉換刺激", () => {
    const stuck = { anchorKg: 130, weeks: 3, sets: [6, 6, 6] };
    expect(decideMode(input({ run: stuck })).kind).toBe("hold");
    const late = decideMode(input({ run: stuck, cycleWeek: 7 }));
    expect(late.kind).toBe("pivot");
    expect(late.reasons.join()).toContain("通常第 6 週到頂");
  });

  it("同一個重量組數連續變少 → 穩住", () => {
    const m = decideMode(input({ run: { anchorKg: 130, weeks: 3, sets: [8, 7, 6] } }));
    expect(m.kind).toBe("hold");
    expect(m.reasons.join()).toContain("8 → 7 → 6");
  });

  it("超出目標、疲勞或兩項以上警示 → 穩住，不加組也不加重", () => {
    expect(decideMode(input({ status: "over" })).kind).toBe("hold");
    expect(decideMode(input({ status: "fatigue" })).kind).toBe("hold");
    expect(decideMode(input({ status: "fatigue", cycleWeek: 8 })).kind).toBe("pivot");
    expect(decideMode(input({ warnings: 2 }))).toMatchObject({ kind: "hold", ratePct: 0 });
  });

  it("沒有他自己換重量的紀錄 → 擴容沒有上限數字；看不出擴容到哪 → 資料不足", () => {
    const none: PersonalProfile = { expansions: 0, basedOn: "none", mav: null, weightStep: null, setStep: null, progressWeeks: null };
    const m = decideMode(input({ profile: none }));
    expect(m).toMatchObject({ kind: "volume", sets: { now: 6, min: 6, max: null } });
    expect(m.reasons.join()).toContain("由你決定");
    expect(decideMode(input({ run: null }))).toMatchObject({ kind: "unknown", ratePct: null });
    expect(decideMode(input({ status: "no_data" })).kind).toBe("unknown");
  });
});

describe("降組調強度（太輕鬆時的另一個選項）", () => {
  const easy = (o: Partial<ConcentrateInput>): ConcentrateInput => ({
    status: "room", mode: decideMode(input({ status: "room" })), profile: PROFILE, warnings: 0,
    top: { kg: 150, reps: 5, rpe: 6, targetRpe: 8 }, avgRpeGap: -1.8, nowSets: 7, rpeTargetKg: 160, step: 2.5, ...o,
  });

  it("頂組和正式組都低一格以上 → 組數回到他的起點，重量照他的 RPE 表換算，但不超過他做過最多的幅度", () => {
    const c = decideConcentrate(easy({}))!;
    expect(c.sets).toEqual({ now: 7, to: 5, drop: 2 });
    expect(c.loadKg).toBe(155); // 150 × 1.04 = 156 → 級距 2.5 取 155
    expect(c.ratePct).toBe(3.3);
    expect(c.reasons.join("；")).toContain("不超過他做過最多");
    expect(concentrateText(c)).toBe("組數 7→5、頂組 155 kg（+3.3%）");
  });

  it("RPE 表換算在他的幅度內就照換算", () => {
    expect(decideConcentrate(easy({ rpeTargetKg: 155 }))!.loadKg).toBe(155);
  });

  it("只有頂組輕、或不是還有空間、或有兩項警示、或本來就要換重量 → 不給", () => {
    expect(decideConcentrate(easy({ avgRpeGap: -0.5 }))).toBeNull();
    expect(decideConcentrate(easy({ status: "on_track" }))).toBeNull();
    expect(decideConcentrate(easy({ warnings: 2 }))).toBeNull();
    const full = decideMode(input({ status: "room", run: { anchorKg: 130, weeks: 4, sets: [5, 6, 7, 8] } }));
    expect(decideConcentrate(easy({ mode: full }))).toBeNull();
  });

  it("沒有他自己的紀錄：少他一週加的組數（沒有就 1 組）、至少 2 組；換算不到就加一個級距", () => {
    const none: PersonalProfile = { expansions: 0, basedOn: "none", mav: null, weightStep: null, setStep: null, progressWeeks: null };
    const c = decideConcentrate(easy({ profile: none, nowSets: 4, rpeTargetKg: null }))!;
    expect(c.sets).toEqual({ now: 4, to: 3, drop: 1 });
    expect(c.loadKg).toBe(152.5);
    expect(decideConcentrate(easy({ profile: none, nowSets: 2 }))!.sets.drop).toBe(0);
    expect(decideConcentrate(easy({ nowSets: null }))!.sets).toEqual({ now: null, to: null, drop: 1 });
  });
});
