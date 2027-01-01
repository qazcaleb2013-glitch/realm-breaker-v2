import { readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { COACH_GROUPS, COACH_TABS, STUDENT_DRAWER, STUDENT_GROUPS, STUDENT_TABS, coachDrawer, studentMenuActive } from "@/lib/nav";

/** 找出 src/app/<role> 底下每一個 page.tsx 對應的網址（不含動態路由）。 */
function routesOf(role: "student" | "coach"): string[] {
  const root = path.join(process.cwd(), "src", "app", role);
  const out: string[] = [];
  const walk = (dir: string, prefix: string) => {
    for (const name of readdirSync(dir)) {
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) {
        if (name.startsWith("[")) continue;
        walk(full, `${prefix}/${name}`);
      } else if (name === "page.tsx") {
        out.push(prefix);
      }
    }
  };
  walk(root, `/${role}`);
  return out.sort();
}

const bare = (href: string) => href.split("?")[0];

describe("學員導覽（RB-16）", () => {
  it("底部漂浮分頁是今天、紀錄、進度 3 頁籤", () => {
    expect(STUDENT_TABS.map((t) => t.label)).toEqual(["今天", "紀錄", "進度"]);
  });

  it("每一個學員頁面都在抽屜裡找得到，功能沒有少", () => {
    const drawer = new Set(STUDENT_DRAWER.map((d) => bare(d.href)));
    for (const r of routesOf("student")) expect(drawer.has(r), r).toBe(true);
  });

  it("抽屜分成訓練與其他兩組，學習和設定在其他", () => {
    expect(new Set(STUDENT_DRAWER.map((d) => d.group))).toEqual(new Set(Object.values(STUDENT_GROUPS)));
    expect(STUDENT_DRAWER.filter((d) => d.group === STUDENT_GROUPS.main).map((d) => d.label)).toEqual(["今天", "身體狀態", "紀錄", "進度"]);
    expect(STUDENT_DRAWER.filter((d) => d.group === STUDENT_GROUPS.more).map((d) => d.label)).toEqual(["學習", "我的設定"]);
  });

  it("抽屜專屬頁面判定正確", () => {
    expect(studentMenuActive("/student/technique")).toBe(true);
    expect(studentMenuActive("/student/settings")).toBe(true);
    expect(studentMenuActive("/student/progress")).toBe(false);
    expect(studentMenuActive("/student")).toBe(false);
    expect(studentMenuActive("/student/checkin")).toBe(false);
  });

  it("晨檢頁算在今天分頁底下", () => {
    expect(STUDENT_TABS[0].match("/student/checkin")).toBe(true);
  });
});

describe("教練導覽（RB-16）", () => {
  // 這兩頁是從頁面內的連結進去的工具頁（舊課表匯入、找回課表），原本就不在選單裡。
  const UTILITY = new Set(["/coach/history", "/coach/recover"]);

  it("底部漂浮分頁維持總覽、學員、排課 3 頁籤", () => {
    expect(COACH_TABS.map((t) => t.label)).toEqual(["總覽", "學員", "排課"]);
  });

  it("功能全開時每一個教練頁面都在抽屜裡", () => {
    const drawer = new Set(coachDrawer({ video: true, leaderboard: true }).map((d) => bare(d.href)));
    for (const r of routesOf("coach")) {
      if (UTILITY.has(r)) continue;
      expect(drawer.has(r), r).toBe(true);
    }
  });

  it("預設（影片與排行關閉）保留原本 7 個入口，名稱不變", () => {
    const items = coachDrawer();
    expect(items.map((d) => d.label).sort()).toEqual(["動作庫", "學員", "排課", "方法論", "簡報", "總覽", "週報"].sort());
    expect(new Set(items.map((d) => d.href)).size).toBe(items.length);
  });

  it("每天用的放上面一組，工具與參考放下面一組", () => {
    const items = coachDrawer();
    expect(items.filter((d) => d.group === COACH_GROUPS.main).map((d) => d.label)).toEqual(["總覽", "學員", "排課", "週報"]);
    expect(items.filter((d) => d.group === COACH_GROUPS.more).map((d) => d.label)).toEqual(["動作庫", "簡報", "方法論"]);
    const firstMore = items.findIndex((d) => d.group === COACH_GROUPS.more);
    expect(items.slice(firstMore).every((d) => d.group === COACH_GROUPS.more)).toBe(true);
  });

  it("學員分頁只在 /coach 亮，不會在 /coach/plan 一起亮", () => {
    const students = coachDrawer().find((d) => d.label === "學員")!;
    expect(students.match("/coach")).toBe(true);
    expect(students.match("/coach/plan")).toBe(false);
  });
});
