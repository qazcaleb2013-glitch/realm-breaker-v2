import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { readDb } from "@/lib/db";
import { isDateKey, todayTaipei } from "@/lib/dates";
import { fail } from "@/lib/http";
import { cycleWeekOf } from "@/lib/cycles";
import { lastVideoFor } from "@/lib/videos";
import { lastTimeFor } from "@/lib/last-time";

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
        cycle: (() => {
          const hit = cycleWeekOf(db.cycles, sid, date);
          return hit ? { name: hit.cycle.name, weekNo: hit.weekNo, weeks: hit.cycle.weeks } : null;
        })(),
        /** 每個動作「上一次」做的重量與次數（同動作、日期更早、有記錄的最近一天） */
        lastTime: Object.fromEntries(prescriptions.map((p) => [p.id, lastTimeFor(db, sid, p.exercise, date)])),
        /** 每個動作：這堂已上傳的影片、上一次訓練的影片 */
        videos: Object.fromEntries(prescriptions.map((p) => {
          const here = db.videos.filter((v) => v.prescriptionId === p.id && v.status === "ready").map((v) => ({ id: v.id, date: v.date, note: v.note }));
          const last = lastVideoFor(db, sid, p.exercise, date);
          return [p.id, { here, last: last ? { id: last.id, date: last.date, note: last.note } : null }];
        })),
      };
    }),
  );
}
