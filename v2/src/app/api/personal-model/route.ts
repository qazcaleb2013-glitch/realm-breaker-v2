import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { todayTaipei } from "@/lib/dates";
import { mutateDb, readDb } from "@/lib/db";
import { fail, jsonBody } from "@/lib/http";
import { normalizeLoadSteps } from "@/lib/load-step";
import { MODEL_LIFTS, personalModel, PRIOR_P5_MAX, PRIOR_P5_MIN, type ModelLift } from "@/lib/personal-model";
import { CELL_MAX, CELL_MIN, normalizeGrid } from "@/lib/rpe-table";
import { canAccessStudent } from "@/lib/videos";

/** 學員自己的個人化模型（學員看自己；教練帶 studentId）。 */
export async function GET(req: Request) {
  const user = await currentUser();
  if (!user) return fail("請先登入", 401);
  const sid = user.role === "student" ? user.profileId : new URL(req.url).searchParams.get("studentId") ?? "";
  const out = await readDb((db) => (canAccessStudent(db, user, sid) ? personalModel(db, sid, todayTaipei()) : null));
  return out ? NextResponse.json(out) : fail("找不到學員", 404);
}

/**
 * 教練調整這位學員的個人 RPE 表與重量級距（學員端看到的是同一張）。一次送一種：
 * - { lift, p5 }：起點曲線（RPE 10 做 5 下 = 幾 %），p5 = null 恢復預設；只影響還沒存過表的項目
 * - { lift, grid }：整張表（次數 1..10 × RPE 6..10，0–1）
 * - { lift, apply: "suggestions" }：把紀錄算出來的修正建議寫進表
 * - { lift, reset: true }：刪掉存的表，回到起點曲線算的預設表
 * - { loadSteps }：重量級距（default／squat／bench／deadlift，kg），null 表示刪掉那一項
 * 都不會改課表。
 */
export async function PUT(req: Request) {
  const user = await currentUser();
  if (!user || user.role !== "coach") return fail("只有教練可以調整", 403);
  const sid = new URL(req.url).searchParams.get("studentId") ?? "";
  const body = ((await jsonBody(req)) ?? {}) as { lift?: string; p5?: unknown; grid?: unknown; apply?: unknown; reset?: unknown; loadSteps?: unknown };

  if (body.loadSteps !== undefined) {
    const raw = (body.loadSteps ?? {}) as Record<string, unknown>;
    const cleaned = normalizeLoadSteps(Object.fromEntries(Object.entries(raw).filter(([, v]) => v !== null)));
    if (!cleaned) return fail("級距只能是 0.5、1、1.25、2.5 或 5 kg");
    const ok = await mutateDb((db) => {
      if (!canAccessStudent(db, user, sid)) return false;
      const s = db.students.find((x) => x.id === sid);
      if (!s) return false;
      const next = { ...(s.loadSteps ?? {}), ...cleaned };
      for (const [k, v] of Object.entries(raw)) if (v === null) delete next[k as keyof typeof next];
      s.loadSteps = next;
      return true;
    });
    return ok ? NextResponse.json({ ok: true }) : fail("找不到學員", 404);
  }

  const lift = body.lift as ModelLift;
  if (!MODEL_LIFTS.includes(lift)) return fail("項目錯誤");

  if (body.grid !== undefined || body.apply === "suggestions" || body.reset === true) {
    const grid = body.grid !== undefined ? normalizeGrid(body.grid) : null;
    if (body.grid !== undefined && !grid) return fail(`表格格式不對：每格需在 ${CELL_MIN * 100}% 至 ${CELL_MAX * 100}%`);
    const res = await mutateDb((db): "ok" | "none" | "nothing" => {
      if (!canAccessStudent(db, user, sid)) return "none";
      const s = db.students.find((x) => x.id === sid);
      if (!s) return "none";
      const tables = { ...(s.rpeTables ?? {}) };
      if (body.reset === true) delete tables[lift];
      else {
        const next = grid ?? personalModel(db, sid, todayTaipei()).lifts.find((l) => l.lift === lift)?.suggestedGrid ?? null;
        if (!next) return "nothing";
        tables[lift] = { grid: next, updatedAt: new Date().toISOString() };
      }
      s.rpeTables = tables;
      return "ok";
    });
    if (res === "nothing") return fail("目前沒有修正建議");
    return res === "ok" ? NextResponse.json({ ok: true }) : fail("找不到學員", 404);
  }

  const p5 = body.p5 === null ? null : Number(body.p5);
  if (p5 !== null && !(p5 >= PRIOR_P5_MIN && p5 <= PRIOR_P5_MAX)) return fail(`需在 ${PRIOR_P5_MIN * 100}% 至 ${PRIOR_P5_MAX * 100}%`);
  const ok = await mutateDb((db) => {
    if (!canAccessStudent(db, user, sid)) return false;
    const s = db.students.find((x) => x.id === sid);
    if (!s) return false;
    const next = { ...(s.rpePriors ?? {}) };
    if (p5 === null) delete next[lift];
    else next[lift] = Math.round(p5 * 1000) / 1000;
    s.rpePriors = next;
    return true;
  });
  return ok ? NextResponse.json({ ok: true }) : fail("找不到學員", 404);
}
