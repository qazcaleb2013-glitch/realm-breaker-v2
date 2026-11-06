import { describe, expect, it } from "vitest";
import type { StudentProfile } from "@/lib/domain";
import { applyProfileSave, emptyProfile, missingFields, needsOnboarding, openProfileGate } from "@/lib/profile";

function filled(overrides: Partial<StudentProfile> = {}): StudentProfile {
  const profile = emptyProfile();
  profile.heightCm = 170;
  profile.bodyweightKg = 80;
  profile.trainingYears = 2;
  profile.workType = "久坐";
  profile.trainingHistory = "健力 2 年";
  profile.injuryHistory = "無";
  profile.squat = { prKg: 180, set3Kg: 160, set5Kg: 140 };
  profile.bench = { prKg: 120, set3Kg: 100, set5Kg: 90 };
  profile.deadlift = { prKg: 200, set3Kg: 180, set5Kg: 160 };
  return { ...profile, ...overrides };
}

describe("needsOnboarding", () => {
  it("forces a new account whose required fields are empty", () => {
    expect(missingFields(emptyProfile()).length).toBeGreaterThan(0);
    expect(needsOnboarding(emptyProfile())).toBe(true);
  });

  it("does not force when required fields are already complete", () => {
    expect(needsOnboarding(filled())).toBe(false);
  });

  it("still offers the gate after a partial save until the form has been seen", () => {
    const saved = applyProfileSave(emptyProfile(), undefined, new Date("2026-11-06T00:00:00.000Z"));
    expect(saved.savedAt).toBe("2026-11-06T00:00:00.000Z");
    expect(saved.completedAt).toBeNull();
    expect(needsOnboarding(saved)).toBe(true);
    expect(needsOnboarding(saved, "2026-11-06T00:01:00.000Z")).toBe(false);
  });

  it("does not show again after the form has been seen, even when required fields are missing", () => {
    expect(needsOnboarding(emptyProfile(), "2026-11-06T00:00:00.000Z")).toBe(false);
  });

  it("stops forever after one complete save", () => {
    const saved = applyProfileSave(filled(), undefined, new Date("2026-11-06T00:00:00.000Z"));
    expect(saved.completedAt).toBe("2026-11-06T00:00:00.000Z");
    expect(needsOnboarding(saved)).toBe(false);
  });

  it("does not bring the gate back when a completed profile is later edited incomplete", () => {
    const done = applyProfileSave(filled(), undefined, new Date("2026-11-06T00:00:00.000Z"));
    const edited = applyProfileSave(
      filled({ injuryHistory: "", completedAt: done.completedAt }),
      done,
      new Date("2026-11-07T00:00:00.000Z"),
    );
    expect(edited.completedAt).toBe(done.completedAt);
    expect(missingFields(edited)).toContain("傷病史");
    expect(needsOnboarding(edited)).toBe(false);
  });

  it("treats a legacy complete profile without completedAt as finished", () => {
    const legacy = filled();
    delete legacy.completedAt;
    expect(needsOnboarding(legacy)).toBe(false);
  });
});

describe("openProfileGate", () => {
  const now = new Date("2026-11-06T03:00:00.000Z");

  it("shows once for a first visit and records that it was seen", () => {
    const opened = openProfileGate(null, emptyProfile(), now);
    expect(opened).toEqual({ showNow: true, seenAt: "2026-11-06T03:00:00.000Z" });
    expect(openProfileGate(opened.seenAt, emptyProfile(), now)).toEqual({
      showNow: false,
      seenAt: "2026-11-06T03:00:00.000Z",
    });
  });

  it("does not stamp or show when the profile is already complete", () => {
    expect(openProfileGate(null, filled(), now)).toEqual({ showNow: false, seenAt: null });
  });

  it("keeps an existing seen timestamp and does not show", () => {
    expect(openProfileGate("2026-11-01T00:00:00.000Z", emptyProfile(), now)).toEqual({
      showNow: false,
      seenAt: "2026-11-01T00:00:00.000Z",
    });
  });
});
