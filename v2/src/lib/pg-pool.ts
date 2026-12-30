import { attachDatabasePool } from "@vercel/functions";
import { Pool, type PoolConfig } from "pg";

/**
 * 連線設定：DATABASE_URL（沒有就用 POSTGRES_URL）。
 * Supabase 請用「Transaction pooler」那一條（埠號 6543），適合 Vercel 這種函式環境。
 * 加密一定開；另外設了 DB_CA_CERT（Supabase 後台下載的憑證內容）就會一併驗證伺服器身分。
 */
const urlOf = (env: NodeJS.ProcessEnv) => env.DATABASE_URL || env.POSTGRES_URL || "";

export function postgresConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(urlOf(env));
}

export function poolConfig(env: NodeJS.ProcessEnv = process.env): PoolConfig {
  let url: URL;
  try {
    url = new URL(urlOf(env));
  } catch {
    // 不要把原文放進錯誤訊息（裡面有密碼）
    throw new Error("DATABASE_URL 格式不對（密碼裡有特殊符號要換掉或編碼）");
  }
  // 這幾個參數會蓋掉下面的 ssl 設定，拿掉
  for (const p of ["sslmode", "sslrootcert", "supa"]) url.searchParams.delete(p);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  return {
    connectionString: url.toString(),
    ssl: local ? false : env.DB_CA_CERT ? { ca: env.DB_CA_CERT.replace(/\\n/g, "\n") } : { rejectUnauthorized: false },
    max: 2,
    idleTimeoutMillis: 5000,
    connectionTimeoutMillis: 15_000,
  };
}

let pool: Pool | null = null;

export async function getPool(): Promise<Pool> {
  if (!postgresConfigured()) throw new Error("資料庫連線沒有設定好（DATABASE_URL）");
  if (!pool) {
    pool = new Pool(poolConfig());
    pool.on("error", (e) => console.error("資料庫閒置連線錯誤", e.message));
    attachDatabasePool(pool); // 函式暫停前先收掉閒置連線
  }
  return pool;
}
