import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { driveConfigured, readJson, writeJson } from "@/lib/google-drive";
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

async function rawSave(db: Database): Promise<void> {
  if (storageMode() === "drive") return writeJson(DRIVE_FILE, db);
  mkdirSync(dataDir, { recursive: true });
  const tmp = `${dbPath}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(db, null, 2));
  renameSync(tmp, dbPath); // 原子替換，寫到一半當機不會留下壞檔
}

// 每個伺服器實例只做一次帳號檢查與密碼同步，避免每次請求都跑 bcrypt。
let accountsChecked = false;
// 雲端硬碟讀取較慢：唯讀請求共用 2 秒內的快取；寫入一律重新讀取最新版。
let cache: { db: Database; at: number } | null = null;
const CACHE_MS = 2000;

async function load(fresh: boolean): Promise<Database> {
  if (!fresh && cache && Date.now() - cache.at < CACHE_MS) return structuredClone(cache.db);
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
  if (dirty) await rawSave(db);
  cache = { db: structuredClone(db), at: Date.now() };
  return db;
}

// 所有寫入排隊執行，避免同一台機器上兩個請求同時讀舊資料後互相覆蓋。
let queue: Promise<unknown> = Promise.resolve();

/** 唯讀。 */
export async function readDb<T>(fn: (db: Database) => T): Promise<T> {
  await queue.catch(() => undefined);
  return fn(await load(false));
}

/** 讀寫。fn 正常結束才寫入；丟出例外則不寫。 */
export function mutateDb<T>(fn: (db: Database) => T): Promise<T> {
  const run = queue.catch(() => undefined).then(async () => {
    const db = await load(true);
    const result = fn(db);
    await rawSave(db);
    cache = { db: structuredClone(db), at: Date.now() };
    return result;
  });
  queue = run;
  return run;
}

export function newId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID().slice(0, 12)}`;
}
