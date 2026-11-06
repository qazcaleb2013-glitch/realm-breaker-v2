import { describe, expect, it } from "vitest";
import { coachOverview } from "@/lib/coach-overview";
import type { Student } from "@/lib/domain";
import { createSeed } from "@/lib/seed";
import { ensureStudentSheetLinks } from "@/lib/student-sheets";

function extra(partial: Pick<Student, "id" | "name" | "active" | "coachId">): Student {
  return {
    trainingAgeMonths: 6,
    bodyweightKgBaseline: 75,
    progressionRule: "B",
    ...partial,
  };
}

describe("coachOverview", () => {
  it("defaults to the first active student and lists every active student under the coach", () => {
    const db = createSeed();
    db.students.push(extra({ id: "stu-lo", name: "Lo", coachId: "coach-king", active: true }));
    db.students.push(extra({ id: "stu-paused", name: "小呂", coachId: "coach-king", active: false }));
    db.students.push(extra({ id: "stu-other", name: "家宏", coachId: "coach-else", active: true }));
    db.students[0].active = undefined as unknown as boolean;
    ensureStudentSheetLinks(db);

    const overview = coachOverview(db, "coach-king", null);
    expect(overview.student.id).toBe("stu-zhongzhe");
    expect(overview.roster.map((student) => student.id)).toEqual(["stu-zhongzhe", "stu-guanlin", "stu-lo"]);
    expect(overview.sheetUrl).toContain("14gERc0vcekcq9-LABbKwnRSMyRBTpZrPPrxzymp-5zQ");
    expect(overview.roster.find((student) => student.id === "stu-lo")?.sheetUrl).toContain(
      "1-lr4yWIhFK9Pt27GxYyBDxB8pQhBQKz_9ddv2Ql5WMo",
    );
    expect(overview.roster.some((student) => student.name === "小呂")).toBe(false);
    expect(overview.roster.some((student) => student.name === "家宏")).toBe(false);
  });

  it("loads the requested student and rejects ids outside the active roster", () => {
    const db = createSeed();
    const picked = coachOverview(db, "coach-king", "stu-guanlin");
    expect(picked.student.id).toBe("stu-guanlin");
    expect(picked.student.name).toBe("學生二");
    expect(picked.sheetUrl).toContain("18NzdiCzRSA_Zg3jzkIDNd8KeLoS35_AEURHbtWzx4Bs");
    expect(picked.roster).toHaveLength(2);

    expect(() => coachOverview(db, "coach-king", "stu-missing")).toThrow("找不到學員");
    db.students[1].active = false;
    expect(() => coachOverview(db, "coach-king", "stu-guanlin")).toThrow("找不到學員");
  });
});
