import { brotliCompressSync, brotliDecompressSync, constants } from "node:zlib";
import type { Pool, PoolClient } from "pg";
import { applyChanges, assemble, diffRows, type Change, type Row, type RowIndex } from "@/lib/db-rows";
import { deepFreeze } from "@/lib/freeze";
import type { SnapshotCache } from "@/lib/snapshot-cache";
import type { Database } from "@/lib/types";

/**
 * PostgreSQL 版的資料儲存（Supabase 或任何 Postgres 都可以）。
 *
 * - 一筆資料一列（見 db-rows.ts），寫入只寫改過的列，不再整份重寫。
 * - 每次寫入先鎖住 app_meta 那一列，所有伺服器的寫入一個接一個，不會互相蓋掉。
 * - app_history 只增不改，可以組回任何一次寫入當下的整份資料（取代雲端硬碟的版本紀錄）。
 * - 讀取只抓「上次之後改過的列」。新開的伺服器先拿壓縮快照（區域快取，沒有才向資料庫要），
 *   再補上快照之後改過的列，省流量（Supabase 免費方案每月傳出 5 GB）。
 * - 所有資料表開啟 RLS 且沒有任何政策：Supabase 的公開 API 讀不到任何一列，只有這個網站的連線讀得到。
 */
export const SCHEMA = `
CREATE TABLE IF NOT EXISTS app_meta (
  id smallint PRIMARY KEY CHECK (id = 1),
  epoch text NOT NULL DEFAULT gen_random_uuid()::text,
  version bigint NOT NULL,
  imported_at timestamptz,
  source_version text,
  live_since timestamptz
);
CREATE TABLE IF NOT EXISTS app_rows (
  collection text NOT NULL,
  key text NOT NULL,
  pos double precision NOT NULL,
  data json NOT NULL,
  rev bigint NOT NULL,
  deleted boolean NOT NULL DEFAULT false,
  PRIMARY KEY (collection, key)
);
CREATE INDEX IF NOT EXISTS app_rows_rev ON app_rows (rev);
CREATE TABLE IF NOT EXISTS app_history (
  rev bigint NOT NULL,
  collection text NOT NULL,
  key text NOT NULL,
  pos double precision NOT NULL,
  data json NOT NULL,
  deleted boolean NOT NULL,
  PRIMARY KEY (collection, key, rev)
);
CREATE INDEX IF NOT EXISTS app_history_rev ON app_history (rev);
CREATE TABLE IF NOT EXISTS app_commits (rev bigint PRIMARY KEY, at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS app_snapshot (id smallint PRIMARY KEY CHECK (id = 1), version bigint NOT NULL, body text NOT NULL);
INSERT INTO app_meta (id, version) VALUES (1, 0) ON CONFLICT (id) DO NOTHING;
ALTER TABLE app_meta ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_rows ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_commits ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_snapshot ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON app_meta, app_rows, app_history, app_commits, app_snapshot FROM anon, authenticated;
  END IF;
END $$;
`;

export class NotImportedError extends Error {
  constructor() { super("資料庫還沒搬資料（請先到教練端「資料庫」頁按「搬資料」）"); }
}

type Queryable = Pick<PoolClient, "query">;
interface Cache { version: number; index: RowIndex; db: Database; at: number }

const CHUNK = 2000;
const CACHE_MS = 2000;
/** 快照之後累積超過這麼多列改動，就重做一份快照。 */
const SNAPSHOT_AFTER = 300;

const GUARD = process.env.NODE_ENV !== "production";

/** 讀版本號和 since 之後改過的列。單一查詢，看到的是同一個時間點。 */
async function pull(q: Queryable, since: number): Promise<{ version: number; changes: Change[] }> {
  let rows: { version: string; collection: string | null; key: string; pos: number; data: string; deleted: boolean }[];
  try {
    ({ rows } = await q.query(
      `SELECT m.version::text AS version, r.collection, r.key, r.pos, r.data::text AS data, r.deleted
         FROM app_meta m LEFT JOIN app_rows r ON r.rev > $1 WHERE m.id = 1`,
      [since],
    ));
  } catch (error) {
    if ((error as { code?: string }).code === "42P01") throw new NotImportedError(); // 資料表不存在
    throw error;
  }
  const version = Number(rows[0]?.version ?? 0);
  if (version === 0) throw new NotImportedError();
  const changes: Change[] = [];
  for (const r of rows) {
    if (r.collection !== null) changes.push({ collection: r.collection, key: r.key, pos: r.pos, data: r.data, deleted: r.deleted });
  }
  return { version, changes };
}

async function writeRows(client: PoolClient, rev: number, changes: Change[]) {
  for (let i = 0; i < changes.length; i += CHUNK) {
    const part = changes.slice(i, i + CHUNK);
    const args = [
      part.map((c) => c.collection), part.map((c) => c.key), part.map((c) => c.pos),
      part.map((c) => c.data), part.map((c) => c.deleted), rev,
    ];
    const source = "unnest($1::text[], $2::text[], $3::float8[], $4::text[], $5::boolean[]) AS t(c, k, p, d, x)";
    await client.query(
      `INSERT INTO app_rows (collection, key, pos, data, deleted, rev) SELECT c, k, p, d::json, x, $6::bigint FROM ${source}
       ON CONFLICT (collection, key) DO UPDATE SET pos = excluded.pos, data = excluded.data, deleted = excluded.deleted, rev = excluded.rev`,
      args,
    );
    await client.query(
      `INSERT INTO app_history (collection, key, pos, data, deleted, rev) SELECT c, k, p, d::json, x, $6::bigint FROM ${source}`,
      args,
    );
  }
  await client.query("INSERT INTO app_commits (rev) VALUES ($1)", [rev]);
  await client.query("UPDATE app_meta SET version = $1 WHERE id = 1", [rev]);
}

async function inTransaction<T>(pool: Pool, fn: (client: PoolClient) => Promise<{ commit: boolean; value: T }>): Promise<T> {
  const client = await pool.connect();
  let broken: Error | undefined;
  try {
    // 函式被凍結或卡住時，資料庫會自己放掉鎖
    await client.query("BEGIN; SET LOCAL lock_timeout = '15s'; SET LOCAL idle_in_transaction_session_timeout = '20s'");
    const { commit, value } = await fn(client);
    await client.query(commit ? "COMMIT" : "ROLLBACK");
    return value;
  } catch (error) {
    await client.query("ROLLBACK").catch((e: Error) => { broken = e; });
    throw error;
  } finally {
    client.release(broken);
  }
}

export interface MutateOptions<T> { skipWrite?: (result: T) => boolean }
export interface Revision { id: string; modifiedTime: string }
export interface StoreStatus {
  version: number;
  importedAt: string | null;
  sourceVersion: string | null;
  liveSince: string | null;
}

const pack = (index: RowIndex): string => {
  const rows: [string, string, number, string][] = [];
  for (const [collection, map] of index) for (const [key, e] of map) rows.push([collection, key, e.pos, e.data]);
  return brotliCompressSync(JSON.stringify(rows), {
    params: { [constants.BROTLI_PARAM_QUALITY]: 5, [constants.BROTLI_PARAM_LGWIN]: 24 },
  }).toString("base64");
};

const unpack = (body: string): Change[] =>
  (JSON.parse(brotliDecompressSync(Buffer.from(body, "base64")).toString("utf8")) as [string, string, number, string][])
    .map(([collection, key, pos, data]) => ({ collection, key, pos, data, deleted: false }));

export function createPostgresStore(getPool: () => Promise<Pool>, shared?: SnapshotCache) {
  let cache: Cache | null = null;
  let loading: Promise<Cache> | null = null;
  let queue: Promise<unknown> = Promise.resolve();

  const install = (version: number, index: RowIndex, db: Database) => {
    cache = { version, index, db: GUARD ? deepFreeze(db) : db, at: Date.now() };
    return cache;
  };

  /** 把抓回來的改動套到目前的快取上。快取已經比它新就不動。 */
  function absorb(version: number, changes: Change[]): Cache {
    const have = cache!;
    if (version <= have.version) { have.at = Date.now(); return have; }
    const { index, touched } = applyChanges(have.index, changes);
    return install(version, index, assemble(index, have.db, touched));
  }

  async function coldLoad(): Promise<Cache> {
    const pool = await getPool();
    let meta: { epoch: string; version: string } | undefined;
    try {
      meta = (await pool.query("SELECT epoch, version::text AS version FROM app_meta WHERE id = 1")).rows[0];
    } catch (error) {
      if ((error as { code?: string }).code === "42P01") throw new NotImportedError();
      throw error;
    }
    if (!meta || meta.version === "0") throw new NotImportedError();
    const current = Number(meta.version);
    const key = `snapshot-${meta.epoch}`;

    // 版本比資料庫還新的快照代表資料庫被還原過，不能用
    let snapshot = (await shared?.get(key)) ?? null;
    let fromShared = true;
    if (!snapshot || snapshot.version > current) {
      fromShared = false;
      const row = (await pool.query("SELECT version::text AS version, body FROM app_snapshot WHERE id = 1")).rows[0];
      snapshot = row && Number(row.version) <= current ? { version: Number(row.version), body: row.body as string } : null;
    }
    const fresh = await pull(pool, snapshot?.version ?? 0);
    const first = applyChanges(new Map(), snapshot ? unpack(snapshot.body) : []);
    const { index } = applyChanges(first.index, fresh.changes);
    const state = install(fresh.version, index, assemble(index));

    if (!snapshot || fresh.changes.length > SNAPSHOT_AFTER) {
      const next = { version: state.version, body: pack(state.index) };
      try {
        await pool.query(
          `INSERT INTO app_snapshot (id, version, body) VALUES (1, $1, $2)
           ON CONFLICT (id) DO UPDATE SET version = excluded.version, body = excluded.body`,
          [next.version, next.body],
        );
        await shared?.set(key, next);
      } catch (error) {
        console.error("快照沒存成功", error);
      }
    } else if (!fromShared) await shared?.set(key, snapshot);
    return state;
  }

  async function load(force: boolean): Promise<Cache> {
    if (!cache) {
      loading ??= coldLoad().finally(() => { loading = null; });
      return loading;
    }
    if (!force && Date.now() - cache.at < CACHE_MS) return cache;
    const pool = await getPool();
    const since = cache.version;
    const fresh = await pull(pool, since);
    if (!cache || fresh.version < since) { cache = null; return load(true); }
    return absorb(fresh.version, fresh.changes);
  }

  async function read<T>(fn: (db: Database) => T): Promise<T> {
    await queue.catch(() => undefined);
    return fn((await load(false)).db);
  }

  /** 讀寫。整段在資料庫的鎖裡面進行：fn 看到的一定是最新資料，寫入期間沒有別人能插隊。fn 不可以是 async。 */
  function mutate<T>(fn: (db: Database) => T, opts: MutateOptions<T> = {}): Promise<T> {
    const run = queue.catch(() => undefined).then(async () => {
      if (!cache) await load(false);
      const pool = await getPool();
      let written: { rev: number; base: Cache; changes: Change[]; values: unknown[]; db: Database } | null = null;
      const result = await inTransaction(pool, async (client) => {
        const meta = await client.query("SELECT version::text AS version FROM app_meta WHERE id = 1 FOR UPDATE");
        const locked = Number(meta.rows[0]?.version ?? 0);
        if (locked === 0) throw new NotImportedError();
        if (cache && locked < cache.version) cache = null;
        if (!cache) {
          const all = await pull(client, 0);
          const { index } = applyChanges(new Map(), all.changes);
          install(all.version, index, assemble(index));
        } else if (locked > cache.version) {
          const fresh = await pull(client, cache.version);
          absorb(fresh.version, fresh.changes);
        }
        const base = cache!;
        const db = structuredClone(base.db);
        const value = fn(db);
        if (opts.skipWrite?.(value)) return { commit: false, value };
        const { changes, values } = diffRows(base.index, db);
        if (changes.length === 0) return { commit: false, value };
        await writeRows(client, locked + 1, changes);
        await client.query("UPDATE app_meta SET live_since = now() WHERE id = 1 AND live_since IS NULL");
        written = { rev: locked + 1, base, changes, values, db };
        return { commit: true, value };
      });
      const done = written as { rev: number; base: Cache; changes: Change[]; values: unknown[]; db: Database } | null;
      // 交易成功才換快取；期間若有別的讀取已經更新到一樣新，就留它那份
      if (done && cache === done.base) {
        const { index } = applyChanges(done.base.index, done.changes, done.values);
        install(done.rev, index, done.db);
      }
      return result;
    });
    queue = run;
    return run;
  }

  /**
   * 把整份資料放進資料庫（搬資料用）。和現有內容比較後只寫差異，所以可以重跑；舊狀態留在歷史裡。
   * 只給「資料庫還沒正式啟用」時用。
   */
  async function replaceAll(source: Database, sourceVersion: string | null): Promise<{ written: number; version: number }> {
    const pool = await getPool();
    await pool.query(SCHEMA);
    const out = await inTransaction(pool, async (client) => {
      const meta = await client.query("SELECT version::text AS version FROM app_meta WHERE id = 1 FOR UPDATE");
      const locked = Number(meta.rows[0].version);
      let index: RowIndex = new Map();
      if (locked > 0) index = applyChanges(index, (await pull(client, 0)).changes).index;
      const { changes } = diffRows(index, source);
      if (changes.length) await writeRows(client, locked + 1, changes);
      await client.query("UPDATE app_meta SET imported_at = now(), source_version = $1 WHERE id = 1", [sourceVersion]);
      return { commit: true, value: { written: changes.length, version: changes.length ? locked + 1 : locked } };
    });
    cache = null;
    return out;
  }

  /** 不走快取，把資料庫現在的內容整份讀出來（驗證、匯出用）。 */
  async function dump(): Promise<Database> {
    const { changes } = await pull(await getPool(), 0);
    return assemble(applyChanges(new Map(), changes).index);
  }

  async function status(): Promise<StoreStatus | null> {
    const pool = await getPool();
    try {
      const r = (await pool.query("SELECT version::text AS version, imported_at, source_version, live_since FROM app_meta WHERE id = 1")).rows[0];
      if (!r || Number(r.version) === 0) return null;
      return {
        version: Number(r.version),
        importedAt: r.imported_at?.toISOString() ?? null,
        sourceVersion: r.source_version,
        liveSince: r.live_since?.toISOString() ?? null,
      };
    } catch (error) {
      if ((error as { code?: string }).code === "42P01") return null;
      throw error;
    }
  }

  /** 歷史版本，新的在前：最近 10 次寫入，再往前每小時留最後一次。 */
  async function revisions(max: number): Promise<Revision[]> {
    const { rows } = await (await getPool()).query(
      `SELECT rev::text AS rev, at FROM (
         SELECT rev, at, row_number() OVER (ORDER BY rev DESC) AS recent,
                row_number() OVER (PARTITION BY date_trunc('hour', at) ORDER BY rev DESC) AS in_hour
           FROM app_commits) c
       WHERE recent <= 10 OR in_hour = 1 ORDER BY c.rev DESC LIMIT $1`,
      [max],
    );
    return rows.map((r: { rev: string; at: Date }) => ({ id: r.rev, modifiedTime: r.at.toISOString() }));
  }

  /** 某一次寫入完成當下的整份資料：拿現在的資料，把那之後改過的列換回當時的樣子（只下載改過的列）。 */
  async function revision(id: string): Promise<Database | null> {
    if (!/^\d{1,15}$/.test(id)) return null;
    const pool = await getPool();
    const known = await pool.query("SELECT 1 FROM app_commits WHERE rev = $1", [id]);
    if (known.rows.length === 0) return null;
    const now = await load(true);
    const { rows } = await pool.query(
      `SELECT c.collection, c.key, h.pos, h.data::text AS data, h.deleted
         FROM (SELECT DISTINCT collection, key FROM app_history WHERE rev > $1) c
         LEFT JOIN LATERAL (
           SELECT pos, data, deleted FROM app_history x
            WHERE x.collection = c.collection AND x.key = c.key AND x.rev <= $1 ORDER BY x.rev DESC LIMIT 1) h ON true`,
      [id],
    );
    const back = (rows as (Row & { deleted: boolean | null })[]).map((r) =>
      r.deleted === false ? { ...r, deleted: false } : { collection: r.collection, key: r.key, pos: 0, data: "null", deleted: true });
    return structuredClone(assemble(applyChanges(now.index, back).index));
  }

  return { read, mutate, replaceAll, dump, status, revisions, revision };
}

export type PostgresStore = ReturnType<typeof createPostgresStore>;
