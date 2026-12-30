import { Pool } from "pg";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { migrate } from "@/lib/db-migrate";
import { createPostgresStore, NotImportedError } from "@/lib/db-postgres";
import type { Snapshot, SnapshotCache } from "@/lib/snapshot-cache";
import type { Database } from "@/lib/types";

/** 需要真的 Postgres：TEST_DATABASE_URL=postgres://... npm test（沒設就跳過）。會清掉那個資料庫裡的 app_* 表。 */
const url = process.env.TEST_DATABASE_URL;

const sample = () => ({
  users: [{ id: "u1", name: "教練" }], coaches: [{ id: "c1" }], students: [{ id: "s1" }],
  days: [], prescriptions: [], sets: [{ id: "a", kg: 100 }, { id: "b", kg: 102.5 }],
  adjustments: [], readiness: [], threads: [], cycles: [], videos: [], push: { publicKey: "p", subs: [] },
}) as unknown as Database;
const add = (id: string) => (db: Database) => { db.sets.push({ id } as never); };
const ids = (db: Database) => db.sets.map((s) => s.id);

describe.skipIf(!url)("Postgres 儲存", () => {
  const pools: Pool[] = [];
  /** 每次呼叫等於一台新的伺服器（自己的連線和快取）。 */
  const server = (shared?: SnapshotCache) => {
    const pool = new Pool({ connectionString: url, max: 3 });
    pools.push(pool);
    return createPostgresStore(async () => pool, shared);
  };
  beforeEach(async () => {
    const pool = new Pool({ connectionString: url });
    await pool.query("DROP TABLE IF EXISTS app_meta, app_rows, app_history, app_commits, app_snapshot");
    await pool.end();
  });
  afterAll(async () => { await Promise.all(pools.map((p) => p.end())); });

  it("還沒搬資料時讀寫都直接報錯，不會自己建一份空資料", async () => {
    const s = server();
    await expect(s.read(ids)).rejects.toThrow(NotImportedError);
    await expect(s.mutate(add("x"))).rejects.toThrow(NotImportedError);
    expect(await s.status()).toBeNull();
  });

  it("搬資料後核對通過；重跑一次不寫任何列", async () => {
    const s = server();
    const first = await migrate(s, sample(), "v1");
    expect(first.ok).toBe(true);
    expect((await migrate(s, sample(), "v1")).written).toBe(0);
    expect((await s.status())?.liveSince).toBeNull();
    expect(await s.dump()).toEqual(sample());
  });

  it("兩台伺服器同時寫 60 組，一組都不會少", async () => {
    await migrate(server(), sample(), null);
    const a = server(), b = server();
    await Promise.all([a.read(ids), b.read(ids)]); // 兩台都先拿到舊快取
    await Promise.all(Array.from({ length: 60 }, (_, i) => (i % 2 ? a : b).mutate(add(`n${i}`))));
    const all = ids(await server().read((db) => db));
    expect(all).toHaveLength(62);
    expect(new Set(all).size).toBe(62);
    expect((await a.status())?.liveSince).not.toBeNull();
  });

  it("別台寫的東西，下一次寫入一定看得到", async () => {
    await migrate(server(), sample(), null);
    const a = server(), b = server();
    await a.read(ids);
    await b.mutate((db) => { db.sets[0].id = "a"; (db.sets[0] as { weightKg?: number }).weightKg = 130; db.sets.splice(1, 1); });
    await a.mutate((db) => {
      expect(ids(db)).toEqual(["a"]);
      expect((db.sets[0] as { weightKg?: number }).weightKg).toBe(130);
      db.sets.unshift({ id: "first" } as never);
    });
    expect(ids(await server().read((db) => db))).toEqual(["first", "a"]);
  });

  it("丟例外、skipWrite、沒改東西都不寫入", async () => {
    const s = server();
    await migrate(s, sample(), null);
    await expect(s.mutate((db) => { db.sets.length = 0; throw new Error("壞了"); })).rejects.toThrow("壞了");
    await s.mutate((db) => { db.sets.length = 0; }, { skipWrite: () => true });
    await s.mutate(() => 1);
    expect((await s.status())?.version).toBe(1);
    expect(ids(await s.read((db) => db))).toEqual(["a", "b"]);
    await s.mutate(add("c")); // 鎖有放掉
    expect(ids(await s.read((db) => db))).toEqual(["a", "b", "c"]);
  });

  it("歷史版本組得回當時的整份資料", async () => {
    const s = server();
    await migrate(s, sample(), null);
    await s.mutate(add("c"));
    await s.mutate((db) => { db.sets = []; });
    const list = await s.revisions(60);
    expect(list.map((r) => r.id)).toEqual(["3", "2", "1"]);
    expect(ids((await s.revision("1"))!)).toEqual(["a", "b"]);
    expect(ids((await s.revision("2"))!)).toEqual(["a", "b", "c"]);
    expect(ids((await s.revision("3"))!)).toEqual([]);
    expect(await s.revision("9")).toBeNull();
    expect(await s.revision("1; drop table app_rows")).toBeNull();
  });

  it("冷啟動用壓縮快照加上後來的改動，結果和整份讀一樣", async () => {
    await migrate(server(), sample(), null);
    await server().read(ids); // 產生快照
    const w = server();
    await w.mutate(add("c"));
    await w.mutate((db) => { db.sets = db.sets.filter((x) => x.id !== "a"); });
    const cold = server();
    expect(await cold.read((db) => db)).toEqual(await cold.dump());
    expect(ids(await cold.read((db) => db))).toEqual(["b", "c"]);
  });

  it("新伺服器用區域快取的快照，只向資料庫要後來改的列；還原後的舊快照不會用到", async () => {
    const held = new Map<string, Snapshot>();
    let hits = 0;
    const shared: SnapshotCache = {
      get: async (k) => { const v = held.get(k) ?? null; if (v) hits++; return v; },
      set: async (k, v) => { held.set(k, v); },
    };
    await migrate(server(), sample(), null);
    await server(shared).read(ids);
    expect(held.size).toBe(1);
    await server().mutate(add("c"));
    const cold = server(shared);
    expect(ids(await cold.read((db) => db))).toEqual(["a", "b", "c"]);
    expect(hits).toBe(1);
    // 快取裡放一份「比資料庫新」的快照：不能採用
    const [key, snap] = [...held][0];
    held.set(key, { version: 999, body: snap.body });
    expect(ids(await server(shared).read((db) => db))).toEqual(["a", "b", "c"]);
  });

  it("公開 API 的角色讀不到任何資料", async () => {
    await migrate(server(), sample(), null);
    const pool = new Pool({ connectionString: url, max: 1 });
    pools.push(pool);
    await pool.query("DO $$ BEGIN CREATE ROLE rb_anon_test; EXCEPTION WHEN duplicate_object THEN NULL; END $$");
    await pool.query("GRANT SELECT ON app_meta, app_rows, app_history, app_commits, app_snapshot TO rb_anon_test"); // Supabase 預設會給
    await pool.query("SET ROLE rb_anon_test");
    for (const t of ["app_meta", "app_rows", "app_history", "app_commits", "app_snapshot"]) {
      expect((await pool.query(`SELECT * FROM ${t}`)).rows).toEqual([]);
    }
    await pool.query("RESET ROLE");
  });
});
