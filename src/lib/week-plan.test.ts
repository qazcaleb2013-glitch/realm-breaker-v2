import { describe, expect, it } from "vitest";
import type { Database } from "@/lib/domain";
import { applyWeekSchedule } from "@/lib/week-schedule";
import { checkWeekPlan, loadWeekPlan, planKeyFor, readWeekPlan, type WeekPlan } from "@/lib/week-plan";

function db(): Database {
  return {
    users: [],
    students: [{ id: "s1", name: "小呂", coachId: "c1", trainingAgeMonths: 12, bodyweightKgBaseline: 80, progressionRule: "B", active: true }],
    coaches: [{ id: "c1", name: "King" }],
    days: [],
    prescriptions: [],
    setLogs: [],
    readiness: [],
    decisions: [],
    notifications: [],
  };
}

const PLAN: WeekPlan = {
  weekNo: 6,
  days: [
    {
      dayNo: 1,
      title: "深蹲日",
      exercises: [
        { name: "低槓深蹲", sets: "4", reps: "5", rpe: "7", load: "180-190", note: "頂組後降重" },
        { name: "腿推", sets: "3-4", reps: "10", rpe: "7", load: "", note: "" },
      ],
    },
    {
      dayNo: 3,
      title: "",
      exercises: [
        { name: "賽推", sets: "3", reps: "5", rpe: "8.5", load: "100", note: "" },
        { name: "負重平板撐", sets: "3", reps: "40秒", rpe: "7", load: "", note: "" },
      ],
    },
  ],
};

describe("教練課表頁", () => {
  it("存進去再讀出來內容不變，日期依週起始日排", () => {
    const d = db();
    const checked = checkWeekPlan(PLAN);
    expect(checked.errors).toEqual([]);
    applyWeekSchedule(d, "s1", checked.sessions, { weekStart: "2026-11-30", today: "2026-12-02" });
    expect(d.days.map((day) => day.date).sort()).toEqual(["2026-11-30", "2026-12-02"]);
    const loaded = loadWeekPlan(d, "s1", "2026-11-30");
    expect(loaded.exists).toBe(true);
    expect(loaded.plan).toEqual(PLAN);
  });

  it("沒有課的週給一個空白天，週次接在上一次後面", () => {
    const d = db();
    applyWeekSchedule(d, "s1", checkWeekPlan(PLAN).sessions, { weekStart: "2026-11-30", today: "2026-12-02" });
    const next = loadWeekPlan(d, "s1", "2026-12-07");
    expect(next.exists).toBe(false);
    expect(next.plan.weekNo).toBe(7);
    expect(next.plan.days).toHaveLength(1);
  });

  it("缺欄位、RPE 不是數字、天數重複都擋下來", () => {
    const bad: WeekPlan = {
      weekNo: 1,
      days: [
        { dayNo: 1, title: "", exercises: [{ name: "深蹲", sets: "", reps: "5", rpe: "高", load: "", note: "" }] },
        { dayNo: 1, title: "", exercises: [{ name: "", sets: "3", reps: "5", rpe: "", load: "", note: "" }] },
      ],
    };
    const errors = checkWeekPlan(bad).errors.join("\n");
    expect(errors).toContain("請填組數");
    expect(errors).toContain("目標RPE 請填數字");
    expect(errors).toContain("第 1 天重複");
    expect(errors).toContain("請填動作名稱");
  });

  it("次數寫成無法解析的文字會被擋，不會默默略過", () => {
    const plan: WeekPlan = { weekNo: 1, days: [{ dayNo: 1, title: "", exercises: [{ name: "深蹲", sets: "3", reps: "看狀況", rpe: "7", load: "", note: "" }] }] };
    expect(checkWeekPlan(plan).errors.join("")).toContain("看狀況");
  });

  it("完全空白的動作列忽略；一天全空就提醒", () => {
    const plan: WeekPlan = { weekNo: 1, days: [{ dayNo: 2, title: "", exercises: [{ name: "", sets: "", reps: "", rpe: "", load: "", note: "" }] }] };
    expect(checkWeekPlan(plan).errors).toEqual(["第 2 天沒有動作，請新增動作或刪掉這一天。"]);
  });

  it("API 輸入：週次與天數超出範圍直接拒絕", () => {
    expect(() => readWeekPlan({ weekNo: 0, days: [] })).toThrow("週次");
    expect(() => readWeekPlan({ weekNo: 1, days: [{ dayNo: 8, exercises: [] }] })).toThrow("1 到 7");
  });

  it("不同週都是第 1 週也不會互相覆蓋（回歸：舊版會把別週的課搬走）", () => {
    const d = db();
    const save = (weekStart: string) =>
      applyWeekSchedule(d, "s1", checkWeekPlan({ ...PLAN, weekNo: 1 }).sessions, {
        weekStart,
        today: "2026-12-02",
        keyFor: planKeyFor(d, "s1", weekStart),
      });
    save("2026-11-30");
    save("2026-11-23");
    expect(loadWeekPlan(d, "s1", "2026-11-30").exists).toBe(true);
    expect(loadWeekPlan(d, "s1", "2026-11-23").exists).toBe(true);
    expect(d.days).toHaveLength(4);
  });

  it("重新存同一週會沿用原本的識別碼，學員已記的組數仍對得上", () => {
    const d = db();
    // 先用試算表的方式匯入（wNdN 識別碼），學員記一組
    applyWeekSchedule(d, "s1", checkWeekPlan(PLAN).sessions, { weekStart: "2026-11-30", today: "2026-12-02" });
    const rx = d.prescriptions.find((item) => item.exercise === "低槓深蹲")!;
    d.setLogs.push({ id: "log1", prescriptionId: rx.id, studentId: "s1", setNo: 1, isWorkingSet: true, loadKg: 180, reps: 5, rpe: 7, qualityOk: null, note: "", completedAt: "2026-11-30T01:00:00Z" });
    // 再從網站課表頁存檔（改了重量）
    const edited: WeekPlan = { ...PLAN, days: PLAN.days.map((day) => (day.dayNo === 1 ? { ...day, exercises: [{ ...day.exercises[0], load: "185" }, day.exercises[1]] } : day)) };
    applyWeekSchedule(d, "s1", checkWeekPlan(edited).sessions, { weekStart: "2026-11-30", today: "2026-12-02", keyFor: planKeyFor(d, "s1", "2026-11-30") });
    expect(d.prescriptions.some((item) => item.id === rx.id && item.loadRangeMaxKg === 185)).toBe(true);
    expect(loadWeekPlan(d, "s1", "2026-11-30").logged[1]).toBe(1);
  });
});
