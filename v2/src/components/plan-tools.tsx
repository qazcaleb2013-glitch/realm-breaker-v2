"use client";

import { useState } from "react";
import { Btn, Card } from "@/components/shell";
import type { ExerciseDef } from "@/lib/exercise-library";
import type { PlanItemInput } from "@/lib/plan";
import { countMainSetsByLift } from "@/lib/plan-glance";
import { adjustRange, type AdjustOp } from "@/lib/weight-adjust";

type Item = PlanItemInput & { logged?: boolean };
interface Day {
  date: string;
  title: string;
  isD2: boolean;
  items: Item[];
}
const LIFT_LABEL = { squat: "蹲", bench: "臥", deadlift: "硬" } as const;

/**
 * 整週日分頁導覽 + 本週主項組數統計（對照 mockup 13-coach-plan.html）：
 * - 點擊任一天快速跳轉至該日課表編輯卡；
 * - 使用 countMainSetsByLift 準確計算三大主項組數，修復動作庫未載入或名稱未建檔時顯示 0 組的問題。
 */
export function WeekGlance({
  days,
  lib,
  activeDate,
  onSelectDay,
}: {
  days: Day[];
  lib: ExerciseDef[];
  activeDate?: string | null;
  onSelectDay?: (date: string) => void;
}) {
  const sets = countMainSetsByLift(days, lib);
  const maxSets = Math.max(1, ...Object.values(sets));

  return (
    <div className="space-y-2">
      {/* 課表日快速切換列 */}
      <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
        {days.map((d, di) => {
          const cleanTitle = d.title && !/^D(AY)?\s*\d+$/i.test(d.title.trim()) ? d.title.trim() : "";
          const firstMain = d.items.find((x) => x.isMain)?.exercise ?? "";
          const rawSub = cleanTitle || firstMain;
          const sub = rawSub.split(/\s+/)[0]?.slice(0, 4) ?? "";
          const active = activeDate === d.date || (!activeDate && di === 0);
          return (
            <button
              key={d.date}
              type="button"
              onClick={() => {
                onSelectDay?.(d.date);
                document.getElementById(`day-${d.date}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
              }}
              className={`min-h-9 min-w-[78px] flex-1 rounded-lg border px-2.5 py-1 text-center text-xs font-bold transition ${
                active
                  ? "border-brand/60 bg-sub text-ink"
                  : "border-line bg-card text-muted hover:text-ink"
              }`}
            >
              <span className="truncate block">
                D{di + 1}
                {sub ? ` ${sub.slice(0, 4)}` : ""}
              </span>
            </button>
          );
        })}
      </div>

      {/* 精簡本週主項組數 3 格摘要 */}
      <div className="surface rounded-xl border border-line px-3 py-2">
        <div className="flex items-center justify-between text-[11px]">
          <span className="font-bold text-muted">本週主項組數</span>
          <span className="font-semibold tabular-nums text-muted">
            合計 {sets.squat + sets.bench + sets.deadlift} 組
          </span>
        </div>
        <div className="mt-1.5 grid grid-cols-3 gap-2 tabular-nums">
          {(Object.keys(sets) as (keyof typeof sets)[]).map((k) => (
            <div key={k} className="space-y-1">
              <div className="flex items-baseline justify-between text-xs">
                <span className="font-bold text-muted">{LIFT_LABEL[k]}</span>
                <span className="font-extrabold text-ink">{sets[k]} 組</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-sub">
                <div
                  className="h-full rounded-full bg-brand"
                  style={{ width: `${sets[k] > 0 ? Math.max(12, (sets[k] / maxSets) * 100) : 0}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * E｜主項重量快速調整：每列自己 −/＋ 2.5 kg；要批次調整得先勾選，
 * 批次按鈕只動勾選的項目（預設一個都沒勾，不會整週一起加）。改完還要按儲存才生效。
 */
export function WeightAdjust({
  days,
  original,
  onChange,
  onSave,
}: {
  days: Day[];
  original: Day[];
  onChange: (date: string, index: number, range: { min: number; max: number }) => void;
  onSave: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const rows = days
    .flatMap((d, di) => d.items.map((it, i) => ({ d, di, it, i, id: `${d.date}#${i}` })))
    .filter((r) => r.it.isMain && !r.it.logged);
  const orig = (date: string, i: number) => original.find((d) => d.date === date)?.items[i];
  const changed = rows.filter((r) => {
    const o = orig(r.d.date, r.i);
    return o && (o.loadMinKg !== r.it.loadMinKg || o.loadMaxKg !== r.it.loadMaxKg);
  });
  const apply = (r: (typeof rows)[number], op: AdjustOp) =>
    onChange(r.d.date, r.i, adjustRange(r.it.loadMinKg, r.it.loadMaxKg, op));
  const bulk = (op: AdjustOp) => rows.filter((r) => picked.has(r.id)).forEach((r) => apply(r, op));
  const toggle = (id: string) =>
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const fmt = (a: number, b: number) => (a === b ? `${a}` : `${a} 至 ${b}`);

  if (!open) {
    return (
      <button
        type="button"
        className="w-full rounded-xl border border-dashed border-line py-2 text-xs font-bold text-muted hover:border-brand/50 hover:text-brand"
        onClick={() => setOpen(true)}
      >
        快速調整主項重量（單項微調或批次加減）
      </button>
    );
  }
  return (
    <Card className="p-3">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-extrabold">快速調整主項重量</h2>
        <button type="button" className="text-xs text-muted hover:text-ink" onClick={() => setOpen(false)}>
          收起 ▴
        </button>
      </div>
      <p className="mt-1 text-xs text-muted">
        每一列可單獨微調；批次按鈕只套用於已勾選項目，已有紀錄的動作不會列出。
      </p>
      <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
        {(
          [
            ["−2.5%", { kind: "pct", value: -2.5 }],
            ["+2.5%", { kind: "pct", value: 2.5 }],
            ["+5%", { kind: "pct", value: 5 }],
            ["−2.5 kg", { kind: "kg", value: -2.5 }],
            ["+2.5 kg", { kind: "kg", value: 2.5 }],
            ["+5 kg", { kind: "kg", value: 5 }],
          ] as [string, AdjustOp][]
        ).map(([l, op]) => (
          <button
            key={l}
            type="button"
            disabled={picked.size === 0}
            onClick={() => bulk(op)}
            className="rounded-lg border border-line bg-bg px-2.5 py-1 font-bold disabled:opacity-40"
          >
            {l}
          </button>
        ))}
        <span className="self-center text-xs text-muted">已勾 {picked.size} 項</span>
      </div>
      <ul className="mt-2 divide-y divide-line">
        {rows.length === 0 && <li className="py-2 text-xs text-muted">這週沒有可調整的主項。</li>}
        {rows.map((r) => {
          const o = orig(r.d.date, r.i);
          const was = o ? fmt(o.loadMinKg, o.loadMaxKg) : "";
          const now = fmt(r.it.loadMinKg, r.it.loadMaxKg);
          return (
            <li key={r.id} className="flex items-center gap-2 py-2 text-xs">
              <input
                type="checkbox"
                aria-label={`勾選 ${r.it.exercise}`}
                checked={picked.has(r.id)}
                onChange={() => toggle(r.id)}
              />
              <span className="min-w-0 flex-1 truncate font-semibold">
                D{r.di + 1} {r.it.exercise}
                {r.it.scheme === "topset" ? " Top" : ""}
              </span>
              <span className="shrink-0 tabular-nums">
                {was !== now && <span className="text-muted">{was} → </span>}
                <b className={was !== now ? "text-brand" : ""}>{now}</b>
              </span>
              <button
                type="button"
                aria-label="減 2.5 kg"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-line bg-sub font-bold"
                onClick={() => apply(r, { kind: "kg", value: -2.5 })}
              >
                −
              </button>
              <button
                type="button"
                aria-label="加 2.5 kg"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-line bg-sub font-bold"
                onClick={() => apply(r, { kind: "kg", value: 2.5 })}
              >
                ＋
              </button>
            </li>
          );
        })}
      </ul>
      <div className="mt-3 flex items-center gap-3">
        <Btn onClick={onSave} disabled={changed.length === 0} className="py-1.5 text-xs">
          儲存 {changed.length > 0 ? `${changed.length} 項變更` : ""}
        </Btn>
        {changed.length > 0 && <span className="text-xs text-muted">按儲存才會生效</span>}
      </div>
    </Card>
  );
}
