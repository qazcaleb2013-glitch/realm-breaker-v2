import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { cycleWeekOf } from "@/lib/cycles";
import { readDb } from "@/lib/db";
import { fail } from "@/lib/http";
import { exerciseHistory } from "@/lib/exercise-history";
import { reminderFor } from "@/lib/last-time";
import { adjacentWeekDay, dayStatus, displayDayTitle, openingDay, programLabel, sameWeekDays, trainingDayNo } from "@/lib/program";
import { dayTiming } from "@/lib/session-timing";
import { todayTaipei, weekStart } from "@/lib/dates";
import { latestFixFor } from "@/lib/video-review";
import { lastVideoFor, resolveTopSet, videoAllowedFor } from "@/lib/videos";
import { liftOf } from "@/lib/analytics";
import { libraryFor, toCompetitionKg } from "@/lib/exercise-library";
import { loadStepFor } from "@/lib/load-step";
import { VIDEO_ENABLED } from "@/lib/features";

/**
 * 學員的課：以「天（D1、D2…）」為單位，不給日期。
 * 不帶 dayId 就是「現在這一天」：本週（台北）該練的那天，見 openingDay。
 */
export async function GET(req: Request) {
  const gate = await requireRole("student");
  if (gate.error) return gate.error;
  const sid = gate.user.profileId;
  const dayId = new URL(req.url).searchParams.get("dayId");

  const data = await readDb((db) => {
    const student = db.students.find((s) => s.id === sid);
    const today = todayTaipei();
    const thisMonday = weekStart(today);
    const unconfirmedThisWeek = db.days
      .filter((d) => d.studentId === sid && weekStart(d.date) === thisMonday)
      .sort((a, b) => a.date.localeCompare(b.date))
      .find((d) => !d.completedAt && !d.skipped && db.prescriptions.some((p) => p.dayId === d.id));
    const opening = openingDay(db, sid, today);
    const current = unconfirmedThisWeek ?? opening.day;
    const openReason = unconfirmedThisWeek ? ("this-week" as const) : opening.reason;
    const day = dayId ? db.days.find((d) => d.id === dayId && d.studentId === sid) ?? null : current;
    if (dayId && !day) return "notfound" as const;
    if (!day) return { coachNote: student?.coachNote ?? "", day: null };

    const prescriptions = db.prescriptions.filter((p) => p.dayId === day.id).sort((a, b) => a.order - b.order);
    const ids = new Set(prescriptions.map((p) => p.id));
    const hit = cycleWeekOf(db.cycles, sid, day.date);
    const lib = libraryFor(db, sid);
    const hasSteps = Object.keys(student?.loadSteps ?? {}).length > 0;
    return {
      coachNote: student?.coachNote ?? "",
      day, prescriptions,
      /** 內部排序用的錨點，只拿來呼叫回顧上週，不要顯示 */
      date: day.date,
      label: programLabel(db, sid, day.date),
      dayNo: trainingDayNo(db, sid, day.date),
      isCurrent: current?.id === day.id,
      /** 為什麼「現在這一天」是這天：本週還沒排課、本週都練完時畫面加一行提示 */
      openReason,
      status: dayStatus(db, day),
      timing: dayTiming(db, day.id),
      cycle: hit ? { name: hit.cycle.name, weekNo: hit.weekNo, weeks: hit.cycle.weeks } : null,
      weekDays: sameWeekDays(db, sid, day.date).map((d, i) => ({
        id: d.id,
        date: d.date,
        dayNo: i + 1,
        title: d.title,
        completedAt: d.completedAt ?? null,
        skipped: Boolean(d.skipped),
        ...dayStatus(db, d),
      })),
      prevWeekDayId: adjacentWeekDay(db, sid, day.date, -1)?.id ?? null,
      nextWeekDayId: adjacentWeekDay(db, sid, day.date, 1)?.id ?? null,
      sets: db.sets.filter((s) => ids.has(s.prescriptionId)).sort((a, b) => a.setNo - b.setNo),
      /** 教練替這位學員設的重量級距（每個動作）；教練沒設就是 null，學員端用自己手機記住的 */
      loadSteps: hasSteps ? Object.fromEntries(prescriptions.map((p) => [p.id, loadStepFor(student, toCompetitionKg(lib, p.exercise, 1)?.lift ?? liftOf(p.exercise))])) : null,
      adjustments: db.adjustments.filter((a) => ids.has(a.prescriptionId)),
      /** 學員自己設的替代動作（沒器材時用） */
      substitutions: (db.substitutions ?? []).filter((x) => ids.has(x.prescriptionId) && x.studentId === sid),
      /** 每個動作的提醒：上週同一天（上週第 n 個訓練日）做的重量與次數；那天沒做這個動作才退回最近一次（kind 標明） */
      lastTime: Object.fromEntries(prescriptions.map((p) => [p.id, reminderFor(db, sid, p.exercise, day.date)])),
      /** 長按「看上週」用：現在實際在做的動作（含替代）上週每一組 */
      history: Object.fromEntries(prescriptions.map((p) => {
        const subbed = (db.substitutions ?? []).find((x) => x.prescriptionId === p.id && x.studentId === sid);
        return [p.id, exerciseHistory(db, sid, subbed?.exercise || p.exercise, day.date)];
      })),
      /** 整週預覽：這週每一天排了哪些動作（唯讀，不給日期） */
      weekPlan: sameWeekDays(db, sid, day.date).map((d, i) => ({
        id: d.id,
        dayNo: i + 1,
        title: displayDayTitle(d.title),
        completedAt: d.completedAt ?? null,
        skipped: Boolean(d.skipped),
        ...dayStatus(db, d),
        items: db.prescriptions.filter((p) => p.dayId === d.id).sort((a, b) => a.order - b.order).map((p) => ({
          exercise: p.exercise, isMain: p.isMain, sets: p.sets, reps: p.reps, effort: p.effort ?? "rpe", targetRpe: p.targetRpe,
          targetRir: p.targetRir ?? null, scheme: p.scheme ?? "straight", topSetReps: p.topSetReps ?? null, backoffPct: p.backoffPct ?? null,
          backoffRpe: p.backoffRpe ?? null,
          loadMinKg: p.loadMinKg, loadMaxKg: p.loadMaxKg, plannedKg: p.plannedKg,
          volumeMode: p.volumeMode, maxExtraSets: p.maxExtraSets,
        })),
      })),
      /** 每個動作：這堂已上傳的影片、上一次訓練的影片、最近一次教練看影片說要修正的地方（tip） */
      videos: !VIDEO_ENABLED ? {} : Object.fromEntries(prescriptions.map((p) => {
        const ref = (v: (typeof db.videos)[number]) => ({ id: v.id, label: programLabel(db, sid, v.date), note: v.note, topSet: resolveTopSet(db, v), exercise: v.exercise, setNo: v.setNo ?? null, createdAt: v.createdAt, size: v.size });
        const here = db.videos.filter((v) => v.prescriptionId === p.id && v.status === "ready").map(ref);
        const last = lastVideoFor(db, sid, p.exercise, day.date);
        return [p.id, { here, last: last ? ref(last) : null, canUpload: videoAllowedFor(db, sid, p), tip: latestFixFor(db, sid, p.exercise, todayTaipei()) }];
      })),
    };
  });
  return data === "notfound" ? fail("找不到這一天", 404) : NextResponse.json(data);
}
