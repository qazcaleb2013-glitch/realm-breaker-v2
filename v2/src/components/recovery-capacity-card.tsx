"use client";

import { useState } from "react";
import { Card, inputCls, Skeleton } from "@/components/shell";
import { api, useRemote } from "@/lib/client";
import type { CapacityWindow, RecoveryCapacity } from "@/lib/recovery-capacity";
import type { StudentProfile } from "@/lib/types";

const q = (studentId?: string) => (studentId ? `?studentId=${studentId}` : "");
const LIFT = { squat: "深蹲", bench: "臥推", deadlift: "硬舉" } as const;
const fmtD = (d: string) => d.slice(5).replace("-", "/");

/** 基本資料表單：學員在「我」填；教練在學員頁也能改。 */
export function ProfileForm({ studentId, onSaved }: { studentId?: string; onSaved?: () => void }) {
  const { data, reload } = useRemote(() => api<{ profile: StudentProfile | null }>(`/api/profile${q(studentId)}`), `profile|${studentId ?? "me"}`);
  const [draft, setDraft] = useState<Record<string, string> | null>(null);
  const [msg, setMsg] = useState("");
  if (!data) return <Skeleton rows={3} />;
  const p = data.profile;
  const v = draft ?? {
    birthDate: p?.birthDate ?? "", heightCm: p?.heightCm?.toString() ?? "",
    bodyweightKg: p?.bodyweightKg?.toString() ?? "", trainingSinceYear: p?.trainingSinceYear?.toString() ?? "",
  };
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement>) => { setDraft({ ...v, [k]: e.target.value }); setMsg(""); };
  async function save() {
    try {
      await api(`/api/profile${q(studentId)}`, { method: "PUT", body: v });
      setDraft(null); setMsg("已儲存"); reload(); onSaved?.();
    } catch (e) { setMsg(e instanceof Error ? e.message : "儲存失敗"); }
  }
  return (
    <div className="space-y-2 text-sm">
      <div className="grid grid-cols-2 gap-2">
        <label className="space-y-1"><span className="text-xs text-muted">生日</span><input type="date" className={inputCls} value={v.birthDate} onChange={set("birthDate")} /></label>
        <label className="space-y-1"><span className="text-xs text-muted">身高（cm）</span><input inputMode="decimal" className={inputCls} value={v.heightCm} onChange={set("heightCm")} placeholder="例：170" /></label>
        <label className="space-y-1"><span className="text-xs text-muted">體重（kg）</span><input inputMode="decimal" className={inputCls} value={v.bodyweightKg} onChange={set("bodyweightKg")} placeholder="例：70.5" /></label>
        <label className="space-y-1"><span className="text-xs text-muted">開始重訓（年，選填）</span><input inputMode="numeric" className={inputCls} value={v.trainingSinceYear} onChange={set("trainingSinceYear")} placeholder="例：2021" /></label>
      </div>
      <p className="text-xs text-muted">體重若有在每日狀態裡記錄，會優先用近 30 天的平均。</p>
      <div className="flex items-center gap-3">
        <button onClick={save} disabled={!draft} className="rounded-lg bg-brand px-4 py-2 font-bold text-white disabled:opacity-40">儲存</button>
        {msg && <span className={`text-xs ${msg === "已儲存" ? "text-ok" : "text-warn"}`}>{msg}</span>}
      </div>
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return <div className="rounded-lg bg-bg px-1 py-2"><p className="text-[11px] text-muted">{label}</p><p className="text-base font-bold tabular-nums">{value}</p>{sub && <p className="text-[10px] text-muted">{sub}</p>}</div>;
}

function Trend({ now, before, unit = "", higherIsBetter = true, digits = 1 }: { now: number | null; before: number | null; unit?: string; higherIsBetter?: boolean; digits?: number }) {
  if (now === null || before === null) return null;
  const d = Math.round((now - before) * 10 ** digits) / 10 ** digits;
  if (d === 0) return <span className="ml-1 text-xs text-muted">（和前 12 週一樣）</span>;
  const good = d > 0 === higherIsBetter;
  return <span className={`ml-1 text-xs ${good ? "text-ok" : "text-warn"}`}>（前 12 週 {before}{unit}，{d > 0 ? "+" : ""}{d}）</span>;
}

function Metric({ n, title, desc, children }: { n: number; title: string; desc: string; children: React.ReactNode }) {
  return (
    <div className="border-t border-line pt-3">
      <p className="font-semibold"><span className="mr-1 inline-flex h-5 w-5 items-center justify-center rounded-full bg-brand text-xs text-white">{n}</span>{title}</p>
      <p className="text-xs text-muted">{desc}</p>
      <div className="mt-1.5 text-sm">{children}</div>
    </div>
  );
}

const NEED = <span className="text-muted">資料還不夠，再累積幾週就會出現。</span>;

function Gain({ now, before }: { now: CapacityWindow; before: CapacityWindow }) {
  const g = now.gain;
  if (g.per10 === null) return NEED;
  return (
    <>
      <p>每 10 個有效組 ≈ <b className="tabular-nums">{g.per10 > 0 ? "+" : ""}{g.per10}%</b> 估計 1RM<Trend now={g.per10} before={before.gain.per10} unit="%" digits={2} /></p>
      <p className="text-xs text-muted">{g.perLift.map((x) => `${LIFT[x.lift]} ${x.gainPct > 0 ? "+" : ""}${x.gainPct}%／${x.hardSets} 組`).join("　")}</p>
    </>
  );
}

function Speed({ now, before }: { now: CapacityWindow; before: CapacityWindow }) {
  const s = now.speed;
  const shown = s.buckets.filter((b) => b.n > 0);
  if (!shown.length) return NEED;
  return (
    <>
      {s.recoveryDays !== null
        ? <p>深蹲後約 <b className="tabular-nums">{s.recoveryDays} 天</b> 表現回到平常水準<Trend now={s.recoveryDays} before={before.speed.recoveryDays} unit=" 天" higherIsBetter={false} /></p>
        : <p className="text-muted">還看不出明確的恢復天數（需要不同間隔的深蹲紀錄）。</p>}
      {s.daysPer5Sets !== null && <p className="text-xs text-muted">平均每堂 {s.avgHardSets} 個深蹲有效組 → 每 5 組約需 {s.daysPer5Sets} 天</p>}
      <div className="mt-1 flex flex-wrap gap-1.5 text-xs">
        {shown.map((b) => (
          <span key={b.label} className={`rounded-md px-2 py-1 ${b.perf === null ? "bg-bg" : b.perf >= 0 ? "bg-green-50 text-ok" : "bg-bg text-warn"}`}>
            {b.label}：{b.perf === null ? "—" : `${b.perf > 0 ? "+" : ""}${b.perf}%`}<span className="text-muted">（{b.n}）</span>
          </span>
        ))}
      </div>
    </>
  );
}

function Ceiling({ now, before }: { now: CapacityWindow; before: CapacityWindow }) {
  const c = now.ceiling;
  if (c.ceiling === null) return NEED;
  const near = c.thisWeek >= c.ceiling * 0.9;
  return (
    <>
      <p>每週約 <b className="tabular-nums">{c.ceiling} 個有效組</b> 以內，隔週表現還撐得住<Trend now={c.ceiling} before={before.ceiling.ceiling} unit=" 組" /></p>
      <p className="text-xs text-muted">
        上週 {c.lastWeek} 組、本週到目前 {c.thisWeek} 組{near ? "，已接近上限" : ""}。
        {c.breachMin !== null && c.breachMin > c.ceiling && ` 曾在一週 ${c.breachMin} 組後表現下滑。`}
        （近 12 週有 {c.evaluated} 週可以判斷）
      </p>
    </>
  );
}

const LEVEL = { strong: ["強", "text-ok"], neutral: ["中", ""], weak: ["弱", "text-warn"] } as const;
function Resilience({ now, before }: { now: CapacityWindow; before: CapacityWindow }) {
  const r = now.resilience;
  if (!r.level) return <span className="text-muted">近 12 週沒有明顯的加量週（組數 ≥ 前 4 週平均的 1.25 倍），還無法判斷。</span>;
  const [label, cls] = LEVEL[r.level];
  return (
    <>
      <p>超補償反應：<b className={cls}>{label}</b>　加量後 1–3 週估計 1RM 平均 <b className="tabular-nums">{r.avgRebound! > 0 ? "+" : ""}{r.avgRebound}%</b><Trend now={r.avgRebound} before={before.resilience.avgRebound} unit="%" /></p>
      <p className="text-xs text-muted">{r.events.map((e) => `${fmtD(e.week)} 週（${e.ratio} 倍）→ ${e.reboundPct > 0 ? "+" : ""}${e.reboundPct}%`).join("　")}</p>
    </>
  );
}

/** 個體恢復力四要素。只是參考，課表由教練決定。 */
export function RecoveryCapacityCard({ studentId }: { studentId?: string }) {
  const coach = !!studentId;
  const { data, error, reload } = useRemote(() => api<RecoveryCapacity>(`/api/recovery-capacity${q(studentId)}`), `rc|${studentId ?? "me"}`);
  const [edit, setEdit] = useState(false);
  if (error) return <Card><p className="text-sm text-warn">{error}</p></Card>;
  if (!data) return <Card><Skeleton rows={5} /></Card>;
  const p = data.profile;
  return (
    <Card>
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="font-bold">恢復力四要素</h2>
          <p className="text-xs text-muted">只用{coach ? "學員" : "你"}自己的紀錄估算，近 12 週和前 12 週比較。只是參考，課表由教練決定。</p>
        </div>
        <button onClick={() => setEdit((x) => !x)} className="shrink-0 rounded-lg border border-line px-2 py-1 text-xs">{edit ? "收起" : "基本資料"}</button>
      </div>

      {p.missing.length > 0 && !edit && (
        <button onClick={() => setEdit(true)} className="mt-2 w-full rounded-lg bg-brand-soft/40 px-3 py-2 text-left text-sm">
          還缺：<b>{p.missing.join("、")}</b>。補上後才能做長期的恢復力評估 →
        </button>
      )}
      {edit && <div className="mt-2 rounded-lg border border-line p-3"><ProfileForm studentId={studentId} onSaved={() => { reload(); setEdit(false); }} /></div>}

      <div className="mt-3 grid grid-cols-4 gap-2 text-center">
        <Stat label="年齡" value={p.age === null ? "—" : `${p.age}`} />
        <Stat label="BMI" value={p.bmi === null ? "—" : `${p.bmi}`} sub={p.bodyweightKg ? `${p.bodyweightKg} kg${p.bodyweightSource === "log" ? "（30天平均）" : ""}` : undefined} />
        <Stat label="訓練年資" value={p.trainingYears === null ? "—" : `${p.trainingYears} 年`} />
        <Stat label="三項÷體重" value={data.relStrength ? `${data.relStrength.perBw}×` : "—"} sub={data.relStrength ? `DOTS ${data.relStrength.dots}` : undefined} />
      </div>

      <div className="mt-3 space-y-3">
        <Metric n={1} title="單位增益尺度" desc="每做 10 個有效組（RPE ≥ 7 的正式組），估計 1RM 進步多少 %。越高代表同樣的量換到越多進步。">
          <Gain now={data.now} before={data.before} />
        </Metric>
        <Metric n={2} title="單位恢復速度（深蹲基準）" desc="蹲完一堂後隔幾天再蹲，表現（比自己前後 3 週的平常水準）好或差多少。">
          <Speed now={data.now} before={data.before} />
        </Metric>
        <Metric n={3} title="浮動微週期恢復上限" desc="一週做到幾個有效組，下一週表現和 RPE 還穩定。會隨狀態浮動，所以只看近 12 週。">
          <Ceiling now={data.now} before={data.before} />
        </Metric>
        <Metric n={4} title="抗逆性－超級適應" desc="訓練量突然拉高的那週之後 1–3 週，估計 1RM 有沒有比加量前更高。">
          <Resilience now={data.now} before={data.before} />
        </Metric>
      </div>
    </Card>
  );
}
