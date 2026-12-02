import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { mutateDb, readDb } from "@/lib/db";
import { defaultLibrary, libraryOf, type ExerciseDef } from "@/lib/exercise-library";
import { fail, jsonBody, num, str } from "@/lib/http";

const LIFTS = ["squat", "bench", "deadlift"];

export async function GET() {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  return NextResponse.json({ library: await readDb((db) => libraryOf(db)), isDefault: await readDb((db) => !db.exerciseLibrary?.length) });
}

/** 整份動作庫一次存回（比例、是否追蹤、新增／刪除動作）。 */
export async function PUT(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const body = (await jsonBody(req)) ?? {};
  if (body.reset === true) {
    await mutateDb((db) => { db.exerciseLibrary = undefined; });
    return NextResponse.json({ library: defaultLibrary(), isDefault: true });
  }
  if (!Array.isArray(body.library)) return fail("格式錯誤");
  const out: ExerciseDef[] = [];
  const names = new Set<string>();
  for (const raw of body.library as Record<string, unknown>[]) {
    const name = str(raw?.name, 40).trim();
    const lift = String(raw?.lift);
    const ratio = num(raw?.ratio);
    if (!name) return fail("動作名稱不能空白");
    if (names.has(name)) return fail(`動作重複：${name}`);
    if (!LIFTS.includes(lift)) return fail(`${name}：請選蹲／推／拉`);
    const kind = raw?.kind === "competition" ? "competition" : "variant";
    if (ratio === null || ratio < 0.3 || ratio > 1.5) return fail(`${name}：比例要在 0.3～1.5 之間`);
    names.add(name);
    out.push({
      id: str(raw?.id, 60) || `lib-${out.length}-${name}`, name, lift: lift as ExerciseDef["lift"], kind,
      ratio: kind === "competition" ? 1 : ratio, track: raw?.track !== false, guess: raw?.guess === true,
    });
  }
  if (out.length === 0) return fail("至少要有一個動作");
  await mutateDb((db) => { db.exerciseLibrary = out; });
  return NextResponse.json({ library: out, isDefault: false });
}
