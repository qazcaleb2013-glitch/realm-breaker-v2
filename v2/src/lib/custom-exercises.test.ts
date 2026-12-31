import { describe, expect, it } from "vitest";
import {
  deleteCustomExercise,
  getCoachCustomExerciseEntries,
  getCoachCustomExercises,
  recordCustomExercises,
  upsertCustomExercise,
} from "@/lib/custom-exercises";
import type { Database } from "@/lib/types";

function baseDb(): Database {
  return {
    users: [],
    coaches: [
      { id: "c1", name: "教練 A" },
      { id: "c2", name: "教練 B" },
    ],
    students: [
      { id: "s1", coachId: "c1", name: "學員 1", active: true, coachNote: "" },
      { id: "s2", coachId: "c2", name: "學員 2", active: true, coachNote: "" },
    ],
    days: [],
    prescriptions: [],
    sets: [],
    adjustments: [],
    readiness: [],
    threads: [],
    cycles: [],
    videos: [],
  };
}

describe("custom-exercises 教練自訂動作記憶與新增編輯", () => {
  it("記錄非內建動作庫的自訂名稱，略過內建名稱、別名、已移除舊名與占位字", () => {
    const db = baseDb();
    const recorded = recordCustomExercises(
      db,
      "c1",
      ["低槓深蹲", "背蹲", "槓鈴臥推", "平板支撐", "安全槓深蹲", "Zercher 深蹲", "帕洛夫抗旋轉推舉", "RDL", "新動作", "   ", "斜坡板單腿蹲", "地雷管旋轉推"],
      "2026-12-20T10:00:00.000Z",
    );
    expect(recorded).toEqual(["斜坡板單腿蹲", "地雷管旋轉推"]);
    expect(getCoachCustomExercises(db, "c1")).toEqual(["斜坡板單腿蹲", "地雷管旋轉推"]);
  });

  it("重複使用同一個自訂名稱時保留器材與模式中繼資料、更新時間與次數，且不同教練彼此隔離", () => {
    const db = baseDb();
    const created = upsertCustomExercise(
      db,
      "c1",
      {
        name: "地雷管旋轉推",
        en: "Landmine Rotational Press",
        aliases: ["砲管轉體推"],
        equipmentGroup: "barbell",
        patterns: ["vpush", "core"],
        role: "accessory",
      },
      "2026-12-20T10:00:00.000Z",
    );
    expect("entry" in created).toBe(true);
    recordCustomExercises(db, "c2", ["教練B專屬動作"], "2026-12-20T11:00:00.000Z");
    recordCustomExercises(db, "c1", ["地雷管旋轉推"], "2026-12-21T08:00:00.000Z");

    const entries = getCoachCustomExerciseEntries(db, "c1");
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      name: "地雷管旋轉推",
      en: "Landmine Rotational Press",
      aliases: ["砲管轉體推"],
      equipmentGroup: "barbell",
      patterns: ["vpush", "core"],
      count: 2,
    });
    expect(getCoachCustomExercises(db, "c2")).toEqual(["教練B專屬動作"]);
  });

  it("支援在動作庫頁新增、編輯、擋下內建重複名稱，以及刪除自訂動作", () => {
    const db = baseDb();
    // 不可與內建動作庫重複
    const dupBuiltIn = upsertCustomExercise(db, "c1", { name: "低槓深蹲", equipmentGroup: "barbell" });
    expect("error" in dupBuiltIn).toBe(true);

    // 新增自訂動作
    const c1 = upsertCustomExercise(
      db,
      "c1",
      {
        name: "高滑輪單手臉拉",
        en: "High Cable Single Arm Face Pull",
        aliases: ["單手臉拉"],
        equipmentGroup: "cable",
        patterns: ["hpull", "shoulders"],
        role: "accessory",
      },
      "2026-12-20T10:00:00.000Z",
    );
    if (!("entry" in c1)) throw new Error("expected entry");
    expect(c1.entry.id).toBeTruthy();
    expect(c1.entry.equipment).toBe("Cable");

    // 同名新增擋下
    const dupCustom = upsertCustomExercise(db, "c1", { name: "高滑輪單手臉拉", equipmentGroup: "cable" });
    expect("error" in dupCustom).toBe(true);

    // 編輯改名與改器材
    const edited = upsertCustomExercise(
      db,
      "c1",
      {
        id: c1.entry.id,
        name: "高滑輪單臂臉拉進階",
        equipmentGroup: "machine",
        patterns: ["hpull"],
        role: "main",
      },
      "2026-12-21T09:00:00.000Z",
    );
    if (!("entry" in edited)) throw new Error("expected edited entry");
    expect(edited.entry.id).toBe(c1.entry.id);
    expect(edited.entry.name).toBe("高滑輪單臂臉拉進階");
    expect(edited.entry.equipmentGroup).toBe("machine");
    expect(edited.entry.role).toBe("main");
    expect(getCoachCustomExercises(db, "c1")).toEqual(["高滑輪單臂臉拉進階"]);

    // 刪除
    expect(deleteCustomExercise(db, "c1", c1.entry.id!)).toBe(true);
    expect(getCoachCustomExercises(db, "c1")).toEqual([]);
  });

  it("自動回溯該教練名下學員歷史課表中的自訂名稱", () => {
    const db = baseDb();
    db.prescriptions.push(
      {
        id: "rx1", dayId: "d1", studentId: "s1", order: 0, exercise: "斜坡板單腿深蹲", isMain: false,
        sets: 3, reps: 10, targetRpe: 8, loadMinKg: 0, loadMaxKg: 0, plannedKg: 0,
        volumeMode: "anchored", maxExtraSets: 0, note: "",
      },
      {
        id: "rx2", dayId: "d2", studentId: "s2", order: 0, exercise: "別的教練的動作", isMain: false,
        sets: 3, reps: 10, targetRpe: 8, loadMinKg: 0, loadMaxKg: 0, plannedKg: 0,
        volumeMode: "anchored", maxExtraSets: 0, note: "",
      },
    );
    expect(getCoachCustomExercises(db, "c1")).toEqual(["斜坡板單腿深蹲"]);
  });
});
