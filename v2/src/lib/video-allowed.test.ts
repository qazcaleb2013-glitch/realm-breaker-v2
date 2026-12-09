import { describe, expect, it } from "vitest";
import { videoAllowedFor } from "@/lib/videos";
import type { Database } from "@/lib/types";

const db = { students: [{ id: "s", coachId: "c", name: "x", active: true, coachNote: "" }] } as unknown as Database;

describe("videoAllowedFor", () => {
  it("深蹲／臥推／硬舉類主項可以上傳", () => {
    for (const exercise of ["高槓深蹲", "窄距臥推", "傳統硬舉", "Ssb槓深蹲", "RDL", "背蹲", "賽式臥推"]) expect(videoAllowedFor(db, "s", { isMain: true, exercise })).toBe(true);
  });
  it("輔助項不行", () => {
    for (const exercise of ["啞鈴平板臥推", "單腿腿推", "引體向上", "腿屈伸"]) expect(videoAllowedFor(db, "s", { isMain: false, exercise })).toBe(false);
    expect(videoAllowedFor(db, "s", { isMain: true, exercise: "站姿肩推" })).toBe(false);
  });
});
