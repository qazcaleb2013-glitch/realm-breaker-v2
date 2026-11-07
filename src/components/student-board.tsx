"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AppHeader } from "@/components/app-header";
import { PageEnter } from "@/components/page-enter";
import { CompetitionCountdown } from "@/components/competition-banner";
import { ExerciseDeck } from "@/components/exercise-deck";
import { LiftCard } from "@/components/lift-card";
import { ProfileGate, type ProfileResponse } from "@/components/profile-gate";
import { ReadinessPanel } from "@/components/readiness-panel";
import { TodaySummary } from "@/components/today-summary";
import { api } from "@/lib/api-client";
import { MEDICAL_DISCLAIMER, formatTaipeiDateTime } from "@/lib/labels";
import { summarizeToday } from "@/lib/today-summary";
import {
  PENDING_PREFIX,
  applyPendingSets,
  isAlreadyLogged,
  isNetworkError,
  isPendingId,
  loadCachedToday,
  loadQueue,
  newLocalId,
  saveCachedToday,
  saveQueue,
  type PendingSet,
  type SetLogBody,
} from "@/lib/offline-queue";
import type { TodayPayload } from "@/lib/session-view";

type SessionResponse = {
  user: { role: "student" | "coach"; name: string } | null;
};

function userFacingError(caught: unknown, fallback: string): Error {
  if (isNetworkError(caught)) return new Error(fallback);
  if (caught instanceof Error && caught.message.trim()) return caught;
  return new Error(fallback);
}

export function StudentBoard() {
  const router = useRouter();
  const [data, setData] = useState<TodayPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [profile, setProfile] = useState<ProfileResponse | null>(null);
  const [profileMode, setProfileMode] = useState<"gate" | "edit" | null>(null);
  // 離線紀錄
  const [pending, setPending] = useState<PendingSet[]>([]);
  const [online, setOnline] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [syncNote, setSyncNote] = useState<string | null>(null);
  const flushingRef = useRef(false);
  const dismissedProfileRef = useRef(false);

  /** 伺服器回來的最新課表：顯示並快取一份，斷網時打開還看得到。 */
  const accept = useCallback((payload: TodayPayload) => {
    setData(payload);
    saveCachedToday(payload);
  }, []);

  const load = useCallback(async () => {
    let session: SessionResponse;
    try {
      session = await api<SessionResponse>("/api/auth/session");
    } catch (caught) {
      const cached = isNetworkError(caught) ? loadCachedToday() : null;
      if (!cached) throw caught;
      setData(cached);
      setOnline(false);
      return;
    }
    if (!session.user) {
      router.replace("/");
      return;
    }
    if (session.user.role !== "student") {
      router.replace("/?notice=student-only");
      return;
    }
    let payload: TodayPayload;
    try {
      payload = await api<TodayPayload>("/api/student/today");
    } catch (caught) {
      const cached = isNetworkError(caught) ? loadCachedToday() : null;
      if (!cached) throw userFacingError(caught, "沒有網路，讀不到今天的課表。");
      setData(cached);
      setOnline(false);
      return;
    }
    accept(payload);
    const prof = await api<ProfileResponse>("/api/student/profile?ack=1", { cache: "no-store" }).catch(() => null);
    if (prof) {
      setProfile(prof);
      // 伺服器在這次回應寫入 profileOnboardingSeenAt。重新整理或下次登入 mustSave 會是 false。
      if (prof.mustSave && !dismissedProfileRef.current) setProfileMode((mode) => mode ?? "gate");
    }
  }, [router, accept]);

  /** 依序上傳離線時存下的組。斷網就停，下次有網路再繼續。 */
  const flush = useCallback(async () => {
    if (flushingRef.current) return;
    const queue = loadQueue();
    if (queue.length === 0) return;
    flushingRef.current = true;
    setSyncing(true);
    try {
      const kept: PendingSet[] = [];
      let stopped = false;
      for (const item of queue) {
        if (stopped) {
          kept.push(item);
          continue;
        }
        const body = {
          prescriptionId: item.prescriptionId,
          setNo: item.setNo,
          isWorkingSet: item.isWorkingSet,
          loadKg: item.loadKg,
          reps: item.reps,
          rpe: item.rpe,
          qualityOk: item.qualityOk,
          note: item.note,
          completedAt: item.completedAt,
        };
        try {
          accept(
            await api<TodayPayload>("/api/student/sets", {
              method: "POST",
              body: JSON.stringify(body),
            }),
          );
        } catch (caught) {
          if (isNetworkError(caught)) {
            if (!navigator.onLine) setOnline(false);
            setSyncNote("沒有送到伺服器，組數先留在這台手機。連上後再按「立即同步」。");
            kept.push(item);
            stopped = true;
            continue;
          }
          if (isAlreadyLogged(caught)) continue;
          const reason = caught instanceof Error ? caught.message : "未知錯誤";
          setSyncNote(`第 ${body.setNo} 組沒有同步：${reason}。可以修改或刪除這一組後再同步。`);
          kept.push(item);
          stopped = true;
          continue;
        }
      }
      saveQueue(kept);
      setPending(kept);
      if (kept.length === 0) {
        setSyncNote(null);
        accept(await api<TodayPayload>("/api/student/today"));
      }
    } catch {
      /* 最後一次刷新失敗不影響已同步的資料 */
    } finally {
      flushingRef.current = false;
      setSyncing(false);
    }
  }, [accept]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read the offline queue from localStorage after mount
    setPending(loadQueue());
    setOnline(navigator.onLine);
    const goOnline = () => {
      setOnline(true);
      void flush();
    };
    const goOffline = () => setOnline(false);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
    };
  }, [flush]);

  useEffect(() => {
    let active = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch session and today's log after paint
    load()
      .then(() => flush())
      .catch((caught) => {
        if (active) setError(userFacingError(caught, "讀取失敗").message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [load, flush]);

  async function run(task: () => Promise<TodayPayload | void>) {
    setBusy(true);
    try {
      const next = await task();
      if (next) accept(next);
    } catch (caught) {
      throw userFacingError(caught, "沒有網路，這次沒有送出。連上之後再試一次。");
    } finally {
      setBusy(false);
    }
  }

  /** 記一組：有網路直接送；沒網路或送不出去就先存在手機。 */
  async function logSet(body: SetLogBody) {
    if (!data) return;
    const studentId = data.student.id;
    const enqueue = () => {
      const queue = [
        ...loadQueue(),
        { ...body, localId: newLocalId(), studentId, completedAt: new Date().toISOString() },
      ];
      saveQueue(queue);
      setPending(queue);
      if (!navigator.onLine) setOnline(false);
      setSyncNote("沒有送到伺服器，已先存在這台手機。連上後按「立即同步」。");
    };
    if (!navigator.onLine) {
      enqueue();
      return;
    }
    setBusy(true);
    try {
      accept(
        await api<TodayPayload>("/api/student/sets", {
          method: "POST",
          body: JSON.stringify(body),
        }),
      );
    } catch (caught) {
      if (isNetworkError(caught)) {
        enqueue();
        return;
      }
      throw caught;
    } finally {
      setBusy(false);
    }
  }

  async function editSet(id: string, body: SetLogBody) {
    if (isPendingId(id)) {
      const localId = id.slice(PENDING_PREFIX.length);
      const queue = loadQueue().map((item) => (item.localId === localId ? { ...item, ...body } : item));
      saveQueue(queue);
      setPending(queue);
      return;
    }
    if (!navigator.onLine) {
      throw new Error("沒有網路，修改沒有送出。連上之後再試一次。");
    }
    setBusy(true);
    try {
      accept(
        await api<TodayPayload>("/api/student/sets", {
          method: "PATCH",
          body: JSON.stringify({ id, ...body }),
        }),
      );
    } catch (caught) {
      throw userFacingError(caught, "沒有網路，修改沒有送出。連上之後再試一次。");
    } finally {
      setBusy(false);
    }
  }

  async function deleteSet(id: string) {
    if (isPendingId(id)) {
      removePending(id);
      return;
    }
    if (!navigator.onLine) {
      throw new Error("沒有網路，刪除沒有送出。連上之後再試一次。");
    }
    try {
      await run(() =>
        api<TodayPayload>("/api/student/sets", {
          method: "DELETE",
          body: JSON.stringify({ id }),
        }),
      );
    } catch (caught) {
      throw userFacingError(caught, "沒有網路，刪除沒有送出。連上之後再試一次。");
    }
  }

  function removePending(id: string) {
    const queue = loadQueue().filter((item) => PENDING_PREFIX + item.localId !== id);
    saveQueue(queue);
    setPending(queue);
  }

  const view = data ? applyPendingSets(data, pending) : null;
  const todayStats = view
    ? summarizeToday(
        view.lifts.map((lift) => ({
          prescription: {
            exercise: lift.prescription.exercise,
            isMainLift: lift.prescription.isMainLift,
            defaultSets: lift.prescription.defaultSets,
          },
          sets: lift.sets,
          acceptedEarlyStop: lift.acceptedEarlyStop,
        })),
      )
    : null;

  const gate =
    profile && profileMode ? (
      <ProfileGate
        data={profile}
        onSaved={(next) => {
          setProfile(next);
          dismissedProfileRef.current = true;
          setProfileMode(null);
        }}
        onLater={() => {
          dismissedProfileRef.current = true;
          setProfileMode(null);
        }}
      />
    ) : null;

  return (
    <>
    {gate}
    <PageEnter className="flex min-h-full flex-col">
      <AppHeader title="課表" busy={busy || loading} studentNav />
      <main className="mx-auto grid w-full min-w-0 max-w-xl flex-1 content-start gap-3 px-4 py-4">
        {loading ? <p className="text-sm text-muted-foreground">正在讀取今日課表…</p> : null}
        {error ? (
          <p className="text-[15px] text-destructive" role="alert">
            {error}
          </p>
        ) : null}
        {data?.coachNote ? (
          <section
            className="glass-card grid gap-2 px-4 py-4"
            aria-label="教練提醒"
          >
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm font-semibold text-brand">教練提醒</span>
              <span className="text-xs text-muted-foreground">
                {data.coach.name} · {formatTaipeiDateTime(data.coachNote.updatedAt)}
              </span>
            </div>
            <p className="text-[15px] leading-7 whitespace-pre-line">{data.coachNote.text}</p>
          </section>
        ) : null}
        {data && (!online || pending.length > 0 || syncNote) ? (
          <div
            className={`flex items-center justify-between gap-3 rounded-2xl px-4 py-3 text-[15px] ring-1 ${
              online ? "bg-[#161618] ring-[#2a2a2f]" : "bg-brand/10 ring-brand/40"
            }`}
            role="status"
          >
            <span>
              {!online
                ? `沒有網路${pending.length > 0 ? `，${pending.length} 組存在這台手機` : ""}。連上後會自動上傳。`
                : syncing
                  ? "正在上傳尚未同步的組數…"
                  : pending.length > 0
                    ? (syncNote ?? `${pending.length} 組存在這台手機，尚未上傳`)
                    : syncNote}
            </span>
            {!syncing && pending.length > 0 ? (
              <button type="button" className="h-11 shrink-0 px-2 text-brand" onClick={() => void flush()}>
                立即同步
              </button>
            ) : null}
            {!syncing && pending.length === 0 && syncNote ? (
              <button type="button" className="h-11 shrink-0 px-2 text-muted-foreground" onClick={() => setSyncNote(null)}>
                知道了
              </button>
            ) : null}
          </div>
        ) : null}
        {data && view ? (
          <>
            {data.day.scheduled === false ? (
              <div className="glass-card px-4 py-5" role="status">
                <h2 className="text-[24px] font-semibold tracking-tight">今天沒有課表</h2>
                <p className="mt-2 text-[15px] leading-6 text-muted-foreground">教練還沒有排今天的動作。</p>
              </div>
            ) : (
              <section className="glass-card px-4 py-4">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[12px] text-brand">{data.day.phaseLabel}</span>
                  <span className="rb-num text-[12px] text-muted-foreground">
                    W{data.day.weekNo} · D{data.day.dayNo}
                  </span>
                </div>
                <h2 className="mt-1 text-[24px] leading-tight font-semibold">{data.day.blockName}</h2>
                <p className="mt-1 text-[12px] text-muted-foreground">
                  {data.day.dateLabel} · {data.coach.name}
                </p>
                <CompetitionCountdown />
                <p className="rb-num mt-3 text-[15px]">
                  {todayStats?.workingDone ?? 0}/{todayStats?.workingTarget ?? 0} 組
                </p>
              </section>
            )}
            <ReadinessPanel
              key={data.readiness ? JSON.stringify(data.readiness) : "empty"}
              readiness={data.readiness}
              baselineKg={data.student.bodyweightKgBaseline}
              busy={busy}
              onSave={(body) =>
                run(() =>
                  api<TodayPayload>("/api/student/readiness", {
                    method: "POST",
                    body: JSON.stringify(body),
                  }),
                )
              }
            />
            {data.day.scheduled !== false && view.lifts.length === 0 ? (
              <div className="glass-card px-4 py-5" role="status">
                <h2 className="text-[24px] font-semibold">這一堂還沒有動作</h2>
                <p className="mt-2 text-[15px] leading-6 text-muted-foreground">教練加上課表後，就能在這裡記錄。</p>
              </div>
            ) : null}
            {data.day.scheduled !== false && view.lifts.length > 0 ? (
              <ExerciseDeck
                lifts={view.lifts}
                summary={<TodaySummary lifts={view.lifts} />}
                renderLift={(lift, active) => (
                  <LiftCard
                    lift={lift}
                    busy={busy}
                    active={active}
                    mode="student"
                    onLog={(body) => logSet(body)}
                    onEditSet={(id, body) => editSet(id, body)}
                    onDeleteSet={(id) => deleteSet(id)}
                    onReject={(key) =>
                      run(() =>
                        api<TodayPayload>("/api/student/adjustments", {
                          method: "POST",
                          body: JSON.stringify({ action: "reject", key }),
                        }),
                      )
                    }
                    onAcceptStop={(prescriptionId) =>
                      run(() =>
                        api<TodayPayload>("/api/student/adjustments", {
                          method: "POST",
                          body: JSON.stringify({ action: "accept-stop", prescriptionId }),
                        }),
                      )
                    }
                    onUndoStop={(prescriptionId) =>
                      run(() =>
                        api<TodayPayload>("/api/student/adjustments", {
                          method: "POST",
                          body: JSON.stringify({ action: "undo-stop", prescriptionId }),
                        }),
                      )
                    }
                  />
                )}
              />
            ) : null}
          </>
        ) : null}
      </main>
      <footer className="mx-auto w-full max-w-xl px-4 py-6 text-[12px] leading-5 text-muted-foreground">
        {MEDICAL_DISCLAIMER}
      </footer>
    </PageEnter>
    </>
  );
}
