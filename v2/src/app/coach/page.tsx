"use client";

import Link from "next/link";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { BodyweightCard } from "@/components/bodyweight-card";
import { CoachDashboard } from "@/components/coach-dashboard";
import { CompetitionsPanel } from "@/components/competitions-panel";
import { CycleOverviewView } from "@/components/cycle-overview";
import { CycleSheetView } from "@/components/cycle-sheet";
import { ExecutionView } from "@/components/execution-view";
import {
  ExerciseInfoButton,
  ExerciseQuickSheet,
  type ExerciseQuickSheetTarget,
} from "@/components/exercise-quick-sheet";
import { useLongPress } from "@/components/use-long-press";
import { GoalCard } from "@/components/goal-card";
import { HistoryInsights } from "@/components/history-insights";
import { ImportedHistory } from "@/components/imported-history";
import { InsightsPanel } from "@/components/insights-panel";
import { PainView } from "@/components/pain-panel";
import { StudentPassword } from "@/components/password-panels";
import { PersonalModelCard } from "@/components/personal-model-card";
import { LIGHT_DOT, PlanStatusPill, usePlanStatus } from "@/components/plan-status-card";
import { PlanWeek } from "@/components/plan-week";
import { ProfileForm } from "@/components/profile-form";
import { RecordsPanel } from "@/components/records-panel";
import { RecoveryAssessmentCard } from "@/components/recovery-assessment-card";
import { RpeAccuracyCard } from "@/components/rpe-accuracy-card";
import { RpeTableCard } from "@/components/rpe-table-card";
import { ConfirmDialog } from "@/components/save-status";
import { ScienceCards } from "@/components/science-cards";
import { Btn, Card, ErrorList, Fold, inputCls, Skeleton } from "@/components/shell";
import { useStudents, type StudentRow } from "@/components/student-picker";
import { SubstitutionsPanel } from "@/components/substitutions-panel";
import { WeightTrend } from "@/components/weight-trend";
import { api, ApiError, useRemote } from "@/lib/client";
import { DEMO_DATA_ENABLED, VIDEO_ENABLED } from "@/lib/features";
import type { StudentOverview } from "@/lib/overview";
import { displayDayTitle } from "@/lib/program";
import { CURVE_STATUS_LABEL, LIFT_LABEL, type CurveReport } from "@/lib/progression-curve";
import type { Readiness } from "@/lib/types";

type Tab = "week" | "cycle" | "data";
const TAB_FROM_URL: Record<string, Tab> = {
  week: "week",
  exec: "week",
  cycle: "cycle",
  sheet: "cycle",
  hist: "cycle",
  data: "data",
  dash: "data",
};

interface PlanSummaryDay {
  date: string;
  title: string;
  status?: "todo" | "done" | "skipped";
  items: {
    exercise: string;
    isMain: boolean;
    sets: number;
    actual?: { done: number; best: { kg: number; reps: number; rpe: number } | null };
  }[];
}

interface PlanSummaryRes {
  week: string;
  days: PlanSummaryDay[];
  cycle: { id: string; name: string; weekNo: number; weeks: number } | null;
}

const COMP_LIFT_NAME: Record<"squat" | "bench" | "deadlift", string> = {
  squat: "低槓深蹲",
  bench: "競技臥推",
  deadlift: "傳統硬舉",
};

function studentStatusMeta(ov?: StudentOverview): { dot: string; label: string } {
  if (!ov) return { dot: "bg-[var(--status-watch)]", label: "檢視中" };
  if (ov.light === "red" || ov.flags.some((f) => f.includes("不適") || f.includes("天沒練"))) {
    return { dot: "bg-[var(--status-alert)]", label: "需優先關注" };
  }
  if (ov.light === "yellow" || ov.flags.length > 0) {
    return { dot: "bg-[var(--status-watch)]", label: "留意狀態" };
  }
  return { dot: "bg-[var(--status-ok)]", label: "狀態正常" };
}

function summarizeJudgment(ov?: StudentOverview, curve?: CurveReport | null): { headline: string; note: string } {
  const warnRecovery = (curve?.recovery ?? []).filter((r) => r.tone === "warn");
  const canPush = (curve?.lifts ?? [])
    .filter((l) => l.suggestion && l.suggestion.ratePct > 0)
    .map((l) => LIFT_LABEL[l.lift]);
  const fatigueLifts = (curve?.lifts ?? []).filter((l) => l.status === "fatigue" || l.status === "over");

  if (ov?.light === "red" || fatigueLifts.length >= 2) {
    return {
      headline: "留意疲勞累積",
      note: ov?.flags[0] ?? "建議檢視減量與恢復",
    };
  }
  if (warnRecovery.length > 0 || (ov?.flags.length ?? 0) > 0) {
    return {
      headline: "局部需留意",
      note: ov?.flags[0] ?? warnRecovery[0]?.text.slice(0, 18) ?? "觀察本週 RPE 變化",
    };
  }
  if (canPush.length > 0) {
    return {
      headline: "恢復正常",
      note: `${canPush.join("與")}可推進`,
    };
  }
  return {
    headline: "狀態穩定",
    note: "持續追蹤本週訓練",
  };
}

export default function CoachHomeRoute() {
  return (
    <Suspense fallback={<Skeleton />}>
      <CoachHome />
    </Suspense>
  );
}

function CoachHome() {
  const params = useSearchParams();
  const router = useRouter();
  const fromUrl = params.get("studentId") ?? "";
  const urlTab: Tab = TAB_FROM_URL[params.get("tab") ?? ""] ?? "week";
  const { students, reload } = useStudents();
  const { data: overviewData } = useRemote(
    () => api<{ students: StudentOverview[] }>("/api/coach/overview"),
    "coach-ov-meta",
  );
  const [picked, setPicked] = useState(fromUrl);
  const [tab, setTab] = useState<Tab>(urlTab);
  const [adding, setAdding] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [previewTarget, setPreviewTarget] = useState<ExerciseQuickSheetTarget | null>(null);
  const [unsaved, setUnsaved] = useState(false);
  const [pending, setPending] = useState<(() => void) | null>(null);
  const guard = (fn: () => void) => {
    if (unsaved) setPending(() => fn);
    else fn();
  };

  const status = usePlanStatus();
  const reloadRef = useRef(status.reload);
  useEffect(() => {
    reloadRef.current = status.reload;
  });
  const [jump, setJump] = useState<{ sid: string; week: string; n: number } | null>(null);
  const wasUnsaved = useRef(false);
  const onUnsaved = useCallback((u: boolean) => {
    setUnsaved(u);
    if (wasUnsaved.current && !u) reloadRef.current();
    wasUnsaved.current = u;
  }, []);

  const id = picked || students?.[0]?.id || "";
  const { data: planSummary } = useRemote(
    () => (id ? api<PlanSummaryRes>(`/api/coach/plan?studentId=${id}`) : Promise.resolve(null)),
    `coach-student-plan|${id}`,
  );
  const { data: curve } = useRemote(
    () =>
      id
        ? api<CurveReport>(
            `/api/coach/curve?studentId=${id}${planSummary?.week ? `&week=${planSummary.week}` : ""}`,
          )
        : Promise.resolve(null),
    `coach-student-curve|${id}|${planSummary?.week ?? ""}`,
  );

  if (!students) return <Skeleton />;
  const student = adding ? undefined : students.find((s) => s.id === id);
  const ovMap = new Map((overviewData?.students ?? []).map((x) => [x.id, x]));
  const studentOv = student ? ovMap.get(student.id) : undefined;

  const pickerLights: Record<string, string> = {};
  for (const s of students) {
    const ov = ovMap.get(s.id);
    if (ov?.light) {
      pickerLights[s.id] =
        ov.light === "red"
          ? "bg-[var(--status-alert)]"
          : ov.light === "yellow"
            ? "bg-[var(--status-watch)]"
            : "bg-[var(--status-ok)]";
    } else {
      const ps = status.data?.students.find((x) => x.studentId === s.id);
      if (ps) pickerLights[s.id] = LIGHT_DOT[ps.light];
    }
  }

  const cycleInfo = studentOv?.cycle ?? planSummary?.cycle ?? null;
  const judgment = summarizeJudgment(studentOv, curve);
  const reportWeekLabel = cycleInfo ? `W${cycleInfo.weekNo}` : "本週";
  const reportHref = student
    ? studentOv?.latestWeeklyReport
      ? `/coach/report?studentId=${student.id}&week=${studentOv.latestWeeklyReport.week}`
      : `/coach/report?studentId=${student.id}`
    : "/coach/report";

  return (
    <div className="pb-6">
      <StorageBanner />

      {(adding || students.length === 0) && (
        <div className="pt-3">
          <AddStudent
            onAdded={(sid) => {
              reload();
              setPicked(sid);
              setAdding(false);
            }}
            onCancel={students.length ? () => setAdding(false) : undefined}
          />
        </div>
      )}

      {student && (
        <>
          {/* 1. 單層頂部：學員下拉切換（>=44px）＋ 狀態圓點 ＋ 「⋯」帳號選單 */}
          <StudentTopHeader
            key={`hdr-${id}`}
            students={students}
            current={student}
            lights={pickerLights}
            overview={studentOv}
            cycle={cycleInfo}
            accountOpen={accountOpen}
            editing={renaming}
            onEditingChange={setRenaming}
            onSelect={(sid) =>
              guard(() => {
                setAdding(false);
                setAccountOpen(false);
                setRenaming(false);
                setPreviewTarget(null);
                setPicked(sid);
              })
            }
            onAdd={() => guard(() => setAdding(true))}
            onToggleAccount={() => setAccountOpen((v) => !v)}
            onSaved={reload}
          />

          {/* 「⋯」帳號與改名設定面板 */}
          {accountOpen && (
            <div className="border-b border-[var(--rule)] py-3.5 text-[12.5px]">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[11px] font-medium tracking-[0.09em] text-[var(--text-muted)]">
                  帳號與設定
                </span>
                <button
                  type="button"
                  onClick={() => setAccountOpen(false)}
                  className="min-h-[44px] px-2 text-[12px] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  關閉
                </button>
              </div>
              <div className="mt-1 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[var(--text-secondary)]">學員姓名：{student.name}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setAccountOpen(false);
                      setRenaming(true);
                    }}
                    className="rb-touch-btn px-3 text-[12.5px] font-medium text-[var(--text-primary)]"
                  >
                    改名
                  </button>
                </div>
                {student.email && <p className="text-[var(--text-muted)]">登入帳號：{student.email}</p>}
                {student.email && <StudentPassword key={`pw-${id}`} studentId={id} />}
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <a
                    href={`/api/coach/export?studentId=${id}`}
                    className="inline-flex min-h-[44px] items-center text-[12.5px] font-medium text-[var(--text-primary)] underline underline-offset-2"
                  >
                    匯出訓練紀錄（CSV）
                  </a>
                  {DEMO_DATA_ENABLED && (
                    <DemoLoader key={`demo-${id}`} studentId={id} name={student.name} onDone={reload} />
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 2. 排課燈號（全部排好時收成一行細線） */}
          <PlanStatusPill
            data={status.data}
            onOpen={(sid, week) =>
              guard(() => {
                setAdding(false);
                setAccountOpen(false);
                setRenaming(false);
                setPicked(sid);
                setTab("week");
                setEditorOpen(true);
                setJump((j) => ({ sid, week, n: (j?.n ?? 0) + 1 }));
              })
            }
          />

          {/* 3. 目標賽事 與 本週判讀 1px 細線雙欄 */}
          <section
            aria-label="目標賽事與本週判讀"
            className="grid grid-cols-[1fr_1px_1fr] border-b border-[var(--rule)] py-4"
          >
            <div className="min-w-0 pr-4">
              <p className="font-mono text-[11px] font-medium tracking-[0.08em] text-[var(--text-muted)]">
                目標賽事
              </p>
              {studentOv?.nextCompetition ? (
                <>
                  <p className="mt-1 truncate text-[15px] font-medium text-[var(--text-primary)]">
                    {studentOv.nextCompetition.name}
                  </p>
                  <p className="mt-1 font-mono text-[22px] font-light leading-[1.1] tracking-[-0.02em] text-[var(--text-primary)] tabular-nums">
                    {studentOv.nextCompetition.days}{" "}
                    <span className="text-[12px] font-normal text-[var(--text-muted)]">
                      天 · {studentOv.nextCompetition.date.slice(5).replace("-", "/")}
                    </span>
                  </p>
                </>
              ) : (
                <>
                  <p className="mt-1 text-[15px] font-medium text-[var(--text-secondary)]">尚未設定</p>
                  <button
                    type="button"
                    onClick={() => guard(() => setTab("cycle"))}
                    className="mt-1 text-[12px] text-[var(--text-muted)] underline-offset-2 hover:text-[var(--text-primary)] hover:underline"
                  >
                    前往週期新增
                  </button>
                </>
              )}
            </div>
            <div className="bg-[var(--rule)]" aria-hidden="true" />
            <div className="min-w-0 pl-4">
              <p className="font-mono text-[11px] font-medium tracking-[0.08em] text-[var(--text-muted)]">
                {reportWeekLabel} 判讀
              </p>
              <p className="mt-1 truncate text-[15px] font-medium text-[var(--text-primary)]">
                {judgment.headline}
              </p>
              <p className="mt-1.5 line-clamp-2 text-[12.5px] leading-snug text-[var(--text-muted)]">
                {judgment.note}
              </p>
            </div>
          </section>

          {/* 4. 極簡底線分頁列（44px 觸控高） */}
          <div className="flex items-center gap-6 border-b border-[var(--rule)]" role="tablist" aria-label="學員檢視分頁">
            {(
              [
                ["week", "本週"],
                ["cycle", "週期"],
                ["data", "數據"],
              ] as const
            ).map(([k, l]) => {
              const active = tab === k;
              return (
                <button
                  key={k}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => guard(() => setTab(k))}
                  className={`relative flex min-h-[44px] items-center px-0.5 text-[14px] transition ${
                    active
                      ? "font-semibold text-[var(--text-primary)]"
                      : "font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  <span>{l}</span>
                  {active && (
                    <span className="absolute inset-x-0 bottom-0 h-[2px] bg-[var(--text-primary)]" aria-hidden="true" />
                  )}
                </button>
              );
            })}
          </div>

          {tab === "week" && (
            <div className="space-y-4 pt-4">
              {/* 主項推進建議（極簡 1px 細線清單） */}
              <section aria-label="主項推進建議">
                <p className="font-mono text-[11px] font-medium tracking-[0.09em] text-[var(--text-muted)]">
                  主項推進建議
                </p>
                {curve && curve.lifts.length > 0 ? (
                  <ul className="mt-1 divide-y divide-[var(--rule)] border-b border-[var(--rule)]">
                    {curve.lifts.map((l) => {
                      const s = l.suggestion;
                      const rateText = s
                        ? s.ratePct > 0
                          ? `+${s.ratePct}%`
                          : s.ratePct < 0
                            ? `${s.ratePct}%`
                            : "維持 0%"
                        : "尚無紀錄";
                      const setsCount = l.mode.sets?.min ?? l.weeks.at(-1)?.workingSets ?? null;
                      const statusShort = CURVE_STATUS_LABEL[l.status].replace("在推進曲線上", "曲線正常");
                      const isPositive = Boolean(s && s.ratePct > 0);
                      const isDrop = Boolean(s && s.ratePct < 0);
                      const exerciseName = COMP_LIFT_NAME[l.lift];
                      return (
                        <CoachLiftRow
                          key={l.lift}
                          exercise={exerciseName}
                          subtitle={`${setsCount ? `${setsCount} 組 · ` : ""}${statusShort}`}
                          rateText={rateText}
                          tone={isDrop ? "drop" : isPositive ? "positive" : "neutral"}
                          onPreview={() =>
                            setPreviewTarget({
                              studentId: id,
                              exercise: exerciseName,
                              lift: l.lift,
                              week: planSummary?.week,
                            })
                          }
                        />
                      );
                    })}
                  </ul>
                ) : (
                  <p className="border-b border-[var(--rule)] py-4 text-[13px] text-[var(--text-muted)]">
                    近幾週尚無主項正式組紀錄。
                  </p>
                )}
              </section>

              {/* 本週課表摘要清單 + 前往排課連結 */}
              <section aria-label="本週課表">
                <div className="flex items-center justify-between">
                  <p className="font-mono text-[11px] font-medium tracking-[0.09em] text-[var(--text-muted)]">
                    本週課表
                  </p>
                  <Link
                    href={`/coach/plan?studentId=${id}`}
                    className="inline-flex min-h-[44px] items-center text-[12.5px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    前往排課 →
                  </Link>
                </div>

                {planSummary && planSummary.days.length > 0 ? (
                  <ul className="divide-y divide-[var(--rule)] border-b border-[var(--rule)]">
                    {planSummary.days.map((d, idx) => {
                      const cleanTitle = displayDayTitle(d.title);
                      const firstMain = d.items.find((x) => x.isMain);
                      const titleText = cleanTitle || firstMain?.exercise || `訓練日 ${idx + 1}`;
                      const totalSets = d.items.reduce((acc, x) => acc + x.sets, 0);
                      const doneSets = d.items.reduce((acc, x) => acc + (x.actual?.done ?? 0), 0);
                      const bestMainKg = firstMain?.actual?.best?.kg ?? null;
                      let statusNode: React.ReactNode;
                      if (d.status === "done") {
                        statusNode = (
                          <span className="font-mono text-[12.5px] text-[var(--text-primary)]">
                            已完成{bestMainKg ? ` · ${bestMainKg} kg` : ""}
                          </span>
                        );
                      } else if (d.status === "skipped") {
                        statusNode = <span className="font-mono text-[12.5px] text-[var(--text-dim)]">這天沒練</span>;
                      } else if (doneSets > 0) {
                        statusNode = (
                          <span className="font-mono text-[12.5px] font-semibold text-[var(--accent)]">
                            進行中 · {doneSets}/{totalSets} 組
                          </span>
                        );
                      } else {
                        statusNode = (
                          <span className="font-mono text-[12.5px] text-[var(--text-muted)]">
                            尚未開始 · {totalSets} 組
                          </span>
                        );
                      }
                      return (
                        <li
                          key={d.date}
                          className="flex min-h-[46px] items-center justify-between gap-3 py-2"
                        >
                          <span className="min-w-0 truncate text-[14px] text-[var(--text-primary)]">
                            D{idx + 1} {titleText}
                          </span>
                          <span className="shrink-0 tabular-nums">{statusNode}</span>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="border-b border-[var(--rule)] py-4 text-[13px] text-[var(--text-muted)]">
                    本週尚未排課，可點右上方「前往排課」開始規劃。
                  </p>
                )}
              </section>

              {/* 每屏單一主動作（54px 高對比週報入口） */}
              <div className="pt-1">
                <Link
                  href={reportHref}
                  className="btn-primary flex min-h-[54px] w-full items-center justify-center rounded-[16px] px-4 text-[15.5px] font-semibold"
                >
                  檢視 {reportWeekLabel} 週報
                </Link>
              </div>

              {/* 內嵌完整課表編輯與逐組紀錄（預設收合，點開即時操作） */}
              <div className="space-y-3 pt-1">
                <Fold
                  lazy
                  defaultOpen={editorOpen}
                  title="本週課表編輯"
                  sub="原地微調本週訓練動作與重量"
                >
                  <PlanWeek
                    key={`wk-${id}-${jump?.sid === id ? jump.n : 0}`}
                    fixedStudentId={id}
                    initialWeek={jump?.sid === id ? jump.week : undefined}
                    onUnsavedChange={onUnsaved}
                  />
                </Fold>
                <Fold lazy title="逐組紀錄與影片" sub="每一組的重量、次數、RPE，可以修改或補登">
                  <ExecutionView key={`ex-${id}`} studentId={id} />
                </Fold>
              </div>
            </div>
          )}

          {tab === "data" && (
            <div className="space-y-4 pt-4">
              <CoachDashboard
                key={`dash-${id}`}
                studentId={id}
                onPlan={() => router.push(`/coach/plan?studentId=${id}`)}
              />
              <Note
                key={`n-${id}`}
                studentId={id}
                initial={student.coachNote}
                initialTarget={student.targetWeightKg}
                onSaved={reload}
              />
              <PainView key={`pain-${id}`} studentId={id} />
              <InsightsPanel key={`i-${id}`} studentId={id} />
              <SubstitutionsPanel key={`sub-${id}`} studentId={id} />
              <ReadinessView key={`r-${id}`} studentId={id} />
            </div>
          )}

          {tab === "cycle" && (
            <div className="space-y-4 pt-4">
              <CompetitionsPanel key={`comp-${id}`} studentId={id} />
              <GoalCard key={`goal-${id}`} studentId={id} />
              <CycleOverviewView key={`c-${id}`} studentId={id} />
              <Fold lazy title="課表總表" sub="整個週期每週排了什麼、做了什麼">
                <CycleSheetView key={`t-${id}`} studentId={id} />
              </Fold>
              <Fold lazy title="歷史" sub="舊課表與過去週期的推進">
                <HistoryInsights key={`hi-${id}`} studentId={id} planning />
                <ImportedHistory
                  key={`h-${id}`}
                  base={`/api/coach/imported-history?studentId=${id}`}
                  emptyText="這位學員還沒有匯入舊課表。可由「舊課表匯入」將 Google 試算表歷史課表匯入。"
                />
              </Fold>
              <BodyweightCard key={`bw-${id}`} studentId={id} />
              <Fold title="學員檔案" sub="基本資料、恢復力四元素評估">
                <Card key={`pf-${id}`}>
                  <h2 className="font-semibold">基本資料</h2>
                  <p className="mb-2 text-xs text-muted">生日、身高、體重（用來算年齡與 BMI）。</p>
                  <ProfileForm studentId={id} />
                </Card>
                <RecoveryAssessmentCard key={`ra4-${id}`} studentId={id} />
              </Fold>
              <Fold title="重量與紀錄" sub="重量走勢、個人紀錄">
                <WeightTrend key={`w-${id}`} studentId={id} />
                <RecordsPanel key={`rec-${id}`} studentId={id} />
              </Fold>
              <Fold title="模型與科學參考" sub="RPE 準確度、個人 RPE 表、體能模型">
                <RpeAccuracyCard key={`ra-${id}`} studentId={id} />
                <RpeTableCard key={`rpe-${id}`} studentId={id} />
                <PersonalModelCard key={`pm-${id}`} studentId={id} />
                <ScienceCards key={`sci-${id}`} studentId={id} />
              </Fold>
            </div>
          )}
        </>
      )}

      <ConfirmDialog
        open={pending !== null}
        title="有還沒儲存的修改"
        body="這週的課表有還沒儲存的修改，現在離開會遺失。確定要捨棄這些修改嗎？"
        confirmLabel="捨棄修改"
        cancelLabel="留下來"
        onConfirm={() => {
          const fn = pending;
          setPending(null);
          setUnsaved(false);
          fn?.();
        }}
        onCancel={() => setPending(null)}
      />
      <ExerciseQuickSheet
        key={previewTarget ? `${previewTarget.studentId}|${previewTarget.exercise}|${previewTarget.week ?? ""}` : "coach-quick-closed"}
        target={previewTarget}
        onClose={() => setPreviewTarget(null)}
      />
    </div>
  );
}

/** 教練學員頁主項列：長按或點擊資訊圖示檢視上週紀錄與目前週期趨勢。 */
function CoachLiftRow({
  exercise,
  subtitle,
  rateText,
  tone,
  onPreview,
}: {
  exercise: string;
  subtitle: string;
  rateText: string;
  tone: "drop" | "positive" | "neutral";
  onPreview: () => void;
}) {
  const { pressing, handlers } = useLongPress({ onLongPress: onPreview });
  return (
    <li
      {...handlers}
      data-exercise-row={exercise}
      style={{ WebkitTouchCallout: "none" }}
      className={`flex min-h-[54px] select-none items-center justify-between gap-2 py-2.5 transition-colors ${
        pressing ? "bg-[var(--surface-control)]" : ""
      }`}
    >
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-medium text-[var(--text-primary)]">{exercise}</p>
        <p className="mt-0.5 text-[12px] text-[var(--text-muted)]">{subtitle}</p>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <span
          className={`font-mono text-[15px] tabular-nums ${
            tone === "drop"
              ? "font-semibold text-[var(--accent)]"
              : tone === "positive"
                ? "font-medium text-[var(--text-primary)]"
                : "text-[var(--text-muted)]"
          }`}
        >
          {rateText}
        </span>
        <ExerciseInfoButton exercise={exercise} onOpen={onPreview} />
      </div>
    </li>
  );
}

/** 單層學員頂部：學員下拉切換 ＋ 6px 狀態點 ＋ 「⋯」帳號選單 ＋ 週期元資料列。 */
function StudentTopHeader({
  students,
  current,
  lights,
  overview,
  cycle,
  accountOpen,
  editing,
  onEditingChange: setEditing,
  onSelect,
  onAdd,
  onToggleAccount,
  onSaved,
}: {
  students: StudentRow[];
  current: StudentRow;
  lights: Record<string, string>;
  overview?: StudentOverview;
  cycle: { name: string; weekNo: number; weeks: number } | null;
  accountOpen: boolean;
  editing: boolean;
  onEditingChange: (v: boolean) => void;
  onSelect: (id: string) => void;
  onAdd: () => void;
  onToggleAccount: () => void;
  onSaved: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [value, setValue] = useState(current.name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("mousedown", onClick);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onClick);
      window.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  async function save() {
    const next = value.trim();
    if (!next) {
      setError("請輸入學員姓名");
      return;
    }
    if (next === current.name) {
      setEditing(false);
      return;
    }
    setBusy(true);
    setError("");
    try {
      await api("/api/coach/students", { method: "PATCH", body: { studentId: current.id, name: next } });
      setEditing(false);
      onSaved();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "儲存失敗");
    } finally {
      setBusy(false);
    }
  }

  if (editing) {
    return (
      <div className="space-y-2 border-b border-[var(--rule)] py-3">
        <div className="flex items-center gap-2">
          <input
            className={`${inputCls} max-w-xs text-[16px] font-semibold`}
            value={value}
            maxLength={40}
            autoFocus
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void save();
              if (e.key === "Escape") {
                setValue(current.name);
                setEditing(false);
              }
            }}
          />
          <Btn onClick={save} disabled={busy} className="px-3.5 text-[13px]">
            {busy ? "儲存中…" : "儲存"}
          </Btn>
          <Btn
            variant="ghost"
            onClick={() => {
              setValue(current.name);
              setEditing(false);
              setError("");
            }}
            className="px-3.5 text-[13px]"
          >
            取消
          </Btn>
        </div>
        <ErrorList message={error} />
      </div>
    );
  }

  const st = studentStatusMeta(overview);
  const metaLeft = [
    cycle ? `${cycle.name} · W${cycle.weekNo} / ${cycle.weeks} 週` : "尚無進行中週期",
    current.targetWeightKg ? `${current.targetWeightKg} kg 級` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const metaRight = current.lastActivity
    ? `${current.lastActivity.slice(5, 10).replace("-", "/")} 更新`
    : "尚無紀錄";

  return (
    <header className="border-b border-[var(--rule)] pb-3.5 pt-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="relative min-w-0" ref={menuRef}>
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-expanded={menuOpen}
            aria-haspopup="listbox"
            className="inline-flex min-h-[44px] max-w-full items-center gap-2.5 text-left"
          >
            <h1 className="truncate text-[26px] font-semibold leading-[1.15] tracking-[-0.025em] text-[var(--text-primary)]">
              {current.name}
            </h1>
            <span className="inline-flex h-[32px] w-[32px] shrink-0 items-center justify-center rounded-[10px] border border-[var(--border-control)] bg-[var(--surface-control)] text-[var(--text-secondary)]">
              <svg
                viewBox="0 0 24 24"
                width="14"
                height="14"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                className={`transition-transform ${menuOpen ? "rotate-180" : ""}`}
                aria-hidden="true"
              >
                <path d="M6 9l6 6 6-6" />
              </svg>
            </span>
          </button>

          {menuOpen && (
            <div
              role="listbox"
              aria-label="切換學員"
              className="absolute left-0 top-full z-30 mt-1.5 w-[240px] overflow-hidden rounded-[14px] border border-[var(--rule-strong)] bg-[var(--surface-nav)] shadow-xl"
            >
              <div className="max-h-64 divide-y divide-[var(--rule)] overflow-y-auto overscroll-contain pb-2 scroll-pb-2">
                {students.map((s) => {
                  const active = s.id === current.id;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      role="option"
                      aria-selected={active}
                      onClick={() => {
                        setMenuOpen(false);
                        onSelect(s.id);
                      }}
                      className={`flex min-h-[46px] w-full items-center justify-between gap-2 px-3.5 text-left text-[14px] transition ${
                        active
                          ? "bg-[var(--surface-nav-active)] font-semibold text-[var(--text-primary)]"
                          : "text-[var(--text-secondary)] hover:bg-[var(--surface-control-hover)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <span
                          className={`h-[6px] w-[6px] shrink-0 rounded-full ${lights[s.id] ?? "bg-[var(--status-watch)]"}`}
                          aria-hidden="true"
                        />
                        <span className="truncate">{s.name}</span>
                      </span>
                      {active && <span className="font-mono text-[12px]">✓</span>}
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onAdd();
                }}
                className="flex min-h-[46px] w-full items-center gap-2 border-t border-[var(--rule)] px-3.5 text-left text-[13.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-control-hover)]"
              >
                <span>＋</span>
                <span>新增學員</span>
              </button>
            </div>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[var(--text-primary)]">
            <span className={`h-[6px] w-[6px] rounded-full ${st.dot}`} aria-hidden="true" />
            <span>{st.label}</span>
          </span>
          <button
            type="button"
            onClick={onToggleAccount}
            aria-expanded={accountOpen}
            aria-label="帳號與設定"
            className={`rb-touch-btn h-[44px] w-[44px] text-[16px] ${
              accountOpen ? "border-[var(--text-primary)] text-[var(--text-primary)]" : ""
            }`}
          >
            ⋯
          </button>
        </div>
      </div>

      <div className="mt-1.5 flex items-center justify-between gap-2 text-[12.5px] text-[var(--text-muted)]">
        <span className="min-w-0 truncate">{metaLeft}</span>
        <span className="shrink-0 font-mono tabular-nums">{metaRight}</span>
      </div>
    </header>
  );
}

function StorageBanner() {
  const { data } = useRemote(() => api<{ mode: "drive" | "file"; oauthClient: boolean }>("/api/drive/status"), "drive");
  if (!data || data.mode === "drive") return null;
  return (
    <div className="mt-2 flex items-center justify-between gap-2 rounded-[12px] border border-[var(--rule)] bg-[var(--surface-control)] px-3 py-2 text-[12px] text-[var(--text-secondary)]">
      <span className="min-w-0 leading-snug">
        <b className="text-[var(--text-primary)]">本機暫存模式</b>：
        {data.oauthClient
          ? `連接雲端硬碟後可長期保存${VIDEO_ENABLED ? "紀錄與影片" : "紀錄"}。`
          : "尚未設定 Google 授權環境變數。"}
      </span>
      {data.oauthClient && (
        <a
          href="/api/drive/connect"
          className="btn-primary inline-flex min-h-[36px] shrink-0 items-center rounded-[10px] px-3 text-[12px] font-medium"
        >
          連接硬碟
        </a>
      )}
    </div>
  );
}

function AddStudent({ onAdded, onCancel }: { onAdded: (id: string) => void; onCancel?: () => void }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function add() {
    setBusy(true);
    setError("");
    try {
      const r = await api<{ student: { id: string } }>("/api/coach/students", { body: { name, email, password } });
      setName("");
      setEmail("");
      setPassword("");
      onAdded(r.student.id);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "新增失敗");
    }
    setBusy(false);
  }

  return (
    <Card className="p-4">
      <h2 className="text-[16px] font-semibold">新增學員</h2>
      <p className="mt-1 text-[12.5px] text-[var(--text-muted)]">
        建立後，學員用這組 Email 與密碼登入。密碼至少 6 個字元。
      </p>
      <div className="mt-3 space-y-2.5">
        <input className={inputCls} placeholder="姓名" value={name} onChange={(e) => setName(e.target.value)} />
        <input
          className={inputCls}
          type="email"
          autoCapitalize="none"
          placeholder="Email（登入帳號）"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <input className={inputCls} placeholder="密碼" value={password} onChange={(e) => setPassword(e.target.value)} />
      </div>
      <div className="mt-3.5 flex gap-2">
        <Btn onClick={add} disabled={busy}>
          {busy ? "建立中…" : "建立"}
        </Btn>
        {onCancel && (
          <Btn variant="ghost" onClick={onCancel}>
            取消
          </Btn>
        )}
      </div>
      <ErrorList message={error} />
    </Card>
  );
}

function Note({
  studentId,
  initial,
  initialTarget,
  onSaved,
}: {
  studentId: string;
  initial: string;
  initialTarget: number | null;
  onSaved: () => void;
}) {
  const [note, setNote] = useState(initial);
  const [target, setTarget] = useState(initialTarget === null ? "" : String(initialTarget));
  const [msg, setMsg] = useState("");

  async function save() {
    try {
      await api("/api/coach/note", {
        method: "PUT",
        body: { studentId, note, targetWeightKg: target.trim() === "" ? null : Number(target) },
      });
      setMsg("已儲存");
      onSaved();
    } catch (e) {
      setMsg(e instanceof ApiError ? e.message : "儲存失敗");
    }
  }

  return (
    <Card className="p-4">
      <h2 className="text-[15px] font-semibold">給學員的提醒與目標體重</h2>
      <textarea className={`${inputCls} mt-2.5 text-sm`} rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
      <label className="mt-2.5 block text-xs text-muted">
        目標體重 kg（選填，學員看得到）
        <input
          className={`${inputCls} mt-1 text-sm`}
          inputMode="decimal"
          value={target}
          onChange={(e) => setTarget(e.target.value)}
        />
      </label>
      <div className="mt-3 flex items-center gap-3">
        <Btn onClick={save} className="text-[13px]">
          儲存
        </Btn>
        <span className="text-xs text-muted">{msg}</span>
      </div>
    </Card>
  );
}

const READINESS_COLS: { key: keyof Readiness; label: string; unit?: string; fmt?: (v: number) => string }[] = [
  { key: "sleepHours", label: "睡眠", unit: "時" },
  { key: "hrv", label: "HRV", unit: "ms" },
  { key: "restingHr", label: "靜態心跳", unit: "bpm" },
  { key: "soreness", label: "痠痛", unit: "/5" },
  { key: "stress", label: "壓力", unit: "/5" },
  { key: "mood", label: "心情", unit: "/5" },
  { key: "bodyFeel", label: "體感", unit: "/5" },
  { key: "gripKg", label: "握力", unit: "kg" },
  { key: "bodyweightKg", label: "體重", unit: "kg" },
  { key: "waistCm", label: "腰圍", unit: "cm" },
  { key: "steps", label: "步數", fmt: (v) => v.toLocaleString() },
  { key: "proteinG", label: "蛋白", unit: "g" },
  { key: "carbsG", label: "碳水", unit: "g" },
];
const WEEKDAY = ["日", "一", "二", "三", "四", "五", "六"];

function ReadinessView({ studentId }: { studentId: string }) {
  const { data } = useRemote(() => api<{ readiness: Readiness[] }>(`/api/coach/readiness?studentId=${studentId}`), studentId);
  const rows = [...(data?.readiness ?? [])].reverse();
  const cols = READINESS_COLS.filter((c) => rows.some((r) => typeof r[c.key] === "number"));
  return (
    <Card className="p-4">
      <h2 className="text-[15px] font-semibold">每日狀態明細</h2>
      <p className="mt-0.5 text-xs text-muted">原始數值表，左右滑動可查看全部已填欄位。</p>
      {rows.length === 0 ? (
        <p className="mt-2 text-xs text-muted">還沒有紀錄。</p>
      ) : (
        <div className="-mx-4 mt-2.5 overflow-x-auto px-4">
          <table className="border-separate border-spacing-0 whitespace-nowrap text-xs tabular-nums">
            <thead className="text-muted">
              <tr>
                <th className="sticky left-0 z-10 bg-card py-1.5 pr-3 text-left font-medium">日期</th>
                {cols.map((c) => (
                  <th key={c.key} className="min-w-[3.5rem] px-2 py-1.5 text-right font-medium">
                    {c.label}
                    {c.unit && <span className="block text-[10px] font-normal">{c.unit}</span>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const wd = new Date(`${r.date}T00:00:00Z`).getUTCDay();
                return (
                  <tr
                    key={r.id}
                    className={
                      wd === 1
                        ? "[&>td]:border-t-2 [&>td]:border-t-[var(--rule-strong)]"
                        : "[&>td]:border-t [&>td]:border-t-[var(--rule)]"
                    }
                  >
                    <td className="sticky left-0 z-10 bg-card py-1.5 pr-3 text-left">
                      {r.date.slice(5).replace("-", "/")} <span className="text-muted">{WEEKDAY[wd]}</span>
                    </td>
                    {cols.map((c) => {
                      const v = r[c.key];
                      return (
                        <td key={c.key} className="px-2 py-1.5 text-right">
                          {typeof v === "number" ? (c.fmt ? c.fmt(v) : v) : <span className="text-muted">無</span>}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

function DemoLoader({ studentId, name, onDone }: { studentId: string; name: string; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  async function run() {
    if (
      !confirm(
        `這會清掉「${name}」原有的課表、訓練紀錄、週期與狀態，換成一份完整的示範資料（12 週課表、逐週記錄、恢復數據）。影片不會動。\n\n確定要載入嗎？`,
      )
    ) {
      return;
    }
    setBusy(true);
    setMsg("");
    try {
      const r = await api<{ weeks: number; loggedDays: number; readinessRows: number }>("/api/coach/demo", {
        body: { studentId, confirm: true },
      });
      setMsg(`已載入：${r.weeks} 週課表、${r.loggedDays} 天訓練記錄、${r.readinessRows} 天狀態數據。`);
      onDone();
    } catch (e) {
      setMsg(e instanceof ApiError ? e.message : "載入失敗");
    }
    setBusy(false);
  }
  return (
    <div>
      <button
        type="button"
        onClick={run}
        disabled={busy}
        className="rb-touch-btn border-dashed px-3 text-[12px] disabled:opacity-50"
      >
        {busy ? "載入中…" : "載入完整示範資料"}
      </button>
      {msg && <p className="mt-1 text-xs text-muted">{msg}</p>}
    </div>
  );
}
