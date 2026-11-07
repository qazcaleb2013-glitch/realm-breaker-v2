"use client";

import type { WeekDayView } from "@/lib/session-view";

/** 上方 D1–D5：切換本週任一天。今天橘、做完藍、其他灰；目前選到的有外框。 */
export function WeekSwitcher({
  days,
  selectedId,
  onSelect,
  disabled = false,
}: {
  days: WeekDayView[];
  selectedId: string;
  onSelect: (id: string) => void;
  disabled?: boolean;
}) {
  if (days.length <= 1) return null;
  return (
    <nav aria-label="本週課表" className="flex gap-1.5">
      {days.map((day) => {
        const selected = day.id === selectedId;
        const tone = day.isToday
          ? "bg-brand text-black font-semibold"
          : day.done
            ? "bg-[#15222f] text-foreground"
            : "bg-[#18181b] text-muted-foreground";
        const dot = day.isToday ? "bg-black" : day.done ? "bg-done" : "bg-[#3a3a40]";
        return (
          <button
            key={day.id}
            type="button"
            disabled={disabled}
            aria-current={selected ? "date" : undefined}
            onClick={() => onSelect(day.id)}
            className={`flex h-14 min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-xl ${tone} ${
              selected && !day.isToday ? "ring-2 ring-done" : ""
            }`}
          >
            <span className="rb-num text-[14px]">D{day.dayNo}</span>
            <span className="text-[10px] leading-none">{day.weekday}</span>
            <span className={`size-1.5 rounded-full ${dot}`} />
          </button>
        );
      })}
    </nav>
  );
}
