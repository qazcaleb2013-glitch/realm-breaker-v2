"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AppHeader } from "@/components/app-header";
import { PageEnter } from "@/components/page-enter";
import { CompetitionBanner } from "@/components/competition-banner";
import { LiftCard } from "@/components/lift-card";
import { ProfileGate, type ProfileResponse } from "@/components/profile-gate";
import { ReadinessPanel } from "@/components/readiness-panel";
import { TodayProgress, TodaySummary } from "@/components/today-summary";
import { api } from "@/lib/api-client";
import { MEDICAL_DISCLAIMER, formatTaipeiDateTime } from "@/lib/labels";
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
  const [remountKey, setRemountKey] = useState(0);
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

  async function logout() {
    await api("/api/auth/logout", { method: "POST" });
    router.replace("/");
  }


  /** Soft refresh: refetch board data + remount so iOS enter animations replay. Not a demo DB wipe. */
  async function refreshPage() {
    setBusy(true);
    setError(null);
    try {
      setRemountKey((key) => key + 1);
      await load();
      router.refresh();
    } catch (caught) {
      setError(userFacingError(caught, "重整失敗").message);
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
  const loggedSets = view?.lifts.reduce((sum, lift) => sum + lift.sets.length, 0) ?? 0;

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
    <PageEnter className="flex min-h-full flex-col" remountKey={remountKey}>
      <AppHeader
        kicker="Realm Breaker"
        title="今日課表"
        meta={
          data
            ? data.day.scheduled === false
              ? `${data.student.name} · 尚未排課`
              : [
                  data.student.name,
                  data.day.weekNo > 0 ? `第 ${data.day.weekNo} 週` : null,
                  data.day.dayNo > 0 ? `第 ${data.day.dayNo} 天` : null,
                  `已記錄 ${loggedSets} 組`,
                ]
                  .filter(Boolean)
                  .join(" · ")
            : "學生"
        }
        busy={busy || loading}
        studentNav
        onLogout={() => {
          void logout();
        }}
        onRefresh={() => {
          void refreshPage();
        }}
      />
      <main className="mx-auto grid w-full max-w-6xl flex-1 gap-6 px-4 py-6 lg:grid-cols-[320px_minmax(0,1fr)]">
        {loading ? <p className="text-sm text-muted-foreground">正在讀取今日課表…</p> : null}
        {error ? (
          <p className="text-sm text-destructive lg:col-span-2" role="alert">
            {error}
          </p>
        ) : null}
        {data?.coachNote ? (
          <section
            className="grid gap-2 rounded-2xl bg-brand/10 px-5 py-4 ring-1 ring-brand/50 lg:col-span-2"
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
            className={`flex items-center justify-between gap-3 rounded-2xl px-4 py-3 text-sm ring-1 lg:col-span-2 ${
              online ? "bg-white/[0.04] ring-white/10" : "bg-brand/10 ring-brand/40"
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
            <CompetitionBanner />
            <div className="ios-stagger lg:sticky lg:top-24 lg:self-start">
              <ReadinessPanel
                key={
                  data.readiness
                    ? JSON.stringify(data.readiness)
                    : "empty"
                }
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
            </div>
            <section className="ios-stagger grid gap-4">
              {data.day.scheduled === false ? (
                <div className="glass-card px-5 py-6" role="status">
                  <h2 className="text-xl font-semibold tracking-tight">今天沒有課表</h2>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">
                    教練還沒有排今天的動作。排好之後，就可以在這裡記錄每一組的重量、次數和 RPE。晨間監測仍可先填。
                  </p>
                </div>
              ) : (
                <>
              <div className="glass-card px-5 py-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md px-2 py-1 text-[11px] font-bold tracking-wider text-brand ring-1 ring-brand">
                    {data.day.phaseLabel}
                  </span>
                  {data.day.weekNo > 0 || data.day.dayNo > 0 ? (
                    <span className="text-sm text-muted-foreground">
                      第 {data.day.weekNo} 週 · 第 {data.day.dayNo} 天
                    </span>
                  ) : null}
                </div>
                <h2 className="mt-2 text-2xl font-bold leading-snug tracking-tight">{data.day.blockName}</h2>
                <p className="mt-1 text-sm leading-6 text-muted-foreground">
                  {data.day.dateLabel} · 教練 {data.coach.name}
                  {data.day.isD2Day
                    ? " · 本堂是技術／D2 日。主項任一正式組 RPE ≥ 8 時，該主項下週進階上限 2.5%。"
                    : ""}
                </p>
                {profile && !profile.complete ? (
                  <a href="/student/settings" className="mt-2 inline-block text-xs text-muted-foreground underline-offset-4 hover:underline">
                    個人資料尚缺 {profile.missing.length} 項 · 前往設定
                  </a>
                ) : null}
              </div>
              {view.lifts.length === 0 ? (
                <div className="glass-card px-5 py-6" role="status">
                  <h2 className="text-lg font-semibold">這一堂還沒有動作</h2>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">
                    教練加上課表後，就能記錄每一組的重量、次數和 RPE。
                  </p>
                </div>
              ) : (
                <>
              <TodayProgress lifts={view.lifts} />
              {view.lifts.map((lift) => (
                <LiftCard
                  key={lift.prescription.id}
                  lift={lift}
                  busy={busy}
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
              ))}
              <TodaySummary lifts={view.lifts} />
                </>
              )}
                </>
              )}
            </section>
          </>
        ) : null}
      </main>
      <footer className="mx-auto w-full max-w-6xl px-4 py-6 text-xs leading-5 text-muted-foreground">
        {MEDICAL_DISCLAIMER}
      </footer>
    </PageEnter>
    </>
  );
}
