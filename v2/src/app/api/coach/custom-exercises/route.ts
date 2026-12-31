import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import {
  deleteCustomExercise,
  getCoachCustomExerciseEntries,
  upsertCustomExercise,
  type UpsertCustomExerciseInput,
} from "@/lib/custom-exercises";
import { mutateDb, readDb } from "@/lib/db";
import type { CatalogPatternKey, EquipmentGroupKey } from "@/lib/exercise-catalog";
import { fail, jsonBody, str } from "@/lib/http";

function parseInput(body: Record<string, unknown>, includeId: boolean): UpsertCustomExerciseInput {
  const aliases = Array.isArray(body.aliases)
    ? body.aliases.filter((x): x is string => typeof x === "string")
    : typeof body.aliases === "string"
      ? body.aliases.split(/[,，、\n]/).map((s) => s.trim()).filter(Boolean)
      : undefined;
  const patterns = Array.isArray(body.patterns)
    ? body.patterns.filter((x): x is CatalogPatternKey => typeof x === "string")
    : undefined;
  return {
    ...(includeId && typeof body.id === "string" && body.id.trim() ? { id: body.id.trim().slice(0, 80) } : {}),
    name: str(body.name, 60),
    en: str(body.en, 60) || undefined,
    aliases,
    equipmentGroup: typeof body.equipmentGroup === "string" ? (body.equipmentGroup as EquipmentGroupKey) : undefined,
    equipment: str(body.equipment, 20) || undefined,
    patterns,
    role: body.role === "main" ? "main" : "accessory",
  };
}

/** 取得這位教練的所有自訂動作（含從既有課表回溯的自訂名稱）。 */
export async function GET() {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const items = await readDb((db) => getCoachCustomExerciseEntries(db, gate.user.profileId));
  return NextResponse.json({ items });
}

/** 新增一筆自訂動作（透過 db.ts 的 mutateDb 寫入）。 */
export async function POST(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const body = (await jsonBody(req)) ?? {};
  const input = parseInput(body, false);
  const res = await mutateDb((db) => {
    const out = upsertCustomExercise(db, gate.user.profileId, input);
    if ("error" in out) return out;
    return { entry: out.entry, items: getCoachCustomExerciseEntries(db, gate.user.profileId) };
  });
  if ("error" in res) return fail(res.error, 400);
  return NextResponse.json(res, { status: 201 });
}

/** 編輯一筆既有的自訂動作（依 id 原地更新）。 */
export async function PATCH(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const body = (await jsonBody(req)) ?? {};
  if (typeof body.id !== "string" || !body.id.trim()) return fail("缺少自訂動作識別碼", 400);
  const input = parseInput(body, true);
  const res = await mutateDb((db) => {
    const out = upsertCustomExercise(db, gate.user.profileId, input);
    if ("error" in out) return out;
    return { entry: out.entry, items: getCoachCustomExerciseEntries(db, gate.user.profileId) };
  });
  if ("error" in res) return fail(res.error, 400);
  return NextResponse.json(res);
}

/** 刪除一筆自訂動作（依 query string id 或 body id）。 */
export async function DELETE(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const urlId = new URL(req.url).searchParams.get("id")?.trim();
  const body = urlId ? null : ((await jsonBody(req)) ?? {});
  const target = urlId || (typeof body?.id === "string" ? body.id.trim() : "");
  if (!target) return fail("缺少要刪除的動作識別碼", 400);
  const res = await mutateDb((db) => {
    const removed = deleteCustomExercise(db, gate.user.profileId, target);
    return { removed, items: getCoachCustomExerciseEntries(db, gate.user.profileId) };
  });
  return NextResponse.json(res);
}
