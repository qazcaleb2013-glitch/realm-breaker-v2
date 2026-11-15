import { requireCoach } from "@/lib/auth";
import { buildDiscussion, markDiscussionRead, postDiscussionMessage } from "@/lib/discussion";
import { fail, messageOf, readJson } from "@/lib/request";
import { updateDb } from "@/lib/store";

function ownStudent(db: Parameters<Parameters<typeof updateDb>[0]>[0], studentId: string, coachId: string) {
  const student = db.students.find((item) => item.id === studentId && item.coachId === coachId);
  if (!student) throw new Error("找不到學員");
}

/** 教練讀某位學員的討論串（同時把學生的提問標為已讀）。 */
export async function GET(request: Request) {
  const gate = await requireCoach();
  if (gate.error) return gate.error;
  const studentId = new URL(request.url).searchParams.get("studentId") ?? "";
  try {
    const payload = await updateDb((db) => {
      ownStudent(db, studentId, gate.id);
      markDiscussionRead(db, studentId, "coach");
      return buildDiscussion(db, studentId, "coach");
    });
    return Response.json(payload);
  } catch (error) {
    return fail(messageOf(error), 404);
  }
}

/** 教練回覆。 */
export async function POST(request: Request) {
  const gate = await requireCoach();
  if (gate.error) return gate.error;
  const body = await readJson(request);
  if (!body) return fail("格式不正確");
  const studentId = typeof body.studentId === "string" ? body.studentId : "";
  try {
    const payload = await updateDb((db) => {
      ownStudent(db, studentId, gate.id);
      postDiscussionMessage(db, {
        studentId,
        authorRole: "coach",
        authorName: gate.user?.name ?? "教練",
        text: typeof body.text === "string" ? body.text : "",
        dayId: typeof body.dayId === "string" ? body.dayId : null,
        exercise: typeof body.exercise === "string" ? body.exercise : null,
      });
      markDiscussionRead(db, studentId, "coach");
      return buildDiscussion(db, studentId, "coach");
    });
    return Response.json(payload);
  } catch (error) {
    return fail(messageOf(error));
  }
}
