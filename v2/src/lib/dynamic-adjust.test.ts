import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { applyDecision } from "./adjust-decision";
import { geminiBriefInput, withAiText } from "./coach-brief-ai";
import type { StudentBrief } from "./coach-brief";
import { addDays } from "./dates";
import { AI_CLIENT_RETRY_MS, loadAdjustAi, planAiKey, resetClientAiCache } from "./adjust-ai-client";
import { boundedLoad, decisionsFor, dynamicPlan } from "./dynamic-adjust";
import { adviseWithAi, aiPayload, peekAdvice, resetAdviceCache, validateAdvice } from "./dynamic-adjust-ai";
import { DEFAULT_GEMINI_MODEL, DEFAULT_GEMINI_TIMEOUT_MS, geminiTimeoutMs, resetGeminiCooldown } from "./gemini";
import type { Database, Prescription, Readiness, SetLog } from "./types";

const TODAY = "2026-12-09";

const rx = (over: Partial<Prescription> = {}): Prescription => ({
  id: "rx", dayId: "today", studentId: "s", order: 0, exercise: "低槓深蹲", isMain: true, sets: 4, reps: 5, targetRpe: 7.5,
  loadMinKg: 95, loadMaxKg: 110, plannedKg: 100, volumeMode: "anchored", maxExtraSets: 0, note: "教練備註：王小明膝蓋", ...over,
});
const ready = (date: string, over: Partial<Readiness> = {}): Readiness => ({
  id: `rd-${date}`, studentId: "s", date, sleepHours: 7.5, hrv: 70, restingHr: 55, gripKg: null, steps: null, bodyweightKg: null,
  soreness: 2, stress: 2, mood: 4, bodyFeel: 3, ...over,
});
const BAD: Partial<Readiness> = { sleepHours: 4.5, hrv: 52, restingHr: 64, soreness: 5, stress: 4, mood: 2, bodyFeel: 1 };
const GOOD: Partial<Readiness> = { sleepHours: 9, hrv: 82, restingHr: 49, soreness: 1, stress: 1, mood: 5, bodyFeel: 5 };
const set = (over: Partial<SetLog> = {}): SetLog => ({
  id: "set-1", prescriptionId: "rx", studentId: "s", setNo: 1, isWorking: true, loadKg: 100, reps: 5, rpe: 7.5,
  rpeSource: "picked", note: "", at: `${TODAY}T04:00:00.000Z`, ...over,
});

/** 14 天平常的晨檢 + 今天（today=null 表示今天沒填）。PR 140 kg。 */
function makeDb(today: Partial<Readiness> | null = {}, prescription: Partial<Prescription> = {}): Database {
  return {
    users: [], coaches: [], threads: [], cycles: [], videos: [], adjustments: [], sets: [],
    students: [{ id: "s", coachId: "c", name: "王小明", active: true, coachNote: "" }],
    days: [{ id: "today", studentId: "s", date: TODAY, title: "", weekNo: 1, isD2: false }],
    prescriptions: [rx(prescription)],
    readiness: [
      ...Array.from({ length: 14 }, (_, i) => ready(addDays(TODAY, -14 + i))),
      ...(today ? [ready(TODAY, today)] : []),
    ],
    repRecords: [{ id: "pr", studentId: "s", exercise: "低槓深蹲", reps: 1, kg: 140, date: "2026-11-01", note: "", updatedBy: "coach", updatedAt: "" }],
  } as Database;
}

/** 加上過去的訓練日：lowDays 天狀態差且表現差、normalDays 天正常。goodDays 天狀態好且表現好。 */
function withHistory(db: Database, kind: "bad" | "good", days = 4) {
  const add = (date: string, loadKg: number, rpe: number) => {
    db.days.push({ id: `d-${date}`, studentId: "s", date, title: "", weekNo: 1, isD2: false, completedAt: `${date}T10:00:00Z` });
    db.prescriptions.push(rx({ id: `rx-${date}`, dayId: `d-${date}`, sets: 1 }));
    db.sets.push(set({ id: `set-${date}`, prescriptionId: `rx-${date}`, loadKg, rpe, at: `${date}T04:00:00Z` }));
  };
  for (let i = 1; i <= days; i++) {
    const special = addDays(TODAY, -i * 2), normal = addDays(TODAY, -i * 2 - 1);
    Object.assign(db.readiness.find((r) => r.date === special)!, kind === "bad" ? BAD : GOOD);
    add(special, kind === "bad" ? 92.5 : 105, kind === "bad" ? 9 : 7);
    add(normal, 100, 7.5);
  }
  return db;
}

const item = (db: Database) => dynamicPlan(db, "s", TODAY)!.items[0];

describe("dynamicPlan", () => {
  it("normal day keeps the plan", () => {
    const plan = dynamicPlan(makeDb(), "s", TODAY)!;
    expect(plan.status).toBe("unchanged");
    expect(plan.items[0].suggested).toMatchObject({ id: "plan", loadKg: 100, sets: 4, targetRpe: 7.5 });
  });

  it("low readiness lowers load, never increases, and offers bounded options", () => {
    const plan = dynamicPlan(makeDb(BAD), "s", TODAY)!;
    const i = plan.items[0];
    expect(plan.condition!.level).toBe("low");
    expect(i.suggested.loadKg).toBeLessThan(100);
    expect(i.suggested.loadKg).toBeGreaterThanOrEqual(90);
    expect(i.options.map((o) => o.id)).toEqual(expect.arrayContaining(["plan", "adjusted", "drop-set", "lower-rpe", "range-low"]));
    for (const o of i.options) expect(o.loadKg).toBeLessThanOrEqual(100);
    expect(plan.reasons.join()).toContain("保守預設");
  });

  it("uses the student's own history on similar days", () => {
    const plan = dynamicPlan(withHistory(makeDb(BAD), "bad"), "s", TODAY)!;
    expect(plan.reasons.join()).toMatch(/過去 4 天類似狀態，表現平均低/);
    expect(plan.items[0].suggested.loadKg).toBeLessThan(item(makeDb(BAD)).suggested.loadKg!);
  });

  it("high readiness adds load only with history that supports it", () => {
    expect(item(makeDb(GOOD)).suggested.loadKg).toBe(100);
    const i = item(withHistory(makeDb(GOOD), "good"));
    expect(i.suggested.loadKg).toBeGreaterThan(100);
    expect(i.suggested.loadKg).toBeLessThanOrEqual(110);
  });

  it("RPE above target lowers the remaining sets", () => {
    const db = makeDb(null);
    db.sets.push(set({ rpe: 9 }));
    const i = item(db);
    expect(i.suggested.loadKg).toBeLessThan(100);
    expect(i.reasons[0]).toContain("高 1.5");
    expect(i.suggested.sets).toBe(3);
  });

  it("RPE below target raises the remaining sets", () => {
    const db = makeDb(null);
    db.sets.push(set({ rpe: 6 }));
    expect(item(db).suggested.loadKg).toBeGreaterThan(100);
  });

  it("does not raise more than a little on a low day even if RPE is low", () => {
    const db = makeDb(BAD);
    db.sets.push(set({ rpe: 6 }));
    expect(item(db).suggested.loadKg).toBeLessThanOrEqual(102.5);
  });

  it("ignores RPE that was only the default", () => {
    const db = makeDb(null);
    db.sets.push(set({ rpe: 9.5, rpeSource: "default" }));
    expect(dynamicPlan(db, "s", TODAY)!.status).toBe("none");
  });

  it("caps the change at 10%", () => {
    for (const rpe of [10, 6]) {
      const db = makeDb(null, { targetRpe: rpe === 10 ? 6 : 10, loadMaxKg: 150 });
      db.repRecords![0].kg = 250;
      db.sets.push(set({ rpe }));
      expect(item(db).suggested.loadKg).toBe(rpe === 10 ? 90 : 110);
    }
  });

  it("never suggests above the e1RM safety cap", () => {
    const db = makeDb({});
    db.repRecords![0].kg = 110; // 5 下 RPE 7.5 的安全重量遠低於 100
    const i = item(db);
    expect(i.suggested.loadKg).toBeLessThan(100);
    expect(i.suggested.loadKg).toBeLessThan(110 * 0.857);
    expect(i.options.some((o) => o.id === "plan")).toBe(false);
    expect(i.reasons.join()).toContain("安全上限");
  });

  it("rounds to the student's load step", () => {
    const db = makeDb(BAD);
    db.students[0].loadSteps = { squat: 5 };
    expect(item(db).suggested.loadKg! % 5).toBe(0);
    expect(boundedLoad(96.3, 100, 2.5, { minKg: 90, maxKg: 110, safeKg: null })).toBe(97.5);
    expect(boundedLoad(100, 101.25, 2.5, { minKg: 91.125, maxKg: 111, safeKg: null })).toBe(100);
    expect(boundedLoad(80, 100, 2.5, { minKg: 91, maxKg: 110, safeKg: null })).toBe(92.5);
    expect(boundedLoad(100, 100, 2.5, { minKg: 90, maxKg: 110, safeKg: 99 })).toBe(97.5);
  });

  it("does not guess without a morning check or logged RPE", () => {
    const plan = dynamicPlan(makeDb(null), "s", TODAY)!;
    expect(plan).toMatchObject({ status: "none", items: [] });
    expect(plan.reasons[0]).toContain("照課表");
    const db = makeDb(null);
    db.days = [];
    expect(dynamicPlan(db, "s", TODAY)).toBeNull();
  });

  it("adjusts the top set and offers skipping it, then uses backoff reps and RPE for backoff sets", () => {
    const i = item(makeDb(BAD, { scheme: "topset", topSetReps: 3, backoffPct: 85, backoffRpe: 7 }));
    expect(i.appliesTo).toBe("top");
    expect(i.original).toMatchObject({ reps: 3, targetRpe: 7.5 });
    expect(i.options.find((o) => o.id === "skip-top")).toMatchObject({ skipTop: true, sets: 3, reps: 5, targetRpe: 7 });

    const dbBackoff = makeDb(BAD, { scheme: "topset", topSetReps: 3, backoffPct: 85, backoffRpe: 7 });
    dbBackoff.sets.push(set({ setNo: 1, loadKg: 100, reps: 3, rpe: 7.5 }));
    const bo = item(dbBackoff);
    expect(bo.appliesTo).toBe("backoff");
    expect(bo.original).toMatchObject({ reps: 5, targetRpe: 7 });
    const r = applyDecision(dbBackoff, "c", "s", { prescriptionId: "rx", action: "keep" }, TODAY, () => "ad-bo");
    expect("decision" in r && r.decision).toMatchObject({ loadKg: bo.baseKg, reps: 5, targetRpe: 7 });
  });
});

describe("coach decision", () => {
  const id = () => "ad-1";
  it("stores the decision without touching the prescription", () => {
    const db = makeDb(BAD);
    const before = structuredClone(db.prescriptions);
    const option = item(db).suggested;
    const r = applyDecision(db, "c", "s", { prescriptionId: "rx", action: "accept", optionId: option.id, seenLoadKg: option.loadKg }, TODAY, id);
    expect("decision" in r && r.decision).toMatchObject({ action: "accept", loadKg: option.loadKg });
    expect(db.prescriptions).toEqual(before);
    expect(decisionsFor(db, "s", "today", TODAY)).toHaveLength(1);
    db.prescriptions[0].plannedKg = 105; // 課表改了，舊決定作廢
    expect(decisionsFor(db, "s", "today", TODAY)).toHaveLength(0);
  });
  it("supports custom load, keep and clear, and rejects stale or foreign requests", () => {
    const db = makeDb(BAD);
    const go = (coach: string, input: Parameters<typeof applyDecision>[3]) => applyDecision(db, coach, "s", input, TODAY, id);
    expect(go("other", { prescriptionId: "rx", action: "keep" })).toMatchObject({ status: 404 });
    expect(go("c", { prescriptionId: "rx", action: "accept", optionId: "adjusted", seenLoadKg: 1 })).toMatchObject({ status: 409 });
    expect(go("c", { prescriptionId: "rx", action: "custom", loadKg: 0 })).toMatchObject({ status: 400 });
    go("c", { prescriptionId: "rx", action: "custom", loadKg: 87.5 });
    go("c", { prescriptionId: "rx", action: "keep" });
    expect(db.adjustDecisions).toMatchObject([{ action: "keep", loadKg: 100 }]);
    go("c", { prescriptionId: "rx", action: "clear" });
    expect(db.adjustDecisions).toEqual([]);
  });
});

describe("AI layer", () => {
  const plan = () => dynamicPlan(makeDb(BAD), "s", TODAY)!;
  const reply = (body: unknown, status = 200) =>
    vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: typeof body === "string" ? body : JSON.stringify(body) }] } }] }), { status }));
  const good = { explanation: "今天狀態偏低，動作1 先降一點重量——由教練決定。", choices: [{ code: "動作1", optionId: "adjusted" }] };

  beforeEach(() => { vi.stubEnv("GEMINI_API_KEY", "k"); vi.stubEnv("GEMINI_MODEL", ""); vi.stubEnv("GEMINI_TIMEOUT_MS", ""); vi.stubEnv("ANTHROPIC_API_KEY", ""); resetAdviceCache(); resetClientAiCache(); resetGeminiCooldown(); vi.spyOn(console, "error").mockImplementation(() => {}); });
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it("accepts a valid answer, maps codes back, removes dashes, and sends nothing private", async () => {
    const f = reply(good);
    vi.stubGlobal("fetch", f);
    const out = await adviseWithAi("s", plan());
    expect(out).toEqual({ explanation: "今天狀態偏低，低槓深蹲 先降一點重量，由教練決定。", choices: { rx: "adjusted" } });
    const [url, init] = f.mock.calls[0] as [string, RequestInit];
    expect(url).toContain("/models/gemini-4-hydrogen:generateContent");
    expect((init.headers as Record<string, string>)["x-goog-api-key"]).toBe("k");
    for (const secret of ["王小明", "低槓深蹲", "膝蓋", "\"rx\"", TODAY]) expect(String(init.body)).not.toContain(secret);
    await adviseWithAi("s", plan());
    expect(f).toHaveBeenCalledTimes(1); // 快取
  });

  it("rejects invented numbers, unknown options, unknown codes and bad shapes", () => {
    const p = plan();
    expect(validateAdvice(good, p)).not.toBeNull();
    for (const explanation of ["建議改做 63 公斤。", "建議降五公斤。", "建議降 5 kg。", "建議降 4%。", "建議做 7 組。", "建議降百分之五。", "動作9 降重。", "lower the load", ""]) {
      expect(validateAdvice({ ...good, explanation }, p), explanation).toBeNull();
    }
    expect(validateAdvice({ ...good, choices: [{ code: "動作1", optionId: "double" }] }, p)).toBeNull();
    expect(validateAdvice({ ...good, choices: [{ code: "動作2", optionId: "plan" }] }, p)).toBeNull();
    expect(validateAdvice("x", p)).toBeNull();
    const load = aiPayload(p).input.items[0].options.find((o) => o.id === "adjusted")!.loadKg;
    expect(validateAdvice({ ...good, explanation: `建議改做 ${load} kg。` }, p)).not.toBeNull();
  });

  it("falls back on errors, 429, timeout, bad JSON and missing key", async () => {
    const cases = [reply(good, 500), reply("not json"), vi.fn(async () => { throw new DOMException("t", "TimeoutError"); }), reply(good, 429)];
    for (const f of cases) {
      resetAdviceCache(); resetGeminiCooldown();
      vi.stubGlobal("fetch", f);
      expect(await adviseWithAi("s", plan())).toBeNull();
    }
    const after = reply(good); // 429 之後先暫停
    vi.stubGlobal("fetch", after);
    resetAdviceCache();
    expect(await adviseWithAi("s", plan())).toBeNull();
    vi.stubEnv("GEMINI_API_KEY", "");
    resetGeminiCooldown();
    expect(await adviseWithAi("s", plan())).toBeNull();
    expect(after).not.toHaveBeenCalled();
  });

  it("rewrites the coach brief with Gemini without names or ids", async () => {
    const briefs: StudentBrief[] = [{ studentId: "stu-9", name: "王小明", headline: "整體穩定。", facts: ["距離 台北盃 還有 20 天"], suggestions: [], signals: 1 }];
    expect(JSON.stringify(geminiBriefInput(briefs))).not.toMatch(/王小明|stu-9|台北盃/);
    vi.stubGlobal("fetch", reply({ items: [{ studentId: "學員1", text: "比賽剩 20 天，維持原計畫。" }] }));
    const out = await withAiText(briefs, TODAY);
    expect(out.ai).toBe(true);
    expect(out.briefs[0].aiText).toContain("20 天");
  });

  it("uses 45s default timeout for gemini-4-hydrogen and honors GEMINI_TIMEOUT_MS", async () => {
    expect(DEFAULT_GEMINI_MODEL).toBe("gemini-4-hydrogen");
    expect(DEFAULT_GEMINI_TIMEOUT_MS).toBe(45_000);
    expect(geminiTimeoutMs()).toBe(45_000);
    for (const bad of ["", "0", "-100", "abc"]) {
      vi.stubEnv("GEMINI_TIMEOUT_MS", bad);
      expect(geminiTimeoutMs()).toBe(45_000);
    }
    vi.stubEnv("GEMINI_TIMEOUT_MS", "25");
    expect(geminiTimeoutMs()).toBe(25);
    vi.stubGlobal("fetch", vi.fn(async (_url: unknown, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => reject(init.signal!.reason));
    })));
    expect(await adviseWithAi("s", plan())).toBeNull();
  });

  it("deduplicates concurrent in-flight AI calls and reports cache state via peekAdvice", async () => {
    const p = plan();
    expect(peekAdvice("s", p)).toEqual({ ai: null, aiPending: true });
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    const f = vi.fn<typeof fetch>(async () => {
      await gate;
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(good) }] } }] }), { status: 200 });
    });
    vi.stubGlobal("fetch", f);
    const [a, b] = [adviseWithAi("s", p), adviseWithAi("s", p)];
    release();
    const [r1, r2] = await Promise.all([a, b]);
    expect(f).toHaveBeenCalledTimes(1);
    expect(r1).toEqual(r2);
    expect(r1?.explanation).toContain("低槓深蹲");
    expect(peekAdvice("s", p)).toEqual({ ai: r1, aiPending: false });
  });

  it("client loader swallows failures, never retries in a tight loop, and reloads only when plan changes", async () => {
    const p = plan();
    const key1 = planAiKey("student", p)!;
    const failing = vi.fn<typeof fetch>(async () => new Response("gateway timeout", { status: 504 }));
    vi.stubGlobal("fetch", failing);
    // 連續呼叫（模擬重繪或切換分頁）只會發一次請求，且不會拋錯
    expect(await loadAdjustAi("/api/student/adjust/ai", key1)).toBeNull();
    expect(await loadAdjustAi("/api/student/adjust/ai", key1)).toBeNull();
    expect(await loadAdjustAi("/api/student/adjust/ai", key1)).toBeNull();
    expect(failing).toHaveBeenCalledTimes(1);

    // 超過冷卻期後才允許重試
    vi.useFakeTimers();
    try {
      vi.advanceTimersByTime(AI_CLIENT_RETRY_MS + 1000);
      const ok = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ ai: { explanation: "先降重，由教練決定。", choices: { rx: "adjusted" } } }), { status: 200 }));
      vi.stubGlobal("fetch", ok);
      const [c1, c2] = await Promise.all([loadAdjustAi("/api/student/adjust/ai", key1), loadAdjustAi("/api/student/adjust/ai", key1)]);
      expect(ok).toHaveBeenCalledTimes(1);
      expect(c1).toEqual(c2);
      expect(c1?.explanation).toBe("先降重，由教練決定。");

      // 學員新記一組 RPE 後計畫改變，快取鍵跟著變，會重新抓新的說明
      const db2 = makeDb(BAD);
      db2.sets.push(set({ rpe: 9.5 }));
      const key2 = planAiKey("student", dynamicPlan(db2, "s", TODAY))!;
      expect(key2).not.toBe(key1);
      await loadAdjustAi("/api/student/adjust/ai", key2);
      expect(ok).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});
