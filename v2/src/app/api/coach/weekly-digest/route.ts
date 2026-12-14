import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { isDateKey, todayTaipei } from "@/lib/dates";
import { readDb } from "@/lib/db";
import { buildWeeklyDigest, digestMarkdown } from "@/lib/weekly-digest";
import { saveWeeklyDigest } from "@/lib/weekly-digest-store";

/** 教練看某一週的統整（預設本週，算到今天）。?format=md 回傳 Markdown。 */
export async function GET(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const url = new URL(req.url);
  const raw = url.searchParams.get("date");
  const today = todayTaipei();
  const date = isDateKey(raw) && raw <= today ? raw : today;
  const digest = await readDb((db) => {
    const all = buildWeeklyDigest(db, date);
    const mine = new Set(db.students.filter((s) => s.coachId === gate.user.profileId).map((s) => s.id));
    return { ...all, students: all.students.filter((s) => mine.has(s.id)) };
  });
  if (url.searchParams.get("format") === "md") {
    return new Response(digestMarkdown(digest), { headers: { "content-type": "text/markdown; charset=utf-8" } });
  }
  return NextResponse.json(digest);
}

/** 教練手動：現在就把本週統整存到雲端硬碟（和每週六自動產生的一樣）。 */
export async function POST() {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const { digest, saved } = await saveWeeklyDigest();
  return NextResponse.json({ week: digest.week, asOf: digest.asOf, students: digest.students.length, saved });
}
