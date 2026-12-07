"use client";

import type { PrEvent } from "@/lib/pr";

/** 打破紀錄時的全螢幕慶祝。 */
export function PrCelebrate({ pr, onClose }: { pr: PrEvent; onClose: () => void }) {
  return (
    <div role="dialog" aria-label="新紀錄" className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-brand px-8 text-center text-white" onClick={onClose}>
      <div className="text-7xl">🏆</div>
      <p className="mt-2 text-2xl font-extrabold">新紀錄！</p>
      <p className="mt-1">{pr.exercise}　{pr.reps} 下</p>
      <p className="my-3 text-5xl font-extrabold">{pr.kg} kg</p>
      <p className="text-sm opacity-90">比之前 {pr.prevKg} kg 多 {Math.round((pr.kg - pr.prevKg) * 10) / 10} kg・已通知教練</p>
      <button type="button" className="mt-8 w-full max-w-xs rounded-xl bg-white py-3 font-bold text-brand" onClick={onClose}>繼續訓練</button>
    </div>
  );
}
