import { describe, expect, it } from "vitest";
import { advise, parseReview, rpeStable, EMPTY_REVIEW, type AdviceInput, type StrategyKey } from "@/lib/strategy-advice";

const base: AdviceInput = {
  stage: 3, primaryGap: "volume", cue: { squat: "auto", bench: "auto", deadlift: "auto" }, blockKind: 2,
  volumeToleranceDone: true, rpe: [{ lift: "squat", planned: 7.5, reported: 7.5, diff: 0, sets: 8 }], review: EMPTY_REVIEW,
};
const verdict = (x: AdviceInput, k: StrategyKey) => advise(x).strategies.find((s) => s.key === k)!.verdict;

describe("rpeStable", () => {
  it("is null without data, false when any lift is off by more than 0.5", () => {
    expect(rpeStable([]).ok).toBeNull();
    expect(rpeStable([{ lift: "bench", planned: 7, reported: 8, diff: 1, sets: 6 }]).ok).toBe(false);
    expect(rpeStable(base.rpe).ok).toBe(true);
  });
});

describe("advise", () => {
  it("mid-stage lifter with stable RPE and volume tolerance: bear best, texas usable", () => {
    expect(verdict(base, "bear")).toBe("best");
    expect(verdict(base, "texas")).toBe("best");
    expect(verdict(base, "ab")).toBe("avoid");
  });
  it("no volume tolerance yet: texas avoided", () => {
    expect(verdict({ ...base, stage: 3, volumeToleranceDone: false }, "texas")).toBe("avoid");
  });
  it("RPE not stable or beginner: bear avoided; no data: needs checking", () => {
    expect(verdict({ ...base, rpe: [{ lift: "squat", planned: 7, reported: 8.5, diff: 1.5, sets: 6 }] }, "bear")).toBe("avoid");
    expect(verdict({ ...base, stage: 1 }, "bear")).toBe("avoid");
    expect(verdict({ ...base, rpe: [] }, "bear")).toBe("check");
  });
  it("beginner: AB best, microcycle best at stage 2", () => {
    expect(verdict({ ...base, stage: 1 }, "ab")).toBe("best");
    expect(verdict({ ...base, stage: 2 }, "micro")).toBe("best");
  });
  it("force-conjugate needs equipment, stage and all lifts automatic", () => {
    expect(verdict(base, "vbt")).toBe("avoid");
    const ok = { ...base, review: { ...EMPTY_REVIEW, vbt: true } };
    expect(verdict(ok, "vbt")).toBe("ok");
    expect(verdict({ ...ok, cue: { squat: "auto", bench: "cue", deadlift: "auto" } }, "vbt")).toBe("avoid");
  });
  it("GTG only in blocks 4 and 5; two-in-one-out needs nutrition habit", () => {
    expect(verdict(base, "gtg")).toBe("avoid");
    expect(verdict({ ...base, blockKind: 4 }, "gtg")).not.toBe("avoid");
    expect(verdict(base, "twoone")).toBe("avoid");
    expect(verdict({ ...base, review: { ...EMPTY_REVIEW, nutrition: true } }, "twoone")).toBe("ok");
  });
  it("bridge block rules out every tool", () => {
    const r = advise({ ...base, blockKind: 1 });
    expect(r.strategies.every((s) => s.verdict === "avoid")).toBe(true);
    expect(r.notes.some((n) => n.includes("橋接"))).toBe(true);
  });
  it("no recovery stage: tools ask for it instead of guessing", () => {
    expect(verdict({ ...base, stage: null }, "texas")).toBe("check");
  });
  it("checklist counts auto and confirmed items", () => {
    const r = advise({ ...base, review: { ...EMPTY_REVIEW, focusMain: "深蹲", confirmed: { focus: true } } });
    const state = Object.fromEntries(r.checks.map((c) => [c.key, c.state]));
    expect(state.gap).toBe("ok");
    expect(state.focus).toBe("ok");
    expect(state.fatigue).toBe("todo");
    expect(r.confirmedCount).toBe(r.checks.filter((c) => c.state === "ok").length);
  });
});

describe("parseReview", () => {
  it("keeps only known fields and strategy keys", () => {
    const r = parseReview({ vbt: true, chosen: "bear", confirmed: { focus: true, gap: true }, focusMain: "深蹲" });
    expect(r).toMatchObject({ vbt: true, chosen: "bear", focusMain: "深蹲", confirmed: { focus: true } });
    expect(parseReview({ chosen: "bogus" }).chosen).toBeNull();
  });
});
