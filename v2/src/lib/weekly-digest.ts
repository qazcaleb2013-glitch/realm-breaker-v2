import { LIFT_LABEL, liftOf, type Lift } from "@/lib/analytics";
import { cycleWeekOf } from "@/lib/cycles";
import { addDays, weekStart } from "@/lib/dates";
import { libraryFor, toCompetitionKg } from "@/lib/exercise-library";
import { FATIGUE_LABEL, studentFatigue, summarizeFatigue, type FatigueLevel } from "@/lib/fatigue";
import { planStatusFor, type PlanLight } from "@/lib/plan-status";
import { dayStatus } from "@/lib/program";
import { CURVE_STATUS_LABEL, buildCurveReport, type CurveWeek } from "@/lib/progression-curve";
import { MODE_LABEL, profileText, setsText, type ModeKind } from "@/lib/progression-mode";
import type { Database } from "@/lib/types";

/**
 * 每週統整：每位學員這週的回報、主項重量推進、整體容量推進、下週推進看法。
 * 給排程任務（每週六自動整理）讀的資料，由 cron 存成雲端硬碟上的小檔案，排程任務不用登入網站就讀得到。
 *
 * 主項的強度、相對強度、推進模式（擴容／換重量／穩住／轉換）和下週建議全部沿用推進曲線（progression-curve、
 * progression-mode），和教練排課頁看到的是同一套判斷，不另訂固定數值。這裡只多加總容量和學員的回報。
 * 只產生看法，**不會改課表**。純函式。
 */

export const DIGEST_VERSION = 1;

export interface DigestLiftWeek {
  /** 最重的正式組（kg，變化式已折回比賽動作） */
  topKg: number;
  topReps: number;
  topRpe: number | null;
  topTargetRpe: number | null;
  /** 平均強度：正式組平均重量 */
  avgKg: number;
  /** 相對強度：頂組 ÷ 當週估計 1RM（%） */
  relIntensityPct: number | null;
  estOneRmKg: number | null;
  workingSets: number;
  prescribedSets: number;
  /** 正式組平均 RPE − 目標 */
  avgRpeGap: number | null;
}

export interface DigestLift {
  lift: Lift;
  label: string;
  thisWeek: DigestLiftWeek | null;
  lastWeek: DigestLiftWeek | null;
  /** 和上週比：最重組、平均強度的 %，組數差 */
  change: { topKgPct: number | null; avgKgPct: number | null; sets: number | null };
  /** 推進曲線狀態（在曲線上／還有空間／超出目標／疲勞訊號／停滯） */
  status: string;
  /** 下週推進模式 */
  mode: { kind: ModeKind; label: string; reasons: string[] };
  /** 下週建議：頂組重量與 %（0＝重量不動）、組數範圍；本週沒練就 null */
  nextWeek: { loadKg: number; ratePct: number; reps: number; targetRpe: number | null; setsText: string | null; basis: string } | null;
  /** 他自己過去的推進輪廓 */
  profile: string[];
  /** 推進後的反應（完成組數、RPE 偏差、拒絕調整、備註） */
  responses: string[];
}

export interface DigestVolume {
  /** 正式組總噸位（重量 × 次數，kg）：所有動作 */
  totalKg: number;
  /** 三大項（含變化式折回）的噸位 */
  mainKg: number;
  workingSets: number;
  mainSets: number;
}

export interface DigestStudent {
  id: string;
  name: string;
  cycle: { name: string; weekNo: number; weeks: number } | null;
  days: { planned: number; done: number; skipped: number; notYet: string[] };
  volume: {
    thisWeek: DigestVolume;
    lastWeek: DigestVolume;
    /** 本週總噸位和上週比 %；上週沒資料就 null */
    changePct: number | null;
    /** 前 4 週（有練的週）平均總噸位，和本週 ÷ 平均 */
    avg4Kg: number | null;
    ratioToAvg4: number | null;
  };
  /** 整堂課感覺（sRPE）平均、分鐘總和 */
  session: { avgSessionRpe: number | null; minutes: number | null };
  lifts: DigestLift[];
  /** 恢復數據和前 3 週比（HRV、靜態心跳、睡眠） */
  recovery: string[];
  pains: { date: string; area: string; side: string | null; level: number; note: string }[];
  notes: { date: string; text: string }[];
  prs: string[];
  /** 下週已經排好的主項（還沒排就是空的） */
  nextWeekPlanned: { lift: string; sets: number; kgRange: string | null }[];
  /** 本週整體疲勞（和他自己前 4 週比） */
  fatigue: { level: FatigueLevel; reasons: string[] };
  /** 下週排課燈號 */
  nextWeekStatus: { light: PlanLight; missingDayNos: number[]; emptyDayNos: number[] };
  /** 整體容量的提示（依噸位和前 4 週平均、各主項模式），給整體評估參考 */
  volumeHint: string;
}

export interface WeeklyDigest {
  version: number;
  generatedAt: string;
  /** 本週週一～週日 */
  week: string;
  end: string;
  /** 統整算到哪一天（含） */
  asOf: string;
  students: DigestStudent[];
}

const round1 = (n: number) => Math.round(n * 10) / 10;
const pct = (to: number, from: number) => (from > 0 ? round1(((to - from) / from) * 100) : null);
const signed = (n: number) => `${n > 0 ? "+" : ""}${n}`;
const md = (d: string) => d.slice(5).replace("-", "/");

/** 推進曲線和推進模式是從「排下週」的角度寫的：它們說的「上週」就是統整的本週。 */
const thisWeekWording = (text: string) => text.replaceAll("上週", "本週");

const PAIN_AREA: Record<string, string> = {
  neck: "頸", shoulder: "肩", elbow: "肘", wrist: "腕", upperBack: "上背", lowerBack: "下背", hip: "髖", knee: "膝", ankle: "踝", other: "其他",
};
const PAIN_SIDE: Record<string, string> = { L: "左", R: "右", both: "兩側" };

function volumeOf(db: Database, studentId: string, from: string, to: string, lib: ReturnType<typeof libraryFor>): DigestVolume {
  const days = new Set(db.days.filter((d) => d.studentId === studentId && d.date >= from && d.date <= to).map((d) => d.id));
  const rx = new Map(db.prescriptions.filter((p) => p.studentId === studentId && days.has(p.dayId)).map((p) => [p.id, p]));
  const v: DigestVolume = { totalKg: 0, mainKg: 0, workingSets: 0, mainSets: 0 };
  for (const s of db.sets) {
    if (s.studentId !== studentId || !s.isWorking || s.isTest) continue;
    const p = rx.get(s.prescriptionId);
    if (!p) continue;
    v.workingSets += 1;
    const exercise = s.substitute || p.exercise;
    const conv = s.substitute ? null : toCompetitionKg(lib, exercise, s.loadKg);
    const lift = s.substitute ? null : conv?.lift ?? liftOf(exercise);
    if (lift && p.isMain) v.mainSets += 1;
    if (!(s.loadKg > 0) || !(s.reps >= 1)) continue;
    const kg = s.loadKg * s.reps;
    v.totalKg += kg;
    if (lift && p.isMain) v.mainKg += (conv ? conv.kg : s.loadKg) * s.reps;
  }
  return { ...v, totalKg: Math.round(v.totalKg), mainKg: Math.round(v.mainKg) };
}

const toWeek = (w: CurveWeek | undefined): DigestLiftWeek | null =>
  w
    ? {
        topKg: w.maxKg, topReps: w.topReps, topRpe: w.topRpe, topTargetRpe: w.topTargetRpe, avgKg: w.avgKg,
        relIntensityPct: w.relIntensity, estOneRmKg: w.topE1rm, workingSets: w.workingSets, prescribedSets: w.prescribedSets, avgRpeGap: w.avgRpeGap,
      }
    : null;

function volumeHint(v: DigestStudent["volume"], lifts: DigestLift[]): string {
  const parts: string[] = [];
  if (v.ratioToAvg4 !== null) {
    const r = v.ratioToAvg4;
    if (r >= 1.3) parts.push(`本週總噸位是前 4 週平均的 ${r} 倍，容量跳得多，下週總容量先不再往上加`);
    else if (r <= 0.7) parts.push(`本週總噸位只有前 4 週平均的 ${r} 倍（練得少或還沒練完），先確認原因再決定要不要補回`);
    else parts.push(`本週總噸位是前 4 週平均的 ${r} 倍，在平常範圍`);
  } else if (v.changePct !== null) parts.push(`本週總噸位比上週 ${signed(v.changePct)}%（前 4 週紀錄不夠，沒有平均可比）`);
  else parts.push("沒有上週的紀錄可比");
  const hold = lifts.filter((l) => l.mode.kind === "hold" || l.mode.kind === "pivot").map((l) => l.label);
  const grow = lifts.filter((l) => l.mode.kind === "volume").map((l) => l.label);
  const step = lifts.filter((l) => l.mode.kind === "intensity").map((l) => l.label);
  if (grow.length) parts.push(`${grow.join("、")}：重量不動、照錨定 RPE 擴組`);
  if (step.length) parts.push(`${step.join("、")}：組數到他自己的上限，可換重量、組數回到起點`);
  if (hold.length) parts.push(`${hold.join("、")}：先穩住或換刺激，不加組也不加重`);
  return parts.join("；");
}

/** 某一週（預設 today 所在的週）每位在學學員的統整，算到 today 為止。 */
export function buildWeeklyDigest(db: Database, today: string, now = new Date()): WeeklyDigest {
  const week = weekStart(today);
  const end = addDays(week, 6);
  const asOf = today < end ? today : end;
  const prevWeek = addDays(week, -7);
  const nextWeek = addDays(week, 7);
  const students = db.students
    .filter((s) => s.active)
    .map((s): DigestStudent => {
      const lib = libraryFor(db, s.id);
      const cyc = cycleWeekOf(db.cycles, s.id, week);
      const days = db.days.filter((d) => d.studentId === s.id && d.date >= week && d.date <= end).sort((a, b) => a.date.localeCompare(b.date));
      const statuses = days.map((d) => ({ d, st: dayStatus(db, d).status }));

      const thisVol = volumeOf(db, s.id, week, end, lib);
      const lastVol = volumeOf(db, s.id, prevWeek, addDays(prevWeek, 6), lib);
      const past = [1, 2, 3, 4].map((i) => volumeOf(db, s.id, addDays(week, -7 * i), addDays(week, -7 * i + 6), lib).totalKg).filter((x) => x > 0);
      const avg4 = past.length >= 2 ? Math.round(past.reduce((a, b) => a + b, 0) / past.length) : null;

      const sessions = days.filter((d) => typeof d.sessionRpe === "number" && d.sessionRpe >= 0);
      const minutes = days.reduce((a, d) => a + (d.sessionMinutes ?? 0), 0);

      // 推進曲線：排「下週」時評估「本週」，和教練排課頁同一套判斷
      const curve = buildCurveReport(db, s.id, nextWeek);
      const lifts: DigestLift[] = curve.lifts.map((l) => {
        const cur = l.weeks.find((w) => w.weekStart === week);
        const prev = [...l.weeks].reverse().find((w) => w.weekStart < week);
        const sug = l.suggestion;
        return {
          lift: l.lift,
          label: LIFT_LABEL[l.lift],
          thisWeek: toWeek(cur),
          lastWeek: toWeek(prev),
          change: {
            topKgPct: cur && prev ? pct(cur.maxKg, prev.maxKg) : null,
            avgKgPct: cur && prev ? pct(cur.avgKg, prev.avgKg) : null,
            sets: cur && prev ? cur.workingSets - prev.workingSets : null,
          },
          // 推進曲線是從「排下週」的角度寫的，它的「上週」就是這裡的本週
          status: l.status === "no_data" ? "本週沒有紀錄" : CURVE_STATUS_LABEL[l.status],
          mode: { kind: l.mode.kind, label: MODE_LABEL[l.mode.kind], reasons: l.status === "no_data" ? ["本週沒有紀錄"] : l.mode.reasons.map(thisWeekWording) },
          nextWeek: sug
            ? { loadKg: sug.loadKg, ratePct: sug.ratePct, reps: sug.reps, targetRpe: sug.targetRpe, setsText: thisWeekWording(setsText(l.mode) ?? "") || null, basis: thisWeekWording(sug.basis) }
            : null,
          profile: profileText(l.profile),
          responses: l.responses.map((r) => r.text),
        };
      });

      const nextIds = new Set(db.days.filter((d) => d.studentId === s.id && d.date >= nextWeek && d.date <= addDays(nextWeek, 6)).map((d) => d.id));
      const planned = new Map<Lift, { sets: number; lo: number; hi: number }>();
      for (const p of db.prescriptions) {
        if (!nextIds.has(p.dayId) || !p.isMain) continue;
        const lift = toCompetitionKg(lib, p.exercise, 1)?.lift ?? liftOf(p.exercise);
        if (!lift) continue;
        const cur = planned.get(lift) ?? { sets: 0, lo: Infinity, hi: 0 };
        cur.sets += p.sets;
        const lo = p.loadMinKg || p.plannedKg;
        const hi = p.loadMaxKg || p.plannedKg;
        if (lo > 0) cur.lo = Math.min(cur.lo, lo);
        if (hi > 0) cur.hi = Math.max(cur.hi, hi);
        planned.set(lift, cur);
      }

      const volume = {
        thisWeek: thisVol,
        lastWeek: lastVol,
        changePct: lastVol.totalKg > 0 ? pct(thisVol.totalKg, lastVol.totalKg) : null,
        avg4Kg: avg4,
        ratioToAvg4: avg4 && thisVol.totalKg ? Math.round((thisVol.totalKg / avg4) * 100) / 100 : null,
      };

      return {
        id: s.id,
        name: s.name,
        cycle: cyc ? { name: cyc.cycle.name, weekNo: cyc.weekNo, weeks: cyc.cycle.weeks } : null,
        days: {
          planned: days.length,
          done: statuses.filter((x) => x.st === "done").length,
          skipped: statuses.filter((x) => x.st === "skipped").length,
          notYet: statuses.filter((x) => x.st === "todo").map((x) => `${md(x.d.date)} ${x.d.title}`.trim()),
        },
        volume,
        session: {
          avgSessionRpe: sessions.length ? round1(sessions.reduce((a, d) => a + (d.sessionRpe ?? 0), 0) / sessions.length) : null,
          minutes: minutes || null,
        },
        lifts,
        recovery: curve.recovery.map((r) => r.text),
        pains: (db.pains ?? [])
          .filter((p) => p.studentId === s.id && p.date >= week && p.date <= end)
          .sort((a, b) => a.date.localeCompare(b.date))
          .map((p) => ({ date: p.date, area: PAIN_AREA[p.area] ?? p.area, side: p.side ? PAIN_SIDE[p.side] ?? p.side : null, level: p.level, note: p.note.slice(0, 80) })),
        notes: days.filter((d) => d.studentNote?.trim()).map((d) => ({ date: d.date, text: d.studentNote!.trim().slice(0, 200) })),
        prs: (db.prs ?? []).filter((p) => p.studentId === s.id && p.at.slice(0, 10) >= week && p.at.slice(0, 10) <= end).map((p) => `${p.exercise} ${p.kg}×${p.reps}`),
        nextWeekPlanned: [...planned.entries()].map(([lift, v]) => ({
          lift: LIFT_LABEL[lift],
          sets: v.sets,
          kgRange: v.hi > 0 ? (v.lo === v.hi || !Number.isFinite(v.lo) ? `${v.hi}` : `${v.lo} 至 ${v.hi}`) : null,
        })),
        volumeHint: volumeHint(volume, lifts),
        fatigue: (({ level, reasons }) => ({ level, reasons }))(studentFatigue(db, s.id, s.name, week)),
        nextWeekStatus: (({ light, missingDayNos, emptyDayNos }) => ({ light, missingDayNos, emptyDayNos }))(planStatusFor(db, s.id, s.name, nextWeek)),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, "zh-Hant"));
  return { version: DIGEST_VERSION, generatedAt: now.toISOString(), week, end, asOf, students };
}

const fmtWeek = (w: DigestLiftWeek) =>
  `頂組 ${w.topKg}×${w.topReps}${w.topRpe !== null ? ` @${w.topRpe}` : ""}${w.topTargetRpe !== null ? `（目標 @${w.topTargetRpe}）` : ""}，平均強度 ${w.avgKg} kg，正式組 ${w.workingSets}${w.prescribedSets ? `／${w.prescribedSets}` : ""} 組${w.relIntensityPct !== null ? `，相對強度 ${w.relIntensityPct}%` : ""}${w.estOneRmKg !== null ? `（估計 1RM ${w.estOneRmKg}）` : ""}`;

/** 最上面的兩段：整體疲勞、下週排課提醒。 */
function overviewMarkdown(d: WeeklyDigest): string[] {
  if (!d.students.length) return [];
  const fatigue = summarizeFatigue(d.week, d.students.map((s) => ({ studentId: s.id, name: s.name, ...s.fatigue })));
  const out = ["", "## 本週整體疲勞", ""];
  out.push((["tired", "watch", "ok", "none"] as const).map((l) => `${FATIGUE_LABEL[l]} ${fatigue.counts[l]} 位`).join("、"));
  for (const s of fatigue.students) if (s.level === "tired" || s.level === "watch") out.push(`- ${s.name}（${FATIGUE_LABEL[s.level]}）：${s.reasons.join("；")}`);
  const by = (light: PlanLight) => d.students.filter((s) => s.nextWeekStatus.light === light);
  const [done, part, none] = [by("green"), by("yellow"), by("red")];
  out.push("", "## 下週排課提醒", "", `排好 ${done.length} 位、排一部分 ${part.length} 位、還沒排 ${none.length} 位`);
  if (none.length) out.push(`- 還沒排：${none.map((s) => s.name).join("、")}`);
  if (part.length) out.push(`- 排一部分：${part.map((s) => `${s.name}（${[...s.nextWeekStatus.missingDayNos, ...s.nextWeekStatus.emptyDayNos].map((n) => `D${n}`).join("、")}）`).join("、")}`);
  return out;
}

/** 給人（和排程任務）讀的 Markdown 版。 */
export function digestMarkdown(d: WeeklyDigest): string {
  const out: string[] = [];
  out.push(`# 每週統整 ${md(d.week)} 至 ${md(d.end)}`);
  out.push("");
  out.push(`算到 ${md(d.asOf)}（台北時間），產生於 ${d.generatedAt}。主項判斷和排課頁的推進曲線同一套：看學員自己的歷史、RPE 和相對強度，MAV 推進（同重量先擴組，擴到他自己過去的上限才換重量）。只是看法，不會改課表。`);
  out.push(...overviewMarkdown(d));
  for (const s of d.students) {
    out.push("");
    out.push(`## ${s.name}`);
    if (s.cycle) out.push(`- 週期：${s.cycle.name} 第 ${s.cycle.weekNo}／${s.cycle.weeks} 週`);
    out.push(`- 課：排 ${s.days.planned} 天，完成 ${s.days.done}${s.days.skipped ? `，沒練 ${s.days.skipped}` : ""}${s.days.notYet.length ? `，還沒做：${s.days.notYet.join("、")}` : ""}`);
    const v = s.volume;
    out.push(`- 容量：總噸位 ${v.thisWeek.totalKg} kg（上週 ${v.lastWeek.totalKg}${v.changePct !== null ? `，${signed(v.changePct)}%` : ""}${v.avg4Kg !== null ? `；前 4 週平均 ${v.avg4Kg}，本週 ${v.ratioToAvg4 ?? "－"} 倍` : ""}）；三大項 ${v.thisWeek.mainKg} kg、${v.thisWeek.mainSets} 組（上週 ${v.lastWeek.mainKg} kg、${v.lastWeek.mainSets} 組）；全部正式組 ${v.thisWeek.workingSets} 組（上週 ${v.lastWeek.workingSets}）`);
    if (s.session.avgSessionRpe !== null || s.session.minutes) out.push(`- 整堂課感覺：平均 sRPE ${s.session.avgSessionRpe ?? "－"}${s.session.minutes ? `，共 ${s.session.minutes} 分鐘` : ""}`);
    for (const l of s.lifts) {
      out.push(`- **${l.label}**（${l.status}；下週：${l.mode.label}）`);
      out.push(`  - 本週：${l.thisWeek ? fmtWeek(l.thisWeek) : "沒有紀錄"}`);
      if (l.lastWeek) out.push(`  - 前一次有練的週：${fmtWeek(l.lastWeek)}`);
      const c = l.change;
      if (c.topKgPct !== null) out.push(`  - 推進：最重組 ${signed(c.topKgPct)}%、平均強度 ${signed(c.avgKgPct ?? 0)}%、組數 ${signed(c.sets ?? 0)}`);
      if (l.nextWeek) {
        const n = l.nextWeek;
        const load = `頂組 ${n.loadKg} kg（${n.ratePct ? `${signed(n.ratePct)}%` : "重量不動"}）×${n.reps}${n.targetRpe !== null ? ` @${n.targetRpe}` : ""}`;
        out.push(`  - 下週建議：${load}${n.setsText ? `；${n.setsText}` : ""}`);
      }
      if (l.mode.reasons.length) out.push(`  - 依據：${l.mode.reasons.join("；")}`);
      if (l.nextWeek?.basis && !l.mode.reasons.includes(l.nextWeek.basis)) out.push(`  - 重量建議的依據：${l.nextWeek.basis}`);
      if (l.profile.length) out.push(`  - 他自己的推進輪廓：${l.profile.join("；")}`);
      if (l.responses.length) out.push(`  - 反應：${l.responses.join("；")}`);
    }
    if (!s.lifts.length) out.push("- 三大項：近 6 週沒有主項紀錄");
    out.push(`- 整體容量提示：${s.volumeHint}`);
    out.push(`- 整體疲勞：${FATIGUE_LABEL[s.fatigue.level]}${s.fatigue.reasons.length ? `（${s.fatigue.reasons.join("；")}）` : ""}`);
    if (s.nextWeekPlanned.length) out.push(`- 下週已排：${s.nextWeekPlanned.map((p) => `${p.lift} ${p.sets} 組${p.kgRange ? `（${p.kgRange} kg）` : ""}`).join("、")}`);
    else out.push("- 下週已排：還沒排主項");
    if (s.recovery.length) out.push(`- 恢復數據：${s.recovery.join("；")}`);
    if (s.pains.length) out.push(`- 不適回報：${s.pains.map((p) => `${md(p.date)} ${p.side ?? ""}${p.area} ${p.level}/10${p.note ? `（${p.note}）` : ""}`).join("；")}`);
    if (s.notes.length) out.push(`- 學員備註：${s.notes.map((n) => `${md(n.date)}「${n.text}」`).join("；")}`);
    if (s.prs.length) out.push(`- 新紀錄：${s.prs.join("、")}`);
  }
  out.push("");
  return out.join("\n");
}

/** 雲端硬碟上的資料夾（我的雲端硬碟最上層，不分享）。 */
export const DIGEST_FOLDER = "Realm Breaker 每週統整";

/** 雲端硬碟上的檔名。 */
export const DIGEST_FILES = {
  latestMd: "weekly-digest-latest.md",
  latestJson: "weekly-digest-latest.json",
  weekMd: (week: string) => `weekly-digest-${week}.md`,
};
