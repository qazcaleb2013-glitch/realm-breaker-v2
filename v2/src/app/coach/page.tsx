"use client";

import { useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { StudentPicker, useStudents } from "@/components/student-picker";
import { Btn, Card, ErrorList, inputCls } from "@/components/shell";
import { api, ApiError, useRemote } from "@/lib/client";
import type { Readiness, Video } from "@/lib/types";
import { ExecutionView } from "@/components/execution-view";
import { CycleOverviewView } from "@/components/cycle-overview";
import { CycleSheetView } from "@/components/cycle-sheet";
import { RecordsPanel } from "@/components/records-panel";
import { WeightTrend } from "@/components/weight-trend";
import { InsightsPanel } from "@/components/insights-panel";
import { SubstitutionsPanel } from "@/components/substitutions-panel";
import { RpeAccuracyCard } from "@/components/rpe-accuracy-card";
import { TrainingLoadCard } from "@/components/training-load-card";
import { PersonalModelCard } from "@/components/personal-model-card";
import { GoalCard } from "@/components/goal-card";
import { BodyweightCard } from "@/components/bodyweight-card";
import { CompetitionsPanel } from "@/components/competitions-panel";
import { VideoToggle, VideoUploader } from "@/components/video";
import { StudentPassword } from "@/components/password-panels";
import { daysUntilPurge } from "@/lib/video-retention";


/** 從總覽點進來時帶 ?studentId=，直接選好那位學員。 */
export default function CoachHomeRoute() {
  return <Suspense fallback={<p className="py-10 text-center text-muted">讀取中…</p>}><CoachHome /></Suspense>;
}

function CoachHome() {
  const params = useSearchParams();
  const fromUrl = params.get("studentId") ?? "";
  const urlTab = (["exec", "cycle", "sheet", "data", "video"] as const).find((t) => t === params.get("tab")) ?? "exec";
  const { students, reload } = useStudents();
  const [picked, setPicked] = useState(fromUrl);
  const [tab, setTab] = useState<"exec" | "cycle" | "sheet" | "data" | "video">(urlTab);
  if (!students) return <p className="py-10 text-center text-muted">讀取中…</p>;
  const id = picked || students[0]?.id || "";
  const student = students.find((s) => s.id === id);
  return (
    <div className="space-y-4 pb-6">
      <StorageBanner />
      {students.length > 0 && <StudentPicker students={students} value={id} onChange={setPicked} />}
      <AddStudent onAdded={(sid) => { reload(); setPicked(sid); }} empty={students.length === 0} />
      {student && (
        <>
          <h1 className="text-xl font-bold">{student.name}
            <span className="ml-2 text-sm font-normal text-muted">{student.lastActivity ? `最近紀錄 ${student.lastActivity.slice(0, 10)}` : "尚無紀錄"}</span>
          </h1>
          {student.email && <p className="-mt-3 text-xs text-muted">登入帳號：{student.email}</p>}
          {student.email && <StudentPassword key={`pw-${id}`} studentId={id} />}
          <a href={`/api/coach/export?studentId=${id}`} className="-mt-2 inline-block text-sm text-muted underline-offset-2 hover:text-brand hover:underline">匯出訓練紀錄（CSV）</a>
          <DemoLoader key={`demo-${id}`} studentId={id} name={student.name} onDone={reload} />
          <div className="flex rounded-lg border border-line bg-card p-1 text-sm">
            {([["exec", "執行"], ["cycle", "週期"], ["sheet", "總表"], ["data", "數據"], ["video", "影片"]] as const).map(([k, l]) => (
              <button key={k} onClick={() => setTab(k)} className={`flex-1 rounded-md py-1.5 ${tab === k ? "bg-brand font-semibold text-white" : "text-muted"}`}>{l}</button>
            ))}
          </div>
          {tab === "exec" && <ExecutionView key={`ex-${id}`} studentId={id} />}
          {tab === "data" && (
            <>
              <Note key={`n-${id}`} studentId={id} initial={student.coachNote} initialTarget={student.targetWeightKg} onSaved={reload} />
              <InsightsPanel key={`i-${id}`} studentId={id} />
              <SubstitutionsPanel key={`sub-${id}`} studentId={id} />
              <ReadinessView key={`r-${id}`} studentId={id} />
            </>
          )}
          {tab === "cycle" && (
            <>
              <CompetitionsPanel key={`comp-${id}`} studentId={id} />
              <GoalCard key={`goal-${id}`} studentId={id} />
              <BodyweightCard key={`bw-${id}`} studentId={id} />
              <RpeAccuracyCard key={`ra-${id}`} studentId={id} />
              <TrainingLoadCard key={`tl-${id}`} studentId={id} />
              <PersonalModelCard key={`pm-${id}`} studentId={id} />
              <WeightTrend key={`w-${id}`} studentId={id} />
              <RecordsPanel key={`rec-${id}`} studentId={id} />
              <CycleOverviewView key={`c-${id}`} studentId={id} />
            </>
          )}
          {tab === "sheet" && <CycleSheetView key={`t-${id}`} studentId={id} />}
          {tab === "video" && <Videos key={`v-${id}`} studentId={id} />}
        </>
      )}
    </div>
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
          <p className="mt-1">連接你的 Google 雲端硬碟後，學員、紀錄和影片才會長期保存。</p>
          <a href="/api/drive/connect" className="mt-2 inline-block rounded-lg bg-brand px-4 py-2 font-medium text-white">連接雲端硬碟</a>
        </>
      ) : <p className="mt-1">還沒設定 Google 授權（GOOGLE_CLIENT_ID／GOOGLE_CLIENT_SECRET）。設定前，新增的資料可能會消失，影片也無法上傳。</p>}
    </Card>
  );
}

function AddStudent({ onAdded, empty }: { onAdded: (id: string) => void; empty: boolean }) {
  const [open, setOpen] = useState(empty);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function add() {
    setBusy(true); setError("");
    try {
      const r = await api<{ student: { id: string } }>("/api/coach/students", { body: { name, email, password } });
      setName(""); setEmail(""); setPassword(""); setOpen(false);
      onAdded(r.student.id);
    } catch (e) { setError(e instanceof ApiError ? e.message : "新增失敗"); }
    setBusy(false);
  }
  if (!open) return <Btn variant="ghost" onClick={() => setOpen(true)}>＋ 新增學員</Btn>;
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
        {!empty && <Btn variant="ghost" onClick={() => setOpen(false)}>取消</Btn>}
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

function Videos({ studentId }: { studentId: string }) {
  const { data, reload } = useRemote(() => api<{ videos: Video[] }>(`/api/videos?studentId=${studentId}`), studentId);
  const [error, setError] = useState("");
  async function remove(id: string) {
    if (!confirm("確定刪除這支影片？雲端硬碟上的檔案也會刪除。")) return;
    try { await api(`/api/videos/${id}`, { method: "DELETE" }); reload(); }
    catch (e) { setError(e instanceof ApiError ? e.message : "刪除失敗"); }
  }
  const videos = data?.videos ?? [];
  const latestByExercise = new Map<string, Video>();
  for (const v of videos) if (!latestByExercise.has(v.exercise)) latestByExercise.set(v.exercise, v);
  return (
    <div className="space-y-4">
      <Card>
        <h2 className="font-bold">上一次訓練影片</h2>
        <p className="text-xs text-muted">每個動作最新的一支。</p>
        {latestByExercise.size === 0 && <p className="mt-2 text-sm text-muted">還沒有影片。</p>}
        <ul className="mt-2 space-y-3">
          {[...latestByExercise.values()].map((v) => (
            <li key={v.id}>
              <p className="text-sm"><b>{v.exercise}</b>　<span className="text-muted">{(v as Video & { label?: string }).label ?? ""}{v.note ? `　${v.note}` : ""}</span></p>
              <VideoToggle id={v.id} label="▶ 播放" />
            </li>
          ))}
        </ul>
      </Card>
      <Card>
        <h2 className="font-bold">新增影片</h2>
        <VideoUploader studentId={studentId} askExercise onDone={reload} />
      </Card>
      <Card>
        <h2 className="font-bold">全部影片</h2>
        <ErrorList message={error} />
        {videos.length === 0 && <p className="mt-2 text-sm text-muted">還沒有影片。</p>}
        <ul className="mt-2 divide-y divide-line">
          {videos.map((v) => (
            <li key={v.id} className="py-2">
              <div className="flex items-baseline justify-between gap-2 text-sm">
                <span><b>{v.exercise}</b>　<span className="text-muted">{(v as Video & { label?: string }).label ?? ""}　{v.uploadedBy === "coach" ? "教練上傳" : "學員上傳"}</span></span>
                <button className="text-xs text-muted hover:text-brand" onClick={() => remove(v.id)}>刪除</button>
              </div>
              {v.note && <p className="text-xs text-muted">{v.note}</p>}
              <p className="text-[11px] text-muted">將於 {daysUntilPurge(v.createdAt)} 天後自動刪除</p>
              <div className="flex items-center gap-4">
                <VideoToggle id={v.id} label="▶ 播放" />
                <a href={`/api/videos/${v.id}?download=1`} className="text-sm font-medium text-brand underline-offset-2 hover:underline">⬇ 下載</a>
              </div>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

function ReadinessView({ studentId }: { studentId: string }) {
  const { data } = useRemote(() => api<{ readiness: Readiness[] }>(`/api/coach/readiness?studentId=${studentId}`), studentId);
  const rows = [...(data?.readiness ?? [])].reverse();
  return (
    <Card>
      <h2 className="font-bold">近期狀態</h2>
      {rows.length === 0 ? <p className="mt-2 text-sm text-muted">還沒有紀錄。</p> : (
        <div className="mt-2 overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="text-left text-muted"><tr><th>日期</th><th>睡眠</th><th>HRV</th><th>靜態HR</th><th>握力</th><th>步數</th><th>體重</th><th>腰圍</th><th>蛋白</th><th>碳水</th><th>痠痛</th><th>壓力</th><th>心情</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-t border-line">
                  <td className="py-1">{r.date.slice(5)}</td><td>{r.sleepHours ?? "－"}</td><td>{r.hrv ?? "－"}</td><td>{r.restingHr ?? "－"}</td>
                  <td>{r.gripKg ?? "－"}</td><td>{r.steps?.toLocaleString() ?? "－"}</td><td>{r.bodyweightKg ?? "－"}</td><td>{r.waistCm ?? "－"}</td><td>{r.proteinG ?? "－"}</td><td>{r.carbsG ?? "－"}</td><td>{r.soreness ?? "－"}</td><td>{r.stress ?? "－"}</td><td>{r.mood ?? "－"}</td>
                </tr>
              ))}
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
