"use client";

import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, Skeleton } from "@/components/shell";
import { api, useRemote } from "@/lib/client";
import type { FitnessFatigue } from "@/lib/fitness-fatigue";
import { describeFactor, MIN_DAYS_PER_GROUP, type RecoveryPerformance } from "@/lib/recovery-performance";
import { AGO, type SelfCompare } from "@/lib/self-compare";

export interface Science { self: SelfCompare; ff: FitnessFatigue; recovery: RecoveryPerformance }

const NAME = { squat: "深蹲", bench: "臥推", deadlift: "硬舉", total: "三項總和" } as const;
const fmtD = (d: string) => d.slice(5).replace("-", "/");

export function useScience(studentId?: string) {
  const q = studentId ? `?studentId=${studentId}` : "";
  return useRemote(() => api<Science>(`/api/science${q}`), `science|${studentId ?? "me"}`);
}

/** 跟過去的自己比：現在 vs 1／3／12 個月前，加上個人里程碑。不和任何人比較。 */
export function SelfCompareCard({ data, coach = false, lift }: { data: SelfCompare; coach?: boolean; lift?: "squat" | "bench" | "deadlift" }) {
  const rows = data.rows.filter((r) => r.now !== null && (!lift || r.key === lift));
  const diff = (now: number | null, then: number | null) => (now === null || then === null ? null : Math.round((now - then) * 10) / 10);
  return (
    <Card>
      <h2 className="font-bold">跟過去的{coach ? "自己" : "你"}比</h2>
      <p className="text-xs text-muted">只和{coach ? "學員" : "你"}自己以前比較，不和別人比。估計 1RM 取每段時間（4 週）內的最好表現。</p>
      <div className="mt-3 grid grid-cols-3 gap-2 text-center">
        <Stat label="連續訓練" value={`${data.streakWeeks} 週`} />
        <Stat label="近 30 天練了" value={`${data.sessions30} 天`} />
        <Stat label="近 30 天新紀錄" value={`${data.prs30} 次`} />
      </div>
      {rows.length === 0 ? <p className="mt-3 text-sm text-muted">累積幾週主項（深蹲、臥推、硬舉）紀錄後，這裡會出現和過去的比較。</p> : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-sm tabular-nums">
            <thead><tr className="text-xs text-muted"><th className="py-1 text-left font-normal">估計 1RM</th><th className="py-1 text-right font-normal">現在</th>{AGO.map((a) => <th key={a.key} className="py-1 text-right font-normal">比{a.label}</th>)}</tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key} className={`border-t border-line ${r.key === "total" ? "font-semibold" : ""}`}>
                  <td className="py-1.5">{NAME[r.key]}</td>
                  <td className="py-1.5 text-right">{r.now}</td>
                  {AGO.map((a) => {
                    const d = diff(r.now, r.ago[a.key]);
                    return <td key={a.key} className={`py-1.5 text-right ${d === null ? "text-muted" : d > 0 ? "text-ok" : d < 0 ? "text-warn" : ""}`}>{d === null ? "—" : `${d > 0 ? "+" : ""}${d}`}</td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data.recentPrs.length > 0 && (
        <div className="mt-3 border-t border-line pt-2">
          <p className="text-xs text-muted">最近的新紀錄</p>
          <ul className="mt-1 space-y-0.5 text-sm">
            {data.recentPrs.map((p, i) => <li key={i}>{fmtD(p.date)}　{p.exercise} {p.kg} kg × {p.reps}<span className="ml-1 text-xs text-ok">（+{Math.round((p.kg - p.prevKg) * 10) / 10}）</span></li>)}
          </ul>
        </div>
      )}
    </Card>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return <div className="rounded-lg bg-bg px-1 py-2"><p className="text-[11px] text-muted">{label}</p><p className="text-lg font-bold tabular-nums">{value}</p></div>;
}

/** 體能－疲勞模型：近 4 個月的趨勢，有比賽時模擬減量，建議幾週前開始。只是建議。 */
export function FitnessFatigueCard({ data, coach = false }: { data: FitnessFatigue; coach?: boolean }) {
  if (data.loggedDays < 7) return (
    <Card><h2 className="font-bold">體能－疲勞模型</h2><p className="mt-1 text-sm text-muted">需要至少 7 天的訓練紀錄才能估算（目前 {data.loggedDays} 天）。</p></Card>
  );
  // 每 2 天取一點，圖比較清楚
  const pts = data.points.filter((_, i, a) => i % 2 === 0 || i === a.length - 1).map((p) => ({
    date: fmtD(p.date), 體能: p.projected ? null : p.fitness, 疲勞: p.projected ? null : p.fatigue, 狀態: p.projected ? null : p.form,
    預測狀態: p.projected ? p.form : null,
  }));
  // 讓實線和虛線接起來
  const firstProj = pts.findIndex((p) => p.預測狀態 !== null);
  if (firstProj > 0) pts[firstProj - 1].預測狀態 = pts[firstProj - 1].狀態;
  const m = data.meet;
  const level = (x: number | null, hi: string, lo: string) => (x === null ? "紀錄滿 12 週後顯示" : Math.abs(x) < 5 ? "和平常差不多" : x > 0 ? `比平常${hi} ${x}%` : `比平常${lo} ${Math.abs(x)}%`);
  return (
    <Card>
      <h2 className="font-bold">體能－疲勞模型</h2>
      <p className="text-xs text-muted">訓練會同時累積「體能」（慢慢來、慢慢退）和「疲勞」（來得快、退得快）。狀態 ≈ 體能 − 疲勞。</p>
      <div className="mt-3 grid grid-cols-2 gap-2 text-center">
        <div className="rounded-lg bg-bg px-2 py-2"><p className="text-[11px] text-muted">體能</p><p className="text-sm font-semibold">{level(data.fitnessVsAvg, "高", "低")}</p></div>
        <div className="rounded-lg bg-bg px-2 py-2"><p className="text-[11px] text-muted">疲勞</p><p className={`text-sm font-semibold ${(data.fatigueVsAvg ?? 0) >= 20 ? "text-warn" : ""}`}>{level(data.fatigueVsAvg, "高", "低")}</p></div>
      </div>
      <div className="mt-2 h-52">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={pts} margin={{ left: -14, right: 8, top: 8 }}>
            <CartesianGrid stroke="var(--color-line)" strokeDasharray="3 3" />
            <XAxis dataKey="date" fontSize={10} minTickGap={24} />
            <YAxis fontSize={10} />
            <Tooltip />
            {m && <ReferenceLine x={fmtD(m.date)} stroke="var(--color-brand)" strokeDasharray="4 4" label={{ value: "比賽", fontSize: 10, fill: "var(--color-brand)", position: "insideTopRight" }} />}
            <Line dataKey="體能" stroke="var(--color-chart-blue)" strokeWidth={1.5} dot={false} isAnimationActive={false} />
            <Line dataKey="疲勞" stroke="var(--color-warn)" strokeWidth={1.5} dot={false} isAnimationActive={false} />
            <Line dataKey="狀態" stroke="var(--color-ink)" strokeWidth={2.5} dot={false} isAnimationActive={false} />
            <Line dataKey="預測狀態" stroke="var(--color-ink)" strokeWidth={2.5} strokeDasharray="5 4" dot={false} connectNulls isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <p className="text-center text-[11px] text-muted"><span className="text-[var(--color-chart-blue)]">━ 體能</span>　<span className="text-warn">━ 疲勞</span>　━ 狀態　┅ 預測</p>
      {m && (
        <div className="mt-3 rounded-lg bg-brand-soft/60 p-3 text-sm">
          <p className="font-semibold">{m.name}・還有 {m.daysLeft} 天</p>
          <p className="mt-1">
            {m.bestWeeks === 0 ? "照模型，維持目前訓練量到比賽，比賽當天狀態最好。" : `照模型，比賽前 ${m.bestWeeks} 週開始把訓練量減半，比賽當天狀態最好（虛線就是這個安排）。`}
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
            {m.options.map((o) => <span key={o.weeks} className={`rounded-full border px-2 py-0.5 tabular-nums ${o.weeks === m.bestWeeks ? "border-brand font-semibold text-brand" : "border-line text-muted"}`}>{o.weeks === 0 ? "不減量" : `減量 ${o.weeks} 週`}：{o.formAtMeet}</span>)}
          </div>
          <p className="mt-2 text-[11px] text-muted">{coach ? "只是建議，課表由你決定。" : "只是模型建議，實際怎麼減量由教練決定。"}</p>
        </div>
      )}
      <p className="mt-2 text-[11px] text-muted">
        Banister 模型，參數用文獻常見值（體能 42 天、疲勞 7 天），不是為你量身擬合，看趨勢就好。每天負荷 = 整堂 RPE × 分鐘；沒填的 {data.estimatedDays} 天用正式組數估。
      </p>
    </Card>
  );
}

/** 恢復狀態 vs 表現：只陳述資料，不做診斷。 */
export function RecoveryPerformanceCard({ data, coach = false }: { data: RecoveryPerformance; coach?: boolean }) {
  const found = data.factors.map((f) => ({ f, text: describeFactor(f, coach ? "學員" : "你") })).filter((x) => x.text);
  const missing = data.factors.filter((f) => f.rpeDiff === null);
  return (
    <Card>
      <h2 className="font-bold">恢復狀態和訓練表現</h2>
      <p className="text-xs text-muted">用{coach ? "學員" : "你"}自己的紀錄，比較狀態好與不好的訓練日。只是資料上的關聯，不代表因果，也不是醫療判斷。</p>
      <p className="mt-2 text-xs text-muted">有主項紀錄的訓練日 {data.trainingDays} 天，其中 {data.pairedDays} 天有填當天狀態。</p>
      {found.length === 0 ? (
        <p className="mt-2 text-sm text-muted">資料還不夠。每種狀態好、壞的日子各要 {MIN_DAYS_PER_GROUP} 天以上才會比較，記得訓練當天填「今天的狀態」。</p>
      ) : (
        <ul className="mt-2 space-y-2">
          {found.map(({ f, text }) => {
            const notable = (f.rpeDiff ?? 0) >= 0.3 || (f.perfDiff ?? 0) <= -1.5;
            return <li key={f.key} className={`rounded-lg p-2.5 text-sm ${notable ? "bg-amber-50" : "bg-bg"}`}>{text}</li>;
          })}
        </ul>
      )}
      {found.length > 0 && missing.length > 0 && (
        <p className="mt-2 text-[11px] text-muted">還不夠比較：{missing.map((f) => `${f.badLabel}（${f.badDays}/${f.goodDays} 天）`).join("、")}</p>
      )}
    </Card>
  );
}

/** 一次讀取，三張卡。 */
export function ScienceCards({ studentId, parts = ["self", "ff", "recovery"] }: { studentId?: string; parts?: ("self" | "ff" | "recovery")[] }) {
  const { data, error } = useScience(studentId);
  const coach = !!studentId;
  if (!data) return error ? <Card className="text-sm text-muted">{error}</Card> : <Skeleton rows={1} />;
  return (
    <>
      {parts.includes("self") && <SelfCompareCard data={data.self} coach={coach} />}
      {parts.includes("ff") && <FitnessFatigueCard data={data.ff} coach={coach} />}
      {parts.includes("recovery") && <RecoveryPerformanceCard data={data.recovery} coach={coach} />}
    </>
  );
}
