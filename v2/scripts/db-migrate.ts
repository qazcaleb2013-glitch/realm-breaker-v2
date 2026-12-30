/**
 * 在自己電腦試搬：DATABASE_URL=... npm run db:migrate -- 路徑/db.json
 * 只讀那個檔案。正式搬資料請用教練端的 /coach/database 頁（連線和授權都留在 Vercel）。
 */
import { readFileSync } from "node:fs";
import { migrate } from "@/lib/db-migrate";
import { createPostgresStore } from "@/lib/db-postgres";
import { getPool } from "@/lib/pg-pool";
import type { Database } from "@/lib/types";

const path = process.argv.slice(2).find((a) => a.endsWith(".json"));
if (!path) throw new Error("用法：npm run db:migrate -- 路徑/db.json");

const report = await migrate(createPostgresStore(getPool), JSON.parse(readFileSync(path, "utf8")) as Database, null);
console.table(report.checks);
console.log(report.ok ? `核對通過（寫入 ${report.written} 列，版本 ${report.version}）` : "核對沒有通過");
await (await getPool()).end();
process.exitCode = report.ok ? 0 : 1;
