import { NextResponse } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addDays, todayTaipei } from "./dates";
import { resetAdviceCache } from "./dynamic-adjust-ai";
import { resetGeminiCooldown } from "./gemini";
import type { Database, Role, User } from "./types";

let activeUser: User | null = null;
let mockDb: Database;

vi.mock("@/lib/auth", () => ({
  requireRole: async (role: Role) => {
    if (!activeUser) return { user: null, error: NextResponse.json({ error: "請先登入" }, { status: 401 }) };
    if (activeUser.role !== role) return { user: null, error: NextResponse.json({ error: "沒有權限" }, { status: 403 }) };
    return { user: activeUser, error: null };
  },
}));

vi.mock("@/lib/db", () => ({
  readDb: async <T>(fn: (db: Database) => T) => fn(mockDb),
  mutateDb: async <T>(fn: (db: Database) => T) => fn(mockDb),
  newId: (p: string) => `${p}-1`,
}));

import { GET as getStudentRule } from "@/app/api/student/adjust/route";
import { GET as getStudentAi, maxDuration as studentAiMaxDuration } from "@/app/api/student/adjust/ai/route";
import { GET as getCoachRule } from "@/app/api/coach/adjust/route";
import { GET as getCoachAi, maxDuration as coachAiMaxDuration } from "@/app/api/coach/adjust/ai/route";
import { maxDuration as briefMaxDuration } from "@/app/api/coach/brief/route";

function buildDb(today: string): Database {
  return {
    users: [],
    coaches: [{ id: "c1", name: "教練甲" }],
    students: [
      { id: "s1", coachId: "c1", name: "王小明", active: true, coachNote: "" },
      { id: "s2", coachId: "c2", name: "別的教練學員", active: true, coachNote: "" },
    ],
    days: [{ id: "d-today", studentId: "s1", date: today, title: "", weekNo: 1, isD2: false }],
    prescriptions: [{
      id: "rx1", dayId: "d-today", studentId: "s1", order: 0, exercise: "低槓深蹲", isMain: true,
      sets: 4, reps: 5, targetRpe: 7.5, loadMinKg: 95, loadMaxKg: 110, plannedKg: 100,
      volumeMode: "anchored", maxExtraSets: 0, note: "私人備註",
    }],
    sets: [],
    adjustments: [],
    readiness: [
      ...Array.from({ length: 10 }, (_, i) => ({
        id: `r-${i}`, studentId: "s1", date: addDays(today, -10 + i),
        sleepHours: 7.5, hrv: 70, restingHr: 55, gripKg: null, steps: null, bodyweightKg: null,
        soreness: 2, stress: 2, mood: 4, bodyFeel: 3,
      })),
      {
        id: "r-today", studentId: "s1", date: today,
        sleepHours: 4.5, hrv: 50, restingHr: 65, gripKg: null, steps: null, bodyweightKg: null,
        soreness: 5, stress: 4, mood: 2, bodyFeel: 1,
      },
    ],
    threads: [],
    cycles: [],
    videos: [],
    repRecords: [{ id: "pr", studentId: "s1", exercise: "低槓深蹲", reps: 1, kg: 140, date: addDays(today, -30), note: "", updatedBy: "coach", updatedAt: "" }],
  };
}

describe("dynamic adjust split rule and AI routes", () => {
  beforeEach(() => {
    mockDb = buildDb(todayTaipei());
    activeUser = null;
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    vi.stubEnv("GEMINI_MODEL", "");
    resetAdviceCache();
    resetGeminiCooldown();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("exports maxDuration = 60 on routes that call Gemini", () => {
    expect(studentAiMaxDuration).toBe(60);
    expect(coachAiMaxDuration).toBe(60);
    expect(briefMaxDuration).toBe(60);
  });

  it("returns rule-based suggestions immediately without calling Gemini, then loads AI separately", async () => {
    // 若規則端點誤呼叫網路，這裡會直接炸開
    const neverFetch = vi.fn<typeof fetch>(async () => { throw new Error("rule endpoint must not call Gemini"); });
    vi.stubGlobal("fetch", neverFetch);

    activeUser = { id: "u-s1", email: "s1@test", passwordHash: "", name: "王小明", role: "student", profileId: "s1" };
    const ruleRes = await getStudentRule();
    expect(ruleRes.status).toBe(200);
    const ruleJson = await ruleRes.json();
    expect(ruleJson.plan.status).toBe("adjusted");
    expect(ruleJson.ai).toBeNull();
    expect(ruleJson.aiPending).toBe(true);
    expect(neverFetch).not.toHaveBeenCalled();

    activeUser = { id: "u-c1", email: "c1@test", passwordHash: "", name: "教練甲", role: "coach", profileId: "c1" };
    const coachRuleRes = await getCoachRule(new Request("http://localhost/api/coach/adjust?studentId=s1"));
    expect(coachRuleRes.status).toBe(200);
    const coachRuleJson = await coachRuleRes.json();
    expect(coachRuleJson.students[0].plan.status).toBe("adjusted");
    expect(coachRuleJson.students[0].ai).toBeNull();
    expect(coachRuleJson.students[0].aiPending).toBe(true);
    expect(neverFetch).not.toHaveBeenCalled();

    // 現在由獨立的 AI 端點載入說明
    const geminiMock = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ thought: true, text: "thinking..." }, { text: JSON.stringify({
        explanation: "今天睡眠與體感偏低，動作1 先降一點重量，最後由教練決定。",
        choices: [{ code: "動作1", optionId: "adjusted" }],
      }) }] } }],
    }), { status: 200 }));
    vi.stubGlobal("fetch", geminiMock);

    activeUser = { id: "u-s1", email: "s1@test", passwordHash: "", name: "王小明", role: "student", profileId: "s1" };
    const aiRes = await getStudentAi();
    expect(aiRes.status).toBe(200);
    const aiJson = await aiRes.json();
    expect(aiJson.ai).toEqual({
      explanation: "今天睡眠與體感偏低，低槓深蹲 先降一點重量，最後由教練決定。",
      choices: { rx1: "adjusted" },
    });
    expect(geminiMock).toHaveBeenCalledTimes(1);

    // 同一位學員同一天已有快取：教練端 AI 與規則端點直接共用快取，不重打 Gemini
    activeUser = { id: "u-c1", email: "c1@test", passwordHash: "", name: "教練甲", role: "coach", profileId: "c1" };
    const coachAiRes = await getCoachAi(new Request("http://localhost/api/coach/adjust/ai?studentId=s1"));
    expect(coachAiRes.status).toBe(200);
    expect((await coachAiRes.json()).ai.explanation).toContain("低槓深蹲");
    expect(geminiMock).toHaveBeenCalledTimes(1);
  });

  it("enforces role and ownership checks on student and coach AI endpoints", async () => {
    expect((await getStudentAi()).status).toBe(401);
    expect((await getCoachAi(new Request("http://localhost/api/coach/adjust/ai?studentId=s1"))).status).toBe(401);

    // 學員不能打教練 AI 端點
    activeUser = { id: "u-s1", email: "s1@test", passwordHash: "", name: "王小明", role: "student", profileId: "s1" };
    expect((await getCoachAi(new Request("http://localhost/api/coach/adjust/ai?studentId=s1"))).status).toBe(403);

    // 教練不能打學員 AI 端點，也不能查別的教練的學員或漏傳 studentId
    activeUser = { id: "u-c1", email: "c1@test", passwordHash: "", name: "教練甲", role: "coach", profileId: "c1" };
    expect((await getStudentAi()).status).toBe(403);
    expect((await getCoachAi(new Request("http://localhost/api/coach/adjust/ai"))).status).toBe(400);
    expect((await getCoachAi(new Request("http://localhost/api/coach/adjust/ai?studentId=s2"))).status).toBe(404);
  });
});
