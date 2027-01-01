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
import { FlagBadge, type FlagTone } from "@/components/flag-badge";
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
import { StudentPicker, useStudents } from "@/components/student-picker";
import { SubstitutionsPanel } from "@/components/substitutions-panel";
import { WeightTrend } from "@/components/weight-trend";
import { api, ApiError, useRemote } from "@/lib/client";
import { DEMO_DATA_ENABLED, VIDEO_ENABLED } from "@/lib/features";
import type { StudentOverview } from "@/lib/overview";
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

const LIGHT_TONE: Record<NonNullable<StudentOverview["light"]>, { tone: FlagTone; label: string }> = {
  red: { tone: "red", label: "紅燈" },
  yellow: { tone: "yellow", label: "黃燈" },
  green: { tone: "green", label: "綠燈" },
};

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
  const { data: overviewData } = useRemote(() => api<{ students: StudentOverview[] }>("/api/coach/overview"), "coach-ov-meta");
  const [picked, setPicked] = useState(fromUrl);
  const [tab, setTab] = useState<Tab>(urlTab);
  const [adding, setAdding] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [renaming, setRenaming] = useState(false);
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

  if (!students) return <Skeleton />;
  const id = picked || students[0]?.id || "";
  const student = adding ? undefined : students.find((s) => s.id === id);
  const ovMap = new Map((overviewData?.students ?? []).map((x) => [x.id, x]));
  const studentOv = student ? ovMap.get(student.id) : undefined;

  // 學員切換圓點優先反映準備度紅黃綠燈，無燈號則回退排課燈號
  const pickerLights: Record<string, string> = {};
  for (const s of students) {
    const ov = ovMap.get(s.id);
    if (ov?.light) {
      pickerLights[s.id] = ov.light === "red" ? "bg-[#ef4444]" : ov.light === "yellow" ? "bg-warn" : "bg-ok";
    } else {
      const ps = status.data?.students.find((x) => x.studentId === s.id);
      if (ps) pickerLights[s.id] = LIGHT_DOT[ps.light];
    }
  }

  return (
    <div className="space-y-3 pb-6">
      <StorageBanner />

      {/* 1. 排課狀態精簡膠囊（點擊展開詳情，不佔首屏） */}
      <PlanStatusPill
        data={status.data}
        onOpen={(sid, week) =>
          guard(() => {
            setAdding(false);
            setAccountOpen(false);
            setPicked(sid);
            setTab("week");
            setJump((j) => ({ sid, week, n: (j?.n ?? 0) + 1 }));
          })
        }
      />

      {/* 2. 精簡學員切換列（「＋」在最右側） */}
      <StudentPicker
        students={students}
        value={adding ? "" : id}
        onChange={(sid) =>
          guard(() => {
            setAdding(false);
            setAccountOpen(false);
            setRenaming(false);
            setPicked(sid);
          })
        }
        onAdd={() => guard(() => setAdding(true))}
        adding={adding}
        lights={pickerLights}
      />

      {(adding || students.length === 0) && (
        <AddStudent
          onAdded={(sid) => {
            reload();
            setPicked(sid);
            setAdding(false);
          }}
          onCancel={students.length ? () => setAdding(false) : undefined}
        />
      )}

      {student && (
        <>
          {/* 3. 精簡學員身份標頭 + 週報與帳號選單 */}
          <StudentIdentityBar
            key={`name-${id}`}
            studentId={id}
            name={student.name}
            lastActivity={student.lastActivity}
            overview={studentOv}
            accountOpen={accountOpen}
            onToggleAccount={() => setAccountOpen((v) => !v)}
            editing={renaming}
            onEditingChange={setRenaming}
            onSaved={reload}
          />

          {accountOpen && (
            <Card className="space-y-2.5 p-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-extrabold text-ink">帳號與匯出設定</span>
                <button type="button" onClick={() => setAccountOpen(false)} className="text-muted hover:text-ink">
                  關閉
                </button>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted">學員姓名：{student.name}</span>
                <button
                  type="button"
                  onClick={() => {
                    setAccountOpen(false);
                    setRenaming(true);
                  }}
                  className="font-semibold text-brand underline-offset-2 hover:underline"
                >
                  改名
                </button>
              </div>
              {student.email && <p className="text-muted">登入帳號：{student.email}</p>}
              {student.email && <StudentPassword key={`pw-${id}`} studentId={id} />}
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <a
                  href={`/api/coach/export?studentId=${id}`}
                  className="font-semibold text-brand underline-offset-2 hover:underline"
                >
                  匯出訓練紀錄（CSV）
                </a>
                {DEMO_DATA_ENABLED && <DemoLoader key={`demo-${id}`} studentId={id} name={student.name} onDone={reload} />}
              </div>
            </Card>
          )}

          {/* 4. 本週 / 週期 / 數據三頁籤（直達首屏） */}
          <div className="grid grid-cols-3 gap-1 rounded-xl border border-line bg-card p-1 text-xs" role="tablist">
            {(
              [
                ["week", "本週"],
                ["cycle", "週期"],
                ["data", "數據"],
              ] as const
            ).map(([k, l]) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={tab === k}
                onClick={() => guard(() => setTab(k))}
                className={`h-8 rounded-lg font-extrabold transition ${
                  tab === k ? "btn-primary" : "text-muted hover:text-ink"
                }`}
              >
                {l}
              </button>
            ))}
          </div>

          {tab === "week" && (
            <>
              <PlanWeek
                key={`wk-${id}-${jump?.sid === id ? jump.n : 0}`}
                fixedStudentId={id}
                initialWeek={jump?.sid === id ? jump.week : undefined}
                onUnsavedChange={onUnsaved}
              />
              <Fold lazy title="逐組紀錄與影片" sub="每一組的重量、次數、RPE，可以修改或補登">
                <ExecutionView key={`ex-${id}`} studentId={id} />
              </Fold>
            </>
          )}

          {tab === "data" && (
            <>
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
            </>
          )}

          {tab === "cycle" && (
            <>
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
                  <h2 className="font-bold">基本資料</h2>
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
            </>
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
    </div>
  );
}

/** 精簡學員身份標頭：姓名、燈號、週期與最近紀錄、右側「週報」與「⋯」設定。 */
function StudentIdentityBar({
  studentId,
  name,
  lastActivity,
  overview,
  accountOpen,
  onToggleAccount,
  editing,
  onEditingChange: setEditing,
  onSaved,
}: {
  studentId: string;
  name: string;
  lastActivity: string | null;
  overview?: StudentOverview;
  accountOpen: boolean;
  onToggleAccount: () => void;
  /** 改名模式由上層控制：「改名」收在「⋯」帳號設定裡（RB-16） */
  editing: boolean;
  onEditingChange: (v: boolean) => void;
  onSaved: () => void;
}) {
  const [value, setValue] = useState(name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    const next = value.trim();
    if (!next) {
      setError("請輸入學員姓名");
      return;
    }
    if (next === name) {
      setEditing(false);
      return;
    }
    setBusy(true);
    setError("");
    try {
      await api("/api/coach/students", { method: "PATCH", body: { studentId, name: next } });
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
      <div className="space-y-1.5">
        <div className="flex items-center gap-2">
          <input
            className={`${inputCls} max-w-xs text-base font-extrabold`}
            value={value}
            maxLength={40}
            autoFocus
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void save();
              if (e.key === "Escape") {
                setValue(name);
                setEditing(false);
              }
            }}
          />
          <Btn onClick={save} disabled={busy} className="px-3 py-1.5 text-xs">
            {busy ? "儲存中…" : "儲存"}
          </Btn>
          <Btn
            variant="ghost"
            onClick={() => {
              setValue(name);
              setEditing(false);
              setError("");
            }}
            className="px-3 py-1.5 text-xs"
          >
            取消
          </Btn>
        </div>
        <ErrorList message={error} />
      </div>
    );
  }

  const lightInfo = overview?.light ? LIGHT_TONE[overview.light] : null;
  const metaParts = [
    overview?.cycle ? `${overview.cycle.name} W${overview.cycle.weekNo}/${overview.cycle.weeks}` : null,
    lastActivity ? `最近紀錄 ${lastActivity.slice(5, 10).replace("-", "/")}` : "尚無紀錄",
  ].filter(Boolean);

  return (
    <div className="flex items-center justify-between gap-2">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <h1 className="truncate text-xl font-extrabold leading-tight text-ink">{name}</h1>
          {lightInfo && <FlagBadge tone={lightInfo.tone} label={lightInfo.label} className="px-2 py-0.5 text-[10.5px]" />}
        </div>
        <p className="mt-0.5 truncate text-[11px] tabular-nums text-muted">{metaParts.join("・")}</p>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <Link
          href={
            overview?.latestWeeklyReport
              ? `/coach/report?studentId=${studentId}&week=${overview.latestWeeklyReport.week}`
              : `/coach/report?studentId=${studentId}`
          }
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-card px-2.5 text-xs font-bold text-ink hover:border-brand/50"
        >
          {overview?.latestWeeklyReport && <span className="h-1.5 w-1.5 rounded-full bg-brand" aria-label="有新週報" />}
          週報
        </Link>
        <button
          type="button"
          onClick={onToggleAccount}
          aria-expanded={accountOpen}
          aria-label="帳號與匯出"
          className={`flex h-8 w-8 items-center justify-center rounded-lg border text-sm font-bold ${
            accountOpen ? "border-brand/50 bg-sub text-ink" : "border-line bg-card text-muted hover:text-ink"
          }`}
        >
          ⋯
        </button>
      </div>
    </div>
  );
}

function StorageBanner() {
  const { data } = useRemote(() => api<{ mode: "drive" | "file"; oauthClient: boolean }>("/api/drive/status"), "drive");
  if (!data || data.mode === "drive") return null;
  return (
    <div className="flex items-center justify-between gap-2 rounded-xl border border-warn/40 bg-warn/12 px-3 py-2 text-xs text-warn">
      <span className="min-w-0 leading-snug">
        <b>資料為本機暫存模式</b>：
        {data.oauthClient
          ? `連接雲端硬碟後可長期保存${VIDEO_ENABLED ? "紀錄與影片" : "紀錄"}。`
          : "尚未設定 Google 授權環境變數。"}
      </span>
      {data.oauthClient && (
        <a
          href="/api/drive/connect"
          className="shrink-0 rounded-lg bg-brand px-2.5 py-1 text-[11px] font-bold text-white"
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
    <Card className="p-3">
      <h2 className="text-sm font-extrabold">新增學員</h2>
      <p className="mt-0.5 text-xs text-muted">建立後，學員用這組 Email 與密碼登入。密碼至少 6 個字元。</p>
      <div className="mt-2 space-y-2">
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
      <div className="mt-3 flex gap-2">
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
    <Card className="p-3">
      <h2 className="text-sm font-extrabold">給學員的提醒與目標體重</h2>
      <textarea className={`${inputCls} mt-2 text-sm`} rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
      <label className="mt-2 block text-xs text-muted">
        目標體重 kg（選填，學員看得到）
        <input className={`${inputCls} mt-1 text-sm`} inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} />
      </label>
      <div className="mt-2.5 flex items-center gap-3">
        <Btn onClick={save} className="py-1.5 text-xs">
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
    <Card className="p-3">
      <h2 className="text-sm font-extrabold">每日狀態明細</h2>
      <p className="mt-0.5 text-xs text-muted">原始數值表，左右滑動可查看全部已填欄位。</p>
      {rows.length === 0 ? (
        <p className="mt-2 text-xs text-muted">還沒有紀錄。</p>
      ) : (
        <div className="-mx-3 mt-2 overflow-x-auto px-3">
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
                    className={wd === 1 ? "[&>td]:border-t-2 [&>td]:border-t-muted/40" : "[&>td]:border-t [&>td]:border-t-line"}
                  >
                    <td className="sticky left-0 z-10 bg-card py-1.5 pr-3 text-left">
                      {r.date.slice(5).replace("-", "/")} <span className="text-muted">{WEEKDAY[wd]}</span>
                    </td>
                    {cols.map((c) => {
                      const v = r[c.key];
                      return (
                        <td key={c.key} className="px-2 py-1.5 text-right">
                          {typeof v === "number" ? c.fmt ? c.fmt(v) : v : <span className="text-muted">無</span>}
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
        className="rounded-lg border border-dashed border-line bg-bg px-2.5 py-1 text-xs text-muted disabled:opacity-50"
      >
        {busy ? "載入中…" : "載入完整示範資料"}
      </button>
      {msg && <p className="mt-1 text-xs text-muted">{msg}</p>}
    </div>
  );
}
