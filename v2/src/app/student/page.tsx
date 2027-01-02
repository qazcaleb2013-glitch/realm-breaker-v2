"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DailyMax } from "@/components/daily-max";
import { DaySummaryOverlay, type DayCompletionInitial } from "@/components/day-summary";
import { PainReportCard } from "@/components/pain-panel";
import { PrCelebrate } from "@/components/pr-celebrate";
import { SaveStatus, type SaveState } from "@/components/save-status";
import { SetPlanList } from "@/components/set-plan-list";
import { ShareCardModal } from "@/components/share-card-modal";
import { ErrorList, inputCls, Skeleton } from "@/components/shell";
import { ExerciseHistorySheet, LastWeekButton } from "@/components/exercise-history-sheet";
import { EDGE_PX } from "@/components/student-drawer";
import { LogModeExerciseCard } from "@/components/student-log-mode";
import {
  ChipPicker,
  InsertSetRow,
  RangeMeter,
  RIR_OPTIONS,
  RPE_OPTIONS,
  RpeOverTag,
  SetEditRow,
  Stepper,
  ZoneTag,
  readWeightStep,
  storeWeightStep,
} from "@/components/student-set-controls";
import { StudentNoPlanEmpty, TodayContextStrip, type ContextWeekPlanDay } from "@/components/student-today-context";
import { TechniqueSheet } from "@/components/technique-view";
import { VideoCapture } from "@/components/video-capture";
import { CoachTip, VideoFeedbackCard } from "@/components/video-feedback";
import { api, ApiError, kg, useRemote } from "@/lib/client";
import { todayTaipei, weekStart } from "@/lib/dates";
import { effortLabel, pastSetLabel } from "@/lib/effort";
import { VIDEO_ENABLED } from "@/lib/features";
import { haptic } from "@/lib/haptics";
import {
  MRS_EXPLAIN,
  WEIGHT_STEPS,
  rpeDefinition,
  validateLoadKg,
  validateReps,
  validateRir,
  validateRpe,
  type WeightStep,
} from "@/lib/input-validation";
import type { Reminder } from "@/lib/last-time";
import { sendOrQueue } from "@/lib/outbox";
import type { PrEvent } from "@/lib/pr";
import type { ExerciseHistory } from "@/lib/exercise-history";
import { cancelRestPush, enableRestPush, scheduleRestPush, useRestPush } from "@/lib/push-client";
import { forgetSent, mergeSentSets, rememberSent, useSentSets, verifySentSets } from "@/lib/sent-sets";
import { missingSetNos } from "@/lib/set-insert";
import { buildSetPlan } from "@/lib/set-plan";
import { enqueueSet, flushPendingSets, isNetworkError, newClientId, usePendingSets } from "@/lib/set-queue";
import {
  describeCurrentSet,
  describeSetProgress,
  formatStudentPrescriptionCompact,
  formatStudentPrescriptionLines,
  isTopSetRx,
  workingSetBadge,
} from "@/lib/student-prescription";
import { techLiftFor } from "@/lib/technique";
import type { Adjustment, Day, Prescription, SetLog } from "@/lib/types";
import { uploadedVideoLabel } from "@/lib/uploaded-video-label";
import { usePrefs } from "@/lib/use-prefs";
import type { FeedbackItem } from "@/lib/video-review";

type DayStatus = "done" | "skipped" | "todo";

interface DayData {
  coachNote: string;
  day: Day | null;
  /** 內部排序用的錨點，只拿來呼叫回顧上週，不要顯示 */
  date?: string;
  label?: string;
  dayNo?: number;
  isCurrent?: boolean;
  /** 「現在這一天」怎麼選的：本週還沒排課（no-week）、本週都練完下週還沒排（week-done）時加一行提示 */
  openReason?: "this-week" | "next-week" | "week-done" | "no-week";
  status?: { status: DayStatus; doneOn: string | null };
  timing?: { startAt: string; endAt: string; minutes: number; hasBreak: boolean; capped: boolean } | null;
  prescriptions?: Prescription[];
  sets?: SetLog[];
  adjustments?: Adjustment[];
  cycle?: { name: string; weekNo: number; weeks: number } | null;
  weekDays?: {
    id: string;
    date?: string;
    dayNo: number;
    title: string;
    completedAt?: string | null;
    skipped?: boolean;
    status: DayStatus;
    doneOn: string | null;
  }[];
  prevWeekDayId?: string | null;
  nextWeekDayId?: string | null;
  videos?: Record<string, RxVideos>;
  lastTime?: Record<string, Reminder | null>;
  history?: Record<string, ExerciseHistory>;
  weekPlan?: ContextWeekPlanDay[];
  substitutions?: { id: string; prescriptionId: string; exercise: string }[];
  /** 教練設的重量級距（每個動作）；null 表示教練沒設 */
  loadSteps?: Record<string, number> | null;
}

interface VideoRef {
  id: string;
  label: string;
  note: string;
  topSet?: boolean;
  exercise?: string;
  setNo?: number | null;
  createdAt?: string;
  size?: number;
}
interface RxVideos {
  here: VideoRef[];
  last: VideoRef | null;
  canUpload?: boolean;
  tip?: FeedbackItem | null;
}

const getVideoPrompt = (id: string) => {
  try {
    return sessionStorage.getItem(`sl2_vprompt:${id}`);
  } catch {
    return null;
  }
};

export default function StudentToday() {
  const [prefs] = usePrefs();
  const isLogMode = prefs?.logMode === true;

  const [dayId, setDayId] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    return new URLSearchParams(window.location.search).get("dayId");
  });
  const { data: serverData, error, reload } = useRemote(
    () => api<DayData>(`/api/student/day${dayId ? `?dayId=${dayId}` : ""}`),
    dayId ?? "current",
  );

  // 伺服器回覆存好了、但這次讀到的資料裡還沒有的組，照樣顯示，不會忽隱忽現
  const sent = useSentSets();
  const data = useMemo(() => {
    if (!serverData?.day) return serverData;
    const sets = mergeSentSets(serverData.sets, sent, (serverData.prescriptions ?? []).map((p) => p.id));
    return sets === serverData.sets ? serverData : { ...serverData, sets };
  }, [serverData, sent]);

  // 弱網路時先存在手機的組：進頁面、恢復連線、每 20 秒自動補送
  useEffect(() => {
    const run = () => {
      void flushPendingSets()
        .then((n) => {
          if (n > 0) reload();
        })
        .then(() => verifySentSets())
        .then((n) => {
          if (n > 0) reload();
        });
    };
    run();
    window.addEventListener("online", run);
    const synced = () => reload();
    window.addEventListener("sl2-synced", synced);
    const t = setInterval(run, 20000);
    return () => {
      window.removeEventListener("online", run);
      window.removeEventListener("sl2-synced", synced);
      clearInterval(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [rest, setRest] = useState<Rest | null>(null);
  // 長按「看上週」打開的面板：記在這一層，記組後卡片重新掛載也不會被關掉
  const [historyRxId, setHistoryRxId] = useState<string | null>(null);
  const closeHistory = useCallback(() => setHistoryRxId(null), []);

  // 正在做的動作 = 第一個還沒做滿正式組數的；做完一個動作後自動捲到下一個
  const currentRxId =
    (data?.prescriptions ?? []).find(
      (rx) => (data?.sets ?? []).filter((s) => s.prescriptionId === rx.id && s.isWorking).length < rx.sets,
    )?.id ?? null;
  const prevCurrent = useRef<string | null>(null);
  useEffect(() => {
    const before = prevCurrent.current;
    prevCurrent.current = currentRxId;
    if (!before || !currentRxId || before === currentRxId) return;
    document.getElementById(`rx-${currentRxId}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [currentRxId]);

  // 左右滑動換天（在輸入框、可橫向捲動的地方不算）
  const swipe = useRef<{ x: number; y: number; t: number } | null>(null);
  const onTouchStart = (e: React.TouchEvent) => {
    const el = e.target as Element;
    if (
      e.touches.length !== 1 ||
      e.touches[0].clientX <= EDGE_PX ||
      el.closest("input, textarea, select, [data-noswipe], [role=dialog]")
    ) {
      swipe.current = null;
      return;
    }
    swipe.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() };
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    const s0 = swipe.current;
    swipe.current = null;
    if (!s0 || !data) return;
    const dx = e.changedTouches[0].clientX - s0.x;
    const dy = e.changedTouches[0].clientY - s0.y;
    if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 2 || Date.now() - s0.t > 700) return;
    const target = neighbourDay(data, dx < 0 ? 1 : -1);
    if (target) {
      haptic("tap");
      setDayId(target);
    }
  };

  const [finishedDay, setFinishedDay] = useState<string | null>(null);
  const [completeModal, setCompleteModal] = useState<{ dayId: string; mode: "complete" | "edit" } | null>(null);
  const [completeQueuedMsg, setCompleteQueuedMsg] = useState("");
  const [justCompletedDay, setJustCompletedDay] = useState<{ dayId: string; label: string } | null>(null);
  const [shareCardDayId, setShareCardDayId] = useState<string | null>(null);

  if (!data) return error ? <p className="py-10 text-center text-[var(--text-muted)]">{error}</p> : <Skeleton />;
  const day = data.day;

  const openCompleteModal = (mode: "complete" | "edit" = "complete") => {
    if (!day) return;
    setFinishedDay(null);
    setCompleteModal({ dayId: day.id, mode });
  };
  const completionInitial: DayCompletionInitial | undefined = day
    ? {
        label: data.label,
        sessionRpe: day.sessionRpe ?? null,
        sessionMinutes: day.sessionMinutes ?? null,
        feeling: day.feeling ?? null,
        measuredMinutes: data.timing?.minutes ?? null,
        minutesHasBreak: data.timing?.hasBreak ?? false,
        minutesCapped: data.timing?.capped ?? false,
      }
    : undefined;

  if (!day) {
    return (
      <div className="space-y-4 pb-8">
        <StudentNoPlanEmpty coachNote={data.coachNote} />
      </div>
    );
  }

  return (
    <div className="space-y-2 pb-4" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
      {/* 1. 瑞士黑白頁首 + 該頁唯一醒目主要按鈕「完成課表」 */}
      <TodayHeader
        data={data}
        isLogMode={isLogMode}
        onOpenComplete={() => openCompleteModal("complete")}
        onOpenEdit={() => openCompleteModal("edit")}
      />

      {/* 2. 多天分頁列與本堂進度（維持 PR #32 分開兩行顯示，絕不溢位） */}
      <WeekStripBar data={data} onPick={setDayId} />

      {/* 3. 單行狀態細線條（點一下展開本週課表與教練提醒） */}
      <TodayContextStrip
        coachNote={data.coachNote}
        weekPlan={data.weekPlan ?? []}
        selectedDayId={day.id}
        date={data.date}
        onPickDay={setDayId}
      />

      {data.isCurrent && (data.openReason === "no-week" || data.openReason === "week-done") && (
        <p className="text-xs text-[var(--text-muted)]">
          {data.openReason === "no-week"
            ? "這週教練還沒排課，先顯示你最近的課。"
            : "這週的課都練完了，下週的課教練還沒排好。"}
        </p>
      )}
      {VIDEO_ENABLED && <VideoFeedbackCard />}

      {/* 4. 動作切換底線頁籤（標準模式顯示） */}
      {!isLogMode && <ExerciseNav data={data} currentRxId={currentRxId} />}

      {/* 5. 動作清單（標準極簡細線版 或 日誌高密度表格版） */}
      {isLogMode ? (
        <div className="space-y-4">
          {(data.prescriptions ?? []).map((rx, index) => {
            const working = (data.sets ?? []).filter((s) => s.prescriptionId === rx.id && s.isWorking);
            const isCurrent = rx.id === currentRxId || (currentRxId === null && index === 0);
            const topRecalcKey = isTopSetRx(rx) && working.length === 1 ? `-${working[0]?.loadKg ?? ""}` : "";
            return (
              <LogModeExerciseCard
                key={`${rx.id}-${working.length}-${isCurrent}${topRecalcKey}`}
                index={index}
                rx={rx}
                sets={(data.sets ?? []).filter((s) => s.prescriptionId === rx.id)}
                reminder={data.lastTime?.[rx.id] ?? null}
                substitution={(data.substitutions ?? []).find((x) => x.prescriptionId === rx.id) ?? null}
                coachStep={data.loadSteps?.[rx.id] ?? null}
                isCurrent={isCurrent}
                onShowHistory={() => setHistoryRxId(rx.id)}
                onLogged={(isMain) => {
                  setDayId(day.id);
                  setRest(startRest(isMain));
                  if (!day.completedAt && !day.skipped && remainingSets(data) === 1 && working.length < rx.sets) {
                    setFinishedDay(day.id);
                  }
                }}
                reload={reload}
              />
            );
          })}
        </div>
      ) : (
        <div className="space-y-2">
          {(data.prescriptions ?? []).map((rx) => {
            const working = (data.sets ?? []).filter((s) => s.prescriptionId === rx.id && s.isWorking);
            const isDone = working.length >= rx.sets;
            const isCurrent = rx.id === currentRxId;
            const topRecalcKey = isTopSetRx(rx) && working.length === 1 ? `-${working[0]?.loadKg ?? ""}` : "";
            return (
              <CollapsibleExercise key={`c-${rx.id}-${isDone}`} rx={rx} done={isDone} working={working} current={isCurrent}>
                <ExerciseCard
                  key={`${rx.id}-${working.length}${topRecalcKey}`}
                  rx={rx}
                  sets={(data.sets ?? []).filter((s) => s.prescriptionId === rx.id)}
                  adjustments={(data.adjustments ?? []).filter((a) => a.prescriptionId === rx.id)}
                  videos={VIDEO_ENABLED ? (data.videos?.[rx.id] ?? { here: [], last: null }) : { here: [], last: null }}
                  reminder={data.lastTime?.[rx.id] ?? null}
                  substitution={(data.substitutions ?? []).find((x) => x.prescriptionId === rx.id) ?? null}
                  coachStep={data.loadSteps?.[rx.id] ?? null}
                  onShowHistory={() => setHistoryRxId(rx.id)}
                  onLogged={(isMain) => {
                    setDayId(day.id);
                    setRest(startRest(isMain));
                    if (!day.completedAt && !day.skipped && remainingSets(data) === 1 && working.length < rx.sets) {
                      setFinishedDay(day.id);
                    }
                  }}
                  reload={reload}
                />
              </CollapsibleExercise>
            );
          })}
        </div>
      )}

      {/* 6. 頁尾：訓練筆記、身體不適回報、本日課表結算（1px 細線＋簡短一行說明，完成課表為唯一視覺主按鈕） */}
      <div className="space-y-5 pt-2">
        <DayNote key={day.id} dayId={day.id} initial={day.studentNote ?? ""} />
        <PainReportCard />
        <DayStatusButtons
          key={`st-${day.id}`}
          day={day}
          date={data.date}
          status={data.status?.status ?? "todo"}
          queuedNotice={completeQueuedMsg}
          onOpenComplete={() => openCompleteModal("complete")}
          onOpenEdit={() => openCompleteModal("edit")}
          onOpenShareCard={() => setShareCardDayId(day.id)}
          onDone={(next) => {
            setCompleteQueuedMsg("");
            if (next) setDayId(null);
            void reload();
          }}
        />
      </div>

      <RestTimer rest={rest} onChange={setRest} />

      {historyRxId && data.history?.[historyRxId] && (
        <ExerciseHistorySheet
          exercise={
            (data.substitutions ?? []).find((x) => x.prescriptionId === historyRxId)?.exercise ||
            ((data.prescriptions ?? []).find((p) => p.id === historyRxId)?.exercise ?? "")
          }
          history={data.history[historyRxId]}
          onClose={closeHistory}
        />
      )}

      {finishedDay && finishedDay === day.id && !day.completedAt && !day.skipped && (
        <AllDoneBar onHide={() => setFinishedDay(null)} onOpenComplete={() => openCompleteModal("complete")} />
      )}

      {completeModal && (
        <DaySummaryOverlay
          dayId={completeModal.dayId}
          mode={completeModal.mode}
          initial={completionInitial}
          onClose={() => setCompleteModal(null)}
          onOpenShareCard={
            completeModal.mode === "edit"
              ? () => {
                  const targetId = completeModal.dayId;
                  setCompleteModal(null);
                  setShareCardDayId(targetId);
                }
              : undefined
          }
          onCompleted={({ queued }) => {
            const wasCompleteAction = completeModal.mode === "complete";
            const completedId = completeModal.dayId;
            const completedLabel = data.label ?? `D${data.dayNo ?? ""}`;
            setCompleteModal(null);
            setFinishedDay(null);
            if (queued) {
              setCompleteQueuedMsg("已存在手機，連上網路後會自動完成課表並同步單次 RPE。");
              return;
            }
            setCompleteQueuedMsg("");
            if (wasCompleteAction) {
              setJustCompletedDay({ dayId: completedId, label: completedLabel });
            }
            void reload();
          }}
        />
      )}

      {justCompletedDay && (
        <CompletedSharePrompt
          label={justCompletedDay.label}
          onGenerate={() => {
            const targetId = justCompletedDay.dayId;
            setJustCompletedDay(null);
            setShareCardDayId(targetId);
          }}
          onContinue={() => {
            setJustCompletedDay(null);
            setDayId(null);
            void reload();
          }}
        />
      )}

      {shareCardDayId && (
        <ShareCardModal
          dayId={shareCardDayId}
          onClose={() => setShareCardDayId(null)}
        />
      )}
    </div>
  );
}

/** 今天還差幾組正式組（課表組數 減 已記錄，每個動作最少 0）。 */
function remainingSets(data: DayData): number {
  return (data.prescriptions ?? []).reduce(
    (n, rx) => n + Math.max(0, rx.sets - (data.sets ?? []).filter((s) => s.prescriptionId === rx.id && s.isWorking).length),
    0,
  );
}

/** 依目前這天往前／往後找一天：同一週內換 D 幾，週頭週尾跨到上／下一週。 */
function neighbourDay(data: DayData, dir: 1 | -1): string | null {
  const days = [...(data.weekDays ?? [])].sort((a, b) => a.dayNo - b.dayNo);
  const i = days.findIndex((d) => d.id === data.day?.id);
  if (i < 0) return null;
  const next = days[i + dir];
  if (next) return next.id;
  return (dir === 1 ? data.nextWeekDayId : data.prevWeekDayId) ?? null;
}

/**
 * 1. 瑞士黑白頁首（RB-16 混合方向）：
 * - 已完課時頁首只留一顆「✓ 已完課」，不再與打卡圖並排搶焦點；
 * - 未完課時「完成課表」以高對比主按鈕呈現（深色白底黑字、淺色墨黑底白字），明確標示該頁唯一主要操作。
 */
function TodayHeader({
  data,
  isLogMode,
  onOpenComplete,
  onOpenEdit,
}: {
  data: DayData;
  isLogMode: boolean;
  onOpenComplete: () => void;
  onOpenEdit: () => void;
}) {
  const day = data.day as Day;
  const status = data.status?.status ?? "todo";
  const confirmedDone = Boolean(day.completedAt);
  const isSkipped = Boolean(day.skipped) || status === "skipped";
  const cleanTitle = day.title && !/^D(AY)?\s*\d+$/i.test(day.title.trim()) ? `・${day.title}` : "";

  return (
    <div className="flex items-end justify-between gap-3 pt-2">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <p className="rb-kicker truncate">
            {data.cycle ? `W${data.cycle.weekNo} / ${data.cycle.weeks} · ${data.cycle.name}` : "本週課表"}
            {!data.isCurrent ? " · 非目前天" : ""}
          </p>
          {isLogMode && (
            <Link
              href="/student/settings"
              className="shrink-0 font-mono text-[10.5px] font-semibold text-[var(--accent)]"
            >
              日誌模式
            </Link>
          )}
        </div>
        <h1 className="mt-1 truncate text-[24px] font-semibold leading-[1.18] tracking-[-0.025em] text-[var(--text-primary)]">
          D{data.dayNo}
          {cleanTitle}
        </h1>
      </div>

      {confirmedDone ? (
        <button
          type="button"
          onClick={onOpenEdit}
          className="rb-touch-btn h-11 shrink-0 px-3.5 text-xs font-semibold text-[var(--text-primary)]"
        >
          <span aria-hidden="true">✓</span>
          <span>已完課</span>
        </button>
      ) : isSkipped ? (
        <span className="inline-flex h-11 shrink-0 items-center rounded-[12px] border border-[var(--border-control)] bg-[var(--surface-control)] px-3.5 text-xs font-medium text-[var(--text-muted)]">
          這天沒練
        </span>
      ) : (
        <button
          type="button"
          onClick={onOpenComplete}
          className="btn-primary inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-[14px] px-4 text-[13.5px] font-semibold"
        >
          <span aria-hidden="true">✓</span>
          <span>完成課表</span>
        </button>
      )}
    </div>
  );
}

/**
 * 2. 多天分頁列與本堂進度（保留 PR #32 分開兩行，不擠壓、不溢位）：
 * - 第一行：D1 / D2 / D3... 橫向捲動頁籤；
 * - 第二行：本堂進度細線條與組數計數。
 */
function WeekStripBar({ data, onPick }: { data: DayData; onPick: (id: string) => void }) {
  const days = data.weekDays ?? [];
  const rxs = data.prescriptions ?? [];
  const sets = data.sets ?? [];
  const curWeek = weekStart(todayTaipei());
  const isPastWeek = Boolean(data.date && weekStart(data.date) < curWeek);

  const segs: ("done" | "next" | "todo")[] = [];
  let nextMarked = false;
  for (const rx of rxs) {
    const d = sets.filter((s) => s.prescriptionId === rx.id && s.isWorking).length;
    for (let i = 0; i < rx.sets; i++) {
      if (i < d) segs.push("done");
      else if (!nextMarked) {
        segs.push("next");
        nextMarked = true;
      } else segs.push("todo");
    }
  }
  const doneN = segs.filter((x) => x === "done").length;

  const badgeOf = (d: NonNullable<DayData["weekDays"]>[number]) => {
    if (d.skipped || d.status === "skipped") return "略";
    if (d.completedAt) return "✓";
    if (d.status === "done") return isPastWeek ? "✓" : "待";
    return "";
  };

  const pendingConfirmDay = !isPastWeek
    ? days.find((d) => d.id !== data.day?.id && !d.completedAt && !d.skipped && d.status === "done")
    : undefined;

  return (
    <div className="space-y-2">
      <div className="flex min-w-0 items-center gap-1.5">
        {data.prevWeekDayId && (
          <button
            type="button"
            onClick={() => onPick(data.prevWeekDayId!)}
            aria-label="上一週"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-[var(--border-control)] bg-[var(--surface-control)] text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            ‹
          </button>
        )}
        <div data-noswipe className="no-scrollbar flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto">
          {days.map((d) => {
            const active = d.id === data.day?.id;
            const mark = badgeOf(d);
            return (
              <button
                key={d.id}
                type="button"
                onClick={() => onPick(d.id)}
                aria-pressed={active}
                className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[10px] border px-3 font-mono text-xs tabular-nums transition ${
                  active
                    ? "border-[var(--border-control-strong)] bg-[var(--surface-nav-active)] font-semibold text-[var(--text-primary)]"
                    : mark === "待"
                      ? "border-[var(--accent)]/50 bg-[var(--surface-control)] font-medium text-[var(--accent)]"
                      : "border-[var(--border-control)] bg-[var(--surface-control)] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                <span>D{d.dayNo}</span>
                {mark && (
                  <span className={active ? "opacity-80" : mark === "待" ? "text-[var(--accent)]" : "text-[var(--text-muted)]"}>
                    {mark}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        {data.nextWeekDayId && (
          <button
            type="button"
            onClick={() => onPick(data.nextWeekDayId!)}
            aria-label="下一週"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-[var(--border-control)] bg-[var(--surface-control)] text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            ›
          </button>
        )}
      </div>

      {segs.length > 0 && (
        <div className="flex items-center gap-3">
          <span className="shrink-0 whitespace-nowrap font-mono text-[11px] text-[var(--text-muted)]">本堂進度</span>
          <div className="flex h-[3px] min-w-0 flex-1 gap-[2px]" aria-label={`已完成 ${doneN} / ${segs.length} 組`}>
            {segs.map((x, i) => (
              <span
                key={i}
                className={`flex-1 rounded-full ${
                  x === "done"
                    ? "bg-[var(--text-primary)]"
                    : x === "next"
                      ? "bg-[var(--accent)]"
                      : "bg-[var(--rule)]"
                }`}
              />
            ))}
          </div>
          <span className="shrink-0 whitespace-nowrap font-mono text-[11.5px] font-medium tabular-nums text-[var(--text-primary)]">
            {doneN}/{segs.length} 組
          </span>
        </div>
      )}

      {pendingConfirmDay && (
        <button
          type="button"
          onClick={() => onPick(pendingConfirmDay.id)}
          className="flex min-h-11 w-full items-center justify-between gap-2 rounded-[12px] border border-[var(--accent)]/40 bg-[var(--accent-soft)] px-3.5 py-2 text-left text-xs font-medium text-[var(--accent)]"
        >
          <span>D{pendingConfirmDay.dayNo} 組數已記完，還差按「完成課表」填單次 RPE</span>
          <span className="shrink-0 font-semibold">前往 →</span>
        </button>
      )}
    </div>
  );
}

/** 完成課表後立即彈出的打卡分享提示，可直接一鍵產生打卡圖。 */
function CompletedSharePrompt({
  label,
  onGenerate,
  onContinue,
}: {
  label: string;
  onGenerate: () => void;
  onContinue: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-3 pb-[calc(12px+var(--rb-safe-bottom))] backdrop-blur-[2px] sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="completed-share-title"
    >
      <div className="pop-in max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-[22px] border border-[var(--rule-strong)] bg-[var(--surface-nav)] p-5 shadow-2xl">
        <div className="flex items-center gap-3.5">
          <span
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] bg-[var(--cta-bg)] text-lg font-bold text-[var(--cta-text)]"
            aria-hidden="true"
          >
            ✓
          </span>
          <div className="min-w-0">
            <p className="rb-kicker">WORKOUT COMPLETE</p>
            <h2 id="completed-share-title" className="mt-0.5 text-xl font-semibold leading-tight text-[var(--text-primary)]">
              {label ? `${label} ` : ""}課表已完成
            </h2>
          </div>
        </div>
        <p className="mt-3 text-xs leading-relaxed text-[var(--text-muted)]">
          要把今天的訓練噸位、時間與表現做成 9:16 打卡分享圖或透明貼紙發到限動嗎？之後隨時也能從已完成訓練日再打開。
        </p>
        <div className="mt-5 flex gap-2.5">
          <button
            type="button"
            onClick={onContinue}
            className="rb-touch-btn h-[54px] rounded-[16px] px-5 text-sm font-medium"
          >
            稍後再說
          </button>
          <button
            type="button"
            onClick={onGenerate}
            className="btn-primary flex h-[54px] flex-1 items-center justify-center rounded-[16px] text-[15.5px] font-semibold"
          >
            產生打卡圖
          </button>
        </div>
      </div>
    </div>
  );
}

/** 最後一組記完時從底部彈出：浮在漂浮導覽列上方，不互相遮擋。 */
function AllDoneBar({ onHide, onOpenComplete }: { onHide: () => void; onOpenComplete: () => void }) {
  return (
    <div
      className="pop-in rb-fixed-above-nav inset-x-4 z-30 mx-auto max-w-md rounded-[20px] border border-[var(--rule-strong)] bg-[var(--surface-nav)] p-4 shadow-2xl"
      role="status"
    >
      <div className="flex items-center gap-3">
        <span
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[var(--cta-bg)] text-base font-bold text-[var(--cta-text)]"
          aria-hidden="true"
        >
          ✓
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-[var(--text-primary)]">今天的組數全部記錄完成</p>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">按「完成課表」填單次 RPE 與時長，正式完成訓練。</p>
        </div>
      </div>
      <div className="mt-3.5 flex gap-2">
        <button
          type="button"
          onClick={onOpenComplete}
          className="btn-primary flex h-12 flex-1 items-center justify-center rounded-[14px] text-sm font-semibold"
        >
          完成課表
        </button>
        <button
          type="button"
          onClick={onHide}
          className="rb-touch-btn h-12 rounded-[14px] px-4 text-sm font-medium"
        >
          還要加練
        </button>
      </div>
    </div>
  );
}

const REST_KEY = "sl2_rest_secs_acc";
const REST_PRESETS = [45, 60, 90, 120, 150];
function readRestSecs(): number {
  try {
    const n = Number(window.localStorage.getItem(REST_KEY));
    return REST_PRESETS.includes(n) ? n : 90;
  } catch {
    return 90;
  }
}
const mmss = (secs: number) => `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;

interface Rest {
  start: number;
  main: boolean;
  end: number | null;
}
const startRest = (isMain: boolean): Rest => {
  const now = Date.now();
  return { start: now, main: isMain, end: isMain ? null : now + readRestSecs() * 1000 };
};
const restartRest = (r: Rest, secs: number): Rest => {
  const t = Date.now();
  return { ...r, start: t, end: t + secs * 1000 };
};

/** 記完一組後自動開始。浮在漂浮導覽列上方（bottom 5.6rem），不遮擋導覽列。 */
function RestTimer({ rest, onChange }: { rest: Rest | null; onChange: (r: Rest | null) => void }) {
  const [now, setNow] = useState(0);
  const fired = useRef<number | null>(null);
  const end = rest?.end ?? null;
  const pushOn = useRestPush();
  const [pushMsg, setPushMsg] = useState("");
  const seenEnd = useRef<number | null>(null);
  const pushToken = useRef("");

  useEffect(() => {
    if (end === null) return;
    const token = `${end.toString(36)}${Math.random().toString(36).slice(2, 7)}`;
    pushToken.current = token;
    scheduleRestPush((end - Date.now()) / 1000, token);
    return () => cancelRestPush(token);
  }, [end, pushOn]);

  useEffect(() => {
    if (!rest) return;
    const tick = () => {
      const t = Date.now();
      setNow(t);
      if (end !== null && seenEnd.current !== end && t >= end - 1500 && document.visibilityState === "visible") {
        seenEnd.current = end;
        cancelRestPush(pushToken.current);
      }
      if (end !== null && t >= end && fired.current !== end) {
        fired.current = end;
        try {
          navigator.vibrate?.([300, 150, 300]);
        } catch {
          /* 不支援震動就算了 */
        }
      }
    };
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [rest, end]);

  if (!rest) return null;
  const restart = (secs: number) => {
    try {
      window.localStorage.setItem(REST_KEY, String(secs));
    } catch {
      /* 略過 */
    }
    onChange(restartRest(rest, secs));
  };

  if (rest.main) {
    const used = Math.max(0, Math.floor((now - rest.start) / 1000));
    return (
      <div className="rb-fixed-above-nav inset-x-0 z-25 mx-auto max-w-2xl px-5">
        <div className="flex items-center justify-between gap-2 rounded-[16px] border border-[var(--rule-strong)] bg-[var(--surface-nav)] px-4 py-2.5 shadow-xl">
          <span className="flex items-center gap-2.5 text-sm">
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--text-primary)]" aria-hidden="true" />
            <span className="font-mono font-semibold tabular-nums text-[var(--text-primary)]">休息 {mmss(used)}</span>
            <span className="text-xs text-[var(--text-muted)]">主項計時</span>
          </span>
          <button
            type="button"
            onClick={() => onChange(null)}
            className="min-h-9 px-2.5 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            關閉
          </button>
        </div>
      </div>
    );
  }

  const e = end as number;
  const left = Math.max(0, Math.ceil((e - now) / 1000));
  const over = Math.max(0, Math.floor((now - e) / 1000));
  const finished = now >= e;
  return (
    <div className="rb-fixed-above-nav inset-x-0 z-25 mx-auto max-w-2xl px-5">
      <div
        className={`rounded-[16px] border px-4 py-3 shadow-xl ${
          finished
            ? "border-[var(--accent)]/60 bg-[var(--surface-nav)]"
            : "border-[var(--rule-strong)] bg-[var(--surface-nav)]"
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className={`font-mono text-sm font-semibold tabular-nums ${finished ? "text-[var(--accent)]" : "text-[var(--text-primary)]"}`}>
            {finished
              ? `休息結束，開始下一組${over >= 10 ? `（超過 ${mmss(over)}）` : ""}`
              : `輔助項休息 ${mmss(left)}`}
          </span>
          <span className="flex gap-1 text-xs">
            {!finished && (
              <button
                type="button"
                onClick={() => onChange({ ...rest, end: e + 30000 })}
                className="min-h-9 px-2 font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                ＋30 秒
              </button>
            )}
            <button
              type="button"
              onClick={() => onChange(null)}
              className="min-h-9 px-2 font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              關閉
            </button>
          </span>
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {REST_PRESETS.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => restart(p)}
              className="min-h-9 rounded-[10px] border border-[var(--border-control)] bg-[var(--surface-control)] px-3 font-mono text-xs font-medium tabular-nums text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              {mmss(p)}
            </button>
          ))}
        </div>
        {pushOn === false && !finished && (
          <button
            type="button"
            className="mt-2 text-xs font-medium text-[var(--text-secondary)] underline underline-offset-4 hover:text-[var(--text-primary)]"
            onClick={async () => setPushMsg((await enableRestPush()) || "✓ 已開啟，螢幕關掉也會提醒")}
          >
            螢幕關掉也提醒我
          </button>
        )}
        {pushMsg && <p className="mt-1 text-xs text-[var(--text-muted)]">{pushMsg}</p>}
      </div>
    </div>
  );
}

/** 做完的動作縮成乾淨 1px 細線列（點擊可展開檢視或修改）。 */
function CollapsibleExercise({
  rx,
  done,
  working,
  children,
}: {
  rx: Prescription;
  done: boolean;
  working: SetLog[];
  current: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(!done);
  if (!open) {
    const top = working.reduce<SetLog | null>((a, s) => (!a || s.loadKg > a.loadKg ? s : a), null);
    return (
      <button
        id={`rx-${rx.id}`}
        type="button"
        onClick={() => setOpen(true)}
        className="flex min-h-[52px] w-full items-center justify-between gap-3 border-b border-[var(--rule)] py-3 text-left text-sm transition hover:opacity-100"
      >
        <span className="min-w-0 break-words font-medium text-[var(--text-secondary)]">
          <span className="mr-2 font-mono text-xs text-[var(--text-muted)]">✓</span>
          {rx.exercise}
          <span className="ml-2 font-mono text-xs font-normal text-[var(--text-muted)]">
            {formatStudentPrescriptionCompact(rx)}
          </span>
        </span>
        <span className="shrink-0 font-mono text-xs tabular-nums text-[var(--text-muted)]">
          {top && top.loadKg > 0 ? `${kg(top.loadKg)} kg · ` : ""}
          {working.length} 組 ▾
        </span>
      </button>
    );
  }
  return (
    <div id={`rx-${rx.id}`} className="scroll-mt-[calc(var(--rb-topbar-h)+var(--rb-safe-top)+56px)]">
      {done && (
        <div className="flex justify-end pt-2">
          <button
            type="button"
            className="min-h-8 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            onClick={() => setOpen(false)}
          >
            收起已完成動作 ▴
          </button>
        </div>
      )}
      {children}
    </div>
  );
}

/**
 * 本日課表結算區（1px 細線＋簡短一行說明）：
 * - 未完課時：「完成課表」是整頁唯一 54px 高對比主按鈕；
 * - 已完課時：「產生打卡圖」留在結算區作為主要打卡入口。
 */
function DayStatusButtons({
  day,
  date,
  status,
  queuedNotice,
  onOpenComplete,
  onOpenEdit,
  onOpenShareCard,
  onDone,
}: {
  day: Day;
  date?: string;
  status: DayStatus;
  queuedNotice?: string;
  onOpenComplete: () => void;
  onOpenEdit: () => void;
  onOpenShareCard: () => void;
  onDone: (advanced: boolean) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const confirmedDone = Boolean(day.completedAt);
  const isSkipped = Boolean(day.skipped) || status === "skipped";
  const isHistoricalLoggedOnly =
    !confirmedDone && !isSkipped && status === "done" && Boolean(date && weekStart(date) < weekStart(todayTaipei()));

  async function act(action: "skip" | "reopen") {
    setBusy(true);
    setError("");
    setNote("");
    try {
      const r = await sendOrQueue({
        key: `day-status:${day.id}`,
        method: "POST",
        url: "/api/student/day-status",
        body: { dayId: day.id, action },
      });
      if (r.queued) setNote("✓ 已記下。目前沒有網路，連上後會自動同步這個狀態。");
      else onDone(action !== "reopen");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "儲存失敗，請再按一次。");
    }
    setBusy(false);
  }

  return (
    <section id="day-status" className="border-t border-[var(--rule)] pt-5 pb-2">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">本日課表結算</h2>
        {confirmedDone && (
          <p className="font-mono text-xs text-[var(--text-muted)]">
            單次 RPE {day.sessionRpe === 0 ? "<4" : (day.sessionRpe ?? "未記錄")}
            {day.sessionMinutes ? ` · ${day.sessionMinutes} 分` : ""}
          </p>
        )}
      </div>

      {confirmedDone ? (
        <div className="mt-3 space-y-2.5">
          <p className="text-xs text-[var(--text-muted)]">✓ 本日課表已完成，可產生 9:16 打卡圖或調整課後紀錄。</p>
          <button
            type="button"
            onClick={onOpenShareCard}
            className="btn-primary flex h-[54px] w-full items-center justify-center rounded-[16px] text-[15.5px] font-semibold"
          >
            產生打卡圖
          </button>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={onOpenEdit}
              disabled={busy}
              className="rb-touch-btn h-11 rounded-[12px] text-xs font-medium disabled:opacity-50"
            >
              修改課後紀錄
            </button>
            <button
              type="button"
              onClick={() => void act("reopen")}
              disabled={busy}
              className="rb-touch-btn h-11 rounded-[12px] text-xs font-medium disabled:opacity-50"
            >
              取消完成
            </button>
          </div>
        </div>
      ) : isSkipped ? (
        <div className="mt-3 flex items-center justify-between gap-3">
          <p className="text-xs text-[var(--text-muted)]">本日已標記為這天沒練。</p>
          <button
            type="button"
            onClick={() => void act("reopen")}
            disabled={busy}
            className="rb-touch-btn h-11 shrink-0 px-4 text-xs font-medium disabled:opacity-50"
          >
            取消標記
          </button>
        </div>
      ) : isHistoricalLoggedOnly ? (
        <div className="mt-3 space-y-2.5">
          <p className="text-xs text-[var(--text-muted)]">✓ 組數已記完，可產生打卡圖或補填單次 RPE 與時長。</p>
          <button
            type="button"
            onClick={onOpenShareCard}
            className="btn-primary flex h-[54px] w-full items-center justify-center rounded-[16px] text-[15.5px] font-semibold"
          >
            產生打卡圖
          </button>
          <button
            type="button"
            onClick={onOpenComplete}
            disabled={busy}
            className="rb-touch-btn h-11 w-full rounded-[12px] text-xs font-medium disabled:opacity-50"
          >
            補填單次 RPE 與時長
          </button>
        </div>
      ) : (
        <div className="mt-2.5 space-y-3">
          <p className="text-xs text-[var(--text-muted)]">
            {status === "done"
              ? "組數已全部記完，按下方「完成課表」填寫單次 RPE 與時長。"
              : "練完按「完成課表」填單次 RPE；今天不練可標記跳過。"}
          </p>
          <button
            type="button"
            onClick={onOpenComplete}
            disabled={busy}
            className="btn-primary flex h-[54px] w-full items-center justify-center rounded-[16px] text-[15.5px] font-semibold disabled:opacity-50"
          >
            完成課表
          </button>
          <button
            type="button"
            onClick={() => void act("skip")}
            disabled={busy}
            className="rb-touch-btn h-11 w-full rounded-[12px] text-xs font-medium disabled:opacity-50"
          >
            這天沒練
          </button>
        </div>
      )}

      {(note || queuedNotice) && (
        <p className="mt-2.5 text-xs font-medium text-[var(--text-primary)]" role="status">
          {note || queuedNotice}
        </p>
      )}
      <ErrorList message={error} />
    </section>
  );
}

/**
 * 動作執行區（RB-16 混合方向：純黑／暖白基底＋1px 細線＋寬敞觸控輸入）：
 * - 零外框卡片包裹，直接平鋪於底色上；
 * - 保留處方列自動換行不截斷目標 RPE（PR #32）；
 * - 已記組數整列 >= 48px 好點，點擊立即原地編輯；
 * - 重量／次數各佔一整列且搭配 48×48px 圓角加減鍵，上方留白與 RPE 7×2 陣列留白充足不擁擠。
 */
function ExerciseCard({
  rx,
  sets,
  adjustments,
  videos,
  reminder,
  substitution,
  coachStep,
  onShowHistory,
  onLogged,
  reload,
}: {
  rx: Prescription;
  sets: SetLog[];
  adjustments: Adjustment[];
  videos: RxVideos;
  reminder: Reminder | null;
  substitution: { exercise: string } | null;
  coachStep: number | null;
  onShowHistory: () => void;
  onLogged: (isMain: boolean) => void;
  reload: () => void;
}) {
  const effort = rx.effort ?? "rpe";
  const hasRange = rx.isMain && rx.loadMaxKg > rx.loadMinKg;

  const [insertOpen, setInsertOpen] = useState(false);
  const [insertPos, setInsertPos] = useState<number | undefined>(undefined);
  const [planOpen, setPlanOpen] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<{ id: string; setNo: number; left: number } | null>(null);
  const deleteTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => { if (deleteTimer.current) clearTimeout(deleteTimer.current); }, []);
  useEffect(() => {
    if (!pendingDelete) return;
    const t = setInterval(() => setPendingDelete((pd) => (pd && pd.left > 1 ? { ...pd, left: pd.left - 1 } : pd)), 1000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingDelete?.id]);

  const visibleSets = pendingDelete ? sets.filter((s) => s.id !== pendingDelete.id) : sets;
  const missingNos = pendingDelete ? [] : missingSetNos(visibleSets.map((s) => s.setNo));
  const openInsert = (pos?: number) => {
    setInsertPos(pos);
    setInsertOpen(true);
  };
  const last = visibleSets[visibleSets.length - 1];

  const lastTime =
    reminder?.kind === "same-day" && typeof reminder.dayNo === "number" && Array.isArray(reminder.sets)
      ? reminder
      : null;
  const lastWorking = lastTime?.sets.filter((x) => x.isWorking) ?? [];
  const lastPast = lastWorking[lastWorking.length - 1] ?? lastTime?.sets[lastTime.sets.length - 1];

  const pending = usePendingSets().filter((p) => p.body.prescriptionId === rx.id);
  const pendingWorkingCount = pending.filter((x) => x.body.isWorking !== false).length;

  const isTop = isTopSetRx(rx);
  const workingSoFar = visibleSets.filter((s) => s.isWorking);
  const lastWorkingSet = workingSoFar[workingSoFar.length - 1];
  const targetRpeFor = (x: SetLog) => (isTop && workingSoFar[0]?.id !== x.id ? rx.backoffRpe ?? rx.targetRpe : rx.targetRpe);
  const topKgLogged = workingSoFar[0]?.loadKg ?? null;
  const currentSet = describeCurrentSet(rx, workingSoFar, { coachStep, pendingWorkingCount });
  const progress = describeSetProgress(rx, workingSoFar.length);
  const rxLines = formatStudentPrescriptionLines(rx, { topKgLogged, coachStep });
  const backoffSuggest = currentSet.calculatedBackoffKg;
  const isTopNext = isTop && currentSet.phase === "topset";
  const rpeDefault = isTop ? String(currentSet.targetRpe) : String(lastWorkingSet?.rpe ?? rx.targetRpe);
  const lastPastInRange =
    lastPast && hasRange ? lastPast.loadKg >= rx.loadMinKg && lastPast.loadKg <= rx.loadMaxKg : Boolean(lastPast);
  const startKg = isTop
    ? (currentSet.suggestedLoadKg ?? lastWorking[0]?.loadKg ?? null)
    : lastWorkingSet?.loadKg ?? (lastPastInRange ? lastPast?.loadKg : null) ?? (hasRange ? currentSet.suggestedLoadKg ?? rx.plannedKg : lastPast?.loadKg ?? null);

  const [load, setLoad] = useState(startKg === null ? "" : String(startKg));
  const [reps, setReps] = useState(String(isTop ? currentSet.targetReps : lastWorkingSet?.reps ?? rx.reps));
  const [rpe, setRpe] = useState(rpeDefault);
  const [rpePicked, setRpePicked] = useState(false);
  const pickRpe = (v: string) => {
    setRpe(v);
    setRpePicked(true);
  };
  const [rir, setRir] = useState(String(lastWorkingSet?.rir ?? rx.targetRir ?? 2));
  const [mrs, setMrs] = useState<boolean>(lastWorkingSet?.mrs ?? true);
  const [working, setWorking] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [weightStep, setWeightStep] = useState<WeightStep>(() =>
    coachStep && (WEIGHT_STEPS as readonly number[]).includes(coachStep) ? (coachStep as WeightStep) : readWeightStep(),
  );
  const changeWeightStep = (st: WeightStep) => {
    setWeightStep(st);
    storeWeightStep(st);
  };

  const loadError = validateLoadKg(load, { allowZero: !rx.isMain });
  const repsError = validateReps(reps);
  const effortError = effort === "rir" ? validateRir(rir) : effort === "mrs" ? undefined : validateRpe(rpe);
  const canRecord = !loadError && !repsError && !effortError;

  // 替代動作
  const subName = substitution?.exercise ?? "";
  const [subEditing, setSubEditing] = useState(false);
  const [subDraft, setSubDraft] = useState(subName);
  const saveSubstitute = async () => {
    const name = subDraft.trim();
    if (!name) return void setError("請輸入替代動作名稱");
    setBusy(true);
    setError("");
    try {
      await api("/api/student/substitute", { method: "PUT", body: { prescriptionId: rx.id, exercise: name } });
      setSubEditing(false);
      await reload();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "目前沒有網路，換替代動作需要連線。");
    }
    setBusy(false);
  };
  const clearSubstitute = async () => {
    setBusy(true);
    setError("");
    try {
      await api(`/api/student/substitute?prescriptionId=${rx.id}`, { method: "DELETE" });
      setSubEditing(false);
      await reload();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "目前沒有網路，取消替代動作需要連線。");
    }
    setBusy(false);
  };

  const done = workingSoFar.length;
  const [optimistic, setOptimistic] = useState(0);
  const nextSetNum = done + optimistic + pendingWorkingCount + 1;

  // 上週同組快填按鈕
  const lastWeekMatch = lastWorking[done + optimistic + pendingWorkingCount] ?? lastWorking[lastWorking.length - 1];
  const sameAsLastWeek = Boolean(
    lastWeekMatch && load.trim() !== "" && Number(load) === lastWeekMatch.loadKg && Number(reps) === lastWeekMatch.reps,
  );
  const applyLastWeek = () => {
    if (!lastWeekMatch) return;
    setLoad(String(lastWeekMatch.loadKg));
    setReps(String(lastWeekMatch.reps));
    if (effort === "rir" && lastWeekMatch.rir !== null) setRir(String(lastWeekMatch.rir));
    else if (effort === "mrs" && lastWeekMatch.mrs !== null) setMrs(lastWeekMatch.mrs);
    else if (effort === "rpe") setRpe(String(lastWeekMatch.rpe));
  };

  const quickAdd = async () => {
    const prev = [...visibleSets].reverse().find((s) => s.isWorking);
    const backoff = isTop && workingSoFar.length >= 1;
    if (!prev && !(load && reps)) return void setError("先填重量與次數");
    const quickLoadKg = backoff ? backoffSuggest ?? Number(load) : prev?.loadKg ?? Number(load);
    const quickLoadError = validateLoadKg(quickLoadKg, { allowZero: !rx.isMain });
    if (quickLoadError) return void setError(quickLoadError);
    setBusy(true);
    setError("");
    const loggedRpe = backoff ? Number(rx.backoffRpe ?? rx.targetRpe) : prev?.rpe ?? Number(rpe);
    const loggedRir = prev?.rir ?? Number(rir);
    const loggedMrs = prev?.mrs ?? true;
    const base = {
      ...(backoff
        ? { prescriptionId: rx.id, loadKg: backoffSuggest ?? Number(load), reps: rx.reps, isWorking: true, isTest: false }
        : {
            prescriptionId: rx.id,
            loadKg: prev?.loadKg ?? Number(load),
            reps: prev?.reps ?? Number(reps),
            isWorking: true,
            isTest: false,
          }),
      ...(subName ? { substitute: subName } : {}),
    };
    const body =
      effort === "rir"
        ? { ...base, rir: loggedRir }
        : effort === "mrs"
          ? { ...base, mrs: loggedMrs }
          : { ...base, rpe: loggedRpe, rpeSource: "default" };
    if (effort === "rir") setRir(String(loggedRir));
    else if (effort === "mrs") setMrs(loggedMrs);
    else setRpe(String(loggedRpe));
    await send(body);
    setBusy(false);
  };

  const [pr, setPr] = useState<PrEvent | null>(null);
  const [, bumpPrompt] = useState(0);
  const askVideo = getVideoPrompt(rx.id) === "ask";
  const setVideoPrompt = (id: string, v: "ask" | "skip") => {
    try {
      sessionStorage.setItem(`sl2_vprompt:${id}`, v);
    } catch {
      /* 無痕模式 */
    }
    bumpPrompt((n) => n + 1);
  };
  const techLift = techLiftFor(rx.exercise);
  const [techOpen, setTechOpen] = useState(false);
  const lastSetNo = sets.reduce((m, s) => Math.max(m, s.setNo), 0);
  const captureTarget = {
    prescriptionId: rx.id,
    exerciseLabel: subName || rx.exercise,
    defaultTop: isTop,
    setNo: askVideo ? Math.max(1, lastSetNo) : lastSetNo + 1,
  };
  const maybeAskVideo = () => {
    if (videos.canUpload && videos.here.length === 0 && getVideoPrompt(rx.id) !== "skip") setVideoPrompt(rx.id, "ask");
  };

  async function add() {
    if (!canRecord) return;
    setBusy(true);
    setError("");
    const base = {
      prescriptionId: rx.id,
      loadKg: Number(load),
      reps: Number(reps),
      isWorking: working,
      ...(subName ? { substitute: subName } : {}),
    };
    const body =
      effort === "rir"
        ? { ...base, rir: Number(rir) }
        : effort === "mrs"
          ? { ...base, mrs }
          : { ...base, rpe: Number(rpe), rpeSource: rpePicked ? "picked" : "default" };
    setRpePicked(false);
    if (effort === "rir") setRir(String(Number(rir)));
    else if (effort === "mrs") setMrs(mrs);
    else setRpe(String(Number(rpe)));
    await send(body);
    setBusy(false);
  }

  async function send(raw: Record<string, unknown> & { prescriptionId: string; loadKg: number; reps: number }) {
    const body = { ...raw, clientId: newClientId() };
    const counts = raw.isWorking !== false;
    if (counts) {
      setOptimistic((n) => n + 1);
      onLogged(rx.isMain);
      maybeAskVideo();
    }
    haptic("success");
    try {
      const r = await api<{ pr?: PrEvent | null; set?: SetLog }>("/api/student/sets", { body, timeoutMs: 30000 });
      if (r.pr) {
        haptic("strong");
        setPr(r.pr);
      }
      if (r.set) rememberSent(rx.dayId, body, r.set);
      await reload();
    } catch (e) {
      if (counts) setOptimistic((n) => Math.max(0, n - 1));
      if (isNetworkError(e)) {
        enqueueSet(body, rx.dayId);
        setError("目前連不上網路，這一組先存在手機，連線後會自動補送。");
      } else {
        setError(e instanceof ApiError ? e.message : "儲存失敗");
      }
    }
  }

  const startDelete = (s: SetLog) => {
    setEditingId(null);
    setPendingDelete({ id: s.id, setNo: s.setNo, left: 10 });
    deleteTimer.current = setTimeout(() => {
      void fireDelete(s.id);
    }, 10000);
  };
  const fireDelete = async (id: string) => {
    deleteTimer.current = null;
    setPendingDelete(null);
    forgetSent(id);
    try {
      await api(`/api/student/sets?id=${id}`, { method: "DELETE" });
      await reload();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "刪除失敗，請再試一次。");
    }
  };
  const undoDelete = () => {
    if (deleteTimer.current) clearTimeout(deleteTimer.current);
    deleteTimer.current = null;
    setPendingDelete(null);
  };

  let workingDisp = 0;

  return (
    <section className="border-b border-[var(--rule)] py-3">
      {pr && <PrCelebrate pr={pr} onClose={() => setPr(null)} />}
      {techOpen && techLift && <TechniqueSheet lift={techLift} onClose={() => setTechOpen(false)} />}

      {/* 動作主標題與組數計數（頂組＋回拉組顯示細分進度） */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-baseline gap-2">
          <h2 className="text-[18px] font-semibold leading-snug text-[var(--text-primary)]">{subName || rx.exercise}</h2>
          {rx.isMain && (
            <span className="font-mono text-[11px] font-semibold text-[var(--accent)]">主項</span>
          )}
          {techLift && !subName && (
            <button
              type="button"
              onClick={() => setTechOpen(true)}
              className="rounded-[8px] border border-[var(--border-control)] bg-[var(--surface-control)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              口令
            </button>
          )}
        </div>
        <div className="shrink-0 text-right tabular-nums">
          <span className="block font-mono text-xs font-medium text-[var(--text-primary)]">
            {progress.primaryLabel}
          </span>
          {progress.breakdownLabel && (
            <span className="mt-0.5 block text-[11px] text-[var(--text-muted)]">
              {progress.breakdownLabel}
            </span>
          )}
        </div>
      </div>

      {/* 處方列（白話多列顯示頂組與回拉組，自動換行絕不截斷目標 RPE）＋ 一鍵照上週 */}
      {rxLines.length > 1 ? (
        <div className="mt-2 space-y-1.5 text-[13px] tabular-nums">
          {rxLines.map((line) => {
            const lineDone =
              line.role === "topset"
                ? progress.topDone >= progress.topPlanned
                : progress.backoffDone >= progress.backoffPlanned;
            const lineActive =
              !lineDone &&
              ((line.role === "topset" && isTopNext) || (line.role === "backoff" && !isTopNext));
            const parenIdx = line.loadText ? line.loadText.indexOf("（") : -1;
            const loadMain =
              line.loadText && parenIdx > 0 ? line.loadText.slice(0, parenIdx) : line.loadText;
            const loadParen =
              line.loadText && parenIdx > 0 ? line.loadText.slice(parenIdx) : null;
            return (
              <div
                key={line.key}
                className={`border-l-2 pl-2.5 leading-relaxed ${
                  lineActive
                    ? "border-[var(--accent)] text-[var(--text-primary)]"
                    : lineDone
                      ? "border-[var(--rule)] text-[var(--text-muted)]"
                      : "border-[var(--rule-strong)] text-[var(--text-secondary)]"
                }`}
              >
                <p className="min-w-0 break-words">
                  <span
                    className={`font-semibold ${
                      lineDone
                        ? "text-[var(--text-muted)]"
                        : lineActive
                          ? "text-[var(--text-primary)]"
                          : "text-[var(--text-secondary)]"
                    }`}
                  >
                    {lineDone ? "✓ " : ""}
                    {line.tag}
                  </span>{" "}
                  <span>{line.setsRepsText}</span>
                  {" · "}
                  <span className={lineDone ? "" : "font-medium text-[var(--text-primary)]"}>
                    {line.effortText}
                  </span>
                  {loadMain ? (
                    <>
                      {" · "}
                      <span className="whitespace-nowrap">{loadMain.replace(/ kg/g, "\u00A0kg")}</span>
                    </>
                  ) : null}
                  {loadParen ? (
                    <span className="whitespace-nowrap text-[var(--text-muted)]">{loadParen}</span>
                  ) : null}
                  {line.extraText ? ` · ${line.extraText}` : null}
                </p>
              </div>
            );
          })}
          <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1 pt-0.5">
            {lastWeekMatch && working && (
              <button
                type="button"
                onClick={applyLastWeek}
                disabled={sameAsLastWeek}
                className="shrink-0 whitespace-nowrap font-mono text-xs font-medium text-[var(--text-primary)] underline decoration-[var(--rule-strong)] underline-offset-4 hover:text-[var(--accent)] disabled:text-[var(--text-muted)] disabled:no-underline"
              >
                {sameAsLastWeek ? `已帶入上週 ${kg(lastWeekMatch.loadKg)}` : `照上週 ${kg(lastWeekMatch.loadKg)}`}
              </button>
            )}
            <LastWeekButton exercise={subName || rx.exercise} onOpen={onShowHistory} />
          </div>
        </div>
      ) : (
        <div className="mt-1.5 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 text-[13px] tabular-nums">
          <p className="min-w-0 break-words leading-relaxed text-[var(--text-muted)]">
            <span>{rxLines[0].setsRepsText}</span>
            {" · "}
            <span className="font-medium text-[var(--text-primary)]">{rxLines[0].effortText}</span>
            {rxLines[0].loadText ? ` · ${rxLines[0].loadText.replace(/ kg/g, "\u00A0kg")}` : ""}
            {rxLines[0].extraText ? ` · ${rxLines[0].extraText}` : ""}
          </p>
          <div className="ml-auto flex shrink-0 flex-wrap items-center justify-end gap-x-3 gap-y-1">
            {lastWeekMatch && working && (
              <button
                type="button"
                onClick={applyLastWeek}
                disabled={sameAsLastWeek}
                className="shrink-0 whitespace-nowrap font-mono text-xs font-medium text-[var(--text-primary)] underline decoration-[var(--rule-strong)] underline-offset-4 hover:text-[var(--accent)] disabled:text-[var(--text-muted)] disabled:no-underline"
              >
                {sameAsLastWeek ? `已帶入上週 ${kg(lastWeekMatch.loadKg)}` : `照上週 ${kg(lastWeekMatch.loadKg)}`}
              </button>
            )}
            <LastWeekButton exercise={subName || rx.exercise} onOpen={onShowHistory} />
          </div>
        </div>
      )}

      {subName && <p className="mt-1 text-xs text-[var(--accent)]">替代動作（原課表：{rx.exercise}）</p>}
      {rx.note && <p className="mt-1 break-words text-xs leading-relaxed text-[var(--text-muted)]">提醒：{rx.note}</p>}
      {videos.tip && <CoachTip tip={videos.tip} />}

      {/* 次要工具連結列 */}
      <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-[var(--rule)] pb-2 text-xs">
        <button
          type="button"
          onClick={() => setPlanOpen((v) => !v)}
          className="min-h-8 font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)]"
        >
          {planOpen ? "收起計畫與熱身 ▴" : rx.warmup ? "計畫與熱身 ▾" : "計畫組數 ▾"}
        </button>
        {!subEditing && (
          <button
            type="button"
            onClick={() => {
              setSubDraft(subName);
              setSubEditing(true);
            }}
            className="min-h-8 font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            {subName ? "改替代動作" : "換替代動作"}
          </button>
        )}
        {subName && !subEditing && (
          <button
            type="button"
            onClick={clearSubstitute}
            disabled={busy}
            className="min-h-8 font-medium text-[var(--text-muted)] hover:text-[var(--accent)]"
          >
            改回原動作
          </button>
        )}
        {visibleSets.length > 0 && !insertOpen && (
          <button
            type="button"
            onClick={() => openInsert(missingNos[0])}
            className="ml-auto min-h-8 font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            ＋ 補登漏記組
          </button>
        )}
      </div>

      {planOpen && (
        <div className="space-y-2 border-b border-[var(--rule)] py-3">
          {rx.warmup && <p className="text-xs leading-relaxed text-[var(--text-muted)]">熱身：{rx.warmup}</p>}
          <SetPlanList rows={buildSetPlan(rx, visibleSets, coachStep)} />
          {rx.isMain && !subName && effort === "rpe" && <DailyMax prescriptionId={rx.id} version={sets.length} />}
        </div>
      )}

      {subEditing && (
        <div className="flex gap-2 border-b border-[var(--rule)] py-3">
          <input
            className={inputCls + " flex-1 text-sm"}
            placeholder="例如：啞鈴深蹲"
            value={subDraft}
            onChange={(e) => setSubDraft(e.target.value)}
          />
          <button
            type="button"
            onClick={saveSubstitute}
            disabled={busy}
            className="btn-primary min-h-11 rounded-[12px] px-4 text-xs font-semibold disabled:opacity-50"
          >
            儲存
          </button>
          <button
            type="button"
            onClick={() => setSubEditing(false)}
            className="rb-touch-btn min-h-11 px-3.5 text-xs font-medium"
          >
            取消
          </button>
        </div>
      )}

      {missingNos.length > 0 && !insertOpen && (
        <button
          type="button"
          onClick={() => openInsert(missingNos[0])}
          className="mt-2.5 flex min-h-11 w-full items-center justify-between gap-2 rounded-[12px] border border-[var(--accent)]/40 bg-[var(--accent-soft)] px-3.5 py-2 text-left text-xs font-medium text-[var(--accent)]"
        >
          <span>第 {missingNos.join("、")} 組不見了？</span>
          <span className="shrink-0 font-semibold">點此補登</span>
        </button>
      )}

      {/* 已記組數清單（零卡片外框、>=48px 整列可點、原地編輯） */}
      {(visibleSets.length > 0 || pending.length > 0) && (
        <ol className="divide-y divide-[var(--rule)] border-b border-[var(--rule-strong)]">
          {visibleSets.map((s) => {
            const badgeNo = s.isWorking ? workingSetBadge(rx, ++workingDisp) : "熱身";
            const isLoggedTopSet = isTop && s.isWorking && workingSoFar[0]?.id === s.id;
            if (editingId === s.id) {
              return (
                <li key={s.id} className="py-1">
                  <SetEditRow
                    s={s}
                    effort={effort}
                    isMain={rx.isMain}
                    deleteDisabled={pendingDelete !== null}
                    onCancel={() => setEditingId(null)}
                    onSaved={async () => {
                      setEditingId(null);
                      await reload();
                    }}
                    onDelete={() => startDelete(s)}
                  />
                </li>
              );
            }
            return (
              <li key={s.id} className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditingId(s.id)}
                  aria-label={`修改第 ${s.setNo} 組`}
                  className="flex min-h-[46px] flex-1 items-center justify-between gap-3 py-1.5 text-left transition hover:opacity-85"
                >
                  <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                    <span
                      className={`${isTop ? "min-w-12" : "w-8"} shrink-0 whitespace-nowrap font-mono text-xs tabular-nums ${
                        isLoggedTopSet ? "font-semibold text-[var(--text-primary)]" : "text-[var(--text-muted)]"
                      }`}
                    >
                      {badgeNo}
                    </span>
                    <span
                      className={`text-[15px] tabular-nums ${
                        s.isWorking ? "font-medium text-[var(--text-primary)]" : "font-normal text-[var(--text-secondary)]"
                      }`}
                    >
                      {kg(s.loadKg)} kg × {s.reps}
                    </span>
                    {s.isTest && <span className="font-mono text-[11px] font-semibold text-[var(--accent)]">測試</span>}
                    {s.substitute && <span className="truncate text-xs text-[var(--accent)]">替代：{s.substitute}</span>}
                    {hasRange && s.isWorking && (!isTop || isLoggedTopSet) && (
                      <ZoneTag kg={s.loadKg} min={rx.loadMinKg} max={rx.loadMaxKg} />
                    )}
                    {s.isWorking && effort !== "mrs" && <RpeOverTag rpe={s.rpe} target={targetRpeFor(s)} />}
                  </div>
                  <div className="flex shrink-0 items-center gap-3.5">
                    <span
                      className={`font-mono text-[13px] tabular-nums ${
                        s.isWorking ? "font-medium text-[var(--text-primary)]" : "text-[var(--text-muted)]"
                      }`}
                    >
                      {effort === "rpe" ? `@${s.rpe}` : effortLabel(effort, s)}
                    </span>
                    <span className="text-xs font-medium text-[var(--text-muted)]">編輯</span>
                  </div>
                </button>
                {videos.canUpload && (
                  <VideoCapture
                    variant="set"
                    onDone={reload}
                    uploadedCount={videos.here.filter((v) => v.setNo === s.setNo).length}
                    target={{
                      prescriptionId: rx.id,
                      exerciseLabel: `${subName || rx.exercise} 第 ${s.setNo} 組`,
                      defaultTop: isTop && s.isWorking && s.setNo === 1,
                      setNo: s.setNo,
                    }}
                  />
                )}
              </li>
            );
          })}
          {pending.map((p) => (
            <li key={p.clientId} className="flex min-h-11 items-center justify-between py-2 text-xs text-[var(--text-muted)]">
              <span className="font-mono tabular-nums">
                {kg(p.body.loadKg)} kg × {p.body.reps}
              </span>
              <span className="font-medium text-[var(--accent)]">待上傳（已存手機）</span>
            </li>
          ))}
        </ol>
      )}

      {insertOpen && (
        <div className="py-2">
          <InsertSetRow
            rx={rx}
            sets={visibleSets}
            effort={effort}
            initialPos={insertPos}
            onCancel={() => setInsertOpen(false)}
            onSaved={async () => {
              setInsertOpen(false);
              await reload();
            }}
          />
        </div>
      )}

      {pendingDelete && (
        <div
          className="mt-3 flex items-center justify-between gap-2 rounded-[14px] border border-[var(--accent)]/40 bg-[var(--accent-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--accent)]"
          role="alert"
        >
          <span>已刪除第 {pendingDelete.setNo} 組</span>
          <button
            type="button"
            onClick={undoDelete}
            className="btn-primary min-h-9 shrink-0 rounded-[10px] px-3.5 text-xs font-semibold"
          >
            復原 ({pendingDelete.left} 秒)
          </button>
        </div>
      )}

      {/* 當前輸入區（零厚重卡片套卡片、寬敞呼吸空間：重量獨立一列 → 次數獨立一列 → RPE 寬敞 7×2 陣列） */}
      <div className="pt-3">
        <div className="mb-2 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)]" />
              <span className="min-w-0 truncate text-[13px] font-semibold tabular-nums text-[var(--text-primary)]">
                {working ? currentSet.titleLabel : "熱身組輸入"}
              </span>
            </div>
            <div
              className="inline-flex shrink-0 rounded-[10px] border border-[var(--border-control)] bg-[var(--surface-control)] p-0.5 text-xs"
              role="group"
              aria-label="這一組是正式組還是熱身組"
            >
              {([[true, "正式組"], [false, "熱身"]] as const).map(([v, label]) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => setWorking(v)}
                  aria-pressed={working === v}
                  className={`min-h-8 rounded-[8px] px-3 font-medium transition ${
                    working === v
                      ? "bg-[var(--surface-nav-active)] font-semibold text-[var(--text-primary)]"
                      : "text-[var(--text-muted)]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          {working && (
            <p className="break-words pl-3.5 text-xs leading-relaxed tabular-nums text-[var(--text-secondary)]">
              <span className="font-medium text-[var(--text-primary)]">{currentSet.targetSummary}</span>
              {currentSet.loadHint && (
                <span className="text-[var(--text-muted)]"> · {currentSet.loadHint.replace(/ kg/g, "\u00A0kg")}</span>
              )}
            </p>
          )}
        </div>

        {/* 重量與次數各佔一整列，拉開留白不擠壓 */}
        <div className="divide-y divide-[var(--rule)]">
          <Stepper
            label="重量"
            unit="kg"
            value={load}
            onChange={setLoad}
            step={weightStep}
            decimal
            placeholder={rx.isMain ? "自己選" : "自體重填 0"}
            error={loadError}
            stepOptions={WEIGHT_STEPS}
            stepValue={weightStep}
            onStepChange={(st) => changeWeightStep(st as WeightStep)}
          />
          <Stepper
            label="次數"
            unit="下"
            hint={`目標 ${currentSet.targetReps} 下`}
            value={reps}
            onChange={setReps}
            step={1}
            error={repsError}
          />
        </div>

        {/* RPE / RIR / MRS 選擇器：與上方拉開明顯垂直留白 */}
        <div className="mt-2 border-t border-[var(--rule)]">
          {effort === "rpe" && (
            <ChipPicker
              label="RPE 體感"
              options={RPE_OPTIONS}
              value={rpe}
              onChange={pickRpe}
              cols={7}
              target={currentSet.targetRpe}
              targetDefinition={rpeDefinition(currentSet.targetRpe)}
              definition={(o) => rpeDefinition(Number(o))}
              error={effortError}
            />
          )}
          {effort === "rir" && (
            <ChipPicker label="RIR（還能做幾下）" options={RIR_OPTIONS} value={rir} onChange={setRir} cols={6} error={effortError} />
          )}
          {effort === "mrs" && (
            <div className="space-y-2.5 pt-4">
              <p className="rb-kicker">有做到技術力竭嗎？</p>
              <div className="grid grid-cols-2 gap-2.5">
                {([[true, "到了"], [false, "沒到"]] as const).map(([v, l]) => (
                  <button
                    key={l}
                    type="button"
                    onClick={() => setMrs(v)}
                    aria-pressed={mrs === v}
                    className={`h-12 rounded-[12px] border text-sm font-semibold ${
                      mrs === v
                        ? "border-transparent bg-[var(--rpe-selected-bg)] text-[var(--rpe-selected-text)]"
                        : "border-[var(--border-control)] bg-[var(--surface-control)] text-[var(--text-secondary)]"
                    }`}
                  >
                    {l}
                  </button>
                ))}
              </div>
              <p className="text-xs leading-5 text-[var(--text-muted)]">{MRS_EXPLAIN}</p>
            </div>
          )}
        </div>

        {working && currentSet.isRangeApplicable && load.trim() !== "" && Number(load) > 0 && (
          <RangeMeter kg={Number(load)} min={rx.loadMinKg} max={rx.loadMaxKg} />
        )}

        {/* 記下這組操作列：清晰細線強對比框（不搶走下方「完成課表」唯一實心主按鈕焦點） */}
        <div className="mt-5 flex items-center gap-2.5">
          {videos.canUpload && <VideoCapture variant="icon" target={captureTarget} onDone={reload} />}
          {(visibleSets.length > 0 || (load && reps)) && (
            <button
              type="button"
              onClick={quickAdd}
              disabled={busy}
              className="rb-touch-btn h-12 shrink-0 rounded-[14px] px-4 text-xs font-medium disabled:opacity-45"
              title={last ? `同上一組：${pastSetLabel(effort, last)}` : "沿用目前數值直接記錄"}
            >
              {isTop && done >= 1 ? "加回拉組" : "同上一組"}
            </button>
          )}
          <button
            type="button"
            onClick={add}
            disabled={busy || !canRecord}
            className="flex h-12 flex-1 items-center justify-center gap-1.5 rounded-[14px] border border-[var(--border-control-strong)] bg-[var(--surface-control)] px-4 text-[15px] font-semibold text-[var(--text-primary)] transition hover:bg-[var(--surface-control-hover)] disabled:opacity-45"
          >
            {busy
              ? optimistic > 0
                ? "✓ 已記錄"
                : "儲存中…"
              : working
                ? currentSet.roleLabel
                  ? `記下${currentSet.titleLabel} ✓`
                  : `記下第 ${nextSetNum} 組 ✓`
                : "記下熱身組 ✓"}
          </button>
        </div>
      </div>

      {askVideo && videos.canUpload && (
        <div className="mt-3">
          <VideoCapture variant="prompt" target={captureTarget} onDone={reload} onSkip={() => setVideoPrompt(rx.id, "skip")} />
        </div>
      )}
      {error && (
        <div className="mt-3">
          <ErrorList message={error} />
        </div>
      )}

      {adjustments.length > 0 && <SuggestionLine a={adjustments[adjustments.length - 1]} />}
      {VIDEO_ENABLED && (videos.last || videos.here.length > 0) && <UploadedVideos videos={videos} />}
    </section>
  );
}

/** 動作底線切換列（固定於頂欄下方 rb-sticky-below-top，01 極簡底線風格＋44px 觸控高）。 */
function ExerciseNav({ data, currentRxId }: { data: DayData; currentRxId: string | null }) {
  const rxs = data.prescriptions ?? [];
  if (rxs.length === 0) return null;
  return (
    <div className="sticky rb-sticky-below-top z-10 -mx-5 border-b border-[var(--rule)] bg-[var(--bg)] px-5">
      <div
        data-noswipe
        className="no-scrollbar flex items-center gap-5 overflow-x-auto"
        role="navigation"
        aria-label="動作導覽"
      >
        {rxs.map((rx, i) => {
          const d = (data.sets ?? []).filter((s) => s.prescriptionId === rx.id && s.isWorking).length;
          const isDone = d >= rx.sets;
          const isCurrent = rx.id === currentRxId || (currentRxId === null && i === 0);
          const idx = String(i + 1).padStart(2, "0");
          return (
            <button
              key={rx.id}
              type="button"
              aria-current={isCurrent ? "true" : undefined}
              onClick={() => document.getElementById(`rx-${rx.id}`)?.scrollIntoView({ behavior: "smooth", block: "start" })}
              className={`relative flex min-h-[44px] shrink-0 items-center gap-1.5 whitespace-nowrap px-0.5 text-[13.5px] transition ${
                isCurrent
                  ? "font-semibold text-[var(--text-primary)]"
                  : isDone
                    ? "font-medium text-[var(--text-muted)]"
                    : "font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              <span className="font-mono text-xs">{isDone ? "✓" : idx}</span>
              <span>{rx.exercise}</span>
              <span className="font-mono text-[11px] text-[var(--text-muted)]">
                {Math.min(d, rx.sets)}/{rx.sets}
              </span>
              {isCurrent && (
                <span className="absolute inset-x-0 bottom-0 h-[2px] bg-[var(--text-primary)]" aria-hidden="true" />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** 調整建議：一行結論，點開看原因。 */
function SuggestionLine({ a }: { a: Adjustment }) {
  const [open, setOpen] = useState(false);
  const clean = a.draft.explanation.replace(/\s*[（(]R-[A-Z0-9-]+[）)]/g, "").trim();
  const first = clean.split("。")[0];
  const conclusion =
    a.draft.suggestedLoadKg !== null && !clean.includes("停止")
      ? `建議 ${kg(a.draft.suggestedLoadKg)} kg`
      : first
        ? `${first}。`
        : "教練系統有新的調整建議";
  return (
    <div className="mt-3 border-t border-[var(--rule)] pt-2 text-xs">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex min-h-10 w-full items-center justify-between gap-2 py-1 text-left"
      >
        <span className="min-w-0 font-medium text-[var(--text-primary)]">{conclusion}</span>
        <span className="shrink-0 font-medium text-[var(--text-muted)]">{open ? "收起 ▴" : "原因 ▾"}</span>
      </button>
      {open && (
        <div className="space-y-1 pb-2 text-[var(--text-secondary)]">
          {a.draft.suggestedLoadKg !== null && (
            <p>
              建議重量 <b className="font-mono text-[var(--text-primary)]">{kg(a.draft.suggestedLoadKg)} kg</b>
            </p>
          )}
          <p>{clean}</p>
          {a.coachReply && <p>教練：{a.coachReply}</p>}
        </div>
      )}
    </div>
  );
}

/** 已上傳影片：預設收合為一行摘要。 */
function UploadedVideos({ videos }: { videos: RxVideos }) {
  const [open, setOpen] = useState(false);
  const summary =
    videos.here.length > 0
      ? `已上傳 ${videos.here.length} 支影片（教練會看）`
      : "上一次訓練影片已上傳（教練會看）";
  return (
    <div className="mt-3 border-t border-[var(--rule)] pt-2 text-xs text-[var(--text-muted)]">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex min-h-10 w-full items-center justify-between gap-2 py-1 text-left"
      >
        <span className="min-w-0 break-words">{summary}</span>
        <span className="shrink-0 font-medium text-[var(--text-secondary)]">{open ? "收起 ▴" : "展開 ▾"}</span>
      </button>
      {open && (
        <div className="space-y-1 pb-1 text-[var(--text-secondary)]">
          {videos.here.map((v) => (
            <p key={v.id} className="break-words">
              已上傳：{uploadedVideoLabel(v) || "這堂的影片"}
              {v.note ? `（${v.note}）` : ""}
            </p>
          ))}
          {videos.last && (
            <p className="break-words">上一次訓練影片已上傳：{uploadedVideoLabel(videos.last) || videos.last.label}</p>
          )}
          <p className="text-[11px] text-[var(--text-muted)]">教練會看；原檔在你的手機裡</p>
        </div>
      )}
    </div>
  );
}

/** 今天的訓練筆記（1px 細線＋簡短一行說明，輸入停止 2 秒自動儲存）。 */
function DayNote({ dayId, initial }: { dayId: string; initial: string }) {
  const [text, setText] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [state, setState] = useState<SaveState>({ kind: "idle" });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef({ text, saved });
  useEffect(() => {
    latest.current = { text, saved };
  });

  useEffect(() => {
    let rxId: string | null = null;
    try {
      rxId = sessionStorage.getItem("sl2_jump_rx");
      sessionStorage.removeItem("sl2_jump_rx");
    } catch {
      /* 無痕模式 */
    }
    if (!rxId) return;
    document.getElementById(`rx-${rxId}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, []);

  const doSave = useCallback(
    async (value: string) => {
      setState({ kind: "saving" });
      try {
        const r = await sendOrQueue({
          key: `day-note:${dayId}`,
          method: "PUT",
          url: "/api/student/day-note",
          body: { dayId, text: value },
        });
        if (latest.current.text !== value) return;
        setSaved(value);
        setState(r.queued ? { kind: "queued", count: 1 } : { kind: "saved", at: new Date() });
      } catch (e) {
        if (latest.current.text !== value) return;
        setState({ kind: "error", message: e instanceof ApiError ? e.message : "儲存失敗" });
      }
    },
    [dayId],
  );

  const onChange = (value: string) => {
    setText(value);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void doSave(value), 2000);
  };
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  useEffect(() => {
    const guard = (e: BeforeUnloadEvent) => {
      if (latest.current.text !== latest.current.saved) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, []);

  const dirty = text !== saved;
  return (
    <section className="pt-2">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">訓練筆記</h2>
        <span className="text-[11px] text-[var(--text-muted)]">停止輸入 2 秒自動儲存</span>
      </div>
      <textarea
        className={`${inputCls} mt-2.5 text-sm leading-relaxed`}
        rows={3}
        value={text}
        onChange={(e) => onChange(e.target.value)}
        placeholder="感覺、技術提醒都可寫，教練看得到。"
      />
      <div className="mt-2.5 flex items-center gap-3">
        <button
          type="button"
          onClick={() => void doSave(text)}
          disabled={!dirty || state.kind === "saving"}
          className="rb-touch-btn h-11 px-4 text-xs font-medium disabled:opacity-40"
        >
          儲存筆記
        </button>
        {dirty && state.kind !== "saving" && state.kind !== "error" ? (
          <span className="text-xs text-[var(--text-muted)]">有未儲存的變更…</span>
        ) : (
          <SaveStatus state={state} onRetry={() => void doSave(text)} />
        )}
      </div>
    </section>
  );
}
