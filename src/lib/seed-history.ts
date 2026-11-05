import { addDays } from "@/lib/date-utils";
import type {
  LiftBaseline,
  Phase,
  Prescription,
  ReadinessEntry,
  SetLog,
  TrainingDay,
} from "@/lib/domain";

/**
 * 示範歷史：仲哲在今日（基礎力量穩態 W2 D2）之前的 12 週紀錄。
 * 高容量耐受 6 週 → 綜合力量補全 4 週 → 基礎力量穩態 W1、W2 D1。
 * 全部是確定性資料（無亂數），每次重置結果相同。
 */
const BLOCK = "REALM BREAKER 第 1 區塊";
const WEEKS = 12;

type PhaseWeek = { phase: Phase; weekNo: number };

function phaseOf(index: number): PhaseWeek {
  if (index < 6) return { phase: "high_volume", weekNo: index + 1 };
  if (index < 10) return { phase: "strength_completion", weekNo: index - 5 };
  return { phase: "base_strength", weekNo: index - 9 };
}

const SCHEME: Record<Phase, { reps: number; sets: number; rpe: number }> = {
  gpp_bridge: { reps: 10, sets: 3, rpe: 6 },
  high_volume: { reps: 8, sets: 5, rpe: 7 },
  strength_completion: { reps: 5, sets: 5, rpe: 8 },
  base_strength: { reps: 5, sets: 4, rpe: 8 },
  peak: { reps: 2, sets: 3, rpe: 8.5 },
};

/** 每週目標 e1RM（kg）。基礎力量穩態仍緩慢上升。 */
const E1RM_PATH = {
  squat: [126, 127.5, 128, 129.5, 130, 130.5, 132, 133.5, 134, 135.5, 136.5, 137.5],
  bench: [86, 86.5, 87.5, 88, 88, 89, 90, 91, 92, 92.5, 93.5, 94],
  deadlift: [165, 166, 167.5, 168, 170, 170.5, 172.5, 174, 175, 176, 178, 178],
};

function round25(value: number) {
  return Math.round(value / 2.5) * 2.5;
}

/** 由 e1RM 反推該 reps @RPE 的重量（與 analytics 的 Epley+RIR 一致）。 */
function loadFor(e1rm: number, reps: number, rpe: number) {
  return round25(e1rm / (1 + (reps + (10 - rpe)) / 30));
}

export function buildSeedHistory({
  today,
  studentId,
  coachId,
}: {
  today: string;
  studentId: string;
  coachId: string;
}) {
  const days: TrainingDay[] = [];
  const prescriptions: Prescription[] = [];
  const setLogs: SetLog[] = [];
  const readiness: ReadinessEntry[] = [];

  // 今日是 W2 D2；W2 D1 在兩天前。往回推 12 週。
  const lastD1 = addDays(today, -2);

  for (let w = 0; w < WEEKS; w += 1) {
    const { phase, weekNo } = phaseOf(w);
    const scheme = SCHEME[phase];
    const weekStart = addDays(lastD1, -(WEEKS - 1 - w) * 7);
    const sessions: {
      dayNo: number;
      offset: number;
      lifts: { exercise: string; e1rm: number; main: boolean; reps: number; sets: number; rpe: number; scale: number }[];
    }[] = [
      {
        dayNo: 1,
        offset: 0,
        lifts: [
          { exercise: "背蹲", e1rm: E1RM_PATH.squat[w], main: true, ...scheme, scale: 1 },
          { exercise: "槓鈴臥推", e1rm: E1RM_PATH.bench[w], main: true, ...scheme, rpe: scheme.rpe - 1, scale: 1 },
        ],
      },
      {
        dayNo: 2,
        offset: 2,
        lifts: [
          { exercise: "槓鈴臥推", e1rm: E1RM_PATH.bench[w], main: true, ...scheme, scale: 1 },
          { exercise: "背蹲", e1rm: E1RM_PATH.squat[w], main: true, ...scheme, rpe: scheme.rpe - 1, scale: 1 },
          { exercise: "羅馬尼亞硬舉", e1rm: 125 + w, main: false, reps: 8, sets: 3, rpe: 7, scale: 1 },
        ],
      },
      {
        dayNo: 3,
        offset: 4,
        lifts: [
          { exercise: "硬舉", e1rm: E1RM_PATH.deadlift[w], main: true, ...scheme, sets: scheme.sets - 1, scale: 1 },
          { exercise: "槓鈴臥推", e1rm: E1RM_PATH.bench[w], main: true, reps: 8, sets: 3, rpe: 7, scale: 1 },
          { exercise: "啞鈴分腿蹲", e1rm: 0, main: false, reps: 10, sets: 3, rpe: 8, scale: 1 },
        ],
      },
    ];

    for (const session of sessions) {
      const date = addDays(weekStart, session.offset);
      if (date >= today) continue; // 今日（W2 D2）本身由 seed 主課表提供
      const dayId = `day-h${w + 1}-d${session.dayNo}`;
      days.push({
        id: dayId,
        studentId,
        coachId,
        date,
        blockName: BLOCK,
        phase,
        weekNo,
        dayNo: session.dayNo,
        isD2Day: session.dayNo === 2,
        earlyStopAcceptedIds: [],
      });
      session.lifts.forEach((lift, order) => {
        const rxId = `rx-${dayId}-${order + 1}`;
        const load =
          lift.exercise === "啞鈴分腿蹲"
            ? 16 + Math.min(8, Math.floor(w / 2) * 2)
            : loadFor(lift.e1rm, lift.reps, lift.rpe);
        prescriptions.push({
          id: rxId,
          dayId,
          studentId,
          exercise: lift.exercise,
          cue: "歷史紀錄",
          order: order + 1,
          isMainLift: lift.main,
          defaultSets: lift.sets,
          reps: lift.reps,
          loadRangeMinKg: round25(load * 0.95),
          loadRangeMaxKg: round25(load * 1.05),
          maxExtraSets: 0,
          volumeMode: "anchored",
          scheme: lift.exercise === "啞鈴分腿蹲" ? "3mrs" : "standard",
          targetRpe: lift.rpe,
          plannedLoadKg: load,
          previousLoadKg: null,
        });
        for (let s = 1; s <= lift.sets; s += 1) {
          // 最後一組 RPE 略爬升，貼近真實紀錄
          const rpe = Math.min(10, lift.rpe - 0.5 + (s === lift.sets ? 1 : (s - 1) * 0.25));
          setLogs.push({
            id: `set-${rxId}-${s}`,
            prescriptionId: rxId,
            studentId,
            setNo: s,
            isWorkingSet: true,
            loadKg: load,
            reps: lift.reps,
            rpe: Math.round(rpe * 2) / 2,
            qualityOk: lift.exercise === "啞鈴分腿蹲" ? true : null,
            note: "",
            completedAt: `${date}T10:${String(10 + order * 12 + s).padStart(2, "0")}:00.000Z`,
          });
        }
      });
      const wave = Math.sin((w * 3 + session.dayNo) * 1.3);
      readiness.push({
        id: `rd-${dayId}`,
        studentId,
        date,
        hrvMs: Math.round(60 + wave * 6),
        restingHrBpm: Math.round(56 - wave * 3),
        bodyweightKg: Math.round((77.2 + w * 0.07 + wave * 0.3) * 10) / 10,
        sleepHours: Math.round((7.2 + wave * 0.6) * 4) / 4,
        waistCm: Math.round((82 + wave * 0.5) * 2) / 2,
        gripKg: Math.round((47 + w * 0.15 + wave) * 2) / 2,
        note: "",
      });
    }
  }

  const baselineDate = addDays(lastD1, -WEEKS * 7);
  const baselines: LiftBaseline[] = [
    { id: "pr-squat", studentId, lift: "squat", kg: 125, date: baselineDate, source: "入隊測試" },
    { id: "pr-bench", studentId, lift: "bench", kg: 85, date: baselineDate, source: "入隊測試" },
    { id: "pr-deadlift", studentId, lift: "deadlift", kg: 162.5, date: baselineDate, source: "入隊測試" },
  ];

  // 新的在前，方便閱讀 db.json
  days.reverse();
  return { days, prescriptions, setLogs, readiness, baselines };
}
