import { NextResponse } from "next/server";
import { databaseMode, readDb } from "@/lib/db";
import { todayTaipei } from "@/lib/dates";
import { driveConfigured, writePrivateText } from "@/lib/google-drive";

export const maxDuration = 60;
/** 不分享的資料夾。Supabase 免費方案沒有自動備份，所以每天自己存一份。 */
const FOLDER = "Realm Breaker 資料庫備份";

/** 每天由 Vercel Cron 呼叫（台北凌晨 3:30）：整份資料存到雲端硬碟，按星期幾輪流覆寫，留 7 份。 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  if (databaseMode() !== "postgres" || !driveConfigured()) return NextResponse.json({ skipped: true });
  const weekday = new Date(`${todayTaipei()}T00:00:00Z`).getUTCDay();
  const name = `db-backup-${weekday}.json`;
  await writePrivateText(FOLDER, name, await readDb((db) => JSON.stringify(db)), "application/json");
  return NextResponse.json({ ok: true, name });
}
