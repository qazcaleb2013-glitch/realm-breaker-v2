/**
 * 把 data/imports/raw-zhongzhe/*.csv 轉成 data/imports/zhongzhe-history.json。
 * 執行：npx --yes vite-node scripts/import-zhongzhe.ts
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { assignWeeks } from "../src/lib/imports/sheet-log-parser";
import {
  mainLiftForName,
  parseZhongzheTab,
  inferVolumeMode,
} from "../src/lib/imports/zhongzhe-parser";

const RAW = path.join(process.cwd(), "data/imports/raw-zhongzhe");

/** 時間順序：橋接 → 課表 → 高容量 → 綜合 → 基礎 → 工作表8 → 全民運 → 工作表9（傷後） */
const TABS: { tab: string; phase: string }[] = [
  { tab: "橋接週期", phase: "gpp_bridge" },
  { tab: "課表", phase: "high_volume" },
  { tab: "高容量耐受", phase: "high_volume" },
  { tab: "綜合力量補全", phase: "strength_completion" },
  { tab: "基礎力量穩態", phase: "base_strength" },
  { tab: "工作表8", phase: "base_strength" },
  { tab: "全民運", phase: "base_strength" },
  { tab: "工作表9", phase: "gpp_bridge" },
];

const SKIPPED: Record<string, string> = {
  身體紀錄: "改匯入為 readiness（體重／睡眠／靜態心跳）",
  身體紀錄meta: "改匯入為 readiness（體重／腰圍／HRV／睡眠）",
};

function parseBodyDate(raw: string, defaultYear: number): string | null {
  const m = raw.match(/^(\d{1,2})\/(\d{1,2})$/);
  if (!m) return null;
  const month = Number(m[1]);
  const day = Number(m[2]);
  // 身體紀錄跨年：9–12 用 defaultYear，1–8 用 defaultYear+1（若 defaultYear 為紀錄起始年）
  let year = defaultYear;
  if (month < 9) year = defaultYear + 1;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function parseMetaDate(raw: string): string | null {
  const m = raw.match(/^(\d{1,2})\/(\d{1,2})$/);
  if (!m) return null;
  const month = Number(m[1]);
  const day = Number(m[2]);
  // meta 集中在 9–11，對齊最近一個 11 月＝2026
  const year = month >= 9 ? 2025 : 2026;
  // 10/29–11/4 與今日 2026-11-05 接近 → 視為 2026
  if (month === 10 || month === 11) return `2026-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  if (month === 9) return `2025-09-${String(day).padStart(2, "0")}`;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

const bodyText = readFileSync(path.join(RAW, "身體紀錄.csv"), "utf8");
const metaText = readFileSync(path.join(RAW, "身體紀錄meta.csv"), "utf8");

const bodyRows = bodyText
  .split(/\r?\n/)
  .map((l) => l.split(","))
  .filter((r) => /^\d+\/\d+$/.test(r[0] ?? ""));
const bodyComposition = bodyRows.map((r) => {
  const date = parseBodyDate(r[0], 2025);
  const hr = Number(r[1]);
  const sleep = Number(r[2]);
  const feel = r[4] ?? "";
  const bw = Number(r[5]);
  return {
    date: date!,
    sheetDate: r[0],
    restingHrBpm: Number.isFinite(hr) ? hr : null,
    sleepHours: Number.isFinite(sleep) ? sleep : null,
    feel,
    bodyweightKg: Number.isFinite(bw) ? bw : null,
    source: "身體紀錄" as const,
  };
});

const metaRows = metaText
  .split(/\r?\n/)
  .map((l) => l.split(","))
  .filter((r) => /^\d+\/\d+$/.test((r[0] ?? "").trim()) || /^\d+\/\d+$/.test((r[0] ?? "").replace(/^\s*,/, "")));
// meta header: ,體重,腰圍,... so date is col0 when present
const metaParsed = metaText
  .split(/\r?\n/)
  .map((l) => l.split(",").map((c) => c.trim()))
  .filter((r) => /^\d+\/\d+$/.test(r[0] ?? ""));
const metaComposition = metaParsed.map((r) => {
  const date = parseMetaDate(r[0])!;
  return {
    date,
    sheetDate: r[0],
    bodyweightKg: Number(r[1]) || null,
    waistCm: Number(r[2]) || null,
    sleepHours: Number(r[3]) || null,
    restingHrBpm: Number(r[5]) || null,
    hrvMs: Number(r[6]) || null,
    source: "身體紀錄meta" as const,
  };
});

const tabs = TABS.map(({ tab, phase }, i) => {
  const text = readFileSync(path.join(RAW, `${tab}.csv`), "utf8");
  const { sessions, format } = parseZhongzheTab(tab, text);
  // annotate volumeMode on exercises via notes for seed
  for (const s of sessions) {
    for (const e of s.exercises) {
      const mode = inferVolumeMode(e);
      if (mode === "capacity" && !e.notes.some((n) => n.includes("volumeMode"))) {
        e.notes.push("volumeMode:capacity");
      }
    }
  }
  return { tab, phase, segment: i + 1, format, sessions };
});

const sessionCount = tabs.reduce((s, t) => s + t.sessions.length, 0);
const setCount = tabs.reduce(
  (s, t) => s + t.sessions.reduce((a, x) => a + x.exercises.reduce((b, e) => b + e.sets.length, 0), 0),
  0,
);

const out = {
  source: {
    spreadsheet: "仲哲",
    spreadsheetId: "14gERc0vcekcq9-LABbKwnRSMyRBTpZrPPrxzymp-5zQ",
    exportedAt: "2026-11-05",
  },
  skippedTabs: SKIPPED,
  datesApproximate: true,
  dateNote: "訓練日期依分頁與週次順序推估（原表幾乎無日期）；身體紀錄使用表內月日並推估年份",
  stats: { tabs: tabs.length, sessions: sessionCount, sets: setCount },
  bodyComposition,
  metaComposition,
  tabs,
};

writeFileSync(path.join(process.cwd(), "data/imports/zhongzhe-history.json"), JSON.stringify(out, null, 1));
console.log(JSON.stringify(out.stats));
const weeks = assignWeeks(tabs.flatMap((t) => t.sessions));
console.log("global weeks", (weeks.at(-1) ?? -1) + 1);
for (const t of tabs) {
  const main = t.sessions.flatMap((s) => s.exercises).filter((e) => mainLiftForName(e.exercise)).length;
  console.log(
    t.tab,
    t.phase,
    t.format,
    "sessions",
    t.sessions.length,
    "weeksInTab",
    new Set(t.sessions.map((s) => s.weekIndex)).size,
    "mainEx",
    main,
  );
}
