import { requireStudent } from "@/lib/auth";
import { applyProfileSave, missingFields, needsOnboarding, openProfileGate, parseProfile, profileFor } from "@/lib/profile";
import { fail, messageOf, readJson } from "@/lib/request";
import { updateDb, viewDb } from "@/lib/store";
import type { Database } from "@/lib/domain";

function view(db: Database, studentId: string) {
  const profile = profileFor(db, studentId);
  const seenAt = db.students.find((s) => s.id === studentId)?.profileOnboardingSeenAt ?? null;
  const missing = missingFields(profile);
  return {
    profile,
    missing,
    complete: missing.length === 0,
    /** 這張全螢幕表已經出現過；之後只到設定頁改 */
    onboardingSeenAt: seenAt,
    /** 尚未看過，且必填未齊、也還沒完成 → 這次登入顯示一次 */
    mustSave: needsOnboarding(profile, seenAt),
  };
}

export async function GET(request: Request) {
  const gate = await requireStudent();
  if (gate.error) return gate.error;
  const id = gate.id;
  const acknowledge = new URL(request.url).searchParams.get("ack") === "1";
  const current = await viewDb((db) => view(db, id));
  const headers = { "Cache-Control": "no-store" };
  if (!acknowledge) return Response.json(current, { headers });
  const opened = openProfileGate(current.onboardingSeenAt, current.profile);
  const seenAt = opened.seenAt;
  if (!opened.showNow || !seenAt) return Response.json(current, { headers });
  const payload = await updateDb((db) => {
    const student = db.students.find((s) => s.id === id);
    if (!student) throw new Error("找不到學員");
    if (!student.profileOnboardingSeenAt) student.profileOnboardingSeenAt = seenAt;
    const next = view(db, id);
    // 這次回應仍要顯示；seenAt 已寫入，下次登入／重新整理就不會再跳。
    return { ...next, mustSave: true, onboardingSeenAt: student.profileOnboardingSeenAt ?? seenAt };
  });
  return Response.json(payload, { headers });
}

export async function PUT(request: Request) {
  const gate = await requireStudent();
  if (gate.error) return gate.error;
  const id = gate.id;
  const body = await readJson(request);
  if (!body) return fail("格式不正確");
  try {
    const parsed = parseProfile(body);
    const payload = await updateDb((db) => {
      const student = db.students.find((s) => s.id === id);
      if (!student) throw new Error("找不到學員");
      const profile = applyProfileSave(parsed, student.profile);
      student.profile = profile;
      if (profile.bodyweightKg && !student.bodyweightKgBaseline) {
        student.bodyweightKgBaseline = profile.bodyweightKg;
      }
      if (profile.trainingYears != null) {
        student.trainingAgeMonths = Math.round(profile.trainingYears * 12);
      }
      return view(db, id);
    });
    return Response.json(payload, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return fail(messageOf(error));
  }
}
