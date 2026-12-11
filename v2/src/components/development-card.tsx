"use client";

import { useState } from "react";
import { Btn, Card, inputCls, Skeleton } from "@/components/shell";
import { api, ApiError, useRemote } from "@/lib/client";
import { LIFT_LABEL } from "@/lib/analytics";
import { addDays, todayTaipei, weekStart } from "@/lib/dates";
import {
  BLOCKS, CUE_LABEL, CUE_LIFTS, EMPTY_PLAN, GAPS, GAP_LABEL, standardRoute,
  type BlockKind, type BlockView, type CueStage, type DevelopmentPlan, type DevelopmentView, type Gap, type Hint, type MacroBlock, type PlanBody,
} from "@/lib/development";
import { ReviewCard } from "@/components/review-card";
import { LVL_LABEL, STAGES, type Assessment, type RecoveryInputs } from "@/lib/recovery-assessment";

interface RecoveryPayload { inputs: RecoveryInputs | null; updatedAt: string | null; result: Assessment | null }

const TONE: Record<Hint["tone"], string> = {
  bad: "border-brand/40 bg-brand-soft",
  warn: "border-warn/40 bg-warn/10",
  info: "border-line bg-bg",
};

function Hints({ list }: { list: Hint[] }) {
  if (!list.length) return null;
  return (
    <ul className="mt-2 space-y-1.5">
      {list.map((h, i) => <li key={i} className={`rounded-lg border px-2.5 py-1.5 text-xs leading-relaxed ${TONE[h.tone]}`}>{h.text}</li>)}
    </ul>
  );
}

const STATE_CLS: Record<BlockView["state"], string> = {
  done: "border-ok/40 bg-ok/10 text-ok",
  now: "border-brand bg-brand-soft text-ink",
  overdue: "border-warn bg-warn/10 text-ink",
  next: "border-line bg-card text-ink",
  later: "border-line bg-card text-muted",
};

const short = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
const planOf = (p: DevelopmentPlan | null): PlanBody => { if (!p) return { ...EMPTY_PLAN }; const { updatedAt: _u, ...rest } = p; void _u; return rest; };
let tmp = 0;
const tmpId = () => `new-${Date.now()}-${tmp++}`;

/** 學員發展檔案：長週期路線圖、恢復力四維度、缺口、口令提綱進度。只做規劃與提示，不改課表。 */
export function DevelopmentCard({ studentId }: { studentId: string }) {
  const { data, error } = useRemote(() => api<DevelopmentView>(`/api/coach/development?studentId=${studentId}`), `dev|${studentId}`);
  const { data: rec } = useRemote(() => api<RecoveryPayload>(`/api/recovery-assessment?studentId=${studentId}`), `ra4|${studentId}`);
  const [saved, setSaved] = useState<DevelopmentView | null>(null);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const view = saved ?? data;
  if (!view) return error ? <Card><p className="text-sm text-brand">{error}</p></Card> : <Skeleton rows={4} />;
  const plan = planOf(view.plan);

  async function save(next: PlanBody): Promise<boolean> {
    setBusy(true); setMsg("");
    try {
      setSaved(await api<DevelopmentView>(`/api/coach/development?studentId=${studentId}`, { method: "PUT", body: next }));
      return true;
    } catch (e) {
      setMsg(e instanceof ApiError || e instanceof Error ? e.message : "儲存失敗");
      return false;
    } finally { setBusy(false); }
  }

  const cur = view.current;
  return (
    <div className="space-y-3">
      <Card>
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="font-bold">長週期路線圖</h2>
          <span className="text-xs text-muted">第 {plan.round} 輪大週期・以年規劃</span>
        </div>
        {editing ? (
          <RouteEditor plan={plan} busy={busy} onCancel={() => setEditing(false)} onSave={async (p) => { if (await save(p)) setEditing(false); }} />
        ) : view.blocks.length === 0 ? (
          <div className="mt-2 space-y-2 text-sm">
            <p className="text-muted">還沒有路線圖。五大區塊互為體能儲備，不必五塊做齊，依學員水平與進度決定比例與取捨。</p>
            <Btn onClick={() => setEditing(true)}>建立路線圖</Btn>
          </div>
        ) : (
          <>
            <div className="-mx-1 mt-2 flex gap-1.5 overflow-x-auto px-1 pb-1">
              {view.blocks.map((b) => (
                <div key={b.id} className={`min-w-[54px] flex-1 rounded-lg border px-1 py-1.5 text-center text-[11px] leading-tight ${STATE_CLS[b.state]}`}>
                  <div className="text-sm font-bold">{b.kind}</div>
                  <div>{BLOCKS[b.kind].short}</div>
                  <div className="mt-0.5 opacity-80">{b.state === "done" ? `${b.plannedWeeks} 週 ✓` : short(b.startWeek)}</div>
                </div>
              ))}
            </div>
            {cur ? (
              <div className="mt-2">
                <div className="text-sm"><b>區塊 {cur.kind}・{BLOCKS[cur.kind].name}</b></div>
                <div className="text-xs text-muted">第 {cur.weekNo} 週／預計 {cur.plannedWeeks} 週（教材：{BLOCKS[cur.kind].durationText}）</div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-line"><div className={`h-full rounded-full ${cur.state === "overdue" ? "bg-warn" : "bg-brand"}`} style={{ width: `${Math.min(100, ((cur.weekNo ?? 0) / cur.plannedWeeks) * 100)}%` }} /></div>
                <dl className="mt-2 space-y-1 text-xs">
                  <div><dt className="inline text-muted">目標：</dt><dd className="inline">{cur.goal || BLOCKS[cur.kind].goal}</dd></div>
                  {cur.mainLifts && <div><dt className="inline text-muted">主項：</dt><dd className="inline">{cur.mainLifts}</dd></div>}
                  <div><dt className="inline text-muted">完成判準：</dt><dd className="inline">{cur.criteria || "（還沒寫）"}</dd></div>
                </dl>
                <Hints list={cur.hints} />
                <div className="mt-2 flex gap-2">
                  <Btn variant="ghost" className="flex-1" disabled={busy} onClick={() => save({ ...plan, blocks: plan.blocks.map((b) => (b.id === cur.id ? { ...b, done: true } : b)) })}>標記這個區塊完成</Btn>
                  <Btn variant="ghost" className="flex-1" onClick={() => setEditing(true)}>編輯路線圖</Btn>
                </div>
              </div>
            ) : (
              <div className="mt-2 flex items-center justify-between gap-2 text-xs text-muted">
                <span>{view.blocks.every((b) => b.state === "done") ? "這一輪的區塊都完成了：走完一輪以接近或超越之前 PR 評判是否作數。" : "現在不在任何區塊裡。"}</span>
                <Btn variant="ghost" onClick={() => setEditing(true)}>編輯</Btn>
              </div>
            )}
          </>
        )}
        {msg && <p className="mt-2 text-xs text-brand">{msg}</p>}
      </Card>

      {view.bridge && (
        <Card>
          <div className="flex items-baseline justify-between"><h2 className="font-bold">橋接檢查</h2><span className="text-xs text-muted">清創與康復，不是訓練</span></div>
          <div className="mt-2 grid grid-cols-3 gap-2 text-center">
            <Tile k="參考組數／週" v={view.bridge.targetSets ?? "－"} d={view.bridge.baselineSets !== null ? `上週期平均 ${view.bridge.baselineSets}` : "沒有前 4 週資料"} />
            <Tile k="這週主項" v={`${view.bridge.thisWeekSets} 組`} />
            <Tile k="區塊最高 RPE" v={view.bridge.maxRpe ?? "－"} d="要 < 6" />
          </div>
          <Hints list={view.bridge.hints} />
          {cur?.kind === 1 && (
            <label className="mt-2 flex items-center gap-2 text-sm">
              <input type="checkbox" checked={!!plan.blocks.find((b) => b.id === cur.id)?.bridgeFailed} disabled={busy}
                onChange={(e) => save({ ...plan, blocks: plan.blocks.map((b) => (b.id === cur.id ? { ...b, bridgeFailed: e.target.checked } : b)) })} />
              標記清創失敗（出現痠痛／沉重感）
            </label>
          )}
        </Card>
      )}

      <Card>
        <div className="flex items-baseline justify-between"><h2 className="font-bold">恢復力四維度</h2><span className="text-xs text-muted">四項分開看，不加總</span></div>
        {rec?.result && rec.inputs ? (
          <>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <Tile k="① 單位增益尺度" v={LVL_LABEL[rec.result.gain.level]} d={rec.result.gain.level === "high" ? "加重跨度可排大一些" : rec.result.gain.level === "mid" ? "加重跨度排中等" : "加重跨度要排小"} />
              <Tile k="② 單位恢復速度" v={`每週蹲 ${rec.result.speed.recommended} 次`} d={[rec.result.speed.weightClass, rec.result.speed.ageLabel?.split("（")[0]].filter(Boolean).join("・") || undefined} />
              <Tile k="③ 浮動恢復上限" v={view.ceilings.length ? view.ceilings.map((c) => `${c.label} ${c.sets}/${c.ceiling}`).join("、") : "－"}
                d={view.ceilings.length ? `同一個重量做到幾組／他過去擴到幾組；貼近 ${Math.max(...view.ceilings.map((c) => c.pct))}%` : "還沒有他自己的擴容紀錄"} warn={view.ceilings.some((c) => c.pct >= 80)} />
              <Tile k="④ 抗逆性" v={LVL_LABEL[rec.result.resilience.level]} d={rec.updatedAt ? `教練評估・${short(rec.updatedAt.slice(0, 10))}` : undefined} />
            </div>
            <p className="mt-2 text-xs text-muted">訓練水平分階：{rec.inputs.stage}・{STAGES[rec.inputs.stage]}</p>
            {view.ceilings.some((c) => c.pct >= 80) && <Hints list={[{ tone: "warn", text: "浮動上限逼近到八成左右最合適，最好不要觸及上限；下週以遞增貼近為原則，不要直接跳到上限組數。" }]} />}
          </>
        ) : (
          <p className="mt-2 text-sm text-muted">還沒做恢復力評估：到下方「學員檔案」填寫後，這裡會顯示四個維度。</p>
        )}
      </Card>

      <Card>
        <div className="flex items-baseline justify-between"><h2 className="font-bold">目前缺口</h2><span className="text-xs text-muted">選策略前先對準這個</span></div>
        <p className="mt-1 text-xs text-muted">點一下標記缺口，再點一次設成主要缺口（紅色）；再點取消。</p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {GAPS.map((g) => {
            const on = plan.gaps.includes(g), main = plan.primaryGap === g;
            return (
              <button key={g} type="button" disabled={busy} onClick={() => save(cycleGap(plan, g))}
                className={`rounded-full border px-3 py-1 text-sm ${main ? "border-brand bg-brand font-semibold text-white" : on ? "border-brand/60 bg-brand-soft" : "border-line bg-card text-muted"}`}>
                {GAP_LABEL[g]}{main ? "・主要" : ""}
              </button>
            );
          })}
        </div>
        <Hints list={view.gapHints} />
      </Card>

      <Card>
        <div className="flex items-baseline justify-between"><h2 className="font-bold">口令提綱進度</h2><span className="text-xs text-muted">動作學習三階段</span></div>
        <div className="mt-2 space-y-2">
          {CUE_LIFTS.map((l) => (
            <div key={l} className="flex items-center gap-2">
              <span className="w-10 shrink-0 text-sm">{LIFT_LABEL[l]}</span>
              <div className="flex flex-1 gap-1" role="radiogroup" aria-label={`${LIFT_LABEL[l]}口令提綱階段`}>
                {(Object.keys(CUE_LABEL) as CueStage[]).map((c) => (
                  <button key={c} type="button" role="radio" aria-checked={plan.cue[l] === c} disabled={busy}
                    onClick={() => save({ ...plan, cue: { ...plan.cue, [l]: c } })}
                    className={`flex-1 rounded-lg border px-1 py-1.5 text-xs font-semibold ${plan.cue[l] === c ? "border-brand bg-brand text-white" : "border-line bg-card text-muted"}`}>{CUE_LABEL[c]}</button>
                ))}
              </div>
            </div>
          ))}
        </div>
        <Hints list={view.cueHints} />
      </Card>

      <ReviewCard studentId={studentId} view={view} plan={plan} busy={busy} save={save} />
    </div>
  );
}

function cycleGap(plan: PlanBody, g: Gap): PlanBody {
  const on = plan.gaps.includes(g);
  if (!on) return { ...plan, gaps: [...plan.gaps, g] };
  if (plan.primaryGap !== g) return { ...plan, primaryGap: g };
  return { ...plan, gaps: plan.gaps.filter((x) => x !== g), primaryGap: null };
}

function Tile({ k, v, d, warn }: { k: string; v: string | number; d?: string; warn?: boolean }) {
  return (
    <div className="rounded-lg bg-bg px-2.5 py-2">
      <div className="text-[11px] text-muted">{k}</div>
      <div className={`text-sm font-bold ${warn ? "text-warn" : ""}`}>{v}</div>
      {d && <div className="text-[11px] leading-snug text-muted">{d}</div>}
    </div>
  );
}

function RouteEditor({ plan, busy, onSave, onCancel }: { plan: PlanBody; busy: boolean; onSave: (p: PlanBody) => void; onCancel: () => void }) {
  const [round, setRound] = useState(plan.round);
  const [blocks, setBlocks] = useState<MacroBlock[]>(plan.blocks);
  const [start, setStart] = useState(weekStart(todayTaipei()));
  const set = (id: string, patch: Partial<MacroBlock>) => setBlocks((bs) => bs.map((b) => (b.id === id ? { ...b, ...patch } : b)));
  const sorted = [...blocks].sort((a, b) => a.startWeek.localeCompare(b.startWeek));
  const nextStart = sorted.length ? addDays(sorted.at(-1)!.startWeek, sorted.at(-1)!.plannedWeeks * 7) : weekStart(todayTaipei());
  return (
    <div className="mt-2 space-y-3">
      <label className="flex items-center gap-2 text-sm">第
        <input type="number" min={1} max={50} value={round} onChange={(e) => setRound(Math.max(1, Number(e.target.value) || 1))} className={`${inputCls} w-16 py-1`} />
        輪大週期</label>
      {blocks.length === 0 && (
        <div className="rounded-lg border border-line p-2.5 text-sm">
          <p className="mb-2 text-xs text-muted">先放五大區塊的標準順序（橋接 6、高容量 10、綜合 7、穩態 8、波形 6 週），再依學員刪改。</p>
          <div className="flex items-center gap-2">
            <input type="date" value={start} onChange={(e) => e.target.value && setStart(weekStart(e.target.value))} className={`${inputCls} py-1`} aria-label="從哪一週開始" />
            <Btn type="button" variant="ghost" onClick={() => setBlocks(standardRoute(start, tmpId))}>放入標準順序</Btn>
          </div>
        </div>
      )}
      {sorted.map((b, i) => (
        <div key={b.id} className="space-y-2 rounded-lg border border-line p-2.5">
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted">#{i + 1}</span>
            <select value={b.kind} onChange={(e) => set(b.id, { kind: Number(e.target.value) as BlockKind })} className={`${inputCls} flex-1 py-1`} aria-label="區塊">
              {([1, 2, 3, 4, 5] as BlockKind[]).map((k) => <option key={k} value={k}>{k}・{BLOCKS[k].name}</option>)}
            </select>
            <button type="button" onClick={() => setBlocks((bs) => bs.filter((x) => x.id !== b.id))} className="px-1 text-sm text-muted" aria-label="刪除這個區塊">✕</button>
          </div>
          <div className="flex items-center gap-2 text-sm">
            <input type="date" value={b.startWeek} onChange={(e) => e.target.value && set(b.id, { startWeek: weekStart(e.target.value) })} className={`${inputCls} flex-1 py-1`} aria-label="開始週" />
            <input type="number" min={1} max={60} value={b.plannedWeeks} onChange={(e) => set(b.id, { plannedWeeks: Math.max(1, Math.min(60, Number(e.target.value) || 1)) })} className={`${inputCls} w-16 py-1`} aria-label="週數" />
            <span className="shrink-0 text-xs text-muted">週</span>
          </div>
          <p className="text-[11px] text-muted">教材：{BLOCKS[b.kind].durationText}・{BLOCKS[b.kind].logic}</p>
          <textarea value={b.goal} onChange={(e) => set(b.id, { goal: e.target.value })} placeholder={`區塊目標（空白就顯示教材預設：${BLOCKS[b.kind].goal.slice(0, 20)}…）`} rows={2} className={`${inputCls} text-sm`} />
          <input value={b.mainLifts} onChange={(e) => set(b.id, { mainLifts: e.target.value })} placeholder="主項清單（例：低槓深蹲、中握臥推、傳統硬拉）" className={`${inputCls} text-sm`} />
          <textarea value={b.criteria} onChange={(e) => set(b.id, { criteria: e.target.value })} placeholder="完成判準（例：深蹲同重量擴到 16 組，RPE 仍在 7–8）" rows={2} className={`${inputCls} text-sm`} />
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={b.done} onChange={(e) => set(b.id, { done: e.target.checked })} />已完成</label>
        </div>
      ))}
      <Btn type="button" variant="ghost" className="w-full" onClick={() => setBlocks((bs) => [...bs, { id: tmpId(), kind: 1, startWeek: nextStart, plannedWeeks: 6, goal: "", mainLifts: "", criteria: "", done: false }])}>＋ 加一個區塊</Btn>
      <div className="flex gap-2">
        <Btn type="button" variant="ghost" className="flex-1" onClick={onCancel}>取消</Btn>
        <Btn type="button" className="flex-1" disabled={busy}
          onClick={() => onSave({ ...plan, round, blocks: blocks.map((b) => (b.id.startsWith("new-") ? { ...b, id: "" } : b)) })}>{busy ? "儲存中…" : "儲存路線圖"}</Btn>
      </div>
    </div>
  );
}
