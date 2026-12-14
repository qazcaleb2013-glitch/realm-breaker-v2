import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { mutateDb, readDb, storageMode } from "@/lib/db";
import { listJsonRevisions, readJsonRevision } from "@/lib/google-drive";
import { fail, jsonBody, str } from "@/lib/http";
import { findMissing, restoreMissing } from "@/lib/recover";
import type { Database } from "@/lib/types";

export const maxDuration = 60;
const DRIVE_FILE = "db.json";

async function ownStudent(coachId: string, studentId: string) {
  return readDb((db) => db.students.some((s) => s.id === studentId && s.coachId === coachId));
}

/**
 * 找回被蓋掉的課表（只有教練）。
 * GET ?studentId=            列出雲端硬碟的歷史版本
 * GET ?studentId=&revision=  這個歷史版本裡有、但現在沒有的課表日與週期
 * POST {studentId, revision, dayIds, cycleIds}  把勾選的補回現在的資料（不覆蓋任何現有資料）
 */
export async function GET(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  if (storageMode() !== "drive") return fail("目前沒有連到雲端硬碟，沒有歷史版本");
  const url = new URL(req.url);
  const studentId = url.searchParams.get("studentId") ?? "";
  if (!(await ownStudent(gate.user.profileId, studentId))) return fail("找不到學員", 404);
  const revision = url.searchParams.get("revision");
  if (!revision) return NextResponse.json({ revisions: await listJsonRevisions(DRIVE_FILE, 60) }, { headers: { "cache-control": "no-store" } });
  const old = await readJsonRevision<Database>(DRIVE_FILE, revision);
  if (!old) return fail("讀不到這個版本", 404);
  const missing = await readDb((db) => findMissing(db, old, studentId));
  return NextResponse.json(missing, { headers: { "cache-control": "no-store" } });
}

export async function POST(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  if (storageMode() !== "drive") return fail("目前沒有連到雲端硬碟，沒有歷史版本");
  const body = (await jsonBody(req)) ?? {};
  const studentId = str(body.studentId, 100);
  const revision = str(body.revision, 200);
  const list = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, 200) : []);
  const dayIds = list(body.dayIds), cycleIds = list(body.cycleIds);
  if (!(await ownStudent(gate.user.profileId, studentId))) return fail("找不到學員", 404);
  if (!revision || (dayIds.length === 0 && cycleIds.length === 0)) return fail("沒有選要補回的項目");
  const old = await readJsonRevision<Database>(DRIVE_FILE, revision);
  if (!old) return fail("讀不到這個版本", 404);
  const done = await mutateDb((db) => restoreMissing(db, old, studentId, dayIds, cycleIds));
  return NextResponse.json({ ok: true, ...done });
}
