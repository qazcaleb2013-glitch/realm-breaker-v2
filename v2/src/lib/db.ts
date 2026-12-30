import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createPostgresStore } from "@/lib/db-postgres";
import { deepFreeze } from "@/lib/freeze";
import { driveConfigured, jsonVersion, listJsonRevisions, readJson, readJsonRevision, writeJson } from "@/lib/google-drive";
import { getPool } from "@/lib/pg-pool";
import { runtimeSnapshotCache } from "@/lib/snapshot-cache";
import { createSeed, ensureAccounts } from "@/lib/seed";
import type { Database } from "@/lib/types";

/**
 * 資料儲存。DB_BACKEND=postgres 時存在 PostgreSQL（見 db-postgres.ts）；否則：
 * 設定好 Google 授權時存在雲端硬碟（db.json），
 * 否則存在本機檔案（開發）或 /tmp（Vercel 尚未連接雲端硬碟時，資料不會長久保存）。
 */
const dataDir = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : process.env.VERCEL
    ? "/tmp/strength-log-v2"
    : path.join(process.cwd(), "data");
const dbPath = path.join(dataDir, "db.json");
const DRIVE_FILE = "db.json";

const KEYS = [
  "users", "coaches", "students", "days", "prescriptions", "sets",
  "adjustments", "readiness", "threads", "cycles", "videos",
] as const;

/** 影片、統整等「檔案」放哪裡。和訓練資料存哪裡無關（見 databaseMode）。 */
export function storageMode(): "drive" | "file" {
  return driveConfigured() ? "drive" : "file";
}

/** 訓練資料存哪裡。要明確設 DB_BACKEND=postgres 才會換；只設了連線資訊不會換。 */
export function databaseMode(): "postgres" | "drive" | "file" {
  return process.env.DB_BACKEND === "postgres" ? "postgres" : storageMode();
}

export const postgresStore = createPostgresStore(getPool, runtimeSnapshotCache);

async function rawLoad(): Promise<Database | null> {
  if (storageMode() === "drive") return readJson<Database>(DRIVE_FILE);
  try {
    return JSON.parse(readFileSync(dbPath, "utf8")) as Database;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

async function rawSave(db: Database): Promise<string | null> {
  if (storageMode() === "drive") return writeJson(DRIVE_FILE, db);
  mkdirSync(dataDir, { recursive: true });
  const tmp = `${dbPath}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(db, null, 2));
  renameSync(tmp, dbPath); // 原子替換，寫到一半當機不會留下壞檔
  return null;
}

// 每個伺服器實例只做一次帳號檢查與密碼同步，避免每次請求都跑 bcrypt。
let accountsChecked = false;
// 雲端硬碟讀取較慢：唯讀請求共用 2 秒內的快取；寫入一律重新讀取最新版。
// 超過 2 秒後不直接重下載整份 JSON，先問雲端硬碟「版本號有沒有變」（很小的請求），沒變就沿用。
//
// 快取裡的資料庫物件是「共用、唯讀」的：readDb 直接把它交給 callback，不再整份複製
// （db.json 十幾 MB，複製一次要吃幾百毫秒的 CPU）。因此：
//  1. readDb 的 callback 與它回傳的東西絕對不能被修改；開發／測試環境會把它 deep-freeze，改了就丟例外。
//  2. mutateDb 一律先複製出私有的工作副本再交給 fn；fn 丟例外、skipWrite、版本衝突重試時，
//     這份副本直接丟掉，共用快取完全不受影響。只有寫入成功後，工作副本才取代快取。
let cache: { db: Database; at: number; version: string | null } | null = null;
const CACHE_MS = 2000;
const REVALIDATE_MAX_MS = 10 * 60_000;

/** 開發／測試才凍結（正式環境不付這個成本）。凍結後任何修改共用資料庫的程式都會當場丟 TypeError。 */
const GUARD = process.env.NODE_ENV !== "production";

export { deepFreeze };

function install(db: Database, version: string | null) {
  cache = { db: GUARD ? deepFreeze(db) : db, at: Date.now(), version };
}

/** 回傳共用的快取資料庫（唯讀，不可修改）。 */
async function load(fresh: boolean): Promise<Database> {
  if (!fresh && cache && Date.now() - cache.at < CACHE_MS) return cache.db;
  // 先讀版本號再下載內容：內容只會比版本號新不會舊，最壞只是多下載一次。
  let version: string | null = null;
  if (storageMode() === "drive") {
    version = await jsonVersion(DRIVE_FILE);
    // 版本號沒變就代表內容沒變，直接用手上的這份。寫入（fresh）也一樣：
    // db.json 很大（十幾 MB），每次寫入都重新下載會拖慢好幾秒，兩台伺服器互相蓋掉的機會也跟著變大。
    const sameVersion = Boolean(cache && version && cache.version === version);
    if (sameVersion && cache && (fresh || Date.now() - cache.at < REVALIDATE_MAX_MS)) {
      cache.at = Date.now();
      return cache.db;
    }
  }
  let db = await rawLoad();
  let dirty = false;
  if (!db) {
    db = createSeed();
    dirty = true;
  }
  for (const key of KEYS) if (!Array.isArray(db[key])) { (db[key] as unknown[]) = []; dirty = true; }
  if (!accountsChecked) {
    accountsChecked = true;
    if (ensureAccounts(db, { syncPasswords: true })) dirty = true;
  }
  if (dirty) version = (await rawSave(db)) ?? version;
  install(db, version);
  return db;
}

// Postgres 版的「每個實例只檢查一次帳號」。
let postgresChecked: Promise<unknown> | null = null;
function postgresAccounts(): Promise<unknown> {
  // 先拿帳號那三個欄位的副本試一次（不用鎖、不用複製整份），真的需要改才寫入
  const check = (db: Database) => ensureAccounts(db, { syncPasswords: true });
  postgresChecked ??= postgresStore
    .read((db) => check({ ...db, users: structuredClone(db.users), coaches: structuredClone(db.coaches), students: structuredClone(db.students) }))
    .then((dirty) => (dirty ? postgresStore.mutate(check, { skipWrite: (changed) => !changed }) : false))
    .catch((error) => { postgresChecked = null; throw error; });
  return postgresChecked;
}

// 所有寫入排隊執行，避免同一台機器上兩個請求同時讀舊資料後互相覆蓋。
let queue: Promise<unknown> = Promise.resolve();

/**
 * 唯讀。callback 拿到的是共用的快取物件（不複製）：不可修改它、也不可修改它回傳的任何東西
 * （要排序請先 [...arr].sort()）。
 */
export async function readDb<T>(fn: (db: Database) => T): Promise<T> {
  if (databaseMode() === "postgres") {
    await postgresAccounts();
    return postgresStore.read(fn);
  }
  await queue.catch(() => undefined);
  return fn(await load(false));
}

export interface MutateOptions<T> {
  /** 回傳 true 表示這次其實沒改到資料（例如重送的重複組、資料有誤），不用寫回雲端硬碟。 */
  skipWrite?: (result: T) => boolean;
}

/** 讀寫。fn 正常結束才寫入；丟出例外則不寫。fn 拿到的是私有工作副本，可以隨意修改。 */
export function mutateDb<T>(fn: (db: Database) => T, opts: MutateOptions<T> = {}): Promise<T> {
  if (databaseMode() === "postgres") return postgresAccounts().then(() => postgresStore.mutate(fn, opts));
  const run = queue.catch(() => undefined).then(async () => {
    // 佇列只管同一台伺服器；多台伺服器同時寫會互相蓋掉對方（整份 JSON 一起覆寫）。
    // 存檔前再問一次雲端硬碟的版本號，若期間被別台改過就重新讀取、重新套用，最多重試 4 次。
    for (let attempt = 0; ; attempt++) {
      const shared = await load(true);
      const base = cache?.version ?? null;
      // 私有工作副本：fn 丟例外、skipWrite、衝突重試時直接丟掉，共用快取不會被弄髒。
      const db = structuredClone(shared);
      const result = fn(db);
      if (opts.skipWrite?.(result)) return result;
      if (storageMode() === "drive" && base && attempt < 4) {
        const now = await jsonVersion(DRIVE_FILE);
        if (now && now !== base) continue;
      }
      const saved = await rawSave(db);
      // 寫入成功才讓工作副本取代快取（開發／測試會凍結，所以 result 裡指到 db 的東西之後也不能被改）。
      install(db, saved);
      return result;
    }
  });
  queue = run;
  return run;
}

export interface Revision { id: string; modifiedTime: string }
const DRIVE_PREFIX = "drive:";

export function hasRevisions(): boolean {
  return databaseMode() !== "file";
}

/** 歷史版本，新的在前。用 Postgres 時，後面接著搬家前雲端硬碟的版本。 */
export async function listRevisions(max: number): Promise<Revision[]> {
  if (databaseMode() === "drive") return listJsonRevisions(DRIVE_FILE, max);
  const own = await postgresStore.revisions(max);
  if (!driveConfigured() || own.length >= max) return own;
  const old = await listJsonRevisions(DRIVE_FILE, max - own.length).catch(() => []);
  return [...own, ...old.map((r) => ({ id: `${DRIVE_PREFIX}${r.id}`, modifiedTime: r.modifiedTime }))];
}

export async function readRevision(id: string): Promise<Database | null> {
  if (databaseMode() === "drive") return readJsonRevision<Database>(DRIVE_FILE, id);
  if (id.startsWith(DRIVE_PREFIX)) return readJsonRevision<Database>(DRIVE_FILE, id.slice(DRIVE_PREFIX.length));
  return postgresStore.revision(id);
}

export function newId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID().slice(0, 12)}`;
}
