"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AppHeader } from "@/components/app-header";
import { PageEnter } from "@/components/page-enter";
import { CompetitionBanner } from "@/components/competition-banner";
import { LiftCard } from "@/components/lift-card";
import { ProfileGate, type ProfileResponse } from "@/components/profile-gate";
import { ReadinessPanel } from "@/components/readiness-panel";
import { api } from "@/lib/api-client";
import { MEDICAL_DISCLAIMER } from "@/lib/labels";
import type { TodayPayload } from "@/lib/session-view";

type SessionResponse = {
  user: { role: "student" | "coach"; name: string } | null;
};

export function StudentBoard() {
  const router = useRouter();
  const [data, setData] = useState<TodayPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [remountKey, setRemountKey] = useState(0);
  const [profile, setProfile] = useState<ProfileResponse | null>(null);
  const [profileMode, setProfileMode] = useState<"gate" | "edit" | null>(null);

  const load = useCallback(async () => {
    const session = await api<SessionResponse>("/api/auth/session");
    if (!session.user) {
      router.replace("/");
      return;
    }
    if (session.user.role !== "student") {
      router.replace("/?notice=student-only");
      return;
    }
    const payload = await api<TodayPayload>("/api/student/today");
    setData(payload);
    const prof = await api<ProfileResponse>("/api/student/profile").catch(() => null);
    if (prof) {
      setProfile(prof);
      let later = false;
      try {
        later = sessionStorage.getItem("stl-profile-later") === "1";
      } catch {
        /* private mode */
      }
      if (prof.mustSave || (!prof.complete && !later)) setProfileMode((m) => m ?? "gate");
    }
  }, [router]);

  useEffect(() => {
    let active = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch session and today's log after paint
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

  async function run(task: () => Promise<TodayPayload | void>) {
    setBusy(true);
    try {
      const next = await task();
      if (next) setData(next);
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
      setError(caught instanceof Error ? caught.message : "重整失敗");
    } finally {
      setBusy(false);
    }
  }

  const loggedSets = data?.lifts.reduce((sum, lift) => sum + lift.sets.length, 0) ?? 0;

  const gate =
    profile && profileMode ? (
      <ProfileGate
        data={profile}
        onSaved={(next) => {
          setProfile(next);
          setProfileMode(null);
        }}
        onLater={
          profile.mustSave
            ? undefined
            : () => {
                try {
                  sessionStorage.setItem("stl-profile-later", "1");
                } catch {
                  /* private mode */
                }
                setProfileMode(null);
              }
        }
        onClose={profileMode === "edit" && !profile.mustSave ? () => setProfileMode(null) : undefined}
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
            ? `${data.student.name} · ${data.day.dateLabel} · 已記錄 ${loggedSets} 組`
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
        {data ? (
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
              <div className="glass-card px-5 py-4">
                <p className="text-sm font-medium">
                  {data.day.blockName} · W{data.day.weekNo} D{data.day.dayNo} · {data.day.phaseLabel}
                </p>
                <p className="mt-1 text-sm leading-6 text-muted-foreground">
                  教練 {data.coach.name} · 規則 {data.ruleVersion}
                  {data.day.isD2Day
                    ? " · 本堂是技術／D2 日。主項任一正式組 RPE ≥ 8 時，該主項下週進階上限 2.5%（R-D2CAP）。"
                    : ""}
                </p>
                {profile && !profile.complete ? (
                  <a href="/student/settings" className="mt-2 inline-block text-xs text-muted-foreground underline-offset-4 hover:underline">
                    個人資料尚缺 {profile.missing.length} 項 · 前往設定
                  </a>
                ) : null}
                <p className="mt-2 text-sm">
                  晨間數據僅紀錄、不限制當日重量。重量以區間開立，可在區間內自選。
                </p>
              </div>
              {data.lifts.map((lift) => (
                <LiftCard
                  key={lift.prescription.id}
                  lift={lift}
                  busy={busy}
                  mode="student"
                  onLog={(body) =>
                    run(() =>
                      api<TodayPayload>("/api/student/sets", {
                        method: "POST",
                        body: JSON.stringify(body),
                      }),
                    )
                  }
                  onDeleteSet={(id) =>
                    run(() =>
                      api<TodayPayload>("/api/student/sets", {
                        method: "DELETE",
                        body: JSON.stringify({ id }),
                      }),
                    )
                  }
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
