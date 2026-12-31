import { liftOf, type Lift } from "@/lib/analytics";
import { daysBetween, nextCompetition } from "@/lib/competitions";
import { libraryFor, toCompetitionKg } from "@/lib/exercise-library";
import { cycleWeekOf } from "@/lib/cycles";
import { currentDay, dayStatus, sameWeekDays } from "@/lib/program";
import { readinessLight, type LightColor } from "@/lib/readiness-light";
import { addDays } from "@/lib/dates";
import { persistentPains } from "@/lib/pain";
import { rpeGapResolver } from "@/lib/rpe-target";
import type { ReportFlag } from "@/lib/six-patterns";
import type { Database } from "@/lib/types";

export interface StudentOverview {
  id: string;
  name: string;
  /** 目前這週（該做的那天所在週）：排了幾天、完成幾天、標沒練幾天 */
  week: { total: number; done: number; skipped: number } | null;
  /** 這週排的組數與已做的正式組數（每個動作最多算到排的組數） */
  sets: { planned: number; done: number } | null;
  cycle: { name: string; weekNo: number; weeks: number } | null;
  /** 最近一次記錄是幾天前；從來沒記過是 null */
  daysSinceLast: number | null;
  openAdjustments: number;
  /** 目前這週正式組的平均 RPE 比課表目標高多少（只算 RPE 制、至少 3 組）；沒有資料是 null */
  rpeOver: number | null;
  /** 三項各自：本週正式組平均 RPE 比目標高多少（至少 2 組；沒資料是 null） */
  liftRpe: Record<Lift, { over: number; sets: number } | null>;
  /** 這週用替代動作做的組數 */
  substituteSets: number;
  nextCompetition: { name: string; date: string; days: number } | null;
  /** 今天的準備度燈號（今天沒填是 null） */
  light: LightColor | null;
  /** 需要教練注意的原因（空 = 一切正常） */
  flags: string[];
  /** 好消息（近 3 天的新紀錄），綠色顯示 */
  news: string[];
  /** 近 7 天內完成的最新學員週報（供總覽直接點開） */
  latestWeeklyReport?: { week: string; weekLabel: string; flag: ReportFlag; at: string } | null;
}

const LIFT_NAME: Record<Lift, string> = { squat: "深蹲", bench: "臥推", deadlift: "硬舉" };

const STALL_DAYS = 5;
const RPE_OVER = 1;

/** 教練的學員總覽：每位學員這週進度、多久沒練、待處理事項。 */
export function coachOverview(db: Database, coachId: string, today: string): StudentOverview[] {
  const gapOf = rpeGapResolver(db);
  const rows = db.students.filter((s) => s.coachId === coachId && s.active).map((s): StudentOverview => {
    const cur = currentDay(db, s.id);
    const days = cur ? sameWeekDays(db, s.id, cur.date) : [];
    const statuses = days.map((d) => dayStatus(db, d).status);
    const week = days.length ? { total: days.length, done: statuses.filter((x) => x === "done").length, skipped: statuses.filter((x) => x === "skipped").length } : null;
    const hit = cycleWeekOf(db.cycles, s.id, today);

    const lastAt = db.sets.filter((x) => x.studentId === s.id).map((x) => x.at).sort().pop();
    const daysSinceLast = lastAt ? daysBetween(lastAt.slice(0, 10), today) : null;

    const weekDayIds = new Set(days.map((d) => d.id));
    const weekRx = db.prescriptions.filter((p) => weekDayIds.has(p.dayId));
    const rxById = new Map(weekRx.map((p) => [p.id, p]));
    const weekSets = db.sets.filter((x) => rxById.has(x.prescriptionId));
    const setsPlanned = weekRx.reduce((a, p) => a + p.sets, 0);
    const setsDone = weekRx.reduce((a, p) => a + Math.min(p.sets, weekSets.filter((x) => x.prescriptionId === p.id && x.isWorking).length), 0);
    const rpeDiffs = weekSets.map((x) => gapOf(rxById.get(x.prescriptionId), x)).filter((d): d is number => d !== null);
    const rpeOver = rpeDiffs.length >= 3 ? Math.round((rpeDiffs.reduce((a, b) => a + b, 0) / rpeDiffs.length) * 10) / 10 : null;

    const lib = libraryFor(db, s.id);
    const liftRpe: StudentOverview["liftRpe"] = { squat: null, bench: null, deadlift: null };
    for (const lift of ["squat", "bench", "deadlift"] as const) {
      const ds = weekSets.flatMap((x) => {
        const rx = rxById.get(x.prescriptionId);
        const d = gapOf(rx, x);
        if (d === null || !rx || (toCompetitionKg(lib, rx.exercise, x.loadKg)?.lift ?? liftOf(rx.exercise)) !== lift) return [];
        return [d];
      });
      if (ds.length >= 2) liftRpe[lift] = { over: Math.round((ds.reduce((a, b) => a + b, 0) / ds.length) * 10) / 10, sets: ds.length };
    }

    const comp = nextCompetition((db.competitions ?? []).filter((c) => c.studentId === s.id), today);
    const openAdjustments = db.adjustments.filter((a) => a.studentId === s.id && a.status !== "accepted" && !a.coachReply).length;
    const hasTodo = statuses.includes("todo");

    const flags: string[] = [];
    if (!week) flags.push("還沒有排課");
    else if (hasTodo && daysSinceLast !== null && daysSinceLast >= STALL_DAYS) flags.push(`${daysSinceLast} 天沒練`);
    else if (hasTodo && daysSinceLast === null) flags.push("還沒開始記錄");
    if (openAdjustments > 0) flags.push(`${openAdjustments} 筆調整待回覆`);
    if (rpeOver !== null && rpeOver >= RPE_OVER) flags.push(`RPE 平均比目標高 ${rpeOver}`);
    else {
      // 整體沒超標，但單一大項明顯偏高（例如只有硬舉一直練太重）
      for (const lift of ["squat", "bench", "deadlift"] as const) {
        const r = liftRpe[lift];
        if (r && r.over >= RPE_OVER) flags.push(`${LIFT_NAME[lift]} RPE 比目標高 ${r.over}`);
      }
    }
    for (const pain of persistentPains(db, s.id, today)) flags.push(`${pain.label} 持續不適 ${pain.days} 天`);

    const since = addDays(today, -2);
    const news = (db.prs ?? []).filter((p) => p.studentId === s.id && p.at.slice(0, 10) >= since)
      .sort((a, b) => b.at.localeCompare(a.at)).slice(0, 2)
      .map((p) => `新紀錄 ${p.exercise} ${p.kg}kg×${p.reps}`);

    const reportSince = addDays(today, -7);
    const latestRec = [...(db.studentWeeklyReports ?? [])]
      .filter((r) => r.studentId === s.id && r.report.completion.isComplete && (r.firstCompletedAt ?? r.generatedAt).slice(0, 10) >= reportSince)
      .sort((a, b) => (b.firstCompletedAt ?? b.generatedAt).localeCompare(a.firstCompletedAt ?? a.generatedAt))[0];
    const latestWeeklyReport = latestRec
      ? {
          week: latestRec.week,
          weekLabel: latestRec.report.weekLabel,
          flag: latestRec.report.overall.flag,
          at: latestRec.firstCompletedAt ?? latestRec.generatedAt,
        }
      : null;

    return {
      id: s.id, name: s.name, light: readinessLight(db.readiness.filter((r) => r.studentId === s.id), today)?.color ?? null, week, sets: setsPlanned ? { planned: setsPlanned, done: setsDone } : null,
      cycle: hit ? { name: hit.cycle.name, weekNo: hit.weekNo, weeks: hit.cycle.weeks } : null,
      daysSinceLast, openAdjustments, rpeOver, liftRpe,
      substituteSets: weekSets.filter((x) => x.substitute).length,
      nextCompetition: comp ? { name: comp.name, date: comp.date, days: daysBetween(today, comp.date) } : null,
      flags,
      news,
      latestWeeklyReport,
    };
  });
  // 有狀況的排前面，其次比賽近的，最後依姓名
  return rows.sort((a, b) => b.flags.length - a.flags.length || (a.nextCompetition?.days ?? 1e9) - (b.nextCompetition?.days ?? 1e9) || a.name.localeCompare(b.name));
}
