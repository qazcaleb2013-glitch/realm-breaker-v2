"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import { dropIndex, moveItem } from "@/lib/reorder";
import { usePersonalModel } from "@/components/rpe-table-card";
import { prescribeKg, type PersonalModel } from "@/lib/personal-model";
import { liftOf } from "@/lib/analytics";
import { useStudents } from "@/components/student-picker";
import { Btn, Card, ErrorList, Fold, inputCls, Skeleton } from "@/components/shell";
import { weekStart } from "@/lib/dates";
import { api, ApiError, useRemote } from "@/lib/client";
import { VideoToggle } from "@/components/video";
import { RecoveryCard } from "@/components/insights-panel";
import { CompetitionBanner } from "@/components/competitions-panel";
import { isLastCycleWeek, MAX_CYCLE_WEEKS, newCyclePrefill } from "@/lib/cycles";
import { RpeAccuracyCard } from "@/components/rpe-accuracy-card";
import { ProgressionCurveCard } from "@/components/progression-curve-card";
import { DeloadCard } from "@/components/deload-card";
import { SheetImport } from "@/components/sheet-import";
import { CycleChart } from "@/components/cycle-chart";
import { addDays, todayTaipei } from "@/lib/dates";
import { cycleOptionLabel, fmtDate, PLAN_WEEK_KEY, readStoredWeek, startWeekWarnings, weekRange, writeStoredWeek, type CycleRef, type StoredWeeks } from "@/lib/plan-nav";
import { displayDayTitle } from "@/lib/program";
import type { PlanItemInput } from "@/lib/plan";
import { WeekGlance, WeightAdjust } from "@/components/plan-tools";
import { PlanAiEvaluationPanel, type PlanAiEvaluationsBundle } from "@/components/ai-weekly-evaluation";
import { WeekCompareCard } from "@/components/week-compare-card";
import { adjustRange } from "@/lib/weight-adjust";
import type { ExerciseDef } from "@/lib/exercise-library";
import { targetLabel } from "@/lib/effort";
import { ConfirmDialog } from "@/components/save-status";
import { CYCLE_PCT, isValidRpeValue, LOAD_KG, PLAN_SETS, REPS, RPE_SCALE_VALUES, validateCyclePct, validatePlanTitle } from "@/lib/input-validation";
import { ExerciseCombobox } from "@/components/exercise-combobox";
import { ExercisePickerSheet } from "@/components/exercise-picker-sheet";
import {
  ExerciseInfoButton,
  ExerciseQuickSheet,
  type ExerciseQuickSheetTarget,
} from "@/components/exercise-quick-sheet";
import { useLongPress } from "@/components/use-long-press";
import type { SearchResultItem } from "@/lib/exercise-catalog";
import type { CustomExerciseEntry } from "@/lib/types";
import { findDef } from "@/lib/exercise-library";
import { CURVE, CURVE_STATUS_LABEL, LIFT_LABEL, type CurveReport, type CurveStatus, type LiftCurve } from "@/lib/progression-curve";
import { MODE_LABEL, profileText, setsText, type ModeKind } from "@/lib/progression-mode";
import { VIDEO_ENABLED } from "@/lib/features";
import type { LastWeekStat } from "@/lib/last-week-stats";
import type { DayIntensity, SameDayRef, WeekResponse } from "@/lib/week-response";

/** 排課參考：上一週每個動作的正式組平均重量與 Top set（以動作名稱對應）。 */
const LastWeekCtx = createContext<Record<string, LastWeekStat>>({});
/** 上週同一天：這週日期 → 上週同一個 D（D1 對 D1、D2 對 D2）的各動作強度。 */
type SameDayMap = Record<string, SameDayRef>;
const SameDayCtx = createContext<SameDayMap>({});
/** 只接受完整的對照資料；格式不對（例如手機裡留著舊版存的資料）就當作沒有，不讓畫面當掉。 */
function sameRef(x: SameDayRef | undefined): SameDayRef | undefined {
  if (!x || typeof x.dayNo !== "number" || !Array.isArray(x.planned) || !x.items || typeof x.items !== "object") return undefined;
  return x;
}

const signed = (v: number) => `${v > 0 ? "+" : ""}${v}`;
/** 「Top 150 × 5 @8（目標 7.5）・平均 145 kg・4 組・估 1RM 182」 */
function intensityText(x: DayIntensity): string {
  const rpe = x.top.rpe != null ? ` @${x.top.rpe}` : "";
  const target = x.top.targetRpe != null && x.top.rpe != null ? `（目標 ${x.top.targetRpe}）` : "";
  const e1 = x.e1rm != null ? `・估 1RM ${x.e1rm}` : "";
  return `Top ${x.top.kg} × ${x.top.reps}${rpe}${target}・平均 ${x.avgKg} kg・${x.sets} 組${e1}`;
}

/**
 * 排課參考：先看「上週同一天」這個動作的強度；上週同一天沒有這個動作，才退回整週的平均和 Top set。
 * always：編輯中，沒資料也說一聲。
 */
function LastWeekLine({ exercise, dayDate, always }: { exercise: string; dayDate?: string; always?: boolean }) {
  const map = useContext(LastWeekCtx);
  const same = useContext(SameDayCtx);
  const name = exercise.trim();
  const sd = dayDate ? sameRef(same[dayDate]) : undefined;
  const hit = sd?.items[name];
  const week = lastWeekText(map[name]);
  if (sd && hit) {
    return (
      <>
        <p className="text-xs text-muted">上週 D{sd.dayNo}：{intensityText(hit)}</p>
        {always && week && <p className="text-xs text-muted">{week}</p>}
      </>
    );
  }
  // 上週同一個 D 對不到：說清楚是哪種情況，整週的數字只當參考
  const why = !sd || !name ? null
    : !sd.date ? `上週沒有 D${sd.dayNo}`
    : sd.planned.includes(name) ? `上週 D${sd.dayNo} 有排這個動作，但沒有記錄`
    : `上週 D${sd.dayNo} 沒有排這個動作`;
  if (!why && !week) return always && name ? <p className="text-xs text-muted">上週沒有這個動作的紀錄</p> : null;
  return (
    <>
      {why && <p className="text-xs text-muted">{why}</p>}
      {week && <p className="text-xs text-muted">{week}</p>}
    </>
  );
}

function CompareLine({ now, dayDate, exercise }: { now: DayIntensity | undefined; dayDate: string; exercise: string }) {
  const same = useContext(SameDayCtx);
  const sd = sameRef(same[dayDate]);
  const c = compareText(now, sd?.items[exercise.trim()], sd?.dayNo);
  return c ? <p className={`text-xs ${c.tone}`}>{c.text}</p> : null;
}

/** 這次和上週同一天比：估 1RM 變化、RPE 偏差。沒得比就 null。 */
function compareText(now: DayIntensity | undefined, before: DayIntensity | undefined, dayNo?: number): { text: string; tone: string } | null {
  if (!now || !before) return null;
  const parts: string[] = [];
  let tone = "text-muted";
  if (now.e1rm != null && before.e1rm != null && before.e1rm > 0) {
    const d = Math.round(((now.e1rm - before.e1rm) / before.e1rm) * 1000) / 10;
    parts.push(`估 1RM ${before.e1rm} → ${now.e1rm}（${signed(d)}%）`);
    tone = d >= 0 ? "text-[var(--text-secondary)]" : "text-[var(--accent)]";
  }
  if (now.rpeGap != null) parts.push(`正式組比目標 RPE ${now.rpeGap === 0 ? "剛好" : `${now.rpeGap > 0 ? "高" : "低"} ${Math.abs(now.rpeGap)}`}`);
  return parts.length ? { text: `和上週 D${dayNo ?? ""} 比：${parts.join(" · ")}`, tone } : null;
}

const TONE_CLS: Record<"good" | "warn" | "info", string> = {
  good: "text-[var(--text-primary)]",
  warn: "text-[var(--accent)]",
  info: "text-[var(--text-muted)]",
};

/** 排課時看的「這週反應」：恢復數據和各主項的適應狀況。只陳述，不改課表。 */
function WeekResponseCard({ r }: { r: WeekResponse }) {
  const head = `${r.inProgress ? "這週到目前" : `${dayLabel(r.weekStart)} 那週`}的反應`;
  const metric = (m: WeekResponse["recovery"][number]) => {
    const base = m.base != null && m.diff != null
      ? `（前 3 週 ${m.base}，${m.key === "hrv" ? `${signed(m.diff)}%` : `${signed(m.diff)}${m.unit === "/5" ? "" : ` ${m.unit}`}`}）`
      : "（之前沒有資料可比）";
    return <li key={m.key} className={TONE_CLS[m.tone]}>{m.tone === "warn" ? "⚠ " : ""}{m.label} {m.now}{m.unit === "/5" ? "/5" : ` ${m.unit}`}{base}・填了 {m.days} 天</li>;
  };
  return (
    <Card className="text-sm">
      <p className="font-semibold">{head}</p>
      <p className="mt-2 text-xs font-semibold text-muted">恢復</p>
      {r.recovery.length
        ? <ul className="mt-0.5 space-y-0.5 text-xs">{r.recovery.map(metric)}</ul>
        : <p className="mt-0.5 text-xs text-muted">這週沒有填靜態心跳、HRV、睡眠或痠痛（學員在「今天」頁的每日狀態填）。</p>}
      <p className="mt-2 text-xs font-semibold text-muted">適應</p>
      {r.lifts.length ? (
        <ul className="mt-0.5 space-y-1 text-xs">
          {r.lifts.map((l) => (
            <li key={l.lift}>
              <span className={`font-semibold ${TONE_CLS[l.tone]}`}>{l.label}：{l.statusLabel}</span>
              {l.e1rmChangePct != null && <span className="text-muted">・估 1RM 比前一週 {signed(l.e1rmChangePct)}%</span>}
              {l.notes.length > 0 && <span className="block text-muted">{l.notes.join("；")}</span>}
            </li>
          ))}
        </ul>
      ) : <p className="mt-0.5 text-xs text-muted">這週主項還沒有紀錄。</p>}
      <p className="mt-2 text-[11px] text-muted">只是參考，課表由你決定。恢復和前 3 週平均比：靜態心跳高 {CURVE.recovery.rhrRiseBpm} bpm、HRV 低 {CURVE.recovery.hrvDropPct}%、睡眠少 {CURVE.recovery.sleepDropH} 小時以上會標 ⚠。</p>
    </Card>
  );
}

/** 「上週：平均 141.7 kg（3 組）・Top set 150 × 3 @8.5」；上週沒做就是 null。 */
function lastWeekText(stat: LastWeekStat | undefined): string | null {
  if (!stat) return null;
  const rpe = stat.top.rpe > 0 ? ` @${stat.top.rpe}` : "";
  return `上週整週：平均 ${stat.avgKg} kg（${stat.sets} 組）・Top set ${stat.top.kg} kg × ${stat.top.reps}${rpe}`;
}


/** 學員實際做了什麼（伺服器算好給看板用；存檔時不會用到）。 */
interface Actual { done: number; best: { kg: number; reps: number; rpe: number } | null }
/** uid：只在畫面上用的穩定 key，讓調換順序時每個動作的編輯狀態跟著動作走；不會存進資料。 */
type ItemDraft = PlanItemInput & { uid?: string; logged?: boolean; lastVideo?: { id: string; label: string } | null; hint?: Hint | null; actual?: Actual };
interface DayDraft { date: string; title: string; isD2: boolean; items: ItemDraft[]; status?: "todo" | "done" | "skipped"; intensity?: Record<string, DayIntensity> }
interface Progression { stepRangePct: { squat: [number, number]; bench: [number, number]; deadlift: [number, number] } }
interface CycleInfo { id: string; name: string; startWeek: string; weeks: number; weekNo: number; progression?: Progression }
const DEFAULT_PROG: Progression = { stepRangePct: { squat: [0, 2.5], bench: [0, 2.5], deadlift: [0, 2.5] } };
interface Hint { basis: "actual" | "plan"; baseKg: number; topKg: number | null; step: [number, number]; suggested: { min: number; max: number } }

/** C3：整數欄位範圍錯誤（組數／次數／Top 次數／回拉 %／最多加組）。 */
function intRangeError(raw: string, v: number | undefined, min: number, max: number, noun: string): string | undefined {
  if (raw.trim() === "") return `請填${noun}`;
  if (v === undefined) return `${noun}需要是數字`;
  if (!Number.isInteger(v)) return `${noun}要是整數`;
  if (v < min || v > max) return `${noun}需在 ${min} 至 ${max}`;
  return undefined;
}
/** C3：重量區間欄位錯誤（0 至 700 kg，下限 ≤ 上限）。other 是同一區間的另一端。 */
function loadRangeError(raw: string, v: number | undefined, other: number, isMin: boolean): string | undefined {
  if (raw.trim() === "") return "請填重量";
  if (v === undefined) return "重量需要是數字";
  if (v < LOAD_KG.min || v > LOAD_KG.max) return `重量需在 ${LOAD_KG.min} 至 ${LOAD_KG.max} kg`;
  if (isMin && v > other) return "下限不能高於上限";
  if (!isMin && v < other) return "上限不能低於下限";
  return undefined;
}

/** 小數輸入（RPE、重量）：保留打字中的草稿（例如「6.」「80.5」），否則小數點會被立刻吃掉。
 * C3：非數字不寫入 state；validate 回傳錯誤就即時紅框＋欄位旁小字，並透過 onError 往上報。 */
function DecimalInput({ value, onCommit, placeholder, id, error, validate, onError }: {
  value: number | undefined; onCommit: (v: number | undefined) => void; placeholder?: string; id?: string;
  error?: string; validate?: (raw: string, v: number | undefined) => string | undefined;
  onError?: (msg: string | undefined) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <span className="block">
      <input
        id={id}
        className={`${inputCls} ${error ? "border-brand ring-1 ring-brand" : ""}`}
        inputMode="decimal"
        placeholder={placeholder}
        aria-invalid={!!error}
        value={draft ?? (value === undefined ? "" : String(value))}
        onChange={(e) => {
          const t = e.target.value;
          setDraft(t);
          const v = t === "" ? undefined : Number(t);
          const finite = v !== undefined && Number.isFinite(v);
          if (t === "") onCommit(undefined);
          else if (finite) onCommit(v);
          // 非數字不寫入 state；validate 會報「需要是數字」
          onError?.(validate?.(t, finite ? v : undefined));
        }}
        onBlur={() => setDraft(null)}
      />
      {error && <span className="mt-0.5 block text-[11px] text-brand">{error}</span>}
    </span>
  );
}

/** C3：整數輸入（組數、次數、Top 次數、回拉 %、最多加組、RIR）：非數字不寫入 state，
 * 超範圍也不寫入（畫面留著打的字），即時紅框＋欄位旁小字，並透過 onError 往上報。 */
function IntInput({ value, onCommit, id, error, validate, onError }: {
  value: number; onCommit: (v: number) => void; id?: string;
  error?: string; validate: (raw: string, v: number | undefined) => string | undefined;
  onError?: (msg: string | undefined) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <span className="block">
      <input
        id={id}
        className={`${inputCls} ${error ? "border-brand ring-1 ring-brand" : ""}`}
        inputMode="numeric"
        aria-invalid={!!error}
        value={draft ?? String(value)}
        onChange={(e) => {
          const t = e.target.value;
          setDraft(t);
          if (t.trim() === "" || !/^-?\d+$/.test(t.trim())) { onError?.(validate(t, undefined)); return; }
          const v = Number(t);
          const msg = validate(t, v);
          onError?.(msg);
          if (!msg) onCommit(v);
        }}
        onBlur={() => setDraft(null)}
      />
      {error && <span className="mt-0.5 block text-[11px] text-brand">{error}</span>}
    </span>
  );
}

/** 教練常用自訂動作清單（由 GET /api/coach/library 與 PUT /api/coach/plan 同步更新）。 */
const CustomExercisesCtx = createContext<CustomExerciseEntry[]>([]);

/** 統一 RPE 選擇器（0 代表低於 4，以及 4 至 10 級距 0.5）；若既有舊課表含小於 4 的數值，仍照常顯示不報錯。 */
function RpeSelect({
  value, onChange, id, allowBlank, blankLabel,
}: {
  value: number | undefined;
  onChange: (v: number | undefined) => void;
  id?: string;
  allowBlank?: boolean;
  blankLabel?: string;
}) {
  const hasLegacy = value !== undefined && !RPE_SCALE_VALUES.includes(value as (typeof RPE_SCALE_VALUES)[number]);
  return (
    <select
      id={id}
      className={`${inputCls} tabular-nums`}
      value={value === undefined ? "" : String(value)}
      onChange={(e) => {
        const raw = e.target.value;
        onChange(raw === "" ? undefined : Number(raw));
      }}
    >
      {allowBlank && <option value="">{blankLabel ?? "沿用預設"}</option>}
      {hasLegacy && <option value={String(value)}>{value}（既有紀錄）</option>}
      {RPE_SCALE_VALUES.map((v) => (
        <option key={v} value={String(v)}>
          {v === 0 ? "0（低於 4）" : String(v)}
        </option>
      ))}
    </select>
  );
}

let uidSeq = 0;
const newUid = () => `u${++uidSeq}`;
const withUid = (it: ItemDraft): ItemDraft => ({ ...it, uid: it.uid ?? it.id ?? newUid() });
const blank = (): PlanItemInput => ({
  exercise: "", isMain: false, sets: 3, reps: 8, targetRpe: 7.5, effort: "rpe", loadMinKg: 0, loadMaxKg: 0,
  plannedKg: 0, volumeMode: "anchored", maxExtraSets: 0, note: "",
});

/**
 * 一週的課表：看這週每天排了什麼、學員做了多少，哪天要改就在那天上面改、按「儲存」就生效。
 * - 排課頁：可以換學員、開新週期、看推進策略與週期設定。
 * - 學員頁「本週」分頁（fixedStudentId）：固定一位學員，打開就是今天這一週，只留看課和改課。
 */
export function PlanWeek({ initialStudentId = "", fixedStudentId, initialWeek, onUnsavedChange }: { initialStudentId?: string; fixedStudentId?: string; initialWeek?: string; onUnsavedChange?: (unsaved: boolean) => void }) {
  const embedded = !!fixedStudentId;
  const { students } = useStudents();
  const [lib, setLib] = useState<ExerciseDef[]>([]);
  const [customExercises, setCustomExercises] = useState<CustomExerciseEntry[]>([]);
  useEffect(() => {
    api<{ library: ExerciseDef[]; customExercises?: string[]; customExerciseItems?: CustomExerciseEntry[] }>("/api/coach/library")
      .then((r) => {
        setLib(r.library);
        if (Array.isArray(r.customExerciseItems)) setCustomExercises(r.customExerciseItems);
        else if (Array.isArray(r.customExercises)) {
          setCustomExercises(
            r.customExercises.map((name) => ({ coachId: "", name, lastUsedAt: "", count: 1 })),
          );
        }
      })
      .catch(() => undefined);
  }, []);
  const [picked, setPicked] = useState(initialStudentId);
  const today = todayTaipei();
  // 每位學員各自記住正在看的週；null = 讓伺服器挑「學員目前做到的那一週」。
  // 排課頁也存在手機裡 12 小時，切換學員或重新整理後回到同一週，不會跳回舊週期像課表不見了。
  // 學員頁「本週」分頁一律從今天這一週開始，不記。
  const [weekMap, setWeekMap] = useState<Record<string, string | null>>({});
  const studentId = fixedStudentId || picked || students?.[0]?.id || "";
  const week = studentId in weekMap ? weekMap[studentId] : embedded ? (initialWeek ?? weekStart(today)) : loadStoredWeek(studentId);
  const setWeek = (w: string | null) => {
    setWeekMap((m) => ({ ...m, [studentId]: w }));
    if (!embedded) saveStoredWeek(studentId, w);
  };
  const { data, error, reload } = useRemote(
    () => (studentId ? api<{ week: string; days: DayDraft[]; cycle: CycleInfo | null; lastWeek?: Record<string, LastWeekStat>; sameDay?: SameDayMap; response?: WeekResponse; aiEvaluations?: PlanAiEvaluationsBundle }>(`/api/coach/plan?studentId=${studentId}${week ? `&week=${week}` : ""}`) : Promise.resolve({ week: "", days: [], cycle: null, lastWeek: {} })),
    `${studentId}|${week ?? "auto"}`,
  );
  /** C4：PlanEditor 回報有沒有未儲存變更；切換學員／週之前先攔截。 */
  const [unsaved, setUnsaved] = useState(false);
  useEffect(() => { onUnsavedChange?.(unsaved); }, [unsaved, onUnsavedChange]);
  const [pendingSwitch, setPendingSwitch] = useState<{ studentId?: string; week?: string; action?: "extend" | "newCycle" } | null>(null);
  /** 頂部「＋ 開新週期」表單開關；延長一週的進行中與錯誤狀態。 */
  const [creatingCycle, setCreatingCycle] = useState(false);
  const [extending, setExtending] = useState(false);
  const [extendError, setExtendError] = useState("");
  /** 這位學員的所有週期：給「跳到週期」選單和開新週期的起點提醒用。 */
  const [cycleVer, setCycleVer] = useState(0);
  /** 存了課表就加一，讓「和前一週比」重算 */
  const [savedVer, setSavedVer] = useState(0);
  const { data: cycleList } = useRemote(
    () => (studentId ? api<{ cycles: CycleRef[] }>(`/api/coach/cycles?studentId=${studentId}`).then((r) => r.cycles) : Promise.resolve([] as CycleRef[])),
    `cycles|${studentId}|${data?.cycle?.id ?? ""}|${cycleVer}`,
  );
  // 記住的週已經不在任何週期裡（週期被刪或改了）：改回自動挑週，不要停在空白頁
  const staleWeek = !!(data && !data.cycle && week && cycleList && cycleList.length > 0);
  if (staleWeek) {
    setWeekMap((m) => ({ ...m, [studentId]: null }));
    if (!embedded) saveStoredWeek(studentId, null);
  }

  const curWeek = week ?? data?.week ?? "";
  const { data: curve } = useRemote(
    () => (studentId && curWeek ? api<CurveReport>(`/api/coach/curve?studentId=${studentId}&week=${curWeek}`) : Promise.resolve(undefined as unknown as CurveReport)),
    `curve|${studentId}|${curWeek}`,
  );
  if (!students && !embedded) return <Skeleton />;
  if (!studentId) return <Card className="text-center text-muted">目前沒有學員。</Card>;
  const cur = curWeek;
  const cycle = data?.cycle ?? null;
  const pick = (id: string) => { setPicked(id); };
  const requestPick = (id: string) => {
    if (unsaved && id !== studentId) setPendingSwitch({ studentId: id });
    else pick(id);
  };
  const requestWeek = (w: string) => {
    if (unsaved) setPendingSwitch({ week: w });
    else setWeek(w);
  };
  /** 開新週期／延長一週都會離開目前這週：有未儲存草稿先攔截（C4），不要洗掉。 */
  const requestNewCycle = () => {
    if (unsaved) setPendingSwitch({ action: "newCycle" });
    else setCreatingCycle(true);
  };
  const doExtend = async () => {
    if (!cycle || !cur || extending) return;
    setExtending(true); setExtendError("");
    try {
      const r = await api<{ week: string }>("/api/coach/cycles/extend", {
        body: { studentId, cycleId: cycle.id, week: cur },
      });
      setWeek(r.week);
      reload();
    } catch (e) {
      setExtendError(e instanceof ApiError ? e.message : "延長失敗，請再試一次");
    }
    setExtending(false);
  };
  const requestExtend = () => {
    if (unsaved) setPendingSwitch({ action: "extend" });
    else void doExtend();
  };

  return (
    <div className="space-y-3 pb-6">
      {/* 1. 排課頁單列頂部控制列（對照 hybrid/coach-plan.html：>=44px 觸控鍵） */}
      {!embedded && students && (
        <div className="space-y-2 border-b border-[var(--rule)] pb-3 pt-2">
          <div className="flex items-center justify-between gap-2">
            <div className="relative inline-flex min-h-[44px] max-w-[168px] items-center">
              <select
                aria-label="選擇學員"
                value={studentId}
                onChange={(e) => requestPick(e.target.value)}
                className="min-h-[44px] max-w-[168px] appearance-none truncate bg-transparent pr-10 text-[20px] font-semibold tracking-[-0.015em] text-[var(--text-primary)] outline-none"
              >
                {students.map((s) => (
                  <option key={s.id} value={s.id} className="bg-[var(--bg)] text-[var(--text-primary)]">
                    {s.name}
                  </option>
                ))}
              </select>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute right-0 inline-flex h-[30px] w-[30px] items-center justify-center rounded-[9px] border border-[var(--border-control)] bg-[var(--surface-control)] text-[var(--text-secondary)]"
              >
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M6 9l6 6 6-6" />
                </svg>
              </span>
            </div>

            {cycle ? (
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  aria-label="上一週"
                  disabled={cycle.weekNo <= 1}
                  onClick={() => requestWeek(addDays(cur, -7))}
                  className="rb-touch-btn h-[44px] w-[44px] disabled:opacity-30"
                >
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M15 6l-6 6 6 6" />
                  </svg>
                </button>
                <span className="min-w-[58px] text-center font-mono text-[13px] font-semibold tabular-nums text-[var(--text-primary)]">
                  W{cycle.weekNo} / {cycle.weeks}
                </span>
                <button
                  type="button"
                  aria-label="下一週"
                  disabled={isLastCycleWeek(cycle.weekNo, cycle.weeks)}
                  onClick={() => requestWeek(addDays(cur, 7))}
                  className="rb-touch-btn h-[44px] w-[44px] disabled:opacity-30"
                >
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M9 6l6 6-6 6" />
                  </svg>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={requestNewCycle}
                className="rb-touch-btn px-3.5 text-[12.5px] font-medium text-[var(--text-primary)]"
              >
                ＋ 建立週期
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[var(--text-muted)]">
            <span className="min-w-0 truncate">
              {cycle ? `${cycle.name}${cur ? ` · ${weekRange(cur, today)}` : ""}` : "尚未建立訓練週期"}
            </span>
            <div className="flex items-center gap-2">
              {cycle && isLastCycleWeek(cycle.weekNo, cycle.weeks) && (
                <button
                  type="button"
                  disabled={extending}
                  onClick={requestExtend}
                  className="font-medium text-[var(--accent)] hover:underline disabled:opacity-50"
                >
                  {extending ? "延長中…" : "延長一週"}
                </button>
              )}
              {cycleList && cycleList.length > 1 && (
                <select
                  aria-label="跳到週期"
                  value={cycle?.id ?? ""}
                  onChange={(e) => {
                    const t = cycleList.find((c) => c.id === e.target.value);
                    if (t) requestWeek(t.startWeek);
                  }}
                  className="min-h-[34px] rounded-[10px] border border-[var(--border-control)] bg-[var(--surface-control)] px-2 text-[11.5px] font-medium text-[var(--text-primary)]"
                >
                  {!cycle && <option value="">選擇週期</option>}
                  {[...cycleList].reverse().map((c) => (
                    <option key={c.id} value={c.id}>
                      {cycleOptionLabel(c, today)}
                    </option>
                  ))}
                </select>
              )}
              {cycle && (
                <button
                  type="button"
                  onClick={requestNewCycle}
                  className="font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  ＋ 開新週期
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 排課頁內嵌完整「AI 週評估」可收合區塊（選中學員與週次下方、課表編輯區上方） */}
      {!embedded && data?.aiEvaluations && (
        <PlanAiEvaluationPanel
          key={`aieval-${studentId}`}
          studentId={studentId}
          currentWeek={cur}
          bundle={data.aiEvaluations}
          onRefresh={reload}
        />
      )}

      {/* 學員頁「本週」內嵌模式維持精簡週次導覽 */}
      {embedded && cycle && (
        <div className="flex items-center justify-between gap-2">
          <Btn variant="ghost" disabled={cycle.weekNo <= 1} onClick={() => requestWeek(addDays(cur, -7))} className="px-3 text-xs">
            ‹ 上一週
          </Btn>
          <div className="text-center">
            <b className="font-mono text-base tabular-nums">W{cycle.weekNo}</b>
            <span className="text-xs text-muted"> / {cycle.weeks} · {cycle.name}</span>
            {cur && <p className="text-[11px] text-muted">{weekRange(cur, today)}</p>}
          </div>
          <Btn variant="ghost" disabled={isLastCycleWeek(cycle.weekNo, cycle.weeks)} onClick={() => requestWeek(addDays(cur, 7))} className="px-3 text-xs">
            下一週 ›
          </Btn>
        </div>
      )}

      <CompetitionBanner key={`cb-${studentId}`} studentId={studentId} week={cur || undefined} />

      {embedded && (
        <a href={`/coach/plan?studentId=${studentId}`} className="block text-xs text-muted underline-offset-2 hover:text-ink hover:underline">
          開新週期、延長週期、推進策略、週期設定 → 到「排課」頁
        </a>
      )}
      {extendError && <p role="alert" className="text-sm text-[var(--accent)]">{extendError}</p>}
      {creatingCycle && (
        <CycleCard
          key={`new-${studentId}|${cycle?.id ?? "none"}`}
          studentId={studentId}
          cycle={cycle}
          cycles={cycleList ?? []}
          create
          onCancel={() => setCreatingCycle(false)}
          onChanged={(startWeek) => {
            setCreatingCycle(false);
            if (startWeek) setWeek(startWeek);
            setCycleVer((v) => v + 1);
            reload();
          }}
        />
      )}
      {!embedded && data && !cycle && <CycleCard key={`${studentId}|none|0`} studentId={studentId} cycle={cycle} cycles={cycleList ?? []} onChanged={(startWeek) => { setWeek(startWeek ?? null); setCycleVer((v) => v + 1); reload(); }} />}

      <StrategyCtx.Provider value={{ report: curve ?? null, lib }}>
        {!data ? (error ? <p className="text-center text-muted">{error}</p> : <Skeleton />) : !cycle ? (
          <Card className="text-sm text-muted">{embedded ? "這週不在任何訓練週期裡。到「排課」頁先建立週期（例如 12 週），才能排每一週的課。" : "先建立這位學員的訓練週期（例如 12 週），才能排每一週的課。"}</Card>
        ) : data.days.length === 0 ? (
          <EmptyWeek studentId={studentId} week={cur} cycle={cycle} onLoaded={reload} />
        ) : (
          <LastWeekCtx.Provider value={data.lastWeek ?? {}}><SameDayCtx.Provider value={data.sameDay ?? {}}><CustomExercisesCtx.Provider value={customExercises}>
            <PlanEditor
              key={`${studentId}|${cur}|${JSON.stringify(data.days).length}`}
              studentId={studentId}
              week={cur}
              cycle={cycle}
              embedded={embedded}
              initial={data.days}
              lib={lib}
              onReload={reload}
              onDirtyChange={setUnsaved}
              onSaved={(nextCustom) => {
                setSavedVer((v) => v + 1);
                if (Array.isArray(nextCustom)) setCustomExercises(nextCustom);
              }}
            />
          </CustomExercisesCtx.Provider></SameDayCtx.Provider></LastWeekCtx.Provider>
        )}
      </StrategyCtx.Provider>

      {/* 推進建議與本週反應（置於課表下方，首屏直接看課表動作） */}
      {cycle && cur && (
        <PlanInsightStrip
          key={`ins-${studentId}-${cur}`}
          weekLabel={`W${cycle.weekNo}`}
          report={curve}
          response={data?.response}
          embedded={embedded}
          deloadNode={
            !embedded && cycle.weekNo < cycle.weeks ? (
              <DeloadCard key={`dl-${studentId}`} studentId={studentId} nextWeek={addDays(cur, 7)} nextLabel={`W${cycle.weekNo + 1}`} onApplied={reload} />
            ) : null
          }
        />
      )}
      {cycle && data && data.days.length > 0 && <WeekCompareCard studentId={studentId} week={cur} version={`${savedVer}|${JSON.stringify(data.days).length}`} />}
      {!embedded && cycle && (
        <Fold title="排課參考數據" sub="恢復、RPE 準確度、推進曲線、週期圖">
          <RecoveryCard key={`rc-${studentId}`} studentId={studentId} />
          <RpeAccuracyCard key={`ra-${studentId}`} studentId={studentId} />
          {cur && <ProgressionCurveCard key={`pc-${studentId}-${cur}`} studentId={studentId} week={cur} />}
          <CycleChart cycleId={cycle.id} weekNo={cycle.weekNo} version={String(JSON.stringify(data?.days ?? []).length)} />
        </Fold>
      )}
      {!embedded && cycle && data && (
        <Fold title="週期設定與匯入" sub="週期長度、推進區間、從試算表匯入">
          <CycleCard key={`${studentId}|${cycle.id}|${cycle.weeks}`} studentId={studentId} cycle={cycle} cycles={cycleList ?? []} onChanged={() => { setWeek(null); setCycleVer((v) => v + 1); reload(); }} />
          {cur && <SheetImport key={`si-${studentId}-${cur}`} studentId={studentId} week={cur} weekLabel={`W${cycle.weekNo}`} onDone={reload} />}
        </Fold>
      )}
      {/* C4：切換學員／週之前攔截未儲存變更；確認才切換，取消就留下來 */}
      <ConfirmDialog
        open={pendingSwitch !== null}
        title="有還沒儲存的變更"
        body="這週的課表有還沒儲存的修改，現在切換會遺失。確定要捨棄這些修改並切換嗎？"
        confirmLabel="捨棄變更並切換"
        cancelLabel="留下來"
        onConfirm={() => {
          const p = pendingSwitch;
          setPendingSwitch(null); setUnsaved(false);
          if (!p) return;
          if (p.action === "extend") void doExtend();
          else if (p.action === "newCycle") setCreatingCycle(true);
          else if (p.studentId) pick(p.studentId);
          else if (p.week !== undefined) setWeek(p.week);
        }}
        onCancel={() => setPendingSwitch(null)}
      />
    </div>
  );
}

// ---------- 推進策略（系統依上週數據提出，教練按「套用」才會改課表） ----------
const StrategyCtx = createContext<{ report: CurveReport | null; lib: ExerciseDef[] }>({ report: null, lib: [] });
const STATUS_MARK: Record<CurveStatus, string> = { on_track: "✓", room: "↑", over: "!", fatigue: "⚠", stall: "→", no_data: "·" };
const STATUS_TONE: Record<CurveStatus, string> = {
  on_track: "text-[var(--text-primary)]",
  room: "text-[var(--text-primary)]",
  over: "text-[var(--text-secondary)]",
  fatigue: "text-[var(--accent)]",
  stall: "text-[var(--text-secondary)]",
  no_data: "text-[var(--text-muted)]",
};

const MODE_TONE: Record<ModeKind, string> = {
  intensity: "text-[var(--text-primary)]",
  volume: "text-[var(--text-primary)]",
  hold: "text-[var(--text-secondary)]",
  pivot: "text-[var(--accent)]",
  unknown: "text-[var(--text-muted)]",
};

/** 推進模式一行：模式＋擴容的組數（一次只動一個變數）。 */
function ModeLine({ curve }: { curve: LiftCurve }) {
  const m = curve.mode;
  if (m.kind === "unknown" && !m.reasons.length) return null;
  return (
    <p className="text-xs">
      <b className={MODE_TONE[m.kind]}>{MODE_LABEL[m.kind]}</b>
      {m.sets ? <span className="tabular-nums">：{setsText(m)}</span> : null}
      {m.reasons.length ? <span className="text-muted">　{m.reasons.at(-1)}</span> : null}
    </p>
  );
}

/** 他自己的推進輪廓（過去的週期），收在一行小字。 */
function ProfileLine({ curve }: { curve: LiftCurve }) {
  return <p className="text-[11px] text-muted">依據：{profileText(curve.profile).join("・")}</p>;
}

/** 精簡三項推進建議（RB-16 混合方向：零色塊 1px 細線列，點開看完整推進策略與本週反應）。 */
function PlanInsightStrip({
  weekLabel,
  report,
  response,
  embedded,
  deloadNode,
}: {
  weekLabel: string;
  report: CurveReport | null | undefined;
  response?: WeekResponse;
  embedded: boolean;
  deloadNode?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const lifts = report?.lifts ?? [];
  const hasResponse = Boolean(response && (response.recovery.length > 0 || response.lifts.length > 0));
  if (lifts.length === 0 && !hasResponse) return null;

  const uniqueWarnCount = new Set([
    ...(report?.recovery.filter((r) => r.tone === "warn").map((r) => r.text.slice(0, 6)) ?? []),
    ...(response?.recovery.filter((r) => r.tone === "warn").map((r) => r.label) ?? []),
  ]).size;

  return (
    <div className="space-y-2 border-t border-[var(--rule)] pt-2">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex min-h-[44px] w-full items-center justify-between gap-2 text-left text-[13px]"
      >
        <span className="min-w-0 truncate font-medium text-[var(--text-primary)]">
          {weekLabel} 推進建議 ·{" "}
          <span className={uniqueWarnCount > 0 ? "text-[var(--accent)]" : "text-[var(--text-muted)]"}>
            {uniqueWarnCount > 0 ? `留意 ${uniqueWarnCount} 項恢復` : "恢復正常"}
          </span>
        </span>
        <span className="shrink-0 font-mono text-[11.5px] text-[var(--text-muted)]">
          {open ? "收起 ▴" : "完整反應 ▾"}
        </span>
      </button>

      {lifts.length > 0 && (
        <div className="grid grid-cols-3 divide-x divide-[var(--rule)] border-y border-[var(--rule)] py-2.5 tabular-nums">
          {lifts.map((l, idx) => {
            const s = l.suggestion;
            const rateStr =
              s && s.ratePct !== 0
                ? `${s.ratePct > 0 ? "+" : ""}${s.ratePct}%`
                : s
                  ? "0%"
                  : "無資料";
            return (
              <div key={l.lift} className={idx === 0 ? "pr-2" : idx === 1 ? "px-2.5" : "pl-2.5"}>
                <p className="truncate font-mono text-[11px] text-[var(--text-muted)]">
                  {LIFT_LABEL[l.lift]}
                </p>
                <p
                  className={`mt-0.5 truncate font-mono text-[13.5px] font-medium ${
                    l.status === "fatigue" ? "text-[var(--accent)]" : "text-[var(--text-primary)]"
                  }`}
                >
                  {rateStr}
                </p>
              </div>
            );
          })}
        </div>
      )}

      {open && (
        <div className="space-y-2.5 pt-1">
          {!embedded && <StrategyPanel report={report} weekLabel={weekLabel} />}
          {deloadNode}
          {response && (response.recovery.length > 0 || response.lifts.length > 0 || embedded) && (
            <WeekResponseCard r={response} />
          )}
        </div>
      )}
    </div>
  );
}

/** 排課最上方：三個主項各一行，狀態＋推進模式＋下週頂組建議，一眼看完。 */
function StrategyPanel({ report, weekLabel }: { report: CurveReport | null | undefined; weekLabel: string }) {
  if (!report || !report.lifts.length) return null;
  const warn = report.recovery.filter((r) => r.tone === "warn");
  return (
    <Card>
      <div className="flex items-baseline justify-between">
        <h2 className="font-bold">{weekLabel} 推進策略</h2>
        <span className="text-xs text-muted">依上週實際數據・只是建議</span>
      </div>
      <ul className="mt-2 divide-y divide-line">
        {report.lifts.map((l) => (
          <li key={l.lift} className="py-2 text-sm">
            <div className="flex items-center justify-between gap-2">
              <b>{LIFT_LABEL[l.lift]}</b>
              <span className={`text-xs ${STATUS_TONE[l.status]}`}><span aria-hidden>{STATUS_MARK[l.status]} </span>{CURVE_STATUS_LABEL[l.status]}</span>
            </div>
            {l.suggestion ? (
              <p className="tabular-nums">Top set <b>{l.suggestion.loadKg} kg × {l.suggestion.reps}</b>{l.suggestion.targetRpe != null ? ` @${l.suggestion.targetRpe}` : ""}
                <span className="ml-1 text-xs text-muted">（{l.suggestion.ratePct > 0 ? "+" : ""}{l.suggestion.ratePct}%）</span></p>
            ) : <p className="text-xs text-muted">上週沒有紀錄，沒有建議。</p>}
            {l.suggestion && <ModeLine curve={l} />}
            {l.responses[0] && <p className="text-xs text-muted">{l.responses[0].text}</p>}
            {l.suggestion && <ProfileLine curve={l} />}
          </li>
        ))}
      </ul>
      {warn.length > 0 && <p className="mt-1 text-xs text-brand">⚠ {warn.map((w) => w.text).join("；")}</p>}
      <p className="mt-1 text-[11px] text-muted">在下面每個主項裡按「套用」才會改重量區間；不按就不會動。</p>
    </Card>
  );
}

/** 主項編輯框裡的推進策略：把比賽動作的建議重量換算成這個動作（變化式依動作庫比例）。 */
function InlineStrategy({ item, onApply, onApplySets }: { item: ItemDraft; onApply: (kg: number, rpe: number | null) => void; onApplySets: (sets: number, maxExtraSets: number) => void }) {
  const { report, lib } = useContext(StrategyCtx);
  const step = useLoadStep(item.exercise);
  if (!report || !item.exercise) return null;
  const def = findDef(lib, item.exercise);
  const lift = def?.track ? def.lift : liftOf(item.exercise);
  const curve = lift ? report.lifts.find((l) => l.lift === lift) : null;
  const s = curve?.suggestion;
  if (!curve || !s) return null;
  const ratio = def?.track && def.ratio > 0 ? def.ratio : 1;
  const kg = toStep(s.loadKg * ratio, step);
  const sets = curve.mode.sets;
  return (
    <div className="mt-2 rounded-lg border border-line bg-sub p-2 text-xs">
      <p><span className={STATUS_TONE[curve.status]}>{STATUS_MARK[curve.status]} {CURVE_STATUS_LABEL[curve.status]}</span>　建議 Top set <b className="tabular-nums">{kg} kg × {s.reps}</b>{s.targetRpe != null ? ` @${s.targetRpe}` : ""}
        {ratio !== 1 ? <span className="text-muted">（{LIFT_LABEL[curve.lift]} {s.loadKg} kg × 比例 {ratio}）</span> : null}</p>
      <p className="mt-0.5 text-muted">{s.basis}</p>
      {curve.mode.sets ? <p className="mt-0.5"><b className={MODE_TONE[curve.mode.kind]}>{MODE_LABEL[curve.mode.kind]}</b>：{setsText(curve.mode)}</p> : null}
      <div className="mt-1 flex flex-wrap gap-1">
        <button className="rounded border border-line bg-card px-2 py-1" onClick={() => onApply(kg, s.targetRpe)}>
          套用：區間 {Math.max(0, kg - step)}～{kg} kg{s.targetRpe != null ? `、目標 RPE ${s.targetRpe}` : ""}</button>
        {sets && sets.max !== null && item.scheme !== "topset" ? (
          <button className="rounded border border-line bg-card px-2 py-1" onClick={() => onApplySets(sets.min, sets.max! - sets.min)}>
            套用組數：最少 {sets.min} 組、可加到 {sets.max} 組</button>
        ) : null}
      </div>
    </div>
  );
}

const ModelCtx = createContext<PersonalModel | null>(null);

/** 這位學員這個動作的重量級距：三大項（含依動作庫折回的變化式）用那一項設定的，其他用學員的預設。 */
function useLoadStep(exercise: string): number {
  const model = useContext(ModelCtx);
  const { lib } = useContext(StrategyCtx);
  const def = exercise ? findDef(lib, exercise) : null;
  const lift = def?.track ? def.lift : liftOf(exercise);
  return (lift ? model?.lifts.find((l) => l.lift === lift)?.loadStep : null) ?? model?.defaultLoadStep ?? 2.5;
}
const toStep = (kg: number, step: number) => Math.round(Math.round(kg / step) * step * 100) / 100;

const WEEKDAY = ["日", "一", "二", "三", "四", "五", "六"];
/** 「週一 12/14」 */
function dayLabel(date: string): string {
  const wd = WEEKDAY[new Date(`${date}T00:00:00Z`).getUTCDay()];
  return `週${wd} ${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`;
}

/** 看板上每天右上角的狀態：已完成／沒練／今天／沒做完／還沒到。 */
function DayStatusBadge({ day, saved, today }: { day: DayDraft; saved: boolean; today: string }) {
  if (!saved) return <span className="shrink-0 font-mono text-[12px] font-semibold text-[var(--accent)]">尚未儲存</span>;
  if (day.status === "done") return <span className="shrink-0 font-mono text-[12px] text-[var(--text-secondary)]">已完成</span>;
  if (day.status === "skipped") return <span className="shrink-0 font-mono text-[12px] text-[var(--text-dim)]">這天沒練</span>;
  if (day.date === today) return <span className="shrink-0 font-mono text-[12px] font-semibold text-[var(--accent)]">今天</span>;
  if (day.date < today) return <span className="shrink-0 font-mono text-[12px] text-[var(--text-muted)]">進行中</span>;
  return <span className="shrink-0 font-mono text-[12px] text-[var(--text-dim)]">待訓練</span>;
}

/** 一個動作「實際做了什麼」：正式組數／計畫組數、最重一組。 */
function actualText(item: ItemDraft): string {
  const a = item.actual;
  if (!a || a.done === 0) return "還沒記錄";
  const best = a.best ? `・最重 ${a.best.kg} kg × ${a.best.reps}${a.best.rpe > 0 ? ` @${a.best.rpe}` : ""}` : "";
  return `做了 ${a.done}/${item.sets} 組${best}`;
}

/**
 * 一週的課表看板。每天平常是「看」的樣子：計畫和學員實際做的並排；
 * 按「改這天」才變成編輯，改完按「儲存」就生效（學員馬上看得到），沒有另外的發布。
 * 一次只改一天，避免哪天存了哪天沒存搞混。
 */
function PlanEditor({ studentId, week, cycle, initial: rawInitial, lib, embedded, onReload, onDirtyChange, onSaved }: {
  studentId: string; week: string; cycle: CycleInfo | null; initial: DayDraft[]; lib: ExerciseDef[]; embedded?: boolean;
  onReload: () => void; onDirtyChange?: (dirty: boolean) => void; onSaved?: (customExercises?: CustomExerciseEntry[]) => void;
}) {
  // 舊資料標題若只是「D2」這種編號，載入時清掉：編號由順序自動排，標題只留自訂名稱
  const [initial] = useState<DayDraft[]>(() => rawInitial.map((d) => ({ ...d, title: displayDayTitle(d.title), items: d.items.map(withUid) })));
  const [days, setDays] = useState<DayDraft[]>(initial);
  const today = todayTaipei();
  /** 已存在伺服器上的日期（每天儲存、刪除會用到） */
  const [persisted, setPersisted] = useState<Set<string>>(() => new Set(initial.map((d) => d.date)));
  const [dayMsg, setDayMsg] = useState<{ date: string; ok: boolean; text: string; details: string[] } | null>(null);
  /** 未儲存變更的基準點（每存好一天就更新該天）。 */
  const [baseline, setBaseline] = useState<DayDraft[]>(initial);
  const dirty = JSON.stringify(days) !== JSON.stringify(baseline);
  useEffect(() => { onDirtyChange?.(dirty); }, [dirty, onDirtyChange]);
  /** 正在改的那一天（null = 全部都是看的樣子）。 */
  const [editing, setEditing] = useState<string | null>(null);
  /** 正在看的訓練日分頁（單日切換，首屏直接聚焦於當日動作清單）。 */
  const [selectedDate, setSelectedDate] = useState<string>(() => initial[0]?.date ?? "");
  const activeDayDate = days.some((d) => d.date === selectedDate) ? selectedDate : (days[0]?.date ?? "");
  /** 正在改的那天還沒存，又按了別天的「改這天」：先問要不要捨棄。 */
  const [pendingEdit, setPendingEdit] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  /** C2：標題錯誤（日期 → 訊息），儲存擋下時卡片標紅＋欄位旁顯示。 */
  const [titleErrors, setTitleErrors] = useState<Record<string, string>>({});
  /** C3：欄位錯誤（key：日期|動作序|欄位），帶「D3 第 2 個動作：…」可點跳到該欄位。 */
  const [fieldErrors, setFieldErrors] = useState<Record<string, { label: string; fieldId: string }>>({});
  /** 複製上一週（只補空的天）的確認框與結果。 */
  const [confirmCopy, setConfirmCopy] = useState(false);
  const [copying, setCopying] = useState(false);
  const [copyError, setCopyError] = useState("");
  const update = (i: number, fn: (d: DayDraft) => DayDraft) => setDays((ds) => ds.map((d, n) => (n === i ? fn(d) : d)));
  const baseOf = (date: string) => baseline.find((x) => x.date === date);
  /** 這天還有欄位錯誤時先不讓調順序（錯誤是照位置記的，換位置會對錯欄位）。 */
  const dayHasErr = (date: string) => Object.keys(fieldErrors).some((k) => k.startsWith(`${date}|`));
  /** 拖曳調順序：每個動作外框的元素（照 uid），和正在拖的那一個。 */
  const itemEls = useRef(new Map<string, HTMLElement>());
  const [dragging, setDragging] = useState<string | null>(null);
  /** 長按動作或點擊資訊圖示開啟的快速預覽底部面板 */
  const [previewTarget, setPreviewTarget] = useState<ExerciseQuickSheetTarget | null>(null);
  const openExercisePreview = (it: ItemDraft, day: DayDraft, dayIdx: number) => {
    const name = it.exercise.trim();
    if (!name) return;
    setPreviewTarget({
      studentId,
      exercise: name,
      week,
      dayNo: dayIdx + 1,
      dayDate: day.date,
      livePrescription: {
        dayNo: dayIdx + 1,
        date: day.date,
        dayTitle: day.title,
        isMain: it.isMain,
        sets: it.sets,
        reps: it.reps,
        effort: it.effort,
        targetRpe: it.targetRpe,
        targetRir: it.targetRir,
        loadMinKg: it.loadMinKg,
        loadMaxKg: it.loadMaxKg,
        plannedKg: it.plannedKg,
        scheme: it.scheme,
        topSetReps: it.topSetReps,
        backoffPct: it.backoffPct,
        backoffRpe: it.backoffRpe,
        note: it.note,
        warmup: it.warmup,
      },
    });
  };
  /** 手指／滑鼠移到 y：把正在拖的動作搬到對應的位置；靠近畫面上下緣時順便捲動。 */
  function dragTo(dayIdx: number, uid: string, y: number) {
    const items = days[dayIdx]?.items ?? [];
    const from = items.findIndex((x) => x.uid === uid);
    if (from < 0) return;
    const centers = items.map((x) => {
      const r = x.uid ? itemEls.current.get(x.uid)?.getBoundingClientRect() : undefined;
      return r ? r.top + r.height / 2 : Number.POSITIVE_INFINITY;
    });
    const to = dropIndex(centers, from, y);
    if (to !== from) update(dayIdx, (x) => ({ ...x, items: moveItem(x.items, from, to) }));
    const edge = 70;
    if (y < edge) window.scrollBy(0, -12);
    else if (y > window.innerHeight - edge) window.scrollBy(0, 12);
  }
  const dayDirty = (date: string) => JSON.stringify(days.find((x) => x.date === date)) !== JSON.stringify(baseOf(date));

  const scrollToId = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "center" });
  };
  /** C3：ItemEditor 往上報／清除欄位錯誤；label 帶「D3 第 2 個動作：…」。 */
  const reportFieldError = (key: string, label: string, fieldId: string, msg: string | undefined) => {
    setFieldErrors((prev) => {
      if (msg) {
        if (prev[key]?.label === label) return prev;
        return { ...prev, [key]: { label, fieldId } };
      }
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };
  /** 清掉某一天（或某個動作）留下的欄位錯誤，例：刪天、刪動作後舊錯誤不該留著。 */
  const clearFieldErrors = (date: string, itemIdx?: number) => {
    setFieldErrors((prev) => {
      const next: typeof prev = {};
      for (const [k, v] of Object.entries(prev)) {
        const [d, j] = k.split("|");
        if (d === date && (itemIdx === undefined || Number(j) === itemIdx)) continue;
        next[k] = v;
      }
      return next;
    });
  };
  const clearTitleError = (date: string) => setTitleErrors((p) => { const n = { ...p }; delete n[date]; return n; });

  /** 放棄這天的修改：回到上次儲存的樣子；還沒存過的新天直接拿掉。 */
  function cancelEdit(date: string) {
    const base = baseOf(date);
    setDays((ds) => (base ? ds.map((x) => (x.date === date ? base : x)) : ds.filter((x) => x.date !== date)));
    clearFieldErrors(date);
    clearTitleError(date);
    if (dayMsg?.date === date) setDayMsg(null);
    setEditing((e) => (e === date ? null : e));
  }
  /** 開始改某一天。正在改的別天還沒存就先問。 */
  function startEdit(date: string) {
    setNotice("");
    if (editing && editing !== date && dayDirty(editing)) { setPendingEdit(date); return; }
    if (editing && editing !== date) cancelEdit(editing);
    setDayMsg(null);
    setEditing(date);
  }

  /** 儲存這一天：只動這天，其他天不動；學員馬上看得到。成功回傳 true。 */
  async function saveDay(d: DayDraft): Promise<boolean> {
    setDayMsg(null); setNotice("");
    // C2：標題必填，沒填就擋下並跳到該欄位
    const titleErr = validatePlanTitle(d.title);
    if (titleErr) {
      setTitleErrors((p) => ({ ...p, [d.date]: titleErr }));
      setEditing(d.date);
      scrollToId(`title-${d.date}`);
      return false;
    }
    // C3：這天還有欄位錯誤就擋下，跳到第一個錯的欄位
    const firstBad = Object.entries(fieldErrors).find(([k]) => k.startsWith(`${d.date}|`));
    if (firstBad) {
      setDayMsg({ date: d.date, ok: false, text: "這天還有欄位沒填對，請先修正（點上方錯誤可跳到該欄位）", details: [] });
      scrollToId(firstBad[1].fieldId);
      return false;
    }
    try {
      const savedRes = await api<{ ok: boolean; saved: number; customExercises?: string[]; customExerciseItems?: CustomExerciseEntry[] }>("/api/coach/plan", {
        method: "PUT",
        body: { studentId, week, days: [d], partial: true },
      });
      setPersisted((p) => new Set(p).add(d.date));
      setBaseline((b) => {
        const i = b.findIndex((x) => x.date === d.date);
        if (i >= 0) return b.map((x, n) => (n === i ? d : x));
        return [...b, d].sort((a, c) => a.date.localeCompare(c.date));
      });
      clearTitleError(d.date);
      setEditing((e) => (e === d.date ? null : e));
      setDayMsg({ date: d.date, ok: true, text: `D${days.findIndex((x) => x.date === d.date) + 1} 已儲存，學員那邊已經看得到`, details: [] });
      onSaved?.(savedRes?.customExerciseItems);
      return true;
    } catch (e) {
      const err = e instanceof ApiError ? e : null;
      setEditing(d.date);
      setDayMsg({ date: d.date, ok: false, text: err?.message ?? "儲存失敗：連不上伺服器或等太久，請再按一次「儲存」。", details: err?.details ?? [] });
      return false;
    }
  }
  /** 快速調整主項重量：把有改到的天一天一天存（只動那幾天）。 */
  async function saveChangedDays() {
    for (const d of days) {
      if (!persisted.has(d.date) || !dayDirty(d.date)) continue;
      const ok = await saveDay(d);
      if (!ok) return;
    }
  }
  /** 刪除這一天：已存在的會從伺服器刪掉（有紀錄的不能刪）；還沒存的只是從畫面拿掉。 */
  async function deleteDay(i: number, d: DayDraft) {
    setDayMsg(null);
    if (persisted.has(d.date)) {
      try {
        await api("/api/coach/plan", { method: "PUT", body: { studentId, week, days: [], partial: true, deleteDates: [d.date] } });
      } catch (e) {
        const err = e instanceof ApiError ? e : null;
        setDayMsg({ date: d.date, ok: false, text: err?.message ?? "刪除失敗", details: err?.details ?? [] });
        return;
      }
      setPersisted((p) => { const n = new Set(p); n.delete(d.date); return n; });
      onSaved?.();
    }
    setDays(days.filter((_, n) => n !== i));
    setBaseline((b) => b.filter((x) => x.date !== d.date));
    clearTitleError(d.date);
    clearFieldErrors(d.date);
    setEditing(null);
  }
  /** 新增一天：直接進入編輯，按「儲存」才會寫進去。 */
  function addDay(date: string) {
    if (editing && dayDirty(editing)) { setNotice("正在改的那天還沒儲存，先按「儲存」或「取消」再新增。"); scrollToId(`day-${editing}`); return; }
    if (editing) cancelEdit(editing);
    setNotice("");
    setDays((ds) => [...ds, { date, title: "", isD2: false, items: [withUid(blank())] }].sort((a, b) => a.date.localeCompare(b.date)));
    setSelectedDate(date);
    setEditing(date);
  }
  /** 複製上一週：只補這週還空著的天，已經排好的天不動（伺服器那邊也會擋）。 */
  function requestCopy() {
    setCopyError("");
    if (dirty) { setCopyError("有還沒儲存的修改，先儲存或取消再複製。"); return; }
    setConfirmCopy(true);
  }
  async function copyFill() {
    setConfirmCopy(false); setCopying(true); setCopyError("");
    try {
      await api("/api/coach/cycles/copy-week", { body: { studentId, week, fillEmpty: true } });
      onReload();
    } catch (e) {
      setCopyError(e instanceof ApiError ? e.message : "複製失敗：連不上伺服器或等太久，請再試一次。");
    }
    setCopying(false);
  }

  const { data: pmodel } = usePersonalModel(studentId);
  const editingDirty = !!editing && dayDirty(editing);
  const activeDayIdx = Math.max(0, days.findIndex((d) => d.date === activeDayDate));
  const activeDay = days[activeDayIdx];
  const activeSaved = activeDay ? persisted.has(activeDay.date) : false;
  const activeIsEditing = activeDay ? editing === activeDay.date : false;
  const activeMsg = activeDay && dayMsg?.date === activeDay.date ? dayMsg : null;

  const freeDates = Array.from({ length: 7 }, (_, n) => addDays(week, n)).filter(
    (d) => !days.some((x) => x.date === d),
  );
  const lastDayDate = [...days.map((d) => d.date)].sort().pop();
  const nextFreeDate = (lastDayDate ? freeDates.find((d) => d > lastDayDate) : undefined) ?? freeDates[0];

  const quickAdjustItem = (date: string, itemIndex: number, deltaKg: number) => {
    setDays((ds) =>
      ds.map((d) => {
        if (d.date !== date) return d;
        return {
          ...d,
          items: d.items.map((it, idx) => {
            if (idx !== itemIndex) return it;
            const next = adjustRange(it.loadMinKg, it.loadMaxKg, { kind: "kg", value: deltaKg });
            return {
              ...it,
              loadMinKg: next.min,
              loadMaxKg: next.max,
              plannedKg: (next.min + next.max) / 2,
            };
          }),
        };
      }),
    );
  };

  async function saveAllDirtyOrActive() {
    if (editing) {
      const target = days.find((d) => d.date === editing);
      if (target) await saveDay(target);
      return;
    }
    const dirtyDays = days.filter((d) => !persisted.has(d.date) || dayDirty(d.date));
    if (dirtyDays.length === 0) {
      if (activeDay) {
        setDayMsg({
          date: activeDay.date,
          ok: true,
          text: `W${cycle?.weekNo ?? ""} 課表已是最新狀態，學員可即時檢視`,
          details: [],
        });
      }
      return;
    }
    for (const d of dirtyDays) {
      const ok = await saveDay(d);
      if (!ok) return;
    }
  }

  return (
    <ModelCtx.Provider value={pmodel ?? null}>
    <>
      {/* 有未儲存變更時頂部提示條 */}
      {dirty && (
        <div role="status" className="rounded-[12px] border border-[var(--rule-strong)] bg-[var(--surface-control)] px-3.5 py-2.5 text-[13px] text-[var(--text-primary)]">
          有尚未儲存的修改：按下方「儲存並發布{cycle ? ` W${cycle.weekNo} ` : " "}課表」後學員即看得到。
        </div>
      )}
      {/* C3：欄位錯誤總覽，點一下跳到該欄位 */}
      {Object.keys(fieldErrors).length > 0 && (
        <div role="alert" className="rounded-[12px] bg-brand-soft p-3 text-sm text-brand">
          <p className="font-semibold">有 {Object.keys(fieldErrors).length} 個欄位需要修正（點一下跳過去）：</p>
          <ul className="mt-1 list-disc pl-5">
            {Object.entries(fieldErrors).map(([k, v]) => (
              <li key={k}><button type="button" className="underline underline-offset-2" onClick={() => scrollToId(v.fieldId)}>{v.label}</button></li>
            ))}
          </ul>
        </div>
      )}
      <WeekGlance
        days={days}
        lib={lib}
        activeDate={activeDayDate}
        onSelectDay={(date) => {
          if (editing && editing !== date && dayDirty(editing)) {
            setPendingEdit(date);
            return;
          }
          if (editing && editing !== date) cancelEdit(editing);
          setSelectedDate(date);
        }}
        onAddDay={nextFreeDate ? () => addDay(nextFreeDate) : undefined}
      />
      {notice && <p role="alert" className="text-sm text-[var(--accent)]">{notice}</p>}
      {activeDay && (
          <section key={activeDay.date} id={`day-${activeDay.date}`} className="space-y-2">
            {activeIsEditing ? (
              <Card className={titleErrors[activeDay.date] ? "ring-1 ring-[var(--accent)]" : ""}>
                <div className="flex items-center gap-2">
                  <b className="shrink-0 font-mono">D{activeDayIdx + 1}</b>
                  <span className="shrink-0 text-xs text-muted">{dayLabel(activeDay.date)}</span>
                  <input id={`title-${activeDay.date}`} className={`${inputCls} ${titleErrors[activeDay.date] ? "border-brand ring-1 ring-brand" : ""}`} placeholder="標題（選填，自己打）" aria-label={`D${activeDayIdx + 1} 標題`} aria-invalid={!!titleErrors[activeDay.date]} value={activeDay.title}
                    onChange={(e) => {
                      const t = e.target.value;
                      update(activeDayIdx, (x) => ({ ...x, title: t }));
                      const m = validatePlanTitle(t);
                      if (m) setTitleErrors((p) => ({ ...p, [activeDay.date]: m }));
                      else clearTitleError(activeDay.date);
                    }} />
                  <button type="button" className="min-h-[44px] shrink-0 px-1 text-xs text-muted hover:text-[var(--accent)]" onClick={() => deleteDay(activeDayIdx, activeDay)}>刪除這天</button>
                </div>
                {titleErrors[activeDay.date] && <p className="mt-1 text-[11px] text-brand">{titleErrors[activeDay.date]}</p>}
                <div className="mt-3 space-y-3">
                  {activeDay.items.map((it, j) => (
                    <div key={it.uid ?? j} ref={(el) => { if (!it.uid) return; if (el) itemEls.current.set(it.uid, el); else itemEls.current.delete(it.uid); }}
                      className={`flex items-start gap-1.5 rounded-lg transition-shadow ${dragging && dragging === it.uid ? "relative z-10 bg-card shadow-lg ring-2 ring-brand/60" : ""}`}>
                    {activeDay.items.length > 1 && (
                      <button type="button" aria-label="按住拖曳調整順序"
                        title={dayHasErr(activeDay.date) ? "先修正這天的欄位錯誤再調順序" : "按住上下拖曳調整順序"}
                        disabled={dayHasErr(activeDay.date) || !it.uid}
                        style={{ touchAction: "none" }}
                        onPointerDown={(e) => {
                          if (!it.uid || dayHasErr(activeDay.date)) return;
                          e.preventDefault();
                          e.currentTarget.setPointerCapture(e.pointerId);
                          setDragging(it.uid);
                        }}
                        onPointerMove={(e) => { if (dragging && dragging === it.uid) dragTo(activeDayIdx, it.uid, e.clientY); }}
                        onPointerUp={() => setDragging(null)}
                        onPointerCancel={() => setDragging(null)}
                        onLostPointerCapture={() => setDragging(null)}
                        className={`mt-1 flex h-11 w-8 shrink-0 cursor-grab select-none items-center justify-center rounded text-lg leading-none text-muted hover:text-ink active:cursor-grabbing disabled:cursor-not-allowed disabled:opacity-25 ${dragging === it.uid ? "text-[var(--accent)]" : ""}`}>⠿</button>
                    )}
                    <div className="min-w-0 flex-1">
                    <ItemEditor item={it} dayDate={activeDay.date} dayLabel={`D${activeDayIdx + 1}`} itemIdx={j} reportFieldError={reportFieldError}
                      onPreview={() => openExercisePreview(it, activeDay, activeDayIdx)}
                      onChange={(next) => update(activeDayIdx, (x) => ({ ...x, items: x.items.map((y, n) => (n === j ? next : y)) }))}
                      onRemove={() => { clearFieldErrors(activeDay.date, j); update(activeDayIdx, (x) => ({ ...x, items: x.items.filter((_, n) => n !== j) })); }} />
                    </div>
                    </div>
                  ))}
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Btn variant="ghost" onClick={() => update(activeDayIdx, (x) => ({ ...x, items: [...x.items, withUid(blank())] }))}>＋ 新增排課動作</Btn>
                  <Btn onClick={() => void saveDay(activeDay)}>儲存 D{activeDayIdx + 1}</Btn>
                  <Btn variant="ghost" onClick={() => cancelEdit(activeDay.date)}>取消</Btn>
                </div>
                <p className="mt-2 text-[11px] text-muted">按「儲存」後學員馬上看得到，只會改這一天。按住 ⠿ 上下拖曳可調換順序；學員已記錄的動作不能刪除或替換。</p>
              </Card>
            ) : (
              <div>
                <div className="flex items-center justify-between gap-2 pb-1">
                  <p className="min-w-0 truncate text-[13px] text-[var(--text-muted)]">
                    <span className="font-mono font-semibold text-[var(--text-primary)]">D{activeDayIdx + 1}</span>
                    {activeDay.title ? <span className="ml-1.5 font-medium text-[var(--text-primary)]">{activeDay.title}</span> : null}
                    <span className="ml-2 font-mono text-[12px]">{dayLabel(activeDay.date)}</span>
                  </p>
                  <div className="flex shrink-0 items-center gap-2">
                    <DayStatusBadge day={activeDay} saved={activeSaved && !dayDirty(activeDay.date)} today={today} />
                    <button
                      type="button"
                      onClick={() => startEdit(activeDay.date)}
                      className="rb-touch-btn px-3 text-[12.5px] font-medium text-[var(--text-primary)]"
                    >
                      編輯這天
                    </button>
                  </div>
                </div>

                {/* 零外框 1px 細線課表動作清單（長按動作或點擊資訊圖示檢視上週紀錄與週期趨勢） */}
                <ul className="divide-y divide-[var(--rule)] border-b border-[var(--rule)]">
                  {activeDay.items.map((it, j) => (
                    <PlanExerciseRow
                      key={it.uid ?? j}
                      item={it}
                      index={j}
                      dayDate={activeDay.date}
                      intensity={activeDay.intensity?.[it.exercise.trim()]}
                      onQuickAdjust={(deltaKg) => quickAdjustItem(activeDay.date, j, deltaKg)}
                      onPreview={() => openExercisePreview(it, activeDay, activeDayIdx)}
                    />
                  ))}
                </ul>

                {/* 低調 48px 虛線新增動作鍵 */}
                <button
                  type="button"
                  onClick={() => {
                    update(activeDayIdx, (x) => ({ ...x, items: [...x.items, withUid(blank())] }));
                    setEditing(activeDay.date);
                  }}
                  className="mt-4 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[14px] border border-dashed border-[var(--border-control-strong)] text-[13.5px] font-medium text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
                >
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
                    <path d="M12 5v14M5 12h14" />
                  </svg>
                  <span>新增排課動作</span>
                </button>
              </div>
            )}
            {activeMsg && (
              <p className={`mt-2 text-[13px] ${activeMsg.ok ? "text-[var(--text-secondary)]" : "text-[var(--accent)]"}`}>
                {activeMsg.ok ? "✓ " : ""}
                {activeMsg.text}
              </p>
            )}
            {activeMsg && !activeMsg.ok && activeMsg.details.length > 0 && (
              <ul className="mt-1 list-disc pl-5 text-xs text-[var(--accent)]">
                {activeMsg.details.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            )}
          </section>
      )}

      {/* 每屏單一主動作（54px 高對比全寬按鈕） */}
      {!embedded && days.length > 0 && (
        <div className="pt-2">
          <button
            type="button"
            onClick={() => void saveAllDirtyOrActive()}
            className="btn-primary flex min-h-[54px] w-full items-center justify-center rounded-[16px] px-4 text-[15.5px] font-semibold"
          >
            {dirty
              ? `儲存並發布${cycle ? ` W${cycle.weekNo} ` : " "}課表`
              : `儲存並發布${cycle ? ` W${cycle.weekNo} ` : " "}課表`}
          </button>
        </div>
      )}

      {/* 次要排課工具：批次調整主項重量、新增訓練日與複製上一週 */}
      <div className="space-y-2.5 pt-2">
        {!embedded && (
          <WeightAdjust
            days={days}
            original={initial}
            onSave={() => void saveChangedDays()}
            onChange={(date, idx, r) =>
              setDays((ds) =>
                ds.map((d) =>
                  d.date !== date
                    ? d
                    : {
                        ...d,
                        items: d.items.map((it, n) =>
                          n !== idx ? it : { ...it, loadMinKg: r.min, loadMaxKg: r.max, plannedKg: (r.min + r.max) / 2 },
                        ),
                      },
                ),
              )
            }
          />
        )}
        <div className="flex flex-wrap items-center gap-2">
          <AddDay week={week} existing={days.map((d) => d.date)} onAdd={addDay} />
          {cycle && (
            <Btn variant="ghost" disabled={copying || editingDirty} onClick={requestCopy} className="text-[13px]">
              {copying ? "複製中…" : "複製上一週到空的天"}
            </Btn>
          )}
        </div>
      </div>
      {copyError && <p role="alert" className="text-sm text-[var(--accent)]">{copyError}</p>}
      <ConfirmDialog
        open={confirmCopy}
        title="複製上一週到這週空的天"
        body="上一週有排課、這週那天還空著的，會照上週原樣複製過來（重量、組數、RPE 不變）。這週已經排好的天完全不會動。確定要複製嗎？"
        confirmLabel="複製"
        cancelLabel="取消"
        onConfirm={() => void copyFill()}
        onCancel={() => setConfirmCopy(false)}
      />
      <ConfirmDialog
        open={pendingEdit !== null}
        title="這天還沒儲存"
        body="正在改的那天還有沒儲存的修改，換去改別天會捨棄這些修改。確定要捨棄嗎？"
        confirmLabel="捨棄修改"
        cancelLabel="留下來"
        onConfirm={() => {
          const next = pendingEdit;
          setPendingEdit(null);
          if (editing) cancelEdit(editing);
          setDayMsg(null);
          if (next) {
            setSelectedDate(next);
            setEditing(null);
          }
        }}
        onCancel={() => setPendingEdit(null)}
      />
      <ExerciseQuickSheet
        key={
          previewTarget
            ? `${previewTarget.studentId}|${previewTarget.exercise}|${previewTarget.week ?? ""}|${previewTarget.dayNo ?? ""}|${previewTarget.dayDate ?? ""}`
            : "quick-closed"
        }
        target={previewTarget}
        onClose={() => setPreviewTarget(null)}
      />
    </>
    </ModelCtx.Provider>
  );
}

/** 排課頁單一動作列：長按約 400ms 或點擊無障礙資訊圖示即可開啟大型歷史與週期趨勢面板。 */
function PlanExerciseRow({
  item: it,
  index,
  dayDate,
  intensity,
  onQuickAdjust,
  onPreview,
}: {
  item: ItemDraft;
  index: number;
  dayDate: string;
  intensity?: DayIntensity;
  onQuickAdjust: (deltaKg: number) => void;
  onPreview: () => void;
}) {
  const hasName = it.exercise.trim().length > 0;
  const { pressing, handlers } = useLongPress({
    onLongPress: onPreview,
    disabled: !hasName,
  });

  const num = String(index + 1).padStart(2, "0");
  const prescriptionStr =
    it.isMain && it.scheme === "topset"
      ? `Top ${it.topSetReps ?? 3} + ${Math.max(0, it.sets - 1)}×${it.reps} · ${it.backoffPct ?? 85}%`
      : `${it.sets}×${it.reps} · ${targetLabel(it.effort, it.targetRpe, it.targetRir)}`;
  const rangeStr =
    it.isMain && (it.loadMinKg > 0 || it.loadMaxKg > 0)
      ? it.loadMinKg === it.loadMaxKg
        ? `${it.loadMinKg} kg`
        : `${it.loadMinKg} 至 ${it.loadMaxKg} kg`
      : null;
  const canStep = it.isMain && !it.logged;

  return (
    <li
      {...handlers}
      data-exercise-row={it.exercise || undefined}
      style={{ WebkitTouchCallout: "none" }}
      className={`select-none py-4 transition-colors ${pressing ? "bg-[var(--surface-control)]" : ""}`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0 flex-1 text-[16px] font-semibold leading-snug text-[var(--text-primary)]">
          <span className="mr-1.5 font-mono text-[13.5px] font-medium text-[var(--text-muted)]">
            {num}
          </span>
          <span>{it.exercise || "（未命名）"}</span>
          {it.isMain && (
            <span className="ml-1.5 font-mono text-[10.5px] font-semibold text-[var(--accent)]">
              主項
            </span>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          <span className="font-mono text-[13px] font-medium text-[var(--text-secondary)] tabular-nums">
            {prescriptionStr}
          </span>
          {hasName && <ExerciseInfoButton exercise={it.exercise} onOpen={onPreview} />}
        </div>
      </div>

      <div className="mt-2 flex items-center justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-0.5">
          {rangeStr && (
            <p className="font-mono text-[15px] font-medium text-[var(--text-primary)] tabular-nums">
              {rangeStr}
            </p>
          )}
          <LastWeekLine exercise={it.exercise} dayDate={dayDate} />
          <p className="text-[12px] text-[var(--text-muted)]">{actualText(it)}</p>
          <CompareLine now={intensity} dayDate={dayDate} exercise={it.exercise} />
        </div>

        {canStep && (
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              aria-label={`${it.exercise} 減 2.5 kg`}
              onClick={() => onQuickAdjust(-2.5)}
              className="rb-touch-btn h-[44px] w-[56px] font-mono text-[13px] font-medium text-[var(--text-primary)]"
            >
              -2.5
            </button>
            <button
              type="button"
              aria-label={`${it.exercise} 加 2.5 kg`}
              onClick={() => onQuickAdjust(2.5)}
              className="rb-touch-btn h-[44px] w-[56px] font-mono text-[13px] font-medium text-[var(--text-primary)]"
            >
              +2.5
            </button>
          </div>
        )}
      </div>
    </li>
  );
}

/**
 * 新增訓練日：只有一個按鈕，append 到最後自動編號 D(n+1)，不預排固定槽位。
 * 錨點日期取最後一天之後第一個空位；最後一天已是週日時才用週內最早的空位。
 */
function AddDay({ week, existing, onAdd }: { week: string; existing: string[]; onAdd: (date: string) => void }) {
  const free = Array.from({ length: 7 }, (_, n) => addDays(week, n)).filter((d) => !existing.includes(d));
  if (free.length === 0) return <p className="text-sm text-muted">這一週已經有 7 個訓練日，排滿了。</p>;
  const last = [...existing].sort().pop();
  const date = (last ? free.find((d) => d > last) : undefined) ?? free[0];
  return (
    <div className="flex flex-wrap gap-2">
      <Btn variant="ghost" onClick={() => onAdd(date)}>＋ 新增訓練日（D{existing.length + 1}）</Btn>
    </div>
  );
}

/** 收合時的一行摘要 */
function itemSummary(item: ItemDraft): string {
  const name = item.exercise || "（未命名）";
  if (item.isMain && item.scheme === "topset") {
    return `${name}　Top ${item.topSetReps ?? 3} 下 ＋ 回拉 ${Math.max(0, item.sets - 1)}×${item.reps}（${item.backoffPct ?? 85}%）${item.volumeMode === "unlimited" ? "・無限加" : ""}`;
  }
  if (item.isMain) return `${name}　${item.sets}×${item.reps}　RPE ${item.targetRpe}　${item.loadMinKg} 至 ${item.loadMaxKg} kg${item.volumeMode === "unlimited" ? "・無限加" : ""}`;
  return `${name}　${item.sets}×${item.reps}　${targetLabel(item.effort, item.targetRpe, item.targetRir)}${item.volumeMode === "unlimited" ? "・無限加" : ""}`;
}

function ItemEditor({ item, dayDate, dayLabel, itemIdx, reportFieldError, onPreview, onChange, onRemove }: {
  item: ItemDraft; dayDate: string; dayLabel: string; itemIdx: number;
  reportFieldError: (key: string, label: string, fieldId: string, msg: string | undefined) => void;
  onPreview?: () => void;
  onChange: (i: ItemDraft) => void; onRemove: () => void;
}) {
  const customExercises = useContext(CustomExercisesCtx);
  // 記錄教練是否曾手動切過主項（或原本就是已儲存的動作），避免挑選動作庫時覆蓋教練既有設定
  const manualMainRef = useRef(item.exercise.trim().length > 0);
  // 新動作預設展開；輸入完按「收起」就只剩一行摘要
  const [open, setOpen] = useState(!item.exercise);
  const { pressing: collapsedPressing, handlers: collapsedLongPress } = useLongPress({
    onLongPress: () => onPreview?.(),
    disabled: open || !item.exercise.trim() || !onPreview,
  });
  /** 「從動作庫選」底部抽屜開關 */
  const [pickerOpen, setPickerOpen] = useState(false);
  /** C3：這個動作的欄位錯誤（欄位名 → 訊息），即時紅框＋欄位旁小字。 */
  const [errs, setErrs] = useState<Record<string, string>>({});
  /** C3：setRange 中點取到學員重量級距時的提示。 */
  const [roundNote, setRoundNote] = useState<string | null>(null);
  const fieldId = (f: string) => `f-${dayDate}-${itemIdx}-${f}`;
  const fieldKey = (f: string) => `${dayDate}|${itemIdx}|${f}`;
  /** 寫入／清除一個欄位錯誤：本地紅框＋往 PlanEditor 的錯誤總覽報（label 帶「D3 第 2 個動作：…」）。 */
  const setFieldErr = (f: string, msg: string | undefined) => {
    setErrs((prev) => {
      if (prev[f] === msg) return prev;
      const next = { ...prev };
      if (msg) next[f] = msg;
      else delete next[f];
      return next;
    });
    reportFieldError(fieldKey(f), msg ? `${dayLabel} 第 ${itemIdx + 1} 個動作：${msg}` : "", fieldId(f), msg);
  };
  /** 這位學員這個動作的重量級距（教練在個人 RPE 表那張卡設定） */
  const step = useLoadStep(item.exercise);
  if (!open) {
    return (
      <div
        {...collapsedLongPress}
        style={{ WebkitTouchCallout: "none" }}
        className={`select-none rounded-lg px-3 py-2 transition-colors ${collapsedPressing ? "bg-[var(--surface-control)]" : "bg-bg"}`}
      >
        <div className="flex items-center gap-1.5">
          <p className="min-w-0 flex-1 truncate text-sm">{itemSummary(item)}</p>
          {item.isMain && <span className="shrink-0 text-[11px] text-brand">主項</span>}
          {item.exercise.trim() && onPreview && (
            <ExerciseInfoButton exercise={item.exercise} onOpen={onPreview} />
          )}
          <button type="button" className="min-h-[44px] shrink-0 px-2 text-xs text-brand" onClick={() => setOpen(true)}>編輯</button>
        </div>
        <LastWeekLine exercise={item.exercise} dayDate={dayDate} />
      </div>
    );
  }
  const set = <K extends keyof PlanItemInput>(k: K, v: PlanItemInput[K]) => onChange({ ...item, [k]: v });
  /** 重量區間：教練只設定下限～上限；系統內部用中點當預設起始重量。只有主項才有。 */
  const setRange = (lo: number, hi: number) => {
    const mid = (lo + hi) / 2;
    const rounded = toStep(mid, step);
    onChange({ ...item, loadMinKg: lo, loadMaxKg: hi, plannedKg: rounded });
    // C3：中點取到這位學員的級距時顯示提示
    setRoundNote(Math.abs(rounded - mid) > 0.001 ? `中點 ${mid} kg 已取到這位學員的級距 ${step} kg（${rounded} kg）` : null);
    // 交叉檢查即時更新：改一端，另一端的「上限不能低於下限」也要跟著變
    setFieldErr("loadMinKg", lo > hi ? "下限不能高於上限" : loadRangeError(String(lo), lo, hi, true));
    setFieldErr("loadMaxKg", hi < lo ? "上限不能低於下限" : loadRangeError(String(hi), hi, lo, false));
  };
  /** C3：整數欄位（組數／次數／最多加組），範圍與 parsePlan 同一份規則。 */
  const n = (k: "sets" | "reps" | "maxExtraSets", noun: string, min: number, max: number) => (
    <IntInput value={item[k]} id={fieldId(k)} error={errs[k]}
      validate={(raw, v) => intRangeError(raw, v, min, max, noun)}
      onError={(m) => setFieldErr(k, m)}
      onCommit={(v) => set(k, v)} />
  );
  const cell = (label: string, node: React.ReactNode) => <label className="block text-[11px] text-muted">{label}{node}</label>;

  const effort: "rpe" | "rir" | "mrs" = item.effort ?? "rpe";

  /** 勾選／取消主項：主項一律 RPE 並要設重量區間；輔助項不設區間，改用 RPE／MRS／RIR。 */
  const toggleMain = (main: boolean) => {
    manualMainRef.current = true;
    onChange(main
      ? { ...item, isMain: true, effort: "rpe", targetRir: undefined, targetRpe: isValidRpeValue(item.targetRpe) ? item.targetRpe : 7.5 }
      : { ...item, isMain: false, loadMinKg: 0, loadMaxKg: 0, plannedKg: 0, volumeMode: "anchored", maxExtraSets: 0, hint: null, scheme: "straight" });
  };
  const setEffort = (nextEffort: "rpe" | "rir" | "mrs") =>
    onChange({
      ...item, effort: nextEffort,
      targetRir: nextEffort === "rir" ? (item.targetRir ?? 2) : undefined,
      targetRpe: nextEffort === "rpe"
        ? (isValidRpeValue(item.targetRpe) && effort === "rpe" ? item.targetRpe : 7.5)
        : nextEffort === "rir"
          ? 10 - (item.targetRir ?? 2)
          : 10,
    });
  const setRir = (v: number) => onChange({ ...item, targetRir: v, targetRpe: 10 - v });
  /** 從動作庫選取動作：若是空白新項且選到比賽主項，自動勾選主項並維持 RPE，不覆蓋教練已填數值。 */
  const handleSelectEntry = (picked: SearchResultItem) => {
    const shouldAutoMain = !manualMainRef.current && picked.isCompetition === true && !item.isMain;
    if (shouldAutoMain) {
      onChange({
        ...item,
        exercise: picked.name,
        isMain: true,
        effort: "rpe",
        targetRir: undefined,
        targetRpe: isValidRpeValue(item.targetRpe) ? item.targetRpe : 7.5,
      });
    } else {
      set("exercise", picked.name);
    }
  };
  const isTop = item.isMain && item.scheme === "topset";
  /** 勾 Top set：自動帶預設值（組數至少 2、Top 3 下、回拉 85%），取消就回直排 */
  const setTop = (on: boolean) =>
    onChange(on
      ? { ...item, scheme: "topset", sets: Math.max(2, item.sets), topSetReps: item.topSetReps ?? 3, backoffPct: item.backoffPct ?? 85, volumeMode: item.volumeMode === "unlimited" ? "unlimited" : "anchored" }
      : { ...item, scheme: "straight" });

  return (
    <div className="rounded-lg bg-bg p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <span className="text-[11px] font-bold tracking-wide text-muted">動作 {itemIdx + 1}</span>
          {item.exercise.trim() && onPreview && (
            <ExerciseInfoButton exercise={item.exercise} onOpen={onPreview} />
          )}
        </div>
        <div className="flex items-center gap-3">
          <label className="flex shrink-0 items-center gap-1.5 text-xs text-muted">
            <input type="checkbox" checked={item.isMain} onChange={(e) => toggleMain(e.target.checked)} />
            主項
          </label>
          {item.isMain && (
            <label className="flex shrink-0 items-center gap-1.5 text-xs text-muted">
              <input type="checkbox" checked={isTop} onChange={(e) => setTop(e.target.checked)} />
              Top set
            </label>
          )}
          {item.logged ? (
            <span className="shrink-0 text-xs text-muted">已有紀錄</span>
          ) : (
            <button type="button" className="shrink-0 text-xs text-muted hover:text-brand" onClick={onRemove}>
              移除
            </button>
          )}
        </div>
      </div>
      <ExerciseCombobox
        value={item.exercise}
        disabled={item.logged}
        customNames={customExercises}
        onChange={(v) => set("exercise", v)}
        onSelectEntry={handleSelectEntry}
      />
      {!item.logged && (
        <div className="mt-2 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setPickerOpen(true)}
            className="rb-touch-btn px-3.5 text-[13px] font-medium text-[var(--text-primary)]"
          >
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 19.5V5a2 2 0 0 1 2-2h14v16H6a2 2 0 0 0-2 2zM20 19v3H6" />
            </svg>
            從動作庫選
          </button>
          <span className="text-[11.5px] text-muted">也可直接打字搜尋或自訂</span>
        </div>
      )}
      <ExercisePickerSheet
        key={pickerOpen ? "picker-open" : "picker-closed"}
        open={pickerOpen}
        customEntries={customExercises}
        onClose={() => setPickerOpen(false)}
        onSelect={handleSelectEntry}
      />
      <div className="mt-1"><LastWeekLine exercise={item.exercise} dayDate={dayDate} always /></div>

      {!isTop && <div className="mt-2 grid grid-cols-2 gap-2">{cell("組數", n("sets", "組數", PLAN_SETS.min, PLAN_SETS.max))}{cell("次數", n("reps", "次數", REPS.min, REPS.max))}</div>}
      {!isTop && !item.isMain && (
        <div className="mt-2">
          {cell("模式", (
            <select className={inputCls} value={item.volumeMode} onChange={(e) => set("volumeMode", e.target.value as "anchored" | "capacity" | "unlimited")}>
              <option value="anchored">組數固定</option><option value="capacity">容量（可加組）</option><option value="unlimited">無限加組（GTG）</option>
            </select>))}
        </div>
      )}

      {isTop ? (
        <div className="mt-2 space-y-2 rounded-lg border-l-4 border-brand bg-card p-3">
          <p className="text-xs font-semibold text-brand">Top set ＋ 回拉</p>
          <div className="grid grid-cols-2 gap-2">
            {cell("總組數（含 Top）", n("sets", "組數", PLAN_SETS.min, PLAN_SETS.max))}
            {cell("回拉次數", n("reps", "次數", REPS.min, REPS.max))}
          </div>
          <p className="text-[11px] font-semibold text-muted">Top set（第 1 組）</p>
          <div className="grid grid-cols-2 gap-2">
            {cell("Top 次數", <IntInput value={item.topSetReps ?? 3} id={fieldId("topSetReps")} error={errs.topSetReps}
              validate={(raw, v) => intRangeError(raw, v, 1, 10, "Top 次數")}
              onError={(m) => setFieldErr("topSetReps", m)}
              onCommit={(v) => set("topSetReps", v)} />)}
            {cell("Top 目標 RPE", <RpeSelect value={item.targetRpe} id={fieldId("targetRpe")}
              onChange={(v) => set("targetRpe", v ?? 7.5)} />)}
            {cell("Top 區間 下限 kg", <DecimalInput value={item.loadMinKg} id={fieldId("loadMinKg")} error={errs.loadMinKg}
              validate={(raw, v) => loadRangeError(raw, v, item.loadMaxKg, true)} onError={(m) => setFieldErr("loadMinKg", m)}
              onCommit={(v) => setRange(v ?? 0, item.loadMaxKg)} />)}
            {cell("Top 區間 上限 kg", <DecimalInput value={item.loadMaxKg} id={fieldId("loadMaxKg")} error={errs.loadMaxKg}
              validate={(raw, v) => loadRangeError(raw, v, item.loadMinKg, false)} onError={(m) => setFieldErr("loadMaxKg", m)}
              onCommit={(v) => setRange(item.loadMinKg, v ?? 0)} />)}
          </div>
          {roundNote && <p className="text-[11px] text-muted">{roundNote}</p>}
          <p className="text-[11px] font-semibold text-muted">回拉（第 2 組起）</p>
          <div className="grid grid-cols-2 gap-2">
            {cell("重量 % of Top", <IntInput value={item.backoffPct ?? 85} id={fieldId("backoffPct")} error={errs.backoffPct}
              validate={(raw, v) => intRangeError(raw, v, 50, 100, "回拉百分比")}
              onError={(m) => setFieldErr("backoffPct", m)}
              onCommit={(v) => set("backoffPct", v)} />)}
            {cell("回拉目標 RPE", <RpeSelect value={item.backoffRpe} id={fieldId("backoffRpe")} allowBlank
              blankLabel={`沿用 Top（${item.targetRpe}）`}
              onChange={(v) => set("backoffRpe", v)} />)}
            {cell("模式", (
              <select className={inputCls} value={item.volumeMode === "unlimited" ? "unlimited" : "anchored"} onChange={(e) => set("volumeMode", e.target.value as "anchored" | "unlimited")}>
                <option value="anchored">組數固定</option><option value="unlimited">無限加回拉（GTG）</option>
              </select>))}
          </div>
          <p className="text-[11px] text-muted">
            第 1 組 {item.topSetReps ?? 3} 下（區間內自己選），第 2 至 {item.sets} 組 {item.reps} 下，重量約 Top 的 {item.backoffPct ?? 85}%。回拉 RPE 留空就沿用 Top 的目標 RPE。{item.volumeMode === "unlimited" ? " 無限加回拉：Top 做完後學員可以一直按「➕」加回拉組（疲勞點）。" : ""}
          </p>
        </div>
      ) : item.isMain ? (
        <>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {cell("目標 RPE", <RpeSelect value={item.targetRpe} id={fieldId("targetRpe")}
              onChange={(v) => set("targetRpe", v ?? 7.5)} />)}
            {cell("最多加組", n("maxExtraSets", "最多加組", 0, 10))}
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {cell("重量區間 下限 kg", (
              <DecimalInput value={item.loadMinKg} id={fieldId("loadMinKg")} error={errs.loadMinKg}
                validate={(raw, v) => loadRangeError(raw, v, item.loadMaxKg, true)} onError={(m) => setFieldErr("loadMinKg", m)}
                onCommit={(v) => setRange(v ?? 0, item.loadMaxKg)} />))}
            {cell("重量區間 上限 kg", (
              <DecimalInput value={item.loadMaxKg} id={fieldId("loadMaxKg")} error={errs.loadMaxKg}
                validate={(raw, v) => loadRangeError(raw, v, item.loadMinKg, false)} onError={(m) => setFieldErr("loadMaxKg", m)}
                onCommit={(v) => setRange(item.loadMinKg, v ?? 0)} />))}
          </div>
          {roundNote && <p className="mt-1 text-[11px] text-muted">{roundNote}</p>}
          <div className="mt-2">
            {cell("模式", (
              <select className={inputCls} value={item.volumeMode} onChange={(e) => set("volumeMode", e.target.value as "anchored" | "capacity" | "unlimited")}>
                <option value="anchored">組數固定</option><option value="capacity">容量（可加組）</option><option value="unlimited">無限加組（GTG）</option>
              </select>))}
          </div>
          <p className="mt-1 text-[11px] text-muted">學員在這個區間內自己選重量。要改成 Top set 請勾上方的「Top set」。{item.volumeMode === "unlimited" ? " 無限加組：學員可以一直按「➕ 加一組」，系統不會建議加減。" : ""}</p>
        </>
      ) : (
        <>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {cell("強度指標", (
              <select className={inputCls} aria-label="強度指標" value={effort} onChange={(e) => setEffort(e.target.value as "rpe" | "rir" | "mrs")}>
                <option value="rpe">RPE</option><option value="mrs">MRS（做到技術力竭）</option><option value="rir">RIR（還能做幾下）</option>
              </select>))}
            {effort === "rpe" && cell("目標 RPE", <RpeSelect value={item.targetRpe} id={fieldId("targetRpe")}
              onChange={(v) => set("targetRpe", v ?? 7.5)} />)}
            {effort === "rir" && cell("目標 RIR", <IntInput value={item.targetRir ?? 2} id={fieldId("targetRir")} error={errs.targetRir}
              validate={(raw, v) => intRangeError(raw, v, 0, 10, "目標 RIR")}
              onError={(m) => setFieldErr("targetRir", m)}
              onCommit={(v) => setRir(v)} />)}
            {effort === "mrs" && <div className="flex items-end pb-2 text-xs text-muted">每組做到技術力竭</div>}
          </div>
          <p className="mt-1 text-[11px] text-muted">輔助項不設重量，學員自己選，只要記錄就好。</p>
        </>
      )}

      <input className={`${inputCls} mt-2`} placeholder="備註（選填）" value={item.note} onChange={(e) => set("note", e.target.value)} />
      <input className={`${inputCls} mt-2`} placeholder="熱身說明（選填，學員看得到，例：槓鈴 ×10、40kg ×5、60kg ×3）" value={item.warmup ?? ""} onChange={(e) => set("warmup", e.target.value)} />
      {item.isMain && <InlineStrategy item={item} onApply={(kg, rpe) => onChange({ ...item, loadMinKg: Math.max(0, kg - step), loadMaxKg: kg, plannedKg: toStep((Math.max(0, kg - step) + kg) / 2, step), ...(rpe != null ? { targetRpe: rpe } : {}) })}
        onApplySets={(sets, maxExtraSets) => onChange({ ...item, sets, volumeMode: "capacity", maxExtraSets })} />}
      {item.isMain && <RpeSuggest item={item} onApply={(kg) => setRange(Math.max(0, kg - step), kg + step)} />}
      {item.isMain && item.hint && (
        <div className="mt-2 rounded-lg bg-brand-soft p-2 text-xs">
          <p>
            {item.hint.basis === "actual" ? "上週實際平均" : "上週課表區間中點（上週沒有紀錄）"} <b>{item.hint.baseKg}</b> kg
            {item.hint.topKg ? `（Top set ${item.hint.topKg}）` : ""}　你的調整 {item.hint.step[0]}%～{item.hint.step[1]}%
          </p>
          <div className="mt-1">
            <button className="rounded border border-line bg-card px-2 py-1" onClick={() => setRange(item.hint!.suggested.min, item.hint!.suggested.max)}>
              套用建議區間 {item.hint.suggested.min}～{item.hint.suggested.max} kg</button>
          </div>
        </div>
      )}
      {VIDEO_ENABLED && item.lastVideo && <div className="mt-2"><VideoToggle id={item.lastVideo.id} label={`▶ 上一次訓練影片（${item.lastVideo.label}）`} /></div>}
      <div className="mt-3 flex justify-end">
        <button className="text-xs text-brand" onClick={() => { if (item.exercise) setOpen(false); }} disabled={!item.exercise}
          title={item.exercise ? "" : "先填動作名稱"}>收起 ▲</button>
      </div>
    </div>
  );
}

function EmptyWeek({ studentId, week, cycle, onLoaded }: { studentId: string; week: string; cycle: CycleInfo | null; onLoaded: () => void }) {
  const [error, setError] = useState<{ message: string; details: string[] }>({ message: "", details: [] });
  const [busy, setBusy] = useState(false);
  async function load() {
    setBusy(true); setError({ message: "", details: [] });
    try {
      await api("/api/coach/plan", { method: "PUT", body: { studentId, week, sample: true } });
      onLoaded();
    } catch (e) {
      setError({ message: e instanceof ApiError ? e.message : "載入失敗", details: e instanceof ApiError ? e.details : [] });
    }
    setBusy(false);
  }
  const canCopy = !!cycle;
  async function copyForward() {
    setBusy(true); setError({ message: "", details: [] });
    try {
      await api("/api/coach/cycles/copy-week", { body: { studentId, week } });
      onLoaded();
    } catch (e) {
      setError({ message: e instanceof ApiError ? e.message : "複製失敗", details: [] });
    }
    setBusy(false);
  }
  return (
    <Card>
      <h2 className="font-bold">這一週還沒有課表</h2>
      {canCopy && (
        <div className="mt-2 rounded-lg bg-brand-soft p-3 text-sm">
          <p className="font-semibold text-brand">第 {cycle!.weekNo} 週：複製{cycle!.weekNo === 1 ? "舊週期最後一週" : "上一週"}</p>
          <p className="mt-1 text-muted">把上一週的課原樣複製過來，重量區間不會自動變。蹲、臥、硬主項旁邊會顯示「上週實際平均重量 × 你設定的百分比」算出的建議區間，要不要套用由你決定。</p>
          <Btn onClick={copyForward} disabled={busy} className="mt-2">{busy ? "複製中…" : "複製上一週"}</Btn>
        </div>
      )}
      <p className="mt-1 text-sm text-muted">可以按下面的按鈕放入一份示範課表（週一、三、五），放進去之後每個欄位都能改。也可以用下面的「＋ 新增訓練日」自己從頭排，幾天訓練日就是 D1、D2…依序編號。</p>
      <div className="mt-3 flex items-center gap-3">
        <Btn onClick={load} disabled={busy}>{busy ? "載入中…" : "載入示範課表"}</Btn>
      </div>
      <ErrorList message={error.message} details={error.details} />
      <AddDay week={week} existing={[]} onAdd={async (date) => {
        setBusy(true); setError({ message: "", details: [] });
        try {
          // 先放一個占位動作，課表才會通過驗證；之後直接改名即可
          const placeholder = { ...blank(), exercise: "新動作" };
          await api("/api/coach/plan", { method: "PUT", body: { studentId, week, days: [{ date, title: "", isD2: false, items: [placeholder] }] } });
          onLoaded();
        } catch (e) { setError({ message: e instanceof ApiError ? e.message : "新增失敗", details: e instanceof ApiError ? e.details : [] }); }
        setBusy(false);
      }} />
    </Card>
  );
}

/**
 * 訓練週期：顯示這週在第幾週，可新增、改長度、改名稱、刪除。
 * create = 從頂部「＋ 開新週期」開啟：預填目前週期設定，儲存一律新增。
 * 新增時教練自己選開始週（本週、接在最後週期後、或指定日期），離今天太遠或和既有週期重疊會提醒，
 * 存好切到新週期 W1（onChanged 帶 startWeek）。
 */
function CycleCard({ studentId, cycle, cycles = [], onChanged, create = false, onCancel }: {
  studentId: string; cycle: CycleInfo | null; cycles?: CycleRef[]; onChanged: (startWeek?: string) => void;
  create?: boolean; onCancel?: () => void;
}) {
  const prefill = create ? newCyclePrefill(cycle) : null;
  const adding = create || !cycle;
  const today = todayTaipei();
  // 新週期從哪週開始由系統決定：學員最後實際練的那週的下一週（不用選日期）
  const { data: next } = useRemote(
    () => (adding && studentId ? api<{ lastTrained: string | null; nextWeek: string }>(`/api/coach/cycles/next-week?studentId=${studentId}`) : Promise.resolve(null)),
    `next-week|${studentId}|${adding}`,
  );
  const [editing, setEditing] = useState(create);
  const [name, setName] = useState(prefill ? prefill.name : cycle?.name ?? "");
  const [weeks, setWeeks] = useState(String(prefill ? prefill.weeks : cycle?.weeks ?? 4));
  const progSource = prefill ? prefill.progression : cycle?.progression;
  const prog = progSource?.stepRangePct ? progSource : DEFAULT_PROG;
  const [r, setR] = useState({
    squatLo: String(prog.stepRangePct.squat[0]), squatHi: String(prog.stepRangePct.squat[1]),
    benchLo: String(prog.stepRangePct.bench[0]), benchHi: String(prog.stepRangePct.bench[1]),
    deadLo: String(prog.stepRangePct.deadlift[0]), deadHi: String(prog.stepRangePct.deadlift[1]),
  });
  const [error, setError] = useState("");
  /** C9：百分比欄位錯誤（欄位名 → 訊息），即時限制 -20%～+20%。 */
  const [pctErr, setPctErr] = useState<Record<string, string>>({});
  /** C9：刪除週期的頁面內確認框（取代 window.prompt）。 */
  const [confirmDelete, setConfirmDelete] = useState(false);
  const fmtKg = (n: number) => String(Math.round(n * 100) / 100);
  /** C9：百分比輸入即時驗證；非數字、空白、超範圍都紅框＋小字，存檔前也會再擋一次。 */
  const setPct = (k: keyof typeof r, raw: string) => {
    setR((prev) => ({ ...prev, [k]: raw }));
    const msg = validateCyclePct(raw);
    setPctErr((prev) => {
      if (prev[k] === msg) return prev;
      const next = { ...prev };
      if (msg) next[k] = msg;
      else delete next[k];
      return next;
    });
  };
  /** C9：建議區間預覽（以「上週平均 100 kg」為例，算出建議重量區間）。 */
  const pctPreview = (lo: string, hi: string): string | null => {
    const a = Number(lo), b = Number(hi);
    if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
    if (a < CYCLE_PCT.min || a > CYCLE_PCT.max || b < CYCLE_PCT.min || b > CYCLE_PCT.max) return null;
    return `建議區間預覽：上週平均 100 kg → ${fmtKg(100 * (1 + a / 100))}～${fmtKg(100 * (1 + b / 100))} kg`;
  };

  async function save() {
    setError("");
    const bad = (["squatLo", "squatHi", "benchLo", "benchHi", "deadLo", "deadHi"] as const).some((k) => validateCyclePct(r[k]));
    if (bad) { setError("百分比需在 -20%～+20%，請先修正紅框欄位"); return; }
    if (!weeks || !Number.isInteger(Number(weeks)) || Number(weeks) < 1 || Number(weeks) > MAX_CYCLE_WEEKS) {
      setError(`週期長度需是 1 至 ${MAX_CYCLE_WEEKS} 週`); return;
    }
    const body = {
      studentId, name, weeks: Number(weeks),
      progression: { stepRangePct: {
        squat: [Number(r.squatLo), Number(r.squatHi)],
        bench: [Number(r.benchLo), Number(r.benchHi)],
        deadlift: [Number(r.deadLo), Number(r.deadHi)],
      } },
    };
    try {
      if (cycle && !create) {
        await api("/api/coach/cycles", { method: "PUT", body: { id: cycle.id, ...body } });
        setEditing(false); onChanged();
      } else {
        const r = await api<{ cycle: { startWeek: string } }>("/api/coach/cycles", { body });
        setEditing(false); onChanged(r.cycle.startWeek);
      }
    } catch (e) { setError(e instanceof ApiError ? e.message : "儲存失敗"); }
  }
  /** C9：刪除週期改用頁面內確認框（ConfirmDialog，要輸入週期名稱才會刪），不再用 window.prompt。 */
  async function doRemove() {
    if (!cycle) return;
    setConfirmDelete(false);
    try { await api(`/api/coach/cycles?id=${cycle.id}`, { method: "DELETE" }); onChanged(); }
    catch (e) { setError(e instanceof ApiError ? e.message : "刪除失敗"); }
  }

  if (!editing) {
    return (
      <Card className="flex items-center justify-between gap-2">
        {cycle ? (
          <div>
            <p className="text-xs text-muted">訓練週期</p>
            <p className="font-bold">{cycle.name}　第 {cycle.weekNo} / {cycle.weeks} 週</p>
            <p className="text-xs text-muted">共 {cycle.weeks} 週，目前看的是第 {cycle.weekNo} 週</p>
          </div>
        ) : <p className="text-sm text-muted">這位學員還沒有訓練週期。</p>}
        {cycle
          ? <button className="shrink-0 text-xs text-muted underline-offset-2 hover:underline" onClick={() => setEditing(true)}>週期設定</button>
          : <Btn variant="ghost" onClick={() => setEditing(true)}>＋ 新增週期</Btn>}
      </Card>
    );
  }
  return (
    <Card>
      <h2 className="font-bold">{create ? "開新週期" : cycle ? "修改訓練週期" : "新增訓練週期"}</h2>
      {create && cycle && <p className="mt-1 text-xs text-muted">已預填「{cycle.name}」的設定，名稱、總週數、推進區間都可改；儲存後直接切到新週期 W1 排課。</p>}
      {adding && (
        <div className="mt-3 space-y-1 rounded-lg bg-bg px-3 py-2 text-sm">
          {next ? (
            <>
              <p>新週期從 <b>{fmtDate(next.nextWeek, today)} 那週</b>開始（W1）。</p>
              <p className="text-xs text-muted">{next.lastTrained ? `學員最後練的是 ${fmtDate(next.lastTrained, today)} 那週的課，新週期接在下一週，不用選日期。` : "這位學員還沒有練過，從這週開始。"}</p>
              {startWeekWarnings(next.nextWeek, Number(weeks) || 1, cycles, today).filter((w) => w.includes("重疊")).map((w) => <p key={w} role="alert" className="text-xs text-warn">{w}</p>)}
            </>
          ) : <p className="text-xs text-muted">正在找學員最後練的週…</p>}
        </div>
      )}
      <p className="mt-3 text-sm font-semibold">每週調整區間（相對上週實際平均重量的 %）</p>
      <p className="text-xs text-muted">只有你看得到，可以填負數（減載）。複製上一週後，蹲、臥、硬主項旁邊會顯示「上週實際平均重量 ×（1 + 這個百分比）」當建議區間，要調多少由你決定。學員只看到你設的重量區間，區間內自己選。</p>
      <div className="mt-2 space-y-2">
        {([["蹲舉", "squatLo", "squatHi"], ["臥推", "benchLo", "benchHi"], ["硬舉", "deadLo", "deadHi"]] as const).map(([label, lo, hi]) => (
          <div key={label} className="space-y-1">
            <div className="flex items-center gap-2 text-sm">
              <span className="w-12 shrink-0">{label}</span>
              <input className={`${inputCls} ${pctErr[lo] ? "border-brand ring-1 ring-brand" : ""}`} inputMode="decimal" value={r[lo]} onChange={(e) => setPct(lo, e.target.value)} aria-label={`${label} 下限`} aria-invalid={!!pctErr[lo]} />
              <span className="text-muted">% ～</span>
              <input className={`${inputCls} ${pctErr[hi] ? "border-brand ring-1 ring-brand" : ""}`} inputMode="decimal" value={r[hi]} onChange={(e) => setPct(hi, e.target.value)} aria-label={`${label} 上限`} aria-invalid={!!pctErr[hi]} />
              <span className="text-muted">%</span>
            </div>
            {(pctErr[lo] || pctErr[hi]) && <p className="pl-14 text-[11px] text-brand">{pctErr[lo] ?? pctErr[hi]}</p>}
            {!(pctErr[lo] || pctErr[hi]) && pctPreview(r[lo], r[hi]) && <p className="pl-14 text-[11px] text-muted">{pctPreview(r[lo], r[hi])}</p>}
          </div>
        ))}
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <label className="col-span-2 block text-xs text-muted">名稱
          <input className={`${inputCls} mt-1`} placeholder="例：基礎力量期" value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="col-span-2 block text-xs text-muted">長度（週，1 至 {MAX_CYCLE_WEEKS}）
          <div className="mt-1 flex items-center gap-1">
            <button className="rounded-lg border border-line bg-white px-3 py-2" onClick={() => setWeeks(String(Math.max(1, Number(weeks) - 1)))}>−</button>
            <input className={`${inputCls} text-center`} inputMode="numeric" value={weeks}
              onChange={(e) => {
                const t = e.target.value;
                if (t === "") { setWeeks(""); return; }
                // C9：打字也要 clamp 到 1 至 MAX_CYCLE_WEEKS；非數字不寫入
                if (!/^\d+$/.test(t)) return;
                setWeeks(String(Math.max(1, Math.min(MAX_CYCLE_WEEKS, Number(t)))));
              }}
              onBlur={() => { if (!weeks || Number(weeks) < 1) setWeeks(String(cycle?.weeks ?? 4)); }} />
            <button className="rounded-lg border border-line bg-white px-3 py-2" onClick={() => setWeeks(String(Math.min(MAX_CYCLE_WEEKS, Number(weeks) + 1)))}>＋</button>
          </div>
        </label>
      </div>
      <div className="mt-3 flex gap-2"><Btn onClick={save}>{create ? "建立新週期" : "儲存"}</Btn><Btn variant="ghost" onClick={() => { setEditing(false); onCancel?.(); }}>取消</Btn></div>
      <ErrorList message={error} />
      {cycle && !create && (
        <div className="mt-6 border-t border-line pt-3">
          <button className="text-xs text-muted underline-offset-2 hover:text-brand hover:underline" onClick={() => setConfirmDelete(true)}>刪除這個週期…</button>
          <ConfirmDialog
            open={confirmDelete}
            title={`刪除週期「${cycle.name}」`}
            body="已排好的課不會被刪除。請輸入週期名稱確認刪除。"
            confirmLabel="刪除"
            cancelLabel="取消"
            danger
            requireText={cycle.name}
            onConfirm={doRemove}
            onCancel={() => setConfirmDelete(false)}
          />
        </div>
      )}
    </Card>
  );
}

/** 個人 RPE 表建議：用這位學員自己的表，算目標次數 × RPE 的重量。只是建議，按了才套用。 */
function RpeSuggest({ item, onApply }: { item: ItemDraft; onApply: (kg: number) => void }) {
  const model = useContext(ModelCtx);
  const lift = liftOf(item.exercise);
  const m = lift ? model?.lifts.find((l) => l.lift === lift) : null;
  const reps = item.scheme === "topset" ? item.topSetReps ?? 3 : item.reps;
  const s = m ? prescribeKg(m, reps, item.targetRpe) : null;
  if (!s) return null;
  const diff = Math.round((s.pct - s.defaultPct) * 10) / 10;
  return (
    <div className="mt-2 rounded-lg border border-line p-2 text-xs">
      <p>
        個人 RPE 表：{reps} 下 @RPE {item.targetRpe} ≈ <b>{s.pct}%</b>（預設表 {s.defaultPct}%{Math.abs(diff) >= 0.5 ? `，${diff > 0 ? "高" : "低"} ${Math.abs(diff)}%` : ""}）× 今日 1RM {s.oneRm} ≈ <b>{s.kg} kg</b>
      </p>
      <button type="button" className="mt-1 rounded border border-line bg-card px-2 py-1" onClick={() => onApply(s.kg)}>套用區間 {Math.max(0, s.kg - s.step)}～{s.kg + s.step} kg</button>
    </div>
  );
}

/** 讀手機裡記住的「上次看的週」；伺服器端沒有 localStorage 就當沒有。 */
function loadStoredWeek(studentId: string): string | null {
  if (typeof window === "undefined" || !studentId) return null;
  try {
    return readStoredWeek(JSON.parse(window.localStorage.getItem(PLAN_WEEK_KEY) ?? "null") as StoredWeeks | null, studentId, Date.now());
  } catch { return null; }
}

function saveStoredWeek(studentId: string, week: string | null): void {
  if (typeof window === "undefined" || !studentId) return;
  try {
    const prev = JSON.parse(window.localStorage.getItem(PLAN_WEEK_KEY) ?? "null") as StoredWeeks | null;
    window.localStorage.setItem(PLAN_WEEK_KEY, JSON.stringify(writeStoredWeek(prev, studentId, week, Date.now())));
  } catch { /* 存不了就算了，只是少了記住週的方便 */ }
}
