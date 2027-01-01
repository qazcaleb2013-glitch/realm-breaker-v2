import { weeklyProgress } from "@/lib/analytics";
import { bodyweightStatus } from "@/lib/bodyweight";
import { deloadAdvice } from "@/lib/deload";
import { riskProfile } from "@/lib/risk";
import { rpeAccuracy } from "@/lib/rpe-accuracy";
import { trainingLoad } from "@/lib/training-load";
import type { Database } from "@/lib/types";

const LIFT = { squat: "深蹲", bench: "臥推", deadlift: "硬舉" } as const;
type Lift = keyof typeof LIFT;

export interface BriefSuggestion {
  /** 建議的動作（教練自己決定要不要做，系統不會自動改課表） */
  text: string;
  /** 依據（哪個數據） */
  because: string;
  /** 訊號強度：幾個獨立訊號指向同一件事 */
  confidence: "高" | "中" | "低";
}
export interface StudentBrief {
  studentId: string; name: string;
  /** 一句話總結 */
  headline: string;
  /** 這週看到的事實（白話） */
  facts: string[];
  suggestions: BriefSuggestion[];
  /** 資料夠不夠：可用的訊號數 */
  signals: number;
  /** AI 改寫過的版本（有設定金鑰才有） */
  aiText?: string;
}

const r1 = (n: number) => Math.round(n * 10) / 10;

/** e1RM 近 4 週變化（%）：最近 2 週最佳 vs 再前 2 週最佳。 */
function trend(db: Database, studentId: string): Partial<Record<Lift, number>> {
  const w = weeklyProgress(db, studentId).slice(-4);
  const out: Partial<Record<Lift, number>> = {};
  if (w.length < 3) return out;
  for (const k of Object.keys(LIFT) as Lift[]) {
    const old = Math.max(0, ...w.slice(0, w.length - 2).map((x) => x[k] ?? 0));
    const now = Math.max(0, ...w.slice(-2).map((x) => x[k] ?? 0));
    if (old && now) out[k] = r1(((now - old) / old) * 100);
  }
  return out;
}

/**
 * AI 教練助理（規則版）：把各項數據整理成白話摘要 + 建議。
 * 只產生文字，不會動課表；每條建議都附上依據，讓教練判斷。
 */
export function studentBrief(db: Database, studentId: string, name: string, today: string): StudentBrief {
  const facts: string[] = [];
  const sug: BriefSuggestion[] = [];
  let signals = 0;

  const t = trend(db, studentId);
  const tk = Object.keys(t) as Lift[];
  if (tk.length) {
    signals++;
    facts.push(`近 4 週 e1RM：${tk.map((k) => `${LIFT[k]} ${t[k]! >= 0 ? "+" : ""}${t[k]}%`).join("、")}`);
  }
  const rising = tk.filter((k) => t[k]! >= 1.5);
  const flat = tk.filter((k) => t[k]! <= 0);

  const risk = riskProfile(db, studentId, name, today);
  if (risk.score !== null) {
    signals++;
    facts.push(`疲勞風險 ${risk.score}／100${risk.reasons.length ? `（${risk.reasons.join("、")}）` : ""}`);
  }

  const acc = rpeAccuracy(db, studentId, today);
  for (const a of acc) {
    signals++;
    if (a.diff <= -0.75) {
      facts.push(`${LIFT[a.lift]} 回報 RPE 比目標低 ${Math.abs(a.diff)}（${a.sets} 組）`);
      if (risk.level !== "high") sug.push({ text: `${LIFT[a.lift]} 下週頂組可以試著加 2.5 至 5 kg`, because: `RPE 常低報 ${a.diff}${rising.includes(a.lift) ? "、e1RM 也在進步" : ""}`, confidence: rising.includes(a.lift) ? "高" : "中" });
    } else if (a.diff >= 0.75) {
      facts.push(`${LIFT[a.lift]} 回報 RPE 比目標高 +${a.diff}（${a.sets} 組）`);
      sug.push({ text: `${LIFT[a.lift]} 先維持重量，或把頂組降 2.5 kg`, because: `RPE 常高報 +${a.diff}${flat.includes(a.lift) ? "、e1RM 停滯" : ""}`, confidence: flat.includes(a.lift) || risk.level === "high" ? "高" : "中" });
    }
  }

  const dl = deloadAdvice(db, studentId, today);
  if (dl.suggest) sug.unshift({ text: "下週安排減量週（主項組數 × 0.6）", because: dl.reasons.join("、"), confidence: dl.reasons.length >= 3 ? "高" : "中" });
  else if (risk.level === "high") sug.unshift({ text: "這週先別加重，留意睡眠和恢復，必要時減少組數", because: risk.reasons.join("、") || "多個風險軸偏高", confidence: "中" });

  const tl = trainingLoad(db, studentId, today);
  if (tl.ratio !== null) {
    signals++;
    facts.push(`本週訓練負荷是前 4 週平均的 ${tl.ratio} 倍`);
    if (tl.ratio >= 1.5 && !dl.suggest) sug.push({ text: "本週負荷暴增，剩下的課先不要再加量", because: `急慢性負荷比 ${tl.ratio}（建議 0.8 至 1.3）`, confidence: "中" });
  }

  const bw = bodyweightStatus(db, studentId, today);
  if (bw.comp && bw.comp.diff !== null) {
    signals++;
    const { diff, projected, weightClass, days, name: comp } = bw.comp;
    facts.push(`距離 ${comp} 還有 ${days} 天，體重 ${diff > 0 ? `超過量級 ${diff}` : `低於量級 ${Math.abs(diff)}`} kg`);
    if (projected !== null && projected > weightClass && days > 0) {
      const need = r1(((projected - weightClass) / days) * 7);
      sug.push({ text: `照目前速度比賽日會在 ${projected} kg，每週需要再多降約 ${need} kg`, because: `每週變化 ${bw.perWeek ?? 0} kg`, confidence: days <= 21 ? "高" : "低" });
    }
  }

  if (!sug.length && rising.length && risk.level !== "high") sug.push({ text: "照原計畫進行", because: `${rising.map((k) => LIFT[k]).join("、")} 正在進步，疲勞也在可控範圍`, confidence: "中" });

  const headline = signals === 0 ? "這週資料太少，請學員多記錄 RPE、睡眠和整堂課感覺。"
    : dl.suggest || risk.level === "high" ? "疲勞訊號偏多，這週以恢復為優先。"
    : rising.length >= 2 ? "狀態不錯，多數大項在進步。"
    : flat.length >= 2 ? "進步趨緩，可以檢查課表刺激或恢復。"
    : "整體穩定。";
  return { studentId, name, headline, facts, suggestions: sug.slice(0, 4), signals };
}

export function teamBrief(db: Database, coachId: string, today: string): StudentBrief[] {
  const rank = (b: StudentBrief) => b.suggestions.filter((s) => s.confidence === "高").length * 2 + b.suggestions.length;
  return db.students.filter((s) => s.coachId === coachId && s.active)
    .map((s) => studentBrief(db, s.id, s.name, today))
    .sort((a, b) => rank(b) - rank(a));
}
