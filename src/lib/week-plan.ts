/**
 * 教練端「課表」頁：網站上直接編排某位學員某一週的課。
 *
 * 輸入的每一格都是標準格式的欄位（動作、組數、次數、目標RPE、建議重量、備註），
 * 存檔時先排成標準格式的列，再交給「本週」同一套解析器與寫入流程，
 * 所以網站輸入與試算表匯入的規則完全一致。純函式，不碰儲存。
 */
import { cycleForWeek, type CycleInfo } from "@/lib/cycles";
import { addDays } from "@/lib/date-utils";
import type { Database, Prescription } from "@/lib/domain";
import { parseWeekSchedule, type WeekSession } from "@/lib/imports/week-tab-parser";
import { CANONICAL_HEADER, stripAutoCue } from "@/lib/schedule-format";

export interface PlanExercise {
  name: string;
  sets: string;
  reps: string;
  rpe: string;
  load: string;
  note: string;
}

export interface PlanDay {
  dayNo: number;
  title: string;
  exercises: PlanExercise[];
}

export interface WeekPlan {
  weekNo: number;
  days: PlanDay[];
}

export const PLAN_LIMITS = { days: 7, exercises: 20, text: 80, note: 200 } as const;

export function emptyExercise(): PlanExercise {
  return { name: "", sets: "", reps: "", rpe: "", load: "", note: "" };
}

function clean(value: unknown, max: number): string {
  return typeof value === "string" ? value.replace(/[\r\n]+/g, " ").trim().slice(0, max) : "";
}

/** 從 API 收到的 JSON 整理成 WeekPlan。格式不對直接丟錯。 */
export function readWeekPlan(raw: unknown): WeekPlan {
  const body = raw as { weekNo?: unknown; days?: unknown } | null;
  const weekNo = Number(body?.weekNo);
  if (!Number.isInteger(weekNo) || weekNo < 1 || weekNo > 52) throw new Error("週次請填 1 到 52 的整數");
  if (!Array.isArray(body?.days)) throw new Error("課表格式不正確");
  if (body.days.length > PLAN_LIMITS.days) throw new Error(`一週最多 ${PLAN_LIMITS.days} 堂`);
  const days = body.days.map((item): PlanDay => {
    const day = item as { dayNo?: unknown; title?: unknown; exercises?: unknown };
    const dayNo = Number(day?.dayNo);
    if (!Number.isInteger(dayNo) || dayNo < 1 || dayNo > 7) throw new Error("第幾天請填 1 到 7");
    const list = Array.isArray(day.exercises) ? day.exercises : [];
    if (list.length > PLAN_LIMITS.exercises) throw new Error(`一堂最多 ${PLAN_LIMITS.exercises} 個動作`);
    return {
      dayNo,
      title: clean(day.title, PLAN_LIMITS.text),
      exercises: list.map((entry) => {
        const ex = entry as Record<string, unknown>;
        return {
          name: clean(ex?.name, PLAN_LIMITS.text),
          sets: clean(ex?.sets, 20),
          reps: clean(ex?.reps, 20),
          rpe: clean(ex?.rpe, 10),
          load: clean(ex?.load, 30),
          note: clean(ex?.note, PLAN_LIMITS.note),
        };
      }),
    };
  });
  return { weekNo, days };
}

/** 排成標準格式的列（跟試算表「本週」一模一樣）。 */
export function planToRows(plan: WeekPlan): string[][] {
  const rows: string[][] = [[`WEEK ${plan.weekNo}`]];
  for (const day of [...plan.days].sort((a, b) => a.dayNo - b.dayNo)) {
    rows.push([`DAY ${day.dayNo}${day.title ? `　${day.title}` : ""}`]);
    rows.push([...CANONICAL_HEADER]);
    for (const ex of day.exercises) rows.push(["", ex.name, ex.sets, ex.reps, ex.rpe, ex.load, "", ex.note]);
    rows.push([]);
  }
  return rows;
}

export interface PlanCheck {
  sessions: WeekSession[];
  /** 擋下存檔的問題（一條一條給教練看） */
  errors: string[];
}

/** 檢查並轉成可寫入的課。完全空白的動作列直接忽略。 */
export function checkWeekPlan(plan: WeekPlan): PlanCheck {
  const errors: string[] = [];
  const seen = new Set<number>();
  const trimmed: WeekPlan = { weekNo: plan.weekNo, days: [] };
  for (const day of plan.days) {
    if (seen.has(day.dayNo)) errors.push(`第 ${day.dayNo} 天重複了。`);
    seen.add(day.dayNo);
    const exercises = day.exercises.filter((ex) => Object.values(ex).some((value) => value.trim()));
    exercises.forEach((ex, index) => {
      const where = `第 ${day.dayNo} 天第 ${index + 1} 個動作`;
      if (!ex.name) errors.push(`${where}：請填動作名稱。`);
      if (!ex.sets) errors.push(`${where}（${ex.name || "未命名"}）：請填組數。`);
      if (!ex.reps) errors.push(`${where}（${ex.name || "未命名"}）：請填次數。`);
      if (ex.rpe && !/^\d+(\.\d+)?$/.test(ex.rpe)) errors.push(`${where}（${ex.name}）：目標RPE 請填數字，例如 7 或 8.5。`);
    });
    if (exercises.length === 0) errors.push(`第 ${day.dayNo} 天沒有動作，請新增動作或刪掉這一天。`);
    trimmed.days.push({ ...day, exercises });
  }
  if (plan.days.length === 0) errors.push("至少要有一天。");
  if (errors.length) return { sessions: [], errors };

  const parsed = parseWeekSchedule(planToRows(trimmed));
  for (const note of parsed.notes) {
    if (note.includes("略過") || note.includes("無法解析")) errors.push(note);
  }
  return { sessions: errors.length ? [] : parsed.sessions, errors };
}

function setsText(rx: Prescription): string {
  if (rx.scheme === "3mrs") return "3MRS";
  return rx.maxExtraSets > 0 ? `${rx.defaultSets}-${rx.defaultSets + rx.maxExtraSets}` : String(rx.defaultSets);
}

function repsText(rx: Prescription): string {
  const timed = rx.cue.match(/(?:^|；)每組 ([^；]+)/);
  return timed ? timed[1].trim() : String(rx.reps);
}

function loadText(rx: Prescription): string {
  if (!(rx.loadRangeMaxKg > 0)) return "";
  return rx.loadRangeMinKg === rx.loadRangeMaxKg ? String(rx.loadRangeMaxKg) : `${rx.loadRangeMinKg}-${rx.loadRangeMaxKg}`;
}

/**
 * 網站課表頁存檔用的每堂識別碼：這一週已經有同一天的課就沿用它的識別碼（學員已記的組數不會脫鉤），
 * 否則用「週一日期＋第幾天」，不同週絕不會撞號。
 */
export function planKeyFor(db: Database, studentId: string, weekStart: string): (session: WeekSession) => string {
  const weekEnd = addDays(weekStart, 6);
  const existing = new Map<number, string>();
  for (const day of db.days) {
    if (day.studentId === studentId && day.sheetKey && day.date >= weekStart && day.date <= weekEnd) existing.set(day.dayNo, day.sheetKey);
  }
  const compact = weekStart.replace(/-/g, "");
  return (session) => existing.get(session.dayNo) ?? `p${compact}d${session.dayNo}`;
}

export interface LoadedWeekPlan {
  weekStart: string;
  plan: WeekPlan;
  /** 這一週有沒有已經排好的課 */
  exists: boolean;
  /** 每一天學員已經記了幾組（改課表前提醒教練） */
  logged: Record<number, number>;
  /** 這一週所屬的訓練週期（沒有設定就是 null） */
  cycle: CycleInfo | null;
}

/**
 * 讀回某位學員某一週已排的課（只讀網站／試算表排進來的課，也就是之後存檔會被替換的那些）。
 * 沒有課時回傳空白一週，週次接在上一次排的週次後面。
 */
export function loadWeekPlan(db: Database, studentId: string, weekStart: string): LoadedWeekPlan {
  const weekEnd = addDays(weekStart, 6);
  const days = db.days
    .filter((day) => day.studentId === studentId && day.sheetKey && day.date >= weekStart && day.date <= weekEnd)
    .sort((a, b) => a.dayNo - b.dayNo);
  const logged: Record<number, number> = {};
  const cycle = cycleForWeek(db, studentId, weekStart);
  if (days.length === 0) {
    const last = db.days
      .filter((day) => day.studentId === studentId && day.sheetKey && day.date < weekStart)
      .sort((a, b) => b.date.localeCompare(a.date))[0];
    return {
      weekStart,
      plan: {
        weekNo: cycle ? Math.min(52, cycle.weekInCycle) : last ? Math.min(52, last.weekNo + 1) : 1,
        days: [{ dayNo: 1, title: "", exercises: [emptyExercise()] }],
      },
      exists: false,
      logged,
      cycle,
    };
  }
  const plan: WeekPlan = {
    weekNo: days[0].weekNo,
    days: days.map((day) => {
      const rxs = db.prescriptions.filter((rx) => rx.dayId === day.id).sort((a, b) => a.order - b.order);
      const rxIds = new Set(rxs.map((rx) => rx.id));
      logged[day.dayNo] = db.setLogs.filter((set) => rxIds.has(set.prescriptionId)).length;
      const prefix = `本週 · 第${day.weekNo}週 第${day.dayNo}天`;
      const title = day.blockName.startsWith(prefix) ? day.blockName.slice(prefix.length).trim() : "";
      return {
        dayNo: day.dayNo,
        title,
        exercises: rxs.map((rx) => ({
          name: rx.exercise,
          sets: setsText(rx),
          reps: repsText(rx),
          rpe: String(rx.targetRpe),
          load: loadText(rx),
          note: stripAutoCue(rx.cue),
        })),
      };
    }),
  };
  return { weekStart, plan, exists: true, logged, cycle };
}
