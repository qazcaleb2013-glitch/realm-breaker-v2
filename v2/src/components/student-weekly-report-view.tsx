"use client";

import Link from "next/link";
import { Children, useEffect, useState, type ReactNode } from "react";
import { Btn, Card, ErrorList, Skeleton } from "@/components/shell";
import { FLAG_TONE_STYLE, FlagBadge as SharedFlagBadge } from "@/components/flag-badge";
import { SafeMarkdown } from "@/components/safe-markdown";
import { api, ApiError, useRemote } from "@/lib/client";
import { addDays } from "@/lib/dates";
import type {
  StoredReportMeta,
  StudentWeekOption,
  StudentWeeklyReportResponse,
} from "@/app/api/coach/student-weekly-report/route";
import type {
  CachedWeeklyAiSummary,
  ReportFlag,
  StudentWeeklyReport,
} from "@/lib/student-weekly-report";
import type { StudentWeeklyEvaluationRecord } from "@/lib/types";

const FLAG_STYLE: Record<ReportFlag, { badge: string; dot: string; label: string; border: string }> = {
  green: { ...FLAG_TONE_STYLE.green, label: "正常" },
  yellow: { ...FLAG_TONE_STYLE.yellow, label: "留意" },
  red: { ...FLAG_TONE_STYLE.red, label: "警示" },
  none: { ...FLAG_TONE_STYLE.none, label: "缺資料" },
};

const OVERALL_FLAG_TEXT: Record<ReportFlag, string> = {
  green: "綠燈：推進與恢復穩定",
  yellow: "黃燈：局部指標需留意",
  red: "紅燈：建議調整負荷或恢復",
  none: "待補資料",
};

const signed = (n: number) => `${n > 0 ? "+" : ""}${n}`;
const md = (d: string) => d.slice(5).replace("-", "/");
const fmtTime = (iso: string) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 16);
  return new Intl.DateTimeFormat("zh-TW", {
    timeZone: "Asia/Taipei",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);
};

// 前端 AI 非同步快取：避免切換區塊時重複請求，失敗後冷卻 2 分鐘
const AI_COOLDOWN_MS = 2 * 60_000;
const aiMemory = new Map<string, { ai: CachedWeeklyAiSummary | null; at: number }>();
const aiInflight = new Map<string, Promise<CachedWeeklyAiSummary | null>>();

function fetchReportAi(studentId: string, week: string, versionKey: string): Promise<CachedWeeklyAiSummary | null> {
  const cacheKey = `${studentId}|${week}|${versionKey}`;
  const hit = aiMemory.get(cacheKey);
  if (hit && (hit.ai || Date.now() - hit.at < AI_COOLDOWN_MS)) {
    return Promise.resolve(hit.ai);
  }
  const running = aiInflight.get(cacheKey);
  if (running) return running;
  const task = (async () => {
    try {
      const res = await fetch(
        `/api/coach/student-weekly-report/ai?studentId=${encodeURIComponent(studentId)}&week=${encodeURIComponent(week)}`,
        { method: "GET", cache: "no-store", signal: AbortSignal.timeout(35_000) },
      );
      if (!res.ok) {
        aiMemory.set(cacheKey, { ai: null, at: Date.now() });
        return null;
      }
      const json = (await res.json().catch(() => null)) as { ai?: CachedWeeklyAiSummary | null } | null;
      const ai = json?.ai && typeof json.ai.text === "string" ? json.ai : null;
      aiMemory.set(cacheKey, { ai, at: Date.now() });
      return ai;
    } catch {
      aiMemory.set(cacheKey, { ai: null, at: Date.now() });
      return null;
    } finally {
      aiInflight.delete(cacheKey);
    }
  })();
  aiInflight.set(cacheKey, task);
  return task;
}

function FlagBadge({ flag, text }: { flag: ReportFlag; text?: string }) {
  return <SharedFlagBadge tone={flag} label={text ?? FLAG_STYLE[flag].label} />;
}

function SectionHead({
  id,
  no,
  title,
  flag,
  flagText,
  right,
}: {
  id: string;
  no: string;
  title: string;
  flag: ReportFlag;
  flagText?: string;
  right?: ReactNode;
}) {
  const dotCls =
    flag === "red"
      ? "bg-[var(--status-alert)]"
      : flag === "yellow"
        ? "bg-[var(--status-watch)]"
        : flag === "green"
          ? "bg-[var(--status-ok)]"
          : "bg-[var(--text-dim)]";
  return (
    <div id={id} className="scroll-mt-20 flex flex-wrap items-center justify-between gap-2">
      <div className="flex min-w-0 items-center gap-2.5">
        <span className="font-mono text-[12px] font-medium text-[var(--text-muted)] tabular-nums">
          {no}
        </span>
        <h2 className="truncate text-[15px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
          {title}
        </h2>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {right}
        <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--text-secondary)]">
          <span className={`h-[6px] w-[6px] rounded-full ${dotCls}`} aria-hidden="true" />
          <span>{flagText ?? FLAG_STYLE[flag].label}</span>
        </span>
      </div>
    </div>
  );
}

/**
 * 可收合明細區（RB-16 混合方向）：九個明細區預設收合，點九宮格自動展開並捲動。
 */
function ReportSection({ className = "space-y-3", children }: { className?: string; children: ReactNode }) {
  const [head, ...body] = Children.toArray(children);
  return (
    <details data-report-sec className="group border-b border-[var(--rule)]">
      <summary className="flex min-h-[54px] cursor-pointer list-none items-center gap-3 py-3 [&::-webkit-details-marker]:hidden">
        <div className="min-w-0 flex-1">{head}</div>
        <svg
          viewBox="0 0 24 24"
          width="16"
          height="16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="shrink-0 text-[var(--text-muted)] transition-transform group-open:rotate-180"
          aria-hidden="true"
        >
          <path d="M6 9l6 6 6-6" />
        </svg>
      </summary>
      <div className={`pb-5 pt-1 ${className}`}>{body}</div>
    </details>
  );
}

function openSection(id: string) {
  const el = document.getElementById(id);
  const details = el?.closest("details");
  if (details && !details.open) details.open = true;
}

function MetricBox({ label, value, sub, highlight }: { label: string; value: string; sub?: string; highlight?: boolean }) {
  return (
    <div className="rounded-lg border border-line/70 bg-bg/70 p-2.5">
      <p className="text-[11px] text-muted">{label}</p>
      <p className={`mt-0.5 font-mono text-base font-extrabold tabular-nums ${highlight ? "text-brand" : "text-ink"}`}>
        {value}
      </p>
      {sub && <p className="mt-0.5 text-[11px] text-muted">{sub}</p>}
    </div>
  );
}

export function StudentWeeklyReportView({
  studentId,
  week,
  onNavigate,
}: {
  studentId: string;
  week: string;
  onNavigate: (studentId: string, week: string) => void;
}) {
  const [overrunPct, setOverrunPct] = useState<number>(20);
  const [actionError, setActionError] = useState("");
  const [regenerating, setRegenerating] = useState(false);
  const [requestingEval, setRequestingEval] = useState(false);
  const [evalNotice, setEvalNotice] = useState("");
  const [fetchedAi, setFetchedAi] = useState<{ key: string; ai: CachedWeeklyAiSummary | null }>({
    key: "",
    ai: null,
  });

  const queryKey = `swr|${studentId}|${week}|${overrunPct}`;
  const { data, error: loadError, reload } = useRemote(() => {
    const qs = new URLSearchParams();
    if (studentId) qs.set("studentId", studentId);
    if (week) qs.set("week", week);
    if (overrunPct !== 20) qs.set("overrunPct", String(overrunPct));
    return api<StudentWeeklyReportResponse>(`/api/coach/student-weekly-report?${qs.toString()}`);
  }, queryKey);

  // 背景載入選用 Gemini 摘要（完全衍生狀態，無同步 setState）
  const resolvedSid = data?.studentId ?? null;
  const resolvedWeek = data?.week ?? "";
  const storedAi = data?.stored?.aiSummary ?? null;
  const aiAvailable = data?.aiAvailable ?? false;
  const aiVersionKey = `${data?.stored?.version ?? 0}:${data?.stored?.generatedAt ?? "live"}`;
  const targetAiKey = resolvedSid && resolvedWeek ? `${resolvedSid}|${resolvedWeek}|${aiVersionKey}` : "";
  const shouldFetchAi = Boolean(
    resolvedSid &&
      resolvedWeek &&
      data?.report &&
      !storedAi &&
      aiAvailable &&
      targetAiKey &&
      fetchedAi.key !== targetAiKey,
  );

  useEffect(() => {
    if (!shouldFetchAi || !resolvedSid || !resolvedWeek) return;
    let cancelled = false;
    fetchReportAi(resolvedSid, resolvedWeek, aiVersionKey).then((ai) => {
      if (!cancelled) setFetchedAi({ key: targetAiKey, ai });
    });
    return () => {
      cancelled = true;
    };
  }, [shouldFetchAi, resolvedSid, resolvedWeek, aiVersionKey, targetAiKey]);

  function selectStudent(nextSid: string) {
    setActionError("");
    setEvalNotice("");
    onNavigate(nextSid, "");
  }

  function selectWeek(nextWeek: string) {
    setActionError("");
    setEvalNotice("");
    onNavigate(resolvedSid ?? studentId, nextWeek);
  }

  async function requestAiReEvaluation() {
    if (!resolvedSid || !resolvedWeek) return;
    setRequestingEval(true);
    setActionError("");
    setEvalNotice("");
    try {
      await api<{ ok: boolean; evalWebhookSentAt: string }>(
        "/api/coach/student-weekly-report/evaluate",
        {
          method: "POST",
          body: {
            studentId: resolvedSid,
            week: resolvedWeek,
          },
        },
      );
      setEvalNotice("已送出 AI 評估請求，完成後將自動更新於此區塊。");
      reload();
    } catch (e) {
      setActionError(e instanceof ApiError ? e.message : "送出 AI 評估請求失敗");
    } finally {
      setRequestingEval(false);
    }
  }

  async function regenerate() {
    if (!resolvedSid || !resolvedWeek) return;
    setRegenerating(true);
    setActionError("");
    try {
      await api<{
        stored: StoredReportMeta;
        report: StudentWeeklyReport;
        aiAvailable: boolean;
      }>("/api/coach/student-weekly-report", {
        method: "POST",
        body: {
          studentId: resolvedSid,
          week: resolvedWeek,
          overrunThresholdPct: overrunPct,
        },
      });
      reload();
    } catch (e) {
      setActionError(e instanceof ApiError ? e.message : "重新產生週報失敗");
    } finally {
      setRegenerating(false);
    }
  }

  const error = actionError || loadError;
  if (!data && !loadError) return <Skeleton rows={4} />;
  if (loadError && !data) return <ErrorList message={loadError} />;
  if (!data || data.students.length === 0) {
    return (
      <Card>
        <p className="text-sm text-muted">目前尚無在學學員，新增學員並排課後即可檢視學員週報。</p>
      </Card>
    );
  }

  const report = data.report;
  const stored = data.stored;
  const activeAi = storedAi ?? (fetchedAi.key === targetAiKey ? fetchedAi.ai : null);
  const aiBusy = shouldFetchAi;

  return (
    <div className="space-y-3">
      {/* 精簡單列選擇器：學員下拉 + 週次切換 + 重新產生圖示鈕（>=44px 大觸控鍵） */}
      <div className="space-y-2 border-b border-[var(--rule)] pb-3">
        <div className="flex items-center gap-1.5">
          <select
            aria-label="選擇學員"
            value={resolvedSid ?? ""}
            onChange={(e) => selectStudent(e.target.value)}
            className="min-h-[44px] max-w-[96px] shrink-0 rounded-[12px] border border-[var(--border-control)] bg-[var(--surface-control)] px-2.5 text-[13px] font-medium text-[var(--text-primary)] outline-none"
          >
            {data.students.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>

          <div className="flex min-h-[44px] min-w-0 flex-1 items-center justify-between gap-0.5 rounded-[12px] border border-[var(--border-control)] bg-[var(--surface-control)] px-0.5">
            <button
              type="button"
              aria-label="上一週"
              onClick={() => selectWeek(addDays(resolvedWeek, -7))}
              className="flex h-[38px] w-[30px] shrink-0 items-center justify-center rounded-[10px] text-base text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              ‹
            </button>
            <WeekSelect
              currentWeek={resolvedWeek}
              options={data.availableWeeks}
              onChange={selectWeek}
            />
            <button
              type="button"
              aria-label="下一週"
              onClick={() => selectWeek(addDays(resolvedWeek, 7))}
              className="flex h-[38px] w-[30px] shrink-0 items-center justify-center rounded-[10px] text-base text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              ›
            </button>
          </div>

          <button
            type="button"
            onClick={regenerate}
            disabled={regenerating}
            aria-label={stored ? "重新產生週報" : "產生並儲存週報"}
            title={stored ? "重新產生週報" : "產生並儲存週報"}
            className={`rb-touch-btn h-[44px] w-[44px] shrink-0 text-[15px] disabled:opacity-50 ${
              !stored || stored.stale ? "border-[var(--accent)] text-[var(--accent)]" : ""
            }`}
          >
            <span className={regenerating ? "inline-block animate-spin" : ""}>↻</span>
          </button>
        </div>

        {/* 單行存檔版本資訊 */}
        <div className="flex flex-wrap items-center justify-between gap-1 text-[11.5px] text-[var(--text-muted)]">
          {stored ? (
            <span className="truncate font-mono">
              {stored.trigger === "auto" ? "自動結算" : "手動產生"} · 第 {stored.version} 版 · {fmtTime(stored.generatedAt)}
            </span>
          ) : (
            <span className="truncate">即時試算預覽（點右側 ↻ 可手動存檔）</span>
          )}
          {stored?.stale && (
            <span className="shrink-0 font-mono text-[11px] font-semibold text-[var(--accent)]">
              紀錄有更新，建議重算
            </span>
          )}
        </div>
      </div>

      <ErrorList message={error} />

      {!report ? (
        <Skeleton rows={3} />
      ) : (
        <ReportBody
          report={report}
          stored={stored}
          aiSummary={activeAi}
          aiLoading={aiBusy}
          evaluations={data.evaluations ?? []}
          evalWebhookSentAt={stored?.evalWebhookSentAt ?? null}
          evalWebhookConfigured={data.evalWebhookConfigured}
          requestingEval={requestingEval}
          evalNotice={evalNotice}
          onRequestEval={requestAiReEvaluation}
          onRefreshEval={reload}
          overrunPct={overrunPct}
          onChangeOverrunPct={setOverrunPct}
        />
      )}
    </div>
  );
}

function WeekSelect({
  currentWeek,
  options,
  onChange,
}: {
  currentWeek: string;
  options: StudentWeekOption[];
  onChange: (w: string) => void;
}) {
  const hasCurrent = options.some((o) => o.week === currentWeek);
  return (
    <select
      aria-label="選擇週次"
      value={currentWeek}
      onChange={(e) => onChange(e.target.value)}
      className="min-w-0 flex-1 truncate bg-transparent text-center text-xs font-extrabold tabular-nums text-ink outline-none"
    >
      {!hasCurrent && currentWeek && (
        <option value={currentWeek}>
          {md(currentWeek)} 至 {md(addDays(currentWeek, 6))}
        </option>
      )}
      {options.map((o) => (
        <option key={o.week} value={o.week}>
          {o.label}
          {o.isComplete ? " ✓" : ""}
        </option>
      ))}
    </select>
  );
}

function ReportBody({
  report,
  stored,
  aiSummary,
  aiLoading,
  evaluations,
  evalWebhookSentAt,
  evalWebhookConfigured,
  requestingEval,
  evalNotice,
  onRequestEval,
  onRefreshEval,
  overrunPct,
  onChangeOverrunPct,
}: {
  report: StudentWeeklyReport;
  stored: StoredReportMeta | null;
  aiSummary: CachedWeeklyAiSummary | null;
  aiLoading: boolean;
  evaluations: StudentWeeklyEvaluationRecord[];
  evalWebhookSentAt: string | null;
  evalWebhookConfigured: boolean;
  requestingEval: boolean;
  evalNotice: string;
  onRequestEval: () => void;
  onRefreshEval: () => void;
  overrunPct: number;
  onChangeOverrunPct: (n: number) => void;
}) {
  const comp = report.completion;
  const sixFlag: ReportFlag =
    report.sixPatterns.balance.flag === "red" || report.sixPatterns.developmentFlag === "red"
      ? "red"
      : report.sixPatterns.balance.flag === "yellow" || report.sixPatterns.developmentFlag === "yellow"
        ? "yellow"
        : report.sixPatterns.balance.flag;

  const radarTiles: { id: string; no: string; label: string; value: string; sub: string; flag: ReportFlag }[] = [
    {
      id: "sec-rpe",
      no: "01",
      label: "整體 RPE",
      value: report.rpe.reportedAvg !== null ? String(report.rpe.reportedAvg) : "無紀錄",
      sub: report.rpe.drift !== null ? `偏差 ${signed(report.rpe.drift)}` : `${report.rpe.totalWorkingSets} 組`,
      flag: report.rpe.flag,
    },
    {
      id: "sec-sleep",
      no: "02",
      label: "睡眠評估",
      value: report.sleep.avgHours !== null ? `${report.sleep.avgHours} 時` : "未記錄",
      sub:
        report.sleep.shortNights > 0
          ? `${report.sleep.shortNights} 晚偏短`
          : report.sleep.daysLogged > 0
            ? `${report.sleep.daysLogged} 天紀錄`
            : "待補填",
      flag: report.sleep.flag,
    },
    {
      id: "sec-load",
      no: "03",
      label: "負荷推進",
      value:
        report.loadProgression.tonnageChangePct !== null
          ? `${signed(report.loadProgression.tonnageChangePct)}%`
          : `${report.loadProgression.totalTonnageKg.toLocaleString()} kg`,
      sub:
        report.loadProgression.tonnageChangePct !== null
          ? report.loadProgression.tonnageChangePct >= 20
            ? "噸位急升"
            : report.loadProgression.tonnageChangePct <= -15
              ? "減量調整"
              : "穩定推進"
          : "本週總噸位",
      flag: report.loadProgression.flag,
    },
    {
      id: "sec-e1rm",
      no: "04",
      label: "主項 e1RM",
      value:
        report.e1rm.lifts.filter((l) => l.currentKg !== null).length > 0
          ? `${report.e1rm.lifts.filter((l) => l.currentKg !== null).length} 項有效`
          : "無紀錄",
      sub:
        report.e1rm.lifts.some((l) => l.deltaKg !== null && l.deltaKg > 0)
          ? "有主項創高"
          : report.e1rm.flag === "green"
            ? "走勢穩定"
            : "需留意走勢",
      flag: report.e1rm.flag,
    },
    {
      id: "sec-srpe",
      no: "05",
      label: "sRPE 負荷",
      value:
        report.srpe.acwr !== null
          ? `ACWR ${report.srpe.acwr}`
          : report.srpe.weeklyLoadAu !== null
            ? `${report.srpe.weeklyLoadAu} AU`
            : "無紀錄",
      sub:
        report.srpe.acwr !== null
          ? report.srpe.acwr >= 1.5
            ? "高負荷區"
            : report.srpe.acwr <= 0.8
              ? "低負荷區"
              : "適當區間"
          : "本週負荷",
      flag: report.srpe.flag,
    },
    {
      id: "sec-duration",
      no: "06",
      label: "訓練時長",
      value: report.duration.avgActualMinutes !== null ? `均 ${report.duration.avgActualMinutes} 分` : "無紀錄",
      sub:
        report.duration.overrunCount > 0
          ? `${report.duration.overrunCount} 堂超時`
          : report.duration.avgActualMinutes !== null
            ? "節奏穩定"
            : "未記錄",
      flag: report.duration.flag,
    },
    {
      id: "sec-recovery",
      no: "07",
      label: "恢復整合",
      value:
        report.recovery.pains.length > 0
          ? `不適 ${report.recovery.pains.length} 處`
          : report.recovery.readinessDaysLogged > 0
            ? `${report.recovery.readinessDaysLogged} 天晨檢`
            : "未記錄",
      sub:
        report.recovery.pains.length > 0
          ? "需關注不適"
          : report.recovery.flag === "red"
            ? "恢復偏低"
            : report.recovery.flag === "yellow"
              ? "局部留意"
              : "狀態正常",
      flag: report.recovery.flag,
    },
    {
      id: "sec-acc",
      no: "08",
      label: "輔助項",
      value:
        report.accessories.items.length > 0
          ? `進 ${report.accessories.counts.up} / 退 ${report.accessories.counts.down}`
          : "無紀錄",
      sub:
        report.accessories.counts.down > 0
          ? "部分退步"
          : report.accessories.items.length > 0
            ? "穩定推進"
            : "尚無資料",
      flag: report.accessories.flag,
    },
    {
      id: "sec-six",
      no: "09",
      label: "六大動作",
      value:
        report.sixPatterns.totalHardSets > 0
          ? `推 ${report.sixPatterns.balance.upperPushSets} : 拉 ${report.sixPatterns.balance.upperPullSets}`
          : "無紀錄",
      sub:
        sixFlag === "red"
          ? "比例失衡"
          : sixFlag === "yellow"
            ? "比例留意"
            : report.sixPatterns.totalHardSets > 0
              ? "結構平衡"
              : "尚無資料",
      flag: sixFlag,
    },
  ];

  const tileDotCls: Record<ReportFlag, string> = {
    red: "bg-[var(--status-alert)]",
    yellow: "bg-[var(--status-watch)]",
    green: "bg-[var(--status-ok)]",
    none: "bg-[var(--text-dim)]",
  };
  const tileSubCls: Record<ReportFlag, string> = {
    red: "text-[var(--accent)]",
    yellow: "text-[var(--text-secondary)]",
    green: "text-[var(--text-muted)]",
    none: "text-[var(--text-dim)]",
  };

  return (
    <div className="space-y-4">
      {/* 總評與下週重點（極簡 1px 細線區塊，無厚重彩邊） */}
      <section className="space-y-3 border-b border-[var(--rule)] pb-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate font-mono text-[11px] font-medium tracking-[0.08em] text-[var(--text-muted)] tabular-nums">
              {report.weekLabel}
              {stored ? ` · 第 ${stored.version} 版` : ""}
            </p>
            <div className="mt-1.5 flex items-center gap-2 text-[14.5px] font-semibold text-[var(--text-primary)]">
              <span className={`h-[6px] w-[6px] shrink-0 rounded-full ${tileDotCls[report.overall.flag]}`} aria-hidden="true" />
              <span>{OVERALL_FLAG_TEXT[report.overall.flag]}</span>
            </div>
          </div>
          <div className="shrink-0 text-right font-mono tabular-nums">
            <p className="text-[13px] font-medium text-[var(--text-primary)]">
              {comp.doneDays}/{comp.plannedDays} 天完課
            </p>
            <p className="text-[11.5px] text-[var(--text-muted)]">
              {comp.doneSets}/{comp.plannedSets} 組
            </p>
          </div>
        </div>

        <div className="space-y-2 pt-0.5">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-mono font-medium tracking-[0.08em] text-[var(--text-muted)]">
              總評與下週重點
            </span>
            <span className="font-mono text-[var(--text-dim)]">
              {aiSummary ? aiSummary.model : aiLoading ? "AI 整理中…" : "規則引擎彙整"}
            </span>
          </div>
          <p className="text-[13.5px] leading-[1.6] text-[var(--text-primary)]">
            {aiSummary ? aiSummary.text : report.overall.headline}
          </p>
          {report.overall.nextWeekActions.length > 0 && (
            <ul className="space-y-1.5 pt-1 text-[13px] leading-snug text-[var(--text-secondary)]">
              {report.overall.nextWeekActions.map((act) => (
                <li key={act} className="flex items-start gap-2">
                  <span className="mt-[7px] h-[5px] w-[5px] shrink-0 rounded-full bg-[var(--text-muted)]" aria-hidden="true" />
                  <span>{act}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        {report.prs.length > 0 && (
          <p className="font-mono text-[12px] font-semibold text-[var(--accent)]">
            PR · {report.prs.join("、")}
          </p>
        )}
      </section>

      {/* 九大維度速覽 3x3 矩陣（去除彩色上框，僅留 6px 狀態圓點與清楚數值，點擊自動展開對應明細） */}
      <section className="space-y-2">
        <div className="flex items-baseline justify-between">
          <h2 className="font-mono text-[11px] font-medium tracking-[0.09em] text-[var(--text-muted)]">
            九大維度速覽
          </h2>
          <span className="font-mono text-[11px] text-[var(--text-muted)]">點擊展開明細</span>
        </div>
        <div className="grid grid-cols-3 gap-2 tabular-nums">
          {radarTiles.map((t) => (
            <a
              key={t.id}
              href={`#${t.id}`}
              onClick={() => openSection(t.id)}
              className="flex min-h-[76px] flex-col justify-between rounded-[12px] border border-[var(--border-control)] bg-[var(--surface-control)] px-2.5 py-2.5 transition hover:border-[var(--border-control-strong)]"
            >
              <div className="flex items-center justify-between gap-1 font-mono text-[10.5px] text-[var(--text-muted)]">
                <span className="truncate">
                  {t.no} {t.label}
                </span>
                <span className={`h-[6px] w-[6px] shrink-0 rounded-full ${tileDotCls[t.flag]}`} aria-hidden="true" />
              </div>
              <p className="mt-1 truncate font-mono text-[13.5px] font-semibold leading-tight text-[var(--text-primary)]">
                {t.value}
              </p>
              <p className={`mt-0.5 truncate text-[10.5px] font-medium ${tileSubCls[t.flag]}`}>
                {t.sub}
              </p>
            </a>
          ))}
        </div>
      </section>

      {/* 行動列：主動作 54px 高對比按鈕 + 次要細線鈕 */}
      <div className="flex gap-2">
        <Link
          href={`/coach?studentId=${report.studentId}&tab=week`}
          className="rb-touch-btn min-h-[54px] w-28 shrink-0 rounded-[16px] text-[13.5px] font-medium text-[var(--text-primary)]"
        >
          逐組紀錄
        </Link>
        <Link
          href={`/coach/plan?studentId=${report.studentId}`}
          className="btn-primary flex min-h-[54px] flex-1 items-center justify-center rounded-[16px] text-[15px] font-semibold"
        >
          依週報排下週課表 →
        </Link>
      </div>

      {/* AI 週評估（共用支援 Markdown 表格的 SafeMarkdown 渲染器） */}
      <AiWeeklyEvaluationCard
        evaluations={evaluations}
        evalWebhookSentAt={evalWebhookSentAt}
        evalWebhookConfigured={evalWebhookConfigured}
        requestingEval={requestingEval}
        evalNotice={evalNotice}
        onRequestEval={onRequestEval}
        onRefreshEval={onRefreshEval}
      />

      {/* 九大維度明細（全部預設收合，點九宮格自動展開捲動） */}
      <div className="border-t border-[var(--rule)]">
      {/* 1. 整體與主項 RPE */}
      <ReportSection className="space-y-3">
        <SectionHead id="sec-rpe" no="01" title="整體與主項 RPE" flag={report.rpe.flag} />
        <p className="text-xs text-muted">{report.rpe.summary}</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <MetricBox
            label="本週主項平均 RPE"
            value={report.rpe.reportedAvg !== null ? String(report.rpe.reportedAvg) : "未記錄"}
            sub={report.rpe.targetAvg !== null ? `目標 ${report.rpe.targetAvg}` : `共 ${report.rpe.totalWorkingSets} 組`}
            highlight={report.rpe.drift !== null && report.rpe.drift >= 1}
          />
          <MetricBox
            label="整體目標偏差"
            value={report.rpe.drift !== null ? signed(report.rpe.drift) : "未記錄"}
            sub={
              report.rpe.lastWeekDrift !== null
                ? `上週 ${signed(report.rpe.lastWeekDrift)}${report.rpe.avg4Drift !== null ? ` · 4週均 ${signed(report.rpe.avg4Drift)}` : ""}`
                : report.rpe.avg4Drift !== null
                  ? `前 4 週均 ${signed(report.rpe.avg4Drift)}`
                  : "尚無上週對照"
            }
          />
          <MetricBox
            label="同課組間飄移"
            value={report.rpe.withinSessionDrift !== null ? signed(report.rpe.withinSessionDrift) : "資料不足"}
            sub="尾組減首組 RPE"
          />
          <MetricBox
            label="有效 RPE 組數"
            value={`${report.rpe.sets} / ${report.rpe.totalWorkingSets}`}
            sub="排除未點選預設值"
          />
        </div>
        <div className="space-y-2">
          {report.rpe.lifts.map((l) => (
            <div key={l.lift} className="rounded-lg border border-line bg-bg/60 p-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-sm">{l.label}</span>
                <div className="flex items-center gap-2">
                  {l.drift !== null ? (
                    <span className="font-mono font-bold">
                      回報 {l.reportedAvg} / 目標 {l.targetAvg}（{signed(l.drift)}）
                    </span>
                  ) : (
                    <span className="text-muted">本週無有效 RPE</span>
                  )}
                  <FlagBadge flag={l.flag} />
                </div>
              </div>
              {l.reportedAvg !== null && l.targetAvg !== null && (
                <div className="mt-2 space-y-1">
                  <div className="relative h-2 overflow-hidden rounded-full bg-sub">
                    <div
                      className="h-full rounded-full bg-brand"
                      style={{ width: `${Math.min(100, Math.max(10, (l.reportedAvg / 10) * 100))}%` }}
                    />
                    <div
                      title={`目標 RPE ${l.targetAvg}`}
                      className="absolute inset-y-0 w-0.5 bg-ink"
                      style={{ left: `${Math.min(99, (l.targetAvg / 10) * 100)}%` }}
                    />
                  </div>
                  <div className="flex flex-wrap justify-between gap-2 text-[11px] text-muted">
                    <span>
                      頂組：{l.topRpe !== null ? `@${l.topRpe}` : "未記"}
                      {l.topTargetRpe !== null ? `（目標 @${l.topTargetRpe}）` : ""}
                    </span>
                    <span>
                      {l.sets} 組有效
                      {l.lastWeekDrift !== null ? ` · 上週偏差 ${signed(l.lastWeekDrift)}` : ""}
                      {l.avg4Drift !== null ? ` · 4週均 ${signed(l.avg4Drift)}` : ""}
                    </span>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      </ReportSection>

      {/* 2. 睡眠評估 */}
      <ReportSection className="space-y-3">
        <SectionHead id="sec-sleep" no="02" title="睡眠評估" flag={report.sleep.flag} />
        <p className="text-xs text-muted">{report.sleep.summary}</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <MetricBox
            label="本週平均睡眠"
            value={report.sleep.avgHours !== null ? `${report.sleep.avgHours} 小時` : "未記錄"}
            sub={
              report.sleep.minHours !== null
                ? `範圍 ${report.sleep.minHours} 至 ${report.sleep.maxHours} 小時`
                : "未記錄"
            }
          />
          <MetricBox
            label="作息波動（SD）"
            value={report.sleep.sdHours !== null ? `±${report.sleep.sdHours} 小時` : "資料不足"}
            sub={report.sleep.daysLogged >= 2 ? `記錄 ${report.sleep.daysLogged}/7 天` : "需至少 2 天紀錄"}
          />
          <MetricBox
            label="對照個人基準"
            value={report.sleep.deltaVsBaseline !== null ? `${signed(report.sleep.deltaVsBaseline)} 小時` : "尚無基準"}
            sub={
              report.sleep.baselineAvg !== null
                ? `平常 ${report.sleep.baselineAvg} 小時（${report.sleep.baselineDays} 筆）`
                : report.sleep.lastWeekAvg !== null
                  ? `上週 ${report.sleep.lastWeekAvg} 小時`
                  : "需滿 3 筆歷史紀錄"
            }
          />
          <MetricBox
            label="未滿 6 小時天數"
            value={report.sleep.daysLogged > 0 ? `${report.sleep.shortNights} 天` : "未記錄"}
            sub={report.sleep.lastWeekAvg !== null ? `上週均 ${report.sleep.lastWeekAvg} 小時` : "本週短眠警示"}
            highlight={report.sleep.shortNights >= 2}
          />
        </div>
        {/* 7 日睡眠迷你長條圖 */}
        <div className="rounded-lg border border-line bg-bg/60 p-3">
          <div className="mb-2 flex items-center justify-between text-[11px] text-muted">
            <span>本週逐日睡眠（小時）</span>
            <span>{report.sleep.baselineAvg ? `基準 ${report.sleep.baselineAvg}h` : "建議 7h+"}</span>
          </div>
          <div className="grid grid-cols-7 gap-1.5">
            {report.sleep.daily.map((d) => {
              const h = d.hours;
              const pct = h !== null ? Math.min(100, Math.round((h / 10) * 100)) : 0;
              const barCls =
                h === null
                  ? "bg-transparent"
                  : h < 6
                    ? "bg-[#ff4d4f]"
                    : h < 7
                      ? "bg-warn"
                      : "bg-ok";
              return (
                <div key={d.date} className="flex flex-col items-center gap-1 text-center">
                  <span className="font-mono text-[10px] font-bold text-ink">
                    {h !== null ? h : "·"}
                  </span>
                  <div className="flex h-14 w-full items-end overflow-hidden rounded bg-sub p-0.5">
                    <div
                      className={`w-full rounded-sm transition-all ${barCls}`}
                      style={{ height: h !== null ? `${Math.max(12, pct)}%` : "0%" }}
                    />
                  </div>
                  <span className="text-[10px] text-muted">{d.label}</span>
                </div>
              );
            })}
          </div>
        </div>
      </ReportSection>

      {/* 3. 主項負荷推進 */}
      <ReportSection className="space-y-3">
        <SectionHead id="sec-load" no="03" title="主項負荷推進" flag={report.loadProgression.flag} />
        <p className="text-xs text-muted">{report.loadProgression.summary}</p>
        <div className="grid grid-cols-3 gap-2">
          <MetricBox
            label="本週總噸位"
            value={`${report.loadProgression.totalTonnageKg.toLocaleString()} kg`}
            sub="全部正式組"
          />
          <MetricBox
            label="較上週變化"
            value={
              report.loadProgression.tonnageChangePct !== null
                ? `${signed(report.loadProgression.tonnageChangePct)}%`
                : "無上週紀錄"
            }
            sub={
              report.loadProgression.lastWeekTonnageKg > 0
                ? `上週 ${report.loadProgression.lastWeekTonnageKg.toLocaleString()} kg`
                : undefined
            }
          />
          <MetricBox
            label="較前 4 週平均"
            value={
              report.loadProgression.tonnageVsAvg4Pct !== null
                ? `${signed(report.loadProgression.tonnageVsAvg4Pct)}%`
                : "歷史不足"
            }
            sub={
              report.loadProgression.avg4TonnageKg !== null
                ? `4週均 ${report.loadProgression.avg4TonnageKg.toLocaleString()} kg`
                : "需滿 2 週歷史"
            }
          />
        </div>
        <div className="space-y-2.5">
          {report.loadProgression.lifts.map((l) => (
            <div key={l.lift} className="rounded-lg border border-line bg-bg/60 p-3 text-xs space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-extrabold">{l.label}</span>
                  <span className="rounded bg-sub px-2 py-0.5 text-[11px] font-semibold text-ink">
                    {l.curveStatusLabel}
                  </span>
                </div>
                <FlagBadge flag={l.flag} />
              </div>
              {!l.trained ? (
                <p className="text-muted">本週無此主項正式組紀錄。</p>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    <div>
                      <p className="text-[11px] text-muted">頂組（折算比賽動作）</p>
                      <p className="font-mono text-sm font-extrabold">
                        {l.topKg} kg × {l.topReps}
                        {l.topRpe !== null ? ` @${l.topRpe}` : ""}
                      </p>
                      <p className="text-[11px] text-muted">
                        {l.topDeltaPct !== null
                          ? `較前次 ${signed(l.topDeltaKg ?? 0)} kg（${signed(l.topDeltaPct)}%）`
                          : "無前次可比"}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-muted">正式組平均強度</p>
                      <p className="font-mono text-sm font-extrabold">{l.avgKg} kg</p>
                      <p className="text-[11px] text-muted">
                        {l.avgDeltaPct !== null ? `較前次 ${signed(l.avgDeltaPct)}%` : "首次週"}
                        {l.avgVsAvg4Pct !== null ? ` · 4週均 ${signed(l.avgVsAvg4Pct)}%` : ""}
                      </p>
                    </div>
                    <div className="col-span-2 sm:col-span-1">
                      <p className="text-[11px] text-muted">完成組數與噸位</p>
                      <p className="font-mono text-sm font-extrabold">
                        {l.workingSets}
                        {l.prescribedSets ? ` / ${l.prescribedSets}` : ""} 組 · {l.tonnageKg.toLocaleString()} kg
                      </p>
                      {l.sources.length > 0 && (
                        <p className="truncate text-[11px] text-muted">來源：{l.sources.join("、")}</p>
                      )}
                    </div>
                  </div>
                  {l.nextWeek && (
                    <div className="rounded border border-brand/25 bg-brand-soft/60 px-2.5 py-1.5 text-[11px]">
                      <b className="text-brand">下週模式（{l.modeLabel}）：</b>
                      頂組建議 {l.nextWeek.loadKg} kg（
                      {l.nextWeek.ratePct === 0 ? "維持重量" : `${signed(l.nextWeek.ratePct)}%`}）× {l.nextWeek.reps}
                      {l.nextWeek.targetRpe !== null ? ` @${l.nextWeek.targetRpe}` : ""}
                      {l.nextWeek.setsText ? `；${l.nextWeek.setsText}` : ""}
                    </div>
                  )}
                </>
              )}
            </div>
          ))}
        </div>
      </ReportSection>

      {/* 4. 主項 e1RM 與趨勢 */}
      <ReportSection className="space-y-3">
        <SectionHead id="sec-e1rm" no="04" title="主項 e1RM 與趨勢" flag={report.e1rm.flag} />
        <p className="text-xs text-muted">{report.e1rm.summary}</p>
        <div className="space-y-2.5">
          {report.e1rm.lifts.map((l) => {
            const vals = l.series.map((s) => s.e1rmKg).filter((v): v is number => v !== null);
            const minV = vals.length ? Math.min(...vals) * 0.94 : 0;
            const maxV = vals.length ? Math.max(...vals) : 1;
            const span = Math.max(1, maxV - minV);
            return (
              <div key={l.lift} className="rounded-lg border border-line bg-bg/60 p-3 text-xs space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="text-sm font-extrabold">{l.label}</span>
                    {l.currentKg !== null && (
                      <span className="ml-2 font-mono text-base font-black text-brand">{l.currentKg} kg</span>
                    )}
                  </div>
                  <FlagBadge flag={l.flag} />
                </div>
                {l.currentKg === null ? (
                  <p className="text-muted">本週無可換算 e1RM 的正式組（需非測試、非替代且已點選實際 RPE）。</p>
                ) : (
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted">
                    <span>
                      較前次：
                      <b className="text-ink">
                        {l.deltaKg !== null && l.deltaPct !== null
                          ? `${signed(l.deltaKg)} kg（${signed(l.deltaPct)}%）`
                          : "無前次可比"}
                      </b>
                    </span>
                    {l.vsAvg4Pct !== null && (
                      <span>
                        較 4 週均：<b className="text-ink">{signed(l.vsAvg4Pct)}%（{l.avg4Kg} kg）</b>
                      </span>
                    )}
                    {l.weeklyRatePct !== null && (
                      <span>
                        近 6 週斜率：<b className="text-ink">{signed(l.weeklyRatePct)}% / 週</b>
                      </span>
                    )}
                    {l.sourceText && <span>依據：{l.sourceText}</span>}
                  </div>
                )}
                {vals.length >= 2 && (
                  <div className="grid grid-cols-6 gap-1.5 pt-1">
                    {l.series.map((pt, idxPt) => {
                      const isCur = idxPt === l.series.length - 1;
                      const hPct = pt.e1rmKg !== null ? Math.round(((pt.e1rmKg - minV) / span) * 100) : 0;
                      return (
                        <div key={pt.week} className="flex flex-col items-center gap-0.5">
                          <span className="font-mono text-[10px] text-muted">
                            {pt.e1rmKg !== null ? Math.round(pt.e1rmKg) : "·"}
                          </span>
                          <div className="flex h-10 w-full items-end rounded bg-sub p-0.5">
                            <div
                              className={`w-full rounded-sm ${
                                pt.e1rmKg === null ? "" : isCur ? "bg-brand" : "bg-muted/50"
                              }`}
                              style={{ height: pt.e1rmKg !== null ? `${Math.max(15, hPct)}%` : "0%" }}
                            />
                          </div>
                          <span className={`text-[10px] ${isCur ? "font-bold text-brand" : "text-muted"}`}>
                            {pt.label || md(pt.week)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </ReportSection>

      {/* 5. sRPE 與 ACWR */}
      <ReportSection className="space-y-3">
        <SectionHead id="sec-srpe" no="05" title="sRPE 訓練負荷與急慢性比" flag={report.srpe.flag} />
        <p className="text-xs text-muted">{report.srpe.summary}</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <MetricBox
            label="本週總負荷"
            value={report.srpe.weeklyLoadAu !== null ? `${report.srpe.weeklyLoadAu.toLocaleString()} AU` : "未記錄"}
            sub={`已記 ${report.srpe.recordedDays}/${report.srpe.completedDays} 堂完課日`}
          />
          <MetricBox
            label="急慢性負荷比 ACWR"
            value={report.srpe.acwr !== null ? String(report.srpe.acwr) : "歷史不足"}
            sub="理想區間 0.80 至 1.30"
            highlight={report.srpe.acwr !== null && (report.srpe.acwr > 1.3 || report.srpe.acwr < 0.8)}
          />
          <MetricBox
            label="前 4 週慢性基準"
            value={report.srpe.chronicLoadAu !== null ? `${report.srpe.chronicLoadAu.toLocaleString()} AU` : "未滿 2 週"}
            sub={`有效歷史 ${report.srpe.chronicWeeksCount} 週`}
          />
          <MetricBox
            label="平均整堂課 RPE"
            value={report.srpe.avgSessionRpe !== null ? String(report.srpe.avgSessionRpe) : "未記錄"}
            sub={report.srpe.lastWeekLoadAu !== null ? `上週 ${report.srpe.lastWeekLoadAu} AU` : "0 或 4 至 10 分量表"}
          />
        </div>
        {/* 8 週 sRPE 長條圖 */}
        {report.srpe.history8Weeks.some((w) => w.loadAu > 0) && (() => {
          const maxLoad = Math.max(1, ...report.srpe.history8Weeks.map((w) => w.loadAu));
          return (
            <div className="rounded-lg border border-line bg-bg/60 p-3">
              <p className="mb-2 text-[11px] text-muted">近 8 週 sRPE 總負荷（AU）</p>
              <div className="grid grid-cols-8 gap-1">
                {report.srpe.history8Weeks.map((w, idxW) => {
                  const isCur = idxW === 7;
                  const pct = w.loadAu > 0 ? Math.round((w.loadAu / maxLoad) * 100) : 0;
                  return (
                    <div key={w.week} className="flex flex-col items-center gap-0.5">
                      <span className="font-mono text-[9px] text-muted">{w.loadAu > 0 ? w.loadAu : "·"}</span>
                      <div className="flex h-12 w-full items-end rounded bg-sub p-0.5">
                        <div
                          className={`w-full rounded-sm ${isCur ? "bg-brand" : "bg-muted/55"}`}
                          style={{ height: w.loadAu > 0 ? `${Math.max(12, pct)}%` : "0%" }}
                        />
                      </div>
                      <span className={`truncate text-[9px] ${isCur ? "font-bold text-brand" : "text-muted"}`}>
                        {w.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })()}
        {report.srpe.sessions.length > 0 && (
          <div className="divide-y divide-line rounded-lg border border-line bg-bg/60 px-3 text-xs">
            {report.srpe.sessions.map((s) => (
              <div key={s.dayId} className="flex items-center justify-between gap-2 py-2">
                <span className="font-semibold">
                  {s.label}
                  {s.status === "skipped" && <span className="ml-1.5 text-muted">（標記沒練）</span>}
                  {s.status === "todo" && <span className="ml-1.5 text-warn">（尚未完成）</span>}
                </span>
                <span className="font-mono text-muted">
                  {s.loadAu !== null ? (
                    <b className="text-ink">
                      RPE {s.sessionRpe} × {s.minutes} 分 = {s.loadAu} AU
                    </b>
                  ) : s.sessionRpe === null && s.minutes !== null ? (
                    `缺整堂課 RPE（時長 ${s.minutes} 分）`
                  ) : s.sessionRpe !== null ? (
                    `RPE ${s.sessionRpe}（缺有效時長）`
                  ) : (
                    "未記錄單次 RPE"
                  )}
                </span>
              </div>
            ))}
          </div>
        )}
      </ReportSection>

      {/* 6. 訓練時長與超時檢查 */}
      <ReportSection className="space-y-3">
        <SectionHead
          id="sec-duration"
          no="06"
          title="訓練時長與超時檢查"
          flag={report.duration.flag}
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-muted">{report.duration.summary}</p>
          <label className="flex shrink-0 items-center gap-1.5 text-[11.5px] text-muted">
            超時門檻
            <select
              aria-label="超時門檻百分比"
              value={overrunPct}
              onChange={(e) => onChangeOverrunPct(Number(e.target.value))}
              className="min-h-[36px] rounded-[10px] border border-[var(--border-control)] bg-[var(--surface-control)] px-2 font-mono text-xs text-[var(--text-primary)]"
            >
              <option value={15}>+15%</option>
              <option value={20}>+20%</option>
              <option value={25}>+25%</option>
              <option value={30}>+30%</option>
            </select>
          </label>
        </div>
        <div className="grid grid-cols-3 gap-2">
          <MetricBox
            label="本週單堂平均"
            value={report.duration.avgActualMinutes !== null ? `${report.duration.avgActualMinutes} 分` : "未記錄"}
            sub={report.duration.totalActualMinutes !== null ? `總計 ${report.duration.totalActualMinutes} 分` : undefined}
          />
          <MetricBox
            label="個人平常基準"
            value={report.duration.typicalMinutes !== null ? `${report.duration.typicalMinutes} 分` : "尚無基準"}
            sub={`歷史有效 ${report.duration.priorSessionsCount} 堂`}
          />
          <MetricBox
            label={`超時堂數 (>${report.duration.overrunThresholdPct}%)`}
            value={report.duration.recordedSessions > 0 ? `${report.duration.overrunCount} 堂` : "未記錄"}
            sub={`已記 ${report.duration.recordedSessions}/${report.duration.completedSessions} 堂`}
            highlight={report.duration.overrunCount > 0}
          />
        </div>
        {report.duration.sessions.length > 0 && (
          <div className="space-y-2">
            {report.duration.sessions.map((s) => {
              const scaleMax = Math.max(
                90,
                s.actualMinutes ?? 0,
                s.referenceMinutes ? Math.round(s.referenceMinutes * 1.35) : 0,
              );
              return (
                <div key={s.dayId} className="rounded-lg border border-line bg-bg/60 p-2.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold">{s.label}</span>
                    <span className={`font-mono font-bold ${s.isOver ? "text-[#ff6b6b]" : "text-ink"}`}>
                      {s.actualMinutes !== null ? (
                        <>
                          {s.actualMinutes} 分鐘
                          <span className="ml-1 font-normal text-muted">
                            （{s.source === "manual" ? "學員填寫" : "組間紀錄"}
                            {s.hasBreak ? "，已排除中斷" : ""}）
                          </span>
                          {s.overrunPct !== null && ` · ${signed(s.overrunPct)}%`}
                        </>
                      ) : s.batchLogged ? (
                        <span className="font-normal text-muted">同時間批次補登組數，無實際時長</span>
                      ) : (
                        <span className="font-normal text-muted">未記錄時長</span>
                      )}
                    </span>
                  </div>
                  {s.actualMinutes !== null && (
                    <div className="relative mt-1.5 h-2 overflow-hidden rounded-full bg-sub">
                      <div
                        className={`h-full rounded-full ${s.isOver ? "bg-[#ff4d4f]" : "bg-ok"}`}
                        style={{ width: `${Math.min(100, Math.round((s.actualMinutes / scaleMax) * 100))}%` }}
                      />
                      {s.referenceMinutes !== null && (
                        <div
                          title={`平常基準 ${s.referenceMinutes} 分鐘`}
                          className="absolute inset-y-0 w-0.5 bg-ink"
                          style={{ left: `${Math.min(98, Math.round((s.referenceMinutes / scaleMax) * 100))}%` }}
                        />
                      )}
                    </div>
                  )}
                  {s.longRestAccessories.length > 0 && (
                    <p className="mt-1.5 text-[11px] text-warn">
                      輔助項組間間隔偏長：{s.longRestAccessories.join("、")}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </ReportSection>

      {/* 7. 恢復整合 */}
      <ReportSection className="space-y-3">
        <SectionHead
          id="sec-recovery"
          no="07"
          title="恢復整合評估"
          flag={report.recovery.flag}
          flagText={report.recovery.statusLabel}
        />
        <p className="text-xs text-muted">{report.recovery.summary}</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {report.recovery.metrics.map((m) => (
            <div key={m.key} className={`rounded-lg border bg-bg/60 p-2.5 text-xs ${FLAG_STYLE[m.flag].border}`}>
              <div className="flex items-center justify-between gap-1">
                <span className="font-bold text-muted">{m.label}</span>
                <span className={`h-2 w-2 rounded-full ${FLAG_STYLE[m.flag].dot}`} />
              </div>
              <p className="mt-1 font-mono text-base font-extrabold tabular-nums">
                {m.currentAvg !== null ? `${m.currentAvg} ${m.unit}` : "未記錄"}
              </p>
              <p className="mt-0.5 text-[11px] text-muted">
                {m.baselineMedian !== null
                  ? `基準 ${m.baselineMedian} ${m.unit}${m.deltaPct !== null && (m.key === "hrv" || m.key === "gripKg") ? `（${signed(m.deltaPct)}%）` : m.delta !== null ? `（${signed(m.delta)}）` : ""}`
                  : m.recorded
                    ? `本週填 ${m.daysLogged} 天（基準累積中）`
                    : "尚無個人基準"}
              </p>
            </div>
          ))}
        </div>

        {/* 疼痛管理區塊 */}
        <div className="rounded-lg border border-line bg-bg/60 p-3 text-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-bold">疼痛與不適管理</span>
            <span className="text-muted">
              {report.recovery.pains.length === 0
                ? "本週無不適回報"
                : `共 ${report.recovery.pains.length} 個部位回報`}
            </span>
          </div>
          {report.recovery.pains.length > 0 && (
            <div className="space-y-1.5">
              {report.recovery.pains.map((p) => {
                const trendText = p.trend === "better" ? "好轉中" : p.trend === "worse" ? "加劇" : "持平";
                const levelCls = p.maxLevel >= 6 ? "bg-[#ff4d4f]" : p.maxLevel >= 3 ? "bg-warn" : "bg-ok";
                return (
                  <div key={p.label} className="space-y-1 rounded border border-line/70 bg-card p-2">
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <span className="font-bold">
                        {p.label} · 最高 {p.maxLevel}/10（最近 {p.latestLevel}/10）
                      </span>
                      <span className="text-[11px] text-muted">
                        回報 {p.days} 天 · {trendText}
                      </span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-sub">
                      <div className={`h-full rounded-full ${levelCls}`} style={{ width: `${p.maxLevel * 10}%` }} />
                    </div>
                    {p.relatedLifts.length > 0 && (
                      <p className="text-[11px] text-muted">關聯主項：{p.relatedLifts.join("、")}</p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </ReportSection>

      {/* 8. 輔助項整體進步 */}
      <ReportSection className="space-y-3">
        <SectionHead id="sec-acc" no="08" title="輔助項整體進步" flag={report.accessories.flag} />
        <p className="text-xs text-muted">{report.accessories.summary}</p>
        <div className="grid grid-cols-4 gap-1.5 text-center text-xs">
          <div className="rounded-lg border border-ok/30 bg-ok/10 py-2">
            <p className="text-[11px] text-muted">進步</p>
            <p className="font-mono text-base font-black text-ok">{report.accessories.counts.up}</p>
          </div>
          <div className="rounded-lg border border-line bg-bg/60 py-2">
            <p className="text-[11px] text-muted">持平</p>
            <p className="font-mono text-base font-black">{report.accessories.counts.same}</p>
          </div>
          <div className="rounded-lg border border-[#ff4d4f]/30 bg-[#ff4d4f]/10 py-2">
            <p className="text-[11px] text-muted">下滑</p>
            <p className="font-mono text-base font-black text-[#ff6b6b]">{report.accessories.counts.down}</p>
          </div>
          <div className="rounded-lg border border-brand/30 bg-brand-soft py-2">
            <p className="text-[11px] text-muted">首次</p>
            <p className="font-mono text-base font-black text-brand">{report.accessories.counts.first}</p>
          </div>
        </div>
        {report.accessories.items.length > 0 && (
          <div className="divide-y divide-line rounded-lg border border-line bg-bg/60 px-3 text-xs">
            {report.accessories.items.map((item) => {
              const badge =
                item.trend === "up"
                  ? { text: "▲ 進步", cls: "text-ok" }
                  : item.trend === "down"
                    ? { text: "▼ 下滑", cls: "text-[#ff6b6b]" }
                    : item.trend === "same"
                      ? { text: "● 持平", cls: "text-muted" }
                      : { text: "★ 首次", cls: "text-brand" };
              return (
                <div key={item.exercise} className="py-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold">
                      {item.exercise}
                      <span className="ml-1.5 font-normal text-muted">
                        （{item.sets}
                        {item.prescribedSets ? `/${item.prescribedSets}` : ""} 組）
                      </span>
                    </span>
                    <span className={`shrink-0 font-bold ${badge.cls}`}>{badge.text}</span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-muted">{item.detail}</p>
                </div>
              );
            })}
          </div>
        )}
      </ReportSection>

      {/* 9. 六大動作模式發展比例與容量平衡 */}
      <ReportSection className="space-y-3.5">
        <SectionHead
          id="sec-six"
          no="09"
          title="六大動作模式發展與容量平衡"
          flag={
            report.sixPatterns.balance.flag === "red" || report.sixPatterns.developmentFlag === "red"
              ? "red"
              : report.sixPatterns.balance.flag === "yellow" || report.sixPatterns.developmentFlag === "yellow"
                ? "yellow"
                : report.sixPatterns.balance.flag
          }
        />
        <p className="text-xs text-muted">{report.sixPatterns.classificationNote}</p>

        {/* A. 容量佔比與平衡 */}
        <div className="space-y-2 rounded-lg border border-line bg-bg/60 p-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold">容量分佈（正式組與噸位佔比）</span>
            <FlagBadge flag={report.sixPatterns.balance.flag} text={
              report.sixPatterns.balance.flag === "green"
                ? "容量均衡"
                : report.sixPatterns.balance.flag === "yellow"
                  ? "比例留意"
                  : report.sixPatterns.balance.flag === "red"
                    ? "容量失衡"
                    : "無紀錄"
            } />
          </div>
          <div className="grid grid-cols-2 gap-2 pt-1">
            <MetricBox
              label="上肢推 : 上肢拉（組）"
              value={`${report.sixPatterns.balance.upperPushSets} : ${report.sixPatterns.balance.upperPullSets}`}
              sub={
                report.sixPatterns.balance.pullToPushRatio !== null
                  ? `拉推比 ${report.sixPatterns.balance.pullToPushRatio}`
                  : "本週無上肢推組數"
              }
            />
            <MetricBox
              label="下肢深蹲 : 髖鉸鏈（組）"
              value={`${report.sixPatterns.balance.squatSets} : ${report.sixPatterns.balance.hingeSets}`}
              sub={
                report.sixPatterns.balance.hingeToSquatRatio !== null
                  ? `鉸鏈深蹲比 ${report.sixPatterns.balance.hingeToSquatRatio}`
                  : "本週無深蹲組數"
              }
            />
          </div>
          <div className="space-y-2 pt-1">
            {report.sixPatterns.patterns.map((p) => (
              <div key={p.pattern} className="space-y-1">
                <div className="flex flex-wrap items-baseline justify-between gap-1">
                  <span className="font-bold">
                    {p.label}
                    {p.e1rmKg !== null && (
                      <span className="ml-1.5 font-mono text-[11px] font-semibold text-brand">
                        e1RM {p.e1rmKg} kg
                      </span>
                    )}
                  </span>
                  <span className="font-mono text-[11px] text-muted">
                    <b className="text-ink">{p.hardSets} 組</b>（{p.setSharePct}%）
                    {p.avg4Sets !== null ? ` · 4週均 ${p.avg4Sets} 組` : ""}
                    {p.tonnageKg > 0 ? ` · ${p.tonnageKg.toLocaleString()} kg（${p.tonnageSharePct}%）` : ""}
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-sub">
                  <div
                    className="h-full rounded-full bg-brand"
                    style={{ width: `${Math.min(100, p.hardSets > 0 ? Math.max(6, p.setSharePct) : 0)}%` }}
                  />
                </div>
                {p.exercises.length > 0 && (
                  <p className="text-[11px] text-muted">動作：{p.exercises.join("、")}</p>
                )}
              </div>
            ))}
          </div>
          {report.sixPatterns.balance.notes.length > 0 && (
            <ul className="space-y-1 border-t border-line pt-2 text-[11px] text-muted">
              {report.sixPatterns.balance.notes.map((n) => (
                <li key={n}>· {n}</li>
              ))}
            </ul>
          )}
          {(report.sixPatterns.other.coreSets > 0 ||
            report.sixPatterns.other.singleJointSets > 0 ||
            report.sixPatterns.other.unknownSets > 0) && (
            <p className="border-t border-line pt-1.5 text-[11px] text-muted">
              另計組數：核心 {report.sixPatterns.other.coreSets} 組、單關節孤立{" "}
              {report.sixPatterns.other.singleJointSets} 組
              {report.sixPatterns.other.unknownSets > 0
                ? `、未分類 ${report.sixPatterns.other.unknownSets} 組（${report.sixPatterns.other.unknownExercises.join("、")}）`
                : ""}
            </p>
          )}
        </div>

        {/* B. 力量發展比例對照 */}
        <div className="space-y-2 rounded-lg border border-line bg-bg/60 p-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold">六大模式力量發展比例（近 4 週 e1RM 對照）</span>
            <FlagBadge flag={report.sixPatterns.developmentFlag} />
          </div>
          <div className="space-y-2 pt-1">
            {report.sixPatterns.ratios.map((r) => (
              <div key={r.id} className="rounded border border-line/70 bg-card p-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold">{r.label}</span>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-extrabold">
                      {r.ratio !== null ? `${Math.round(r.ratio * 100)}% (${r.ratio})` : "資料不足"}
                    </span>
                    <FlagBadge flag={r.flag} />
                  </div>
                </div>
                <p className="mt-0.5 text-[11px] text-muted">
                  參考區間 {Math.round(r.refMin * 100)}% 至 {Math.round(r.refMax * 100)}% · {r.verdict}
                </p>
              </div>
            ))}
          </div>
        </div>
      </ReportSection>
      </div>

      {/* 學員備註與未記錄資料說明 */}
      {(report.studentNotes.length > 0 || report.overall.dataGaps.length > 0) && (
        <Card className="space-y-3 text-xs">
          {report.studentNotes.length > 0 && (
            <div>
              <h3 className="text-sm font-bold">學員本週課後筆記</h3>
              <ul className="mt-1.5 space-y-1.5">
                {report.studentNotes.map((n) => (
                  <li key={`${n.date}-${n.dayLabel}`} className="rounded-lg bg-bg/70 p-2">
                    <b className="text-brand">{n.dayLabel}：</b>
                    <span>{n.text}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {report.overall.dataGaps.length > 0 && (
            <div>
              <h3 className="text-sm font-bold text-muted">本週未記錄項目（不推估填補）</h3>
              <p className="mt-1 leading-relaxed text-muted">{report.overall.dataGaps.join("、")}。</p>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}

function AiWeeklyEvaluationCard({
  evaluations,
  evalWebhookSentAt,
  evalWebhookConfigured,
  requestingEval,
  evalNotice,
  onRequestEval,
  onRefreshEval,
}: {
  evaluations: StudentWeeklyEvaluationRecord[];
  evalWebhookSentAt: string | null;
  evalWebhookConfigured: boolean;
  requestingEval: boolean;
  evalNotice: string;
  onRequestEval: () => void;
  onRefreshEval: () => void;
}) {
  const latestUpdatedAt = evaluations.reduce<string | null>(
    (acc, ev) => (!acc || ev.updatedAt > acc ? ev.updatedAt : acc),
    null,
  );
  const waitingFirst = evaluations.length === 0 && Boolean(evalWebhookSentAt);
  const waitingReEval =
    evaluations.length > 0 &&
    Boolean(evalWebhookSentAt && latestUpdatedAt && evalWebhookSentAt > latestUpdatedAt);

  return (
    <section className="space-y-3 border-y border-[var(--rule)] py-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className={`h-[6px] w-[6px] shrink-0 rounded-full ${
              evaluations.length > 0 ? "bg-[var(--accent)]" : "bg-[var(--status-watch)]"
            }`}
            aria-hidden="true"
          />
          <h2 id="sec-ai-eval" className="text-[15.5px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
            AI 週評估
          </h2>
        </div>
        <div className="flex items-center gap-2">
          {(waitingFirst || waitingReEval) && (
            <button type="button" className="rb-touch-btn px-3 text-[12.5px] font-medium" onClick={onRefreshEval}>
              重新整理
            </button>
          )}
          <Btn
            variant="ghost"
            className="px-3.5 text-[12.5px] font-medium"
            onClick={onRequestEval}
            disabled={requestingEval || !evalWebhookConfigured}
          >
            {requestingEval ? "送出中…" : "請 AI 重新評估"}
          </Btn>
        </div>
      </div>

      {evalNotice && (
        <p className="rounded-[12px] border border-[var(--rule-strong)] bg-[var(--surface-control)] px-3 py-2 text-[12.5px] text-[var(--text-primary)]" role="status">
          {evalNotice}
        </p>
      )}

      {waitingFirst ? (
        <div className="flex items-start gap-2.5 rounded-[12px] border border-[var(--rule)] bg-[var(--surface-control)] p-3.5 text-[12.5px]">
          <span className="mt-1.5 h-[6px] w-[6px] shrink-0 animate-pulse rounded-full bg-[var(--accent)]" aria-hidden="true" />
          <div>
            <p className="font-semibold text-[var(--text-primary)]">等待 AI 評估</p>
            <p className="mt-0.5 text-[var(--text-muted)]">
              已於 {fmtTime(evalWebhookSentAt!)} 送出評估通知，AI 完成分析後會自動寫入此處。
            </p>
          </div>
        </div>
      ) : evaluations.length > 0 ? (
        <div className="space-y-4">
          {waitingReEval && evalWebhookSentAt && (
            <div className="flex items-center gap-2 rounded-[12px] border border-[var(--rule)] bg-[var(--surface-control)] px-3 py-2 text-[12px] text-[var(--text-secondary)]">
              <span className="h-[6px] w-[6px] shrink-0 animate-pulse rounded-full bg-[var(--accent)]" aria-hidden="true" />
              <span>等待 AI 重新評估（已於 {fmtTime(evalWebhookSentAt)} 送出請求），以下為目前存檔內容：</span>
            </div>
          )}
          {evaluations.map((ev) => (
            <article key={ev.id} className="min-w-0 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-1 text-[12px]">
                <span className="font-semibold text-[var(--text-primary)]">
                  {ev.event === "cycle_complete" ? "週期完成總評估" : "本週訓練評估"}
                </span>
                <span className="font-mono text-[11px] text-[var(--text-muted)]">
                  {ev.model} · {fmtTime(ev.updatedAt)}
                </span>
              </div>
              <SafeMarkdown markdown={ev.markdown} />
            </article>
          ))}
        </div>
      ) : (
        <p className="text-[12.5px] leading-relaxed text-[var(--text-muted)]">
          {evalWebhookConfigured
            ? "尚無 AI 週評估紀錄。學員首次完成當週全部課表時會自動送出評估通知，教練也可隨時點右上角「請 AI 重新評估」手動觸發。"
            : "尚未設定 AI 評估 Webhook 環境變數，設定後可自動或手動觸發 AI 週評估。"}
        </p>
      )}
    </section>
  );
}
