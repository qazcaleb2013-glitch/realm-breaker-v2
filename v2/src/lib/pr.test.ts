import { describe, expect, it } from "vitest";
import { trainingPr } from "./pr";
import type { Database, Prescription, SetLog } from "./types";

const rx = { id: "r1", studentId: "s", exercise: "深蹲", isMain: true } as Prescription;
const mk = (id: string, kg: number, reps: number, at: string) => ({ id, prescriptionId: "r1", studentId: "s", isWorking: true, loadKg: kg, reps, at } as SetLog);

describe("trainingPr", () => {
  const db = { prescriptions: [rx], sets: [mk("a", 140, 5, "1"), mk("b", 150, 3, "2")] } as unknown as Database;
  it("beats best at >= reps", () => expect(trainingPr(db, mk("c", 145, 5, "3"), rx)?.prevKg).toBe(140));
  it("not a PR when heavier set at more reps exists", () => expect(trainingPr(db, mk("c", 150, 3, "3"), rx)).toBeNull());
  it("first time is not PR", () => expect(trainingPr({ prescriptions: [rx], sets: [] } as unknown as Database, mk("c", 100, 5, "3"), rx)).toBeNull());
  it("accessory ignored", () => expect(trainingPr(db, mk("c", 300, 5, "3"), { ...rx, isMain: false })).toBeNull());
});
