"use client";

import { api, useRemote } from "@/lib/client";

export interface StudentRow {
  id: string; name: string; email: string; coachNote: string; targetWeightKg: number | null; lastActivity: string | null;
  openAdjustments: number; rejected: number; questions: number;
}

/** 教練的學員列表；新增學員後呼叫 reload。 */
export function useStudents() {
  const { data, reload } = useRemote(() => api<{ students: StudentRow[] }>("/api/coach/students"), "students");
  return { students: data?.students ?? null, reload };
}

/** lights：每位學員的排課燈號顏色 class（例如 bg-ok），有給才顯示小圓點。 */
export function StudentPicker({ students, value, onChange, onAdd, adding, lights }: { students: StudentRow[]; value: string; onChange: (id: string) => void; onAdd?: () => void; adding?: boolean; lights?: Record<string, string> }) {
  return (
    <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
      {onAdd && (
        <button type="button" onClick={onAdd}
          className={`shrink-0 rounded-full border px-3 py-1 text-sm font-medium ${adding ? "border-brand bg-brand text-white" : "border-brand text-brand"}`}>＋ 新增學員</button>
      )}
      {students.map((s) => (
        <button key={s.id} onClick={() => onChange(s.id)}
          className={`flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-sm ${s.id === value ? "border-brand bg-brand text-white" : "border-line bg-card"}`}>
          {lights?.[s.id] && <span aria-hidden="true" className={`h-2 w-2 rounded-full ring-1 ring-white/70 ${lights[s.id]}`} />}
          {s.name}
        </button>
      ))}
    </div>
  );
}
