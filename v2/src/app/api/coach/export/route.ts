import { requireRole } from "@/lib/auth";
import { toCsv } from "@/lib/csv";
import { todayTaipei } from "@/lib/dates";
import { readDb } from "@/lib/db";
import { fail } from "@/lib/http";
import { SET_HEADER, setRows } from "@/lib/export";

/** 訓練紀錄 CSV：?studentId=某位學員，或不帶 / all = 自己所有學員。 */
export async function GET(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const q = new URL(req.url).searchParams.get("studentId") ?? "all";
  const result = await readDb((db) => {
    const mine = db.students.filter((s) => s.coachId === gate.user.profileId);
    const picked = q === "all" ? mine : mine.filter((s) => s.id === q);
    if (picked.length === 0) return null;
    return { name: q === "all" ? "全部學員" : picked[0].name, rows: setRows(db, picked.map((s) => s.id)) };
  });
  if (!result) return fail("找不到學員", 404);
  const file = encodeURIComponent(`訓練紀錄_${result.name}_${todayTaipei()}.csv`);
  return new Response(toCsv([SET_HEADER, ...result.rows]), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="training-log.csv"; filename*=UTF-8''${file}`,
      "cache-control": "no-store",
    },
  });
}
