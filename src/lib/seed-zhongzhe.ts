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
  VolumeMode,
} from "@/lib/domain";
import { assignWeeks } from "@/lib/imports/sheet-log-parser";
import { mainLiftForName, type ParsedSession } from "@/lib/imports/zhongzhe-parser";
import { estimateE1rm } from "@/lib/progress/analytics";
import history from "../../data/imports/zhongzhe-history.json";

/**
 * 仲哲：由 Google 試算表「仲哲」匯入的真實課表（凍結在 data/imports/zhongzhe-history.json）。
 * 訓練日期依分頁／週次順序推估；身體紀錄使用表內月日。
 */
export const ZHONGZHE_STUDENT_ID = "stu-zhongzhe";
export const ZHONGZHE_HISTORY_NOTE = "訓練日期依匯入順序推估（原試算表幾乎無日期）；身體數據取自「身體紀錄」";

type Tab = {
  tab: string;
  phase: Phase;
  segment: number;
  format: string;
  sessions: ParsedSession[];
};

const TABS = (history as unknown as { tabs: Tab[] }).tabs;
const BODY = (
  history as unknown as {
    bodyComposition: {
      date: string;
      restingHrBpm: number | null;
      sleepHours: number | null;
      bodyweightKg: number | null;
      feel: string;
      sheetDate: string;
    }[];
  }
).bodyComposition;
const META = (
  history as unknown as {
    metaComposition: {
      date: string;
      bodyweightKg: number | null;
      waistCm: number | null;
      sleepHours: number | null;
      restingHrBpm: number | null;
      hrvMs: number | null;
      sheetDate: string;
    }[];
  }
).metaComposition;

function round25(v: number) {
  return Math.round(v / 2.5) * 2.5;
}

function volumeModeOf(notes: string[], setCount: number, scheme: string): VolumeMode {
  if (scheme === "3mrs") return "anchored";
  if (notes.some((n) => /volumeMode:capacity|容量|總目標/.test(n))) return "capacity";
  if (setCount >= 5) return "capacity";
  return "anchored";
}

export function buildZhongzhe({ today, coachId }: { today: string; coachId: string }) {
  const studentId = ZHONGZHE_STUDENT_ID;
  const flat = TABS.flatMap((t) => t.sessions.map((s) => ({ tab: t, s })));
  const weeks = assignWeeks(flat.map((x) => x.s));
  const totalWeeks = (weeks.at(-1) ?? 0) + 1;
  const lastWeekStart = addDays(isoWeekStart(today), -7);

  const perWeek = new Map<number, number>();
  weeks.forEach((w) => perWeek.set(w, (perWeek.get(w) ?? 0) + 1));
  const seenInWeek = new Map<number, number>();
  const firstWeekOfTab = new Map<string, number>();

  const days: TrainingDay[] = [];
  const prescriptions: Prescription[] = [];
  const setLogs: SetLog[] = [];

  flat.forEach(({ tab, s }, idx) => {
    const w = weeks[idx];
    const k = seenInWeek.get(w) ?? 0;
    seenInWeek.set(w, k + 1);
    const n = perWeek.get(w)!;
    const offset = Math.min(6, Math.round((k * 7) / Math.max(n, 1)));
    const date = addDays(lastWeekStart, -(totalWeeks - 1 - w) * 7 + offset);
    if (!firstWeekOfTab.has(tab.tab)) firstWeekOfTab.set(tab.tab, w);
    const dayId = `day-zz-${String(idx + 1).padStart(3, "0")}`;
    const dayNo = Number(s.dayLabel.replace(/\D/g, "")) || k + 1;
    days.push({
      id: dayId,
      studentId,
      coachId,
      date,
      blockName: tab.tab,
      phase: tab.phase,
      weekNo: w - firstWeekOfTab.get(tab.tab)! + 1,
      dayNo,
      isD2Day: dayNo === 2,
      earlyStopAcceptedIds: [],
    });
    s.exercises.forEach((ex, order) => {
      const rxId = `rx-${dayId}-${order + 1}`;
      const loads = ex.sets.map((x) => x.loadKg).filter((v): v is number => v !== null && v > 0);
      const rpes = ex.sets.map((x) => x.rpe).filter((v): v is number => v !== null);
      const mode = volumeModeOf(ex.notes, ex.sets.length, ex.scheme);
      prescriptions.push({
        id: rxId,
        dayId,
        studentId,
        exercise: ex.exercise,
        cue: ["試算表匯入", ...ex.notes.filter((n) => !n.startsWith("volumeMode:"))].join("；"),
        order: order + 1,
        isMainLift: mainLiftForName(ex.exercise) !== null,
        defaultSets: ex.sets.length,
        reps: ex.sets[0]?.reps ?? 0,
        loadRangeMinKg: loads.length ? Math.min(...loads) : 0,
        loadRangeMaxKg: loads.length ? Math.max(...loads) : 0,
        maxExtraSets: mode === "capacity" ? 2 : 0,
        volumeMode: mode,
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

  const firstDate = days[0]?.date ?? today;
  const baselines: LiftBaseline[] = [];
  for (const lift of ["squat", "bench", "deadlift"] as MainLift[]) {
    for (const tab of TABS) {
      const values = tab.sessions
        .flatMap((s) =>
          s.exercises
            .filter((e) => mainLiftForName(e.exercise) === lift)
            .flatMap((e) => e.sets.map((x) => (x.loadKg ? estimateE1rm(x.loadKg, x.reps, x.rpe, e.exercise) : null))),
        )
        .filter((v): v is number => v !== null);
      if (values.length) {
        baselines.push({
          id: `pr-zz-${lift}`,
          studentId,
          lift,
          kg: round25(Math.max(...values.slice(0, Math.min(values.length, 12)))),
          date: firstDate,
          source: "試算表首段推估 e1RM",
        });
        break;
      }
    }
  }

  // readiness：meta 優先（有 HRV），再補身體紀錄
  const readinessMap = new Map<string, ReadinessEntry>();
  for (const b of BODY) {
    if (!b.date) continue;
    readinessMap.set(b.date, {
      id: `rd-zz-${b.date}`,
      studentId,
      date: b.date,
      hrvMs: 0,
      restingHrBpm: b.restingHrBpm ?? 0,
      bodyweightKg: b.bodyweightKg ?? 0,
      sleepHours: b.sleepHours ?? 0,
      waistCm: 0,
      gripKg: 0,
      note: `身體紀錄 ${b.sheetDate}${b.feel ? `・${b.feel}` : ""}`,
    });
  }
  for (const m of META) {
    const prev = readinessMap.get(m.date);
    readinessMap.set(m.date, {
      id: `rd-zz-meta-${m.date}`,
      studentId,
      date: m.date,
      hrvMs: m.hrvMs ?? prev?.hrvMs ?? 0,
      restingHrBpm: m.restingHrBpm ?? prev?.restingHrBpm ?? 0,
      bodyweightKg: m.bodyweightKg ?? prev?.bodyweightKg ?? 0,
      sleepHours: m.sleepHours ?? prev?.sleepHours ?? 0,
      waistCm: m.waistCm ?? prev?.waistCm ?? 0,
      gripKg: 0,
      note: `身體紀錄meta ${m.sheetDate}`,
    });
  }
  const readiness = [...readinessMap.values()].sort((a, b) => a.date.localeCompare(b.date));

  // 今日課表：延續最近「正式訓練」分頁（跳過傷後／無痛的工作表9）
  const todayId = "day-zz-today";
  const PREFERRED_TODAY = new Set(["全民運", "基礎力量穩態", "工作表8", "綜合力量補全", "高容量耐受"]);
  const lastWithLoadsEntry =
    [...flat]
      .reverse()
      .find(
        ({ tab, s }) =>
          PREFERRED_TODAY.has(tab.tab) &&
          s.exercises.some((e) => mainLiftForName(e.exercise) && e.sets.some((x) => x.loadKg)),
      ) ??
    [...flat]
      .reverse()
      .find(({ s }) => s.exercises.some((e) => mainLiftForName(e.exercise) && e.sets.some((x) => x.loadKg))) ??
    flat.at(-1)!;
  const lastWithLoads = lastWithLoadsEntry.s;
  const lastTab = lastWithLoadsEntry.tab;
  const todayRx: Prescription[] = lastWithLoads.exercises
    .filter((e) => e.sets.some((x) => x.loadKg) || mainLiftForName(e.exercise))
    .slice(0, 6)
    .map((e, i) => {
      const loads = e.sets.map((x) => x.loadKg).filter((v): v is number => !!v);
      const top = loads.length ? round25(Math.max(...loads)) : 0;
      const lo = loads.length ? round25(Math.min(...loads)) : 0;
      const rpe = Math.max(6, ...e.sets.map((x) => x.rpe ?? 0));
      const mode = volumeModeOf(e.notes, e.sets.length, e.scheme);
      return {
        id: `rx-zz-today-${i + 1}`,
        dayId: todayId,
        studentId,
        exercise: e.exercise,
        cue: "延續試算表最近一堂：重量參考上次紀錄，可在區間內自選。",
        order: i + 1,
        isMainLift: mainLiftForName(e.exercise) !== null,
        defaultSets: Math.max(1, e.sets.length),
        reps: e.sets[0]?.reps ?? 5,
        loadRangeMinKg: lo,
        loadRangeMaxKg: top || lo,
        maxExtraSets: mode === "capacity" ? 2 : 0,
        volumeMode: mode,
        scheme: e.scheme,
        targetRpe: Math.min(9, rpe || 7),
        plannedLoadKg: top || lo,
        previousLoadKg: top || null,
      };
    });

  const todayDay: TrainingDay = {
    id: todayId,
    studentId,
    coachId,
    date: today,
    blockName: lastTab?.tab ?? "基礎力量穩態",
    phase: lastTab?.phase ?? "base_strength",
    weekNo: 1,
    dayNo: 1,
    isD2Day: false,
    earlyStopAcceptedIds: [],
  };

  const bw =
    META.find((b) => b.bodyweightKg)?.bodyweightKg ??
    [...BODY].reverse().find((b) => b.bodyweightKg)?.bodyweightKg ??
    87;

  const student: Student = {
    id: studentId,
    name: "仲哲",
    coachId,
    trainingAgeMonths: Math.max(18, Math.round(totalWeeks / 4.3)),
    bodyweightKgBaseline: bw,
    progressionRule: "B",
    active: true,
    historyNote: ZHONGZHE_HISTORY_NOTE,
  };

  return {
    student,
    days: [todayDay, ...days.reverse()],
    prescriptions: [...todayRx, ...prescriptions],
    setLogs,
    readiness,
    baselines,
  };
}
