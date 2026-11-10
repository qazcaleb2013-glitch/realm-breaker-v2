import { describe, expect, it } from "vitest";
import { exerciseCategory, explicitCategory, stripClass } from "@/lib/exercise-category";

describe("exercise category", () => {
  it("keeps an explicit label and otherwise defaults main, isolation, accessory", () => {
    expect(explicitCategory("深蹲")).toBeNull();
    expect(explicitCategory("側平舉 隔離")).toBe("isolation");
    expect(exerciseCategory({ category: "isolation", isMainLift: true, exercise: "深蹲" })).toBe("isolation");
    expect(exerciseCategory({ isMainLift: true, exercise: "低槓深蹲" })).toBe("main");
    expect(exerciseCategory({ isMainLift: false, exercise: "啞鈴側平舉" })).toBe("isolation");
    expect(exerciseCategory({ isMainLift: false, exercise: "坐姿划船" })).toBe("accessory");
    expect(stripClass("main")).toBe("rb-strip-main");
    expect(stripClass("accessory")).toBe("rb-strip-accessory");
    expect(stripClass("isolation")).toBe("rb-strip-isolation");
  });
});
