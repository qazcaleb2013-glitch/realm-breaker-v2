import { requireStudent } from "@/lib/auth";
import { fail, messageOf, readJson } from "@/lib/request";
import { buildStudentToday, findAdjustment } from "@/lib/session-view";
import { updateDb } from "@/lib/store";

function dayIdOf(request: Request): string | undefined {
  return new URL(request.url).searchParams.get("dayId") ?? undefined;
}

export async function POST(request: Request) {
  const gate = await requireStudent();
  if (gate.error) return gate.error;
  const studentId = gate.id;
  const body = await readJson(request);
  const action = typeof body?.action === "string" ? body.action : "";
  const key = typeof body?.key === "string" ? body.key : "";
  const prescriptionId =
    typeof body?.prescriptionId === "string" ? body.prescriptionId : "";

  try {
    const payload = await updateDb((db) => {
      const current = buildStudentToday(db, studentId, dayIdOf(request));
      const day = db.days.find((item) => item.id === current.day.id);
      if (!day) throw new Error("找不到課表");

      if (action === "reject") {
        const found = findAdjustment(current, key);
        if (!found) throw new Error("這項調整目前沒有觸發");
        if (found.adjustment.status !== "rejected_by_student") {
          const now = new Date().toISOString();
          const decision = db.decisions.find((item) => item.key === key);
          if (decision) {
            decision.status = "rejected_by_student";
            decision.coachNotifiedAt = now;
            decision.updatedAt = now;
          } else {
            db.decisions.push({
              id: crypto.randomUUID(),
              key,
              studentId,
              prescriptionId: found.lift.prescription.id,
              status: "rejected_by_student",
              coachNotifiedAt: now,
              updatedAt: now,
            });
          }
          db.notifications.push({
            id: crypto.randomUUID(),
            coachId: current.coach.id,
            studentId,
            studentName: current.student.name,
            prescriptionId: found.lift.prescription.id,
            exercise: found.lift.prescription.exercise,
            ruleId: found.adjustment.ruleId,
            explanation: found.adjustment.explanation,
            createdAt: now,
            readAt: null,
            channel: "in_app",
          });
          if (found.adjustment.ruleId === "R-SD-STOP") {
            day.earlyStopAcceptedIds = day.earlyStopAcceptedIds.filter(
              (id) => id !== found.lift.prescription.id,
            );
          }
        }
      } else if (action === "accept-stop") {
        const lift = current.lifts.find(
          (item) => item.prescription.id === prescriptionId,
        );
        const stop = lift?.adjustments.find((item) => item.ruleId === "R-SD-STOP");
        if (!lift || !stop || stop.status === "rejected_by_student") {
          throw new Error("目前沒有可採用的停組建議");
        }
        if (!day.earlyStopAcceptedIds.includes(prescriptionId)) {
          day.earlyStopAcceptedIds.push(prescriptionId);
        }
      } else if (action === "undo-stop") {
        day.earlyStopAcceptedIds = day.earlyStopAcceptedIds.filter(
          (id) => id !== prescriptionId,
        );
      } else {
        throw new Error("不支援的操作");
      }

      const view = buildStudentToday(db, studentId, dayIdOf(request));
      return { ...view, notifications: [] };
    });
    return Response.json(payload);
  } catch (error) {
    return fail(messageOf(error));
  }
}
