import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { getCoachCustomExerciseEntries } from "@/lib/custom-exercises";
import { mutateDb, readDb } from "@/lib/db";
import { defaultLibrary, libraryFor, libraryOf, type ExerciseDef } from "@/lib/exercise-library";
import { fail, jsonBody, num, str } from "@/lib/http";
import type { Database } from "@/lib/types";

const LIFTS = ["squat", "bench", "deadlift"];

const own = (db: Database, coachId: string, studentId: string) =>
  db.students.some((s) => s.id === studentId && s.coachId === coachId);

/** 沒帶 studentId = 全體預設；帶了 = 這位學員實際用的比例（含個別設定），overridden 標出哪些是個別設定的。 */
export async function GET(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const sid = new URL(req.url).searchParams.get("studentId");
  const data = await readDb((db) => {
    const customExerciseItems = getCoachCustomExerciseEntries(db, gate.user.profileId);
    const customExercises = customExerciseItems.map((e) => e.name);
    if (!sid) {
      return {
        library: libraryOf(db),
        isDefault: !db.exerciseLibrary?.length,
        customExercises,
        customExerciseItems,
      };
    }
    if (!own(db, gate.user.profileId, sid)) return null;
    const ov = db.students.find((s) => s.id === sid)?.ratioOverrides ?? {};
    return {
      library: libraryFor(db, sid).map((e) => ({ ...e, overridden: e.id in ov && e.kind === "variant" })),
      base: libraryOf(db),
      customExercises,
      customExerciseItems,
    };
  });
  return data ? NextResponse.json(data) : fail("找不到學員", 404);
}

/** 整份動作庫一次存回（比例、是否追蹤、新增／刪除動作）。 */
export async function PUT(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const body = (await jsonBody(req)) ?? {};
  // 個別學員：只存「和全體預設不同」的比例；overrides 為 {動作id: 比例}，比例留空 / 0 = 還原成全體
  if (typeof body.studentId === "string" && body.studentId) {
    const sid = body.studentId;
    const raw = (body.overrides ?? {}) as Record<string, unknown>;
    const result = await mutateDb((db) => {
      if (!own(db, gate.user.profileId, sid)) return { error: "找不到學員" };
      const base = libraryOf(db);
      const next: Record<string, number> = {};
      for (const [id, v] of Object.entries(raw)) {
        const def = base.find((e) => e.id === id);
        const r = num(v);
        if (!def || def.kind !== "variant" || r === null || r <= 0) continue;
        if (r < 0.3 || r > 1.5) return { error: `${def.name}：比例要在 0.3～1.5 之間` };
        if (r !== def.ratio) next[id] = r;
      }
      db.students.find((s) => s.id === sid)!.ratioOverrides = Object.keys(next).length ? next : undefined;
      return { ok: true };
    });
    return "error" in result ? fail(result.error as string, result.error === "找不到學員" ? 404 : 400) : NextResponse.json({ ok: true });
  }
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
      basis: raw?.basis === "study" || raw?.basis === "rule" ? raw.basis : undefined,
      aliases: Array.isArray(raw?.aliases) ? (raw.aliases as unknown[]).filter((x): x is string => typeof x === "string").map((x) => x.trim().slice(0, 40)).filter(Boolean).slice(0, 10) : undefined,
    });
  }
  if (out.length === 0) return fail("至少要有一個動作");
  await mutateDb((db) => { db.exerciseLibrary = out; });
  return NextResponse.json({ library: out, isDefault: false });
}
