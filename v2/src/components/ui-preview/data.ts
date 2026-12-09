/** 介面方向預覽用的「範例資料」（假資料，只為了看版面，不是任何學員的真實紀錄）。 */

export const STUDENT = { name: "陳柏宇", cycle: "備賽週期", week: 3, totalWeeks: 12, day: 2, dayTitle: "下肢強度日" };

export const READINESS = [
  { k: "睡眠", v: "7.2", u: "小時", tone: "ok" },
  { k: "壓力", v: "2", u: "/5", tone: "ok" },
  { k: "心情", v: "4", u: "/5", tone: "ok" },
  { k: "痠痛", v: "3", u: "/5", tone: "warn" },
  { k: "體重", v: "82.4", u: "kg", tone: "mid" },
  { k: "靜態HR", v: "54", u: "bpm", tone: "mid" },
] as const;

export type Ex = { name: string; tag: "主項" | "輔助"; rx: string; done: number; total: number; state: "done" | "now" | "todo" };
export const TODAY: Ex[] = [
  { name: "深蹲", tag: "主項", rx: "Top 1×3 @RPE 8 · 回拉 3×4", done: 3, total: 4, state: "now" },
  { name: "臥推", tag: "主項", rx: "4×5 @RPE 7 · 105 kg", done: 0, total: 4, state: "todo" },
  { name: "羅馬尼亞硬舉", tag: "輔助", rx: "3×8 @RIR 2 · 120 kg", done: 0, total: 3, state: "todo" },
  { name: "啞鈴划船", tag: "輔助", rx: "3×10 · 休息 90 秒", done: 0, total: 3, state: "todo" },
];
export const SETS_DONE = TODAY.reduce((a, e) => a + e.done, 0);
export const SETS_TOTAL = TODAY.reduce((a, e) => a + e.total, 0);

export type SetRow = { label: string; kg: number; reps: number; rpe?: number; kind: "熱" | "Top" | "回拉"; state: "done" | "now" | "todo" };
export const SQUAT_SETS: SetRow[] = [
  { label: "熱", kg: 100, reps: 3, kind: "熱", state: "done" },
  { label: "熱", kg: 140, reps: 2, kind: "熱", state: "done" },
  { label: "Top", kg: 182.5, reps: 3, rpe: 8, kind: "Top", state: "done" },
  { label: "1", kg: 160, reps: 4, rpe: 7.5, kind: "回拉", state: "done" },
  { label: "2", kg: 160, reps: 4, kind: "回拉", state: "now" },
  { label: "3", kg: 160, reps: 4, kind: "回拉", state: "todo" },
];
export const CURRENT = { exercise: "深蹲", setName: "回拉 第 2 組", kg: 160, reps: 4, targetRpe: 7.5, rest: "02:14", last: "上次：157.5 kg × 4 @7.5" };
export const RPE_CHOICES = [6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10];

export const E1RM = {
  深蹲: [190, 192, 195, 194, 198, 201, 203, 202, 206, 208, 210, 212],
  臥推: [128, 129, 130, 131, 131, 133, 134, 134, 136, 137, 138, 140],
  硬舉: [222, 224, 225, 228, 230, 229, 233, 236, 237, 240, 242, 245],
};
export const BEST = [
  { lift: "深蹲", top: "205 kg × 1", e1rm: 212, delta: "+22" },
  { lift: "臥推", top: "135 kg × 2", e1rm: 140, delta: "+12" },
  { lift: "硬舉", top: "237.5 kg × 2", e1rm: 245, delta: "+23" },
];
export const GOALS = [
  { lift: "深蹲", now: 212, goal: 220 },
  { lift: "臥推", now: 140, goal: 145 },
  { lift: "硬舉", now: 245, goal: 250 },
];
export const TONNAGE = [8.2, 9.1, 9.8, 7.4, 10.2, 10.9, 11.4, 8.0];
export const MEET = { name: "全國健力錦標賽", days: 38 };

export const COACH_STUDENTS = [
  { name: "陳柏宇", light: "ok", note: "今天完成 6/14 組", sub: "深蹲 Top 182.5×3 @8" },
  { name: "王怡婷", light: "warn", note: "睡眠 5.1 小時", sub: "建議今天降 5%" },
  { name: "林志豪", light: "bad", note: "膝蓋痠痛 4/5", sub: "等你回覆替代動作" },
  { name: "張雅筑", light: "ok", note: "已完成今天", sub: "臥推 PR 72.5 kg" },
  { name: "黃冠霖", light: "ok", note: "還沒開始", sub: "W5 D1 上肢" },
] as const;
export const COACH_KPI = [
  { k: "今日完成", v: "5/8" },
  { k: "待回覆", v: "3" },
  { k: "影片待看", v: "4" },
];
