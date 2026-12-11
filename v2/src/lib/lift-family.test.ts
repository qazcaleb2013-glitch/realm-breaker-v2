import { describe, expect, it } from "vitest";
import { liftFamilyTrend } from "./lift-family";
import { findDef, defaultLibrary, libraryFor, toCompetitionKg } from "./exercise-library";
import type { Database } from "./types";

function mk(rows: { ex: string; kg: number }[]): Database {
  const db = { users: [], coaches: [], students: [], days: [], prescriptions: [], sets: [], adjustments: [], readiness: [], threads: [], cycles: [], videos: [] } as unknown as Database;
  db.days.push({ id: "d", studentId: "s", date: "2026-11-30", title: "" } as never);
  rows.forEach((r, i) => {
    db.prescriptions.push({ id: `p${i}`, dayId: "d", exercise: r.ex } as never);
    db.sets.push({ id: `s${i}`, studentId: "s", prescriptionId: `p${i}`, isWorking: true, loadKg: r.kg, reps: 5 } as never);
  });
  return db;
}

describe("動作庫換算", () => {
  it("每位學員可以有自己的比例（只覆蓋變化式）", () => {
    const db = mk([{ ex: "SSB深蹲", kg: 80 }]);
    db.students.push({ id: "s", ratioOverrides: { "squat-safety": 0.8, "squat-low": 0.5 } } as never);
    const f = liftFamilyTrend(db, "s");
    expect(f[0].weeks[0].topKg).toBe(100); // 80 / 0.8
    expect(libraryFor(db, "s").find((e) => e.id === "squat-low")!.ratio).toBe(1); // 比賽動作不受影響
    expect(libraryFor(db, "other").find((e) => e.id === "squat-safety")!.ratio).toBe(0.9);
  });
  it("名稱比對：只寫「深蹲」「臥推」「硬舉」指的是比賽動作，不會被折算成變化式", () => {
    const lib = defaultLibrary();
    expect(findDef(lib, "深蹲")?.id).toBe("squat-low");
    expect(findDef(lib, "臥推")?.id).toBe("bench-comp");
    expect(findDef(lib, "硬舉")?.id).toBe("dl-conv");
    expect(toCompetitionKg(lib, "硬舉", 200)?.kg).toBe(200);
    expect(findDef(lib, "暫停低槓")?.id).toBe("squat-low");
  });
  it("名稱比對：完全相同與包含", () => {
    const lib = defaultLibrary();
    expect(findDef(lib, "安全槓深蹲")?.id).toBe("squat-safety");
    expect(findDef(lib, "安全槓")?.id).toBe("squat-safety");
    expect(findDef(lib, "引體向上")).toBeNull();
    expect(findDef(lib, "RDL")?.id).toBe("dl-rdl");
    expect(findDef(lib, "羅馬尼亞硬舉")?.id).toBe("dl-rdl");
    expect(findDef(lib, "直腿硬舉")?.id).toBe("dl-stiff");
    expect(findDef(lib, "窄距臥推")?.id).toBe("bench-close");
    expect(findDef(lib, "SSB深蹲")?.id).toBe("squat-safety");
    expect(findDef(lib, "賽推")?.id).toBe("bench-comp");
    expect(findDef(lib, "比賽臥推")?.id).toBe("bench-comp"); // 舊名字仍對得到
    expect(findDef(lib, "上斜臥推")?.id).toBe("bench-incline");
    expect(findDef(lib, "相撲硬舉")?.id).toBe("dl-sumo");
  });
  it("變化式折回比賽動作；不追蹤的不算", () => {
    const lib = defaultLibrary();
    expect(toCompetitionKg(lib, "SSB深蹲", 90)?.kg).toBe(100);
    expect(toCompetitionKg(lib, "RDL", 100)).toBeNull();
    expect(toCompetitionKg(lib, "直腿硬舉", 100)).toBeNull();
  });
  it("大項走勢：比賽＋變化式合併成每週 Top / 平均", () => {
    const f = liftFamilyTrend(mk([{ ex: "低槓深蹲", kg: 100 }, { ex: "SSB深蹲", kg: 90 }, { ex: "SSB深蹲", kg: 99 }, { ex: "節奏臥推", kg: 60 }]), "s");
    expect(f).toHaveLength(1);
    expect(f[0].lift).toBe("squat");
    expect(f[0].weeks[0]).toMatchObject({ topKg: 110, avgKg: 103.33, sets: 3, convertedSets: 2 });
  });
});
