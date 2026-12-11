import { NextResponse } from "next/server";
import { liftOf } from "@/lib/analytics";
import { requireRole } from "@/lib/auth";
import { todayTaipei } from "@/lib/dates";
import { readDb } from "@/lib/db";
import { libraryFor, toCompetitionKg } from "@/lib/exercise-library";
import { personalModel } from "@/lib/personal-model";
import { loadByTable } from "@/lib/rpe-table";

/** 課表上某個主項：今天的 1RM 預測（換回這個動作的公斤數）與建議重量。 */
export async function GET(req: Request) {
  const gate = await requireRole("student");
  if (gate.error) return gate.error;
  const sid = gate.user.profileId;
  const rxId = new URL(req.url).searchParams.get("prescriptionId") ?? "";
  const out = await readDb((db) => {
    const rx = db.prescriptions.find((p) => p.id === rxId && p.studentId === sid);
    if (!rx || !rx.isMain || (rx.effort ?? "rpe") !== "rpe") return null;
    const conv = toCompetitionKg(libraryFor(db, sid), rx.exercise, 100);
    const lift = conv?.lift ?? liftOf(rx.exercise);
    const ratio = conv ? 100 / conv.kg : 1;
    const m = personalModel(db, sid, todayTaipei()).lifts.find((l) => l.lift === lift);
    if (!m?.today) return null;
    const reps = rx.scheme === "topset" ? rx.topSetReps ?? rx.reps : rx.reps;
    const r = (x: number) => Math.round(x * ratio * 10) / 10;
    // 換回這個動作的公斤數之後，再取到學員這一項的級距
    const one = loadByTable(m.grid, m.today.mean * ratio, reps, rx.targetRpe, m.loadStep);
    return { mean: r(m.today.mean), sd: r(m.today.sd), todaySets: m.today.sets.length, reps, rpe: rx.targetRpe, kg: one, personal: m.source === "coach" || m.samples >= 15, step: m.loadStep };
  });
  return NextResponse.json({ max: out });
}
