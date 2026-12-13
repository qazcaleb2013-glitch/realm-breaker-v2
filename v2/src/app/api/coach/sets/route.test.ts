import { describe, expect, it, vi } from "vitest";
import type { Database, Prescription, SetLog } from "@/lib/types";

const hoisted = vi.hoisted(() => ({ db: null as unknown as Database }));

vi.mock("@/lib/auth", () => ({
  requireRole: vi.fn(async () => ({ user: { profileId: "coach1" } })),
}));
vi.mock("@/lib/db", () => ({
  mutateDb: vi.fn(async (fn: (db: Database) => unknown) => fn(hoisted.db)),
  newId: (prefix: string) => `${prefix}_test`,
}));
vi.mock("@/lib/service", () => ({ syncAdjustments: vi.fn(() => []) }));

import { PATCH, POST } from "./route";

function rx(partial: Partial<Prescription>): Prescription {
  return {
    id: "rx1", dayId: "day1", studentId: "stu1", order: 1, exercise: "引體向上",
    isMain: false, sets: 3, reps: 8, targetRpe: 8, effort: "rir", targetRir: 2,
    loadMinKg: 0, loadMaxKg: 0, plannedKg: 0, volumeMode: "capacity",
    maxExtraSets: 1, note: "", scheme: "straight", ...partial,
  };
}

function fakeDb(prescriptions: Prescription[], sets: SetLog[]): Database {
  return {
    users: [], coaches: [], days: [], prescriptions, sets,
    students: [{ id: "stu1", coachId: "coach1", name: "學員", active: true, coachNote: "" }],
    adjustments: [], readiness: [], threads: [], cycles: [], videos: [], prs: [],
  } as unknown as Database;
}

const setLog = (partial: Partial<SetLog>): SetLog => ({
  id: "set1", prescriptionId: "rx1", studentId: "stu1", setNo: 1,
  isWorking: true, loadKg: 10, reps: 8, rpe: 8, rir: 2, mrs: null,
  note: "", at: "2026-12-13T00:00:00.000Z", ...partial,
});

const req = (body: Record<string, unknown>) =>
  new Request("http://x/api/coach/sets", { method: "PATCH", body: JSON.stringify(body) });

describe("PATCH /api/coach/sets 重量 0", () => {
  it("教練可把輔助項改成 0 kg", async () => {
    hoisted.db = fakeDb([rx({})], [setLog({})]);
    const res = await PATCH(req({ id: "set1", loadKg: 0, reps: 8, rir: 2 }));
    expect(res.status).toBe(200);
    expect(hoisted.db.sets[0].loadKg).toBe(0);
  });

  it("教練把主項改成 0 kg 擋下，原重量不變", async () => {
    hoisted.db = fakeDb(
      [rx({ isMain: true, exercise: "深蹲", effort: "rpe" })],
      [setLog({ loadKg: 100, reps: 5, rpe: 8, rir: null })],
    );
    const res = await PATCH(req({ id: "set1", loadKg: 0, reps: 5, rpe: 8 }));
    expect(res.status).toBe(400);
    expect(hoisted.db.sets[0].loadKg).toBe(100);
  });
});

describe("POST /api/coach/sets 教練補登", () => {
  it("補登第 1 組，後面遞補重排", async () => {
    hoisted.db = fakeDb(
      [rx({ isMain: true, exercise: "深蹲", effort: "rpe", targetRir: undefined })],
      [setLog({ id: "s2", setNo: 2, loadKg: 100, reps: 3, rpe: 8, rir: null })],
    );
    const res = await POST(new Request("http://x/api/coach/sets", { method: "POST", body: JSON.stringify({ prescriptionId: "rx1", loadKg: 105, reps: 3, rpe: 8, insertAtSetNo: 1 }) }));
    expect(res.status).toBe(200);
    const ordered = [...hoisted.db.sets].sort((a, b) => a.setNo - b.setNo);
    expect(ordered.map((s) => [s.setNo, s.loadKg])).toEqual([[1, 105], [2, 100]]);
  });

  it("不是自己學員的動作不能補登", async () => {
    hoisted.db = fakeDb([rx({ studentId: "other" })], []);
    const res = await POST(new Request("http://x/api/coach/sets", { method: "POST", body: JSON.stringify({ prescriptionId: "rx1", loadKg: 10, reps: 8, rir: 2, insertAtSetNo: 1 }) }));
    expect(res.status).toBe(404);
    expect(hoisted.db.sets).toHaveLength(0);
  });
});
