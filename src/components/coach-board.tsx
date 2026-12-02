"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { CoachBottomNav } from "@/components/coach-nav";
import { StudentEvaluationPanel } from "@/components/student-evaluation";
import { DiscussionThread } from "@/components/discussion-thread";
import { RpeProfilePanel } from "@/components/rpe-profile-panel";
import { CoachStudentDashboard, CoachStudentList } from "@/components/coach-dashboard";
import { LiftCard } from "@/components/lift-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api-client";
import type { CoachBoardPayload } from "@/lib/coach/dashboard";
import type { CoachOverview } from "@/lib/coach-overview";
import { COACH_SHEET_URL } from "@/lib/coach-links";
import type { Prescription } from "@/lib/domain";
import {
  MEDICAL_DISCLAIMER,
  RULE_LABEL,
  formatTaipeiDateTime,
} from "@/lib/labels";

type SessionResponse = {
  user: { role: "student" | "coach"; name: string } | null;
};

export function CoachBoard() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedId = searchParams.get("studentId")?.trim() || "";
  const [data, setData] = useState<CoachOverview | null>(null);
  const [board, setBoard] = useState<CoachBoardPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const session = await api<SessionResponse>("/api/auth/session");
    if (!session.user) {
      router.replace("/");
      return;
    }
    if (session.user.role !== "coach") {
      router.replace("/student");
      return;
    }
    if (!requestedId) {
      setData(null);
      setBoard(await api<CoachBoardPayload>("/api/coach/dashboard"));
      return;
    }
    const query = `?studentId=${encodeURIComponent(requestedId)}`;
    const [overview, dash] = await Promise.all([
      api<CoachOverview>(`/api/coach/overview${query}`),
      api<CoachBoardPayload>(`/api/coach/dashboard${query}`),
    ]);
    setData(overview);
    setBoard(dash);
  }, [router, requestedId]);

  useEffect(() => {
    let active = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch session and today's log after paint
    setError(null);
    setLoading(true);
    load()
      .catch((caught) => {
        if (active) setError(caught instanceof Error ? caught.message : "讀取失敗");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [load]);

  async function mutate(task: () => Promise<CoachOverview>) {
    setBusy(true);
    setError(null);
    try {
      setData(await task());
      if (requestedId) {
        setBoard(await api<CoachBoardPayload>(`/api/coach/dashboard?studentId=${encodeURIComponent(requestedId)}`));
      }
      return true;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "操作失敗");
      return false;
    } finally {
      setBusy(false);
    }
  }

  const unread = data?.notifications.filter((item) => !item.readAt).length ?? 0;
  const selectedId = requestedId || data?.student.id || "";
  const selected = data?.roster.find((student) => student.id === selectedId) ?? null;
  const sheetUrl = selected?.sheetUrl ?? null;
  const selectedName = selected?.name ?? data?.student.name ?? "";
  const sessionReady = Boolean(data) && (!requestedId || data?.student.id === requestedId);

  function chooseStudent(id: string) {
    if (requestedId === id) return;
    router.replace(`/coach?studentId=${encodeURIComponent(id)}`, { scroll: false });
  }

  if (!requestedId) {
    return (
      <div className="flex min-h-full flex-col">
        <header className="sticky top-0 z-20 border-b border-[#2a2a2f] bg-[#0e0e10]">
          <div className="mx-auto flex max-w-xl items-center px-4 py-3">
            <h1 className="text-[24px] font-semibold">學生</h1>
          </div>
        </header>
        <main className="mx-auto grid w-full max-w-xl flex-1 content-start gap-3 px-4 py-4" aria-busy={loading}>
          {loading && !board ? <p className="text-[15px] text-muted-foreground">正在讀取學生…</p> : null}
          {error ? <p className="text-[15px] text-destructive" role="alert">{error}</p> : null}
          {board ? <CoachStudentList students={board.students} onOpen={chooseStudent} /> : null}
        </main>
        <CoachBottomNav />
      </div>
    );
  }

  return (
    <div className="flex min-h-full flex-col">
      <header className="sticky top-0 z-20 border-b border-[#2a2a2f] bg-[#0e0e10]">
        <div className="mx-auto flex max-w-xl items-center gap-3 px-4 py-3">
          <button type="button" className="text-[15px] text-muted-foreground" onClick={() => router.replace("/coach")}>
            返回
          </button>
          <h1 className="min-w-0 flex-1 truncate text-[24px] font-semibold">{selectedName || "學生"}</h1>
          <a href={`/coach/plan?studentId=${encodeURIComponent(requestedId)}`} className="shrink-0 text-[15px] font-semibold text-brand">
            排課表
          </a>
        </div>
      </header>
      <main className="mx-auto grid w-full max-w-xl flex-1 content-start gap-3 px-4 py-4" aria-busy={loading || busy}>
        {board?.detail ? <CoachStudentDashboard detail={board.detail} /> : null}
        {board?.detail ? <StudentEvaluationPanel key={`eval-${board.detail.studentId}`} studentId={board.detail.studentId} /> : null}
        {board?.detail ? <RpeProfilePanel key={`rpe-${board.detail.studentId}`} studentId={board.detail.studentId} /> : null}
        {board?.detail ? <DiscussionThread key={board.detail.studentId} role="coach" studentId={board.detail.studentId} /> : null}
        {error ? (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        ) : null}
        {data ? (
          <section className="glass-card grid gap-3 p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-base font-semibold">學員</h2>
              <p className="text-sm text-muted-foreground">{data.roster.length} 位在學</p>
            </div>
            <div role="group" aria-label="選擇學員" className="flex flex-wrap gap-2">
              {data.roster.map((student) => {
                const pressed = student.id === selectedId;
                return (
                  <Button
                    key={student.id}
                    type="button"
                    variant={pressed ? "default" : "outline"}
                    className="h-11 max-w-full"
                    aria-pressed={pressed}
                    onClick={() => chooseStudent(student.id)}
                  >
                    {student.name}
                  </Button>
                );
              })}
            </div>
            {data.roster.length === 0 ? (
              <p className="text-sm text-muted-foreground">目前沒有在學學員。</p>
            ) : null}
          </section>
        ) : null}
        <section className="glass-card flex flex-col gap-3 p-5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h2 className="text-base font-semibold">課表規劃</h2>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">
              {selectedName
                ? `先開「${selectedName}」自己的試算表。共用規劃試算表仍可另外開啟。此頁用來覆核打卡與調整建議。`
                : "試算表用來規劃與編輯課表；此頁用來覆核學生打卡與系統調整建議。"}
            </p>
          </div>
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap">
            {sheetUrl ? (
              <a
                href={sheetUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-11 items-center justify-center gap-1.5 rounded-full bg-primary px-5 text-sm font-medium text-primary-foreground hover:opacity-90 active:scale-[0.97]"
              >
                開啟{selectedName}的試算表 ↗
              </a>
            ) : data ? (
              <span className="inline-flex h-11 items-center justify-center rounded-full bg-white/10 px-5 text-sm text-muted-foreground">
                尚未連結試算表
              </span>
            ) : null}
            <a
              href={COACH_SHEET_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-11 items-center justify-center rounded-full border border-white/25 px-5 text-sm font-medium hover:bg-white/10"
            >
              共用規劃試算表 ↗
            </a>
          </div>
        </section>
        {loading && data && !sessionReady ? (
          <p className="text-sm text-muted-foreground">正在讀取{selectedName}的課表…</p>
        ) : null}
        {data && sessionReady ? (
          <>
            <section className="glass-card p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold">拒絕通知</h2>
                  <p className="text-sm text-muted-foreground">
                    站內通知。Email／LINE 還沒接上。未讀 {unread} 則。
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  className="h-10"
                  disabled={busy || unread === 0}
                  onClick={() =>
                    void mutate(() =>
                      api<CoachOverview>("/api/coach/notifications", {
                        method: "POST",
                        body: JSON.stringify({ action: "read-all", studentId: data.student.id }),
                      }),
                    )
                  }
                >
                  全部標為已讀
                </Button>
              </div>
              {data.notifications.length === 0 ? (
                <p className="mt-4 text-sm text-muted-foreground">
                  目前沒有學員拒絕調整。
                </p>
              ) : (
                <ul className="mt-4 grid gap-3">
                  {data.notifications.map((item) => (
                    <li
                      key={item.id}
                      className="rounded-xl border border-border px-3 py-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm font-medium">
                          {item.studentName} 拒絕了 {item.exercise} 的調整
                          {item.readAt ? "" : " · 未讀"}
                        </p>
                        <span className="font-mono text-[11px]">{item.ruleId}</span>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {RULE_LABEL[item.ruleId]} · {formatTaipeiDateTime(item.createdAt)} ·{" "}
                        {item.channel === "in_app" ? "站內" : item.channel}
                      </p>
                      <p className="mt-2 text-sm leading-6">{item.explanation}</p>
                      {item.readAt ? null : (
                        <Button
                          type="button"
                          variant="ghost"
                          className="mt-2 h-9 px-2"
                          disabled={busy}
                          onClick={() =>
                            void mutate(() =>
                              api<CoachOverview>("/api/coach/notifications", {
                                method: "POST",
                                body: JSON.stringify({
                                  action: "read",
                                  id: item.id,
                                  studentId: data.student.id,
                                }),
                              }),
                            )
                          }
                        >
                          標為已讀
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="grid gap-4">
              <div>
                <h2 className="text-base font-semibold">
                  {data.day.dateLabel} · {data.day.blockName}
                </h2>
                <p className="text-sm text-muted-foreground">
                  W{data.day.weekNo} D{data.day.dayNo} · {data.day.phaseLabel}
                  {data.day.isD2Day ? " · 技術／D2 日" : ""}
                  {data.readiness
                    ? ` · 晨測 HRV ${data.readiness.hrvMs} ms · 靜態心跳 ${data.readiness.restingHrBpm} bpm · 體重 ${data.readiness.bodyweightKg} kg · 睡眠 ${data.readiness.sleepHours} h · 腰圍 ${data.readiness.waistCm} cm · 握力 ${data.readiness.gripKg} kg（僅紀錄、不限制當日重量）`
                    : " · 學員尚未填準備度（僅紀錄、不限制當日重量）"}
                </p>
              </div>
              {data.lifts.map((lift) => (
                <LiftCard
                  key={lift.prescription.id}
                  lift={lift}
                  busy={busy}
                  mode="coach"
                  onApprove={(key) =>
                    mutate(() =>
                      api<CoachOverview>("/api/coach/adjustments", {
                        method: "POST",
                        body: JSON.stringify({ action: "approve", key, studentId: data.student.id }),
                      }),
                    )
                  }
                  editor={
                    <PrescriptionEditor
                      key={editorKey(lift.prescription)}
                      prescription={lift.prescription}
                      busy={busy}
                      onSave={(body) =>
                        mutate(() =>
                          api<CoachOverview>("/api/coach/prescriptions", {
                            method: "PATCH",
                            body: JSON.stringify({ ...body, studentId: data.student.id }),
                          }),
                        )
                      }
                    />
                  }
                />
              ))}
            </section>
          </>
        ) : null}
      </main>
      <footer className="mx-auto w-full max-w-xl px-4 py-6 text-[12px] leading-5 text-muted-foreground">
        {MEDICAL_DISCLAIMER}
      </footer>
      <CoachBottomNav />
    </div>
  );
}

function editorKey(prescription: Prescription) {
  return [
    prescription.id,
    prescription.defaultSets,
    prescription.reps,
    prescription.loadRangeMinKg,
    prescription.loadRangeMaxKg,
    prescription.targetRpe,
    prescription.plannedLoadKg,
    prescription.previousLoadKg,
    prescription.maxExtraSets,
    prescription.volumeMode,
    prescription.cue,
  ].join(":");
}

function PrescriptionEditor({
  prescription,
  busy,
  onSave,
}: {
  prescription: Prescription;
  busy: boolean;
  onSave: (body: Record<string, unknown>) => Promise<boolean>;
}) {
  const [form, setForm] = useState({
    defaultSets: String(prescription.defaultSets),
    reps: String(prescription.reps),
    loadRangeMinKg: String(prescription.loadRangeMinKg),
    loadRangeMaxKg: String(prescription.loadRangeMaxKg),
    targetRpe: String(prescription.targetRpe),
    plannedLoadKg: String(prescription.plannedLoadKg),
    previousLoadKg:
      prescription.previousLoadKg == null ? "" : String(prescription.previousLoadKg),
    maxExtraSets: String(prescription.maxExtraSets),
    volumeMode: prescription.volumeMode,
    cue: prescription.cue,
  });
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function setField(key: keyof typeof form, value: string) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  return (
    <form
      className="mt-4 grid gap-3 rounded-2xl bg-white/[0.04] p-3.5 ring-1 ring-white/10"
      onSubmit={async (event) => {
        event.preventDefault();
        setError(null);
        setMessage(null);
        const saved = await onSave({
          id: prescription.id,
          defaultSets: Number(form.defaultSets),
          reps: Number(form.reps),
          loadRangeMinKg: Number(form.loadRangeMinKg),
          loadRangeMaxKg: Number(form.loadRangeMaxKg),
          targetRpe: Number(form.targetRpe),
          plannedLoadKg: Number(form.plannedLoadKg),
          previousLoadKg: form.previousLoadKg === "" ? null : Number(form.previousLoadKg),
          maxExtraSets: Number(form.maxExtraSets),
          volumeMode: form.volumeMode,
          cue: form.cue,
        });
        if (saved) setMessage("已更新處方");
        else setError("沒有存進去");
      }}
    >
      <p className="text-sm font-medium">調整今日處方</p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Field label="預設組數" value={form.defaultSets} onChange={(value) => setField("defaultSets", value)} />
        <Field label="次數" value={form.reps} onChange={(value) => setField("reps", value)} />
        <Field label="區間下限" value={form.loadRangeMinKg} onChange={(value) => setField("loadRangeMinKg", value)} />
        <Field label="區間上限" value={form.loadRangeMaxKg} onChange={(value) => setField("loadRangeMaxKg", value)} />
        <Field label="目標 RPE" value={form.targetRpe} onChange={(value) => setField("targetRpe", value)} />
        <Field label="建議起手" value={form.plannedLoadKg} onChange={(value) => setField("plannedLoadKg", value)} />
        <Field label="上次重量" value={form.previousLoadKg} onChange={(value) => setField("previousLoadKg", value)} />
        <Field label="加組上限" value={form.maxExtraSets} onChange={(value) => setField("maxExtraSets", value)} />
      </div>
      <label className="grid gap-1.5 text-sm">
        <span>組數模式</span>
        <select
          value={form.volumeMode}
          onChange={(event) => setField("volumeMode", event.target.value)}
          className="h-11 rounded-lg border border-input bg-card px-2.5 text-base"
        >
          <option value="anchored">強度／技術（組數固定）</option>
          <option value="capacity">容量課（最少組數，可加組）</option>
        </select>
      </label>
      <label className="grid gap-1.5 text-sm">
        <span>動作提示</span>
        <Input
          value={form.cue}
          maxLength={200}
          onChange={(event) => setField("cue", event.target.value)}
          className="h-11 md:text-base"
        />
      </label>
      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
      {message ? <p className="text-sm">{message}</p> : null}
      <Button type="submit" variant="outline" className="h-10" disabled={busy}>
        儲存處方
      </Button>
    </form>
  );
}

function Field({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="grid gap-1.5 text-sm">
      <span>{label}</span>
      <Input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-11 tabular-nums md:text-base"
      />
    </label>
  );
}
