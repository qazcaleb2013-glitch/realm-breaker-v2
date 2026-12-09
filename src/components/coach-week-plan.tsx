"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { CoachChrome } from "@/components/coach-nav";
import { api } from "@/lib/api-client";
import { addDays, isoWeekStart } from "@/lib/date-utils";
import type { TopSetReview } from "@/lib/coach/videos";
import type { CycleInfo } from "@/lib/cycles";
import { PHASE_LABEL, todayInTaipei } from "@/lib/labels";
import { suggestFromContext, type ProgressionContext, type ProgressionSuggestion } from "@/lib/rpe-progression";
import { RIR_LABEL, SPEED_LABEL, type RirKey, type SpeedKey } from "@/lib/rpe-profile";
import { emptyExercise, type LoadedWeekPlan, type PlanDay, type PlanExercise, type WeekPlan } from "@/lib/week-plan";

type StudentRow = { id: string; name: string; active: boolean };
type Loaded = LoadedWeekPlan & { studentName: string; lastWeekTopSets: TopSetReview[]; progression: ProgressionContext };

const WEEKDAY = ["週一", "週二", "週三", "週四", "週五", "週六", "週日"];

function shortDate(iso: string): string {
  const [, month, day] = iso.split("-").map(Number);
  return `${month}/${day}`;
}

const inputClass =
  "h-11 w-full min-w-0 rounded-lg border border-border bg-white px-2.5 text-[15px] outline-none focus:border-brand";

/** 教練「課表」頁：選學員、選週，一堂一堂排動作。欄位就是標準課表格式。 */
export function CoachWeekPlan() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [studentId, setStudentId] = useState(searchParams.get("studentId") ?? "");
  const [weekStart, setWeekStart] = useState(() => isoWeekStart(todayInTaipei()));
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [plan, setPlan] = useState<WeekPlan | null>(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    api<{ students: StudentRow[] }>("/api/coach/students")
      .then((data) => {
        const active = data.students.filter((student) => student.active);
        setStudents(active);
        setStudentId((current) => current || active[0]?.id || "");
      })
      .catch((caught) => setErrors([caught instanceof Error ? caught.message : "讀取學生失敗"]));
  }, []);

  const load = useCallback(async (id: string, start: string) => {
    if (!id) return;
    setBusy(true);
    setErrors([]);
    setMessage(null);
    try {
      const data = await api<Loaded>(`/api/coach/week-plan?studentId=${encodeURIComponent(id)}&weekStart=${start}`);
      setLoaded(data);
      setPlan(data.plan);
      setDirty(false);
    } catch (caught) {
      setErrors([caught instanceof Error ? caught.message : "讀取失敗"]);
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch the week after the student/week changes
    void load(studentId, weekStart);
  }, [load, studentId, weekStart]);

  function leaveOk(): boolean {
    return !dirty || window.confirm("這一週還沒存檔，確定要離開嗎？");
  }

  function change(next: WeekPlan) {
    setPlan(next);
    setDirty(true);
    setMessage(null);
  }

  function updateDay(dayIndex: number, patch: Partial<PlanDay>) {
    if (!plan) return;
    change({ ...plan, days: plan.days.map((day, index) => (index === dayIndex ? { ...day, ...patch } : day)) });
  }

  function updateExercise(dayIndex: number, exIndex: number, patch: Partial<PlanExercise>) {
    if (!plan) return;
    const day = plan.days[dayIndex];
    updateDay(dayIndex, { exercises: day.exercises.map((ex, index) => (index === exIndex ? { ...ex, ...patch } : ex)) });
  }

  function moveExercise(dayIndex: number, exIndex: number, delta: -1 | 1) {
    if (!plan) return;
    const list = [...plan.days[dayIndex].exercises];
    const target = exIndex + delta;
    if (target < 0 || target >= list.length) return;
    [list[exIndex], list[target]] = [list[target], list[exIndex]];
    updateDay(dayIndex, { exercises: list });
  }

  function addDay() {
    if (!plan) return;
    const used = new Set(plan.days.map((day) => day.dayNo));
    const dayNo = [1, 2, 3, 4, 5, 6, 7].find((n) => !used.has(n));
    if (!dayNo) return;
    change({ ...plan, days: [...plan.days, { dayNo, title: "", exercises: [emptyExercise()] }].sort((a, b) => a.dayNo - b.dayNo) });
  }

  async function copyLastWeek() {
    if (!studentId || !plan) return;
    if (plan.days.some((day) => day.exercises.some((ex) => ex.name)) && !window.confirm("會用上一週的課表蓋掉目前畫面上的內容（還沒存檔），確定嗎？")) return;
    setBusy(true);
    setErrors([]);
    try {
      const prev = await api<Loaded>(`/api/coach/week-plan?studentId=${encodeURIComponent(studentId)}&weekStart=${addDays(weekStart, -7)}`);
      if (!prev.exists) {
        setErrors(["上一週沒有課表可以複製。"]);
        return;
      }
      const cycle = loaded?.cycle;
      change({ weekNo: cycle ? cycle.weekInCycle : Math.min(52, prev.plan.weekNo + 1), days: prev.plan.days });
      setMessage(
        cycle
          ? `已複製上一週，這週是「${cycle.cycle.name}」第 ${cycle.weekInCycle} 週。調整重量後記得存檔。`
          : "已複製上一週，週次自動加 1。調整重量後記得存檔。",
      );
    } catch (caught) {
      setErrors([caught instanceof Error ? caught.message : "讀取失敗"]);
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (!plan || !studentId) return;
    setBusy(true);
    setErrors([]);
    setMessage(null);
    try {
      const response = await fetch("/api/coach/week-plan", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        // 有週期時，第幾週一律照週期算，避免手填錯。
        body: JSON.stringify({ studentId, weekStart, plan: loaded?.cycle ? { ...plan, weekNo: loaded.cycle.weekInCycle } : plan }),
      });
      const data = (await response.json().catch(() => ({}))) as Loaded & { error?: string; errors?: string[]; result?: { imported: number } };
      if (!response.ok) {
        setErrors(data.errors?.length ? data.errors : [data.error || "存檔失敗"]);
        requestAnimationFrame(() => document.getElementById("plan-errors")?.scrollIntoView({ block: "center", behavior: "smooth" }));
        return;
      }
      setLoaded(data);
      setPlan(data.plan);
      setDirty(false);
      setMessage(`已存檔：${data.studentName}第 ${data.plan.weekNo} 週，共 ${data.result?.imported ?? data.plan.days.length} 堂。學員打開課表就會看到。`);
    } catch (caught) {
      setErrors([caught instanceof Error ? caught.message : "存檔失敗"]);
    } finally {
      setBusy(false);
    }
  }

  const selectedName = useMemo(() => students.find((student) => student.id === studentId)?.name ?? "", [students, studentId]);

  return (
    <CoachChrome title="課表">
      <section className="glass-card grid gap-3 px-4 py-4">
        <label className="grid gap-1.5 text-sm">
          <span className="text-muted-foreground">學員</span>
          <select
            className={inputClass}
            value={studentId}
            onChange={(event) => {
              if (!leaveOk()) return;
              setStudentId(event.target.value);
              router.replace(`/coach/plan?studentId=${encodeURIComponent(event.target.value)}`, { scroll: false });
            }}
          >
            {students.map((student) => (
              <option key={student.id} value={student.id}>
                {student.name}
              </option>
            ))}
          </select>
        </label>
        <div className="flex items-center justify-between gap-2">
          <button type="button" className="h-11 px-3 text-[15px] text-brand" onClick={() => leaveOk() && setWeekStart(addDays(weekStart, -7))}>
            ‹ 上一週
          </button>
          <p className="text-center text-[15px] font-semibold">
            {shortDate(weekStart)} – {shortDate(addDays(weekStart, 6))}
            {weekStart === isoWeekStart(todayInTaipei()) ? <span className="ml-1 text-[12px] font-normal text-brand">本週</span> : null}
          </p>
          <button type="button" className="h-11 px-3 text-[15px] text-brand" onClick={() => leaveOk() && setWeekStart(addDays(weekStart, 7))}>
            下一週 ›
          </button>
        </div>
        {plan ? (
          <div className="flex flex-wrap items-end gap-3">
            {loaded?.cycle ? (
              <div className="grid gap-1.5 text-sm">
                <span className="text-muted-foreground">第幾週</span>
                <span className="flex h-11 items-center text-[15px] font-semibold">
                  第 {loaded.cycle.weekInCycle} / {loaded.cycle.cycle.weeks} 週
                </span>
              </div>
            ) : (
              <label className="grid w-24 gap-1.5 text-sm">
                <span className="text-muted-foreground">第幾週</span>
                <input
                  className={inputClass}
                  inputMode="numeric"
                  value={plan.weekNo}
                  onChange={(event) => change({ ...plan, weekNo: Number(event.target.value.replace(/\D/g, "").slice(0, 2)) || 1 })}
                />
              </label>
            )}
            <button type="button" disabled={busy} className="h-11 rounded-full border border-border px-4 text-sm font-medium disabled:opacity-40" onClick={() => void copyLastWeek()}>
              複製上一週
            </button>
            <span className="text-[12px] text-muted-foreground">{loaded?.exists ? "這一週已有課表" : "這一週還沒排課"}</span>
          </div>
        ) : null}
      </section>

      {studentId && loaded ? (
        <CycleCard
          key={`${studentId}-${weekStart}-${loaded.cycle?.cycle.id ?? "none"}`}
          studentId={studentId}
          weekStart={weekStart}
          info={loaded.cycle}
          onChanged={() => void load(studentId, weekStart)}
        />
      ) : null}
      {loaded ? <TopSetsPanel key={`${studentId}-${weekStart}`} weekStart={weekStart} rows={loaded.lastWeekTopSets} /> : null}

      {busy && !plan ? <p className="text-sm text-muted-foreground">正在讀取…</p> : null}

      {plan?.days.map((day, dayIndex) => (
        <section key={`${day.dayNo}-${dayIndex}`} aria-label={`第 ${day.dayNo} 天`} className="glass-card grid gap-3 px-4 py-4">
          <div className="flex items-end gap-2">
            <label className="grid w-40 shrink-0 gap-1.5 text-sm">
              <span className="text-muted-foreground">第幾天</span>
              <select className={inputClass} value={day.dayNo} onChange={(event) => updateDay(dayIndex, { dayNo: Number(event.target.value) })}>
                {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                  <option key={n} value={n}>
                    第{n}天 {WEEKDAY[n - 1]} {shortDate(addDays(weekStart, n - 1))}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid min-w-0 flex-1 gap-1.5 text-sm">
              <span className="text-muted-foreground">標題（選填）</span>
              <input className={inputClass} value={day.title} placeholder="例如 深蹲日" onChange={(event) => updateDay(dayIndex, { title: event.target.value })} />
            </label>
          </div>
          {loaded?.logged[day.dayNo] ? (
            <p className="rounded-lg bg-brand/10 px-3 py-2 text-[13px] leading-5">
              學員這天已經記了 {loaded.logged[day.dayNo]} 組。存檔會保留紀錄，但紀錄是照動作順序對應的，請不要調換已經做過的動作順序。
            </p>
          ) : null}

          <ol className="grid gap-3">
            {day.exercises.map((ex, exIndex) => (
              <li key={exIndex} className="grid gap-2 rounded-xl border border-border bg-white px-3 py-3">
                <div className="flex items-center gap-2">
                  <span className="w-5 shrink-0 text-center text-[13px] text-muted-foreground">{exIndex + 1}</span>
                  <input
                    className={inputClass}
                    aria-label="動作"
                    value={ex.name}
                    placeholder="動作，例如 低槓深蹲"
                    onChange={(event) => updateExercise(dayIndex, exIndex, { name: event.target.value })}
                  />
                </div>
                <div className="grid grid-cols-2 gap-2 pl-7 sm:grid-cols-4">
                  <Field label="組數" value={ex.sets} placeholder="4" onChange={(value) => updateExercise(dayIndex, exIndex, { sets: value })} />
                  <Field label="次數" value={ex.reps} placeholder="5" onChange={(value) => updateExercise(dayIndex, exIndex, { reps: value })} />
                  <Field label="目標RPE" value={ex.rpe} placeholder="7" inputMode="decimal" onChange={(value) => updateExercise(dayIndex, exIndex, { rpe: value })} />
                  <Field label="建議重量" value={ex.load} placeholder="180-190" onChange={(value) => updateExercise(dayIndex, exIndex, { load: value })} />
                </div>
                {loaded ? (
                  <ProgressionHint
                    ex={ex}
                    context={loaded.progression}
                    onAdopt={(loadKg) => updateExercise(dayIndex, exIndex, { load: String(loadKg) })}
                  />
                ) : null}
                <div className="flex items-center gap-2 pl-7">
                  <input
                    className={inputClass}
                    aria-label="備註"
                    value={ex.note}
                    placeholder="備註（選填）"
                    onChange={(event) => updateExercise(dayIndex, exIndex, { note: event.target.value })}
                  />
                </div>
                <div className="flex justify-end gap-3 text-[13px]">
                  <button type="button" className="text-muted-foreground disabled:opacity-30" disabled={exIndex === 0} onClick={() => moveExercise(dayIndex, exIndex, -1)}>
                    上移
                  </button>
                  <button type="button" className="text-muted-foreground disabled:opacity-30" disabled={exIndex === day.exercises.length - 1} onClick={() => moveExercise(dayIndex, exIndex, 1)}>
                    下移
                  </button>
                  <button
                    type="button"
                    className="text-destructive"
                    onClick={() => updateDay(dayIndex, { exercises: day.exercises.filter((_, index) => index !== exIndex) })}
                  >
                    刪除動作
                  </button>
                </div>
              </li>
            ))}
          </ol>
          <div className="flex justify-between gap-3 text-sm">
            <button type="button" className="font-semibold text-brand" onClick={() => updateDay(dayIndex, { exercises: [...day.exercises, emptyExercise()] })}>
              ＋ 新增動作
            </button>
            <button
              type="button"
              className="text-destructive"
              onClick={() => {
                if (day.exercises.some((ex) => ex.name) && !window.confirm(`刪掉第 ${day.dayNo} 天？存檔後學員就看不到這一堂。`)) return;
                change({ ...plan, days: plan.days.filter((_, index) => index !== dayIndex) });
              }}
            >
              刪除這一天
            </button>
          </div>
        </section>
      ))}

      {plan && plan.days.length < 7 ? (
        <button type="button" className="glass-card h-12 text-[15px] font-semibold text-brand" onClick={addDay}>
          ＋ 新增一天
        </button>
      ) : null}

      {errors.length ? (
        <div id="plan-errors" role="alert" className="grid gap-1 rounded-xl bg-destructive/10 px-4 py-3 text-[14px] text-destructive">
          {errors.map((error) => (
            <p key={error}>{error}</p>
          ))}
        </div>
      ) : null}
      {message ? (
        <p role="status" className="rounded-xl bg-success/10 px-4 py-3 text-[14px] text-success">
          {message}
        </p>
      ) : null}

      {plan ? (
        <div className="sticky bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-10 grid gap-1 bg-background py-2">
          <button
            type="button"
            disabled={busy || !studentId}
            className="h-12 rounded-full bg-brand text-[16px] font-semibold text-white disabled:opacity-40"
            onClick={() => void save()}
          >
            {busy ? "處理中…" : `存檔${selectedName ? `（${selectedName}）` : ""}`}
          </button>
          <p className="text-center text-[12px] text-muted-foreground">
            {dirty ? "有尚未存檔的變更" : "已是最新"} · 存檔只替換這位學員這一週的課，已記的組數會保留
          </p>
        </div>
      ) : null}
    </CoachChrome>
  );
}

function Field({
  label,
  value,
  placeholder,
  inputMode,
  onChange,
}: {
  label: string;
  value: string;
  placeholder: string;
  inputMode?: "decimal" | "text";
  onChange: (value: string) => void;
}) {
  return (
    <label className="grid min-w-0 gap-1 text-[12px] text-muted-foreground">
      {label}
      <input className={inputClass} value={value} placeholder={placeholder} inputMode={inputMode} onChange={(event) => onChange(event.target.value)} />
    </label>
  );
}

const CONFIDENCE_LABEL: Record<ProgressionSuggestion["confidence"], string> = { high: "信心高", medium: "信心中", low: "信心低" };

/**
 * RPE 推進建議：依上次這個動作頂組的實際 RPE，換算這週的重量。
 * 只顯示建議與依據；教練按「採用」才會填進建議重量欄，不會自動改課表。
 */
function ProgressionHint({
  ex,
  context,
  onAdopt,
}: {
  ex: PlanExercise;
  context: ProgressionContext;
  onAdopt: (loadKg: number) => void;
}) {
  const suggestion = useMemo(() => suggestFromContext(context, { exercise: ex.name, reps: ex.reps, rpe: ex.rpe }), [ex.name, ex.reps, ex.rpe, context]);
  if (!suggestion) return null;
  const adopted = ex.load.trim() === String(suggestion.loadKg);
  return (
    <div className="ml-7 grid gap-1 rounded-lg bg-brand/10 px-3 py-2 text-[13px] leading-5" aria-label="RPE 推進建議">
      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold">
          RPE 推進建議：{suggestion.loadKg} kg
          <span className="ml-1 font-normal text-muted-foreground">
            （{suggestion.deltaKg > 0 ? "+" : ""}
            {suggestion.deltaKg} kg · {CONFIDENCE_LABEL[suggestion.confidence]}）
          </span>
        </span>
        <button
          type="button"
          disabled={adopted}
          className="h-9 shrink-0 rounded-full border border-brand px-3 text-[13px] font-medium text-brand disabled:opacity-40"
          onClick={() => onAdopt(suggestion.loadKg)}
        >
          {adopted ? "已採用" : "採用"}
        </button>
      </div>
      <p className="text-muted-foreground">{suggestion.reason}</p>
      {suggestion.flags.map((flag) => (
        <p key={flag} className="text-destructive">
          ⚠ {flag}
        </p>
      ))}
      <p className="text-[12px] text-muted-foreground">只是建議，是否採用由教練決定。</p>
    </div>
  );
}

const PHASES = Object.entries(PHASE_LABEL) as [keyof typeof PHASE_LABEL, string][];

/** 訓練週期：名稱、時期、開始週、長度。這一週落在哪個週期的第幾週一目了然。 */
function CycleCard({
  studentId,
  weekStart,
  info,
  onChanged,
}: {
  studentId: string;
  weekStart: string;
  info: CycleInfo | null;
  onChanged: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState(() => ({
    name: info?.cycle.name ?? "",
    phase: info?.cycle.phase ?? "base_strength",
    startWeek: info?.cycle.startWeek ?? weekStart,
    weeks: String(info?.cycle.weeks ?? 4),
  }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(asNew: boolean) {
    setBusy(true);
    setError(null);
    try {
      await api("/api/coach/cycles", {
        method: "POST",
        body: JSON.stringify({ studentId, id: asNew ? undefined : info?.cycle.id, ...form, weeks: Number(form.weeks) }),
      });
      setEditing(false);
      onChanged();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "儲存失敗");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!info || !window.confirm(`刪除週期「${info.cycle.name}」？已排好的課不會被刪。`)) return;
    setBusy(true);
    try {
      await api("/api/coach/cycles", { method: "DELETE", body: JSON.stringify({ studentId, id: info.cycle.id }) });
      onChanged();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "刪除失敗");
    } finally {
      setBusy(false);
    }
  }

  const end = info ? addDays(info.lastWeek, 6) : null;
  return (
    <section aria-label="訓練週期" className="glass-card grid gap-3 px-4 py-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold">訓練週期</h2>
          {info ? (
            <>
              <p className="mt-1 text-[15px]">
                {info.cycle.name} · <span className="text-brand">{info.phaseLabel}</span>
              </p>
              <p className="text-[13px] text-muted-foreground">
                {shortDate(info.cycle.startWeek)} 起共 {info.cycle.weeks} 週（到 {end ? shortDate(end) : ""}）· 這週是第 {info.weekInCycle} 週
                {info.weekInCycle === info.cycle.weeks ? "，週期最後一週" : ""}
              </p>
            </>
          ) : (
            <p className="mt-1 text-[13px] text-muted-foreground">這一週不在任何週期裡。設定週期後，「第幾週」會自動算，學員課表也會顯示時期。</p>
          )}
        </div>
        <button type="button" className="shrink-0 text-[14px] font-semibold text-brand" onClick={() => setEditing((open) => !open)}>
          {editing ? "收起" : info ? "修改" : "設定週期"}
        </button>
      </div>
      {editing ? (
        <div className="grid gap-2">
          <label className="grid gap-1 text-[12px] text-muted-foreground">
            週期名稱
            <input className={inputClass} value={form.name} placeholder="例如 冬季高容量" onChange={(event) => setForm({ ...form, name: event.target.value })} />
          </label>
          <label className="grid gap-1 text-[12px] text-muted-foreground">
            時期
            <select className={inputClass} value={form.phase} onChange={(event) => setForm({ ...form, phase: event.target.value as typeof form.phase })}>
              {PHASES.map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="grid gap-1 text-[12px] text-muted-foreground">
              開始週（會對齊到週一）
              <input type="date" className={inputClass} value={form.startWeek} onChange={(event) => setForm({ ...form, startWeek: event.target.value })} />
            </label>
            <label className="grid gap-1 text-[12px] text-muted-foreground">
              週期長度（週）
              <input
                className={inputClass}
                inputMode="numeric"
                value={form.weeks}
                onChange={(event) => setForm({ ...form, weeks: event.target.value.replace(/\D/g, "").slice(0, 2) })}
              />
            </label>
          </div>
          {error ? <p className="text-[13px] text-destructive">{error}</p> : null}
          <div className="flex flex-wrap gap-3 text-[14px]">
            <button type="button" disabled={busy} className="h-10 rounded-full bg-brand px-4 font-semibold text-white disabled:opacity-40" onClick={() => void save(!info)}>
              {info ? "儲存修改" : "建立週期"}
            </button>
            {info ? (
              <button type="button" disabled={busy} className="h-10 rounded-full border border-border px-4 font-medium disabled:opacity-40" onClick={() => void save(true)}>
                另存成新週期
              </button>
            ) : null}
            {info ? (
              <button type="button" disabled={busy} className="h-10 px-2 text-destructive disabled:opacity-40" onClick={() => void remove()}>
                刪除週期
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </section>
  );
}

/** 上一週的頂組：重量、RPE、學員自評的速度與保留次數，可直接看影片。排這週重量時參考。 */
function TopSetsPanel({ weekStart, rows }: { weekStart: string; rows: TopSetReview[] }) {
  const [open, setOpen] = useState(rows.length > 0);
  const [playing, setPlaying] = useState<string | null>(null);
  const from = addDays(weekStart, -7);
  const videos = rows.filter((row) => row.hasVideo).length;
  return (
    <section aria-label="上週頂組" className="glass-card grid gap-3 px-4 py-4">
      <button type="button" className="flex items-center justify-between gap-3 text-left" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        <span>
          <span className="text-[15px] font-semibold">上週頂組與影片</span>
          <span className="ml-2 text-[12px] text-muted-foreground">
            {shortDate(from)}–{shortDate(addDays(weekStart, -1))} · {rows.length} 組{videos ? `，${videos} 支影片` : ""}
          </span>
        </span>
        <span aria-hidden="true" className="text-muted-foreground">{open ? "▴" : "▾"}</span>
      </button>
      {open ? (
        rows.length === 0 ? (
          <p className="text-[13px] text-muted-foreground">上週沒有頂組自評或影片。學員記頂組時填速度、上傳影片，這裡就會出現。</p>
        ) : (
          <ul className="grid gap-2">
            {rows.map((row) => {
              const speed = row.speed && row.speed in SPEED_LABEL ? SPEED_LABEL[row.speed as SpeedKey] : null;
              const rir = row.rir && row.rir in RIR_LABEL ? RIR_LABEL[row.rir as RirKey] : null;
              const over = row.rpe > row.targetRpe;
              return (
                <li key={row.setId} className="grid gap-1.5 rounded-xl border border-border bg-white px-3 py-2.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="min-w-0 truncate text-[15px] font-semibold">{row.exercise}</p>
                    <p className="shrink-0 text-[12px] text-muted-foreground">{shortDate(row.date)}</p>
                  </div>
                  <p className="rb-num text-[14px]">
                    {row.loadKg} kg × {row.reps} · RPE <span className={over ? "font-semibold text-destructive" : ""}>{row.rpe || "—"}</span>
                    <span className="text-muted-foreground">（目標 {row.targetRpe}）</span>
                  </p>
                  {speed || rir ? (
                    <p className="text-[13px] text-muted-foreground">
                      {speed ? (
                        <>
                          速度 <span className="font-medium text-foreground">{speed.short}</span>（{speed.long}）
                        </>
                      ) : null}
                      {speed && rir ? " · " : ""}
                      {rir ? (
                        <>
                          還能做 <span className="font-medium text-foreground">{rir}</span>
                        </>
                      ) : null}
                    </p>
                  ) : null}
                  {row.mismatch ? <p className="rounded-lg bg-brand/10 px-2 py-1 text-[13px]">{row.mismatch}</p> : null}
                  {row.hasVideo ? (
                    playing === row.setId ? (
                      <video controls autoPlay playsInline preload="metadata" className="w-full rounded-lg bg-black" src={`/api/student/videos/${row.setId}`} />
                    ) : (
                      <button type="button" className="justify-self-start text-[14px] font-semibold text-brand" onClick={() => setPlaying(row.setId)}>
                        ▶ 看影片{row.coachCommented ? "（已留言）" : ""}
                      </button>
                    )
                  ) : null}
                </li>
              );
            })}
          </ul>
        )
      ) : null}
    </section>
  );
}
