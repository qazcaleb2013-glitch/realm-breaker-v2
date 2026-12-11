import { describe, expect, it } from "vitest";
import { renameStudent } from "./rename-student";
import type { Database } from "./types";

const base = () => ({
  users: [
    { id: "u1", email: "a@x", passwordHash: "", name: "舊名", role: "student", profileId: "s1" },
    { id: "u2", email: "c@x", passwordHash: "", name: "教練", role: "coach", profileId: "c1" },
  ],
  students: [{ id: "s1", coachId: "c1", name: "舊名", active: true, coachNote: "" }],
  threads: [
    { id: "t1", studentId: "s1", authorRole: "student", authorName: "舊名", text: "hi", at: "" },
    { id: "t2", studentId: "s1", authorRole: "coach", authorName: "教練", text: "ok", at: "" },
  ],
}) as unknown as Database;

describe("renameStudent", () => {
  it("學員資料、登入帳號、學員留言署名一起改，教練留言不動", () => {
    const db = base();
    expect(renameStudent(db, "c1", "s1", "新名")).toBe(true);
    expect(db.students[0].name).toBe("新名");
    expect(db.users[0].name).toBe("新名");
    expect(db.users[1].name).toBe("教練");
    expect(db.threads[0].authorName).toBe("新名");
    expect(db.threads[1].authorName).toBe("教練");
  });

  it("不是自己的學員不能改", () => {
    const db = base();
    expect(renameStudent(db, "c2", "s1", "新名")).toBe(false);
    expect(db.students[0].name).toBe("舊名");
  });
});
