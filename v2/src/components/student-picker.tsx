"use client";

import { api, useRemote } from "@/lib/client";

export interface StudentRow {
  id: string; name: string; coachNote: string; lastActivity: string | null;
  openAdjustments: number; rejected: number; questions: number;
}

export function useStudents() {
  return useRemote(() => api<{ students: StudentRow[] }>("/api/coach/students"), "students").data?.students ?? null;
}

export function StudentPicker({ students, value, onChange }: { students: StudentRow[]; value: string; onChange: (id: string) => void }) {
  return (
    <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
      {students.map((s) => (
        <button key={s.id} onClick={() => onChange(s.id)}
          className={`shrink-0 rounded-full border px-3 py-1 text-sm ${s.id === value ? "border-brand bg-brand text-white" : "border-line bg-card"}`}>
          {s.name}{s.rejected + s.questions > 0 ? ` · ${s.rejected + s.questions}` : ""}
        </button>
      ))}
    </div>
  );
}
