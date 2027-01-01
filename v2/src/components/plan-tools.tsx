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
 * 排課日底線分頁 ＋ 本週主項組數極簡細線列（RB-16 混合方向，對照 hybrid/coach-plan.html）：
 * - 44px 觸控高度的底線分頁，支援單日切換；
 * - 單行主項週量摘要（主項週量：蹲 4 · 臥 5 · 硬 4 / 共 13 組），不堆砌色條卡片。
 */
export function WeekGlance({
  days,
  lib,
  activeDate,
  onSelectDay,
  onAddDay,
}: {
  days: Day[];
  lib: ExerciseDef[];
  activeDate?: string | null;
  onSelectDay?: (date: string) => void;
  onAddDay?: () => void;
}) {
  const sets = countMainSetsByLift(days, lib);
  const totalMainSets = sets.squat + sets.bench + sets.deadlift;

  return (
    <div className="space-y-3">
      {/* 底線訓練日分頁（>=44px 觸控高） */}
      <div className="no-scrollbar flex items-center gap-5 overflow-x-auto border-b border-[var(--rule)]" role="tablist" aria-label="切換訓練日">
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
              role="tab"
              aria-selected={active}
              onClick={() => {
                onSelectDay?.(d.date);
              }}
              className={`relative flex min-h-[44px] shrink-0 items-center whitespace-nowrap px-0.5 text-[14px] transition ${
                active
                  ? "font-semibold text-[var(--text-primary)]"
                  : "font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              <span>
                D{di + 1}
                {sub ? ` ${sub}` : ""}
              </span>
              {active && (
                <span className="absolute inset-x-0 bottom-0 h-[2px] bg-[var(--text-primary)]" aria-hidden="true" />
              )}
            </button>
          );
        })}
        {onAddDay && days.length < 7 && (
          <button
            type="button"
            onClick={onAddDay}
            aria-label="新增訓練日"
            className="ml-auto flex min-h-[44px] shrink-0 items-center px-1 text-[13px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            ＋ 日
          </button>
        )}
      </div>

      {/* 本週主項組數細線列 */}
      <div className="flex items-center justify-between border-b border-[var(--rule)] pb-3 text-[12px] text-[var(--text-muted)] tabular-nums">
        <span>
          主項週量：{LIFT_LABEL.squat} {sets.squat} · {LIFT_LABEL.bench} {sets.bench} · {LIFT_LABEL.deadlift}{" "}
          {sets.deadlift}
        </span>
        <span className="font-mono font-medium text-[var(--text-primary)]">共 {totalMainSets} 組</span>
      </div>
    </div>
  );
}

/**
 * E｜主項重量批次調整（收合式細線按鈕，點開可單獨或批次微調，每顆觸控鍵 >=44px）。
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

  if (rows.length === 0) return null;

  if (!open) {
    return (
      <button
        type="button"
        className="rb-touch-btn w-full border-dashed text-[13px] font-medium text-[var(--text-secondary)]"
        onClick={() => setOpen(true)}
      >
        批次調整全週主項重量
      </button>
    );
  }
  return (
    <Card className="p-4">
      <div className="flex items-center justify-between">
        <h2 className="text-[15px] font-semibold">批次調整主項重量</h2>
        <button
          type="button"
          className="min-h-[44px] px-2 text-[12.5px] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          onClick={() => setOpen(false)}
        >
          收起 ▴
        </button>
      </div>
      <p className="mt-1 text-[12px] text-[var(--text-muted)]">
        每一列可單獨微調；批次按鈕只套用於已勾選項目，已有紀錄的動作不會列出。
      </p>
      <div className="mt-2.5 flex flex-wrap gap-1.5 text-[12px]">
        {(
          [
            ["-2.5%", { kind: "pct", value: -2.5 }],
            ["+2.5%", { kind: "pct", value: 2.5 }],
            ["+5%", { kind: "pct", value: 5 }],
            ["-2.5 kg", { kind: "kg", value: -2.5 }],
            ["+2.5 kg", { kind: "kg", value: 2.5 }],
            ["+5 kg", { kind: "kg", value: 5 }],
          ] as [string, AdjustOp][]
        ).map(([l, op]) => (
          <button
            key={l}
            type="button"
            disabled={picked.size === 0}
            onClick={() => bulk(op)}
            className="rb-touch-btn px-3 font-mono text-[12px] font-medium disabled:opacity-40"
          >
            {l}
          </button>
        ))}
        <span className="self-center pl-1 font-mono text-[12px] text-[var(--text-muted)]">已勾 {picked.size} 項</span>
      </div>
      <ul className="mt-2.5 divide-y divide-[var(--rule)] border-t border-[var(--rule)]">
        {rows.map((r) => {
          const o = orig(r.d.date, r.i);
          const was = o ? fmt(o.loadMinKg, o.loadMaxKg) : "";
          const now = fmt(r.it.loadMinKg, r.it.loadMaxKg);
          return (
            <li key={r.id} className="flex min-h-[54px] items-center gap-2 py-2 text-[13px]">
              <input
                type="checkbox"
                aria-label={`勾選 ${r.it.exercise}`}
                checked={picked.has(r.id)}
                onChange={() => toggle(r.id)}
                className="h-4 w-4 shrink-0"
              />
              <span className="min-w-0 flex-1 truncate font-medium">
                D{r.di + 1} {r.it.exercise}
                {r.it.scheme === "topset" ? " Top" : ""}
              </span>
              <span className="shrink-0 font-mono text-[12.5px] tabular-nums">
                {was !== now && <span className="text-[var(--text-muted)]">{was} → </span>}
                <b className={was !== now ? "text-[var(--accent)]" : ""}>{now}</b>
              </span>
              <button
                type="button"
                aria-label="減 2.5 kg"
                className="rb-touch-btn h-[44px] w-[48px] shrink-0 font-mono text-[13px] font-medium"
                onClick={() => apply(r, { kind: "kg", value: -2.5 })}
              >
                -2.5
              </button>
              <button
                type="button"
                aria-label="加 2.5 kg"
                className="rb-touch-btn h-[44px] w-[48px] shrink-0 font-mono text-[13px] font-medium"
                onClick={() => apply(r, { kind: "kg", value: 2.5 })}
              >
                +2.5
              </button>
            </li>
          );
        })}
      </ul>
      <div className="mt-3 flex items-center gap-3">
        <Btn onClick={onSave} disabled={changed.length === 0} className="text-[13px]">
          儲存 {changed.length > 0 ? `${changed.length} 項變更` : ""}
        </Btn>
        {changed.length > 0 && <span className="text-xs text-muted">按儲存才會生效</span>}
      </div>
    </Card>
  );
}
