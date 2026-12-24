import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Database } from "@/lib/types";

/**
 * readDb 不再複製整份資料庫（共用唯讀快取），mutateDb 用私有工作副本。
 * 這裡驗證：資料不變、修改共用資料會被擋下、寫入失敗／重試／skipWrite 都不會弄髒快取、交錯的讀寫不遺失任何一組。
 */
const drive = vi.hoisted(() => ({
  version: 1,
  content: null as unknown,
  reads: 0,
  writes: 0,
  failNextWrite: false,
  /** 在下一次 jsonVersion 回傳前，模擬別台伺服器寫入 */
  onVersion: null as null | (() => void),
}));

vi.mock("@/lib/google-drive", () => ({
  driveConfigured: () => true,
  jsonVersion: vi.fn(async () => {
    const hook = drive.onVersion;
    drive.onVersion = null;
    hook?.();
    return String(drive.version);
  }),
  readJson: vi.fn(async () => { drive.reads += 1; return structuredClone(drive.content); }),
  writeJson: vi.fn(async (_name: string, data: unknown) => {
    if (drive.failNextWrite) { drive.failNextWrite = false; throw new Error("drive down"); }
    drive.writes += 1;
    drive.content = structuredClone(data);
    drive.version += 1;
    return String(drive.version);
  }),
}));
vi.mock("@/lib/seed", () => ({ createSeed: () => ({}), ensureAccounts: () => false }));

const empty = (): Database => ({
  users: [], coaches: [], students: [], days: [], prescriptions: [], sets: [],
  adjustments: [], readiness: [], threads: [], cycles: [], videos: [],
});
const set = (id: string) => ({ id }) as never;
const ids = (db: Database) => db.sets.map((s) => s.id);

async function fresh() {
  vi.resetModules();
  return import("@/lib/db");
}

beforeEach(() => {
  drive.version = 1; drive.reads = 0; drive.writes = 0; drive.failNextWrite = false; drive.onVersion = null;
  drive.content = { ...empty(), sets: [{ id: "a" }, { id: "b" }], users: [{ id: "u1", name: "x" }] };
});

describe("共用唯讀快取", () => {
  it("讀到的內容和資料檔一模一樣，連續讀同一個物件（沒有複製）", async () => {
    const { readDb } = await fresh();
    const a = await readDb((db) => db);
    const b = await readDb((db) => db);
    expect(a).toBe(b);
    expect(JSON.parse(JSON.stringify(a))).toEqual(drive.content);
  });

  it("寫入前後：舊的讀取結果不變，新讀取看到新資料，其他資料完全一致", async () => {
    const { readDb, mutateDb } = await fresh();
    const before = await readDb((db) => db);
    const snapshot = JSON.stringify(before);
    await mutateDb((db) => { db.sets.push(set("c")); });
    expect(JSON.stringify(before)).toBe(snapshot); // 舊快照沒被動到
    const after = await readDb((db) => db);
    expect(ids(after)).toEqual(["a", "b", "c"]);
    expect(after.users).toEqual(before.users);
    expect(drive.content).toEqual(JSON.parse(JSON.stringify(after)));
  });

  it("修改讀取結果會當場丟例外（開發／測試的 deep-freeze 防護）", async () => {
    const { readDb } = await fresh();
    await expect(readDb((db) => { db.sets.push(set("x")); })).rejects.toThrow(TypeError);
    await expect(readDb((db) => { db.sets[0].id = "zzz"; })).rejects.toThrow(TypeError);
    await expect(readDb((db) => { db.sets.sort((p, q) => q.id.localeCompare(p.id)); })).rejects.toThrow(TypeError);
    await expect(readDb((db) => { db.sets.reverse(); })).rejects.toThrow(TypeError);
    await expect(readDb((db) => { (db as unknown as Record<string, unknown>).extra = 1; })).rejects.toThrow(TypeError);
    await expect(readDb((db) => { delete (db.users[0] as Partial<typeof db.users[0]>).name; })).rejects.toThrow(TypeError);
    // 先複製再排序是允許的
    await expect(readDb((db) => [...db.sets].sort((p, q) => q.id.localeCompare(p.id)).map((s) => s.id))).resolves.toEqual(["b", "a"]);
    expect(ids(await readDb((db) => db))).toEqual(["a", "b"]);
  });

  it("寫入結果裡指到資料庫的東西之後也不能被改（避免弄髒快取）", async () => {
    const { readDb, mutateDb } = await fresh();
    const r = await mutateDb((db) => { db.sets.push(set("c")); return db.sets[2]; });
    expect(() => { (r as { id: string }).id = "hacked"; }).toThrow(TypeError);
    expect(ids(await readDb((db) => db))).toEqual(["a", "b", "c"]);
  });
});

describe("mutateDb 的寫入安全", () => {
  it("fn 改到一半丟例外：不寫入、快取不受影響", async () => {
    const { readDb, mutateDb } = await fresh();
    await readDb((db) => db.sets.length);
    await expect(mutateDb((db) => { db.sets.push(set("half")); db.users[0].name = "changed"; throw new Error("boom"); })).rejects.toThrow("boom");
    expect(drive.writes).toBe(0);
    const db = await readDb((d) => d);
    expect(ids(db)).toEqual(["a", "b"]);
    expect(db.users[0].name).toBe("x");
    // 之後的寫入照常
    await mutateDb((d) => { d.sets.push(set("ok")); });
    expect((drive.content as Database).sets.map((s) => s.id)).toEqual(["a", "b", "ok"]);
  });

  it("skipWrite 為真：fn 的修改不會漏進快取，也不寫入", async () => {
    const { readDb, mutateDb } = await fresh();
    await mutateDb((db) => { db.sets.push(set("dup")); return "dup"; }, { skipWrite: () => true });
    expect(drive.writes).toBe(0);
    expect(ids(await readDb((d) => d))).toEqual(["a", "b"]);
  });

  it("寫入失敗：快取仍是舊資料，沒有半套修改；下一次寫入可以成功", async () => {
    const { readDb, mutateDb } = await fresh();
    await readDb((db) => db.sets.length);
    drive.failNextWrite = true;
    await expect(mutateDb((db) => { db.sets.push(set("lost")); })).rejects.toThrow("drive down");
    expect(ids(await readDb((d) => d))).toEqual(["a", "b"]);
    await mutateDb((db) => { db.sets.push(set("again")); });
    expect((drive.content as Database).sets.map((s) => s.id)).toEqual(["a", "b", "again"]);
    expect(ids(await readDb((d) => d))).toEqual(["a", "b", "again"]);
  });

  it("版本衝突重試：第一次的修改丟掉，在別台寫入的最新資料上重做，兩邊的組都在", async () => {
    const { readDb, mutateDb } = await fresh();
    await readDb((db) => db.sets.length);
    let calls = 0;
    // load(true) 問第一次版本號時什麼都不做；第 2 次問（存檔前的衝突檢查）時，別台伺服器剛好寫入了 "other"。
    drive.onVersion = () => {
      drive.onVersion = () => {
        drive.content = { ...(drive.content as Database), sets: [...(drive.content as Database).sets, { id: "other" }] };
        drive.version += 1;
      };
    };
    const r = await mutateDb((db) => { calls += 1; db.sets.push(set("mine")); return calls; });
    expect(r).toBe(2);
    expect((drive.content as Database).sets.map((s) => s.id)).toEqual(["a", "b", "other", "mine"]);
    expect(ids(await readDb((d) => d))).toEqual(["a", "b", "other", "mine"]);
  });

  it("別台改過、本機快取還是舊的：寫入前重新下載，不蓋掉別人的組", async () => {
    const { readDb, mutateDb } = await fresh();
    await readDb((db) => db.sets.length);
    drive.content = { ...(drive.content as Database), sets: [{ id: "a" }, { id: "b" }, { id: "remote" }] };
    drive.version += 1;
    await mutateDb((db) => { db.sets.push(set("mine")); });
    expect((drive.content as Database).sets.map((s) => s.id)).toEqual(["a", "b", "remote", "mine"]);
  });

  it("資料檔不存在（第一次啟動）：補齊欄位寫回，快取可正常讀寫", async () => {
    drive.content = null;
    const { readDb, mutateDb } = await fresh();
    const db = await readDb((d) => d);
    expect(db.sets).toEqual([]);
    expect(drive.writes).toBe(1); // 髒的種子只存一次
    await mutateDb((d) => { d.sets.push(set("first")); });
    expect((drive.content as Database).sets.map((s) => s.id)).toEqual(["first"]);
    expect(ids(await readDb((d) => d))).toEqual(["first"]);
  });
});

describe("交錯的讀與寫", () => {
  it("同時送出 30 個寫入夾雜讀取：一組都不會少，讀到的快照永遠完整（不會看到半套）", async () => {
    const { readDb, mutateDb } = await fresh();
    const seen: number[][] = [];
    const jobs: Promise<unknown>[] = [];
    for (let i = 0; i < 30; i++) {
      jobs.push(mutateDb((db) => {
        db.sets.push(set(`w${i}-1`));
        db.sets.push(set(`w${i}-2`)); // 每次寫入固定成對，讀到奇數就是看到半套
      }));
      jobs.push(readDb((db) => { seen.push([db.sets.length]); return db.sets.length; }));
    }
    await Promise.all(jobs);
    for (const [n] of seen) expect(n % 2).toBe(0);
    const final = (drive.content as Database).sets.map((s) => s.id);
    expect(final.length).toBe(2 + 60);
    for (let i = 0; i < 30; i++) expect(final).toContain(`w${i}-1`);
    expect(ids(await readDb((d) => d))).toEqual(final);
  });

  it("寫入進行中的讀取：先排的讀取看到舊的、完整的快照", async () => {
    const { readDb, mutateDb } = await fresh();
    await readDb((db) => db.sets.length);
    const held = await readDb((d) => d); // 拿著舊快照
    const w = mutateDb((db) => { db.sets.push(set("c")); });
    const during = readDb((d) => d.sets.length);
    await w;
    expect(held.sets.length).toBe(2);
    expect(await during).toBe(3); // 讀取排在寫入之後（佇列），看到新資料
    expect(await readDb((d) => d.sets.length)).toBe(3);
  });
});
