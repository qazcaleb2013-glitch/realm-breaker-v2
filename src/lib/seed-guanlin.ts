import { addDays, isoWeekStart } from "@/lib/date-utils";
import type {
  LiftBaseline,
  MainLift,
  Phase,
  Prescription,
  ReadinessEntry,
  SetLog,
  Student,
  TrainingDay,
  User,
} from "@/lib/domain";
import { assignWeeks, mainLiftForName, type ParsedSession } from "@/lib/imports/sheet-log-parser";
import { estimateE1rm } from "@/lib/progress/analytics";
import history from "../../data/imports/guanlin-history.json";

/**
 * 冠霖：由 Google 試算表「冠霖」舊課表匯入的真實紀錄（凍結在 data/imports/guanlin-history.json，
 * 執行時不呼叫 Google）。原表沒有日期，依分頁與列的順序推估：最後一週落在本週前一週，
 * 每週的課平均排開。
 */
export const GUANLIN_STUDENT_ID = "stu-guanlin";
export const GUANLIN_HISTORY_NOTE = "日期依匯入順序推估（原試算表無日期）";

type Tab = { tab: string; segment: number; sessions: ParsedSession[] };
const TABS = (history as unknown as { tabs: Tab[] }).tabs;
const BODY = (history as unknown as { bodyComposition: { date: string; bodyweightKg: number | null; waistCm: number | null; sleepHours: number | null }[] }).bodyComposition;

function round25(v: number) {
  return Math.round(v / 2.5) * 2.5;
}

function phaseForTab(tab: Tab): Phase {
  if (tab.tab === "恢復練") return "gpp_bridge";
  const reps = tab.sessions.flatMap((s) =>
    s.exercises.filter((e) => mainLiftForName(e.exercise)).flatMap((e) => e.sets.map((x) => x.reps)),
  );
  if (!reps.length) return "high_volume";
  const avg = reps.reduce((a, b) => a + b, 0) / reps.length;
  if (avg >= 7.5) return "high_volume";
  if (avg <= 4.5) return "strength_completion";
  return "base_strength";
}

export function buildGuanlin({ today, coachId }: { today: string; coachId: string }) {
  const studentId = GUANLIN_STUDENT_ID;
  const flat = TABS.flatMap((t) => t.sessions.map((s) => ({ tab: t, s })));
  const weeks = assignWeeks(flat.map((x) => x.s));
  const totalWeeks = (weeks.at(-1) ?? 0) + 1;
  const lastWeekStart = addDays(isoWeekStart(today), -7);

  const perWeek = new Map<number, number>();
  weeks.forEach((w) => perWeek.set(w, (perWeek.get(w) ?? 0) + 1));
  const seenInWeek = new Map<number, number>();

  const days: TrainingDay[] = [];
  const prescriptions: Prescription[] = [];
  const setLogs: SetLog[] = [];
  const phaseCache = new Map<string, Phase>();
  const firstWeekOfTab = new Map<string, number>();

  flat.forEach(({ tab, s }, idx) => {
    const w = weeks[idx];
    const k = seenInWeek.get(w) ?? 0;
    seenInWeek.set(w, k + 1);
    const n = perWeek.get(w)!;
    const offset = Math.min(6, Math.round((k * 7) / Math.max(n, 1)));
    const date = addDays(lastWeekStart, -(totalWeeks - 1 - w) * 7 + offset);
    if (!phaseCache.has(tab.tab)) phaseCache.set(tab.tab, phaseForTab(tab));
    if (!firstWeekOfTab.has(tab.tab)) firstWeekOfTab.set(tab.tab, w);
    const dayId = `day-gl-${String(idx + 1).padStart(3, "0")}`;
    days.push({
      id: dayId,
      studentId,
      coachId,
      date,
      blockName: `舊課表 第 ${tab.segment} 段`,
      phase: phaseCache.get(tab.tab)!,
      weekNo: w - firstWeekOfTab.get(tab.tab)! + 1,
      dayNo: k + 1,
      isD2Day: false,
      earlyStopAcceptedIds: [],
    });
    s.exercises.forEach((ex, order) => {
      const rxId = `rx-${dayId}-${order + 1}`;
      const loads = ex.sets.map((x) => x.loadKg).filter((v): v is number => v !== null && v > 0);
      const rpes = ex.sets.map((x) => x.rpe).filter((v): v is number => v !== null);
      prescriptions.push({
        id: rxId,
        dayId,
        studentId,
        exercise: ex.exercise,
        cue: ["舊課表匯入", ...ex.notes].join("；"),
        order: order + 1,
        isMainLift: mainLiftForName(ex.exercise) !== null,
        defaultSets: ex.sets.length,
        reps: ex.sets[0]?.reps ?? 0,
        loadRangeMinKg: loads.length ? Math.min(...loads) : 0,
        loadRangeMaxKg: loads.length ? Math.max(...loads) : 0,
        maxExtraSets: 0,
        volumeMode: "anchored",
        scheme: ex.scheme,
        targetRpe: rpes.length ? Math.max(...rpes) : 0,
        plannedLoadKg: loads.length ? Math.max(...loads) : 0,
        previousLoadKg: null,
      });
      ex.sets.forEach((set, i) => {
        const notes: string[] = [];
        if (set.loadKg === null) notes.push("未記重量");
        if (set.rpe === null) notes.push("RPE 未記錄");
        setLogs.push({
          id: `set-${rxId}-${i + 1}`,
          prescriptionId: rxId,
          studentId,
          setNo: i + 1,
          isWorkingSet: true,
          loadKg: set.loadKg ?? 0,
          reps: set.reps,
          rpe: set.rpe ?? 0,
          qualityOk: ex.scheme === "3mrs" ? true : null,
          note: notes.join("；"),
          completedAt: `${date}T10:${String(Math.min(59, order * 8 + i)).padStart(2, "0")}:00.000Z`,
        });
      });
    });
  });

  // 初始成績：每項主項在最早出現的那一段裡的最佳 e1RM（推估，非實測）。
  const firstDate = days[0]?.date ?? today;
  const baselines: LiftBaseline[] = [];
  for (const lift of ["squat", "bench", "deadlift"] as MainLift[]) {
    for (const tab of TABS) {
      const values = tab.sessions.flatMap((s) =>
        s.exercises
          .filter((e) => mainLiftForName(e.exercise) === lift)
          .flatMap((e) => e.sets.map((x) => (x.loadKg ? estimateE1rm(x.loadKg, x.reps, x.rpe, e.exercise) : null))),
      ).filter((v): v is number => v !== null);
      if (values.length) {
        baselines.push({
          id: `pr-gl-${lift}`,
          studentId,
          lift,
          kg: round25(Math.max(...values)),
          date: firstDate,
          source: "舊課表首段推估 e1RM",
        });
        break;
      }
    }
  }

  // 體成分紀錄 → 最後一堂的準備度（只有體重／腰圍／睡眠，其餘未記錄為 0）
  const lastDate = days.at(-1)?.date ?? today;
  const readiness: ReadinessEntry[] = BODY.map((b, i) => ({
    id: `rd-gl-${i + 1}`,
    studentId,
    date: lastDate,
    hrvMs: 0,
    restingHrBpm: 0,
    bodyweightKg: b.bodyweightKg ?? 0,
    sleepHours: b.sleepHours ?? 0,
    waistCm: b.waistCm ?? 0,
    gripKg: 0,
    note: `匯入自體成分紀錄（原表日期 ${b.date}）`,
  }));

  // 今日課表：延續最後一堂有重量的課（處方＝上次重量），規則引擎照常運作。
  const todayId = "day-gl-today";
  const lastWithLoads = [...flat].reverse().find(({ s }) =>
    s.exercises.some((e) => mainLiftForName(e.exercise) && e.sets.some((x) => x.loadKg)),
  )!.s;
  const todayRx: Prescription[] = lastWithLoads.exercises
    .filter((e) => e.sets.some((x) => x.loadKg))
    .slice(0, 5)
    .map((e, i) => {
      const loads = e.sets.map((x) => x.loadKg).filter((v): v is number => !!v);
      const top = round25(Math.max(...loads));
      const rpe = Math.max(6, ...e.sets.map((x) => x.rpe ?? 0));
      return {
        id: `rx-gl-today-${i + 1}`,
        dayId: todayId,
        studentId,
        exercise: e.exercise,
        cue: "延續舊課表最後一堂：重量參考上次紀錄，可在區間內自選。",
        order: i + 1,
        isMainLift: mainLiftForName(e.exercise) !== null,
        defaultSets: e.sets.length,
        reps: e.sets[0].reps,
        loadRangeMinKg: round25(Math.min(...loads)),
        loadRangeMaxKg: top,
        maxExtraSets: 0,
        volumeMode: "anchored" as const,
        scheme: e.scheme,
        targetRpe: Math.min(9, rpe),
        plannedLoadKg: top,
        previousLoadKg: top,
      };
    });
  const todayDay: TrainingDay = {
    id: todayId,
    studentId,
    coachId,
    date: today,
    blockName: "延續舊課表",
    phase: "base_strength",
    weekNo: 1,
    dayNo: 1,
    isD2Day: false,
    earlyStopAcceptedIds: [],
  };

  const bw = BODY.find((b) => b.bodyweightKg)?.bodyweightKg ?? 88;
  const student: Student = {
    id: studentId,
    name: "冠霖",
    coachId,
    trainingAgeMonths: Math.max(12, Math.round(totalWeeks / 4.3)),
    bodyweightKgBaseline: bw,
    progressionRule: "B",
    active: true,
    historyNote: GUANLIN_HISTORY_NOTE,
  };

  return {
    student,
    // 今日課表排第一（buildStudentToday 取第一個 day）；歷史新的在前
    days: [todayDay, ...days.reverse()],
    prescriptions: [...todayRx, ...prescriptions],
    setLogs,
    readiness,
    baselines,
  };
}

export function guanlinUser(email: string, password: string): User {
  return {
    id: "user-guanlin",
    email,
    password,
    role: "student",
    name: "冠霖",
    studentId: GUANLIN_STUDENT_ID,
    coachId: null,
  };
}
