import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { readDb } from "@/lib/db";
import { isDateKey, todayTaipei } from "@/lib/dates";
import { fail } from "@/lib/http";

export async function GET(req: Request) {
  const gate = await requireRole("student");
  if (gate.error) return gate.error;
  const sid = gate.user.profileId;
  const q = new URL(req.url).searchParams.get("date");
  if (q && !isDateKey(q)) return fail("日期格式錯誤");
  const date = q ?? todayTaipei();

  return NextResponse.json(
    await readDb((db) => {
      const student = db.students.find((s) => s.id === sid);
      const day = db.days.find((d) => d.studentId === sid && d.date === date) ?? null;
      const prescriptions = day
        ? db.prescriptions.filter((p) => p.dayId === day.id).sort((a, b) => a.order - b.order)
        : [];
      const ids = new Set(prescriptions.map((p) => p.id));
      return {
        date, coachNote: student?.coachNote ?? "", day, prescriptions,
        sets: db.sets.filter((s) => ids.has(s.prescriptionId)).sort((a, b) => a.setNo - b.setNo),
        adjustments: db.adjustments.filter((a) => ids.has(a.prescriptionId)),
        weekDates: db.days.filter((d) => d.studentId === sid).map((d) => ({ date: d.date, title: d.title })),
      };
    }),
  );
}
