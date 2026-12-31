import { describe, expect, it } from "vitest";
import { getCoachCustomExercises, recordCustomExercises } from "@/lib/custom-exercises";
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

describe("custom-exercises 教練自訂動作記憶", () => {
  it("記錄非內建動作庫的自訂名稱，略過內建名稱、別名與占位字", () => {
    const db = baseDb();
    const recorded = recordCustomExercises(
      db,
      "c1",
      ["低槓深蹲", "RDL", "新動作", "   ", "斜坡板單腿蹲", "地雷管旋轉推"],
      "2026-12-20T10:00:00.000Z",
    );
    expect(recorded).toEqual(["斜坡板單腿蹲", "地雷管旋轉推"]);
    expect(getCoachCustomExercises(db, "c1")).toEqual(["斜坡板單腿蹲", "地雷管旋轉推"]);
  });

  it("重複使用同一個自訂名稱時去重並更新最近時間與次數，且不同教練彼此隔離", () => {
    const db = baseDb();
    recordCustomExercises(db, "c1", ["斜坡板單腿蹲", "地雷管旋轉推"], "2026-12-20T10:00:00.000Z");
    recordCustomExercises(db, "c2", ["教練B專屬動作"], "2026-12-20T11:00:00.000Z");
    recordCustomExercises(db, "c1", ["地雷管旋轉推"], "2026-12-21T08:00:00.000Z");

    expect(getCoachCustomExercises(db, "c1")).toEqual(["地雷管旋轉推", "斜坡板單腿蹲"]);
    expect(getCoachCustomExercises(db, "c2")).toEqual(["教練B專屬動作"]);
    const entry = db.customExercises?.find((e) => e.coachId === "c1" && e.name === "地雷管旋轉推");
    expect(entry?.count).toBe(2);
  });

  it("自動回溯該教練名下學員歷史課表中的自訂名稱", () => {
    const db = baseDb();
    db.prescriptions.push(
      {
        id: "rx1", dayId: "d1", studentId: "s1", order: 0, exercise: "雪橇推", isMain: false,
        sets: 3, reps: 10, targetRpe: 8, loadMinKg: 0, loadMaxKg: 0, plannedKg: 0,
        volumeMode: "anchored", maxExtraSets: 0, note: "",
      },
      {
        id: "rx2", dayId: "d2", studentId: "s2", order: 0, exercise: "別的教練的動作", isMain: false,
        sets: 3, reps: 10, targetRpe: 8, loadMinKg: 0, loadMaxKg: 0, plannedKg: 0,
        volumeMode: "anchored", maxExtraSets: 0, note: "",
      },
    );
    expect(getCoachCustomExercises(db, "c1")).toEqual(["雪橇推"]);
  });
});
