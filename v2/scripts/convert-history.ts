/**
 * 把 data/history/raw/<key>/*.json（Google 試算表各分頁的儲存格，NN__分頁名.json）整理成 data/history/<key>.json。
 * 執行：npx vite-node scripts/convert-history.ts
 *
 * 分頁順序 = 試算表裡的順序（越後面越新），但「本週（原始 11/17）」是網站接手前最後一份課表，排最後；
 * 如果它的課大多已經出現在其他分頁（複本），就不重複匯入。
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { HistoryBody, HistoryFile, HistoryTab } from "../src/lib/history-import";
import { parseBodyTab, parseTab, sessionFingerprint, type ParseOptions } from "../src/lib/history-sheet-parser";

const ROOT = path.join(process.cwd(), "data/history");
const EXPORTED_AT = "2026-12-11";
const LATEST = "本週（原始 11_17）";

interface Source { key: string; name: string; spreadsheetId: string; options?: Record<string, ParseOptions>; skip?: string[] }

export const SOURCES: Source[] = [
  { key: "xiaolu", name: "小呂", spreadsheetId: "1519ZbFVq6JzVM7-WVvpE96d6xq9M3xt4hM3bVrEgaKc" },
  { key: "zonghan", name: "宗翰", spreadsheetId: "13SolXV3WP_4NPNIvrE_sms5Pf-RGG3flsKgrBWOIZDY" },
  {
    key: "jiahong", name: "家宏", spreadsheetId: "1-_ZGfayGQj33vMLYyvjyaGh5CJGtZ2Ool-FuqkL2aNA",
    // 工作表9 上面沒有表頭，右邊又貼了一張計畫表
    options: { "工作表9": { maxCol: 8, columns: { label: -1, exercise: 2, sets: 3, reps: 4, plannedLoad: 5, targetRpe: 6, actualLoad: 7 } } },
  },
  { key: "lo", name: "Lo", spreadsheetId: "1-lr4yWIhFK9Pt27GxYyBDxB8pQhBQKz_9ddv2Ql5WMo" },
  { key: "weixuan", name: "維軒", spreadsheetId: "1-umDJINee47Hvc_Z1kUCrbsJ8xh8qmSZlqUFUeD7tY4" },
  { key: "jingwei", name: "景威", spreadsheetId: "1-Kyi8yfSG3S05AaWY1-iAmBoJsfHTrg69w6T79Ox4Ng" },
  { key: "bocan", name: "伯燦", spreadsheetId: "10lnacPQtgUWQEhiMvlDJldJ1CG4uXB3qqH2mzH2f0o8" },
  { key: "gibson", name: "Gibson", spreadsheetId: "161nJ7UynECrYGWstQGv__upvKSiRLIiDm-2rZgSsA2w" },
  { key: "yuanrong", name: "垣融", spreadsheetId: "119DdTxLRlOcUE2HabGPV0_Vn37YkxXxhN9Aa_J8NC4U" },
  { key: "cheuklun", name: "Cheuk lun Wu", spreadsheetId: "14rbloSNWJb3IPWi0C7ZY_G5nH2UDNyIMCXHrzOIAWtg" },
  { key: "weiyang", name: "維洋", spreadsheetId: "148Daq69HrXojc2m4fRkteeE-jvAzam-tsBLs0PAoD0s" },
  { key: "shuya", name: "書亞", spreadsheetId: "10uy3DuavFtXPFEz_9w0zxoVMLAHpRocOr9vBN-GcAkY" },
  { key: "jianying", name: "簡穎", spreadsheetId: "12CCnjkse5XhMTD7YJfTJGyhRXRzpi647cJozjFkJPb0" },
  { key: "liaofan", name: "了帆", spreadsheetId: "1xNvTzHcoDeJD8GwqG_iDSbOn_Z-yowLU", skip: ["總覽", "12週總表"] },
  { key: "xinhong", name: "信宏", spreadsheetId: "1BNvqa7T7DHt2WKTEVeU-Wu9SterN2tf3" },
  { key: "xinjia", name: "信嘉", spreadsheetId: "11l83qXCaHGIBpav2115dWEhNc6OoAU9Zt4yHUw3sK0U" },
  { key: "junyang", name: "俊揚", spreadsheetId: "11ALjzoL5WgU3mHaYLpPOLo6zCRgQQuEcGY_3Ro6fgRA" },
];

const keyOnly = process.argv[2];
for (const src of SOURCES.filter((s) => !keyOnly || s.key === keyOnly)) {
  const dir = path.join(ROOT, "raw", src.key);
  const files = readdirSync(dir).filter((f) => f.endsWith(".json")).sort();
  const tabs: HistoryTab[] = [];
  const body: HistoryBody[] = [];
  let skippedNoYear = 0;
  const report: string[] = [];
  let latest: HistoryTab | null = null;
  for (const f of files) {
    const tabName = f.replace(/^\d+__/, "").replace(/\.json$/, "");
    if (src.skip?.includes(tabName)) continue;
    const rows = JSON.parse(readFileSync(path.join(dir, f), "utf8")) as unknown[][];
    const parsed = parseTab(tabName.replace(/_/g, "/"), rows, src.options?.[tabName]);
    const b = parseBodyTab(rows);
    body.push(...b.body);
    skippedNoYear += b.skippedNoYear;
    if (!parsed.sessions.length) {
      if (b.body.length || b.skippedNoYear) report.push(`${tabName}: 身體紀錄 ${b.body.length} 筆（沒年份略過 ${b.skippedNoYear}）`);
      else report.push(`${tabName}: 沒有可匯入的課`);
      continue;
    }
    const { actualMode, ...tab } = parsed;
    report.push(`${tabName}: ${tab.sessions.length} 堂${actualMode ? "（依實際重量）" : ""}`);
    if (tabName === LATEST) latest = tab;
    else tabs.push(tab);
  }
  if (latest) {
    const seen = new Set(tabs.flatMap((t) => t.sessions.map(sessionFingerprint)));
    const dup = latest.sessions.filter((s) => seen.has(sessionFingerprint(s))).length;
    if (dup / latest.sessions.length >= 0.6) report.push(`${LATEST}: ${dup}/${latest.sessions.length} 堂和其他分頁重複，不匯入`);
    else tabs.push(latest);
  }
  const out: HistoryFile & { stats: Record<string, number>; skippedBodyNoYear: number } = {
    key: src.key,
    name: src.name,
    source: { spreadsheet: src.name, spreadsheetId: src.spreadsheetId, exportedAt: EXPORTED_AT },
    datesApproximate: true,
    stats: {
      tabs: tabs.length,
      sessions: tabs.reduce((n, t) => n + t.sessions.length, 0),
      sets: tabs.reduce((n, t) => n + t.sessions.reduce((a, s) => a + s.exercises.reduce((b2, e) => b2 + e.sets.length, 0), 0), 0),
      loggedRpe: tabs.reduce((n, t) => n + t.sessions.reduce((a, s) => a + s.exercises.reduce((b2, e) => b2 + e.sets.filter((x) => x.rpe).length, 0), 0), 0),
    },
    skippedBodyNoYear: skippedNoYear,
    tabs,
    body: body.sort((a, b2) => a.date.localeCompare(b2.date)),
  };
  writeFileSync(path.join(ROOT, `${src.key}.json`), JSON.stringify(out));
  console.log(`== ${src.key} ${src.name}`, JSON.stringify(out.stats), `body ${out.body.length}`);
  for (const line of report) console.log("   ", line);
}
