"use client";

/* 暫時的版面檢查頁（只在這個檢查分支，不合併）：假資料，看窄螢幕和大字模式。 */
import { useEffect, useState } from "react";
import { SetPlanList } from "@/components/set-plan-list";
import { buildSetPlan } from "@/lib/set-plan";
import type { Prescription } from "@/lib/types";

const base = { id: "x", exercise: "RDL", sets: 3, reps: 13, targetRpe: 6, isMain: true, plannedKg: 0, loadMinKg: 127.5, loadMaxKg: 135, maxExtraSets: 0 } as unknown as Prescription;
const CASES: [string, Prescription, { setNo: number; isWorking: boolean; loadKg: number; reps: number }[]][] = [
  ["截圖的 RDL", base, []],
  ["Top set 回拉", { ...base, scheme: "topset", sets: 3, topSetReps: 1, reps: 5, loadMinKg: 222.5, loadMaxKg: 232.5 } as Prescription, [{ setNo: 1, isWorking: true, loadKg: 227.5, reps: 1 }]],
  ["MRS", { ...base, effort: "mrs" } as Prescription, []],
];

export default function Page() {
  const [ready, setReady] = useState<{ big: boolean; w: number } | null>(null);
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    const big = q.get("big") === "1";
    if (big) document.documentElement.dataset.gym = "1"; else delete document.documentElement.dataset.gym;
    queueMicrotask(() => setReady({ big, w: Number(q.get("w")) || 290 }));
  }, []);
  if (!ready) return null;
  return (
    <main className="p-2">
      <p className="text-sm font-bold">{ready.big ? "大字" : "一般字"}・外框寬 {ready.w}px</p>
      {CASES.map(([name, rx, sets]) => (
        <div key={name} style={{ width: ready.w }}>
          <p className="mt-3 text-xs text-muted">{name}</p>
          <SetPlanList rows={buildSetPlan(rx, sets)} />
        </div>
      ))}
    </main>
  );
}
