import { describe, expect, it } from "vitest";
import { assignWeeks, mainLiftForName, parseCsv, parseLoadTokens, parseRpe, parseTab } from "./sheet-log-parser";
import { createSeed } from "@/lib/seed";
import { buildProgress } from "@/lib/progress/payload";
import { buildStudentToday } from "@/lib/session-view";

// 取自試算表「冠霖」的真實列
const SHEET1 = `
,動作,組數,次數,重量,Rpe
,深蹲,1,8,140
,,4,8,130
,臥推,1,8,100
,,3,8,90
,啞鈴臥推,3,10,,Rpe6

,深蹲,3,6,120
`;
const SHEET2 = `,動作,組數,次數,重量,Rpe
,Spoto臥推,4,5,100 90*3,7
,傳統硬舉,3,5,150 145 145,6
`;
const HAMEI = `,W1,動作,組數,次數,重量,Rpe,備註
,1,高槓深蹲,1,5,190,7
,,,3,6,*0.85,6.5
,,中距臥推,3,6,,7

,2,地板臥推,3,7,,6.5
`;
const RECOVERY = `,,動作,組數,次數,累積疲勞度,Rpe,重量
,Day1,窄相撲,3,6,,6,170 172.5 175
,,負重平板撐,3,1min,,,12.5
`;
const LABELLED = `天數,動作,組數,次數,重量,Rpe,備註
3,SSB深蹲,2,6+,185-195,目標9,挑戰
3,中窄距臥推,2,6+,130-140,目標9

3,傳統硬舉,2,5-6,220-230,目標9
`;

describe("冠霖舊課表解析", () => {
  it("續行沿用上一個動作，空白列切課", () => {
    const s = parseTab("工作表1", parseCsv(SHEET1));
    expect(s).toHaveLength(2);
    const squat = s[0].exercises[0];
    expect(squat.exercise).toBe("深蹲");
    expect(squat.sets.map((x) => x.loadKg)).toEqual([140, 130, 130, 130, 130]);
    expect(squat.sets[0]).toEqual({ loadKg: 140, reps: 8, rpe: null });
    expect(s[0].exercises[2].sets[0]).toEqual({ loadKg: null, reps: 10, rpe: 6 });
  });

  it("多重量字串與 *N", () => {
    const [s] = parseTab("工作表2", parseCsv(SHEET2));
    expect(s.exercises[0].sets.map((x) => x.loadKg)).toEqual([100, 90, 90, 90]);
    expect(s.exercises[1].sets.map((x) => x.loadKg)).toEqual([150, 145, 145]);
    expect(s.exercises[1].sets[0].rpe).toBe(6);
  });

  it("欄位偏移、日標籤與 *0.85 百分比", () => {
    const s = parseTab("哈", parseCsv(HAMEI));
    expect(s).toHaveLength(2);
    expect(s[0].dayLabel).toBe("1");
    expect(s[0].exercises[0].sets.map((x) => x.loadKg)).toEqual([190, 162.5, 162.5, 162.5]);
    expect(s[0].exercises[0].sets[1].rpe).toBe(6.5);
  });

  it("重量在 RPE 右側、1min 略過", () => {
    const [s] = parseTab("恢復練", parseCsv(RECOVERY));
    expect(s.exercises).toHaveLength(1);
    expect(s.exercises[0].sets.map((x) => x.loadKg)).toEqual([170, 172.5, 175]);
  });

  it("每列都有日標籤時空白列不切課，區間取中", () => {
    const s = parseTab("大跳", parseCsv(LABELLED));
    expect(s).toHaveLength(1);
    expect(s[0].exercises.map((e) => e.exercise)).toEqual(["SSB深蹲", "中窄距臥推", "傳統硬舉"]);
    expect(s[0].exercises[2].sets[0]).toEqual({ loadKg: 225, reps: 5, rpe: 9 });
  });

  it("RPE 與重量 token", () => {
    expect(parseRpe("Rpe7")).toBe(7);
    expect(parseRpe("5-6")).toBe(5.5);
    expect(parseRpe("6+")).toBe(6.5);
    expect(parseRpe("6-")).toBe(5.5);
    expect(parseRpe("")).toBeNull();
    expect(parseLoadTokens("80*2 77.5*1")).toEqual([
      { kind: "kg", kg: 80, count: 2, range: false },
      { kind: "kg", kg: 77.5, count: 1, range: false },
    ]);
    expect(parseLoadTokens("*.08")[0]).toMatchObject({ kind: "pct", pct: 0.8 });
    expect(parseLoadTokens("負重")).toEqual([]);
  });

  it("主項別名", () => {
    expect(mainLiftForName("低槓深蹲")).toBe("squat");
    expect(mainLiftForName("賽推")).toBe("bench");
    expect(mainLiftForName("窄距臥推")).toBeNull();
    expect(mainLiftForName("RDL")).toBeNull();
    expect(mainLiftForName("相撲硬舉")).toBe("deadlift");
  });

  it("課表循環重複時切成多週", () => {
    const s = parseTab("t", parseCsv(SHEET1 + "\n,深蹲,1,8,145\n,臥推,1,8,100\n,啞鈴臥推,3,10\n\n,深蹲,3,6,125\n"));
    expect(assignWeeks(s)).toEqual([0, 0, 1, 1]);
  });
});

// 預設 seed 已清空；舊匯入歷史不再由 createSeed 載入
describe.skip("冠霖 seed", () => {
  const db = createSeed(new Date("2026-11-05T02:00:00Z"));
  it("兩位學生都在，仲哲排第一", () => {
    expect(db.students.map((s) => s.name)).toEqual(["仲哲", "冠霖"]);
    expect(db.users.find((u) => u.email === "guanlin@demo.local")?.studentId).toBe("stu-guanlin");
  });
  it("今日與進度頁可用", () => {
    const today = buildStudentToday(db, "stu-guanlin");
    expect(today.lifts.length).toBeGreaterThan(0);
    const p = buildProgress(db, "stu-guanlin");
    expect(p.weeklyVolume.length).toBeGreaterThan(4);
    expect(p.weeklyE1rm.some((w) => w.squat !== null)).toBe(true);
    expect(p.baselines.lifts).toHaveLength(3);
    expect(p.student.historyNote).toContain("推估");
  });
});

describe.skip("仲哲 seed（試算表匯入）", () => {
  const db = createSeed(new Date("2026-11-05T02:00:00Z"));
  it("登入帳號仍是 student@demo.local → stu-zhongzhe", () => {
    expect(db.users.find((u) => u.email === "student@demo.local")?.studentId).toBe("stu-zhongzhe");
    expect(db.students[0].historyNote).toContain("推估");
  });
  it("今日課表來自試算表而非 REALM BREAKER 假資料", () => {
    const today = buildStudentToday(db, "stu-zhongzhe");
    expect(today.day.blockName).not.toContain("REALM BREAKER");
    expect(today.lifts.length).toBeGreaterThan(0);
    expect(today.lifts.some((l) => /蹲|臥|硬|賽推|相撲|Spoto|DIP/i.test(l.prescription.exercise))).toBe(true);
  });
  it("進度頁有真實主項曲線與身體數據", () => {
    const p = buildProgress(db, "stu-zhongzhe");
    expect(p.weeklyVolume.length).toBeGreaterThan(4);
    expect(p.baselines.lifts.length).toBeGreaterThanOrEqual(1);
    expect(p.student.bodyweightKg).toBeGreaterThan(70);
  });
});
