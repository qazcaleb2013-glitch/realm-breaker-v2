import { requireStudent } from "@/lib/auth";
import { buildDiscussion, markDiscussionRead, postDiscussionMessage } from "@/lib/discussion";
import { fail, messageOf, readJson } from "@/lib/request";
import { updateDb } from "@/lib/store";

/** 學生讀自己的討論串（同時把教練的回覆標為已讀）。 */
export async function GET() {
  const gate = await requireStudent();
  if (gate.error) return gate.error;
  const studentId = gate.id;
  const payload = await updateDb((db) => {
    markDiscussionRead(db, studentId, "student");
    return buildDiscussion(db, studentId, "student");
  });
  return Response.json(payload);
}

/** 學生提問，可掛在某一堂或某個動作上。 */
export async function POST(request: Request) {
  const gate = await requireStudent();
  if (gate.error) return gate.error;
  const studentId = gate.id;
  const body = await readJson(request);
  if (!body) return fail("格式不正確");
  try {
    const payload = await updateDb((db) => {
      postDiscussionMessage(db, {
        studentId,
        authorRole: "student",
        authorName: gate.user?.name ?? "學員",
        text: typeof body.text === "string" ? body.text : "",
        dayId: typeof body.dayId === "string" ? body.dayId : null,
        exercise: typeof body.exercise === "string" ? body.exercise : null,
      });
      markDiscussionRead(db, studentId, "student");
      return buildDiscussion(db, studentId, "student");
    });
    return Response.json(payload);
  } catch (error) {
    return fail(messageOf(error));
  }
}
