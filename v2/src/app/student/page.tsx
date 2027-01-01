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
import { Btn, Card, ErrorList, inputCls, Skeleton } from "@/components/shell";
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
import { effortLabel, pastSetLabel, targetLabel } from "@/lib/effort";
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
import { backoffKg } from "@/lib/progression";
import { cancelRestPush, enableRestPush, scheduleRestPush, useRestPush } from "@/lib/push-client";
import { forgetSent, mergeSentSets, rememberSent, useSentSets, verifySentSets } from "@/lib/sent-sets";
import { missingSetNos } from "@/lib/set-insert";
import { buildSetPlan } from "@/lib/set-plan";
import { enqueueSet, flushPendingSets, isNetworkError, newClientId, usePendingSets } from "@/lib/set-queue";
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

  if (!data) return error ? <p className="py-10 text-center text-muted">{error}</p> : <Skeleton />;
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
      <div className="space-y-3 pb-6">
        <StudentNoPlanEmpty coachNote={data.coachNote} />
      </div>
    );
  }

  return (
    <div className="space-y-2.5 pb-6" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
      {/* 1. 精簡課表頁首 + 頂部常駐「完成課表」鈕 */}
      <TodayHeader
        data={data}
        isLogMode={isLogMode}
        onOpenComplete={() => openCompleteModal("complete")}
        onOpenEdit={() => openCompleteModal("edit")}
        onOpenShareCard={() => setShareCardDayId(day.id)}
      />

      {/* 2. 本週天數切換 + 內嵌整堂組數進度條 */}
      <WeekStripBar data={data} onPick={setDayId} />

      {/* 3. 單行狀態條（綠黃紅燈 + 比賽倒數 + 教練提醒，點一下展開完整資訊與本週預覽） */}
      <TodayContextStrip
        coachNote={data.coachNote}
        weekPlan={data.weekPlan ?? []}
        selectedDayId={day.id}
        date={data.date}
        onPickDay={setDayId}
      />

      {data.isCurrent && (data.openReason === "no-week" || data.openReason === "week-done") && (
        <p className="px-1 text-xs text-muted">
          {data.openReason === "no-week"
            ? "這週教練還沒排課，先顯示你最近的課。"
            : "這週的課都練完了，下週的課教練還沒排好。"}
        </p>
      )}
      {VIDEO_ENABLED && <VideoFeedbackCard />}

      {/* 4. 動作清單（依「日誌模式」切換 01 基準卡片版 或 08 高密度表格版） */}
      {!isLogMode && <ExerciseNav data={data} currentRxId={currentRxId} />}

      {isLogMode ? (
        <div className="space-y-2.5">
          {(data.prescriptions ?? []).map((rx, index) => {
            const working = (data.sets ?? []).filter((s) => s.prescriptionId === rx.id && s.isWorking);
            const isCurrent = rx.id === currentRxId || (currentRxId === null && index === 0);
            return (
              <LogModeExerciseCard
                key={`${rx.id}-${working.length}-${isCurrent}`}
                index={index}
                rx={rx}
                sets={(data.sets ?? []).filter((s) => s.prescriptionId === rx.id)}
                reminder={data.lastTime?.[rx.id] ?? null}
                substitution={(data.substitutions ?? []).find((x) => x.prescriptionId === rx.id) ?? null}
                coachStep={data.loadSteps?.[rx.id] ?? null}
                isCurrent={isCurrent}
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
        <div className="space-y-3">
          {(data.prescriptions ?? []).map((rx) => {
            const working = (data.sets ?? []).filter((s) => s.prescriptionId === rx.id && s.isWorking);
            const isDone = working.length >= rx.sets;
            const isCurrent = rx.id === currentRxId;
            return (
              <CollapsibleExercise key={`c-${rx.id}-${isDone}`} rx={rx} done={isDone} working={working} current={isCurrent}>
                <ExerciseCard
                  key={`${rx.id}-${working.length}`}
                  rx={rx}
                  sets={(data.sets ?? []).filter((s) => s.prescriptionId === rx.id)}
                  adjustments={(data.adjustments ?? []).filter((a) => a.prescriptionId === rx.id)}
                  videos={VIDEO_ENABLED ? (data.videos?.[rx.id] ?? { here: [], last: null }) : { here: [], last: null }}
                  reminder={data.lastTime?.[rx.id] ?? null}
                  substitution={(data.substitutions ?? []).find((x) => x.prescriptionId === rx.id) ?? null}
                  coachStep={data.loadSteps?.[rx.id] ?? null}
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

      <RestTimer rest={rest} onChange={setRest} />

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

/** 1. 精簡課表頂部列：週次標題 + 頂部常駐「完成課表」或「產生打卡圖」按鈕（對照 mockup 01）。 */
function TodayHeader({
  data,
  isLogMode,
  onOpenComplete,
  onOpenEdit,
  onOpenShareCard,
}: {
  data: DayData;
  isLogMode: boolean;
  onOpenComplete: () => void;
  onOpenEdit: () => void;
  onOpenShareCard: () => void;
}) {
  const day = data.day as Day;
  const status = data.status?.status ?? "todo";
  const confirmedDone = Boolean(day.completedAt);
  const isSkipped = Boolean(day.skipped) || status === "skipped";
  const isDoneDay = !isSkipped && (confirmedDone || status === "done");
  const cleanTitle = day.title && !/^D(AY)?\s*\d+$/i.test(day.title.trim()) ? `・${day.title}` : "";

  return (
    <div className="flex items-center justify-between gap-2 pt-0.5">
      <div className="min-w-0">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-muted">
          <span className="truncate">
            {data.cycle ? `${data.cycle.name}・W${data.cycle.weekNo} / ${data.cycle.weeks} 週` : "本週課表"}
            {!data.isCurrent ? "（非目前天）" : ""}
          </span>
          {isLogMode && (
            <Link
              href="/student/settings"
              className="shrink-0 rounded border border-brand/40 bg-brand-soft px-1.5 py-0.5 text-[10px] font-bold text-brand"
            >
              日誌模式
            </Link>
          )}
        </div>
        <h1 className="truncate text-lg font-extrabold leading-tight text-ink">
          D{data.dayNo}
          {cleanTitle}
        </h1>
      </div>

      {confirmedDone ? (
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenShareCard}
            className="inline-flex h-9 shrink-0 items-center gap-1 rounded-lg border border-brand/45 bg-brand-soft px-2.5 text-xs font-extrabold text-brand hover:bg-brand/20"
          >
            <span>產生打卡圖</span>
          </button>
          <button
            type="button"
            onClick={onOpenEdit}
            className="inline-flex h-9 shrink-0 items-center gap-1 rounded-lg border border-ok/45 bg-ok/15 px-2.5 text-xs font-extrabold text-ok"
          >
            <span>✓</span>
            <span>已完課</span>
          </button>
        </div>
      ) : isSkipped ? (
        <span className="inline-flex h-8 shrink-0 items-center rounded-lg border border-line bg-sub px-2.5 text-xs font-bold text-muted">
          這天沒練
        </span>
      ) : (
        <div className="flex shrink-0 items-center gap-1.5">
          {isDoneDay && (
            <button
              type="button"
              onClick={onOpenShareCard}
              className="inline-flex h-9 shrink-0 items-center gap-1 rounded-lg border border-brand/45 bg-brand-soft px-2.5 text-xs font-extrabold text-brand hover:bg-brand/20"
            >
              <span>產生打卡圖</span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenComplete}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-ok/45 bg-card px-3 text-xs font-extrabold text-ok hover:bg-ok/10"
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M20 6L9 17l-5-5" />
            </svg>
            <span>完成課表</span>
          </button>
        </div>
      )}
    </div>
  );
}

/** 2. 本週天數切換膠囊 + 內嵌整堂組數進度條（單行緊湊呈現）。 */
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
    <div className="space-y-1.5">
      <div className="flex min-w-0 items-center gap-1.5">
        {data.prevWeekDayId && (
          <button
            type="button"
            onClick={() => onPick(data.prevWeekDayId!)}
            aria-label="上一週"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-line bg-card text-xs font-bold text-muted hover:text-ink"
          >
            ‹
          </button>
        )}
        <div data-noswipe className="no-scrollbar flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
          {days.map((d) => {
            const active = d.id === data.day?.id;
            const mark = badgeOf(d);
            return (
              <button
                key={d.id}
                type="button"
                onClick={() => onPick(d.id)}
                aria-pressed={active}
                className={`inline-flex h-7 shrink-0 items-center gap-1 rounded-full border px-2.5 text-xs font-bold tabular-nums ${
                  active
                    ? "btn-primary border-transparent"
                    : mark === "待"
                      ? "border-brand/55 bg-brand-soft text-brand"
                      : "border-line bg-card text-muted hover:text-ink"
                }`}
              >
                <span>D{d.dayNo}</span>
                {mark && (
                  <span className={active ? "opacity-90" : mark === "✓" ? "text-ok" : "text-brand"}>{mark}</span>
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
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-line bg-card text-xs font-bold text-muted hover:text-ink"
          >
            ›
          </button>
        )}
      </div>

      {segs.length > 0 && (
        <div className="flex items-center gap-2">
          <span className="shrink-0 whitespace-nowrap text-[11px] text-muted">本堂進度</span>
          <div className="flex h-1.5 min-w-0 flex-1 gap-[2px]" aria-label={`已完成 ${doneN} / ${segs.length} 組`}>
            {segs.map((x, i) => (
              <span
                key={i}
                className={`flex-1 rounded-full ${
                  x === "done" ? "bg-ok" : x === "next" ? "bg-brand" : "bg-sub"
                }`}
              />
            ))}
          </div>
          <span className="shrink-0 whitespace-nowrap text-[11px] font-extrabold tabular-nums text-ink">
            {doneN} / {segs.length} 組
          </span>
        </div>
      )}

      {pendingConfirmDay && (
        <button
          type="button"
          onClick={() => onPick(pendingConfirmDay.id)}
          className="flex w-full items-center justify-between rounded-lg border border-brand/40 bg-brand-soft px-3 py-1.5 text-left text-xs font-bold text-brand"
        >
          <span>D{pendingConfirmDay.dayNo} 組數已記完，還差按「完成課表」填單次 RPE</span>
          <span className="shrink-0">前往 →</span>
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
      className="fixed inset-0 z-40 flex items-end justify-center bg-black/70 p-3 backdrop-blur-[2px] sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="completed-share-title"
    >
      <div className="pop-in w-full max-w-md rounded-2xl border border-brand/45 bg-card p-4 shadow-2xl">
        <div className="flex items-center gap-3">
          <span
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-ok/15 text-xl font-extrabold text-ok"
            aria-hidden="true"
          >
            ✓
          </span>
          <div className="min-w-0">
            <p className="rb-kicker">WORKOUT COMPLETE</p>
            <h2 id="completed-share-title" className="text-lg font-extrabold leading-tight">
              {label ? `${label} ` : ""}課表已完成
            </h2>
          </div>
        </div>
        <p className="mt-2.5 text-xs leading-relaxed text-muted">
          要把今天的訓練噸位、時間與表現做成 9:16 打卡分享圖或透明貼紙發到限動嗎？之後隨時也能從已完成訓練日再打開。
        </p>
        <div className="mt-4 flex gap-2">
          <Btn type="button" variant="ghost" onClick={onContinue} className="min-h-11 px-4 text-sm">
            稍後再說
          </Btn>
          <Btn type="button" onClick={onGenerate} className="min-h-11 flex-1 text-base font-extrabold">
            產生打卡圖
          </Btn>
        </div>
      </div>
    </div>
  );
}

/** 最後一組記完時從底部彈出：引導學員按「完成課表」填寫單次 RPE 與時長。 */
function AllDoneBar({ onHide, onOpenComplete }: { onHide: () => void; onOpenComplete: () => void }) {
  return (
    <div
      className="pop-in fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-30 mx-auto max-w-md rounded-2xl border border-brand/50 bg-card p-3.5 shadow-xl"
      role="status"
    >
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-ok/15 text-lg font-extrabold text-ok" aria-hidden="true">
          ✓
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-extrabold">今天的組數全部記錄完成</p>
          <p className="text-xs text-muted">請按「完成課表」填寫單次 RPE 與時長，正式完成今天訓練。</p>
        </div>
      </div>
      <div className="mt-3 flex gap-2">
        <Btn onClick={onOpenComplete} className="min-h-11 flex-1 py-2 text-base font-extrabold">
          完成課表
        </Btn>
        <Btn variant="ghost" onClick={onHide} className="min-h-11 py-2">
          還要加練
        </Btn>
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

/** 記完一組後自動開始。浮在底部導覽列上面。 */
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
      <div className="fixed inset-x-0 bottom-[calc(4.1rem+env(safe-area-inset-bottom))] z-20 mx-auto max-w-2xl px-3">
        <div className="flex items-center justify-between gap-2 rounded-xl border border-line bg-card px-3 py-2 shadow-lg">
          <span className="flex items-center gap-2 text-sm">
            <span className="h-2 w-2 rounded-full bg-ok" aria-hidden="true" />
            <span className="font-extrabold tabular-nums">休息 {mmss(used)}</span>
            <span className="text-xs text-muted">主項記錄用，不限時</span>
          </span>
          <button type="button" onClick={() => onChange(null)} className="min-h-8 px-2 text-xs font-bold text-muted hover:text-brand">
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
    <div className="fixed inset-x-0 bottom-[calc(4.1rem+env(safe-area-inset-bottom))] z-20 mx-auto max-w-2xl px-3">
      <div className={`rounded-xl border px-3 py-2 shadow-lg ${finished ? "border-warn bg-warn/15" : "border-line bg-card"}`}>
        <div className="flex items-center justify-between gap-2">
          <span className={`text-base font-extrabold tabular-nums ${finished ? "text-warn" : "text-brand"}`}>
            {finished
              ? `休息結束，開始下一組${over >= 10 ? `（已超過 ${mmss(over)}）` : ""}`
              : `輔助項休息 ${mmss(left)}`}
          </span>
          <span className="flex gap-1 text-xs">
            {!finished && (
              <button type="button" onClick={() => onChange({ ...rest, end: e + 30000 })} className="min-h-8 px-2 font-bold text-muted hover:text-brand">
                ＋30 秒
              </button>
            )}
            <button type="button" onClick={() => onChange(null)} className="min-h-8 px-2 font-bold text-muted hover:text-brand">
              關閉
            </button>
          </span>
        </div>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {REST_PRESETS.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => restart(p)}
              className="min-h-8 rounded-full border border-line bg-bg px-2.5 text-xs font-bold tabular-nums text-muted hover:border-brand hover:text-brand"
            >
              {mmss(p)}
            </button>
          ))}
        </div>
        {pushOn === false && !finished && (
          <button
            type="button"
            className="mt-1 text-xs font-semibold text-brand underline"
            onClick={async () => setPushMsg((await enableRestPush()) || "✓ 已開啟，螢幕關掉也會提醒")}
          >
            螢幕關掉也提醒我
          </button>
        )}
        {pushMsg && <p className="mt-1 text-xs text-muted">{pushMsg}</p>}
      </div>
    </div>
  );
}

/** 做完的動作縮成精簡一行（點一下可展開）。 */
function CollapsibleExercise({
  rx,
  done,
  working,
  current,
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
        className="surface flex w-full items-center justify-between gap-2 rounded-xl border border-line px-3.5 py-2.5 text-left text-sm opacity-80"
      >
        <span className="min-w-0 break-words font-bold">
          <span className="mr-1.5 text-ok">✓</span>
          {rx.exercise}
          <span className="ml-2 text-xs font-normal text-muted">
            {rx.sets}×{rx.reps}
          </span>
        </span>
        <span className="shrink-0 text-xs font-semibold tabular-nums text-muted">
          {top && top.loadKg > 0 ? `${kg(top.loadKg)} kg・` : ""}
          {working.length} 組 ▾
        </span>
      </button>
    );
  }
  return (
    <div id={`rx-${rx.id}`} className={current ? "rounded-2xl ring-1 ring-brand/55" : ""}>
      {done && (
        <button type="button" className="mb-1 w-full text-right text-xs font-semibold text-muted" onClick={() => setOpen(false)}>
          收起已完成動作 ▴
        </button>
      )}
      {children}
    </div>
  );
}

/** 本日課表結算區塊（頁面底部備用入口與跳過功能）。 */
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
    <Card id="day-status" className={!confirmedDone && !isSkipped && !isHistoricalLoggedOnly ? "border-brand/35" : ""}>
      <h2 className="text-sm font-extrabold">本日課表結算</h2>
      {confirmedDone ? (
        <div className="mt-2 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-bold text-ok">✓ 已完成課表</p>
            <p className="font-mono text-xs text-muted">
              單次 RPE {day.sessionRpe === 0 ? "<4" : (day.sessionRpe ?? "未記錄")}
              {day.sessionMinutes ? `・${day.sessionMinutes} 分鐘` : ""}
            </p>
          </div>
          <Btn type="button" onClick={onOpenShareCard} className="min-h-11 w-full text-sm font-extrabold">
            產生打卡圖
          </Btn>
          <div className="flex gap-2">
            <Btn variant="ghost" onClick={onOpenEdit} disabled={busy} className="min-h-10 flex-1 text-sm">
              修改課後紀錄
            </Btn>
            <Btn variant="ghost" onClick={() => void act("reopen")} disabled={busy} className="min-h-10 text-sm">
              取消完成
            </Btn>
          </div>
        </div>
      ) : isSkipped ? (
        <div className="mt-2 flex items-center justify-between">
          <p className="text-sm text-muted">這天沒練</p>
          <Btn variant="ghost" onClick={() => void act("reopen")} disabled={busy} className="min-h-10 text-sm">
            取消標記
          </Btn>
        </div>
      ) : isHistoricalLoggedOnly ? (
        <div className="mt-2 space-y-2">
          <p className="text-xs text-muted">
            ✓ 歷史課表組數已完整記錄；可產生打卡圖，或按下方補填單次 RPE 與訓練時長。
          </p>
          <div className="flex gap-2">
            <Btn type="button" onClick={onOpenShareCard} className="min-h-11 flex-1 text-sm font-extrabold">
              產生打卡圖
            </Btn>
            <Btn variant="ghost" onClick={onOpenComplete} disabled={busy} className="min-h-11 text-sm font-bold">
              補填紀錄
            </Btn>
          </div>
        </div>
      ) : (
        <>
          <p className="mt-1 text-xs text-muted">
            {status === "done"
              ? "組數已全部記錄！請按「完成課表」填寫單次 RPE 與時長，正式完成這一天並計入週報觸發。"
              : "練完請按「完成課表」填寫單次 RPE 與時長；今天沒辦法練請按「這天沒練」。"}
          </p>
          <div className="mt-2.5 flex gap-2">
            <Btn onClick={onOpenComplete} disabled={busy} className="min-h-11 flex-1 text-sm font-extrabold">
              完成課表
            </Btn>
            <Btn variant="ghost" onClick={() => void act("skip")} disabled={busy} className="min-h-11 flex-1 text-sm">
              這天沒練
            </Btn>
          </div>
        </>
      )}
      {(note || queuedNotice) && (
        <p className="mt-2 text-xs font-bold text-ok" role="status">
          {note || queuedNotice}
        </p>
      )}
      <ErrorList message={error} />
    </Card>
  );
}

/**
 * 預設 01 基準動作卡（對照 mockup 01-student-today.html + 融入 08 原地快速改錯組）：
 * - 移除每組下方 44px 全寬「✏️ 修改」按鈕；已記錄組改為精簡單行，點擊該列立即原地修改；
 * - 級距選擇改為右上單一 popover 膠囊（±2.5 kg ▾）；
 * - 緊湊深色 RPE 選擇器完整保留「0 (<4) + 4 至 10（級距 0.5）」。
 */
function ExerciseCard({
  rx,
  sets,
  adjustments,
  videos,
  reminder,
  substitution,
  coachStep,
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

  const isTop = rx.scheme === "topset" && rx.isMain;
  const workingSoFar = visibleSets.filter((s) => s.isWorking);
  const targetRpeFor = (x: SetLog) => (isTop && workingSoFar[0]?.id !== x.id ? rx.backoffRpe ?? rx.targetRpe : rx.targetRpe);
  const topKgLogged = workingSoFar[0]?.loadKg;
  const backoffSuggest = isTop && rx.backoffPct ? backoffKg(topKgLogged ?? rx.plannedKg, rx.backoffPct, coachStep ?? undefined) : null;
  const isTopNext = isTop && workingSoFar.length === 0;
  const rpeDefault = isTop && !isTopNext ? String(rx.backoffRpe ?? rx.targetRpe) : String(last?.rpe ?? rx.targetRpe);
  const startKg = isTop
    ? isTopNext
      ? (lastPast?.loadKg ?? (hasRange ? rx.plannedKg : null))
      : backoffSuggest
    : last?.loadKg ?? lastPast?.loadKg ?? (hasRange ? rx.plannedKg : null);

  const [load, setLoad] = useState(startKg === null ? "" : String(startKg));
  const [reps, setReps] = useState(String(isTop && isTopNext ? rx.topSetReps ?? rx.reps : isTop ? rx.reps : last?.reps ?? rx.reps));
  const [rpe, setRpe] = useState(rpeDefault);
  const [rpePicked, setRpePicked] = useState(false);
  const pickRpe = (v: string) => {
    setRpe(v);
    setRpePicked(true);
  };
  const [rir, setRir] = useState(String(last?.rir ?? rx.targetRir ?? 2));
  const [mrs, setMrs] = useState<boolean>(last?.mrs ?? true);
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

  const pending = usePendingSets().filter((p) => p.body.prescriptionId === rx.id);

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
  const need = rx.sets;
  const unlimited = rx.volumeMode === "unlimited";
  const [optimistic, setOptimistic] = useState(0);
  const nextSetNum = done + optimistic + pending.filter((x) => x.body.isWorking !== false).length + 1;

  // 上週同組快填按鈕（緊湊嵌入副標題右側）
  const lastWeekMatch = lastWorking[done + optimistic + pending.filter((x) => x.body.isWorking !== false).length] ?? lastWorking[lastWorking.length - 1];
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
    <Card className={`border-l-[3px] p-3 ${rx.isMain ? "border-l-brand" : "border-l-line"}`}>
      {pr && <PrCelebrate pr={pr} onClose={() => setPr(null)} />}
      {techOpen && techLift && <TechniqueSheet lift={techLift} onClose={() => setTechOpen(false)} />}

      {/* 動作標題與組數進度 */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <h2 className="truncate text-[17px] font-extrabold leading-tight text-ink">{subName || rx.exercise}</h2>
          {rx.isMain && (
            <span className="rounded-full border border-line bg-sub px-2 py-0.5 text-[10px] font-bold text-muted">
              主項
            </span>
          )}
          {techLift && !subName && (
            <button
              type="button"
              onClick={() => setTechOpen(true)}
              className="rounded-full border border-line px-2 py-0.5 text-[10px] font-bold text-muted hover:border-brand hover:text-brand"
            >
              口令
            </button>
          )}
        </div>
        {unlimited ? (
          <span className="shrink-0 text-xs font-extrabold tabular-nums text-muted">
            已做 {done} 組（至少 {need}）
          </span>
        ) : (
          <span className={`shrink-0 text-xs font-extrabold tabular-nums ${done >= need ? "text-ok" : "text-ink"}`}>
            {done} / {need} 組
          </span>
        )}
      </div>

      {/* 處方摘要 + 一鍵照上週（窄螢幕自動換行，完整顯示目標 RPE 與重量區間） */}
      <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 text-xs tabular-nums">
        <p className="min-w-0 break-words leading-snug text-muted">
          {isTop
            ? `Top ${rx.topSetReps ?? rx.reps} 下＋回拉 ${rx.sets - 1}×${rx.reps} (${rx.backoffPct ?? 85}%)・`
            : `${rx.sets}×${rx.reps}・`}
          <span className="font-semibold text-ink">
            {targetLabel(effort, rx.targetRpe, rx.targetRir)}
            {isTop && effort === "rpe" && rx.backoffRpe !== undefined && rx.backoffRpe !== rx.targetRpe
              ? `／回拉 RPE ${rx.backoffRpe}`
              : ""}
          </span>
          {hasRange ? `・${kg(rx.loadMinKg)} 至 ${kg(rx.loadMaxKg)} kg` : ""}
        </p>
        {lastWeekMatch && working && (
          <button
            type="button"
            onClick={applyLastWeek}
            disabled={sameAsLastWeek}
            className="ml-auto shrink-0 whitespace-nowrap text-[11px] font-bold text-brand hover:underline disabled:text-muted disabled:no-underline"
          >
            {sameAsLastWeek ? `已帶入上週 ${kg(lastWeekMatch.loadKg)}` : `照上週 ${kg(lastWeekMatch.loadKg)}`}
          </button>
        )}
      </div>

      {/* 次要動作工具列（僅在有需要時顯示或點開，不壓迫首屏高度） */}
      {subName && <p className="mt-1 text-[11px] text-brand">替代動作（原課表：{rx.exercise}）</p>}
      {rx.note && <p className="mt-1 break-words text-xs leading-snug text-muted">提醒：{rx.note}</p>}
      {videos.tip && <CoachTip tip={videos.tip} />}

      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
        <button
          type="button"
          onClick={() => setPlanOpen((v) => !v)}
          className="font-semibold text-muted hover:text-ink"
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
            className="font-semibold text-muted hover:text-brand"
          >
            {subName ? "改替代動作" : "換替代動作"}
          </button>
        )}
        {subName && !subEditing && (
          <button type="button" onClick={clearSubstitute} disabled={busy} className="font-semibold text-muted hover:text-brand">
            改回原動作
          </button>
        )}
        {visibleSets.length > 0 && !insertOpen && (
          <button
            type="button"
            onClick={() => openInsert(missingNos[0])}
            className="ml-auto font-semibold text-muted hover:text-brand"
          >
            ＋ 補登漏記組
          </button>
        )}
      </div>

      {planOpen && (
        <div className="mt-1.5 space-y-1.5">
          {rx.warmup && <p className="rounded-lg border border-line bg-bg px-2.5 py-1.5 text-xs text-muted">熱身：{rx.warmup}</p>}
          <SetPlanList rows={buildSetPlan(rx, visibleSets, coachStep)} />
          {rx.isMain && !subName && effort === "rpe" && <DailyMax prescriptionId={rx.id} version={sets.length} />}
        </div>
      )}

      {subEditing && (
        <div className="mt-2 flex gap-2">
          <input
            className={inputCls + " flex-1 py-1.5 text-sm"}
            placeholder="例如：啞鈴深蹲"
            value={subDraft}
            onChange={(e) => setSubDraft(e.target.value)}
          />
          <button
            type="button"
            onClick={saveSubstitute}
            disabled={busy}
            className="btn-primary rounded-lg px-3 text-xs font-extrabold disabled:opacity-50"
          >
            儲存
          </button>
          <button
            type="button"
            onClick={() => setSubEditing(false)}
            className="rounded-lg border border-line bg-bg px-3 text-xs font-bold text-ink"
          >
            取消
          </button>
        </div>
      )}

      {missingNos.length > 0 && !insertOpen && (
        <button
          type="button"
          onClick={() => openInsert(missingNos[0])}
          className="mt-2 flex min-h-10 w-full items-center justify-between gap-2 rounded-lg border border-warn/45 bg-warn/15 px-3 py-1.5 text-left text-xs font-bold text-warn"
        >
          <span>第 {missingNos.join("、")} 組不見了？</span>
          <span className="shrink-0 text-brand">點此補登</span>
        </button>
      )}

      {/* 已記錄組數（精簡單行，點擊該列立即原地修改，徹底移除 44px 全寬修改鈕） */}
      {(visibleSets.length > 0 || pending.length > 0) && (
        <ol className="mt-2 space-y-1">
          {visibleSets.map((s) => {
            const badgeNo = s.isWorking ? ++workingDisp : "熱";
            if (editingId === s.id) {
              return (
                <li key={s.id}>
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
              <li key={s.id} className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setEditingId(s.id)}
                  aria-label={`修改第 ${s.setNo} 組`}
                  className="flex min-h-9 flex-1 items-center gap-2 rounded-lg border border-line/85 bg-bg px-2.5 py-1 text-left text-[13px] transition hover:border-brand/50"
                >
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-[11px] font-extrabold tabular-nums ${
                      s.isWorking ? "bg-ok/15 text-ok" : "bg-sub text-muted"
                    }`}
                  >
                    {badgeNo}
                  </span>
                  <span className="font-extrabold tabular-nums text-ink">
                    {kg(s.loadKg)} kg × {s.reps}
                  </span>
                  <span className="font-semibold tabular-nums text-muted">
                    {effort === "rpe" ? `@${s.rpe}` : effortLabel(effort, s)}
                  </span>
                  {!s.isWorking && <span className="text-[11px] text-muted">熱身組</span>}
                  {s.isTest && <span className="text-[11px] font-bold text-brand">測試</span>}
                  {s.substitute && <span className="truncate text-[11px] text-brand">替代：{s.substitute}</span>}
                  {hasRange && s.isWorking && <ZoneTag kg={s.loadKg} min={rx.loadMinKg} max={rx.loadMaxKg} />}
                  {s.isWorking && effort !== "mrs" && <RpeOverTag rpe={s.rpe} target={targetRpeFor(s)} />}
                  <span className="ml-auto shrink-0 text-muted" aria-hidden="true">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
                    </svg>
                  </span>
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
            <li key={p.clientId} className="flex min-h-8 items-center justify-between rounded-lg border border-warn/35 bg-warn/10 px-2.5 text-xs text-muted">
              <span className="tabular-nums">
                {kg(p.body.loadKg)} kg × {p.body.reps}
              </span>
              <span className="font-bold text-warn">待上傳（已存手機）</span>
            </li>
          ))}
        </ol>
      )}

      {insertOpen && (
        <div className="mt-2">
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
          className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-warn/50 bg-warn/15 px-3 py-2 text-xs font-bold text-warn"
          role="alert"
        >
          <span>已刪除第 {pendingDelete.setNo} 組</span>
          <button
            type="button"
            onClick={undoDelete}
            className="btn-primary min-h-9 shrink-0 rounded-lg px-3.5 text-xs font-extrabold"
          >
            復原 ({pendingDelete.left} 秒)
          </button>
        </div>
      )}

      {/* 當前輸入組區塊（高辨識層級 surface-2，一屏內直接操作重量、次數、RPE 與送出） */}
      <div className="mt-2.5 space-y-2 rounded-xl border border-line bg-sub p-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <span aria-hidden="true" className="h-2 w-2 rounded-full bg-brand" />
            <span className="text-xs font-extrabold text-ink">
              {working ? `第 ${nextSetNum} 組輸入` : "熱身組輸入"}
            </span>
          </div>
          <div className="flex items-center gap-1 rounded-full bg-bg p-0.5 text-[11px]" role="group" aria-label="這一組是正式組還是熱身組">
            {([[true, "正式組"], [false, "熱身"]] as const).map(([v, label]) => (
              <button
                key={label}
                type="button"
                onClick={() => setWorking(v)}
                aria-pressed={working === v}
                className={`rounded-full px-2.5 py-0.5 font-bold transition ${
                  working === v ? "bg-sub text-ink shadow-sm" : "text-muted"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* 重量（含單一級距 popover 膠囊）與次數步進器 */}
        <div className="grid grid-cols-[1.2fr_1fr] gap-2">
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
            hint={`目標 ${isTop && isTopNext ? rx.topSetReps ?? rx.reps : rx.reps}`}
            value={reps}
            onChange={setReps}
            step={1}
            error={repsError}
          />
        </div>

        {/* 緊湊深色高對比 RPE / RIR / MRS 選擇器 */}
        {effort === "rpe" && (
          <ChipPicker
            label="RPE 體感"
            options={RPE_OPTIONS}
            value={rpe}
            onChange={pickRpe}
            cols={7}
            target={isTop && !isTopNext ? rx.backoffRpe ?? rx.targetRpe : rx.targetRpe}
            targetDefinition={rpeDefinition(isTop && !isTopNext ? rx.backoffRpe ?? rx.targetRpe : rx.targetRpe)}
            definition={(o) => rpeDefinition(Number(o))}
            error={effortError}
          />
        )}
        {effort === "rir" && (
          <ChipPicker label="RIR（還能做幾下）" options={RIR_OPTIONS} value={rir} onChange={setRir} cols={6} error={effortError} />
        )}
        {effort === "mrs" && (
          <div className="space-y-1">
            <p className="text-[11px] text-muted">有做到技術力竭嗎？</p>
            <div className="grid grid-cols-2 gap-2">
              {([[true, "到了"], [false, "沒到"]] as const).map(([v, l]) => (
                <button
                  key={l}
                  type="button"
                  onClick={() => setMrs(v)}
                  aria-pressed={mrs === v}
                  className={`h-9 rounded-lg border text-xs font-bold ${
                    mrs === v ? "btn-primary border-transparent" : "border-line bg-bg text-ink"
                  }`}
                >
                  {l}
                </button>
              ))}
            </div>
            <p className="text-[11px] leading-4 text-muted">{MRS_EXPLAIN}</p>
          </div>
        )}

        {hasRange && load.trim() !== "" && Number(load) > 0 && (
          <RangeMeter kg={Number(load)} min={rx.loadMinKg} max={rx.loadMaxKg} />
        )}

        {/* 底部操作列：次要「同上一組」+ 唯一主色橘色 CTA「記錄第 N 組」 */}
        <div className="flex gap-2 pt-0.5">
          {videos.canUpload && <VideoCapture variant="icon" target={captureTarget} onDone={reload} />}
          {(visibleSets.length > 0 || (load && reps)) && (
            <button
              type="button"
              onClick={quickAdd}
              disabled={busy}
              className="min-h-11 shrink-0 rounded-xl border border-line bg-card px-3 text-xs font-extrabold text-ink hover:border-brand/50 disabled:opacity-45"
              title={last ? `同上一組：${pastSetLabel(effort, last)}` : "沿用目前數值直接記錄"}
            >
              {isTop && done >= 1 ? "加回拉" : "同上一組"}
            </button>
          )}
          <Btn onClick={add} disabled={busy || !canRecord} className="min-h-11 flex-1 px-4 text-base font-extrabold">
            {busy
              ? optimistic > 0
                ? "✓ 已記錄"
                : "儲存中…"
              : working
                ? `記錄第 ${nextSetNum} 組`
                : "記錄熱身組"}
          </Btn>
        </div>
      </div>

      {askVideo && videos.canUpload && (
        <VideoCapture variant="prompt" target={captureTarget} onDone={reload} onSkip={() => setVideoPrompt(rx.id, "skip")} />
      )}
      {error && (
        <div className="mt-2">
          <ErrorList message={error} />
        </div>
      )}

      {adjustments.length > 0 && <SuggestionLine a={adjustments[adjustments.length - 1]} />}
      {VIDEO_ENABLED && (videos.last || videos.here.length > 0) && <UploadedVideos videos={videos} />}
    </Card>
  );
}

/** 精簡動作切換列（固定於頂欄下方 rb-sticky-below-top，不遮擋、不裁切）。 */
function ExerciseNav({ data, currentRxId }: { data: DayData; currentRxId: string | null }) {
  const rxs = data.prescriptions ?? [];
  if (rxs.length === 0) return null;
  return (
    <div className="sticky rb-sticky-below-top z-10 -mx-1 rounded-xl border border-line bg-bg/95 p-1.5 backdrop-blur">
      <div
        data-noswipe
        className={`no-scrollbar flex gap-1.5 overflow-x-auto ${rxs.length <= 3 ? "grid" : ""}`}
        style={rxs.length <= 3 ? { gridTemplateColumns: `repeat(${rxs.length}, minmax(0, 1fr))` } : undefined}
        role="navigation"
        aria-label="動作導覽"
      >
        {rxs.map((rx, i) => {
          const d = (data.sets ?? []).filter((s) => s.prescriptionId === rx.id && s.isWorking).length;
          const isDone = d >= rx.sets;
          const isCurrent = rx.id === currentRxId;
          return (
            <button
              key={rx.id}
              type="button"
              aria-current={isCurrent ? "true" : undefined}
              onClick={() => document.getElementById(`rx-${rx.id}`)?.scrollIntoView({ behavior: "smooth", block: "start" })}
              className={`min-h-10 shrink-0 rounded-lg border px-2 py-1 text-left transition ${
                isCurrent ? "border-brand/55 bg-sub" : "border-line bg-card"
              } ${isDone ? "opacity-65" : ""}`}
            >
              <span className={`block truncate text-xs font-bold ${isCurrent ? "text-ink" : "text-ink/85"}`}>
                {isDone ? "✓ " : `${i + 1}. `}
                {rx.exercise}
              </span>
              <span className={`block text-[10.5px] tabular-nums ${isCurrent ? "font-bold text-brand" : "text-muted"}`}>
                {Math.min(d, rx.sets)}/{rx.sets} 組{isCurrent ? "・進行中" : isDone ? "・完成" : ""}
              </span>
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
    <div className="mt-2.5 rounded-lg border border-line bg-bg text-xs">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex min-h-10 w-full items-center justify-between gap-2 px-3 py-1.5 text-left"
      >
        <span className="min-w-0">
          <b className="text-ink">{conclusion}</b>
        </span>
        <span className="shrink-0 font-bold text-brand">{open ? "收起 ▴" : "原因 ▾"}</span>
      </button>
      {open && (
        <div className="space-y-1 border-t border-line px-3 py-2 text-muted">
          {a.draft.suggestedLoadKg !== null && (
            <p>
              建議重量 <b className="text-ink">{kg(a.draft.suggestedLoadKg)} kg</b>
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
    <div className="mt-2.5 border-t border-line pt-2 text-xs text-muted">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex min-h-9 w-full items-center justify-between gap-2 rounded-lg px-1 py-1 text-left"
      >
        <span className="min-w-0 break-words">{summary}</span>
        <span className="shrink-0 font-semibold text-brand">{open ? "收起 ▴" : "展開 ▾"}</span>
      </button>
      {open && (
        <div className="space-y-1 px-1 pb-1">
          {videos.here.map((v) => (
            <p key={v.id} className="break-words">
              已上傳：{uploadedVideoLabel(v) || "這堂的影片"}
              {v.note ? `（${v.note}）` : ""}
            </p>
          ))}
          {videos.last && (
            <p className="break-words">上一次訓練影片已上傳：{uploadedVideoLabel(videos.last) || videos.last.label}</p>
          )}
          <p className="text-[11px]">教練會看；原檔在你的手機裡</p>
        </div>
      )}
    </div>
  );
}

/** 今天的訓練筆記：輸入停止 2 秒自動儲存。 */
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
    <Card className="p-3">
      <h2 className="text-sm font-extrabold">今天的訓練筆記</h2>
      <p className="mt-0.5 text-xs text-muted">感覺、哪裡不順、技術提醒都可以寫，教練看得到。輸入停止 2 秒自動儲存。</p>
      <textarea
        className={`${inputCls} mt-2`}
        rows={3}
        value={text}
        onChange={(e) => onChange(e.target.value)}
        placeholder="例如：蹲舉第三組底部有點晃，膝蓋沒有不舒服。"
      />
      <div className="mt-2 flex items-center gap-3">
        <Btn onClick={() => void doSave(text)} disabled={!dirty || state.kind === "saving"} className="min-h-10 text-sm">
          儲存筆記
        </Btn>
        {dirty && state.kind !== "saving" && state.kind !== "error" ? (
          <span className="text-xs text-muted">有未儲存的變更…</span>
        ) : (
          <SaveStatus state={state} onRetry={() => void doSave(text)} />
        )}
      </div>
    </Card>
  );
}
