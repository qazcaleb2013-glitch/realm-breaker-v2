import { LIFT_LABEL, liftOf, type Lift } from "@/lib/analytics";
import { bodyweightStatus } from "@/lib/bodyweight";
import { daysBetween, nextCompetition, phaseOf, weeksToCompetition } from "@/lib/competitions";
import { cycleWeekOf, isLastCycleWeek } from "@/lib/cycles";
import { addDays, isDateKey, todayTaipei, weekStart } from "@/lib/dates";
import { libraryFor, memoCompetitionKg } from "@/lib/exercise-library";
import { areaLabel } from "@/lib/pain";
import { dayStatus, displayDayTitle, programLabel, sameWeekDays, weekLabelOf } from "@/lib/program";
import { studentE1rm } from "@/lib/rpe-table";
import { rpeIsPicked } from "@/lib/rpe-target";
import { dayTiming } from "@/lib/session-timing";
import { buildSetIndex } from "@/lib/set-index";
import {
  availableReportWeeks,
  buildStudentWeeklyReport,
  defaultReportWeek,
  type StudentWeeklyReport,
} from "@/lib/student-weekly-report";
import type { Database, WeeklyEvaluationEvent } from "@/lib/types";

const LIFTS: readonly Lift[] = ["squat", "bench", "deadlift"];
const r1 = (n: number) => Math.round(n * 10) / 10;

function compactReportOverview(
  report: StudentWeeklyReport,
  meta: { reportId: string | null; stored: boolean; version: number | null; generatedAt: string | null },
) {
  return {
    week: report.week,
    end: report.end,
    weekLabel: report.weekLabel,
    reportId: meta.reportId,
    stored: meta.stored,
    version: meta.version,
    generatedAt: meta.generatedAt,
    completion: report.completion,
    overall: report.overall,
    rpe: {
      flag: report.rpe.flag,
      sets: report.rpe.sets,
      targetAvg: report.rpe.targetAvg,
      reportedAvg: report.rpe.reportedAvg,
      drift: report.rpe.drift,
      withinSessionDrift: report.rpe.withinSessionDrift,
    },
    sleep: {
      flag: report.sleep.flag,
      daysLogged: report.sleep.daysLogged,
      avgHours: report.sleep.avgHours,
      sdHours: report.sleep.sdHours,
      deltaVsBaseline: report.sleep.deltaVsBaseline,
    },
    loadProgression: {
      flag: report.loadProgression.flag,
      totalTonnageKg: report.loadProgression.totalTonnageKg,
      tonnageChangePct: report.loadProgression.tonnageChangePct,
      lifts: report.loadProgression.lifts
        .filter((l) => l.trained)
        .map((l) => ({
          lift: l.lift,
          label: l.label,
          topKg: l.topKg,
          topReps: l.topReps,
          topRpe: l.topRpe,
          avgKg: l.avgKg,
          workingSets: l.workingSets,
          prescribedSets: l.prescribedSets,
          tonnageKg: l.tonnageKg,
          topDeltaPct: l.topDeltaPct,
          curveStatus: l.curveStatus,
          curveStatusLabel: l.curveStatusLabel,
        })),
    },
    e1rm: {
      flag: report.e1rm.flag,
      lifts: report.e1rm.lifts
        .filter((l) => l.currentKg !== null)
        .map((l) => ({
          lift: l.lift,
          label: l.label,
          e1rmKg: l.currentKg,
          deltaPct: l.deltaPct,
          weeklyRatePct: l.weeklyRatePct,
        })),
    },
    srpe: {
      flag: report.srpe.flag,
      recordedDays: report.srpe.recordedDays,
      completedDays: report.srpe.completedDays,
      weeklyLoadAu: report.srpe.weeklyLoadAu,
      avgSessionRpe: report.srpe.avgSessionRpe,
      acwr: report.srpe.acwr,
    },
    duration: {
      flag: report.duration.flag,
      avgActualMinutes: report.duration.avgActualMinutes,
      typicalMinutes: report.duration.typicalMinutes,
      overrunCount: report.duration.overrunCount,
    },
    recovery: {
      flag: report.recovery.flag,
      statusLabel: report.recovery.statusLabel,
      readinessDaysLogged: report.recovery.readinessDaysLogged,
      pains: report.recovery.pains,
    },
    accessories: {
      flag: report.accessories.flag,
      workingSets: report.accessories.workingSets,
      prescribedSets: report.accessories.prescribedSets,
      tonnageKg: report.accessories.tonnageKg,
      tonnageChangePct: report.accessories.tonnageChangePct,
      counts: report.accessories.counts,
    },
    sixPatterns: {
      developmentFlag: report.sixPatterns.developmentFlag,
      balanceFlag: report.sixPatterns.balance.flag,
      totalHardSets: report.sixPatterns.totalHardSets,
      upperPushSets: report.sixPatterns.balance.upperPushSets,
      upperPullSets: report.sixPatterns.balance.upperPullSets,
      squatSets: report.sixPatterns.balance.squatSets,
      hingeSets: report.sixPatterns.balance.hingeSets,
    },
  };
}

/**
 * 純函式：組裝給外部 Antigravity 評估代理的精簡完整週評估資料包。
 * 不修改傳入的 `db`，相容 `readDb` 的凍結快取。
 */
export function buildAgentWeeklyContext(
  db: Database,
  studentId: string,
  rawWeek?: string | null,
  event: WeeklyEvaluationEvent = "weekly_report_ready",
  today = todayTaipei(),
) {
  const student = db.students.find((s) => s.id === studentId);
  if (!student) return null;

  const week = rawWeek && isDateKey(rawWeek) ? weekStart(rawWeek) : defaultReportWeek(db, studentId, today);
  const end = addDays(week, 6);
  const from8Weeks = addDays(week, -49); // 含本週共 8 週
  const from12Weeks = addDays(week, -77); // e1RM 與體重走勢往回看 12 週

  const idx = buildSetIndex(db);
  const lib = libraryFor(db, studentId);
  const toComp = memoCompetitionKg(lib);
  const est = studentE1rm(db, studentId);

  const cycHit = cycleWeekOf(db.cycles, studentId, week);
  const cycle = cycHit
    ? {
        id: cycHit.cycle.id,
        name: cycHit.cycle.name,
        startWeek: cycHit.cycle.startWeek,
        weeks: cycHit.cycle.weeks,
        weekNo: cycHit.weekNo,
        isLastWeek: isLastCycleWeek(cycHit.weekNo, cycHit.cycle.weeks),
        progression: cycHit.cycle.progression ?? null,
      }
    : null;

  const storedReports = (db.studentWeeklyReports ?? []).filter((r) => r.studentId === studentId);
  const storedByWeek = new Map(storedReports.map((r) => [r.week, r]));

  // 1. 本週已存週報（若尚未存檔則即時試算並標記 stored: false）
  const curStored = storedByWeek.get(week) ?? null;
  const activeReport = curStored ? curStored.report : buildStudentWeeklyReport(db, studentId, week, today);
  const thisWeekReport = {
    stored: Boolean(curStored),
    reportId: curStored?.id ?? null,
    version: curStored?.version ?? null,
    trigger: curStored?.trigger ?? null,
    firstCompletedAt: curStored?.firstCompletedAt ?? null,
    generatedAt: curStored?.generatedAt ?? null,
    report: activeReport,
  };

  // 2. 前 8 份週報（優先取已存週報，不足處依有排課紀錄的歷史週次補齊至最多 8 週）
  const priorCandidateWeeks = availableReportWeeks(db, studentId, today)
    .filter((w) => w < week)
    .sort((a, b) => b.localeCompare(a))
    .slice(0, 8);

  const previousReports = priorCandidateWeeks.map((pw) => {
    const rec = storedByWeek.get(pw) ?? null;
    const rep = rec ? rec.report : buildStudentWeeklyReport(db, studentId, pw, today);
    return compactReportOverview(rep, {
      reportId: rec?.id ?? null,
      stored: Boolean(rec),
      version: rec?.version ?? null,
      generatedAt: rec?.generatedAt ?? null,
    });
  });

  // 3. 近 8 週逐堂訓練明細（動作、處方、每組重量／次數／RPE、單次 RPE、訓練時長）
  const myDays = db.days
    .filter((d) => d.studentId === studentId)
    .sort((a, b) => a.date.localeCompare(b.date));
  const myRxs = db.prescriptions.filter((p) => p.studentId === studentId);
  const rxsByDay = new Map<string, typeof myRxs>();
  for (const rx of myRxs) {
    const list = rxsByDay.get(rx.dayId);
    if (list) list.push(rx);
    else rxsByDay.set(rx.dayId, [rx]);
  }
  const mySets = db.sets.filter((s) => s.studentId === studentId);
  const setsByRx = new Map<string, typeof mySets>();
  for (const s of mySets) {
    const list = setsByRx.get(s.prescriptionId);
    if (list) list.push(s);
    else setsByRx.set(s.prescriptionId, [s]);
  }

  const sessionsLast8Weeks = myDays
    .filter((d) => d.date >= from8Weeks && d.date <= end)
    .map((d) => {
      const st = dayStatus(db, d, idx);
      const timing = dayTiming(db, d.id, idx);
      const validTimingMins =
        timing && !timing.capped && timing.minutes >= 5 ? timing.minutes : null;
      const minutes =
        typeof d.sessionMinutes === "number" && d.sessionMinutes > 0
          ? Math.round(d.sessionMinutes)
          : validTimingMins;
      const durationSource =
        typeof d.sessionMinutes === "number" && d.sessionMinutes > 0
          ? ("manual" as const)
          : validTimingMins !== null
            ? ("timing" as const)
            : null;
      const dayRxs = [...(rxsByDay.get(d.id) ?? [])].sort((a, b) => a.order - b.order);

      return {
        dayId: d.id,
        date: d.date,
        week: weekStart(d.date),
        label: programLabel(db, studentId, d.date),
        title: displayDayTitle(d.title),
        isD2: d.isD2,
        status: st.status,
        completedAt: d.completedAt ?? null,
        skipped: Boolean(d.skipped),
        sessionRpe: d.sessionRpe ?? null,
        minutes,
        durationSource,
        feeling: d.feeling ?? null,
        studentNote: d.studentNote?.trim() || null,
        exercises: dayRxs.map((rx) => {
          const logged = [...(setsByRx.get(rx.id) ?? [])].sort((a, b) => a.setNo - b.setNo);
          return {
            prescriptionId: rx.id,
            order: rx.order,
            exercise: rx.exercise,
            isMain: rx.isMain,
            prescribedSets: rx.sets,
            prescribedReps: rx.reps,
            effort: rx.effort ?? "rpe",
            targetRpe: rx.targetRpe,
            targetRir: rx.targetRir ?? null,
            scheme: rx.scheme ?? "straight",
            loadRangeKg: rx.loadMaxKg > 0 ? [rx.loadMinKg, rx.loadMaxKg] : null,
            sets: logged.map((s) => ({
              setNo: s.setNo,
              isWorking: s.isWorking,
              isTest: Boolean(s.isTest),
              loadKg: s.loadKg,
              reps: s.reps,
              rpe: s.rpe,
              rir: s.rir ?? null,
              mrs: s.mrs ?? null,
              rpePicked: rpeIsPicked(s),
              substitute: s.substitute ?? null,
              note: s.note?.trim() || null,
            })),
          };
        }),
      };
    });

  // 4. 三大主項每週最佳 e1RM 歷史（近 12 週）
  const dayById = new Map(myDays.map((d) => [d.id, d]));
  const rxById = new Map(myRxs.map((p) => [p.id, p]));
  const e1rmBuckets = new Map<
    Lift,
    Map<string, { week: string; label: string; e1rmKg: number; source: string }>
  >(LIFTS.map((l) => [l, new Map()]));

  for (const s of mySets) {
    if (!s.isWorking || s.isTest || s.substitute || !(s.loadKg > 0) || !(s.reps >= 1)) continue;
    const rx = rxById.get(s.prescriptionId);
    const day = rx && dayById.get(rx.dayId);
    if (!rx || !day || (rx.effort ?? "rpe") === "mrs" || !rpeIsPicked(s) || !(s.rpe > 0)) continue;
    const ws = weekStart(day.date);
    if (ws < from12Weeks || ws > week) continue;
    const conv = toComp(rx.exercise, s.loadKg);
    const lift = conv?.lift ?? liftOf(rx.exercise);
    if (!lift) continue;
    const compKg = conv ? conv.kg : s.loadKg;
    const estKg = est.byLift(lift, compKg, s.reps, s.rpe);
    if (estKg === null || !(estKg > 0)) continue;
    const rounded = r1(estKg);
    const byWeek = e1rmBuckets.get(lift)!;
    const prev = byWeek.get(ws);
    if (!prev || rounded > prev.e1rmKg) {
      byWeek.set(ws, {
        week: ws,
        label: weekLabelOf(db, studentId, ws) ?? ws,
        e1rmKg: rounded,
        source: `${rx.exercise} ${s.loadKg} kg × ${s.reps} @${s.rpe}`,
      });
    }
  }

  const e1rmHistory = Object.fromEntries(
    LIFTS.map((lift) => {
      const reportItem = activeReport.e1rm.lifts.find((l) => l.lift === lift);
      const history = [...(e1rmBuckets.get(lift)?.values() ?? [])].sort((a, b) =>
        a.week.localeCompare(b.week),
      );
      return [
        lift,
        {
          label: LIFT_LABEL[lift],
          currentKg: reportItem?.currentKg ?? null,
          deltaPct: reportItem?.deltaPct ?? null,
          weeklyRatePct: reportItem?.weeklyRatePct ?? null,
          history,
        },
      ];
    }),
  );

  // 5. 晨檢恢復資料與疼痛回報（近 8 週）
  const myReadiness = db.readiness
    .filter((r) => r.studentId === studentId && r.date >= from8Weeks && r.date <= end)
    .sort((a, b) => a.date.localeCompare(b.date));
  const recentPains = (db.pains ?? [])
    .filter((p) => p.studentId === studentId && p.date >= from8Weeks && p.date <= end)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((p) => ({
      date: p.date,
      area: p.area,
      label: areaLabel(p.area, p.side),
      level: p.level,
      note: p.note?.trim() || null,
    }));

  const readinessRecovery = {
    summary: activeReport.recovery,
    sleep: activeReport.sleep,
    dailyLogs: myReadiness.map((r) => ({
      date: r.date,
      sleepHours: r.sleepHours,
      hrv: r.hrv,
      restingHr: r.restingHr,
      gripKg: r.gripKg,
      bodyweightKg: r.bodyweightKg,
      steps: r.steps,
      waistCm: r.waistCm ?? null,
      proteinG: r.proteinG ?? null,
      carbsG: r.carbsG ?? null,
      soreness: r.soreness,
      stress: r.stress,
      mood: r.mood,
      bodyFeel: r.bodyFeel ?? null,
    })),
    painLogs: recentPains,
  };

  // 6. 體重歷史（複用晨檢 bodyweightKg、個人檔案基準體重與教練目標體重）
  const bwLogs = db.readiness
    .filter(
      (r) =>
        r.studentId === studentId &&
        typeof r.bodyweightKg === "number" &&
        r.bodyweightKg > 0 &&
        r.date >= from12Weeks &&
        r.date <= end,
    )
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((r) => ({ date: r.date, bodyweightKg: r.bodyweightKg as number }));
  const bwStatus = bodyweightStatus(db, studentId, end);

  const bodyweightHistory = {
    targetWeightKg: student.targetWeightKg ?? null,
    profileBaselineKg: student.profile?.bodyweightKg ?? null,
    avg7Kg: bwStatus.avg7,
    changePerWeekKg: bwStatus.perWeek,
    competitionWeightProjection: bwStatus.comp,
    entries: bwLogs,
  };

  // 7. 比賽日期與體重級（複用 db.competitions）
  const studentComps = [...(db.competitions ?? [])]
    .filter((c) => c.studentId === studentId)
    .sort((a, b) => a.date.localeCompare(b.date));
  const upcoming = nextCompetition(studentComps, week);
  const daysToUpcoming = upcoming ? daysBetween(end, upcoming.date) : null;

  const competitions = {
    upcoming: upcoming
      ? {
          id: upcoming.id,
          name: upcoming.name,
          date: upcoming.date,
          weightClass: upcoming.weightClass || null,
          daysFromWeekEnd: daysToUpcoming,
          weeksAway: weeksToCompetition(week, upcoming.date),
          phase: daysToUpcoming !== null ? phaseOf(daysToUpcoming).label : null,
          goal: upcoming.goal ?? null,
          note: upcoming.note || null,
        }
      : null,
    all: studentComps.map((c) => ({
      id: c.id,
      name: c.name,
      date: c.date,
      weightClass: c.weightClass || null,
      goal: c.goal ?? null,
      note: c.note || null,
      result: c.result ?? null,
    })),
  };

  // 8. 本週與下週排定課表（current / next week program）
  const buildWeekProgram = (ws: string) => {
    const days = sameWeekDays(db, studentId, ws);
    const cyc = cycleWeekOf(db.cycles, studentId, ws);
    return {
      week: ws,
      end: addDays(ws, 6),
      weekLabel: weekLabelOf(db, studentId, ws),
      cycleWeekNo: cyc?.weekNo ?? null,
      days: days.map((d, idxDay) => {
        const dayRxs = [...(rxsByDay.get(d.id) ?? [])].sort((a, b) => a.order - b.order);
        return {
          dayId: d.id,
          dayNo: idxDay + 1,
          title: displayDayTitle(d.title),
          isD2: d.isD2,
          status: dayStatus(db, d, idx).status,
          prescriptions: dayRxs.map((rx) => ({
            order: rx.order,
            exercise: rx.exercise,
            isMain: rx.isMain,
            sets: rx.sets,
            reps: rx.reps,
            effort: rx.effort ?? "rpe",
            targetRpe: rx.targetRpe,
            targetRir: rx.targetRir ?? null,
            scheme: rx.scheme ?? "straight",
            topSetReps: rx.topSetReps ?? null,
            backoffPct: rx.backoffPct ?? null,
            backoffRpe: rx.backoffRpe ?? null,
            loadMinKg: rx.loadMinKg,
            loadMaxKg: rx.loadMaxKg,
            plannedKg: rx.plannedKg,
            volumeMode: rx.volumeMode,
            maxExtraSets: rx.maxExtraSets,
            note: rx.note || null,
          })),
        };
      }),
    };
  };

  return {
    event,
    generatedAt: new Date().toISOString(),
    student: {
      id: student.id,
      name: student.name,
      active: student.active,
      sex: student.sex ?? null,
      targetWeightKg: student.targetWeightKg ?? null,
      coachNote: student.coachNote || null,
      profile: student.profile ?? null,
    },
    week,
    end,
    cycle,
    thisWeekReport,
    previousReports,
    sessionsLast8Weeks,
    e1rmHistory,
    readinessRecovery,
    accessories: activeReport.accessories,
    sixPatternRatios: activeReport.sixPatterns,
    bodyweightHistory,
    competitions,
    program: {
      currentWeek: buildWeekProgram(week),
      nextWeek: buildWeekProgram(addDays(week, 7)),
    },
  };
}
