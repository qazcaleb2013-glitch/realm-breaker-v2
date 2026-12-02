import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Database } from "@/lib/types";
import { createSeed, ensureAccounts } from "@/lib/seed";

const dataDir = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : process.env.VERCEL
    ? "/tmp/strength-log-v2"
    : path.join(process.cwd(), "data");
const dbPath = path.join(dataDir, "db.json");

const KEYS = [
  "users",
  "coaches",
  "students",
  "days",
  "prescriptions",
  "sets",
  "adjustments",
  "readiness",
  "threads",
] as const;

// 每個伺服器實例只做一次帳號檢查與密碼同步，避免每次請求都跑 bcrypt。
let accountsChecked = false;

function load(): Database {
  try {
    const db = JSON.parse(readFileSync(dbPath, "utf8")) as Database;
    for (const key of KEYS) if (!Array.isArray(db[key])) (db[key] as unknown[]) = [];
    if (!accountsChecked) {
      accountsChecked = true;
      if (ensureAccounts(db, { syncPasswords: true })) save(db);
    }
    return db;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    const seeded = createSeed();
    accountsChecked = true;
    ensureAccounts(seeded, { syncPasswords: true });
    save(seeded);
    return seeded;
  }
}

function save(db: Database) {
  mkdirSync(dataDir, { recursive: true });
  const tmp = `${dbPath}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(db, null, 2));
  renameSync(tmp, dbPath); // 原子替換，寫到一半當機不會留下壞檔
}

// 所有寫入排隊執行，避免兩個請求同時讀舊資料後互相覆蓋。
let queue: Promise<unknown> = Promise.resolve();

/** 唯讀。回傳值請勿修改。 */
export async function readDb<T>(fn: (db: Database) => T): Promise<T> {
  await queue.catch(() => undefined);
  return fn(load());
}

/** 讀寫。fn 正常結束才寫檔；丟出例外則不寫。 */
export function mutateDb<T>(fn: (db: Database) => T): Promise<T> {
  const run = queue.catch(() => undefined).then(() => {
    const db = load();
    const result = fn(db);
    save(db);
    return result;
  });
  queue = run;
  return run;
}

export function newId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID().slice(0, 12)}`;
}
