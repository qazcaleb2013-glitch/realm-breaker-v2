import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Database, Prescription, SetLog } from "@/lib/types";

const hoisted = vi.hoisted(() => ({ db: null as unknown as Database, skipped: false }));

vi.mock("@/lib/auth", () => ({
  requireRole: vi.fn(async () => ({ user: { profileId: "stu1" } })),
}));
vi.mock("@/lib/db", () => ({
  mutateDb: vi.fn(async (fn: (db: Database) => unknown, opts?: { skipWrite?: (r: unknown) => boolean }) => {
    const r = fn(hoisted.db);
    hoisted.skipped = opts?.skipWrite?.(r) ?? false;
    return r;
  }),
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

function setLog(partial: Partial<SetLog>): SetLog {
  return {
    id: "set1", prescriptionId: "rx1", studentId: "stu1", setNo: 1,
    isWorking: true, loadKg: 10, reps: 8, rpe: 8, rir: 2, mrs: null,
    note: "", at: "2026-12-13T00:00:00.000Z", ...partial,
  };
}

function fakeDb(prescriptions: Prescription[], sets: SetLog[] = []): Database {
  return {
    users: [], coaches: [], students: [], days: [], prescriptions, sets,
    adjustments: [], readiness: [], threads: [], cycles: [], videos: [], prs: [],
  } as unknown as Database;
}

const req = (method: string, body: Record<string, unknown>) =>
  new Request("http://x/api/student/sets", { method, body: JSON.stringify(body) });

describe("POST /api/student/sets 重量 0", () => {
  beforeEach(() => { hoisted.db = fakeDb([rx({})]); });

  it("輔助項明確輸入 0 kg 可以記錄（自體重引體無負重）", async () => {
    const res = await POST(req("POST", { prescriptionId: "rx1", loadKg: 0, reps: 8, rir: 2 }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.set.loadKg).toBe(0);
    expect(hoisted.db.sets).toHaveLength(1);
  });

  it("主項 0 kg 擋下，不寫入", async () => {
    hoisted.db = fakeDb([rx({ isMain: true, exercise: "深蹲", effort: "rpe" })]);
    const res = await POST(req("POST", { prescriptionId: "rx1", loadKg: 0, reps: 5, rpe: 8 }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain("大於 0");
    expect(hoisted.db.sets).toHaveLength(0);
  });

  it("空白（缺 loadKg）擋下，不會記成 0", async () => {
    const res = await POST(req("POST", { prescriptionId: "rx1", reps: 8, rir: 2 }));
    expect(res.status).toBe(400);
    expect(hoisted.db.sets).toHaveLength(0);
  });
});

describe("PATCH /api/student/sets 編輯已完成組", () => {
  it("重量、次數、RPE、熱身／正式都可修改並儲存", async () => {
    hoisted.db = fakeDb(
      [rx({ isMain: true, exercise: "深蹲", effort: "rpe" })],
      [setLog({ setNo: 2, loadKg: 88.75, reps: 8, rpe: 6, rir: null })],
    );
    const res = await PATCH(req("PATCH", { id: "set1", loadKg: 105, reps: 6, rpe: 7.5, isWorking: false }));
    expect(res.status).toBe(200);
    expect(hoisted.db.sets[0]).toMatchObject({ setNo: 2, loadKg: 105, reps: 6, rpe: 7.5, isWorking: false });
  });

  it("輔助項已記錄組可改成 0 kg", async () => {
    hoisted.db = fakeDb([rx({})], [setLog({})]);
    const res = await PATCH(req("PATCH", { id: "set1", loadKg: 0, reps: 8, rir: 2 }));
    expect(res.status).toBe(200);
    expect(hoisted.db.sets[0].loadKg).toBe(0);
  });

  it("主項已記錄組改成 0 kg 擋下，原重量不變", async () => {
    hoisted.db = fakeDb(
      [rx({ isMain: true, exercise: "深蹲", effort: "rpe" })],
      [setLog({ loadKg: 100, reps: 5, rpe: 8, rir: null })],
    );
    const res = await PATCH(req("PATCH", { id: "set1", loadKg: 0, reps: 5, rpe: 8 }));
    expect(res.status).toBe(400);
    expect(hoisted.db.sets[0].loadKg).toBe(100);
  });
});

describe("POST /api/student/sets 補登插入", () => {
  const mainRx = () => rx({ isMain: true, exercise: "深蹲", effort: "rpe", targetRir: undefined });
  const existing = () => [
    setLog({ id: "s2", setNo: 2, loadKg: 100, reps: 3, rpe: 8, rir: null }),
    setLog({ id: "s3", setNo: 3, loadKg: 100, reps: 3, rpe: 8.5, rir: null }),
  ];

  it("誤刪第 1 組後補登第 1 組，後面組號遞補重排", async () => {
    hoisted.db = fakeDb([mainRx()], existing());
    const res = await POST(req("POST", { prescriptionId: "rx1", loadKg: 105, reps: 3, rpe: 8, insertAtSetNo: 1 }));
    expect(res.status).toBe(200);
    const ordered = [...hoisted.db.sets].sort((a, b) => a.setNo - b.setNo);
    expect(ordered.map((s) => [s.setNo, s.loadKg])).toEqual([[1, 105], [2, 100], [3, 100]]);
  });

  it("插入中間位置，後續組號 +1", async () => {
    hoisted.db = fakeDb([mainRx()], existing());
    const res = await POST(req("POST", { prescriptionId: "rx1", loadKg: 102.5, reps: 3, rpe: 8, insertAtSetNo: 3 }));
    expect(res.status).toBe(200);
    const ordered = [...hoisted.db.sets].sort((a, b) => a.setNo - b.setNo);
    expect(ordered.map((s) => s.loadKg)).toEqual([100, 100, 102.5]);
    expect(ordered.map((s) => s.setNo)).toEqual([1, 2, 3]);
  });

  it("補登位置超出範圍擋下，不寫入", async () => {
    hoisted.db = fakeDb([mainRx()], existing());
    const res = await POST(req("POST", { prescriptionId: "rx1", loadKg: 105, reps: 3, rpe: 8, insertAtSetNo: 9 }));
    expect(res.status).toBe(400);
    expect(hoisted.db.sets).toHaveLength(2);
  });

  it("補登主項 0 kg 擋下；別人的動作找不到", async () => {
    hoisted.db = fakeDb([mainRx()], existing());
    expect((await POST(req("POST", { prescriptionId: "rx1", loadKg: 0, reps: 3, rpe: 8, insertAtSetNo: 1 }))).status).toBe(400);
    hoisted.db = fakeDb([rx({ studentId: "other" })], []);
    expect((await POST(req("POST", { prescriptionId: "rx1", loadKg: 10, reps: 8, rir: 2, insertAtSetNo: 1 }))).status).toBe(404);
  });
});

describe("POST /api/student/sets 重送同一組（clientId）", () => {
  beforeEach(() => { hoisted.db = fakeDb([rx({})]); hoisted.skipped = false; });

  it("第一次送出會寫入", async () => {
    const res = await POST(req("POST", { prescriptionId: "rx1", loadKg: 50, reps: 8, rir: 2, clientId: "c-1" }));
    expect(res.status).toBe(200);
    expect(hoisted.skipped).toBe(false);
    expect(hoisted.db.sets).toHaveLength(1);
  });

  it("同一個 clientId 再送一次：回傳原本那一組，不重複記錄，也不用重寫資料檔", async () => {
    hoisted.db = fakeDb([rx({})], [setLog({ id: "set-a", clientId: "c-1", loadKg: 50 })]);
    const res = await POST(req("POST", { prescriptionId: "rx1", loadKg: 50, reps: 8, rir: 2, clientId: "c-1" }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.set.id).toBe("set-a");
    expect(body.duplicate).toBeUndefined();
    expect(hoisted.db.sets).toHaveLength(1);
    expect(hoisted.skipped).toBe(true);
  });

  it("資料有誤被擋下時也不寫資料檔", async () => {
    hoisted.db = fakeDb([rx({ isMain: true, exercise: "深蹲", effort: "rpe" })]);
    const res = await POST(req("POST", { prescriptionId: "rx1", loadKg: 0, reps: 5, rpe: 8 }));
    expect(res.status).toBe(400);
    expect(hoisted.skipped).toBe(true);
  });
});
