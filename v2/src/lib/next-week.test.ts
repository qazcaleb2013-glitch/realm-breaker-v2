import { describe, expect, it } from "vitest";
import { lastTrainedWeek, nextPlanWeek } from "./next-week";
import type { Database } from "./types";

const empty = (): Database => ({ users: [], coaches: [], students: [], days: [], prescriptions: [], sets: [], adjustments: [], readiness: [], threads: [], cycles: [], videos: [] });
let n = 0;
function day(db: Database, date: string, opts: { sets?: number; done?: boolean; skipped?: boolean } = {}) {
  const id = `d${n++}`, rx = `p${n++}`;
  db.days.push({ id, studentId: "s", date, title: "", weekNo: 1, isD2: false, ...(opts.done ? { completedAt: "2026-12-01T00:00:00Z" } : {}), ...(opts.skipped ? { skipped: true } : {}) } as never);
  db.prescriptions.push({ id: rx, dayId: id, studentId: "s", order: 0, exercise: "背蹲", isMain: true, sets: 3, reps: 5, targetRpe: 8, loadMinKg: 0, loadMaxKg: 0, plannedKg: 0, volumeMode: "anchored", maxExtraSets: 0, note: "" } as never);
  for (let i = 0; i < (opts.sets ?? 0); i++) db.sets.push({ id: `x${n++}`, prescriptionId: rx, studentId: "s", setNo: i + 1, isWorking: true, loadKg: 100, reps: 5, rpe: 8, note: "", at: "" });
}

describe("下一個要排的週：看學員最後實際練的週", () => {
  it("12/14 那週練完 → 下一週 12/21，不管今天是哪天", () => {
    const db = empty();
    day(db, "2026-12-14", { sets: 3 }); day(db, "2026-12-16", { done: true });
    expect(lastTrainedWeek(db, "s")).toBe("2026-12-14");
    expect(nextPlanWeek(db, "s", "2026-12-30")).toBe("2026-12-21");
  });
  it("學員晚一週：今天 12/20，但最後練的是 12/07 那週 → 12/14", () => {
    const db = empty();
    day(db, "2026-12-07", { sets: 2 }); day(db, "2026-12-14");
    expect(nextPlanWeek(db, "s", "2026-12-20")).toBe("2026-12-14");
  });
  it("排了但還沒練的週不算；標了「這天沒練」算處理過", () => {
    const db = empty();
    day(db, "2026-12-07", { sets: 1 }); day(db, "2026-12-14", { skipped: true }); day(db, "2026-12-21");
    expect(nextPlanWeek(db, "s", "2026-12-20")).toBe("2026-12-21");
  });
  it("從來沒練過就從今天這週開始", () => {
    const db = empty();
    day(db, "2026-12-28");
    expect(lastTrainedWeek(db, "s")).toBeNull();
    expect(nextPlanWeek(db, "s", "2026-12-20")).toBe("2026-12-14");
  });
});
