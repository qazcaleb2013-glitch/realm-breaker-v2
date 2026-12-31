"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { isUnseen, markAlertsSeen, readSeen } from "@/lib/coach-alerts";
import { LEADERBOARD_ENABLED, VIDEO_ENABLED } from "@/lib/features";
import { Card, Skeleton } from "@/components/shell";
import { CoachInbox } from "@/components/coach-inbox";
import { VideoQueueCard } from "@/components/video-feedback";
import { api, useRemote } from "@/lib/client";
import { RiskRadar } from "@/components/risk-radar";
import { ThemePicker } from "@/components/theme-picker";
import { LightDot } from "@/components/readiness-light";
import { phaseOf } from "@/lib/competitions";
import type { StudentOverview } from "@/lib/overview";

export default function CoachOverview() {
  const { data, error } = useRemote(() => api<{ students: StudentOverview[] }>("/api/coach/overview"), "overview");
  // 「新」標記用打開這頁當下的紀錄判斷（停留期間一直顯示）；資料一到就記成看過，分頁上的紅點跟著消失
  const [seen] = useState(readSeen);
  useEffect(() => { if (data) markAlertsSeen(data.students); }, [data]);
  if (!data) return (error ? <p className="py-10 text-center text-muted">{error}</p> : <Skeleton />);
  const attention = data.students.filter((s) => s.flags.length > 0).length;
  return (
    <div className="space-y-4 pb-6">
      <div>
        <div className="flex items-baseline justify-between">
          <h1 className="text-xl font-bold">學員總覽</h1>
          <span className="flex gap-3 text-sm"><Link className="text-brand" href="/coach/methodology">方法論</Link><Link className="text-brand" href="/coach/brief">AI 助理</Link><Link className="text-brand" href="/coach/report">學員週報</Link><Link className="text-brand" href="/coach/history">舊課表匯入</Link>{LEADERBOARD_ENABLED && <Link className="text-brand" href="/coach/leaderboard">排行榜</Link>}</span>
        </div>
        <p className="text-sm text-muted">{data.students.length === 0 ? "還沒有學員。" : attention > 0 ? `${attention} 位需要你注意` : "目前一切正常"}</p>
      </div>
      {VIDEO_ENABLED && <VideoQueueCard />}
      <CoachInbox />
      <RiskRadar />
      {data.students.map((s) => (
        <Card key={s.id} className={s.flags.length ? "border-brand/40" : ""}>
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="flex items-center gap-2 text-lg font-bold">
              {s.name}{s.light && <LightDot color={s.light} />}
              {isUnseen(s, seen) && <span className="rounded-full bg-brand px-1.5 py-0.5 text-[10px] font-bold leading-none text-white">新</span>}
            </h2>
            <span className="text-xs text-muted">{s.cycle ? `${s.cycle.name} 第 ${s.cycle.weekNo} / ${s.cycle.weeks} 週` : "沒有進行中的週期"}</span>
          </div>
          {s.flags.length > 0 && (
            <ul className="mt-2 flex flex-wrap gap-1.5">
              {s.flags.map((f) => <li key={f} className="rounded-full bg-brand-soft px-2.5 py-0.5 text-xs font-medium text-brand">{f}</li>)}
            </ul>
          )}
          {s.news.length > 0 && (
            <ul className="mt-2 flex flex-wrap gap-1.5">
              {s.news.map((f) => <li key={f} className="rounded-full bg-ok/10 px-2.5 py-0.5 text-xs font-medium text-ok">🎉 {f}</li>)}
            </ul>
          )}
          {s.latestWeeklyReport && (
            <div className="mt-2">
              <Link
                href={`/coach/report?studentId=${s.id}&week=${s.latestWeeklyReport.week}`}
                className="inline-flex items-center gap-1.5 rounded-full border border-brand/40 bg-brand-soft px-2.5 py-0.5 text-xs font-bold text-brand hover:underline"
              >
                📊 {s.latestWeeklyReport.weekLabel} 週報已出爐，點此查看 →
              </Link>
            </div>
          )}
          <LiftRpeChips data={s.liftRpe} />
          {s.sets && (() => {
            const pct = Math.round((s.sets.done / s.sets.planned) * 100);
            return (
              <div className="mt-3">
                <div className="flex justify-between text-xs"><span className="text-muted">本週組數</span><b className={pct >= 100 ? "text-ok" : ""}>{s.sets.done} / {s.sets.planned} 組{pct >= 100 ? " ✓" : ""}</b></div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-line"><div className={`h-full rounded-full ${pct >= 100 ? "bg-ok" : "bg-brand"}`} style={{ width: `${Math.min(100, pct)}%` }} /></div>
              </div>
            );
          })()}
          <dl className="mt-3 grid grid-cols-3 gap-2 text-sm">
            <Stat label="本週完成" value={s.week ? `${s.week.done} / ${s.week.total} 天` : "－"} sub={s.week && s.week.skipped ? `${s.week.skipped} 天沒練` : undefined} />
            <Stat label="上次記錄" value={s.daysSinceLast === null ? "沒有" : s.daysSinceLast === 0 ? "今天" : `${s.daysSinceLast} 天前`} />
            <Stat label="替代動作" value={s.substituteSets ? `${s.substituteSets} 組` : "無"} sub="本週" />
          </dl>
          {s.nextCompetition && (
            <p className="mt-3 text-sm">
              <span className="text-muted">下一場　</span>{s.nextCompetition.name}（{s.nextCompetition.date.slice(5).replace("-", "/")}）
              <b className="ml-1 text-brand">{s.nextCompetition.days === 0 ? "今天" : `${s.nextCompetition.days} 天`}</b>
              <span className="ml-1 text-xs text-muted">{phaseOf(s.nextCompetition.days).label}</span>
            </p>
          )}
          <div className="mt-3 flex flex-wrap gap-4 text-sm">
            <Link className="font-semibold text-brand hover:underline" href={`/coach?studentId=${s.id}&tab=week`}>看本週</Link>
            <Link className="text-brand hover:underline" href={`/coach/report?studentId=${s.id}`}>學員週報</Link>
            <Link className="text-brand hover:underline" href={`/coach?studentId=${s.id}&tab=data`}>看數據</Link>
            <Link className="text-brand hover:underline" href={`/coach/plan?studentId=${s.id}`}>排課</Link>
            <a className="text-muted hover:text-brand" href={`/api/coach/export?studentId=${s.id}`}>匯出 CSV</a>
          </div>
        </Card>
      ))}
      {data.students.length > 0 && (
        <a href="/api/coach/export?studentId=all" className="block text-center text-sm text-muted underline-offset-2 hover:underline">匯出全部學員的訓練紀錄（CSV）</a>
      )}
      <Card>
        <h2 className="font-bold">外觀主題</h2>
        <p className="mt-0.5 text-xs text-muted">深色主題（10 種，點了馬上換），只套用在這支手機。</p>
        <div className="mt-3"><ThemePicker /></div>
      </Card>
    </div>
  );
}

const LIFT_NAME = { squat: "蹲", bench: "臥", deadlift: "硬" } as const;
/** 三項本週 RPE 比目標：橘＝偏累（高 1 以上）、藍＝偏輕（低 1 以上）、綠＝在目標附近、灰＝本週還沒資料。 */
function LiftRpeChips({ data }: { data: StudentOverview["liftRpe"] }) {
  return (
    <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs" aria-label="三項本週 RPE 比目標">
      {(["squat", "bench", "deadlift"] as const).map((l) => {
        const d = data[l];
        const cls = d === null ? "bg-bg text-muted" : d.over >= 1 ? "bg-warn/15 text-warn" : d.over <= -1 ? "bg-chart-blue/15 text-chart-blue" : "bg-ok/15 text-ok";
        const label = d === null ? "—" : `${d.over > 0 ? "+" : ""}${d.over}`;
        const title = d === null ? "本週還沒有這一項的 RPE 紀錄" : `${d.sets} 組平均比目標 RPE ${label}`;
        return <span key={l} title={title} className={`rounded-full px-2 py-0.5 font-mono font-semibold tabular-nums ${cls}`}>{LIFT_NAME[l]} {label}</span>;
      })}
      <span className="text-[11px] text-muted">本週 RPE 比目標</span>
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-lg bg-bg px-2 py-1.5">
      <dt className="text-[11px] text-muted">{label}</dt>
      <dd className="font-semibold">{value}</dd>
      {sub && <dd className="text-[11px] text-muted">{sub}</dd>}
    </div>
  );
}
