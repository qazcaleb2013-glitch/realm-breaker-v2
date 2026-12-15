import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Database } from "@/lib/types";

const drive = vi.hoisted(() => ({
  version: "1",
  content: null as unknown,
  reads: 0,
  writes: 0,
}));

vi.mock("@/lib/google-drive", () => ({
  driveConfigured: () => true,
  jsonVersion: vi.fn(async () => drive.version),
  readJson: vi.fn(async () => { drive.reads += 1; return structuredClone(drive.content); }),
  writeJson: vi.fn(async (_name: string, data: unknown) => {
    drive.writes += 1;
    drive.content = structuredClone(data);
    drive.version = String(Number(drive.version) + 1);
    return drive.version;
  }),
}));
vi.mock("@/lib/seed", () => ({ createSeed: () => ({}), ensureAccounts: () => false }));

import { mutateDb, readDb } from "@/lib/db";

const empty = () => ({
  users: [], coaches: [], students: [], days: [], prescriptions: [], sets: [],
  adjustments: [], readiness: [], threads: [], cycles: [], videos: [],
}) as unknown as Database;

describe("mutateDb（雲端硬碟）", () => {
  beforeEach(() => { drive.content = empty(); drive.version = "1"; drive.reads = 0; drive.writes = 0; });

  it("版本號沒變時，寫入不用再下載整份資料檔", async () => {
    await readDb((db) => db.sets.length); // 第一次一定要下載
    const readsBefore = drive.reads;
    await mutateDb((db) => { db.sets.push({ id: "s1" } as never); });
    expect(drive.reads).toBe(readsBefore);
    expect(drive.writes).toBe(1);
    await mutateDb((db) => { db.sets.push({ id: "s2" } as never); });
    expect(drive.reads).toBe(readsBefore);
    expect((drive.content as Database).sets.map((s) => s.id)).toEqual(["s1", "s2"]);
  });

  it("別台伺服器改過（版本號變了）就重新下載，不會用舊資料蓋掉別人的組", async () => {
    await readDb((db) => db.sets.length);
    // 別台伺服器寫入了一組
    drive.content = { ...empty(), sets: [{ id: "other" }] };
    drive.version = "99";
    await mutateDb((db) => { db.sets.push({ id: "mine" } as never); });
    expect((drive.content as Database).sets.map((s) => s.id)).toEqual(["other", "mine"]);
  });

  it("skipWrite 為真時不寫回", async () => {
    const r = await mutateDb((db) => db.sets.length, { skipWrite: () => true });
    expect(r).toBe(0);
    expect(drive.writes).toBe(0);
  });
});
