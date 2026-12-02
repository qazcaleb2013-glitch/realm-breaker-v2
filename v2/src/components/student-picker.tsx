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
