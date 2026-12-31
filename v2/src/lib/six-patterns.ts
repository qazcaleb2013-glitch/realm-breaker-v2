import { e1rm as genericE1rm } from "@/lib/analytics";
import { addDays } from "@/lib/dates";
import { lookupCatalogCategory } from "@/lib/exercise-catalog";
import { findDef, libraryFor, toCompetitionKg, type ExerciseDef } from "@/lib/exercise-library";
import { rpeIsPicked } from "@/lib/rpe-target";
import { studentE1rm } from "@/lib/rpe-table";
import type { Database } from "@/lib/types";

export type ReportFlag = "green" | "yellow" | "red" | "none";

/**
 * 六大動作模式：深蹲、髖鉸鏈、水平推、垂直推、水平拉、垂直拉。
 * 核心、單關節孤立與未分類動作另外統計。
 */
export type SixPattern = "squat" | "hinge" | "hpush" | "vpush" | "hpull" | "vpull";
export type ExtraPattern = "core" | "single" | "unknown";
export type MovementCategory = SixPattern | ExtraPattern;

export const SIX_PATTERNS: readonly SixPattern[] = ["squat", "hinge", "hpush", "vpush", "hpull", "vpull"];

export const SIX_PATTERN_LABEL: Record<SixPattern, string> = {
  squat: "深蹲",
  hinge: "髖鉸鏈",
  hpush: "水平推",
  vpush: "垂直推",
  hpull: "水平拉",
  vpull: "垂直拉",
};

export const EXTRA_PATTERN_LABEL: Record<ExtraPattern, string> = {
  core: "核心",
  single: "單關節",
  unknown: "未分類",
};

export const SIX_PATTERN_CLASSIFICATION_NOTE =
  "六大動作模式：深蹲、髖鉸鏈、水平推、垂直推、水平拉、垂直拉；核心與單關節孤立動作另計。";

// 比對順序有意義：例如「直臂下壓」屬於單關節而非下拉、「伏地挺身」屬於水平推而非挺身、「臀推／腿推」分別歸髖鉸鏈與深蹲而非上肢推。
const CATEGORY_RULES: [MovementCategory, RegExp][] = [
  ["core", /舉腿|抬膝|捲腹|卷腹|腹肌|腹輪|腹部|滾輪|死蟲|鳥狗|空心|hollow|龍旗|側棒|棒式|平板支撐|哥本哈根|砍柴|轉體|軀幹旋轉|轉腰|核心|農夫走路|手提箱|負重行走|架式行走|過頭行走|pallof|帕洛夫|土耳其|tgu|風車/i],
  ["hpull", /面拉|臉拉|face ?pull|反向飛鳥|後飛鳥|反向蝴蝶|水平拉開|pull[ -]?apart/i],
  ["single", /彎舉|臂屈伸|三頭|二頭|側平舉|前平舉|ytw|肩外旋|繞頭|夾胸|飛鳥|飞鸟|飞鳥|直臂|下壓|碎顱|法式|腿屈伸|腿彎舉|腿後彎舉|腿後勾|腿伸展|內收|外展|手指|蚌殼|螃蟹走|小腿|提踵|聳肩|shrug|curl|tricep|bicep|fly|lateral ?raise|^錘式$|^鎚式$/i],
  ["vpull", /引體|下拉|垂直拉|(?:仰臥|過頭|機械)上拉|pullover|pull[ -]?up|chin[ -]?up|pull ?down|lat ?pull/i],
  ["hpull", /划船|滑船|水平拉|潘德雷|pendlay|海豹|kroc|克羅克|meadows|梅多斯|\brow\b/i],
  ["vpush", /肩推|實力推|站姿推|過頭推|軍推|阿諾|推舉|倒立推|倒立撐|派克|pike|hspu|z ?press|垂直推|shoulder ?press|overhead ?press|\bohp\b|military ?press/i],
  ["hpush", /臥推|賽推|窄推|中距推|握距推|暫停推|推胸|胸推|地板推|上斜.*推|下斜.*推|水平推|伏地挺身|地挺身|俯臥撐|dip|雙槓|撐體|spoto|larsen|拉森|bench|floor ?press|push[ -]?up/i],
  ["hinge", /硬舉|硬拉|rdl|羅馬尼亞|直腿|相撲|傳統|cvdl|sumo|deadlift|架上拉|區塊拉|高台|rack ?pull|block ?pull|早安|good ?morning|臀推|臀橋|後踢臀|臀部後踢|hip ?thrust|glute ?bridge|背屈伸|背伸|挺身|羅馬椅|hyperextension|ghr|腿後臀肌|北歐|pull ?through|髖伸前推|高翻|上膊|power ?clean|壺鈴擺盪|擺盪|swing/i],
  ["squat", /蹲|squat|低槓|高槓|安全槓|ssb|腿推|leg ?press|哈克|hack|鐘擺|分腿|保加利亞|弓步|箭步|lunge|登階|step[ -]?up|雪橇/i],
];

/** 判斷動作屬於六大動作模式哪一類（或核心／單關節／未分類）。 */
export function classifyMovement(exercise: string, lib?: ExerciseDef[]): MovementCategory {
  const name = exercise.trim();
  if (!name) return "unknown";
  // 1. 先查內建動作庫（精確比對標準名稱、英文與別名），讓排課動作庫與週報分類完全一致
  const exactCatalog = lookupCatalogCategory(name, false);
  if (exactCatalog) return exactCatalog;
  // 2. 再用既有六大動作模式規則（處理各種變化命名與易混淆邊界）
  const hit = CATEGORY_RULES.find(([, re]) => re.test(name));
  if (hit) return hit[0];
  // 3. 查教練自訂的三大項換算動作庫
  if (lib) {
    const def = findDef(lib, name);
    if (def) {
      if (def.lift === "squat") return "squat";
      if (def.lift === "deadlift") return "hinge";
      if (def.lift === "bench") return "hpush";
    }
  }
  // 4. 最後嘗試比對內建動作庫的子字串（例如「2秒暫停架上拉」、「寬握Spoto」）
  const subCatalog = lookupCatalogCategory(name, true);
  if (subCatalog) return subCatalog;
  return "unknown";
}

/** 單側、機械腿推或徒手伏地挺身等不適合直接與槓鈴深蹲／臥推比 1RM 絕對公斤數。 */
const NON_BARBELL_RATIO_RE =
  /啞鈴|單手|單臂|單腿|分腿|保加利亞|弓步|箭步|登階|腿推|leg ?press|哈克|hack|面拉|face ?pull|反向飛鳥|後飛鳥|反向蝴蝶|伏地挺身|地挺身|俯臥撐|push[ -]?up|壺鈴|臀橋/i;

const PULLUP_RE = /引體|pull[ -]?up|chin[ -]?up/i;

const r1 = (n: number) => Math.round(n * 10) / 10;
const r2 = (n: number) => Math.round(n * 100) / 100;

export interface PatternEntry {
  pattern: SixPattern;
  label: string;
  /** 本週正式組數（不含測試組） */
  hardSets: number;
  /** 佔六大模式總正式組數的百分比 */
  setSharePct: number;
  /** 前 4 週平均每週正式組數（無歷史為 null） */
  avg4Sets: number | null;
  /** 本週實際總噸位（重量 × 次數，kg） */
  tonnageKg: number;
  /** 佔六大模式總噸位的百分比 */
  tonnageSharePct: number;
  /** 近 4 週（含本週）代表性 e1RM（kg），無合適紀錄為 null */
  e1rmKg: number | null;
  /** 僅看本週的最佳 e1RM（kg） */
  thisWeekE1rmKg: number | null;
  /** e1RM 來源動作與說明 */
  e1rmSource: string | null;
  /** 相對深蹲 e1RM 的百分比（深蹲 = 100%），缺深蹲或該模式無 e1RM 時為 null */
  pctOfSquat: number | null;
  /** 本週實際做過的動作名稱 */
  exercises: string[];
}

export interface PatternRatioCheck {
  id: string;
  label: string;
  numerator: SixPattern;
  denominator: SixPattern;
  /** 實際比值（例如 1.15 代表 115%），缺任一邊 e1RM 時為 null */
  ratio: number | null;
  refMin: number;
  refMax: number;
  flag: ReportFlag;
  verdict: string;
}

export interface SixPatternsReport {
  classificationNote: string;
  totalHardSets: number;
  totalTonnageKg: number;
  patterns: PatternEntry[];
  ratios: PatternRatioCheck[];
  /** 上肢推 vs 上肢拉、下肢深蹲 vs 髖鉸鏈 */
  balance: {
    upperPushSets: number;
    upperPullSets: number;
    pullToPushRatio: number | null;
    squatSets: number;
    hingeSets: number;
    hingeToSquatRatio: number | null;
    zeroPatterns: string[];
    notes: string[];
    flag: ReportFlag;
  };
  developmentFlag: ReportFlag;
  other: {
    coreSets: number;
    singleJointSets: number;
    unknownSets: number;
    unknownExercises: string[];
  };
}

function recentBodyweightKg(db: Database, studentId: string, upToDate: string): number | null {
  const row = [...db.readiness]
    .filter((r) => r.studentId === studentId && r.date <= upToDate && typeof r.bodyweightKg === "number" && r.bodyweightKg > 0)
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  if (row?.bodyweightKg) return row.bodyweightKg;
  const prof = db.students.find((s) => s.id === studentId)?.profile?.bodyweightKg;
  return typeof prof === "number" && prof > 0 ? prof : null;
}

const RATIO_SPECS: {
  id: string;
  label: string;
  num: SixPattern;
  den: SixPattern;
  refMin: number;
  refMax: number;
  lowHint: string;
  highHint: string;
}[] = [
  {
    id: "hinge-squat",
    label: "髖鉸鏈 ÷ 深蹲",
    num: "hinge",
    den: "squat",
    refMin: 1.0,
    refMax: 1.25,
    lowHint: "髖鉸鏈力量低於深蹲，留意後側鏈或硬舉啟動",
    highHint: "硬舉明顯高於深蹲，留意以蹲帶拉與下背中樞疲勞",
  },
  {
    id: "hpush-squat",
    label: "水平推 ÷ 深蹲",
    num: "hpush",
    den: "squat",
    refMin: 0.55,
    refMax: 0.75,
    lowHint: "上肢水平推相對下肢偏弱，可維持胸肩背肌肥大累積",
    highHint: "臥推相對深蹲偏高，下肢深蹲仍有推進空間",
  },
  {
    id: "vpush-hpush",
    label: "垂直推 ÷ 水平推",
    num: "vpush",
    den: "hpush",
    refMin: 0.58,
    refMax: 0.72,
    lowHint: "肩推相對臥推偏弱，可留意肩帶穩定與過頭推力量",
    highHint: "垂直推相對水平推偏強，留意臥推技術傳導",
  },
  {
    id: "hpull-hpush",
    label: "水平拉 ÷ 水平推",
    num: "hpull",
    den: "hpush",
    refMin: 0.85,
    refMax: 1.15,
    lowHint: "水平拉力量低於水平推，建議補強划船與上背張力",
    highHint: "上背拉類力量充足，有助維持臥推肩胛穩定",
  },
  {
    id: "vpull-hpush",
    label: "垂直拉 ÷ 水平推",
    num: "vpull",
    den: "hpush",
    refMin: 0.75,
    refMax: 1.1,
    lowHint: "垂直拉相對水平推偏低，可適量安排引體或下拉",
    highHint: "垂直拉力量充足",
  },
];

/** 計算學員在指定週（週一 week）的六大動作模式發展比例與容量平衡。 */
export function buildSixPatternsReport(db: Database, studentId: string, week: string): SixPatternsReport {
  const end = addDays(week, 6);
  const from4w = addDays(week, -28); // 前 4 週 + 本週
  const lib = libraryFor(db, studentId);
  const est = studentE1rm(db, studentId);
  const bwKg = recentBodyweightKg(db, studentId, end);

  const dayDate = new Map(
    db.days.filter((d) => d.studentId === studentId && d.date >= from4w && d.date <= end).map((d) => [d.id, d.date]),
  );
  const rxById = new Map(
    db.prescriptions.filter((p) => p.studentId === studentId && dayDate.has(p.dayId)).map((p) => [p.id, p]),
  );

  const curSets = new Map<SixPattern, number>(SIX_PATTERNS.map((p) => [p, 0]));
  const curTonnage = new Map<SixPattern, number>(SIX_PATTERNS.map((p) => [p, 0]));
  const curExercises = new Map<SixPattern, Set<string>>(SIX_PATTERNS.map((p) => [p, new Set()]));
  const pastWeekSets = [1, 2, 3, 4].map((i) => ({
    from: addDays(week, -7 * i),
    to: addDays(week, -7 * i + 6),
    hasAnySet: false,
    byPattern: new Map<SixPattern, number>(SIX_PATTERNS.map((p) => [p, 0])),
  }));

  const bestRecent = new Map<SixPattern, { kg: number; source: string }>();
  const bestThisWeek = new Map<SixPattern, number>();

  let coreSets = 0;
  let singleJointSets = 0;
  let unknownSets = 0;
  const unknownExercises = new Set<string>();

  for (const s of db.sets) {
    if (s.studentId !== studentId || !s.isWorking || s.isTest) continue;
    const rx = rxById.get(s.prescriptionId);
    if (!rx) continue;
    const date = dayDate.get(rx.dayId);
    if (!date) continue;
    const exName = (s.substitute || rx.exercise).trim();
    const cat = classifyMovement(exName, lib);
    const inThisWeek = date >= week && date <= end;

    if (inThisWeek) {
      if (cat === "core") coreSets += 1;
      else if (cat === "single") singleJointSets += 1;
      else if (cat === "unknown") {
        unknownSets += 1;
        if (exName) unknownExercises.add(exName);
      } else {
        curSets.set(cat, (curSets.get(cat) ?? 0) + 1);
        if (s.loadKg > 0 && s.reps >= 1) {
          curTonnage.set(cat, (curTonnage.get(cat) ?? 0) + s.loadKg * s.reps);
        }
        if (exName) curExercises.get(cat)!.add(exName);
      }
    } else {
      const bucket = pastWeekSets.find((w) => date >= w.from && date <= w.to);
      if (bucket) {
        bucket.hasAnySet = true;
        if (cat !== "core" && cat !== "single" && cat !== "unknown") {
          bucket.byPattern.set(cat, (bucket.byPattern.get(cat) ?? 0) + 1);
        }
      }
    }

    // 近 4 週（從 week - 21 天到 end）估計代表性 e1RM
    if (
      date >= addDays(week, -21) &&
      cat !== "core" &&
      cat !== "single" &&
      cat !== "unknown" &&
      rx.effort !== "mrs" &&
      rpeIsPicked(s) &&
      s.rpe > 0 &&
      s.reps >= 1 &&
      s.reps <= 12 &&
      !NON_BARBELL_RATIO_RE.test(exName)
    ) {
      let estKg: number | null = null;
      let sourceLabel = exName;
      if ((cat === "squat" || cat === "hinge" || cat === "hpush") && !s.substitute && s.loadKg > 0) {
        const conv = toCompetitionKg(lib, exName, s.loadKg);
        if (conv) {
          estKg = est.byLift(conv.lift, conv.kg, s.reps, s.rpe);
          sourceLabel = conv.def.kind === "variant" ? `${exName}（折算）` : exName;
        } else if (cat === "hinge") {
          // 例如 RDL／直腿硬舉（track=false）：若有動作庫比例可折算，否則保留原重量供無主項硬舉時參考
          const def = findDef(lib, exName);
          const compKg = def && def.ratio > 0 ? s.loadKg / def.ratio : s.loadKg;
          estKg = est.byLift("deadlift", compKg, s.reps, s.rpe);
          sourceLabel = def && def.ratio > 0 && def.ratio !== 1 ? `${exName}（折算）` : exName;
        } else {
          estKg = genericE1rm(s.loadKg, s.reps, s.rpe);
        }
      } else if (cat === "vpull" && PULLUP_RE.test(exName)) {
        if (bwKg !== null) {
          estKg = genericE1rm(bwKg + Math.max(0, s.loadKg), s.reps, s.rpe);
          sourceLabel = `${exName}（含體重）`;
        }
      } else if (s.loadKg > 0) {
        estKg = genericE1rm(s.loadKg, s.reps, s.rpe);
      }

      if (estKg !== null && estKg > 0) {
        const suffix = inThisWeek ? "" : "・近4週";
        const cur = bestRecent.get(cat);
        if (!cur || estKg > cur.kg) bestRecent.set(cat, { kg: r1(estKg), source: `${sourceLabel}${suffix}` });
        if (inThisWeek) {
          const curW = bestThisWeek.get(cat);
          if (curW === undefined || estKg > curW) bestThisWeek.set(cat, r1(estKg));
        }
      }
    }
  }

  const totalHardSets = SIX_PATTERNS.reduce((a, p) => a + (curSets.get(p) ?? 0), 0);
  const totalTonnageRaw = SIX_PATTERNS.reduce((a, p) => a + (curTonnage.get(p) ?? 0), 0);
  const totalTonnageKg = Math.round(totalTonnageRaw);
  const activePastWeeks = pastWeekSets.filter((w) => w.hasAnySet);
  const squatE1rm = bestRecent.get("squat")?.kg ?? null;

  const patterns: PatternEntry[] = SIX_PATTERNS.map((p) => {
    const hardSets = curSets.get(p) ?? 0;
    const tonRaw = curTonnage.get(p) ?? 0;
    const rec = bestRecent.get(p) ?? null;
    const avg4Sets =
      activePastWeeks.length >= 2
        ? r1(activePastWeeks.reduce((a, w) => a + (w.byPattern.get(p) ?? 0), 0) / activePastWeeks.length)
        : null;
    return {
      pattern: p,
      label: SIX_PATTERN_LABEL[p],
      hardSets,
      setSharePct: totalHardSets > 0 ? r1((hardSets / totalHardSets) * 100) : 0,
      avg4Sets,
      tonnageKg: Math.round(tonRaw),
      tonnageSharePct: totalTonnageRaw > 0 ? r1((tonRaw / totalTonnageRaw) * 100) : 0,
      e1rmKg: rec?.kg ?? null,
      thisWeekE1rmKg: bestThisWeek.get(p) ?? null,
      e1rmSource: rec?.source ?? null,
      pctOfSquat: squatE1rm && rec ? Math.round((rec.kg / squatE1rm) * 100) : null,
      exercises: [...(curExercises.get(p) ?? [])],
    };
  });

  const e1rmOf = (p: SixPattern) => bestRecent.get(p)?.kg ?? null;
  const ratios: PatternRatioCheck[] = RATIO_SPECS.map((spec) => {
    const num = e1rmOf(spec.num);
    const den = e1rmOf(spec.den);
    if (num === null || den === null || !(den > 0)) {
      const missing: string[] = [];
      if (num === null) missing.push(SIX_PATTERN_LABEL[spec.num]);
      if (den === null) missing.push(SIX_PATTERN_LABEL[spec.den]);
      return {
        id: spec.id,
        label: spec.label,
        numerator: spec.num,
        denominator: spec.den,
        ratio: null,
        refMin: spec.refMin,
        refMax: spec.refMax,
        flag: "none",
        verdict: `缺少${missing.join("、")}近 4 週可換算 e1RM 紀錄`,
      };
    }
    const ratio = r2(num / den);
    let flag: ReportFlag = "green";
    let verdict = `落在參考區間（${spec.refMin.toFixed(2)} 至 ${spec.refMax.toFixed(2)}）`;
    if (ratio < spec.refMin) {
      const severe = ratio < spec.refMin * 0.82;
      flag = severe ? "red" : "yellow";
      verdict = spec.lowHint;
    } else if (ratio > spec.refMax) {
      // 拉類高於推類屬於正面保護，不標紅黃；硬舉過度高於深蹲則提醒
      if (spec.id === "hpull-hpush" || spec.id === "vpull-hpush") {
        flag = "green";
        verdict = spec.highHint;
      } else {
        const severe = ratio > spec.refMax * 1.18;
        flag = severe ? "red" : "yellow";
        verdict = spec.highHint;
      }
    }
    return {
      id: spec.id,
      label: spec.label,
      numerator: spec.num,
      denominator: spec.den,
      ratio,
      refMin: spec.refMin,
      refMax: spec.refMax,
      flag,
      verdict,
    };
  });

  const validRatios = ratios.filter((r) => r.flag !== "none");
  const developmentFlag: ReportFlag =
    validRatios.length === 0
      ? "none"
      : validRatios.some((r) => r.flag === "red")
        ? "red"
        : validRatios.some((r) => r.flag === "yellow")
          ? "yellow"
          : "green";

  // 容量平衡檢核
  const upperPushSets = (curSets.get("hpush") ?? 0) + (curSets.get("vpush") ?? 0);
  const upperPullSets = (curSets.get("hpull") ?? 0) + (curSets.get("vpull") ?? 0);
  const squatSets = curSets.get("squat") ?? 0;
  const hingeSets = curSets.get("hinge") ?? 0;
  const pullToPushRatio = upperPushSets > 0 ? r2(upperPullSets / upperPushSets) : null;
  const hingeToSquatRatio = squatSets > 0 ? r2(hingeSets / squatSets) : null;
  const zeroPatterns = SIX_PATTERNS.filter((p) => (curSets.get(p) ?? 0) === 0).map((p) => SIX_PATTERN_LABEL[p]);

  const notes: string[] = [];
  let balanceFlag: ReportFlag = "green";
  const escalate = (f: "yellow" | "red") => {
    if (f === "red" || balanceFlag === "green") balanceFlag = f;
  };

  if (totalHardSets === 0) {
    balanceFlag = "none";
    notes.push("本週尚無六大動作模式的正式組紀錄");
  } else {
    if (upperPushSets >= 4 && upperPullSets === 0) {
      escalate("red");
      notes.push(`上肢推共 ${upperPushSets} 組但拉類為 0 組，推拉嚴重失衡，建議補排划船或引體／下拉`);
    } else if (pullToPushRatio !== null && pullToPushRatio < 0.5 && upperPushSets >= 4) {
      escalate("yellow");
      notes.push(`上肢推多於拉（推 ${upperPushSets} 組 vs 拉 ${upperPullSets} 組，拉推比 ${pullToPushRatio}），可增加水平或垂直拉容量`);
    } else if (upperPushSets === 0 && upperPullSets >= 4) {
      escalate("yellow");
      notes.push(`上肢拉共 ${upperPullSets} 組但推類為 0 組`);
    } else if (upperPushSets > 0 && upperPullSets > 0) {
      notes.push(`上肢推拉組數比均衡（推 ${upperPushSets} 組 vs 拉 ${upperPullSets} 組，拉推比 ${pullToPushRatio}）`);
    }

    if (squatSets === 0 && hingeSets >= 3) {
      escalate("yellow");
      notes.push(`下肢僅有髖鉸鏈 ${hingeSets} 組，本週無深蹲模式訓練量`);
    } else if (hingeSets === 0 && squatSets >= 3) {
      escalate("yellow");
      notes.push(`下肢僅有深蹲 ${squatSets} 組，本週無髖鉸鏈模式訓練量`);
    } else if (hingeToSquatRatio !== null && hingeToSquatRatio > 1.5 && hingeSets >= 6) {
      escalate("yellow");
      notes.push(`髖鉸鏈組數高於深蹲（鉸鏈 ${hingeSets} 組 vs 深蹲 ${squatSets} 組），留意下背與神經恢復`);
    } else if (squatSets > 0 && hingeSets > 0) {
      notes.push(`下肢蹲與鉸鏈配置穩定（深蹲 ${squatSets} 組 vs 髖鉸鏈 ${hingeSets} 組）`);
    }

    if (zeroPatterns.length > 0) {
      notes.push(`本週未安排或未執行：${zeroPatterns.join("、")}`);
      if (zeroPatterns.length >= 4) escalate("yellow");
    }
  }

  return {
    classificationNote: SIX_PATTERN_CLASSIFICATION_NOTE,
    totalHardSets,
    totalTonnageKg,
    patterns,
    ratios,
    balance: {
      upperPushSets,
      upperPullSets,
      pullToPushRatio,
      squatSets,
      hingeSets,
      hingeToSquatRatio,
      zeroPatterns,
      notes,
      flag: balanceFlag,
    },
    developmentFlag,
    other: {
      coreSets,
      singleJointSets,
      unknownSets,
      unknownExercises: [...unknownExercises],
    },
  };
}
