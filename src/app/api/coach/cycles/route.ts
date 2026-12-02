import { requireCoach } from "@/lib/auth";
import { deleteCycle, saveCycle } from "@/lib/cycles";
import { fail, messageOf, readJson } from "@/lib/request";
import { updateDb } from "@/lib/store";

function ownStudent(db: { students: { id: string; coachId: string }[] }, studentId: string, coachId: string) {
  if (!db.students.some((item) => item.id === studentId && item.coachId === coachId)) throw new Error("找不到學員");
}

/** 新增或修改某位學員的訓練週期。 */
export async function POST(request: Request) {
  const gate = await requireCoach();
  if (gate.error) return gate.error;
  const body = await readJson(request);
  if (!body) return fail("格式不正確");
  const studentId = typeof body.studentId === "string" ? body.studentId : "";
  try {
    const cycle = await updateDb((db) => {
      ownStudent(db, studentId, gate.id);
      return saveCycle(db, {
        id: typeof body.id === "string" && body.id ? body.id : undefined,
        studentId,
        name: typeof body.name === "string" ? body.name : "",
        phase: typeof body.phase === "string" ? body.phase : "",
        startWeek: typeof body.startWeek === "string" ? body.startWeek : "",
        weeks: Number(body.weeks),
      });
    });
    return Response.json({ cycle });
  } catch (error) {
    return fail(messageOf(error));
  }
}

/** 刪除週期設定（已排好的課不受影響）。 */
export async function DELETE(request: Request) {
  const gate = await requireCoach();
  if (gate.error) return gate.error;
  const body = await readJson(request);
  const studentId = typeof body?.studentId === "string" ? body.studentId : "";
  const id = typeof body?.id === "string" ? body.id : "";
  try {
    await updateDb((db) => {
      ownStudent(db, studentId, gate.id);
      deleteCycle(db, studentId, id);
    });
    return Response.json({ ok: true });
  } catch (error) {
    return fail(messageOf(error));
  }
}
