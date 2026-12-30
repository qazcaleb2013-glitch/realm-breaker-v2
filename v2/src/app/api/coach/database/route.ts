import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { databaseMode, postgresStore, readDb } from "@/lib/db";
import { migrate } from "@/lib/db-migrate";
import { driveConfigured, fileVersion, readJson, writePrivateText } from "@/lib/google-drive";
import { fail, jsonBody } from "@/lib/http";
import { postgresConfigured } from "@/lib/pg-pool";
import type { Database } from "@/lib/types";

export const maxDuration = 300;
const DRIVE_FILE = "db.json";
/** 不分享的資料夾（不是存影片、知道連結就能看的那個）。 */
const EXPORT_FOLDER = "Realm Breaker 資料庫匯出";

/** GET：現在資料存在哪、Postgres 有沒有搬過、搬完之後雲端硬碟有沒有新紀錄。 */
export async function GET() {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const active = databaseMode();
  const configured = postgresConfigured();
  let imported = null, error = "";
  if (configured) {
    try { imported = await postgresStore.status(); }
    catch (e) { console.error("資料庫連線失敗", e); error = "連不上資料庫，檢查 Vercel 裡的連線設定"; }
  }
  const driveChanged = imported?.sourceVersion && driveConfigured()
    ? (await fileVersion(DRIVE_FILE)) !== imported.sourceVersion
    : false;
  return NextResponse.json({ active, configured, imported, driveChanged, error }, { headers: { "cache-control": "no-store" } });
}

/**
 * POST {action:"import"}  雲端硬碟的 db.json → Postgres（網站還在用雲端硬碟時才能做；db.json 只讀不動）
 * POST {action:"export"}  Postgres 現在的內容 → 雲端硬碟裡一個新的 JSON 檔（要換回去時用）
 */
export async function POST(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const body = (await jsonBody(req)) ?? {};
  if (!postgresConfigured()) return fail("還沒有設定資料庫連線");
  if (!driveConfigured()) return fail("目前沒有連到雲端硬碟");

  if (body.action === "import") {
    if (databaseMode() === "postgres") return fail("網站已經在用資料庫，再搬會用舊資料蓋掉新紀錄", 409);
    const before = await postgresStore.status();
    if (before?.liveSince) return fail("資料庫裡有網站啟用後寫入的紀錄，先匯出確認再處理", 409);
    await readJson(DRIVE_FILE); // 先找到檔案，才查得到版本號
    const version = await fileVersion(DRIVE_FILE);
    const source = await readJson<Database>(DRIVE_FILE);
    if (!source) return fail("雲端硬碟裡找不到 db.json", 404);
    return NextResponse.json(await migrate(postgresStore, source, version));
  }
  if (body.action === "export") {
    if (!(await postgresStore.status())) return fail("資料庫裡還沒有資料");
    const name = `db-export-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
    // 網站已在用資料庫時走快取，不用整份重新下載
    const text = databaseMode() === "postgres" ? await readDb((db) => JSON.stringify(db)) : JSON.stringify(await postgresStore.dump());
    await writePrivateText(EXPORT_FOLDER, name, text, "application/json");
    return NextResponse.json({ ok: true, folder: EXPORT_FOLDER, name });
  }
  return fail("不認得的動作");
}
