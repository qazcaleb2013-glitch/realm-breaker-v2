import { requireCoach } from "@/lib/auth";
import { dueReport, listFor, todayTaipei } from "@/lib/calendar/competitions";
import { viewDb } from "@/lib/store";

/** 教練：所有學員的比賽（預設只列今天以後），加上今日到期提醒。 */
export async function GET(request: Request) {
  const gate = await requireCoach();
  if (gate.error) return gate.error;
  const all = new URL(request.url).searchParams.get("all") === "1";
  const today = todayTaipei();
  return Response.json(
    await viewDb((db) => ({
      today,
      students: db.students.map((s) => ({
        studentId: s.id,
        name: s.name,
        competitions: listFor(db, s.id, today).filter((c) => all || c.daysLeft >= 0),
      })),
      due: dueReport(db, today).coach,
    })),
  );
}
