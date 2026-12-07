"use client";

import { useState } from "react";
import { Btn, Card } from "@/components/shell";
import { findDef, type ExerciseDef } from "@/lib/exercise-library";
import { dayNoOf } from "@/lib/program";
import { adjustRange, type AdjustOp } from "@/lib/weight-adjust";
import type { PlanItemInput } from "@/lib/plan";

type Item = PlanItemInput & { logged?: boolean };
interface Day { date: string; title: string; isD2: boolean; items: Item[] }
const LIFT_LABEL = { squat: "蹲", bench: "臥", deadlift: "硬" } as const;

/** D｜整週一覽：五天並排，主項紅邊；下面是蹲臥硬主項組數。點某天跳到那天的編輯卡。 */
export function WeekGlance({ days, lib }: { days: Day[]; lib: ExerciseDef[] }) {
  const sets = { squat: 0, bench: 0, deadlift: 0 };
  for (const d of days) for (const it of d.items) {
    if (!it.isMain) continue;
    const def = findDef(lib, it.exercise);
    if (def) sets[def.lift] += it.sets;
  }
  const maxSets = Math.max(1, ...Object.values(sets));
  return (
    <Card>
      <h2 className="font-bold">整週一覽</h2>
      <div className="mt-2 grid gap-1.5" style={{ gridTemplateColumns: `repeat(${Math.max(days.length, 1)}, minmax(0, 1fr))` }}>
        {days.map((d) => (
          <button key={d.date} onClick={() => document.getElementById(`day-${d.date}`)?.scrollIntoView({ behavior: "smooth", block: "start" })}
            className="min-w-0 rounded-lg border border-line bg-bg p-1.5 text-left text-[11px] leading-tight">
            <b className="block text-xs">D{dayNoOf(d.date)}</b>
            {d.items.map((it, i) => (
              <span key={i} className={`mt-1 block truncate rounded px-1 py-0.5 ${it.isMain ? "border-l-2 border-brand bg-card font-semibold" : "text-muted"}`}>
                {it.exercise || "（未命名）"}
              </span>
            ))}
          </button>
        ))}
      </div>
      <div className="mt-3 space-y-1 text-xs">
        <p className="text-muted">本週主項組數</p>
        {(Object.keys(sets) as (keyof typeof sets)[]).map((k) => (
          <div key={k} className="flex items-center gap-2">
            <span className="w-4">{LIFT_LABEL[k]}</span>
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-line"><div className="h-full bg-brand" style={{ width: `${(sets[k] / maxSets) * 100}%` }} /></div>
            <span className="w-10 text-right text-muted">{sets[k]} 組</span>
          </div>
        ))}
      </div>
    </Card>
  );
}

/**
 * E｜主項重量快速調整：每列自己 −/＋ 2.5 kg；要批次調整得先勾選，
 * 批次按鈕只動勾選的項目（預設一個都沒勾，不會整週一起加）。改完還要按儲存才生效。
 */
export function WeightAdjust({ days, original, onChange, onSave }: {
  days: Day[]; original: Day[];
  onChange: (date: string, index: number, range: { min: number; max: number }) => void;
  onSave: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const rows = days.flatMap((d) => d.items.map((it, i) => ({ d, it, i, id: `${d.date}#${i}` }))).filter((r) => r.it.isMain && !r.it.logged);
  const orig = (date: string, i: number) => original.find((d) => d.date === date)?.items[i];
  const changed = rows.filter((r) => { const o = orig(r.d.date, r.i); return o && (o.loadMinKg !== r.it.loadMinKg || o.loadMaxKg !== r.it.loadMaxKg); });
  const apply = (r: (typeof rows)[number], op: AdjustOp) => onChange(r.d.date, r.i, adjustRange(r.it.loadMinKg, r.it.loadMaxKg, op));
  const bulk = (op: AdjustOp) => rows.filter((r) => picked.has(r.id)).forEach((r) => apply(r, op));
  const toggle = (id: string) => setPicked((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const fmt = (a: number, b: number) => (a === b ? `${a}` : `${a}–${b}`);

  if (!open) return <button className="w-full rounded-xl border border-dashed border-line py-2.5 text-sm text-muted hover:text-brand" onClick={() => setOpen(true)}>⚖︎ 快速調整主項重量</button>;
  return (
    <Card>
      <div className="flex items-center justify-between">
        <h2 className="font-bold">快速調整主項重量</h2>
        <button className="text-xs text-muted" onClick={() => setOpen(false)}>收起</button>
      </div>
      <p className="mt-1 text-xs text-muted">每一列可以自己 −/＋ 2.5 kg。要一次調多項，先勾選要調的項目再按上面的按鈕，沒勾的不會動。已有紀錄的動作不會列出。</p>
      <div className="mt-2 flex flex-wrap gap-1.5 text-sm">
        {([["−2.5%", { kind: "pct", value: -2.5 }], ["+2.5%", { kind: "pct", value: 2.5 }], ["+5%", { kind: "pct", value: 5 }], ["−2.5 kg", { kind: "kg", value: -2.5 }], ["+2.5 kg", { kind: "kg", value: 2.5 }], ["+5 kg", { kind: "kg", value: 5 }]] as [string, AdjustOp][]).map(([l, op]) => (
          <button key={l} disabled={picked.size === 0} onClick={() => bulk(op)}
            className="rounded-lg border border-line bg-card px-2.5 py-1.5 disabled:opacity-40">{l}</button>
        ))}
        <span className="self-center text-xs text-muted">已勾 {picked.size} 項</span>
      </div>
      <ul className="mt-2 divide-y divide-line">
        {rows.length === 0 && <li className="py-2 text-sm text-muted">這週沒有可調整的主項。</li>}
        {rows.map((r) => {
          const o = orig(r.d.date, r.i);
          const was = o ? fmt(o.loadMinKg, o.loadMaxKg) : "";
          const now = fmt(r.it.loadMinKg, r.it.loadMaxKg);
          return (
            <li key={r.id} className="flex items-center gap-2 py-2 text-sm">
              <input type="checkbox" aria-label={`勾選 ${r.it.exercise}`} checked={picked.has(r.id)} onChange={() => toggle(r.id)} />
              <span className="min-w-0 flex-1 truncate">D{dayNoOf(r.d.date)} {r.it.exercise}{r.it.scheme === "topset" ? " Top" : ""}</span>
              <span className="shrink-0 text-xs">{was !== now && <span className="text-muted">{was} → </span>}<b className={was !== now ? "text-brand" : ""}>{now}</b></span>
              <button aria-label="減 2.5 kg" className="h-7 w-7 shrink-0 rounded-full border border-line" onClick={() => apply(r, { kind: "kg", value: -2.5 })}>−</button>
              <button aria-label="加 2.5 kg" className="h-7 w-7 shrink-0 rounded-full border border-line" onClick={() => apply(r, { kind: "kg", value: 2.5 })}>＋</button>
            </li>
          );
        })}
      </ul>
      <div className="mt-3 flex items-center gap-3">
        <Btn onClick={onSave} disabled={changed.length === 0}>儲存 {changed.length > 0 ? `${changed.length} 項變更` : ""}</Btn>
        {changed.length > 0 && <span className="text-xs text-muted">按儲存才會生效</span>}
      </div>
    </Card>
  );
}
