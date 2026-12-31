import { noDashes, numbersIn, onlyAllowedNumbers } from "@/lib/ai-text";
import { geminiEnabled, geminiJson, geminiModel } from "@/lib/gemini";
import type { CachedWeeklyAiSummary, StudentWeeklyReport } from "@/lib/student-weekly-report";

const SYSTEM = `你是健力與力量訓練總教練的數據助理。系統會給你「學員A」本週已由規則算好的匿名週報數據 JSON。
請用繁體中文（台灣慣用詞，例如：深蹲、臥推、硬舉、組數、容量、頂組、回拉組、恢復、睡眠）寫 2 到 4 句精簡摘要給教練看：
1. 先用 1 到 2 句給出本週整體評估（推進吸收、RPE 偏差、恢復或容量狀態）。
2. 再用 1 到 2 句指出下週最值得調整的 1 到 2 件事。
嚴格規則：
- 只能引用輸入 JSON 裡已經出現過的數字；若要建議調整方向而輸入裡沒有具體數字，請用定性描述（例如「維持頂組重量」「減少輔助項組數」「優先補足睡眠」），絕對不可以自己編造任何新數字或百分比。
- 不要使用破折號（—、–、——、--），請改用逗號、頓號或冒號。
- 不要稱呼真實姓名，直接以「本週」或「該學員」開頭即可。
- 回傳格式必須是 JSON：{"summary": "2 到 4 句繁體中文摘要"}`;

/** 失敗後暫停重試同一個指紋 2 分鐘，避免背景重複打 API。 */
const FAILURE_RETRY_MS = 2 * 60_000;
const failedAt = new Map<string, number>();

export function resetWeeklyReportAiFailures() {
  failedAt.clear();
}

/**
 * 建立送往 Gemini 的去識別化（Pseudonymous）輸入：
 * 嚴格排除真實姓名、Email、任何內部 ID（studentId、dayId、cycleId）、週期自訂名稱、以及所有自由文字備註（studentNote、pain.note、coachNote）。
 */
export function buildWeeklyReportAiPayload(report: StudentWeeklyReport) {
  return {
    subject: "學員A",
    cycleWeekNo: report.cycle?.weekNo ?? null,
    cycleTotalWeeks: report.cycle?.weeks ?? null,
    overallFlag: report.overall.flag,
    completion: {
      plannedDays: report.completion.plannedDays,
      doneDays: report.completion.doneDays,
      skippedDays: report.completion.skippedDays,
      plannedSets: report.completion.plannedSets,
      doneSets: report.completion.doneSets,
    },
    rpe: {
      flag: report.rpe.flag,
      reportedAvg: report.rpe.reportedAvg,
      targetAvg: report.rpe.targetAvg,
      drift: report.rpe.drift,
      withinSessionDrift: report.rpe.withinSessionDrift,
      lifts: report.rpe.lifts
        .filter((l) => l.sets > 0)
        .map((l) => ({
          lift: l.label,
          reportedAvg: l.reportedAvg,
          targetAvg: l.targetAvg,
          drift: l.drift,
          flag: l.flag,
        })),
    },
    sleep: {
      flag: report.sleep.flag,
      daysLogged: report.sleep.daysLogged,
      avgHours: report.sleep.avgHours,
      sdHours: report.sleep.sdHours,
      deltaVsBaseline: report.sleep.deltaVsBaseline,
    },
    loadProgression: {
      flag: report.loadProgression.flag,
      totalTonnageKg: report.loadProgression.totalTonnageKg,
      tonnageChangePct: report.loadProgression.tonnageChangePct,
      lifts: report.loadProgression.lifts
        .filter((l) => l.trained)
        .map((l) => ({
          lift: l.label,
          topKg: l.topKg,
          topDeltaPct: l.topDeltaPct,
          avgKg: l.avgKg,
          workingSets: l.workingSets,
          prescribedSets: l.prescribedSets,
          status: l.curveStatusLabel,
          mode: l.modeLabel,
          nextWeekLoadKg: l.nextWeek?.loadKg ?? null,
          nextWeekRatePct: l.nextWeek?.ratePct ?? null,
        })),
    },
    e1rm: {
      flag: report.e1rm.flag,
      lifts: report.e1rm.lifts
        .filter((l) => l.currentKg !== null)
        .map((l) => ({
          lift: l.label,
          e1rmKg: l.currentKg,
          deltaPct: l.deltaPct,
          weeklyRatePct: l.weeklyRatePct,
        })),
    },
    srpe: {
      flag: report.srpe.flag,
      recordedDays: report.srpe.recordedDays,
      completedDays: report.srpe.completedDays,
      weeklyLoadAu: report.srpe.weeklyLoadAu,
      acwr: report.srpe.acwr,
    },
    duration: {
      flag: report.duration.flag,
      avgActualMinutes: report.duration.avgActualMinutes,
      typicalMinutes: report.duration.typicalMinutes,
      overrunCount: report.duration.overrunCount,
      overrunThresholdPct: report.duration.overrunThresholdPct,
    },
    recovery: {
      flag: report.recovery.flag,
      status: report.recovery.statusLabel,
      metrics: report.recovery.metrics
        .filter((m) => m.recorded)
        .map((m) => ({
          metric: m.label,
          unit: m.unit,
          avg: m.currentAvg,
          baseline: m.baselineMedian,
          deltaPct: m.deltaPct,
          flag: m.flag,
        })),
      pains: report.recovery.pains.map((p) => ({
        area: p.label,
        days: p.days,
        maxLevel: p.maxLevel,
        trend: p.trend,
      })),
      missingMetrics: report.recovery.missingMetrics,
    },
    accessories: {
      flag: report.accessories.flag,
      counts: report.accessories.counts,
      tonnageChangePct: report.accessories.tonnageChangePct,
    },
    sixPatterns: {
      developmentFlag: report.sixPatterns.developmentFlag,
      balanceFlag: report.sixPatterns.balance.flag,
      upperPushSets: report.sixPatterns.balance.upperPushSets,
      upperPullSets: report.sixPatterns.balance.upperPullSets,
      squatSets: report.sixPatterns.balance.squatSets,
      hingeSets: report.sixPatterns.balance.hingeSets,
      ratios: report.sixPatterns.ratios
        .filter((r) => r.ratio !== null)
        .map((r) => ({ label: r.label, ratio: r.ratio, flag: r.flag })),
    },
  };
}

/** 驗證 AI 回傳的摘要：2 到 4 句繁體中文、無破折號、所有出現的數字皆來自輸入 payload。 */
export function validateWeeklyAiSummary(rawText: unknown, payload: ReturnType<typeof buildWeeklyReportAiPayload>): string | null {
  if (typeof rawText !== "string") return null;
  const cleaned = noDashes(
    rawText
      .replace(/\s+/g, " ")
      .replace(/學員\s*A\s*(?=本週)/gi, "")
      .replace(/學員\s*A/gi, "該學員")
      .trim(),
  );
  if (cleaned.length < 18 || cleaned.length > 420) return null;
  // 以句號、驚嘆號、問號切句
  const sentences = cleaned
    .split(/[。！？!?]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  if (sentences.length < 2 || sentences.length > 4) return null;
  // 確保結尾有句號
  const normalized = /[。！？]$/.test(cleaned) ? cleaned : `${cleaned}。`;
  // 允許 payload 內出現的所有數字（把 subject "學員A" 排除後取數字集合）
  const allowed = numbersIn({ ...payload, subject: "" });
  if (!onlyAllowedNumbers(normalized, allowed)) return null;
  return normalized;
}

/**
 * 非同步產生週報 AI 摘要；未設定 GEMINI_API_KEY、冷卻中、逾時或驗證不通過時一律靜默回傳 null。
 */
export async function generateWeeklyReportAiSummary(
  report: StudentWeeklyReport,
  inputHash: string,
): Promise<CachedWeeklyAiSummary | null> {
  if (!geminiEnabled()) return null;
  const failTime = failedAt.get(inputHash);
  if (failTime && Date.now() - failTime < FAILURE_RETRY_MS) return null;

  const payload = buildWeeklyReportAiPayload(report);
  const parsed = (await geminiJson(SYSTEM, payload)) as { summary?: unknown; text?: unknown } | null;
  const candidate = parsed?.summary ?? parsed?.text;
  const valid = validateWeeklyAiSummary(candidate, payload);
  if (!valid) {
    failedAt.set(inputHash, Date.now());
    return null;
  }
  failedAt.delete(inputHash);
  return {
    text: valid,
    model: geminiModel(),
    generatedAt: new Date().toISOString(),
    inputHash,
  };
}
