"use client";

import { useState } from "react";
import { ExerciseHistorySheet, LastWeekButton } from "@/components/exercise-history-sheet";
import type { ExerciseHistory } from "@/lib/exercise-history";

/** 免登入預覽：長按「看上週」按鈕。資料全是假的，不讀也不寫任何學員紀錄。 */
const set = (loadKg: number, reps: number, rpe: number, isWorking = true) => ({ loadKg, reps, rpe, rir: null, mrs: null, isWorking });

const DEMO: { name: string; history: ExerciseHistory }[] = [
  {
    name: "深蹲（上週有做）",
    history: {
      kind: "last-week",
      sessions: [{ date: "2026-12-28", label: "W3·D1", effort: "rpe", sets: [set(60, 8, 5, false), set(100, 15, 6), set(110, 15, 6), set(110, 15, 6.5)] }],
    },
  },
  {
    name: "啞鈴單腿蹲（上週沒做）",
    history: { kind: "earlier", sessions: [{ date: "2026-12-14", label: "W1·D1", effort: "rpe", sets: [set(20, 10, 7), set(22.5, 10, 7.5)] }] },
  },
  { name: "龍門架行走（沒做過）", history: { kind: "none", sessions: [] } },
];

export default function LastWeekPreview() {
  const [open, setOpen] = useState<number | null>(null);
  return (
    <main className="mx-auto max-w-xl px-5 py-6">
      <h1 className="text-xl font-semibold text-[var(--text-primary)]">長按看上週（預覽，假資料）</h1>
      <p className="mt-1 text-sm text-[var(--text-muted)]">按住按鈕約半秒。</p>
      <ul className="mt-4 divide-y divide-[var(--rule)] border-y border-[var(--rule)]">
        {DEMO.map((d, i) => (
          <li key={d.name} className="flex items-center justify-between gap-3 py-3">
            <span className="min-w-0 font-medium text-[var(--text-primary)]">{d.name}</span>
            <LastWeekButton exercise={d.name} onOpen={() => setOpen(i)} />
          </li>
        ))}
      </ul>
      <button
        type="button"
        className="rb-touch-btn mt-5 px-4 text-sm font-medium"
        onClick={() => {
          const el = document.documentElement;
          el.dataset.gym = el.dataset.gym === "1" ? "0" : "1";
        }}
      >
        切換大字
      </button>
      {open !== null && <ExerciseHistorySheet exercise={DEMO[open].name} history={DEMO[open].history} onClose={() => setOpen(null)} />}
    </main>
  );
}
