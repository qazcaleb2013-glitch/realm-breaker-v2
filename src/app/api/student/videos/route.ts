import { requireStudent } from "@/lib/auth";
import { fail, messageOf } from "@/lib/request";
import { saveSetVideo, videoRejectReason } from "@/lib/video-store";
import { buildStudentToday } from "@/lib/session-view";
import { updateDb, viewDb } from "@/lib/store";

/** 頂組影片。有 Blob 權杖就放 Blob，否則放這台機器的 data/media。失敗不假裝成功。 */
export async function POST(request: Request) {
  const gate = await requireStudent();
  if (gate.error) return gate.error;
  const studentId = gate.id;
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return fail("格式不正確");
  }
  const setId = String(form.get("setId") ?? "");
  const file = form.get("file");
  if (!setId || !(file instanceof File)) return fail("缺少影片");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = file.type || "video/mp4";

  try {
    const gateSet = await viewDb((db) => {
      const set = db.setLogs.find((item) => item.id === setId && item.studentId === studentId);
      if (!set || !set.isWorkingSet) return { error: "找不到這一組" };
      const mates = db.setLogs.filter((item) => item.prescriptionId === set.prescriptionId && item.isWorkingSet);
      const heaviest = Math.max(...mates.map((item) => item.loadKg));
      const reason = videoRejectReason({ bytes: bytes.byteLength, type, top: set.loadKg >= heaviest });
      return reason ? { error: reason } : { error: null };
    });
    if (gateSet.error) return fail(gateSet.error);
    const stored = await saveSetVideo(setId, bytes, type);
    const saved = await updateDb((db) => {
      const set = db.setLogs.find((item) => item.id === setId && item.studentId === studentId);
      if (!set) throw new Error("找不到這一組");
      set.video = {
        pathname: stored.pathname,
        url: stored.url,
        contentType: type,
        bytes: bytes.byteLength,
        uploadedAt: new Date().toISOString(),
        stored: stored.stored,
        reviewedAt: null,
      };
      const dayId = db.prescriptions.find((item) => item.id === set.prescriptionId)?.dayId;
      return buildStudentToday(db, studentId, dayId);
    });
    return Response.json(saved);
  } catch (error) {
    return fail(messageOf(error));
  }
}
