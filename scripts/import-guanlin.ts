/**
 * 把 data/imports/raw/*.csv（由 Google 試算表「冠霖」各分頁匯出）轉成
 * data/imports/guanlin-history.json。執行：npx vite-node scripts/import-guanlin.ts
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { assignWeeks, parseCsv, parseTab, mainLiftForName } from "../src/lib/imports/sheet-log-parser";

const RAW = path.join(process.cwd(), "data/imports/raw");
// 依試算表分頁順序視為時間順序
const TABS = [
  "工作表1", "工作表2", "工作表3", "工作表4", "工作表5", "工作表6",
  "不要尻太多天", "還是不能尻太多次", "人妻系列", "少婦系列", "恢復練",
  "大跳一場", "哈梅內衣的天堂生活", "工作表14",
];
const SKIPPED = { "備賽": "只有表頭與 1，沒有訓練資料", "體成分紀錄": "改匯入為體重／腰圍／睡眠（readiness）" };

const tabs = TABS.map((tab, i) => {
  const sessions = parseTab(tab, parseCsv(readFileSync(path.join(RAW, `${tab}.csv`), "utf8")));
  return { tab, segment: i + 1, sessions };
});

const body = parseCsv(readFileSync(path.join(RAW, "體成分紀錄.csv"), "utf8")).filter((r) => /^\d+\/\d+$/.test(r[0]));
const bodyComposition = body.map((r) => ({
  date: r[0],
  bodyweightKg: Number(r[1]) || null,
  waistCm: Number(r[2].replace(/cm/i, "")) || null,
  sleepHours: Number(r[5]) || null,
  steps: Number(r[6]) || null,
}));

const sessionCount = tabs.reduce((s, t) => s + t.sessions.length, 0);
const setCount = tabs.reduce((s, t) => s + t.sessions.reduce((a, x) => a + x.exercises.reduce((b, e) => b + e.sets.length, 0), 0), 0);
const out = {
  source: { spreadsheet: "冠霖", spreadsheetId: "18NzdiCzRSA_Zg3jzkIDNd8KeLoS35_AEURHbtWzx4Bs", exportedAt: "2026-11-05" },
  skippedTabs: SKIPPED,
  datesApproximate: true,
  stats: { tabs: tabs.length, sessions: sessionCount, sets: setCount },
  bodyComposition,
  tabs,
};
writeFileSync(path.join(process.cwd(), "data/imports/guanlin-history.json"), JSON.stringify(out, null, 1));
console.log(JSON.stringify(out.stats), "weeks", assignWeeks(tabs.flatMap((t) => t.sessions)).at(-1)! + 1);
for (const t of tabs) {
  const main = t.sessions.flatMap((s) => s.exercises).filter((e) => mainLiftForName(e.exercise)).length;
  console.log(t.tab, "sessions", t.sessions.length, "weeks", new Set(t.sessions.map((s) => s.weekIndex)).size, "main ex", main);
}
