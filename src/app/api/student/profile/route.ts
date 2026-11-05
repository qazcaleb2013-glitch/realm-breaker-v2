import { requireStudent } from "@/lib/auth";
import { hasHistory, missingFields, parseProfile, profileFor } from "@/lib/profile";
import { fail, messageOf, readJson } from "@/lib/request";
import { updateDb, viewDb } from "@/lib/store";
import type { Database } from "@/lib/domain";

function view(db: Database, studentId: string) {
  const profile = profileFor(db, studentId);
  const missing = missingFields(profile);
  return {
    profile,
    missing,
    complete: missing.length === 0,
    /** 從未儲存且沒有任何訓練資料 → 必須先存一次 */
    mustSave: !profile.savedAt && !hasHistory(db, studentId),
  };
}

export async function GET() {
  const gate = await requireStudent();
  if (gate.error) return gate.error;
  const id = gate.id;
  return Response.json(await viewDb((db) => view(db, id)));
}

export async function PUT(request: Request) {
  const gate = await requireStudent();
  if (gate.error) return gate.error;
  const id = gate.id;
  const body = await readJson(request);
  if (!body) return fail("格式不正確");
  try {
    const profile = parseProfile(body);
    profile.savedAt = new Date().toISOString();
    const payload = await updateDb((db) => {
      const student = db.students.find((s) => s.id === id);
      if (!student) throw new Error("找不到學員");
      student.profile = profile;
      if (profile.bodyweightKg && !student.bodyweightKgBaseline) {
        student.bodyweightKgBaseline = profile.bodyweightKg;
      }
      if (profile.trainingYears != null) {
        student.trainingAgeMonths = Math.round(profile.trainingYears * 12);
      }
      return view(db, id);
    });
    return Response.json(payload);
  } catch (error) {
    return fail(messageOf(error));
  }
}
