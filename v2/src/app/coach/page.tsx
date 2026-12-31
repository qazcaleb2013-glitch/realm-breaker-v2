"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { StudentPicker, useStudents } from "@/components/student-picker";
import { Btn, Card, ErrorList, Fold, inputCls, Skeleton } from "@/components/shell";
import { CoachDashboard } from "@/components/coach-dashboard";
import { api, ApiError, useRemote } from "@/lib/client";
import type { Readiness } from "@/lib/types";
import { ExecutionView } from "@/components/execution-view";
import { CycleOverviewView } from "@/components/cycle-overview";
import { CycleSheetView } from "@/components/cycle-sheet";
import { HistoryInsights } from "@/components/history-insights";
import { ImportedHistory } from "@/components/imported-history";
import { RecordsPanel } from "@/components/records-panel";
import { WeightTrend } from "@/components/weight-trend";
import { InsightsPanel } from "@/components/insights-panel";
import { SubstitutionsPanel } from "@/components/substitutions-panel";
import { RpeAccuracyCard } from "@/components/rpe-accuracy-card";
import { PersonalModelCard } from "@/components/personal-model-card";
import { PainView } from "@/components/pain-panel";
import { ProfileForm } from "@/components/profile-form";
import { RecoveryAssessmentCard } from "@/components/recovery-assessment-card";
import { ScienceCards } from "@/components/science-cards";
import { RpeTableCard } from "@/components/rpe-table-card";
import { GoalCard } from "@/components/goal-card";
import { BodyweightCard } from "@/components/bodyweight-card";
import { CompetitionsPanel } from "@/components/competitions-panel";
import { StudentPassword } from "@/components/password-panels";
import { DEMO_DATA_ENABLED, VIDEO_ENABLED } from "@/lib/features";
import { PlanWeek } from "@/components/plan-week";
import { LIGHT_DOT, PlanStatusCard, usePlanStatus } from "@/components/plan-status-card";
import { ConfirmDialog } from "@/components/save-status";

type Tab = "week" | "cycle" | "data";
/** 舊網址的分頁（總覽／執行／總表／歷史）對到新的三個分頁，舊連結還能用。 */
const TAB_FROM_URL: Record<string, Tab> = { week: "week", exec: "week", cycle: "cycle", sheet: "cycle", hist: "cycle", data: "data", dash: "data" };


/** 從總覽點進來時帶 ?studentId=，直接選好那位學員。 */
export default function CoachHomeRoute() {
  return <Suspense fallback={<Skeleton />}><CoachHome /></Suspense>;
}

function CoachHome() {
  const params = useSearchParams();
  const router = useRouter();
  const fromUrl = params.get("studentId") ?? "";
  const urlTab: Tab = TAB_FROM_URL[params.get("tab") ?? ""] ?? "week";
  const { students, reload } = useStudents();
  const [picked, setPicked] = useState(fromUrl);
  const [tab, setTab] = useState<Tab>(urlTab);
  const [adding, setAdding] = useState(false);
  /** 「本週」有還沒儲存的修改時，換學員／換分頁前先問，不要默默丟掉。 */
  const [unsaved, setUnsaved] = useState(false);
  const [pending, setPending] = useState<(() => void) | null>(null);
  const guard = (fn: () => void) => { if (unsaved) setPending(() => fn); else fn(); };
  /** 排課燈號：每位學員看他自己的下一週；點名字跳到那位學員那一週 */
  const status = usePlanStatus();
  // useRemote 的 reload 每次畫面都是新的函式；放進 ref，讓下面的 callback 保持同一個，避免一直重抓
  const reloadRef = useRef(status.reload);
  useEffect(() => { reloadRef.current = status.reload; });
  const [jump, setJump] = useState<{ sid: string; week: string; n: number } | null>(null);
  // 存好或取消修改（沒有未儲存變更）時重新算燈號
  const wasUnsaved = useRef(false);
  const onUnsaved = useCallback((u: boolean) => {
    setUnsaved(u);
    // 只有「有改 → 存好或取消」時才重抓，打開頁面時不重抓
    if (wasUnsaved.current && !u) reloadRef.current();
    wasUnsaved.current = u;
  }, []);
  if (!students) return <Skeleton />;
  const id = picked || students[0]?.id || "";
  const student = adding ? undefined : students.find((s) => s.id === id);
  return (
    <div className="space-y-4 pb-6">
      <StorageBanner />
      <PlanStatusCard data={status.data}
        onOpen={(sid, week) => guard(() => { setAdding(false); setPicked(sid); setTab("week"); setJump((j) => ({ sid, week, n: (j?.n ?? 0) + 1 })); })} />
      <StudentPicker students={students} value={adding ? "" : id} onChange={(sid) => guard(() => { setAdding(false); setPicked(sid); })} onAdd={() => guard(() => setAdding(true))} adding={adding}
        lights={status.data ? Object.fromEntries(status.data.students.map((x) => [x.studentId, LIGHT_DOT[x.light]])) : undefined} />
      {(adding || students.length === 0) && (
        <AddStudent onAdded={(sid) => { reload(); setPicked(sid); setAdding(false); }} onCancel={students.length ? () => setAdding(false) : undefined} />
      )}
      {student && (
        <>
          <StudentName key={`name-${id}`} studentId={id} name={student.name} lastActivity={student.lastActivity} onSaved={reload} />
          {/* 帳號、密碼、匯出平常用不到，收起來，讓「這週在練什麼」排在最前面 */}
          <details className="-mt-2 text-sm text-muted">
            <summary className="cursor-pointer select-none">帳號與匯出</summary>
            <div className="mt-2 space-y-2">
              {student.email && <p className="text-xs">登入帳號：{student.email}</p>}
              {student.email && <StudentPassword key={`pw-${id}`} studentId={id} />}
              <a href={`/api/coach/export?studentId=${id}`} className="inline-block underline-offset-2 hover:text-brand hover:underline">匯出訓練紀錄（CSV）</a>
              {DEMO_DATA_ENABLED && <DemoLoader key={`demo-${id}`} studentId={id} name={student.name} onDone={reload} />}
            </div>
          </details>
          <div className="flex rounded-lg border border-line bg-card p-1 text-sm">
            {([["week", "本週"], ["cycle", "週期"], ["data", "數據"]] as const).map(([k, l]) => (
              <button key={k} onClick={() => guard(() => setTab(k))} className={`flex-1 rounded-md py-1.5 ${tab === k ? "bg-brand font-semibold text-white" : "text-muted"}`}>{l}</button>
            ))}
          </div>
          {tab === "week" && (
            <>
              <PlanWeek key={`wk-${id}-${jump?.sid === id ? jump.n : 0}`} fixedStudentId={id} initialWeek={jump?.sid === id ? jump.week : undefined} onUnsavedChange={onUnsaved} />
              <Fold lazy title="逐組紀錄與影片" sub="每一組的重量、次數、RPE，可以修改或補登">
                <ExecutionView key={`ex-${id}`} studentId={id} />
              </Fold>
            </>
          )}
          {tab === "data" && (
            <>
              <CoachDashboard key={`dash-${id}`} studentId={id} onPlan={() => router.push(`/coach/plan?studentId=${id}`)} />
              <Note key={`n-${id}`} studentId={id} initial={student.coachNote} initialTarget={student.targetWeightKg} onSaved={reload} />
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
                <ImportedHistory key={`h-${id}`} base={`/api/coach/imported-history?studentId=${id}`} emptyText="這位學員還沒有匯入舊課表。到總覽頁的「舊課表匯入」可以把 Google 試算表的舊課表接進來。" />
              </Fold>
              <BodyweightCard key={`bw-${id}`} studentId={id} />
              <Fold title="學員檔案" sub="基本資料、恢復力四元素評估">
                <Card key={`pf-${id}`}><h2 className="font-bold">基本資料</h2><p className="mb-2 text-xs text-muted">生日、身高、體重（用來算年齡與 BMI）。</p><ProfileForm studentId={id} /></Card>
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
        onConfirm={() => { const fn = pending; setPending(null); setUnsaved(false); fn?.(); }}
        onCancel={() => setPending(null)}
      />
    </div>
  );
}

/** 學員名字：教練可以按「改名」直接改，學員端和登入顯示名稱一起更新。 */
function StudentName({ studentId, name, lastActivity, onSaved }: { studentId: string; name: string; lastActivity: string | null; onSaved: () => void }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function save() {
    const next = value.trim();
    if (!next) { setError("請輸入學員姓名"); return; }
    if (next === name) { setEditing(false); return; }
    setBusy(true); setError("");
    try {
      await api("/api/coach/students", { method: "PATCH", body: { studentId, name: next } });
      setEditing(false); onSaved();
    } catch (e) { setError(e instanceof ApiError ? e.message : "儲存失敗"); }
    finally { setBusy(false); }
  }
  if (editing) {
    return (
      <div>
        <div className="flex items-center gap-2">
          <input className={`${inputCls} max-w-xs text-lg font-bold`} value={value} maxLength={40} autoFocus
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") save(); if (e.key === "Escape") { setValue(name); setEditing(false); } }} />
          <Btn onClick={save} disabled={busy}>{busy ? "儲存中…" : "儲存"}</Btn>
          <Btn variant="ghost" onClick={() => { setValue(name); setEditing(false); setError(""); }}>取消</Btn>
        </div>
        <ErrorList message={error} />
      </div>
    );
  }
  return (
    <h1 className="text-xl font-bold">{name}
      <button className="ml-2 text-sm font-normal text-muted underline-offset-2 hover:text-brand hover:underline" onClick={() => { setValue(name); setEditing(true); }}>改名</button>
      <Link href={`/coach/report?studentId=${studentId}`} className="ml-3 text-sm font-semibold text-brand underline-offset-2 hover:underline">學員週報</Link>
      <span className="ml-2 text-sm font-normal text-muted">{lastActivity ? `最近紀錄 ${lastActivity.slice(0, 10)}` : "尚無紀錄"}</span>
    </h1>
  );
}

function StorageBanner() {
  const { data } = useRemote(() => api<{ mode: "drive" | "file"; oauthClient: boolean }>("/api/drive/status"), "drive");
  if (!data || data.mode === "drive") return null;
  return (
    <Card className="border-warn/40 bg-amber-50 text-sm">
      <b>資料還沒有長期保存。</b>
      {data.oauthClient ? (
        <>
          <p className="mt-1">連接你的 Google 雲端硬碟後，學員與紀錄{VIDEO_ENABLED ? "和影片" : ""}才會長期保存。</p>
          <a href="/api/drive/connect" className="mt-2 inline-block rounded-lg bg-brand px-4 py-2 font-medium text-white">連接雲端硬碟</a>
        </>
      ) : <p className="mt-1">還沒設定 Google 授權（GOOGLE_CLIENT_ID／GOOGLE_CLIENT_SECRET）。設定前，新增的資料可能會消失{VIDEO_ENABLED ? "，影片也無法上傳" : ""}。</p>}
    </Card>
  );
}

function AddStudent({ onAdded, onCancel }: { onAdded: (id: string) => void; onCancel?: () => void }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function add() {
    setBusy(true); setError("");
    try {
      const r = await api<{ student: { id: string } }>("/api/coach/students", { body: { name, email, password } });
      setName(""); setEmail(""); setPassword("");
      onAdded(r.student.id);
    } catch (e) { setError(e instanceof ApiError ? e.message : "新增失敗"); }
    setBusy(false);
  }
  return (
    <Card>
      <h2 className="font-bold">新增學員</h2>
      <p className="text-xs text-muted">建立後，學員用這組 Email 與密碼登入。密碼至少 6 個字元。</p>
      <div className="mt-2 space-y-2">
        <input className={inputCls} placeholder="姓名" value={name} onChange={(e) => setName(e.target.value)} />
        <input className={inputCls} type="email" autoCapitalize="none" placeholder="Email（登入帳號）" value={email} onChange={(e) => setEmail(e.target.value)} />
        <input className={inputCls} placeholder="密碼" value={password} onChange={(e) => setPassword(e.target.value)} />
      </div>
      <div className="mt-3 flex gap-2">
        <Btn onClick={add} disabled={busy}>{busy ? "建立中…" : "建立"}</Btn>
        {onCancel && <Btn variant="ghost" onClick={onCancel}>取消</Btn>}
      </div>
      <ErrorList message={error} />
    </Card>
  );
}

function Note({ studentId, initial, initialTarget, onSaved }: { studentId: string; initial: string; initialTarget: number | null; onSaved: () => void }) {
  const [note, setNote] = useState(initial);
  const [target, setTarget] = useState(initialTarget === null ? "" : String(initialTarget));
  const [msg, setMsg] = useState("");
  async function save() {
    try {
      await api("/api/coach/note", { method: "PUT", body: { studentId, note, targetWeightKg: target.trim() === "" ? null : Number(target) } });
      setMsg("已儲存"); onSaved();
    } catch (e) { setMsg(e instanceof ApiError ? e.message : "儲存失敗"); }
  }
  return (
    <Card>
      <h2 className="font-bold">給學員的提醒</h2>
      <textarea className={`${inputCls} mt-2`} rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
      <label className="mt-2 block text-xs text-muted">目標體重 kg（選填，學員看得到）
        <input className={`${inputCls} mt-1`} inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} />
      </label>
      <div className="mt-2 flex items-center gap-3"><Btn onClick={save}>儲存</Btn><span className="text-sm text-muted">{msg}</span></div>
    </Card>
  );
}

const READINESS_COLS: { key: keyof Readiness; label: string; unit?: string; fmt?: (v: number) => string }[] = [
  { key: "sleepHours", label: "睡眠", unit: "h" },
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

/** 每天狀態明細：日期欄固定在左邊、每欄固定寬度、數字靠右對齊，手機上左右滑動看。沒人填的欄位整欄不顯示。 */
function ReadinessView({ studentId }: { studentId: string }) {
  const { data } = useRemote(() => api<{ readiness: Readiness[] }>(`/api/coach/readiness?studentId=${studentId}`), studentId);
  const rows = [...(data?.readiness ?? [])].reverse();
  const cols = READINESS_COLS.filter((c) => rows.some((r) => typeof r[c.key] === "number"));
  return (
    <Card>
      <h2 className="font-bold">每日狀態明細</h2>
      <p className="text-xs text-muted">比較與趨勢圖在「總覽」分頁。這裡是原始數字，左右滑動看全部欄位。</p>
      {rows.length === 0 ? <p className="mt-2 text-sm text-muted">還沒有紀錄。</p> : (
        <div className="-mx-4 mt-2 overflow-x-auto px-4">
          <table className="border-separate border-spacing-0 whitespace-nowrap text-xs tabular-nums">
            <thead className="text-muted">
              <tr>
                <th className="sticky left-0 z-10 bg-card py-1.5 pr-3 text-left font-medium">日期</th>
                {cols.map((c) => <th key={c.key} className="min-w-[3.5rem] px-2 py-1.5 text-right font-medium">{c.label}{c.unit && <span className="block text-[10px] font-normal">{c.unit}</span>}</th>)}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const wd = new Date(`${r.date}T00:00:00Z`).getUTCDay();
                return (
                  <tr key={r.id} className={wd === 1 ? "[&>td]:border-t-2 [&>td]:border-t-muted/40" : "[&>td]:border-t [&>td]:border-t-line"}>
                    <td className="sticky left-0 z-10 bg-card py-1.5 pr-3 text-left">{r.date.slice(5).replace("-", "/")} <span className="text-muted">{WEEKDAY[wd]}</span></td>
                    {cols.map((c) => {
                      const v = r[c.key];
                      return <td key={c.key} className="px-2 py-1.5 text-right">{typeof v === "number" ? (c.fmt ? c.fmt(v) : v) : <span className="text-muted">－</span>}</td>;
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

/** 載入完整示範資料：12 週課表＋學員記錄＋狀態，用來看完整的樣子。會先確認。 */
function DemoLoader({ studentId, name, onDone }: { studentId: string; name: string; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  async function run() {
    if (!confirm(`這會清掉「${name}」原有的課表、訓練紀錄、週期與狀態，換成一份完整的示範資料（12 週課表、逐週記錄、恢復數據）。影片不會動。\n\n確定要載入嗎？`)) return;
    setBusy(true); setMsg("");
    try {
      const r = await api<{ weeks: number; loggedDays: number; readinessRows: number }>("/api/coach/demo", { body: { studentId, confirm: true } });
      setMsg(`已載入：${r.weeks} 週課表、${r.loggedDays} 天訓練記錄、${r.readinessRows} 天狀態數據。`);
      onDone();
    } catch (e) { setMsg(e instanceof ApiError ? e.message : "載入失敗"); }
    setBusy(false);
  }
  return (
    <div className="-mt-1">
      <button onClick={run} disabled={busy} className="rounded-lg border border-dashed border-line bg-card px-3 py-1.5 text-xs text-muted disabled:opacity-50">
        {busy ? "載入中…" : "載入完整示範資料（看完整畫面用）"}
      </button>
      {msg && <p className="mt-1 text-xs text-muted">{msg}　現在可以切到「週期」「總表」「數據」看，或用學員帳號登入看學員端。</p>}
    </div>
  );
}
