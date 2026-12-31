"use client";

import { ReadinessLightCard } from "@/components/readiness-light";
import { ReadinessStatusCard } from "@/components/readiness-status";
import { PrCelebrate } from "@/components/pr-celebrate";
import type { PrEvent } from "@/lib/pr";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Btn, Card, ErrorList, Field, inputCls, Skeleton } from "@/components/shell";
import { VideoCapture } from "@/components/video-capture";
import { EDGE_PX } from "@/components/student-drawer";
import { TechniqueSheet } from "@/components/technique-view";
import { techLiftFor } from "@/lib/technique";
import { CoachTip, VideoFeedbackCard } from "@/components/video-feedback";
import type { FeedbackItem } from "@/lib/video-review";
import { DailyMax } from "@/components/daily-max";
import { DaySummaryOverlay, type DayCompletionInitial } from "@/components/day-summary";
import { ReviewWeek } from "@/components/review-week";
import { todayTaipei, weekStart } from "@/lib/dates";
import { PainReportCard } from "@/components/pain-panel";
import { rangePosition, type Zone } from "@/lib/range-position";
import { api, ApiError, kg, useRemote } from "@/lib/client";
import { CompetitionBanner } from "@/components/competitions-panel";
import { effortLabel, pastSetLabel, targetLabel } from "@/lib/effort";
import { enqueueSet, flushPendingSets, isNetworkError, newClientId, usePendingSets } from "@/lib/set-queue";
import { forgetSent, mergeSentSets, rememberSent, useSentSets, verifySentSets } from "@/lib/sent-sets";
import { backoffKg } from "@/lib/progression";
import { haptic } from "@/lib/haptics";
import { RPE_DEFINITIONS, RPE_LEVELS } from "@/lib/rpe-definitions";
import {
  DEFAULT_WEIGHT_STEP, MRS_EXPLAIN, RPE_SCALE_VALUES, WEIGHT_STEPS, rpeDefinition, stepLoad,
  validateLoadKg, validateReps, validateRir, validateRpe,
  type WeightStep,
} from "@/lib/input-validation";
import { SaveStatus, type SaveState } from "@/components/save-status";
import { sendOrQueue } from "@/lib/outbox";
import { cancelRestPush, enableRestPush, scheduleRestPush, useRestPush } from "@/lib/push-client";
import { missingSetNos } from "@/lib/set-insert";
import { buildSetPlan } from "@/lib/set-plan";
import { SetPlanList } from "@/components/set-plan-list";
import type { Reminder, ReviewDay } from "@/lib/last-time";
import { uploadedVideoLabel } from "@/lib/uploaded-video-label";
import { VIDEO_ENABLED } from "@/lib/features";
import type { Adjustment, Day, Effort, Prescription, SetLog } from "@/lib/types";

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
  weekDays?: { id: string; date?: string; dayNo: number; title: string; completedAt?: string | null; skipped?: boolean; status: DayStatus; doneOn: string | null }[];
  prevWeekDayId?: string | null;
  nextWeekDayId?: string | null;
  videos?: Record<string, RxVideos>;
  lastTime?: Record<string, Reminder | null>;
  weekPlan?: WeekPlanDay[];
  substitutions?: { id: string; prescriptionId: string; exercise: string }[];
  /** 教練設的重量級距（每個動作）；null 表示教練沒設 */
  loadSteps?: Record<string, number> | null;
}

interface VideoRef { id: string; label: string; note: string; topSet?: boolean; exercise?: string; setNo?: number | null; createdAt?: string; size?: number }
interface RxVideos { here: VideoRef[]; last: VideoRef | null; canUpload?: boolean; tip?: FeedbackItem | null }

const getVideoPrompt = (id: string) => { try { return sessionStorage.getItem(`sl2_vprompt:${id}`); } catch { return null; } };

const STATUS_MARK: Record<DayStatus, string> = { done: "✓", skipped: "－", todo: "" };

interface WeekPlanItem {
  exercise: string; isMain: boolean; sets: number; reps: number; effort: Effort; targetRpe: number; targetRir: number | null;
  scheme: string; topSetReps: number | null; backoffPct: number | null; loadMinKg: number; loadMaxKg: number;
}
interface WeekPlanDay { id: string; dayNo: number; title: string; completedAt?: string | null; skipped?: boolean; status: DayStatus; doneOn: string | null; items: WeekPlanItem[] }

/** 學員按過「開始訓練」的天（記在這支手機）；已經有記錄或已完成／沒練的天也算開始了。 */
const startedKey = (dayId: string) => `sl2_started:${dayId}`;
function wasStarted(dayId: string): boolean { try { return localStorage.getItem(startedKey(dayId)) === "1"; } catch { return false; } }
function markStarted(dayId: string) { try { localStorage.setItem(startedKey(dayId), "1"); } catch { /* 手機不給存就只在這次有效 */ } }

export default function StudentToday() {
  const [dayId, setDayId] = useState<string | null>(null);
  const { data: serverData, error, reload } = useRemote(
    () => api<DayData>(`/api/student/day${dayId ? `?dayId=${dayId}` : ""}`),
    dayId ?? "current",
  );
  // 伺服器回覆存好了、但這次讀到的資料裡還沒有的組（伺服器慢或被別的寫入蓋掉），照樣顯示，不會忽隱忽現
  const sent = useSentSets();
  const data = useMemo(() => {
    if (!serverData?.day) return serverData;
    const sets = mergeSentSets(serverData.sets, sent, (serverData.prescriptions ?? []).map((p) => p.id));
    return sets === serverData.sets ? serverData : { ...serverData, sets };
  }, [serverData, sent]);

  // 弱網路時先存在手機的組：進頁面、恢復連線、每 20 秒自動補送
  useEffect(() => {
    // 補送手機裡的組，並確認送出過的組真的還在伺服器上（不在就自動重送）
    const run = () => {
      void flushPendingSets().then((n) => { if (n > 0) reload(); })
        .then(() => verifySentSets()).then((n) => { if (n > 0) reload(); });
    };
    run();
    window.addEventListener("online", run);
    const synced = () => reload(); // 在別的分頁或背景補送完資料後，這頁也更新
    window.addEventListener("sl2-synced", synced);
    const t = setInterval(run, 20000);
    return () => { window.removeEventListener("online", run); window.removeEventListener("sl2-synced", synced); clearInterval(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [rest, setRest] = useState<Rest | null>(null);

  // 正在做的動作 = 第一個還沒做滿正式組數的；做完一個動作後自動捲到下一個
  const currentRxId = (data?.prescriptions ?? []).find((rx) => (data?.sets ?? []).filter((s) => s.prescriptionId === rx.id && s.isWorking).length < rx.sets)?.id ?? null;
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
    if (e.touches.length !== 1 || e.touches[0].clientX <= EDGE_PX || el.closest("input, textarea, select, [data-noswipe], [role=dialog]")) { swipe.current = null; return; }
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
    if (target) { haptic("tap"); setDayId(target); }
  };

  const [finishedDay, setFinishedDay] = useState<string | null>(null);
  const [completeModal, setCompleteModal] = useState<{ dayId: string; mode: "complete" | "edit" } | null>(null);
  const [completeQueuedMsg, setCompleteQueuedMsg] = useState("");
  /** 這次在畫面上按了「開始訓練」的天（手機不給存 localStorage 時也照樣能進入） */
  const [startedNow, setStartedNow] = useState<Set<string>>(() => new Set());

  if (!data) return (error ? <p className="py-10 text-center text-muted">{error}</p> : <Skeleton />);
  const day = data.day;
  const started = !!day && (startedNow.has(day.id) || wasStarted(day.id) || (data.sets ?? []).length > 0 || (data.status?.status ?? "todo") !== "todo");
  const startDay = () => {
    if (!day) return;
    setDayId(day.id);
    markStarted(day.id);
    setStartedNow((p) => new Set(p).add(day.id));
    haptic("tap");
    const first = (data.prescriptions ?? [])[0];
    setTimeout(() => document.getElementById(first ? `rx-${first.id}` : "day-status")?.scrollIntoView({ behavior: "smooth", block: "start" }), 80);
  };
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

  return (
    <div className="space-y-4 pb-6" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
      {day && (
        <TodayHero
          data={data}
          currentRxId={currentRxId}
          started={started}
          onStart={startDay}
          onOpenComplete={() => openCompleteModal("complete")}
        />
      )}
      {day && <WeekPicker data={data} onPick={setDayId} />}
      {day && (data.weekPlan ?? []).length > 0 && (
        <WeekPlanCard key={`wp-${day.id}-${started}`} days={data.weekPlan ?? []} selectedId={day.id} defaultOpen={!started} onPick={setDayId} />
      )}
      {day && data.isCurrent && (data.openReason === "no-week" || data.openReason === "week-done") && (
        <p className="px-1 text-xs text-muted">
          {data.openReason === "no-week" ? "這週教練還沒排課，先顯示你最近的課。" : "這週的課都練完了，下週的課教練還沒排好。"}
        </p>
      )}
      {VIDEO_ENABLED && <VideoFeedbackCard />}
      <CompetitionBanner />
      <ReadinessStatusCard />
      <ReadinessLightCard />
      {day && data.date && <ReviewLastWeek date={data.date} />}
      {data.coachNote && (
        <Card className="border-brand/30 bg-brand-soft text-sm">
          <b className="text-brand">教練提醒　</b>{data.coachNote}
        </Card>
      )}
      {!day ? (
        <Card className="text-center text-muted">教練還沒有排課。</Card>
      ) : !started ? (
        <Card className="space-y-3 text-center">
          <p className="text-sm text-muted">準備好了再按開始，D{data.dayNo} 的課表就會打開讓你記錄。</p>
          {(data.prescriptions ?? []).length > 0 && (
            <button type="button" onClick={startDay} className="btn-primary min-h-14 w-full rounded-xl text-lg font-bold text-white">開始訓練（D{data.dayNo}）</button>
          )}
        </Card>
      ) : (
        <>
          <ExerciseNav data={data} currentRxId={currentRxId} />
          <div className="relative space-y-4 before:absolute before:bottom-4 before:left-[11px] before:top-4 before:w-0.5 before:bg-line" aria-label="訓練時間軸">
          {(data.prescriptions ?? []).map((rx) => {
            const working = (data.sets ?? []).filter((s) => s.prescriptionId === rx.id && s.isWorking);
            const isDone = working.length >= rx.sets;
            const isCurrent = rx.id === currentRxId;
            return (
            <div key={`tl-${rx.id}`} className="relative pl-8">
            <span aria-hidden="true" className={`absolute left-0 top-4 z-10 flex h-6 w-6 items-center justify-center rounded-full border-2 text-[11px] font-bold ${isDone ? "border-ok bg-ok text-white" : isCurrent ? "border-brand bg-card text-brand ring-4 ring-brand/20" : "border-line bg-card text-muted"}`}>{isDone ? "✓" : (data.prescriptions ?? []).indexOf(rx) + 1}</span>
            <CollapsibleExercise key={`c-${rx.id}-${isDone}`} rx={rx} done={isDone} working={working} current={isCurrent}>
            <ExerciseCard key={`${rx.id}-${(data.sets ?? []).filter((s) => s.prescriptionId === rx.id && s.isWorking).length}`} rx={rx}
              sets={(data.sets ?? []).filter((s) => s.prescriptionId === rx.id)}
              adjustments={(data.adjustments ?? []).filter((a) => a.prescriptionId === rx.id)}
              videos={VIDEO_ENABLED ? (data.videos?.[rx.id] ?? { here: [], last: null }) : { here: [], last: null }}
              reminder={data.lastTime?.[rx.id] ?? null}
              substitution={(data.substitutions ?? []).find((x) => x.prescriptionId === rx.id) ?? null}
              coachStep={data.loadSteps?.[rx.id] ?? null}
              onLogged={(isMain) => {
                if (day) setDayId(day.id);
                setRest(startRest(isMain));
                // 這一組是今天最後一組正式組：尚未按「完成課表」時跳出底部完成課表提示，不自動跳天
                if (day && !day.completedAt && !day.skipped && remainingSets(data) === 1 && working.length < rx.sets) {
                  setFinishedDay(day.id);
                }
              }}
              reload={reload} />
            </CollapsibleExercise>
            </div>
            );
          })}
          </div>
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
            onDone={(next) => {
              setCompleteQueuedMsg("");
              if (next) setDayId(null);
              void reload();
            }}
          />
        </>
      )}
      <RestTimer rest={rest} onChange={setRest} />
      {/* 最後一組記完時提醒學員按「完成課表」填寫單次 RPE */}
      {finishedDay && day && finishedDay === day.id && !day.completedAt && !day.skipped && (
        <AllDoneBar
          onHide={() => setFinishedDay(null)}
          onOpenComplete={() => openCompleteModal("complete")}
        />
      )}
      {completeModal && (
        <DaySummaryOverlay
          dayId={completeModal.dayId}
          mode={completeModal.mode}
          initial={completionInitial}
          onClose={() => setCompleteModal(null)}
          onCompleted={({ queued }) => {
            const wasCompleteAction = completeModal.mode === "complete";
            setCompleteModal(null);
            setFinishedDay(null);
            if (queued) {
              setCompleteQueuedMsg("已存在手機，連上網路後會自動完成課表並同步單次 RPE。");
              return;
            }
            setCompleteQueuedMsg("");
            if (wasCompleteAction) setDayId(null);
            void reload();
          }}
        />
      )}
    </div>
  );
}

/** 今天還差幾組正式組（課表組數 − 已記錄，每個動作最少 0）。 */
function remainingSets(data: DayData): number {
  return (data.prescriptions ?? []).reduce((n, rx) => n + Math.max(0, rx.sets - (data.sets ?? []).filter((s) => s.prescriptionId === rx.id && s.isWorking).length), 0);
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

/** 最後一組記完時從底部彈出：引導學員按「完成課表」填寫單次 RPE 與時長。 */
function AllDoneBar({ onHide, onOpenComplete }: { onHide: () => void; onOpenComplete: () => void }) {
  return (
    <div className="pop-in fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-30 mx-auto max-w-md rounded-2xl border border-brand/50 bg-card p-3.5 shadow-xl" role="status">
      <div className="flex items-center gap-3">
        <span className="text-3xl" aria-hidden="true">🎉</span>
        <div className="min-w-0 flex-1">
          <p className="font-bold">今天的組數全部記錄完成！</p>
          <p className="text-xs text-muted">請按「完成課表」填寫單次 RPE 與時長，正式完成今天訓練。</p>
        </div>
      </div>
      <div className="mt-3 flex gap-2">
        <Btn onClick={onOpenComplete} className="min-h-11 flex-1 py-2.5 text-base font-bold">完成課表</Btn>
        <Btn variant="ghost" onClick={onHide} className="min-h-11 py-2.5">還要加練</Btn>
      </div>
    </div>
  );
}

const REST_KEY = "sl2_rest_secs_acc";
/** 輔助項的休息倒數（秒）。輔助項壓力小，休息拉長就失去意義，所以最長只給 150 秒。 */
const REST_PRESETS = [45, 60, 90, 120, 150];
/** 上次選的輔助項休息秒數（沒有就 90 秒）。 */
function readRestSecs(): number {
  try {
    const n = Number(window.localStorage.getItem(REST_KEY));
    return REST_PRESETS.includes(n) ? n : 90;
  } catch { return 90; }
}
const mmss = (secs: number) => `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;

/** 休息狀態：主項只往上計時（記錄用，不限時）；輔助項倒數，時間到會震動、超過會變橘。 */
interface Rest { start: number; main: boolean; end: number | null }
const startRest = (isMain: boolean): Rest => {
  const now = Date.now();
  return { start: now, main: isMain, end: isMain ? null : now + readRestSecs() * 1000 };
};

const restartRest = (r: Rest, secs: number): Rest => {
  const t = Date.now();
  return { ...r, start: t, end: t + secs * 1000 };
};

/** 記完一組後自動開始。浮在底部導覽列上面。休息長度由組與組的時間自動記下來，教練看得到。 */
function RestTimer({ rest, onChange }: { rest: Rest | null; onChange: (r: Rest | null) => void }) {
  const [now, setNow] = useState(0);
  const fired = useRef<number | null>(null);
  const end = rest?.end ?? null;
  // 螢幕關著也提醒：倒數一開始就請伺服器在結束時推播；人在畫面前看到時間到，就取消推播避免重複
  const pushOn = useRestPush();
  const [pushMsg, setPushMsg] = useState("");
  const seenEnd = useRef<number | null>(null);
  const pushToken = useRef("");
  useEffect(() => {
    if (end === null) return;
    // 每次排程用不同代號：取消舊的請求晚到，也不會誤取消新的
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
        try { navigator.vibrate?.([300, 150, 300]); } catch { /* 不支援震動就算了 */ }
      }
    };
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [rest, end]);
  if (!rest) return null;
  const restart = (secs: number) => {
    try { window.localStorage.setItem(REST_KEY, String(secs)); } catch { /* 略過 */ }
    onChange(restartRest(rest, secs));
  };

  if (rest.main) {
    const used = Math.max(0, Math.floor((now - rest.start) / 1000));
    return (
      <div className="fixed inset-x-0 bottom-[calc(3.75rem+env(safe-area-inset-bottom))] z-10 mx-auto max-w-2xl px-3">
        <div className="flex items-center justify-between gap-2 rounded-xl border border-line bg-card px-3 py-2 shadow-lg">
          <span className="text-sm"><span className="font-bold tabular-nums">休息 {mmss(used)}</span><span className="ml-2 text-xs text-muted">主項只記錄，不限時</span></span>
          <button type="button" onClick={() => onChange(null)} className="min-h-9 px-2 text-sm text-muted hover:text-brand">關閉</button>
        </div>
      </div>
    );
  }

  const e = end as number;
  const left = Math.max(0, Math.ceil((e - now) / 1000));
  const over = Math.max(0, Math.floor((now - e) / 1000));
  const finished = now >= e;
  return (
    <div className="fixed inset-x-0 bottom-[calc(3.75rem+env(safe-area-inset-bottom))] z-10 mx-auto max-w-2xl px-3">
      <div className={`rounded-xl border px-3 py-2 shadow-lg ${finished ? "border-warn bg-amber-50" : "border-line bg-card"}`}>
        <div className="flex items-center justify-between gap-2">
          <span className={`text-lg font-bold tabular-nums ${finished ? "text-warn" : "text-brand"}`}>
            {finished ? `休息結束，開始下一組${over >= 10 ? `（已超過 ${mmss(over)}）` : ""}` : `輔助項休息 ${mmss(left)}`}
          </span>
          <span className="flex gap-1 text-sm">
            {!finished && <button type="button" onClick={() => onChange({ ...rest, end: e + 30000 })} className="min-h-9 px-2 text-muted hover:text-brand">＋30 秒</button>}
            <button type="button" onClick={() => onChange(null)} className="min-h-9 px-2 text-muted hover:text-brand">關閉</button>
          </span>
        </div>
        <div className="mt-1 flex flex-wrap gap-1.5">
          {REST_PRESETS.map((p) => (
            <button key={p} type="button" onClick={() => restart(p)} className="min-h-9 rounded-full border border-line bg-card px-3 text-xs text-muted hover:border-brand hover:text-brand">{mmss(p)}</button>
          ))}
        </div>
        {pushOn === false && !finished && (
          <button type="button" className="mt-1 text-xs text-brand underline" onClick={async () => setPushMsg((await enableRestPush()) || "✓ 已開啟，螢幕關掉也會提醒")}>🔔 螢幕關掉也提醒我</button>
        )}
        {pushMsg && <p className="mt-1 text-xs text-muted">{pushMsg}</p>}
      </div>
    </div>
  );
}

/** 這一週的 D1、D2…，想先練哪天都可以；‹ › 切換上一週／下一週。 */
function WeekPicker({ data, onPick }: { data: DayData; onPick: (id: string) => void }) {
  const days = data.weekDays ?? [];
  const curWeek = weekStart(todayTaipei());
  const isPastWeek = Boolean(data.date && weekStart(data.date) < curWeek);
  const badgeOf = (d: NonNullable<DayData["weekDays"]>[number]) => {
    if (d.skipped || d.status === "skipped") return STATUS_MARK.skipped;
    if (d.completedAt) return STATUS_MARK.done;
    if (d.status === "done") return isPastWeek ? STATUS_MARK.done : "待完課";
    return "";
  };
  const handledCount = days.filter((d) =>
    isPastWeek ? d.status !== "todo" : Boolean(d.completedAt || d.skipped),
  ).length;
  const pendingConfirmDay = !isPastWeek
    ? days.find((d) => d.id !== data.day?.id && !d.completedAt && !d.skipped && d.status === "done")
    : undefined;
  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-2">
        <button onClick={() => data.prevWeekDayId && onPick(data.prevWeekDayId)} disabled={!data.prevWeekDayId} aria-label="上一週"
          className="shrink-0 rounded-full border border-line bg-card px-3 py-1.5 text-sm disabled:opacity-30">‹</button>
        <div data-noswipe className="flex min-w-0 flex-1 gap-2 overflow-x-auto">
          {days.map((d) => {
            const mark = badgeOf(d);
            return (
              <button key={d.id} onClick={() => onPick(d.id)}
                className={`shrink-0 rounded-full border px-3 py-1.5 text-sm ${d.id === data.day?.id ? "btn-primary border-transparent text-white" : mark === "待完課" ? "border-brand/60 bg-brand-soft text-brand font-semibold" : "border-line bg-card"}`}>
                D{d.dayNo}{mark ? ` ${mark}` : ""}
              </button>
            );
          })}
        </div>
        <button onClick={() => data.nextWeekDayId && onPick(data.nextWeekDayId)} disabled={!data.nextWeekDayId} aria-label="下一週"
          className="shrink-0 rounded-full border border-line bg-card px-3 py-1.5 text-sm disabled:opacity-30">›</button>
      </div>
      <p className="px-1 text-xs text-muted">
        {data.cycle ? `第 ${data.cycle.weekNo} 週` : "本週"}　{handledCount}/{days.length} 天已完課
        {data.isCurrent ? "　· 現在這一天" : "　· 不是現在這一天"}
        <span className="float-right">← 左右滑動換天 →</span>
      </p>
      {pendingConfirmDay && (
        <button
          type="button"
          onClick={() => onPick(pendingConfirmDay.id)}
          className="flex w-full items-center justify-between rounded-lg border border-brand/40 bg-brand-soft px-3 py-2 text-left text-xs font-semibold text-brand"
        >
          <span>D{pendingConfirmDay.dayNo} 組數已記完，還差按「完成課表」填寫單次 RPE</span>
          <span className="shrink-0">前往 D{pendingConfirmDay.dayNo} →</span>
        </button>
      )}
    </div>
  );
}

/** 做完的動作縮成一行（點一下可再展開）；正在做的那個加紅框。 */
function CollapsibleExercise({ rx, done, working, current, children }: { rx: Prescription; done: boolean; working: SetLog[]; current: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useState(!done);
  if (!open) {
    const top = working.reduce<SetLog | null>((a, s) => (!a || s.loadKg > a.loadKg ? s : a), null);
    return (
      <button id={`rx-${rx.id}`} onClick={() => setOpen(true)}
        className="flex w-full items-center justify-between gap-2 rounded-xl border border-line bg-card px-4 py-3 text-left text-sm opacity-70">
        <span className="min-w-0 break-words"><span className="mr-1.5 font-bold text-ok">✓</span>{rx.exercise}　<span className="text-muted">{rx.sets}×{rx.reps}</span></span>
        <span className="shrink-0 text-xs text-muted">{top && top.loadKg > 0 ? `${kg(top.loadKg)} kg · ` : ""}{working.length} 組</span>
      </button>
    );
  }
  return (
    <div id={`rx-${rx.id}`} className={current ? "rounded-2xl ring-2 ring-brand/60" : ""}>
      {done && <button className="mb-1 w-full text-right text-xs text-muted" onClick={() => setOpen(false)}>收起 ▲</button>}
      {children}
    </div>
  );
}

/** 完成課表、或這天沒練。按「完成課表」會開啟單次 RPE 與時長確認視窗；處理完自動換到下一天。 */
function DayStatusButtons({
  day,
  date,
  status,
  queuedNotice,
  onOpenComplete,
  onOpenEdit,
  onDone,
}: {
  day: Day;
  date?: string;
  status: DayStatus;
  queuedNotice?: string;
  onOpenComplete: () => void;
  onOpenEdit: () => void;
  onDone: (advanced: boolean) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const confirmedDone = Boolean(day.completedAt);
  const isSkipped = Boolean(day.skipped) || status === "skipped";
  const isHistoricalLoggedOnly =
    !confirmedDone &&
    !isSkipped &&
    status === "done" &&
    Boolean(date && weekStart(date) < weekStart(todayTaipei()));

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
    <Card id="day-status" className={!confirmedDone && !isSkipped && !isHistoricalLoggedOnly ? "border-brand/40" : ""}>
      <h2 className="font-bold">本日課表結算</h2>
      {confirmedDone ? (
        <div className="mt-2 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-bold text-ok">✓ 已完成課表</p>
            <p className="font-mono text-xs text-muted">
              單次 RPE {day.sessionRpe ?? "未記錄"}
              {day.sessionMinutes ? ` · ${day.sessionMinutes} 分鐘` : ""}
            </p>
          </div>
          <div className="flex gap-2">
            <Btn variant="ghost" onClick={onOpenEdit} disabled={busy} className="min-h-11 flex-1">
              修改課後紀錄
            </Btn>
            <Btn variant="ghost" onClick={() => void act("reopen")} disabled={busy} className="min-h-11">
              取消完成
            </Btn>
          </div>
        </div>
      ) : isSkipped ? (
        <div className="mt-2 flex items-center justify-between">
          <p className="text-sm text-muted">這天沒練</p>
          <Btn variant="ghost" onClick={() => void act("reopen")} disabled={busy} className="min-h-11">
            取消標記
          </Btn>
        </div>
      ) : isHistoricalLoggedOnly ? (
        <div className="mt-2 space-y-2.5">
          <p className="text-xs text-muted">
            ✓ 歷史課表組數已完整記錄；若需補填單次 RPE 與訓練時長，可按下方「完成課表」。
          </p>
          <Btn onClick={onOpenComplete} disabled={busy} className="min-h-11 w-full font-bold">
            完成課表（補填紀錄）
          </Btn>
        </div>
      ) : (
        <>
          <p className="mt-1 text-xs text-muted">
            {status === "done"
              ? "組數已全部記錄！請按「完成課表」填寫單次 RPE 與時長，才算正式完成這一天並計入週報觸發。"
              : "練完請按「完成課表」填寫單次 RPE 與時長；今天沒辦法練請按「這天沒練」。"}
          </p>
          <div className="mt-3 flex gap-2">
            <Btn onClick={onOpenComplete} disabled={busy} className="min-h-12 flex-1 text-base font-bold">
              完成課表
            </Btn>
            <Btn variant="ghost" onClick={() => void act("skip")} disabled={busy} className="min-h-12 flex-1">
              這天沒練
            </Btn>
          </div>
        </>
      )}
      {(note || queuedNotice) && (
        <p className="mt-2 text-sm text-ok" role="status">
          {note || queuedNotice}
        </p>
      )}
      <ErrorList message={error} />
    </Card>
  );
}

/** 這個動作總共幾組就有幾個方格：做完的打勾、下一組高亮、還沒做的留空；超過課表組數的加組另外標示。 */
function SetSlots({ need, done, pending }: { need: number; done: number; pending: number }) {
  const total = Math.max(need, done + pending);
  return (
    <div className="mt-3 flex flex-wrap gap-1.5" aria-label={`共 ${need} 組，已完成 ${done} 組`}>
      {Array.from({ length: total }, (_, i) => {
        const n = i + 1;
        const state = n <= done ? "done" : n <= done + pending ? "pending" : n === done + 1 ? "next" : "todo";
        const extra = n > need;
        const cls = state === "done" ? "border-ok bg-ok text-white" : state === "pending" ? "border-warn bg-amber-50 text-warn" : state === "next" ? "border-brand bg-white text-brand ring-2 ring-brand/30" : "border-line bg-white text-muted";
        return (
          <span key={n} className={`flex h-9 min-w-9 items-center justify-center rounded-lg border px-2 text-sm font-bold ${cls}`}>
            {state === "done" ? "✓" : n}{extra && <em className="ml-0.5 text-[10px] font-normal not-italic">加</em>}
          </span>
        );
      })}
      <span className="flex items-center text-xs text-muted">共 {need} 組</span>
    </div>
  );
}

/** 修改已記錄的一組：重量、次數、強度（依這個動作用 RPE／RIR／MRS）、熱身／正式（S3）。
 * 全部用 Stepper＋ChipPicker，不用自由文字輸入（S1）；送出前用同一套驗證。
 * 修改走離線佇列 sendOrQueue（S4）：沒網路先存手機、連上自動補送；失敗顯示 SaveStatus 的 error＋重試。
 * 刪除刻意只放在編輯區最下方，避免訓練中在已完成組列表手滑點到；仍需兩段確認＋10 秒復原。 */
function SetEditRow({ s, effort, isMain, deleteDisabled, onCancel, onSaved, onDelete }: { s: SetLog; effort: "rpe" | "rir" | "mrs"; isMain: boolean; deleteDisabled: boolean; onCancel: () => void; onSaved: () => Promise<void>; onDelete: () => void }) {
  const [load, setLoad] = useState(String(s.loadKg));
  const [reps, setReps] = useState(String(s.reps));
  const [rpe, setRpe] = useState(String(s.rpe));
  const [rir, setRir] = useState(String(s.rir ?? 10 - s.rpe));
  const [mrs, setMrs] = useState<boolean>(s.mrs ?? true);
  const [isWorking, setIsWorking] = useState(s.isWorking);
  const [weightStep, setWeightStep] = useState<WeightStep>(() => readWeightStep());
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>({ kind: "idle" });
  // 輔助項可改成 0 kg（自體重無負重）；空白仍擋，主項維持 >0
  const loadError = validateLoadKg(load, { allowZero: !isMain });
  const repsError = validateReps(reps);
  const effortError = effort === "rir" ? validateRir(rir) : effort === "mrs" ? undefined : validateRpe(rpe);
  const canSave = !loadError && !repsError && !effortError;
  const changeStep = (st: WeightStep) => { setWeightStep(st); storeWeightStep(st); };
  async function save() {
    setTried(true);
    if (!canSave) return;
    setBusy(true); setSaveState({ kind: "saving" });
    const base = { id: s.id, loadKg: Number(load), reps: Number(reps), isWorking };
    const body = effort === "rir" ? { ...base, rir: Number(rir) } : effort === "mrs" ? { ...base, mrs } : { ...base, rpe: Number(rpe) };
    try {
      const r = await sendOrQueue({ key: `set-edit:${s.id}`, method: "PATCH", url: "/api/student/sets", body });
      if (r.queued) { setSaveState({ kind: "queued", count: 1 }); setBusy(false); return; }
      setSaveState({ kind: "saved", at: new Date() });
      await onSaved();
    } catch (e) {
      setSaveState({ kind: "error", message: e instanceof ApiError ? e.message : "儲存失敗，請再按一次。" });
    }
    setBusy(false);
  }
  return (
    <div className="rounded-lg bg-bg p-2">
      <p className="mb-1 text-xs text-muted">修改第 {s.setNo} 組</p>
      <div className="mb-2 grid grid-cols-2 gap-2" role="group" aria-label="這一組是正式組還是熱身組">
        {([[true, "正式組"], [false, "熱身組"]] as const).map(([v, label]) => (
          <button key={label} type="button" onClick={() => setIsWorking(v)} aria-pressed={isWorking === v}
            className={`min-h-11 rounded-lg border text-sm font-bold ${isWorking === v ? "border-transparent btn-primary text-white" : "border-line bg-card"}`}>{label}</button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Stepper label="重量 kg" value={load} onChange={setLoad} step={weightStep} decimal
          error={tried ? loadError : undefined} stepOptions={WEIGHT_STEPS} stepValue={weightStep} onStepChange={(st) => changeStep(st as WeightStep)} />
        <Stepper label="次數" value={reps} onChange={setReps} step={1} error={tried ? repsError : undefined} />
      </div>
      {effort === "rpe" && <ChipPicker label="RPE（點一下）" options={RPE_OPTIONS} value={rpe} onChange={setRpe} cols={5}
        definition={(o) => rpeDefinition(Number(o))} error={tried ? effortError : undefined} />}
      {effort === "rir" && <ChipPicker label="RIR（還能做幾下）" options={RIR_OPTIONS} value={rir} onChange={setRir} cols={6}
        error={tried ? effortError : undefined} />}
      {effort === "mrs" && (
        <div className="mt-3">
          <p className="mb-1 text-xs text-muted">有做到技術力竭嗎？</p>
          <div className="grid grid-cols-2 gap-2">
            {([[true, "到了"], [false, "沒到"]] as const).map(([v, l]) => (
              <button key={l} type="button" onClick={() => setMrs(v)} aria-pressed={mrs === v}
                className={`h-11 rounded-lg border text-sm font-medium ${mrs === v ? "border-transparent btn-primary text-white" : "border-line bg-card"}`}>{l}</button>
            ))}
          </div>
          <p className="mt-1.5 text-xs leading-5 text-muted">{MRS_EXPLAIN}</p>
        </div>
      )}
      <div className="mt-2 flex items-center gap-2">
        <button type="button" onClick={save} disabled={busy || (tried && !canSave)} className="rounded-lg bg-brand px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50">{busy ? "儲存中…" : "儲存"}</button>
        <button type="button" onClick={onCancel} className="rounded-lg border border-line px-3 py-1.5 text-sm">取消</button>
      </div>
      {saveState.kind !== "idle" && (
        <div className="mt-2">
          <SaveStatus state={saveState} onRetry={saveState.kind === "error" ? () => void save() : undefined} />
          {saveState.kind === "queued" && <p className="mt-1 text-xs text-muted">修改已存在手機，連上網路後自動上傳；可以先關掉，之後會自己同步。</p>}
        </div>
      )}
      <div className="mt-5 border-t border-line pt-3">
        {confirmDelete ? (
          <div className="rounded-lg border border-red-300 bg-red-50 p-3 dark:border-red-900 dark:bg-red-950/40" role="alert">
            <p className="text-sm font-bold text-red-700 dark:text-red-300">確定刪除第 {s.setNo} 組？</p>
            <p className="mt-1 text-xs text-muted">按下後有 10 秒可以復原，時間到才真的刪除。</p>
            <div className="mt-3 flex gap-2">
              <button type="button" onClick={onDelete} disabled={deleteDisabled} className="min-h-11 flex-1 rounded-lg bg-red-600 px-3 text-sm font-bold text-white disabled:opacity-50" aria-label={`確定刪除第 ${s.setNo} 組`}>確定刪除</button>
              <button type="button" onClick={() => setConfirmDelete(false)} className="min-h-11 rounded-lg border border-line bg-card px-4 text-sm">取消</button>
            </div>
          </div>
        ) : (
          <button type="button" onClick={() => setConfirmDelete(true)} disabled={deleteDisabled || busy}
            className="min-h-11 w-full rounded-lg px-3 text-left text-sm font-bold text-red-600 disabled:opacity-50 dark:text-red-400" aria-label={`刪除第 ${s.setNo} 組`}>
            刪除這一組
          </button>
        )}
      </div>
    </div>
  );
}

/** 補登一組：誤刪／漏記時指定插入位置（例如補第 1 組），後面組號自動遞補。 */
function InsertSetRow({ rx, sets, effort, initialPos, onCancel, onSaved }: { rx: Prescription; sets: SetLog[]; effort: "rpe" | "rir" | "mrs"; initialPos?: number; onCancel: () => void; onSaved: () => Promise<void> }) {
  const sorted = [...sets].sort((a, b) => a.setNo - b.setNo);
  const [pos, setPos] = useState(() => {
    const fallback = missingSetNos(sorted.map((s) => s.setNo))[0] ?? sorted.length + 1;
    return Math.min(Math.max(initialPos ?? fallback, 1), sorted.length + 1);
  });
  const neighbor = sorted[pos - 1] ?? sorted[sorted.length - 1];
  const [load, setLoad] = useState(neighbor ? String(neighbor.loadKg) : "");
  const [reps, setReps] = useState(neighbor ? String(neighbor.reps) : String(rx.reps));
  const [rpe, setRpe] = useState(neighbor ? String(neighbor.rpe) : String(rx.targetRpe));
  const [rir, setRir] = useState(String(neighbor?.rir ?? rx.targetRir ?? 2));
  const [mrs, setMrs] = useState<boolean>(neighbor?.mrs ?? true);
  const [isWorking, setIsWorking] = useState(true);
  const [weightStep, setWeightStep] = useState<WeightStep>(() => readWeightStep());
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const loadError = validateLoadKg(load, { allowZero: !rx.isMain });
  const repsError = validateReps(reps);
  const effortError = effort === "rir" ? validateRir(rir) : effort === "mrs" ? undefined : validateRpe(rpe);
  const canSave = !loadError && !repsError && !effortError;
  async function save() {
    setTried(true);
    if (!canSave) return;
    setBusy(true); setError("");
    const base = { prescriptionId: rx.id, loadKg: Number(load), reps: Number(reps), isWorking, insertAtSetNo: pos };
    const body = effort === "rir" ? { ...base, rir: Number(rir) } : effort === "mrs" ? { ...base, mrs } : { ...base, rpe: Number(rpe), rpeSource: "picked" };
    try {
      await api("/api/student/sets", { body, timeoutMs: 15000 });
      await onSaved();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "補登失敗，請再按一次。");
    }
    setBusy(false);
  }
  return (
    <div className="rounded-lg border-2 border-brand/40 bg-bg p-3">
      <p className="mb-2 text-sm font-bold">補登一組（誤刪／漏記）</p>
      <p className="mb-1 text-xs text-muted">補在哪個位置？後面的組號會自動往後遞補</p>
      <div className="mb-2 flex flex-wrap gap-1.5" role="group" aria-label="補登位置">
        {Array.from({ length: sorted.length + 1 }, (_, i) => i + 1).map((n) => (
          <button key={n} type="button" onClick={() => setPos(n)} aria-pressed={pos === n}
            className={`min-h-11 rounded-lg border px-3 text-sm font-bold ${pos === n ? "border-transparent btn-primary text-white" : "border-line bg-card"}`}>第 {n} 組</button>
        ))}
      </div>
      <div className="mb-2 grid grid-cols-2 gap-2" role="group" aria-label="這一組是正式組還是熱身組">
        {([[true, "正式組"], [false, "熱身組"]] as const).map(([v, label]) => (
          <button key={label} type="button" onClick={() => setIsWorking(v)} aria-pressed={isWorking === v}
            className={`min-h-11 rounded-lg border text-sm font-bold ${isWorking === v ? "border-transparent btn-primary text-white" : "border-line bg-card"}`}>{label}</button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Stepper label="重量 kg" value={load} onChange={setLoad} step={weightStep} decimal placeholder={rx.isMain ? "自己選" : "自體重填 0"}
          error={tried ? loadError : undefined} stepOptions={WEIGHT_STEPS} stepValue={weightStep} onStepChange={(st) => { setWeightStep(st as WeightStep); storeWeightStep(st as WeightStep); }} />
        <Stepper label="次數" value={reps} onChange={setReps} step={1} error={tried ? repsError : undefined} />
      </div>
      {effort === "rpe" && <ChipPicker label="RPE（點一下）" options={RPE_OPTIONS} value={rpe} onChange={setRpe} cols={5}
        definition={(o) => rpeDefinition(Number(o))} error={tried ? effortError : undefined} />}
      {effort === "rir" && <ChipPicker label="RIR（還能做幾下）" options={RIR_OPTIONS} value={rir} onChange={setRir} cols={6} error={tried ? effortError : undefined} />}
      {effort === "mrs" && (
        <div className="mt-3 grid grid-cols-2 gap-2">
          {([[true, "到了"], [false, "沒到"]] as const).map(([v, l]) => (
            <button key={l} type="button" onClick={() => setMrs(v)} aria-pressed={mrs === v}
              className={`h-11 rounded-lg border text-sm font-medium ${mrs === v ? "border-transparent btn-primary text-white" : "border-line bg-card"}`}>{l}</button>
          ))}
        </div>
      )}
      {error && <p className="mt-2 text-sm text-brand" role="alert">{error}</p>}
      <div className="mt-3 flex items-center gap-2">
        <button type="button" onClick={save} disabled={busy || (tried && !canSave)} className="min-h-12 flex-1 rounded-lg bg-brand px-3 text-base font-bold text-white disabled:opacity-50">{busy ? "補登中…" : `補登為第 ${pos} 組`}</button>
        <button type="button" onClick={onCancel} className="min-h-12 rounded-lg border border-line px-4 text-sm">取消</button>
      </div>
    </div>
  );
}

function ExerciseCard({ rx, sets, adjustments, videos, reminder, substitution, coachStep, onLogged, reload }: { rx: Prescription; sets: SetLog[]; adjustments: Adjustment[]; videos: RxVideos; reminder: Reminder | null; substitution: { exercise: string } | null; coachStep: number | null; onLogged: (isMain: boolean) => void; reload: () => void }) {
  const effort = rx.effort ?? "rpe";
  const hasRange = rx.isMain && rx.loadMaxKg > rx.loadMinKg;
  // S4 刪除兩段式＋10 秒復原：先在畫面藏起該組，10 秒後才真的送 DELETE；期間可復原
  const [insertOpen, setInsertOpen] = useState(false);
  const [insertPos, setInsertPos] = useState<number | undefined>(undefined);
  const [pendingDelete, setPendingDelete] = useState<{ id: string; setNo: number; left: number } | null>(null);
  const deleteTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (deleteTimer.current) clearTimeout(deleteTimer.current); }, []);
  useEffect(() => {
    if (!pendingDelete) return;
    const t = setInterval(() => setPendingDelete((pd) => (pd && pd.left > 1 ? { ...pd, left: pd.left - 1 } : pd)), 1000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingDelete?.id]);
  /** 待刪除倒數中的組先不顯示、不計入下一組的預設值 */
  const visibleSets = pendingDelete ? sets.filter((s) => s.id !== pendingDelete.id) : sets;
  // 待刪除倒數期間不提示缺組，避免和復原橫幅同時出現；倒數結束後若組號真的不連續才提示補登。
  const missingNos = pendingDelete ? [] : missingSetNos(visibleSets.map((s) => s.setNo));
  const openInsert = (pos?: number) => { setInsertPos(pos); setInsertOpen(true); };
  const last = visibleSets[visibleSets.length - 1];
  // 只用上週同一個 D 的紀錄；對不到就沒有「上次」，重量預設回到課表建議
  // 手機裡可能留著舊版存的資料：格式不完整的就當作沒有，不讓畫面當掉
  const lastTime = reminder?.kind === "same-day" && typeof reminder.dayNo === "number" && Array.isArray(reminder.sets) ? reminder : null;
  const lastPast = lastTime?.sets[lastTime.sets.length - 1];
  // 重量預設值：這堂最後一組 → 上次最後一組 → 主項的區間中點（輔助項沒有建議重量，留空由學員填）
  const isTop = rx.scheme === "topset" && rx.isMain;
  const workingSoFar = visibleSets.filter((s) => s.isWorking);
  // Top set：第 1 組是 Top set；之後的回拉組重量 = Top set 實際重量 × 百分比（沒有 Top 紀錄就用區間中點估）
  /** 這一組的目標 RPE：Top set 之後的回拉組用回拉 RPE */
  const targetRpeFor = (x: SetLog) => (isTop && workingSoFar[0]?.id !== x.id ? rx.backoffRpe ?? rx.targetRpe : rx.targetRpe);
  const topKgLogged = workingSoFar[0]?.loadKg;
  const backoffSuggest = isTop && rx.backoffPct ? backoffKg(topKgLogged ?? rx.plannedKg, rx.backoffPct, coachStep ?? undefined) : null;
  const isTopNext = isTop && workingSoFar.length === 0;
  // 回拉組的目標 RPE：有另設就用回拉 RPE，否則沿用目標 RPE
  const rpeDefault = isTop && !isTopNext ? String(rx.backoffRpe ?? rx.targetRpe) : String(last?.rpe ?? rx.targetRpe);
  const startKg = isTop
    ? (isTopNext ? (lastPast?.loadKg ?? (hasRange ? rx.plannedKg : null)) : backoffSuggest)
    : last?.loadKg ?? lastPast?.loadKg ?? (hasRange ? rx.plannedKg : null);
  const [load, setLoad] = useState(startKg === null ? "" : String(startKg));
  const [reps, setReps] = useState(String(isTop && isTopNext ? rx.topSetReps ?? rx.reps : isTop ? rx.reps : last?.reps ?? rx.reps));
  const [rpe, setRpe] = useState(rpeDefault);
  /** 這組的 RPE 學員有沒有自己點過；沒點過（沿用預設）的不拿來學個人 RPE 表 */
  const [rpePicked, setRpePicked] = useState(false);
  const pickRpe = (v: string) => { setRpe(v); setRpePicked(true); };
  const [rir, setRir] = useState(String(last?.rir ?? rx.targetRir ?? 2));
  const [mrs, setMrs] = useState<boolean>(last?.mrs ?? true);
  const [working, setWorking] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  // A2：重量步進 0.5／1／1.25／2.5／5 kg 可選。教練有替這位學員設級距就先用教練的，否則用手機記住的，預設 2.5
  const [weightStep, setWeightStep] = useState<WeightStep>(() => (coachStep && (WEIGHT_STEPS as readonly number[]).includes(coachStep) ? (coachStep as WeightStep) : readWeightStep()));
  const changeWeightStep = (st: WeightStep) => { setWeightStep(st); storeWeightStep(st); };
  // S1：重量空白、主項 <=0、次數／強度超範圍時，記錄按鈕 disabled，欄位旁紅字提示。
  // 輔助項明確輸入 0 kg 可以記（自體重無負重），空白不會自動變 0。
  const loadError = validateLoadKg(load, { allowZero: !rx.isMain });
  const repsError = validateReps(reps);
  const effortError = effort === "rir" ? validateRir(rir) : effort === "mrs" ? undefined : validateRpe(rpe);
  const canRecord = !loadError && !repsError && !effortError;
  // 還沒送出的組（弱網路時先存在手機，連線後自動補送）
  const pending = usePendingSets().filter((p) => p.body.prescriptionId === rx.id);
  // 替代動作：沒器材時改做別的動作；設了之後記下的組都標註替代動作名稱
  const subName = substitution?.exercise ?? "";
  const [subEditing, setSubEditing] = useState(false);
  const [subDraft, setSubDraft] = useState(subName);
  const saveSubstitute = async () => {
    const name = subDraft.trim();
    if (!name) return void setError("請輸入替代動作名稱");
    setBusy(true); setError("");
    try {
      await api("/api/student/substitute", { method: "PUT", body: { prescriptionId: rx.id, exercise: name } });
      setSubEditing(false);
      await reload();
    } catch (e) { setError(e instanceof ApiError ? e.message : "目前沒有網路，換替代動作需要連線。"); }
    setBusy(false);
  };
  const clearSubstitute = async () => {
    setBusy(true); setError("");
    try {
      await api(`/api/student/substitute?prescriptionId=${rx.id}`, { method: "DELETE" });
      setSubEditing(false);
      await reload();
    } catch (e) { setError(e instanceof ApiError ? e.message : "目前沒有網路，取消替代動作需要連線。"); }
    setBusy(false);
  };

  const done = visibleSets.filter((s) => s.isWorking).length;
  const need = rx.sets;
  const unlimited = rx.volumeMode === "unlimited";
  /** S2 同上一組：沿用本堂上一組的重量、次數、強度，一按就記一組（所有 volumeMode 都有） */
  const quickAdd = async () => {
    const prev = [...visibleSets].reverse().find((s) => s.isWorking);
    // Top set 之後的加組一律是回拉：重量 = Top 實際重量 × 百分比，次數與回拉 RPE 照課表
    const backoff = isTop && workingSoFar.length >= 1;
    if (!prev && !(load && reps)) return void setError("先填重量與次數");
    // 同上一組也不能繞過重量驗證：輔助項上一組 0 kg 可沿用，主項 0 kg 擋下
    const quickLoadKg = backoff ? backoffSuggest ?? Number(load) : prev?.loadKg ?? Number(load);
    const quickLoadError = validateLoadKg(quickLoadKg, { allowZero: !rx.isMain });
    if (quickLoadError) return void setError(quickLoadError);
    setBusy(true); setError("");
    const loggedRpe = backoff ? Number(rx.backoffRpe ?? rx.targetRpe) : prev?.rpe ?? Number(rpe);
    const loggedRir = prev?.rir ?? Number(rir);
    const loggedMrs = prev?.mrs ?? true;
    const base = {
      ...(backoff
        ? { prescriptionId: rx.id, loadKg: backoffSuggest ?? Number(load), reps: rx.reps, isWorking: true, isTest: false }
        : { prescriptionId: rx.id, loadKg: prev?.loadKg ?? Number(load), reps: prev?.reps ?? Number(reps), isWorking: true, isTest: false }),
      ...(subName ? { substitute: subName } : {}),
    };
    const body = effort === "rir" ? { ...base, rir: loggedRir } : effort === "mrs" ? { ...base, mrs: loggedMrs } : { ...base, rpe: loggedRpe, rpeSource: "default" };
    // S2：記完一組後，強度預設停在上組值
    if (effort === "rir") setRir(String(loggedRir));
    else if (effort === "mrs") setMrs(loggedMrs);
    else setRpe(String(loggedRpe));
    await send(body);
    setBusy(false);
  };

  const [pr, setPr] = useState<PrEvent | null>(null);
  // 記完一組後問「要傳這組的影片嗎？」：這堂還沒傳過影片的動作才問；略過就這堂不再問
  const [, bumpPrompt] = useState(0);
  const askVideo = getVideoPrompt(rx.id) === "ask";
  const setVideoPrompt = (id: string, v: "ask" | "skip") => { try { sessionStorage.setItem(`sl2_vprompt:${id}`, v); } catch { /* 無痕模式 */ } bumpPrompt((n) => n + 1); };
  const techLift = techLiftFor(rx.exercise);
  const [techOpen, setTechOpen] = useState(false);
  // 影片綁組次：記完一組後問的 → 剛記的那一組；記錄鈕旁的 🎥 → 接下來要記的那一組
  const lastSetNo = sets.reduce((m, s) => Math.max(m, s.setNo), 0);
  const captureTarget = { prescriptionId: rx.id, exerciseLabel: subName || rx.exercise, defaultTop: isTop, setNo: askVideo ? Math.max(1, lastSetNo) : lastSetNo + 1 };
  const maybeAskVideo = () => { if (videos.canUpload && videos.here.length === 0 && getVideoPrompt(rx.id) !== "skip") setVideoPrompt(rx.id, "ask"); };
  async function add() {
    if (!canRecord) return; // S1：驗證不過不送出（按鈕平時就 disabled，這是第二道防線）
    setBusy(true); setError("");
    const base = { prescriptionId: rx.id, loadKg: Number(load), reps: Number(reps), isWorking: working, ...(subName ? { substitute: subName } : {}) };
    const body = effort === "rir" ? { ...base, rir: Number(rir) } : effort === "mrs" ? { ...base, mrs } : { ...base, rpe: Number(rpe), rpeSource: rpePicked ? "picked" : "default" };
    setRpePicked(false);
    // S2：記完一組後，強度預設停在上組值（熱身組不會重掛元件時也適用）
    if (effort === "rir") setRir(String(Number(rir)));
    else if (effort === "mrs") setMrs(mrs);
    else setRpe(String(Number(rpe)));
    await send(body);
    setBusy(false);
  }
  /**
   * 送出一組。按下去畫面立刻打勾、開始休息計時（不用等伺服器），存檔在背景進行。
   * 網路不通就先存在手機，連線後自動補送（伺服器用 clientId 去重）。
   */
  const [optimistic, setOptimistic] = useState(0);
  async function send(raw: Record<string, unknown> & { prescriptionId: string; loadKg: number; reps: number }) {
    const body = { ...raw, clientId: newClientId() };
    const counts = raw.isWorking !== false;
    if (counts) { setOptimistic((n) => n + 1); onLogged(rx.isMain); maybeAskVideo(); }
    haptic("success");
    try {
      // db.json 很大時存檔要好幾秒，等久一點，免得其實存好了卻被當成沒網路
      const r = await api<{ pr?: PrEvent | null; set?: SetLog }>("/api/student/sets", { body, timeoutMs: 30000 });
      if (r.pr) { haptic("strong"); setPr(r.pr); }
      if (r.set) rememberSent(rx.dayId, body, r.set);
      await reload();
    } catch (e) {
      if (counts) setOptimistic((n) => Math.max(0, n - 1));
      if (isNetworkError(e)) {
        enqueueSet(body, rx.dayId);
        setError("目前連不上網路，這一組先存在手機，連線後會自動補送。");
      } else setError(e instanceof ApiError ? e.message : "儲存失敗");
    }
  }
  /** S4：刪除只從編輯區最下方進入，兩段確認後先藏起該組，10 秒內可復原，時間到才真的送 DELETE。 */
  const startDelete = (s: SetLog) => {
    setEditingId(null);
    setPendingDelete({ id: s.id, setNo: s.setNo, left: 10 });
    deleteTimer.current = setTimeout(() => { void fireDelete(s.id); }, 10000);
  };
  const fireDelete = async (id: string) => {
    deleteTimer.current = null;
    setPendingDelete(null);
    forgetSent(id); // 自己刪掉的組，不要再自動補送回去
    try { await api(`/api/student/sets?id=${id}`, { method: "DELETE" }); await reload(); }
    catch (e) { setError(e instanceof ApiError ? e.message : "刪除失敗，請再試一次。"); }
  };
  const undoDelete = () => {
    if (deleteTimer.current) clearTimeout(deleteTimer.current);
    deleteTimer.current = null;
    setPendingDelete(null);
  };

  return (
    <Card className={`border-l-4 ${rx.isMain ? "border-l-brand" : "border-l-line"}`}>
      {pr && <PrCelebrate pr={pr} onClose={() => setPr(null)} />}
      {techOpen && techLift && <TechniqueSheet lift={techLift} onClose={() => setTechOpen(false)} />}
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-lg font-bold">{subName || rx.exercise}{techLift && !subName && <button type="button" onClick={() => setTechOpen(true)} className="ml-2 rounded-full border border-brand px-2 py-0.5 align-middle text-xs font-semibold text-brand">📖 口令</button>}</h2>
        {unlimited
          ? <span className="text-sm font-medium text-muted">已做 {done} 組（至少 {need}）</span>
          : <span className={`text-sm font-medium ${done >= need ? "text-ok" : "text-muted"}`}>{done}/{need} 組</span>}
      </div>
      <p className="text-sm text-muted">
        {isTop
          ? `Top set ${rx.topSetReps ?? rx.reps} 下 ＋ 回拉 ${rx.sets - 1}×${rx.reps}（Top 的 ${rx.backoffPct ?? 85}%）　Top ${targetLabel(effort, rx.targetRpe, rx.targetRir)}${rx.backoffRpe !== undefined && rx.backoffRpe !== rx.targetRpe ? `／回拉 RPE ${rx.backoffRpe}` : ""}`
          : `${rx.sets}×${rx.reps}　${targetLabel(effort, rx.targetRpe, rx.targetRir)}`}
        {hasRange ? `　重量區間 ${kg(rx.loadMinKg)}–${kg(rx.loadMaxKg)} kg` : ""}
        {rx.volumeMode === "capacity" && rx.maxExtraSets > 0 ? `　可加 ${rx.maxExtraSets} 組` : ""}
        {unlimited ? "　無限加組（GTG）" : ""}
      </p>
      {/* 本動作計畫一覽：一次看到每一組重量，不用做完一組才知道下一組 */}
      <SetPlanList rows={buildSetPlan(rx, visibleSets, coachStep)} />
      {subName && <p className="mt-0.5 text-xs text-brand">替代動作（課表原本是：{rx.exercise}）</p>}
      {rx.isMain && !subName && (rx.effort ?? "rpe") === "rpe" && <DailyMax prescriptionId={rx.id} version={sets.length} />}
      <div className="mt-2">
        {subEditing ? (
          <div className="flex gap-2">
            <input className={inputCls + " flex-1"} placeholder="例如：啞鈴深蹲" value={subDraft} onChange={(e) => setSubDraft(e.target.value)} />
            <button type="button" onClick={saveSubstitute} disabled={busy} className="rounded-lg bg-brand px-3 text-sm font-semibold text-white disabled:opacity-50">儲存</button>
            <button type="button" onClick={() => setSubEditing(false)} className="rounded-lg border border-line px-3 text-sm">取消</button>
          </div>
        ) : (
          <div className="flex items-center gap-3 text-sm">
            <button type="button" onClick={() => { setSubDraft(subName); setSubEditing(true); }} className="text-brand hover:underline">{subName ? "改替代動作" : "沒器材？換成替代動作"}</button>
            {subName && <button type="button" onClick={clearSubstitute} disabled={busy} className="text-muted hover:text-brand disabled:opacity-50">改回原動作</button>}
          </div>
        )}
      </div>
      {rx.note && <p className="mt-1 text-sm">{rx.note}</p>}
      {videos.tip && <CoachTip tip={videos.tip} />}
      {rx.warmup && <p className="mt-1 text-sm"><span className="text-muted">熱身：</span>{rx.warmup}</p>}

      <SetSlots need={need} done={done + optimistic} pending={pending.filter((x) => x.body.isWorking !== false).length} />

      {lastTime && (
        <div className="mt-2 rounded-lg bg-bg px-3 py-2 text-xs">
          <p className="font-medium text-muted">上週 {lastTime.label} 做的</p>
          <p className="mt-0.5 leading-relaxed">{lastTime.sets.filter((x) => x.isWorking).map((x) => pastSetLabel(effort, x)).join("　／　") || "只有熱身組"}</p>
          {(() => {
            // 一鍵照上次：把上次「同一組次」的重量、次數、強度帶進輸入欄，再按記錄就好
            const prev = lastTime.sets.filter((x) => x.isWorking);
            const n = done + optimistic + pending.filter((x) => x.body.isWorking !== false).length;
            const t = prev[n] ?? prev[prev.length - 1];
            if (!t || !working) return null;
            // 空白不是 0：上次是 0 kg 時，空白仍要能按「照上次」帶入明確的 0
            const same = load.trim() !== "" && Number(load) === t.loadKg && Number(reps) === t.reps;
            return (
              <button type="button" disabled={same}
                onClick={() => {
                  setLoad(String(t.loadKg)); setReps(String(t.reps));
                  if (effort === "rir" && t.rir !== null) setRir(String(t.rir));
                  else if (effort === "mrs" && t.mrs !== null) setMrs(t.mrs);
                  else if (effort === "rpe") setRpe(String(t.rpe));
                }}
                className="press mt-2 w-full rounded-lg border border-brand/40 bg-card px-3 py-2 text-sm font-semibold text-brand disabled:border-line disabled:text-muted">
                {same ? `✓ 已帶入上週 D${lastTime.dayNo} 第 ${Math.min(n + 1, prev.length)} 組` : `照上週 D${lastTime.dayNo} 第 ${Math.min(n + 1, prev.length)} 組：${pastSetLabel(effort, t)}`}
              </button>
            );
          })()}
        </div>
      )}

      {reminder?.kind === "none" && typeof reminder.dayNo === "number" && (
        <p className="mt-2 rounded-lg bg-bg px-3 py-2 text-xs text-muted">
          {reminder.reason === "no-day" ? `上週沒有 D${reminder.dayNo}，沒有可以對照的重量`
            : reminder.reason === "not-logged" ? `上週 D${reminder.dayNo} 有排這個動作，但沒有記錄`
            : `上週 D${reminder.dayNo} 沒有排這個動作`}
        </p>
      )}

      {missingNos.length > 0 && !insertOpen && (
        <button type="button" onClick={() => openInsert(missingNos[0])}
          className="mt-3 flex min-h-12 w-full items-center justify-between gap-2 rounded-xl border-2 border-amber-400 bg-amber-100 px-3 py-2.5 text-left text-sm font-bold text-amber-900 dark:bg-amber-950 dark:text-amber-100">
          <span>⚠️ 第 {missingNos.join("、")} 組不見了？</span>
          <span className="shrink-0 text-brand">點補登一組補回來</span>
        </button>
      )}
      {(sets.length > 0 || pending.length > 0) && (
        <ol className="mt-3 divide-y divide-line text-sm">
          {visibleSets.map((s) => (
            editingId === s.id ? (
              <li key={s.id} className="py-2">
                <SetEditRow s={s} effort={effort} isMain={rx.isMain} deleteDisabled={pendingDelete !== null}
                  onCancel={() => setEditingId(null)}
                  onSaved={async () => { setEditingId(null); await reload(); }}
                  onDelete={() => startDelete(s)} />
              </li>
            ) : (
              <li key={s.id} className="py-2">
                <div className="flex items-center justify-between gap-2">
                  <span>
                    {s.setNo}. {kg(s.loadKg)} kg × {s.reps}　{effortLabel(effort, s)}{!s.isWorking && <em className="ml-1 text-muted">熱身</em>}{s.isTest && <em className="ml-1 text-brand">測試</em>}{s.substitute && <em className="ml-1 text-brand">替代：{s.substitute}</em>}
                    {hasRange && s.isWorking && <ZoneTag kg={s.loadKg} min={rx.loadMinKg} max={rx.loadMaxKg} />}
                    {s.isWorking && effort !== "mrs" && <RpeOverTag rpe={s.rpe} target={targetRpeFor(s)} />}
                  </span>
                </div>
                <div className={`mt-2 grid gap-2 ${videos.canUpload ? "grid-cols-2" : "grid-cols-1"}`}>
                  <button onClick={() => setEditingId(s.id)} className="min-h-11 rounded-lg border border-brand/50 bg-card px-3.5 text-sm font-bold text-brand" aria-label={`修改第 ${s.setNo} 組`}>✏️ 修改</button>
                  {videos.canUpload && (
                    <VideoCapture variant="set" onDone={reload}
                      uploadedCount={videos.here.filter((v) => v.setNo === s.setNo).length}
                      target={{ prescriptionId: rx.id, exerciseLabel: `${subName || rx.exercise} 第 ${s.setNo} 組`, defaultTop: isTop && s.isWorking && s.setNo === 1, setNo: s.setNo }} />
                  )}
                </div>
              </li>
            )
          ))}
          {pending.map((p) => (
            <li key={p.clientId} className="flex items-center justify-between py-1.5 text-muted">
              <span>
                {kg(p.body.loadKg)} kg × {p.body.reps}<em className="ml-1 text-warn">待上傳（存在手機）</em>
              </span>
            </li>
          ))}
        </ol>
      )}
      {visibleSets.length > 0 && !insertOpen && (
        <button type="button" onClick={() => openInsert(missingNos[0])}
          className="mt-2 w-full rounded-lg border-2 border-dashed border-brand/50 bg-card py-2.5 text-sm font-bold text-brand">
          ＋ 補登一組（誤刪／漏記，補在任意位置）
        </button>
      )}
      {insertOpen && (
        <div className="mt-2">
          <InsertSetRow rx={rx} sets={visibleSets} effort={effort} initialPos={insertPos} onCancel={() => setInsertOpen(false)}
            onSaved={async () => { setInsertOpen(false); await reload(); }} />
        </div>
      )}
      {pendingDelete && (
        <div className="mt-2 flex items-center justify-between gap-2 rounded-xl border-2 border-amber-400 bg-amber-100 px-3 py-3 text-base font-bold text-amber-900 dark:bg-amber-950 dark:text-amber-100" role="alert">
          <span>⚠️ 已刪除第 {pendingDelete.setNo} 組</span>
          <button type="button" onClick={undoDelete} className="min-h-12 shrink-0 rounded-lg bg-brand px-5 text-base font-bold text-white">復原（{pendingDelete.left} 秒）</button>
        </div>
      )}


      <p className="mt-4 flex items-center gap-2 text-sm font-bold"><span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-brand ring-4 ring-brand/20" />{working ? `第 ${done + optimistic + pending.length + 1} 組` : "熱身組"}<span className="font-normal text-muted">現在輸入這一組</span></p>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <Stepper label="重量 kg" value={load} onChange={setLoad} step={weightStep} decimal placeholder={rx.isMain ? "自己選" : "自體重填 0"}
          error={loadError} stepOptions={WEIGHT_STEPS} stepValue={weightStep} onStepChange={(st) => changeWeightStep(st as WeightStep)} />
        <Stepper label="次數" value={reps} onChange={setReps} step={1} error={repsError} />
      </div>
      {effort === "rpe" && <ChipPicker label="RPE（點一下）" options={RPE_OPTIONS} value={rpe} onChange={pickRpe} cols={5}
        target={isTop && !isTopNext ? rx.backoffRpe ?? rx.targetRpe : rx.targetRpe}
        targetDefinition={rpeDefinition(isTop && !isTopNext ? rx.backoffRpe ?? rx.targetRpe : rx.targetRpe)}
        definition={(o) => rpeDefinition(Number(o))} error={effortError} />}
      {effort === "rir" && <ChipPicker label="RIR（還能做幾下）" options={RIR_OPTIONS} value={rir} onChange={setRir} cols={6} error={effortError} />}
      {effort === "mrs" && (
        <div className="mt-3">
          <p className="mb-1 text-xs text-muted">有做到技術力竭嗎？</p>
          <div className="grid grid-cols-2 gap-2">
            {([[true, "到了"], [false, "沒到"]] as const).map(([v, l]) => (
              <button key={l} type="button" onClick={() => setMrs(v)} aria-pressed={mrs === v}
                className={`h-11 rounded-lg border text-sm font-medium ${mrs === v ? "border-transparent btn-primary text-white" : "border-line bg-card"}`}>{l}</button>
            ))}
          </div>
          <p className="mt-1.5 text-xs leading-5 text-muted">{MRS_EXPLAIN}</p>
        </div>
      )}
      {hasRange && <RangeMeter kg={Number(load)} min={rx.loadMinKg} max={rx.loadMaxKg} />}
      {(visibleSets.length > 0 || (load && reps)) && (
        <button type="button" onClick={quickAdd} disabled={busy}
          className="mt-3 w-full rounded-lg border-2 border-brand bg-white py-2 text-base font-bold text-brand disabled:opacity-50">
          ➕ {isTop && done >= 1 ? "加一組回拉" : last ? `同上一組：${pastSetLabel(effort, last)}` : "加一組（沿用輸入的重量／次數）"}
        </button>
      )}
      <div className="mt-3 grid grid-cols-2 gap-2" role="group" aria-label="這一組是正式組還是熱身組">
        {([[true, "正式組"], [false, "熱身組"]] as const).map(([v, label]) => (
          <button key={label} type="button" onClick={() => setWorking(v)} aria-pressed={working === v}
            className={`min-h-12 rounded-xl border text-base font-bold ${working === v ? "border-transparent btn-primary text-white" : "border-line bg-card"}`}>{label}</button>
        ))}
      </div>
      <div className="mt-2 flex gap-2">
        {videos.canUpload && <VideoCapture variant="icon" target={captureTarget} onDone={reload} />}
        <Btn onClick={add} disabled={busy || !canRecord} className="min-h-14 flex-1 px-6 text-lg font-bold">{busy ? (optimistic > 0 ? "✓ 已記錄" : "儲存中…") : working ? `記錄第 ${done + optimistic + pending.length + 1} 組` : "記錄這一組（熱身）"}</Btn>
      </div>
      {askVideo && videos.canUpload && <VideoCapture variant="prompt" target={captureTarget} onDone={reload} onSkip={() => setVideoPrompt(rx.id, "skip")} />}
      {error && <div className="mt-2"><ErrorList message={error} /></div>}
      {!unlimited && need - done - optimistic > 1 && (
        <ol className="mt-3 space-y-1 text-sm text-muted" aria-label="待做組數">
          {Array.from({ length: need - done - optimistic - 1 }, (_, i) => (
            <li key={i} className="flex items-center gap-2"><span aria-hidden="true" className="ml-0.5 h-2 w-2 rounded-full border border-line bg-card" />第 {done + optimistic + i + 2} 組<span className="text-xs">待做</span></li>
          ))}
        </ol>
      )}
      {adjustments.length > 0 && <SuggestionLine a={adjustments[adjustments.length - 1]} />}

      {VIDEO_ENABLED && (videos.last || videos.here.length > 0) && <UploadedVideos videos={videos} />}
    </Card>
  );
}

/** 06 左右分欄吸收版：常駐動作導覽。手機頂部橫向捲動，點按捲到該動作；狀態與組數即時更新。 */
function ExerciseNav({ data, currentRxId }: { data: DayData; currentRxId: string | null }) {
  const rxs = data.prescriptions ?? [];
  if (rxs.length === 0) return null;
  const total = rxs.reduce((n, rx) => n + rx.sets, 0);
  const doneTotal = rxs.reduce((n, rx) => n + Math.min(rx.sets, (data.sets ?? []).filter((s) => s.prescriptionId === rx.id && s.isWorking).length), 0);
  return (
    <div className="sticky rb-sticky-below-top z-10 -mx-1 rounded-2xl border border-line bg-card/95 px-2 py-2 shadow-sm backdrop-blur">
      <div className="flex items-center justify-between px-1 text-xs text-muted">
        <span className="font-semibold text-ink">動作導覽</span>
        <span className="tabular-nums">整堂 {doneTotal}/{total} 組</span>
      </div>
      <div data-noswipe className="mt-1.5 flex gap-2 overflow-x-auto pb-0.5" role="navigation" aria-label="動作導覽">
        {rxs.map((rx, i) => {
          const d = (data.sets ?? []).filter((s) => s.prescriptionId === rx.id && s.isWorking).length;
          const isDone = d >= rx.sets;
          const isCurrent = rx.id === currentRxId;
          return (
            <button key={rx.id} type="button" aria-current={isCurrent ? "true" : undefined}
              onClick={() => document.getElementById(`rx-${rx.id}`)?.scrollIntoView({ behavior: "smooth", block: "start" })}
              className={`min-h-11 shrink-0 rounded-xl border px-3 py-1.5 text-left ${isCurrent ? "border-brand bg-brand-soft" : "border-line bg-card"} ${isDone ? "opacity-60" : ""}`}>
              <span className="block whitespace-nowrap text-sm font-bold">{isDone ? "✓ " : `${i + 1}. `}{rx.exercise}</span>
              <span className="block text-xs tabular-nums text-muted">{Math.min(d, rx.sets)}/{rx.sets} 組{isCurrent ? "・進行中" : isDone ? "・完成" : ""}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** 調整建議：一行結論，點開看原因。規則代碼不顯示給學生；只呈現最新一條，避免矛盾卡片。 */
function SuggestionLine({ a }: { a: Adjustment }) {
  const [open, setOpen] = useState(false);
  const clean = a.draft.explanation.replace(/\s*[（(]R-[A-Z0-9-]+[）)]/g, "").trim();
  const first = clean.split("。")[0];
  const conclusion = a.draft.suggestedLoadKg !== null && !clean.includes("停止")
    ? `建議 ${kg(a.draft.suggestedLoadKg)} kg`
    : first ? `${first}。` : "教練系統有新的調整建議";
  return (
    <div className="mt-3 rounded-lg bg-bg text-sm">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open}
        className="flex min-h-11 w-full items-center justify-between gap-2 px-3 py-2 text-left">
        <span className="min-w-0"><span aria-hidden="true">💡 </span><b>{conclusion}</b></span>
        <span className="shrink-0 text-xs font-semibold text-brand">{open ? "收起 ▲" : "原因 ▼"}</span>
      </button>
      {open && (
        <div className="space-y-1 px-3 pb-3 text-muted">
          {a.draft.suggestedLoadKg !== null && <p>建議重量 <b className="text-ink">{kg(a.draft.suggestedLoadKg)} kg</b></p>}
          <p>{clean}</p>
          {a.coachReply && <p>教練：{a.coachReply}</p>}
        </div>
      )}
    </div>
  );
}

/**
 * 已上傳影片：預設收合為一行摘要，不占輸入課表的畫面；點開才看逐支明細。
 * 「教練會看；原檔在你的手機裡」只在明細區出現一次，不逐支重複。
 * 上一次訓練影片一併收進明細，摘要只計這堂已上傳的支數。
 */
function UploadedVideos({ videos }: { videos: RxVideos }) {
  const [open, setOpen] = useState(false);
  const summary = videos.here.length > 0
    ? `🎥 已上傳 ${videos.here.length} 支影片（教練會看）`
    : "🎥 上一次訓練影片已上傳（教練會看）";
  return (
    <div className="mt-3 border-t border-line pt-2 text-sm text-muted">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open}
        className="flex min-h-11 w-full items-center justify-between gap-2 rounded-lg px-1 py-2 text-left">
        <span className="min-w-0 break-words">{summary}</span>
        <span className="shrink-0 text-xs font-semibold text-brand">{open ? "收起 ▲" : "展開 ▼"}</span>
      </button>
      {open && (
        <div className="space-y-1 px-1 pb-1">
          {videos.here.map((v) => (
            <p key={v.id} className="break-words">🎥 已上傳：{uploadedVideoLabel(v) || "這堂的影片"}{v.note ? `（${v.note}）` : ""}</p>
          ))}
          {videos.last && (
            <p className="break-words">🎥 上一次訓練影片已上傳：{uploadedVideoLabel(videos.last) || videos.last.label}</p>
          )}
          <p className="text-xs">教練會看；原檔在你的手機裡</p>
        </div>
      )}
    </div>
  );
}

/** 回顧上週課表：點開才讀取，唯讀。 */
function ReviewLastWeek({ date }: { date: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button onClick={() => setOpen(!open)} className="w-full rounded-xl border border-line bg-card px-4 py-2.5 text-left text-sm font-medium">
        {open ? "▾ 收起上週課表" : "▸ 回顧上週課表"}
      </button>
      {open && <ReviewWeek key={date} date={date} />}
    </div>
  );
}

/** 今天的訓練筆記：學員自己寫，教練在「週期」分頁看得到。輸入停止 2 秒自動儲存。 */
function DayNote({ dayId, initial }: { dayId: string; initial: string }) {
  const [text, setText] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [state, setState] = useState<SaveState>({ kind: "idle" });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef({ text, saved });
  useEffect(() => { latest.current = { text, saved }; });

  // S7 落點：從紀錄頁「修改」跳過來時，捲到該動作（review-week.tsx 寫入 sl2_jump_rx）
  useEffect(() => {
    let rxId: string | null = null;
    try { rxId = sessionStorage.getItem("sl2_jump_rx"); sessionStorage.removeItem("sl2_jump_rx"); } catch { /* 無痕模式就只跳天，不捲動 */ }
    if (!rxId) return;
    document.getElementById(`rx-${rxId}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const doSave = useCallback(async (value: string) => {
    setState({ kind: "saving" });
    try {
      const r = await sendOrQueue({ key: `day-note:${dayId}`, method: "PUT", url: "/api/student/day-note", body: { dayId, text: value } });
      // 存檔期間又打了字：這次結果已過期，等下一輪自動儲存，不要蓋掉狀態
      if (latest.current.text !== value) return;
      setSaved(value);
      setState(r.queued ? { kind: "queued", count: 1 } : { kind: "saved", at: new Date() });
    } catch (e) {
      if (latest.current.text !== value) return;
      setState({ kind: "error", message: e instanceof ApiError ? e.message : "儲存失敗" });
    }
  }, [dayId]);

  // S8：輸入停止 2 秒自動儲存
  const onChange = (value: string) => {
    setText(value);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void doSave(value), 2000);
  };
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  // S8：離開頁面有未存內容時提示
  useEffect(() => {
    const guard = (e: BeforeUnloadEvent) => {
      if (latest.current.text !== latest.current.saved) { e.preventDefault(); e.returnValue = ""; }
    };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, []);

  const dirty = text !== saved;
  return (
    <Card>
      <h2 className="font-bold">今天的訓練筆記</h2>
      <p className="text-xs text-muted">感覺、哪裡不順、技術提醒都可以寫，教練看得到。輸入停止 2 秒自動儲存。</p>
      <textarea className={`${inputCls} mt-2`} rows={4} value={text} onChange={(e) => onChange(e.target.value)}
        placeholder="例如：蹲舉第三組底部有點晃，膝蓋沒有不舒服。" />
      <div className="mt-2 flex items-center gap-3">
        <Btn onClick={() => void doSave(text)} disabled={!dirty || state.kind === "saving"}>儲存筆記</Btn>
        {dirty && state.kind !== "saving" && state.kind !== "error"
          ? <span className="text-xs text-muted">有未儲存的變更…</span>
          : <SaveStatus state={state} onRetry={() => void doSave(text)} />}
      </div>
    </Card>
  );
}

const ZONE_STYLE: Record<Zone, string> = {
  below: "bg-slate-100 text-slate-600",
  low: "bg-green-50 text-ok",
  mid: "bg-amber-50 text-warn",
  high: "bg-brand-soft text-brand",
  above: "bg-green-50 font-bold text-ok",
};

/** 已記錄那一組的落點標籤。沒有區間時不顯示。 */
function ZoneTag({ kg: weight, min, max }: { kg: number; min: number; max: number }) {
  const pos = rangePosition(weight, min, max);
  if (!pos) return null;
  return <span className={`ml-2 rounded px-1.5 py-0.5 text-[11px] font-medium ${ZONE_STYLE[pos.zone]}`}>{pos.label}</span>;
}

/**
 * 輸入重量時，即時看這個重量落在教練設的區間哪個位置。
 * 區間只是參考，低於或超出都能記錄。
 */
function RangeMeter({ kg: weight, min, max }: { kg: number; min: number; max: number }) {
  const pos = rangePosition(weight, min, max);
  if (!pos) return null;
  return (
    <div className="mt-3 rounded-lg bg-bg p-2.5" aria-live="polite">
      <div className="flex items-center justify-between text-xs">
        <span className="text-muted">{min}</span>
        <span className={`rounded px-1.5 py-0.5 font-medium ${ZONE_STYLE[pos.zone]}`}>{kg(weight)} kg · {pos.label}{pos.zone !== "below" && pos.zone !== "above" ? `（${pos.pct}%）` : ""}</span>
        <span className="text-muted">{max}</span>
      </div>
      <div className="relative mt-2 h-2 rounded-full bg-line">
        <div className="absolute inset-y-0 left-0 rounded-full bg-brand/30" style={{ width: `${pos.pct}%` }} />
        <div className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-brand shadow" style={{ left: `${pos.pct}%` }} />
      </div>
      <div className="mt-1 flex justify-between text-[10px] text-muted"><span>低</span><span>中</span><span>高</span></div>
    </div>
  );
}

const RPE_OPTIONS = RPE_SCALE_VALUES.map(String);
const RIR_OPTIONS = ["0", "1", "2", "3", "4", "5"];

/** 重量步進選擇（A2）：存在手機，下次還記得；預設 2.5 kg，絕對不要鎖死。 */
const WEIGHT_STEP_KEY = "sl2_weight_step";
function readWeightStep(): WeightStep {
  try {
    const n = Number(window.localStorage.getItem(WEIGHT_STEP_KEY));
    return (WEIGHT_STEPS as readonly number[]).includes(n) ? (n as WeightStep) : DEFAULT_WEIGHT_STEP;
  } catch { return DEFAULT_WEIGHT_STEP; }
}
function storeWeightStep(step: WeightStep) {
  try { window.localStorage.setItem(WEIGHT_STEP_KEY, String(step)); } catch { /* 無痕模式 */ }
}

/**
 * 大按鈕步進輸入：中間可以直接打字，下面 −／＋ 一次加減 step。
 * 重量用 stepLoad（A2：0.5／1／1.25／2.5／5 kg 可選）；error 有值時紅框＋紅字（S1）。
 */
function Stepper({ label, value, onChange, step, decimal = false, placeholder, error, stepOptions, stepValue, onStepChange }: {
  label: string; value: string; onChange: (v: string) => void; step: number; decimal?: boolean; placeholder?: string;
  error?: string; stepOptions?: readonly number[]; stepValue?: number; onStepChange?: (v: number) => void;
}) {
  const bump = (d: 1 | -1) => {
    if (decimal) { onChange(String(stepLoad(Number(value) || 0, step as WeightStep, d))); return; }
    const n = Number(value) || 0;
    const next = Math.max(0, Math.round((n + d * step) * 100) / 100);
    onChange(String(next));
  };
  return (
    <div className={`rounded-xl border bg-bg p-2 ${error ? "border-red-500" : "border-line"}`}>
      <label className="block text-center text-xs text-muted">
        {label}
        <input className="mt-0.5 w-full bg-transparent text-center text-3xl font-bold tabular-nums text-ink outline-none placeholder:text-base placeholder:font-normal placeholder:text-muted"
          inputMode={decimal ? "decimal" : "numeric"} placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} />
      </label>
      <div className="mt-1 grid grid-cols-2 gap-1.5">
        <button type="button" onClick={() => bump(-1)} aria-label={`${label} 減 ${step}`} className="h-11 rounded-lg border border-line bg-card text-xl font-bold">−</button>
        <button type="button" onClick={() => bump(1)} aria-label={`${label} 加 ${step}`} className="h-11 rounded-lg border border-line bg-card text-xl font-bold">＋</button>
      </div>
      {stepOptions && onStepChange && stepValue !== undefined && (
        <div className="mt-1.5 flex justify-center gap-1" role="group" aria-label="重量每次加減多少">
          {stepOptions.map((s) => (
            <button key={s} type="button" onClick={() => onStepChange(s)} aria-pressed={stepValue === s}
              className={`min-h-7 rounded-full border px-2 text-[11px] font-semibold tabular-nums ${stepValue === s ? "border-brand bg-brand-soft text-brand" : "border-line bg-card text-muted"}`}>
              {s} kg
            </button>
          ))}
        </div>
      )}
      {error && <p className="mt-1 text-center text-xs font-medium text-red-600" role="alert">{error}</p>}
    </div>
  );
}

/**
 * 一排按鈕選 RPE／RIR，不用叫出鍵盤（S9）。
 * 點一下就選取，不靠長按；選中的值、目標值的白話定義常駐顯示在格子下方，
 * ⓘ 按鈕可展開全部定義。RIR 沒有定義，就不顯示定義列。
 */
function ChipPicker({ label, options, value, onChange, cols, target, targetDefinition, definition, error }: {
  label: string; options: string[]; value: string; onChange: (v: string) => void; cols: number;
  target?: number; targetDefinition?: string; definition?: (option: string) => string | undefined; error?: string;
}) {
  const [allOpen, setAllOpen] = useState(false);
  const selectedDefinition = definition?.(value);
  const sameAsTarget = target !== undefined && value !== "" && Number(value) === target;
  return (
    <div className="mt-3">
      <p className="mb-1.5 text-xs text-muted">{label}{target !== undefined ? <> ・ <b className="text-ink">目標 {target}</b></> : null}</p>
      <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }} role="radiogroup" aria-label={label}>
        {options.map((o) => {
          const on = Number(value) === Number(o);
          const isZeroRpe = Boolean(definition) && o === "0";
          return (
            <button key={o} type="button" role="radio" aria-checked={on}
              aria-label={isZeroRpe ? "RPE 0（低於 4 / 極輕鬆）" : undefined}
              onClick={() => onChange(o)}
              className={`h-11 rounded-lg border text-sm font-bold tabular-nums ${on ? "border-transparent btn-primary text-white" : target !== undefined && Number(o) === target ? "border-brand/60 bg-card ring-1 ring-brand/40" : "border-line bg-bg text-ink"}`}>
              {isZeroRpe ? (
                <span className="flex flex-col items-center leading-tight">
                  <span>0</span>
                  <span className={`text-[9px] font-semibold ${on ? "opacity-85" : "text-muted"}`}>&lt;4</span>
                </span>
              ) : o}
            </button>
          );
        })}
      </div>
      {selectedDefinition && (
        <div className="mt-2 whitespace-pre-line rounded-lg border border-line bg-sub px-2.5 py-2 text-xs leading-5 text-ink" role="status">
          <span className="font-bold text-brand">RPE {value}{sameAsTarget ? "（目標）" : ""}</span>：{selectedDefinition}
          {!sameAsTarget && target !== undefined && targetDefinition && (
            <p className="mt-1 border-t border-line pt-1 text-[11px] text-muted">目標 {target}：{targetDefinition}</p>
          )}
        </div>
      )}
      {error && <p className="mt-1 text-xs font-medium text-danger" role="alert">{error}</p>}
      {definition && (
        <button type="button" className="mt-1.5 text-xs font-semibold text-brand" aria-expanded={allOpen} onClick={() => setAllOpen((v) => !v)}>
          {allOpen ? "ⓘ 收起 RPE 定義" : "ⓘ RPE 定義（0 或 4 至 10）"}
        </button>
      )}
      {definition && allOpen && (
        <ul className="mt-1.5 space-y-1 rounded-lg border border-line bg-sub px-2.5 py-2 text-xs leading-5 text-ink">
          {RPE_LEVELS.map((n) => (
            <li key={n} className={target !== undefined && Math.round(target) === n ? "font-semibold text-brand" : undefined}><b className="mr-1.5 tabular-nums">{n}</b>{RPE_DEFINITIONS[n]}</li>
          ))}
        </ul>
      )}
      {target !== undefined && Number(value) > target && (
        <p role="alert" className={`mt-1.5 rounded-lg border px-2.5 py-1.5 text-sm font-semibold ${Number(value) - target >= 1 ? "border-[#ef4444]/45 bg-[#ef4444]/15 text-danger" : "border-warn/40 bg-warn/15 text-warn"}`}>
          ⚠ RPE {value} 高於目標 {target}（+{Math.round((Number(value) - target) * 10) / 10}）
        </p>
      )}
    </div>
  );
}

/** 已記錄那一組的 RPE 超過目標：高 0.5 黃色提醒，高 1 以上紅色示警。 */
function RpeOverTag({ rpe, target }: { rpe: number; target: number }) {
  const d = Math.round((rpe - target) * 10) / 10;
  if (!(d > 0)) return null;
  return <span className={`ml-2 rounded-full border px-2 py-0.5 text-[11px] font-bold ${d >= 1 ? "border-[#ef4444]/45 bg-[#ef4444]/15 text-danger" : "border-warn/40 bg-warn/15 text-warn"}`}>RPE 超標 +{d}</span>;
}

/** 今天優先：今天的課、整堂組數進度條、一顆大按鈕直接帶到正在做的動作或按「完成課表」。 */
function TodayHero({
  data,
  currentRxId,
  started,
  onStart,
  onOpenComplete,
}: {
  data: DayData;
  currentRxId: string | null;
  started: boolean;
  onStart: () => void;
  onOpenComplete: () => void;
}) {
  const day = data.day as Day;
  const rxs = data.prescriptions ?? [];
  const sets = data.sets ?? [];
  const segs: ("done" | "next" | "todo")[] = [];
  let nextMarked = false;
  for (const rx of rxs) {
    const d = sets.filter((s) => s.prescriptionId === rx.id && s.isWorking).length;
    for (let i = 0; i < rx.sets; i++) {
      if (i < d) segs.push("done");
      else if (!nextMarked) { segs.push("next"); nextMarked = true; }
      else segs.push("todo");
    }
  }
  const doneN = segs.filter((x) => x === "done").length;
  const current = rxs.find((r) => r.id === currentRxId) ?? null;
  const status = data.status?.status ?? "todo";
  const confirmedDone = Boolean(day.completedAt);
  const isSkipped = Boolean(day.skipped) || status === "skipped";
  const isHistoricalLoggedOnly =
    !confirmedDone &&
    !isSkipped &&
    status === "done" &&
    Boolean(data.date && weekStart(data.date) < weekStart(todayTaipei()));
  const go = () => {
    const el = document.getElementById(current ? `rx-${current.id}` : "day-status");
    el?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  return (
    <Card className="space-y-3">
      <div>
        <p className="text-xs text-muted">
          {data.cycle ? `${data.cycle.name}・第 ${data.cycle.weekNo} / ${data.cycle.weeks} 週・` : ""}D{data.dayNo}{data.isCurrent ? "" : "（不是現在這一天）"}
        </p>
        <h1 className="text-2xl font-bold">D{data.dayNo}{day.title && !/^D(AY)?\s*\d+$/i.test(day.title.trim()) ? `・${day.title}` : ""}</h1>
        <p className="mt-0.5 text-sm text-muted">{rxs.length} 個動作・{segs.length} 組正式組
          {confirmedDone && day.completedAt ? `・✓ ${day.completedAt.slice(5, 10).replace("-", "/")} 已完成課表` : ""}
          {isHistoricalLoggedOnly && data.status?.doneOn ? `・✓ ${data.status.doneOn.slice(5).replace("-", "/")} 歷史組數已記` : ""}
          {!confirmedDone && !isSkipped && !isHistoricalLoggedOnly && status === "done" ? "・組數已記完，待按完成課表" : ""}
          {isSkipped ? "・這天沒練" : ""}
        </p>
      </div>
      {segs.length > 0 && (
        <div>
          <div className="flex gap-[3px]" aria-label={`已完成 ${doneN} / ${segs.length} 組`}>
            {segs.map((x, i) => (
              <span key={i} className={`h-2.5 flex-1 rounded-full ${x === "done" ? "bg-ok" : x === "next" ? "bg-brand" : "bg-line"}`} />
            ))}
          </div>
          <p className="mt-1 text-right text-xs tabular-nums text-muted">{doneN} / {segs.length} 組</p>
        </div>
      )}
      {!confirmedDone && !isSkipped && !isHistoricalLoggedOnly && rxs.length > 0 && (
        <button
          type="button"
          onClick={current ? (started ? go : onStart) : onOpenComplete}
          className="btn-primary min-h-14 w-full rounded-xl text-lg font-bold text-white"
        >
          {current ? (doneN === 0 ? "開始訓練" : `繼續：${current.exercise}`) : "完成課表"}
        </button>
      )}
    </Card>
  );
}

/** 一個動作在整週預覽裡的一行：背蹲 4×5・目標 RPE 8・100–110 kg；Top set 寫成 Top＋回拉。 */
function planItemLine(x: WeekPlanItem): string {
  const scheme = x.scheme === "topset" && x.isMain && x.sets >= 2
    ? `Top ${x.topSetReps ?? x.reps} 下＋回拉 ${x.sets - 1}×${x.reps}${x.backoffPct ? `（${x.backoffPct}%）` : ""}`
    : `${x.sets}×${x.reps}`;
  const load = x.loadMaxKg > 0 ? `・${x.loadMinKg === x.loadMaxKg ? kg(x.loadMinKg) : `${kg(x.loadMinKg)}–${kg(x.loadMaxKg)}`} kg` : "";
  return `${scheme}・${targetLabel(x.effort, x.targetRpe, x.targetRir)}${load}`;
}

/** 整週預覽：這週每天要練什麼，唯讀；點某一天就切到那天。還沒開始訓練時預設展開。 */
function WeekPlanCard({ days, selectedId, defaultOpen, onPick }: { days: WeekPlanDay[]; selectedId: string; defaultOpen: boolean; onPick: (id: string) => void }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <Card className="space-y-2">
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex w-full items-center justify-between text-left">
        <span className="font-semibold">這週的課表</span>
        <span className="text-xs text-muted">{open ? "▾ 收起" : `▸ 看整週（${days.length} 天）`}</span>
      </button>
      {open && (
        <ol className="space-y-2">
          {days.map((d) => (
            <li key={d.id} className={`rounded-lg border px-3 py-2 ${d.id === selectedId ? "border-brand/60 bg-brand-soft" : "border-line"}`}>
              <button type="button" onClick={() => onPick(d.id)} className="flex w-full items-center justify-between gap-2 text-left">
                <span className="min-w-0 break-words font-semibold">D{d.dayNo}{d.title ? `・${d.title}` : ""}</span>
                <span className="shrink-0 text-xs text-muted">
                  {d.skipped || d.status === "skipped"
                    ? "沒練"
                    : d.completedAt
                      ? "✓ 已完成課表"
                      : d.status === "done"
                        ? "組數已記・待完課"
                        : d.id === selectedId
                          ? "現在看的這天"
                          : "點開這天"}
                </span>
              </button>
              {d.items.length === 0 ? <p className="mt-1 text-xs text-muted">這天還沒有動作</p> : (
                <ul className="mt-1 space-y-0.5 text-sm">
                  {d.items.map((x, i) => (
                    <li key={i} className="flex gap-2">
                      <span className={`min-w-0 shrink-0 ${x.isMain ? "font-semibold" : ""}`}>{x.exercise}</span>
                      <span className="min-w-0 text-xs leading-5 text-muted">{planItemLine(x)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}
