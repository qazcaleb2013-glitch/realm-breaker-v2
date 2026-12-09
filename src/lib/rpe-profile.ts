/**
 * 個人化 RPE 量表：每位學員 × 蹲／推／拉各一份。
 *
 * 分級（不是平均）：
 *   1. 個人體感 —— 最終 RPE 永遠等於體感。量表的核心是「這個人在這個動作上，RPE n 是什麼感覺」的錨點文字。
 *   2. 客觀速度 —— 有 VBT 實測速度就用實測，否則用速度描述。速度只用來檢查體感，不改體感。
 *   3. 剩餘次數 —— 最弱的訊號。體感與速度一致時，次數不合只記成「次數估計偏差」，不算不一致。
 *
 * 速度、次數怎麼換算成 RPE，因人、因動作而異，由教練校正；系統只從紀錄算出「建議」，教練按了才改。
 */
import type { MainLift } from "@/lib/domain";

export const RPE_LIFTS: MainLift[] = ["squat", "bench", "deadlift"];
export const RPE_LIFT_LABEL: Record<MainLift, string> = { squat: "深蹲", bench: "臥推", deadlift: "硬舉" };

export const FEEL_LEVELS = [6, 7, 8, 9, 10] as const;
export type FeelLevel = (typeof FEEL_LEVELS)[number];

export type SpeedKey = "easy" | "fast" | "normal" | "slow" | "grind";
export const SPEED_KEYS: SpeedKey[] = ["easy", "fast", "normal", "slow", "grind"];
export const SPEED_LABEL: Record<SpeedKey, { short: string; long: string }> = {
  easy: { short: "輕鬆", long: "不費力，想多快就多快" },
  fast: { short: "快", long: "最後一下還能主動加速" },
  normal: { short: "正常", long: "最後一下很難再加速，但推得動" },
  slow: { short: "慢", long: "最後一下明顯減速" },
  grind: { short: "磨", long: "磨上來／差點起不來" },
};

export type RirKey = "4+" | "2-4" | "1" | "0";
export const RIR_KEYS: RirKey[] = ["4+", "2-4", "1", "0"];
export const RIR_LABEL: Record<RirKey, string> = { "4+": "4 下以上", "2-4": "2–4 下", "1": "1 下", "0": "0 下" };
/** 未校正時，剩餘次數對到的 RPE。「4+」代表「最多 7」。 */
const RIR_BASE: Record<RirKey, number> = { "4+": 7, "2-4": 8, "1": 9, "0": 10 };

export interface LiftRpeProfile {
  lift: MainLift;
  /** 個人體感錨點：RPE 6–10 各一句。學生選體感時看到的就是這幾句。 */
  feelAnchors: Record<FeelLevel, string>;
  /** 速度描述 → RPE。必須單調不減。 */
  speedMap: Record<SpeedKey, number>;
  /** 選填：VBT 平均向心速度（m/s）在 RPE 8 與 RPE 10（最低速度門檻）的值。兩個都有才啟用。 */
  velocity: { at8: number | null; at10: number | null };
  /** 次數修正：RPE = 次數對照 + rirOffset。正數＝這位學員習慣把剩餘次數講多。 */
  rirOffset: number;
  /** 百分比量表的個人修正（百分點）。正數＝同樣次數、同樣 RPE 下能用更高的 %1RM。 */
  chartOffset: number;
  /** 差多少才算不一致。次數的容許值應該比速度寬，反映可信度較低。 */
  tolerance: { speed: number; rir: number };
  /** 教練補充說明（例如：硬舉離地慢是常態，看鎖定段）。 */
  coachNote: string;
  updatedAt: string | null;
}

const DEFAULTS: Record<MainLift, Omit<LiftRpeProfile, "updatedAt">> = {
  squat: {
    lift: "squat",
    feelAnchors: {
      6: "下去、站起來都很輕，像最後一組熱身",
      7: "出洞能主動加速，呼吸支撐不用特別想",
      8: "出洞很吃力、無法再加速，但還能 2–4 下",
      9: "出洞明顯減速，黏滯點要擠過去，大概還有 1 下",
      10: "最後一下差點起不來，再一下一定失敗",
    },
    speedMap: { easy: 6, fast: 7, normal: 8, slow: 9, grind: 10 },
    velocity: { at8: null, at10: null },
    rirOffset: 0,
    chartOffset: 0,
    tolerance: { speed: 1, rir: 1.5 },
    coachNote: "",
  },
  bench: {
    lift: "bench",
    feelAnchors: {
      6: "槓很輕，停槓後推起來很乾脆",
      7: "推得快，離胸後一路加速",
      8: "離胸後速度開始掉，但不用擠",
      9: "中段明顯變慢、要擠才過鎖定，大概還有 1 下",
      10: "磨很久才鎖定，再一下推不起來",
    },
    // 臥推速度衰減平緩、可以磨很久：同樣看起來「慢」，通常還剩 1–2 下。
    speedMap: { easy: 6, fast: 7, normal: 7.5, slow: 8.5, grind: 9.5 },
    velocity: { at8: null, at10: null },
    rirOffset: 0,
    chartOffset: 0,
    tolerance: { speed: 1, rir: 1.5 },
    coachNote: "",
  },
  deadlift: {
    lift: "deadlift",
    feelAnchors: {
      6: "離地輕鬆，整組像拉空槓",
      7: "離地快，鎖定不用想",
      8: "離地很吃力、拉不快了，但不卡，還能 2–4 下",
      9: "離地或過膝明顯卡住，鎖定要擠，大概還有 1 下",
      10: "拉到最後一下差點鎖不了，再一下會失敗",
    },
    speedMap: { easy: 6, fast: 7, normal: 8, slow: 9, grind: 10 },
    velocity: { at8: null, at10: null },
    rirOffset: 0,
    chartOffset: 0,
    // 硬舉離地速度本來就慢、失敗來得突然：速度與次數都比較不準，容許值放寬。
    tolerance: { speed: 1.5, rir: 2 },
    coachNote: "",
  },
};

export function defaultRpeProfile(lift: MainLift): LiftRpeProfile {
  const base = DEFAULTS[lift];
  return {
    ...base,
    feelAnchors: { ...base.feelAnchors },
    speedMap: { ...base.speedMap },
    velocity: { ...base.velocity },
    tolerance: { ...base.tolerance },
    updatedAt: null,
  };
}

/** 學員有存就用存的（缺欄位用預設補），沒有就用該動作預設。 */
export function resolveRpeProfile(
  stored: Partial<Record<MainLift, Partial<LiftRpeProfile>>> | undefined,
  lift: MainLift,
): LiftRpeProfile {
  const base = defaultRpeProfile(lift);
  const saved = stored?.[lift];
  if (!saved) return base;
  return {
    lift,
    feelAnchors: { ...base.feelAnchors, ...(saved.feelAnchors ?? {}) },
    speedMap: { ...base.speedMap, ...(saved.speedMap ?? {}) },
    velocity: { ...base.velocity, ...(saved.velocity ?? {}) },
    rirOffset: typeof saved.rirOffset === "number" ? saved.rirOffset : base.rirOffset,
    chartOffset: typeof saved.chartOffset === "number" ? saved.chartOffset : 0,
    tolerance: { ...base.tolerance, ...(saved.tolerance ?? {}) },
    coachNote: typeof saved.coachNote === "string" ? saved.coachNote : "",
    updatedAt: saved.updatedAt ?? null,
  };
}

const roundHalf = (value: number) => Math.round(value * 2) / 2;
const clampRpe = (value: number) => Math.min(10, Math.max(5, value));

/** 教練送來的量表：檢查範圍與單調性，回傳乾淨的資料或錯誤訊息。 */
export function validateRpeProfile(lift: MainLift, input: unknown): { value: LiftRpeProfile } | { error: string } {
  if (!input || typeof input !== "object") return { error: "量表格式不正確" };
  const raw = input as Record<string, unknown>;
  const base = defaultRpeProfile(lift);

  const anchorsIn = (raw.feelAnchors ?? {}) as Record<string, unknown>;
  const feelAnchors = { ...base.feelAnchors };
  for (const level of FEEL_LEVELS) {
    const text = anchorsIn[level];
    if (typeof text === "string") {
      const trimmed = text.trim();
      if (trimmed.length > 120) return { error: `RPE ${level} 的描述太長（最多 120 字）` };
      if (trimmed) feelAnchors[level] = trimmed;
    }
  }

  const speedIn = (raw.speedMap ?? {}) as Record<string, unknown>;
  const speedMap = { ...base.speedMap };
  for (const key of SPEED_KEYS) {
    const value = speedIn[key];
    if (value === undefined) continue;
    if (typeof value !== "number" || !Number.isFinite(value) || value < 5 || value > 10) {
      return { error: `「${SPEED_LABEL[key].short}」要是 5–10 的 RPE` };
    }
    speedMap[key] = roundHalf(value);
  }
  for (let i = 1; i < SPEED_KEYS.length; i += 1) {
    if (speedMap[SPEED_KEYS[i]] < speedMap[SPEED_KEYS[i - 1]]) {
      return { error: "速度對照要由輕到重遞增（越慢 RPE 越高）" };
    }
  }

  const velocityIn = (raw.velocity ?? {}) as Record<string, unknown>;
  const velocity = { at8: null as number | null, at10: null as number | null };
  for (const key of ["at8", "at10"] as const) {
    const value = velocityIn[key];
    if (value === null || value === undefined || value === "") continue;
    if (typeof value !== "number" || !Number.isFinite(value) || value <= 0 || value > 2) {
      return { error: "速度要是 0–2 m/s" };
    }
    velocity[key] = Math.round(value * 100) / 100;
  }
  if (velocity.at8 != null && velocity.at10 != null && velocity.at8 <= velocity.at10) {
    return { error: "RPE 8 的速度要比 RPE 10 快" };
  }

  const rirOffset = raw.rirOffset === undefined ? 0 : raw.rirOffset;
  if (typeof rirOffset !== "number" || !Number.isFinite(rirOffset) || Math.abs(rirOffset) > 2) {
    return { error: "次數修正要在 −2 到 +2 之間" };
  }

  const chartOffset = raw.chartOffset === undefined ? 0 : raw.chartOffset;
  if (typeof chartOffset !== "number" || !Number.isFinite(chartOffset) || Math.abs(chartOffset) > 10) {
    return { error: "百分比修正要在 −10 到 +10 個百分點之間" };
  }

  const tolIn = (raw.tolerance ?? {}) as Record<string, unknown>;
  const tolerance = { ...base.tolerance };
  for (const key of ["speed", "rir"] as const) {
    const value = tolIn[key];
    if (value === undefined) continue;
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0.5 || value > 3) {
      return { error: "容許差距要在 0.5–3 之間" };
    }
    tolerance[key] = roundHalf(value);
  }
  if (tolerance.rir < tolerance.speed) return { error: "次數的容許差距不能比速度小（次數排在速度之後）" };

  const coachNote = typeof raw.coachNote === "string" ? raw.coachNote.trim().slice(0, 300) : "";

  return {
    value: {
      lift,
      feelAnchors,
      speedMap,
      velocity,
      rirOffset: roundHalf(rirOffset),
      chartOffset: roundHalf(chartOffset),
      tolerance,
      coachNote,
      updatedAt: new Date().toISOString(),
    },
  };
}

/** 實測速度 → RPE（RPE 8 與 RPE 10 兩點線性內插、外插，限制在 5–10）。沒有校正就回傳 null。 */
export function velocityToRpe(profile: LiftRpeProfile, velocityMs: number): number | null {
  const { at8, at10 } = profile.velocity;
  if (at8 == null || at10 == null || !(at8 > at10) || !(velocityMs > 0)) return null;
  return roundHalf(clampRpe(10 - (2 * (velocityMs - at10)) / (at8 - at10)));
}

export function speedToRpe(profile: LiftRpeProfile, speed: SpeedKey): number {
  return profile.speedMap[speed];
}

/** 剩餘次數 → RPE（含個人修正）。atMost 表示「最多這個 RPE」。 */
export function rirToRpe(profile: LiftRpeProfile, rir: RirKey): { rpe: number; atMost: boolean } {
  return { rpe: clampRpe(RIR_BASE[rir] + profile.rirOffset), atMost: rir === "4+" };
}

/**
 * aligned：三者一致。
 * rir_only：體感與速度一致，只有次數不合 → 記成次數估計偏差，不算不一致。
 * speed_off：速度和體感不合（次數沒有同時指向同一邊）→ 請教練看影片。
 * both_off：速度與次數都朝同一邊偏離體感 → 體感本身可能要重新校正。
 */
export type RpeVerdict = "aligned" | "rir_only" | "speed_off" | "both_off";

export interface PersonalRpeCheck {
  /** 最終 RPE，永遠等於體感。 */
  rpe: number;
  verdict: RpeVerdict;
  /** 給舊畫面用：只有速度不合才算不一致。 */
  consistent: boolean;
  speedRpe: number;
  speedSource: "velocity" | "descriptor";
  rirRpe: number;
  rirAtMost: boolean;
  message: string;
}

export function checkPersonalRpe(
  profile: LiftRpeProfile,
  input: { feel: number; speed: SpeedKey; rir: RirKey; velocityMs?: number | null },
): PersonalRpeCheck {
  const { feel } = input;
  const measured = input.velocityMs != null ? velocityToRpe(profile, input.velocityMs) : null;
  const speedRpe = measured ?? speedToRpe(profile, input.speed);
  const speedSource = measured != null ? "velocity" : "descriptor";
  const rir = rirToRpe(profile, input.rir);

  const speedDiff = speedRpe - feel;
  const speedOff = Math.abs(speedDiff) >= profile.tolerance.speed;
  const rirDiff = rir.atMost ? Math.max(0, feel - rir.rpe) : rir.rpe - feel;
  const rirOff = rir.atMost ? feel - rir.rpe >= profile.tolerance.rir : Math.abs(rirDiff) >= profile.tolerance.rir;
  // atMost 只會判斷「體感比次數高」，方向是 −1。
  const rirDirection = rir.atMost ? -1 : Math.sign(rirDiff);

  let verdict: RpeVerdict;
  if (!speedOff && !rirOff) verdict = "aligned";
  else if (!speedOff) verdict = "rir_only";
  else if (rirOff && Math.sign(speedDiff) === rirDirection) verdict = "both_off";
  else verdict = "speed_off";

  const speedText = `${speedSource === "velocity" ? "實測速度" : "速度"}像 RPE ${speedRpe}`;
  const rirText = `次數像 RPE ${rir.atMost ? `≤${rir.rpe}` : rir.rpe}`;
  const message = {
    aligned: `體感 ${feel}，速度與次數都對得上`,
    rir_only: `體感 ${feel} 與速度一致；${rirText}，記為次數估計偏差`,
    speed_off: `體感 ${feel}，但${speedText}，請教練看影片`,
    both_off: `體感 ${feel}，但${speedText}、${rirText}，體感可能需要重新校正`,
  }[verdict];

  return {
    rpe: feel,
    verdict,
    consistent: verdict === "aligned" || verdict === "rir_only",
    speedRpe,
    speedSource,
    rirRpe: rir.rpe,
    rirAtMost: rir.atMost,
    message,
  };
}

// ---------- 校正：從紀錄算建議，教練決定要不要套用 ----------

export interface CalibrationSample {
  date: string;
  feel: number;
  speed: SpeedKey;
  rir: RirKey;
  velocityMs: number | null;
}

export interface CalibrationSuggestion {
  field: "speedMap" | "rirOffset" | "velocity" | "chartOffset";
  key?: SpeedKey;
  current: number | string;
  suggested: number | string;
  samples: number;
  reason: string;
}

export interface LiftCalibration {
  lift: MainLift;
  samples: number;
  /** 依目前量表重新判斷的結果分布 */
  verdicts: Record<RpeVerdict, number>;
  /** 速度描述 → 這位學員選這個描述時，體感的中位數 */
  speedFeel: Partial<Record<SpeedKey, { median: number; n: number }>>;
  /** 平均「體感 − 次數對照（未修正）」；有 4+ 的樣本不計 */
  rirBias: number | null;
  suggestions: CalibrationSuggestion[];
}

export const CALIBRATION_MIN = { speed: 3, rir: 4, velocity: 4 } as const;

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** 讓建議後的速度對照仍然遞增：往前補平。 */
function monotonic(map: Record<SpeedKey, number>): Record<SpeedKey, number> {
  const next = { ...map };
  for (let i = 1; i < SPEED_KEYS.length; i += 1) {
    if (next[SPEED_KEYS[i]] < next[SPEED_KEYS[i - 1]]) next[SPEED_KEYS[i]] = next[SPEED_KEYS[i - 1]];
  }
  return next;
}

/**
 * 體感是基準：看這位學員選某個速度描述時，體感通常是幾，差 ≥ 0.5 且樣本夠就建議改速度對照。
 * 次數同理算平均偏差，建議 rirOffset。有實測速度時，以體感對速度做線性迴歸，建議 RPE 8／10 的速度。
 * 建議只是建議，不會自動寫入。
 */
export function buildCalibration(profile: LiftRpeProfile, samples: CalibrationSample[]): LiftCalibration {
  const verdicts: Record<RpeVerdict, number> = { aligned: 0, rir_only: 0, speed_off: 0, both_off: 0 };
  for (const sample of samples) verdicts[checkPersonalRpe(profile, sample).verdict] += 1;

  const speedFeel: LiftCalibration["speedFeel"] = {};
  for (const key of SPEED_KEYS) {
    const feels = samples.filter((sample) => sample.speed === key && sample.velocityMs == null).map((sample) => sample.feel);
    if (feels.length) speedFeel[key] = { median: median(feels), n: feels.length };
  }

  const suggestions: CalibrationSuggestion[] = [];
  const proposed = { ...profile.speedMap };
  for (const key of SPEED_KEYS) {
    const stat = speedFeel[key];
    if (!stat || stat.n < CALIBRATION_MIN.speed) continue;
    proposed[key] = roundHalf(stat.median);
  }
  const fixed = monotonic(proposed);
  for (const key of SPEED_KEYS) {
    const stat = speedFeel[key];
    if (!stat || stat.n < CALIBRATION_MIN.speed) continue;
    if (Math.abs(fixed[key] - profile.speedMap[key]) < 0.5) continue;
    suggestions.push({
      field: "speedMap",
      key,
      current: profile.speedMap[key],
      suggested: fixed[key],
      samples: stat.n,
      reason: `選「${SPEED_LABEL[key].short}」的 ${stat.n} 組，體感中位數是 ${stat.median}`,
    });
  }

  const rirSamples = samples.filter((sample) => sample.rir !== "4+");
  const rirBias = rirSamples.length
    ? Math.round((rirSamples.reduce((sum, sample) => sum + (sample.feel - RIR_BASE[sample.rir]), 0) / rirSamples.length) * 100) / 100
    : null;
  if (rirBias != null && rirSamples.length >= CALIBRATION_MIN.rir) {
    const suggested = Math.max(-2, Math.min(2, roundHalf(rirBias)));
    if (Math.abs(suggested - profile.rirOffset) >= 0.5) {
      suggestions.push({
        field: "rirOffset",
        current: profile.rirOffset,
        suggested,
        samples: rirSamples.length,
        reason:
          rirBias > 0
            ? `平均體感比次數對照高 ${rirBias}：這位學員習慣把剩餘次數講多`
            : `平均體感比次數對照低 ${Math.abs(rirBias)}：這位學員習慣把剩餘次數講少`,
      });
    }
  }

  const velocitySamples = samples.filter((sample) => sample.velocityMs != null && sample.velocityMs > 0);
  if (velocitySamples.length >= CALIBRATION_MIN.velocity) {
    const xs = velocitySamples.map((sample) => sample.velocityMs as number);
    const ys = velocitySamples.map((sample) => sample.feel);
    const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
    const my = ys.reduce((a, b) => a + b, 0) / ys.length;
    const sxx = xs.reduce((sum, x) => sum + (x - mx) ** 2, 0);
    const slope = sxx > 0 ? xs.reduce((sum, x, i) => sum + (x - mx) * (ys[i] - my), 0) / sxx : 0;
    if (slope < 0) {
      const at = (rpe: number) => Math.round((mx + (rpe - my) / slope) * 100) / 100;
      const at8 = at(8);
      const at10 = at(10);
      if (at10 > 0 && at8 > at10) {
        const current = profile.velocity.at8 != null && profile.velocity.at10 != null ? `${profile.velocity.at8} / ${profile.velocity.at10}` : "未設定";
        const suggested = `${at8} / ${at10}`;
        if (current !== suggested) {
          suggestions.push({
            field: "velocity",
            current,
            suggested,
            samples: velocitySamples.length,
            reason: `依 ${velocitySamples.length} 組實測速度與體感推算 RPE 8 ／ RPE 10 的速度（m/s）`,
          });
        }
      }
    }
  }

  return { lift: profile.lift, samples: samples.length, verdicts, speedFeel, rirBias, suggestions };
}

/** 把一條建議套到量表上（教練按「套用」時用）。 */
export function applySuggestion(profile: LiftRpeProfile, suggestion: CalibrationSuggestion): LiftRpeProfile {
  const next: LiftRpeProfile = {
    ...profile,
    speedMap: { ...profile.speedMap },
    velocity: { ...profile.velocity },
    tolerance: { ...profile.tolerance },
    feelAnchors: { ...profile.feelAnchors },
  };
  if (suggestion.field === "speedMap" && suggestion.key) {
    next.speedMap[suggestion.key] = Number(suggestion.suggested);
    next.speedMap = monotonic(next.speedMap);
  } else if (suggestion.field === "chartOffset") {
    next.chartOffset = Number(suggestion.suggested);
  } else if (suggestion.field === "rirOffset") {
    next.rirOffset = Number(suggestion.suggested);
  } else if (suggestion.field === "velocity") {
    const [at8, at10] = String(suggestion.suggested).split("/").map((part) => Number(part.trim()));
    next.velocity = { at8, at10 };
  }
  return next;
}
