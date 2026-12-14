import { NextResponse } from "next/server";
import { saveWeeklyDigest } from "@/lib/weekly-digest-store";

/**
 * 每週六由 Vercel Cron 呼叫：把本週每位學員的統整存到雲端硬碟，
 * 讓每週六的排程任務不用登入網站就讀得到。只接受帶 CRON_SECRET 的請求，Vercel 會自動帶上。
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  const { digest, saved } = await saveWeeklyDigest();
  return NextResponse.json({ week: digest.week, asOf: digest.asOf, students: digest.students.length, saved });
}
