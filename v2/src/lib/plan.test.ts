import { describe, expect, it } from "vitest";
import { applyPlan, parsePlan, type PlanItemInput } from "./plan";
import type { Database } from "./types";

const WEEK = "2026-11-02"; // 週一
const item = (over: Partial<PlanItemInput> = {}): PlanItemInput => ({
  exercise: "背蹲", isMain: true, sets: 4, reps: 5, targetRpe: 8, effort: "rpe", loadMinKg: 100, loadMaxKg: 110,
  plannedKg: 105, volumeMode: "anchored", maxExtraSets: 0, note: "", ...over,
});
const emptyDb = (): Database => ({ users: [], coaches: [], students: [], days: [], prescriptions: [], sets: [], adjustments: [], readiness: [], threads: [], cycles: [], videos: [] });

describe("parsePlan", () => {
  it("合法輸入通過", () => {
    const r = parsePlan([{ date: "2026-11-03", title: "A", isD2: false, items: [item()] }], WEEK);
    expect(r.errors).toEqual([]);
    expect(r.days[0].items[0].plannedKg).toBe(105);
  });
  it("逐條列出錯誤", () => {
    const r = parsePlan([
      { date: "2026-11-03", items: [item({ sets: 0 }), item({ loadMinKg: 120 })] },
      { date: "2026-11-03", items: [item()] },
      { date: "2026-12-25", items: [item()] },
    ], WEEK);
    // 第 1 天：組數＋重量區間（標題選填不算錯）；第 2 天：日期重複；第 3 天：不在本週
    expect(r.errors).toHaveLength(4);
  });
  it("建議重量要在區間內", () => {
    const r = parsePlan([{ date: WEEK, title: "t", items: [item({ plannedKg: 200 })] }], WEEK);
    expect(r.errors).toHaveLength(1);
    expect(r.errors[0]).toContain("請一併調整區間");
  });
});

describe("標題選填（編號自動排）", () => {
  it("空標題可以存", () => {
    const r = parsePlan([{ date: WEEK, items: [item()] }], WEEK);
    expect(r.errors).toEqual([]);
    expect(r.days[0].title).toBe("");
  });
  it("只有空白的標題存成空字串", () => {
    const r = parsePlan([{ date: WEEK, title: "   ", items: [item()] }], WEEK);
    expect(r.errors).toEqual([]);
    expect(r.days[0].title).toBe("");
  });
  it("動作驗證照常擋", () => {
    const r = parsePlan([{ date: WEEK, items: [item({ sets: 0 })] }], WEEK);
    expect(r.errors).toHaveLength(1);
  });
  it("有標題就通過", () => {
    const r = parsePlan([{ date: WEEK, title: "下肢", items: [item()] }], WEEK);
    expect(r.errors).toEqual([]);
    expect(r.days[0].title).toBe("下肢");
  });
});

describe("輔助項強度指標（RPE／RIR／MRS）", () => {
  const acc = (over: Record<string, unknown>) => ({ exercise: "腿推", isMain: false, sets: 3, reps: 10, ...over });
  const one = (it: Record<string, unknown>) => parsePlan([{ date: WEEK, title: "t", items: [it] }], WEEK);

  it("輔助項不用設重量區間", () => {
    const r = one(acc({ effort: "rir", targetRir: 2 }));
    expect(r.errors).toEqual([]);
    expect(r.days[0].items[0]).toMatchObject({ loadMinKg: 0, loadMaxKg: 0, plannedKg: 0, effort: "rir", targetRir: 2, targetRpe: 8 });
  });
  it("RIR 要是 0 至 10 的整數", () => {
    expect(one(acc({ effort: "rir", targetRir: 2.5 })).errors).toHaveLength(1);
    expect(one(acc({ effort: "rir" })).errors).toHaveLength(1);
  });
  it("MRS（技術力竭）不需要數字", () => {
    expect(one(acc({ effort: "mrs" })).days[0].items[0]).toMatchObject({ effort: "mrs", targetRpe: 10 });
  });
  it("輔助項仍可用 RPE，必須有 1 至 10 的目標", () => {
    expect(one(acc({ effort: "rpe", targetRpe: 7.5 })).errors).toEqual([]);
    expect(one(acc({ effort: "rpe" })).errors).toHaveLength(1);
  });
  it("主項一律用 RPE，而且一定要有重量區間", () => {
    const r = one({ exercise: "背蹲", isMain: true, sets: 4, reps: 5, targetRpe: 8, effort: "mrs" });
    expect(r.errors).toHaveLength(1); // 缺區間
    const ok = one({ exercise: "背蹲", isMain: true, sets: 4, reps: 5, targetRpe: 8, effort: "mrs", loadMinKg: 100, loadMaxKg: 110 });
    expect(ok.days[0].items[0].effort).toBe("rpe");
  });
});

describe("applyPlan", () => {
  it("新增整週、再次覆寫保留 id", () => {
    const db = emptyDb();
    const input = parsePlan([{ date: WEEK, title: "A", items: [item()] }], WEEK).days;
    expect(applyPlan(db, "s1", WEEK, input, 1)).toEqual([]);
    const dayId = db.days[0].id, rxId = db.prescriptions[0].id;
    applyPlan(db, "s1", WEEK, input, 1);
    expect(db.days).toHaveLength(1);
    expect(db.days[0].id).toBe(dayId);
    expect(db.prescriptions[0].id).toBe(rxId);
  });
  it("已有紀錄的動作不能換、不能刪，且整批不寫", () => {
    const db = emptyDb();
    applyPlan(db, "s1", WEEK, parsePlan([{ date: WEEK, items: [item()] }], WEEK).days, 1);
    db.sets.push({ id: "x", prescriptionId: db.prescriptions[0].id, studentId: "s1", setNo: 1, isWorking: true, loadKg: 100, reps: 5, rpe: 8, note: "", at: "" });
    const swap = parsePlan([{ date: WEEK, items: [item({ exercise: "硬舉" })] }], WEEK).days;
    expect(applyPlan(db, "s1", WEEK, swap, 1)).toHaveLength(1);
    expect(applyPlan(db, "s1", WEEK, [], 1)).toHaveLength(1);
    expect(db.prescriptions[0].exercise).toBe("背蹲");
  });
  it("不動別的學員與別的週", () => {
    const db = emptyDb();
    applyPlan(db, "s2", WEEK, parsePlan([{ date: WEEK, items: [item()] }], WEEK).days, 1);
    applyPlan(db, "s1", WEEK, parsePlan([{ date: WEEK, items: [item()] }], WEEK).days, 1);
    applyPlan(db, "s1", WEEK, [], 1);
    expect(db.days.map((d) => d.studentId)).toEqual(["s2"]);
  });
  it("教練改課時，學員寫的筆記、完成、感覺和 session RPE 都留著", () => {
    const db = emptyDb();
    applyPlan(db, "s1", WEEK, parsePlan([{ date: WEEK, title: "A", items: [item()] }], WEEK).days, 1);
    Object.assign(db.days[0], {
      studentNote: "膝蓋有點緊", completedAt: "2026-11-02T12:00:00.000Z", skipped: false,
      feeling: 4, sessionRpe: 8, sessionMinutes: 75,
    });
    const edited = parsePlan([{ date: WEEK, title: "A 改", items: [item({ sets: 5 })] }], WEEK).days;
    expect(applyPlan(db, "s1", WEEK, edited, 1)).toEqual([]);
    expect(db.days).toHaveLength(1);
    expect(db.days[0]).toMatchObject({
      title: "A 改", studentNote: "膝蓋有點緊", completedAt: "2026-11-02T12:00:00.000Z", skipped: false,
      feeling: 4, sessionRpe: 8, sessionMinutes: 75,
    });
    expect(db.prescriptions[0].sets).toBe(5);
  });
});

describe("Top set ＋ 回拉", () => {
  const raw = (over: Record<string, unknown>) => [{ date: WEEK, title: "t", isD2: false, items: [{ exercise: "背蹲", isMain: true, sets: 4, reps: 6, targetRpe: 8, loadMinKg: 100, loadMaxKg: 110, scheme: "topset", topSetReps: 3, backoffPct: 85, ...over }] }];
  it("合法的 topset 會存 scheme、topSetReps、backoffPct", () => {
    const { days, errors } = parsePlan(raw({}), WEEK);
    expect(errors).toEqual([]);
    expect(days[0].items[0]).toMatchObject({ scheme: "topset", topSetReps: 3, backoffPct: 85, sets: 4, reps: 6 });
  });
  it("直排不會帶 topset 欄位", () => {
    const { days } = parsePlan(raw({ scheme: "straight" }), WEEK);
    expect(days[0].items[0].scheme).toBe("straight");
    expect(days[0].items[0].topSetReps).toBeUndefined();
  });
  it("至少 2 組、回拉百分比 50 至 100、Top 次數 1 至 10", () => {
    expect(parsePlan(raw({ sets: 1 }), WEEK).errors[0]).toMatch(/至少要 2 組/);
    expect(parsePlan(raw({ backoffPct: 40 }), WEEK).errors[0]).toMatch(/50 至 100/);
    expect(parsePlan(raw({ topSetReps: 0 }), WEEK).errors[0]).toMatch(/1 至 10/);
  });
  it("輔助項不能 topset（會被當成直排）", () => {
    const { days } = parsePlan([{ date: WEEK, title: "t", isD2: false, items: [{ exercise: "划船", isMain: false, sets: 3, reps: 10, targetRpe: 8, scheme: "topset" }] }], WEEK);
    expect(days[0].items[0].scheme).toBe("straight");
  });
  it("存進資料庫後欄位保留", () => {
    const db = emptyDb();
    const { days } = parsePlan(raw({}), WEEK);
    applyPlan(db, "s", WEEK, days, 1);
    expect(db.prescriptions[0]).toMatchObject({ scheme: "topset", topSetReps: 3, backoffPct: 85 });
  });
});

describe("熱身說明與回拉 RPE", () => {
  it("熱身說明會保留，回拉 RPE 沒填就沿用目標 RPE", () => {
    const { days, errors } = parsePlan([{ date: WEEK, title: "t", isD2: false, items: [{ exercise: "背蹲", isMain: true, sets: 4, reps: 6, targetRpe: 8, loadMinKg: 100, loadMaxKg: 110, scheme: "topset", topSetReps: 3, backoffPct: 85, warmup: " 槓鈴 ×10 ", }] }], WEEK);
    expect(errors).toEqual([]);
    expect(days[0].items[0]).toMatchObject({ warmup: "槓鈴 ×10", backoffRpe: 8 });
  });
  it("回拉 RPE 可以另設，且要在 1 至 10", () => {
    const base = (backoffRpe: unknown) => [{ date: WEEK, title: "t", isD2: false, items: [{ exercise: "背蹲", isMain: true, sets: 4, reps: 6, targetRpe: 8, loadMinKg: 100, loadMaxKg: 110, scheme: "topset", topSetReps: 3, backoffPct: 85, backoffRpe }] }];
    expect(parsePlan(base(6.5), WEEK).days[0].items[0].backoffRpe).toBe(6.5);
    expect(parsePlan(base(12), WEEK).errors[0]).toMatch(/回拉目標 RPE/);
  });
});

describe("無限加組（GTG）", () => {
  it("主項與輔助項都可以選無限加組，並存下來", () => {
    const { days, errors } = parsePlan([{ date: WEEK, title: "t", isD2: false, items: [
      { exercise: "低槓深蹲", isMain: true, sets: 3, reps: 5, targetRpe: 7, loadMinKg: 100, loadMaxKg: 110, volumeMode: "unlimited" },
      { exercise: "划船", isMain: false, sets: 2, reps: 10, targetRpe: 8, effort: "rir", targetRir: 2, volumeMode: "unlimited" },
    ] }], WEEK);
    expect(errors).toEqual([]);
    expect(days[0].items.map((i) => i.volumeMode)).toEqual(["unlimited", "unlimited"]);
  });
  it("Top set 也可以無限加組（疲勞點：Top 之後一直加回拉）", () => {
    const { days, errors } = parsePlan([{ date: WEEK, title: "t", isD2: false, items: [{ exercise: "低槓深蹲", isMain: true, sets: 2, reps: 5, targetRpe: 8, loadMinKg: 100, loadMaxKg: 110, scheme: "topset", topSetReps: 3, backoffPct: 80, volumeMode: "unlimited" }] }], WEEK);
    expect(errors).toEqual([]);
    expect(days[0].items[0]).toMatchObject({ scheme: "topset", volumeMode: "unlimited" });
  });
});

describe("每天儲存（部分儲存）", () => {
  const day = (date: string, exercise: string) => ({ date, title: exercise, isD2: false, items: [item({ exercise })] });
  it("部分儲存只動指定的那天，其他天保留", () => {
    const db = emptyDb();
    applyPlan(db, "s", WEEK, [day("2026-11-02", "A"), day("2026-11-03", "B")], 1);
    applyPlan(db, "s", WEEK, [day("2026-11-02", "A2")], 1, { partial: true });
    expect(db.days.map((d) => d.date).sort()).toEqual(["2026-11-02", "2026-11-03"]);
    expect(db.prescriptions.find((p) => p.dayId === db.days.find((d) => d.date === "2026-11-02")!.id)!.exercise).toBe("A2");
    expect(db.prescriptions.some((p) => p.exercise === "B")).toBe(true);
  });
  it("整週儲存仍會移除沒列出的天", () => {
    const db = emptyDb();
    applyPlan(db, "s", WEEK, [day("2026-11-02", "A"), day("2026-11-03", "B")], 1);
    applyPlan(db, "s", WEEK, [day("2026-11-02", "A")], 1);
    expect(db.days.map((d) => d.date)).toEqual(["2026-11-02"]);
  });
  it("刪除指定的天；有紀錄的天不能刪", () => {
    const db = emptyDb();
    applyPlan(db, "s", WEEK, [day("2026-11-02", "A"), day("2026-11-03", "B")], 1);
    expect(applyPlan(db, "s", WEEK, [], 1, { partial: true, deleteDates: ["2026-11-03"] })).toEqual([]);
    expect(db.days.map((d) => d.date)).toEqual(["2026-11-02"]);
    const rx = db.prescriptions.find((p) => p.dayId === db.days[0].id)!;
    db.sets.push({ id: "x", prescriptionId: rx.id, studentId: "s", setNo: 1, isWorking: true, loadKg: 100, reps: 5, rpe: 8, note: "", at: "" } as never);
    expect(applyPlan(db, "s", WEEK, [], 1, { partial: true, deleteDates: ["2026-11-02"] })[0]).toMatch(/不能刪除/);
  });
});

describe("調換動作順序", () => {
  const logSet = (db: Database, rxId: string) =>
    db.sets.push({ id: "log-" + rxId, prescriptionId: rxId, studentId: "s1", setNo: 1, isWorking: true, loadKg: 100, reps: 5, rpe: 8, note: "", at: "" });
  const setup = () => {
    const db = emptyDb();
    applyPlan(db, "s1", WEEK, parsePlan([{ date: WEEK, items: [item(), item({ exercise: "臥推", isMain: false })] }], WEEK).days, 1);
    const [squat, bench] = [...db.prescriptions].sort((a, b) => a.order - b.order);
    logSet(db, squat.id);
    return { db, squat, bench };
  };
  it("帶 id 調換順序：已記錄的組跟著原本的動作走，不會報錯", () => {
    const { db, squat, bench } = setup();
    const swapped = parsePlan([{ date: WEEK, items: [item({ id: bench.id, exercise: "臥推", isMain: false }), item({ id: squat.id })] }], WEEK).days;
    expect(applyPlan(db, "s1", WEEK, swapped, 1, { partial: true })).toEqual([]);
    const after = [...db.prescriptions].sort((a, b) => a.order - b.order);
    expect(after.map((p) => p.exercise)).toEqual(["臥推", "背蹲"]);
    expect(after[1].id).toBe(squat.id);
    expect(after[0].id).toBe(bench.id);
    expect(db.sets[0].prescriptionId).toBe(squat.id);
  });
  it("沒帶 id 也能用動作名稱對回去", () => {
    const { db, squat } = setup();
    const swapped = parsePlan([{ date: WEEK, items: [item({ exercise: "臥推", isMain: false }), item()] }], WEEK).days;
    expect(applyPlan(db, "s1", WEEK, swapped, 1, { partial: true })).toEqual([]);
    expect(db.prescriptions.find((p) => p.exercise === "背蹲")?.id).toBe(squat.id);
  });
  it("已記錄的動作改名仍然擋下", () => {
    const { db, squat, bench } = setup();
    const renamed = parsePlan([{ date: WEEK, items: [item({ id: squat.id, exercise: "前蹲" }), item({ id: bench.id, exercise: "臥推", isMain: false })] }], WEEK).days;
    expect(applyPlan(db, "s1", WEEK, renamed, 1, { partial: true })).toHaveLength(1);
  });
  it("畫面帶來的 id 不會存進資料（對不到的 id 會拿新的）", () => {
    const { db, squat, bench } = setup();
    const days = parsePlan([{ date: WEEK, items: [item({ id: squat.id }), item({ id: bench.id, exercise: "臥推", isMain: false }), item({ id: "bogus-ui-id", exercise: "划船", isMain: false })] }], WEEK).days;
    expect(applyPlan(db, "s1", WEEK, days, 1, { partial: true })).toEqual([]);
    const row = db.prescriptions.find((p) => p.exercise === "划船")!;
    expect(row.id).not.toBe("bogus-ui-id");
    expect(db.prescriptions).toHaveLength(3);
  });
});
