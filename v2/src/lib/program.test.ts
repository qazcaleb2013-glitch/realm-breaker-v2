import { describe, expect, it } from "vitest";
import { addDays } from "./dates";
import { adjacentWeekDay, currentDay, dayNoAmong, dayStatus, defaultCycleStart, defaultPlanWeek, displayDayTitle, nextCycleStart, openingDay, programLabel, sameWeekDays, trainingDayNo } from "./program";
import type { Database } from "./types";

const empty = (): Database => ({ users: [], coaches: [], students: [], days: [], prescriptions: [], sets: [], adjustments: [], readiness: [], threads: [], cycles: [], videos: [] });

function seed() {
  const db = empty();
  db.cycles.push({ id: "c", studentId: "s", name: "x", startWeek: "2026-11-23", weeks: 4 });
  // W1：D1、D2、D3（錨點日期 11/23、11/24、11/25）；W2：D1、D2（11/30、12/01）
  const day = (id: string, date: string) => db.days.push({ id, studentId: "s", date, title: id, weekNo: 1, isD2: false });
  day("w1d1", "2026-11-23"); day("w1d2", "2026-11-24"); day("w1d3", "2026-11-25"); day("w2d1", "2026-11-30"); day("w2d2", "2026-12-01");
  for (const d of db.days) db.prescriptions.push({ id: `${d.id}-rx`, dayId: d.id, studentId: "s", order: 0, exercise: "背蹲", isMain: true, sets: 2, reps: 5, targetRpe: 8, loadMinKg: 100, loadMaxKg: 110, plannedKg: 105, volumeMode: "anchored", maxExtraSets: 0, note: "" });
  return db;
}
const log = (db: Database, dayId: string, n: number, working = true, at = "2026-11-24T10:00:00.000Z") => {
  for (let i = 0; i < n; i++) db.sets.push({ id: `${dayId}-${db.sets.length}`, prescriptionId: `${dayId}-rx`, studentId: "s", setNo: i + 1, isWorking: working, loadKg: 100, reps: 5, rpe: 8, note: "", at });
};

describe("標籤：幾天訓練日就是 D1..D幾，依順序自動編號", () => {
  it("W 與 D：該週第幾個訓練日，不綁星期幾", () => {
    expect(programLabel(seed(), "s", "2026-12-01")).toBe("W2 D2");
    expect(programLabel(seed(), "s", "2027-06-01")).toBe("D1"); // 不在週期內、該週沒有訓練日
  });
  it("錨點有洞也不留洞：週一、週三、週五三天就是 D1、D2、D3", () => {
    const db = empty();
    const day = (id: string, date: string) => db.days.push({ id, studentId: "s", date, title: "", weekNo: 1, isD2: false });
    day("a", "2026-11-23"); day("b", "2026-11-25"); day("c", "2026-11-27");
    expect(["2026-11-23", "2026-11-25", "2026-11-27"].map((d) => trainingDayNo(db, "s", d))).toEqual([1, 2, 3]);
    // 刪掉中間那天，後面自動遞補：原 D3 變 D2
    db.days = db.days.filter((d) => d.id !== "b");
    expect(trainingDayNo(db, "s", "2026-11-27")).toBe(2);
    expect(programLabel(db, "s", "2026-11-27")).toBe("D2");
  });
  it("dayNoAmong：草稿清單同樣依順序，新增 append 是 D(n+1)", () => {
    expect(dayNoAmong(["2026-11-23", "2026-11-25"], "2026-11-25")).toBe(2);
    expect(dayNoAmong(["2026-11-23", "2026-11-25", "2026-11-26"], "2026-11-26")).toBe(3);
  });
  it("標題不影響編號；舊標題只是 D 幾時顯示為沒填", () => {
    expect(displayDayTitle("D2")).toBe("");
    expect(displayDayTitle("DAY 3")).toBe("");
    expect(displayDayTitle("上肢技術")).toBe("上肢技術");
    expect(displayDayTitle("")).toBe("");
  });
});

describe("dayStatus", () => {
  it("組數做完（只算正式組）就自動算完成，並帶出實際完成日", () => {
    const db = seed();
    log(db, "w1d1", 3, false); // 熱身不算
    expect(dayStatus(db, db.days[0]).status).toBe("todo");
    log(db, "w1d1", 2, true, "2026-11-26T09:00:00.000Z");
    expect(dayStatus(db, db.days[0])).toEqual({ status: "done", doneOn: "2026-11-26" });
  });
  it("按「完成這天」或「這天沒練」", () => {
    const db = seed();
    db.days[1].completedAt = "2026-11-27T08:30:00.000Z";
    db.days[2].skipped = true;
    expect(dayStatus(db, db.days[1])).toEqual({ status: "done", doneOn: "2026-11-27" });
    expect(dayStatus(db, db.days[2])).toEqual({ status: "skipped", doneOn: null });
  });
});

describe("currentDay：做完自動換到下一天／下一週", () => {
  it("第一個還沒完成的天", () => {
    const db = seed();
    expect(currentDay(db, "s")?.id).toBe("w1d1");
    log(db, "w1d1", 2);
    expect(currentDay(db, "s")?.id).toBe("w1d2");
  });
  it("跳過的天不擋路；W1 全部處理完就換到 W2", () => {
    const db = seed();
    log(db, "w1d1", 2); db.days[1].skipped = true; db.days[2].completedAt = "2026-11-28T00:00:00.000Z";
    expect(currentDay(db, "s")?.id).toBe("w2d1");
  });
  it("全部做完停在最後一天；沒有課是 null", () => {
    const db = seed();
    for (const d of db.days) d.completedAt = "2026-12-05T00:00:00.000Z";
    expect(currentDay(db, "s")?.id).toBe("w2d2");
    expect(currentDay(empty(), "s")).toBeNull();
  });
});

describe("openingDay：學員打開時停在本週該練的那天", () => {
  // seed：W1 = 11/23 那週 3 天，W2 = 11/30 那週 2 天
  it("上週沒做完也不卡住：開本週第一個還沒做的天", () => {
    const db = seed();
    log(db, "w1d1", 2); // W1 還有 2 天沒做
    const r = openingDay(db, "s", "2026-12-02");
    expect(r).toMatchObject({ reason: "this-week" });
    expect(r.day?.id).toBe("w2d1");
    // 舊邏輯會停在上週的 w1d2
    expect(currentDay(db, "s")?.id).toBe("w1d2");
  });
  it("本週做了第一天，就開本週下一天；本週後面先做掉的天也照樣略過", () => {
    const db = seed();
    log(db, "w2d1", 2);
    expect(openingDay(db, "s", "2026-11-30").day?.id).toBe("w2d2");
    const db2 = seed();
    log(db2, "w2d2", 2); // 先做 D2（像學員先做 D4、D1 還沒做）
    expect(openingDay(db2, "s", "2026-12-01").day?.id).toBe("w2d1");
  });
  it("本週都練完：下週排好了開下週第一天，還沒排就停在本週最後一天", () => {
    const db = seed();
    log(db, "w1d1", 2); log(db, "w1d2", 2); db.days[2].skipped = true;
    expect(openingDay(db, "s", "2026-11-25")).toMatchObject({ reason: "next-week" });
    expect(openingDay(db, "s", "2026-11-25").day?.id).toBe("w2d1");
    log(db, "w2d1", 2); log(db, "w2d2", 2);
    const r = openingDay(db, "s", "2026-12-03");
    expect(r).toMatchObject({ reason: "week-done" });
    expect(r.day?.id).toBe("w2d2");
  });
  it("本週沒有課：退回舊邏輯（第一個還沒做的天，全做完就最後一天）", () => {
    const db = seed();
    expect(openingDay(db, "s", "2026-12-16")).toMatchObject({ reason: "no-week" });
    expect(openingDay(db, "s", "2026-12-16").day?.id).toBe("w1d1");
    for (const d of db.days) d.completedAt = "2026-12-05T00:00:00.000Z";
    expect(openingDay(db, "s", "2026-12-16").day?.id).toBe("w2d2");
    expect(openingDay(empty(), "s", "2026-12-16")).toEqual({ day: null, reason: "no-week" });
  });
  it("週日也算同一週（週一開始）", () => {
    const db = seed();
    expect(openingDay(db, "s", "2026-12-06").day?.id).toBe("w2d1");
  });
  it("不改任何資料", () => {
    const db = seed();
    const before = JSON.stringify(db);
    openingDay(db, "s", "2026-12-02");
    expect(JSON.stringify(db)).toBe(before);
  });
});

describe("週的切換", () => {
  it("同一週的天，與上一週／下一週的第一天", () => {
    const db = seed();
    expect(sameWeekDays(db, "s", "2026-11-24").map((d) => d.id)).toEqual(["w1d1", "w1d2", "w1d3"]);
    expect(adjacentWeekDay(db, "s", "2026-11-24", 1)?.id).toBe("w2d1");
    expect(adjacentWeekDay(db, "s", "2026-12-01", -1)?.id).toBe("w1d1");
    expect(adjacentWeekDay(db, "s", "2026-11-24", -1)).toBeNull();
    expect(adjacentWeekDay(db, "s", "2026-12-01", 1)).toBeNull();
  });

  it("跨年週界（2026-12-28 到 2027-01-03）：6 天課表與上下週切換都正確", () => {
    const db = empty();
    db.cycles.push({ id: "c-ny", studentId: "s", name: "跨年週期", startWeek: "2026-12-21", weeks: 4 });
    const day = (id: string, date: string, done = false) => {
      db.days.push({ id, studentId: "s", date, title: id, weekNo: 1, isD2: false, completedAt: done ? `${date}T10:00:00Z` : undefined });
      db.prescriptions.push({ id: `${id}-rx`, dayId: id, studentId: "s", order: 0, exercise: "低槓深蹲", isMain: true, sets: 3, reps: 5, targetRpe: 8, loadMinKg: 140, loadMaxKg: 150, plannedKg: 145, volumeMode: "anchored", maxExtraSets: 0, note: "" });
    };
    day("prev1", "2026-12-21", true);
    day("ny1", "2026-12-28", true);
    day("ny2", "2026-12-29", true);
    day("ny3", "2026-12-30", true);
    day("ny4", "2026-12-31", false);
    day("ny5", "2027-01-02", false);
    day("ny6", "2027-01-03", false);
    day("next1", "2027-01-04", false);

    expect(sameWeekDays(db, "s", "2027-01-01").map((d) => d.id)).toEqual(["ny1", "ny2", "ny3", "ny4", "ny5", "ny6"]);
    expect(openingDay(db, "s", "2027-01-01")).toMatchObject({ reason: "this-week" });
    expect(openingDay(db, "s", "2027-01-01").day?.id).toBe("ny4");
    expect(programLabel(db, "s", "2027-01-02")).toBe("W2 D5");
    expect(programLabel(db, "s", "2027-01-03")).toBe("W2 D6");
    expect(programLabel(db, "s", "2027-01-04")).toBe("W3 D1");
    expect(adjacentWeekDay(db, "s", "2027-01-02", -1)?.id).toBe("prev1");
    expect(adjacentWeekDay(db, "s", "2027-01-02", 1)?.id).toBe("next1");
    expect(adjacentWeekDay(db, "s", "2027-01-04", -1)?.id).toBe("ny1");
  });
});

describe("排課的預設週與新週期起點", () => {
  it("預設停在學員目前那天所在的週", () => {
    const db = seed();
    expect(defaultPlanWeek(db, "s", "2026-12-20")).toBe("2026-11-23");
    log(db, "w1d1", 2); log(db, "w1d2", 2); log(db, "w1d3", 2);
    expect(defaultPlanWeek(db, "s", "2026-12-20")).toBe("2026-11-30");
  });
  it("目前這天落在任何週期之外：改停在今天所在的週期，不要停在沒有週期的舊週", () => {
    const db = seed();
    const old = db.cycles[0];
    // 把週期整個移到未來，原本的課（現在是未完成）就落在週期之外
    db.cycles = [{ ...old, startWeek: "2027-01-04", weeks: 4 }];
    expect(defaultPlanWeek(db, "s", "2027-01-12")).toBe("2027-01-11");
    expect(defaultPlanWeek(db, "s", "2026-12-20")).toBe("2027-01-04");
  });
  it("目前這天所在的週期早就結束（例如匯入的歷史課沒標完成）：停在今天這週，不打開幾個月前的舊週", () => {
    const db = seed(); // 週期 11/23 起 4 週，11/23 那天沒做 → 目前這天是 11/23
    expect(defaultPlanWeek(db, "s", "2027-02-10")).toBe("2027-02-08");
    // 今天還在週期裡：照舊停在目前那天
    expect(defaultPlanWeek(db, "s", "2026-12-16")).toBe("2026-11-23");
  });
  it("舊週期的課全做完、又開了新週期：停在新週期第 1 週", () => {
    const db = seed();
    for (const d of db.days) d.completedAt = "2026-12-05T00:00:00.000Z";
    const old = db.cycles[0];
    db.cycles.push({ ...old, id: "cyc-new", name: "新週期", startWeek: addDays(old.startWeek, old.weeks * 7) });
    expect(defaultPlanWeek(db, "s", "2026-12-20")).toBe(addDays(old.startWeek, old.weeks * 7));
  });
  it("沒有課就用最近週期的第 1 週，再沒有就是今天所在的週", () => {
    const db = seed(); db.days = []; db.prescriptions = [];
    expect(defaultPlanWeek(db, "s", "2026-12-20")).toBe("2026-11-23");
    db.cycles = [];
    expect(defaultPlanWeek(db, "s", "2026-12-23")).toBe("2026-12-21");
  });
  it("新週期接在最後一個週期後面，不重疊", () => {
    const db = seed(); // 週期 11/23 起 4 週 → 12/21 結束後
    expect(nextCycleStart(db, "s", "2026-11-25")).toBe("2026-12-21");
    expect(nextCycleStart(db, "s", "2027-02-10")).toBe("2027-02-08"); // 今天已經超過，就用今天所在的週
    expect(nextCycleStart(db, "other", "2026-11-25")).toBe("2026-11-23");
  });
  it("開新週期沒指定起點時，預設從今天所在的週開始，不會跳到後面的週期之後", () => {
    expect(defaultCycleStart("2026-12-14")).toBe("2026-12-14");
    expect(defaultCycleStart("2026-12-17")).toBe("2026-12-14");
    expect(defaultCycleStart("2026-12-20")).toBe("2026-12-14");
  });
});
