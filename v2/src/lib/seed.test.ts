import bcrypt from "bcryptjs";
import { afterEach, describe, expect, it } from "vitest";
import { ensureAccounts } from "./seed";
import type { Database } from "./types";

const empty = (): Database => ({ users: [], coaches: [], students: [], days: [], prescriptions: [], sets: [], adjustments: [], readiness: [], threads: [], cycles: [], videos: [] });
const keys = ["COACH_EMAIL", "COACH_PASSWORD", "STUDENT_EMAIL", "STUDENT_PASSWORD", "STUDENT_NAME"] as const;
afterEach(() => keys.forEach((k) => delete process.env[k]));

describe("ensureAccounts", () => {
  it("建立教練與學員，學員綁在教練底下，密碼只存雜湊", () => {
    process.env.COACH_EMAIL = "Coach@Example.com";
    process.env.COACH_PASSWORD = "c-pass";
    process.env.STUDENT_EMAIL = "stu@example.com";
    process.env.STUDENT_PASSWORD = "s-pass";
    process.env.STUDENT_NAME = "小明";
    const db = empty();
    expect(ensureAccounts(db)).toBe(true);
    const coach = db.users.find((u) => u.role === "coach")!;
    const student = db.users.find((u) => u.role === "student")!;
    expect(coach.email).toBe("coach@example.com");
    expect(student.profileId).toBe(db.students[0].id);
    expect(db.students[0].coachId).toBe(db.coaches[0].id);
    expect(db.students[0].name).toBe("小明");
    expect(student.passwordHash).not.toContain("s-pass");
    expect(bcrypt.compareSync("s-pass", student.passwordHash)).toBe(true);
  });

  it("已存在的帳號不重建，再次呼叫沒有改動", () => {
    process.env.STUDENT_EMAIL = "stu@example.com";
    process.env.STUDENT_PASSWORD = "s-pass";
    const db = empty();
    ensureAccounts(db);
    expect(ensureAccounts(db)).toBe(false);
    expect(db.users.filter((u) => u.role === "student")).toHaveLength(1);
  });

  it("學員密碼沒設定就不建立學員", () => {
    process.env.STUDENT_EMAIL = "";
    process.env.STUDENT_PASSWORD = "";
    process.env.COACH_EMAIL = "c@example.com";
    process.env.COACH_PASSWORD = "c-pass";
    const db = empty();
    ensureAccounts(db);
    expect(db.users.some((u) => u.role === "student")).toBe(false);
  });
});

describe("穩定 ID", () => {
  it("同樣的 email 在不同資料庫得到同樣的 ID（多實例登入才不會失效）", () => {
    process.env.COACH_EMAIL = "c@example.com";
    process.env.COACH_PASSWORD = "c-pass";
    process.env.STUDENT_EMAIL = "s@example.com";
    process.env.STUDENT_PASSWORD = "s-pass";
    const a = empty(), b = empty();
    ensureAccounts(a);
    ensureAccounts(b);
    expect(a.users.map((u) => u.id)).toEqual(b.users.map((u) => u.id));
    expect(a.students[0].id).toBe(b.students[0].id);
  });
});

describe("密碼同步", () => {
  it("syncPasswords 會把既有帳號改成新密碼；預設不改", () => {
    process.env.STUDENT_EMAIL = "s@example.com";
    process.env.STUDENT_PASSWORD = "old-pass";
    const db = empty();
    ensureAccounts(db);
    process.env.STUDENT_PASSWORD = "666666";
    expect(ensureAccounts(db)).toBe(false);
    const hash = () => db.users.find((u) => u.email === "s@example.com")!.passwordHash;
    expect(bcrypt.compareSync("old-pass", hash())).toBe(true);
    expect(ensureAccounts(db, { syncPasswords: true })).toBe(true);
    expect(bcrypt.compareSync("666666", hash())).toBe(true);
  });
});
