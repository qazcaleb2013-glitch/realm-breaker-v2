import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { driveConfigured, jsonVersion, readJson, writeJson } from "@/lib/google-drive";
import { createSeed, ensureAccounts } from "@/lib/seed";
import type { Database } from "@/lib/types";

/**
 * 資料儲存。設定好 Google 授權時存在雲端硬碟（db.json），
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

export function storageMode(): "drive" | "file" {
  return driveConfigured() ? "drive" : "file";
}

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
let cache: { db: Database; at: number; version: string | null } | null = null;
const CACHE_MS = 2000;
const REVALIDATE_MAX_MS = 10 * 60_000;

async function load(fresh: boolean): Promise<Database> {
  if (!fresh && cache && Date.now() - cache.at < CACHE_MS) return structuredClone(cache.db);
  // 先讀版本號再下載內容：內容只會比版本號新不會舊，最壞只是多下載一次。
  let version: string | null = null;
  if (storageMode() === "drive") {
    version = await jsonVersion(DRIVE_FILE);
    // 版本號沒變就代表內容沒變，直接用手上的這份。寫入（fresh）也一樣：
    // db.json 很大（十幾 MB），每次寫入都重新下載會拖慢好幾秒，兩台伺服器互相蓋掉的機會也跟著變大。
    const sameVersion = Boolean(cache && version && cache.version === version);
    if (sameVersion && cache && (fresh || Date.now() - cache.at < REVALIDATE_MAX_MS)) {
      cache.at = Date.now();
      return structuredClone(cache.db);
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
  cache = { db: structuredClone(db), at: Date.now(), version };
  return db;
}

// 所有寫入排隊執行，避免同一台機器上兩個請求同時讀舊資料後互相覆蓋。
let queue: Promise<unknown> = Promise.resolve();

/** 唯讀。 */
export async function readDb<T>(fn: (db: Database) => T): Promise<T> {
  await queue.catch(() => undefined);
  return fn(await load(false));
}

export interface MutateOptions<T> {
  /** 回傳 true 表示這次其實沒改到資料（例如重送的重複組、資料有誤），不用寫回雲端硬碟。 */
  skipWrite?: (result: T) => boolean;
}

/** 讀寫。fn 正常結束才寫入；丟出例外則不寫。 */
export function mutateDb<T>(fn: (db: Database) => T, opts: MutateOptions<T> = {}): Promise<T> {
  const run = queue.catch(() => undefined).then(async () => {
    // 佇列只管同一台伺服器；多台伺服器同時寫會互相蓋掉對方（整份 JSON 一起覆寫）。
    // 存檔前再問一次雲端硬碟的版本號，若期間被別台改過就重新讀取、重新套用，最多重試 4 次。
    for (let attempt = 0; ; attempt++) {
      const db = await load(true);
      const base = cache?.version ?? null;
      const result = fn(db);
      if (opts.skipWrite?.(result)) return result;
      if (storageMode() === "drive" && base && attempt < 4) {
        const now = await jsonVersion(DRIVE_FILE);
        if (now && now !== base) continue;
      }
      const saved = await rawSave(db);
      cache = { db: structuredClone(db), at: Date.now(), version: saved };
      return result;
    }
  });
  queue = run;
  return run;
}

export function newId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID().slice(0, 12)}`;
}
