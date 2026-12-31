"use client";

import { api, useRemote } from "@/lib/client";

export interface StudentRow {
  id: string;
  name: string;
  email: string;
  coachNote: string;
  targetWeightKg: number | null;
  lastActivity: string | null;
  openAdjustments: number;
  rejected: number;
  questions: number;
}

/** 教練的學員列表；新增學員後呼叫 reload。 */
export function useStudents() {
  const { data, reload } = useRemote(() => api<{ students: StudentRow[] }>("/api/coach/students"), "students");
  return { students: data?.students ?? null, reload };
}

/**
 * 精簡學員切換列（對照 mockup 04-coach-student.html）：
 * 學員排在左側優先選擇，「＋ 新增學員」置於最右側不搶焦點；
 * lights：每位學員的狀態燈號圓點 class（真紅 / 黃 / 綠）。
 */
export function StudentPicker({
  students,
  value,
  onChange,
  onAdd,
  adding,
  lights,
}: {
  students: StudentRow[];
  value: string;
  onChange: (id: string) => void;
  onAdd?: () => void;
  adding?: boolean;
  lights?: Record<string, string>;
}) {
  return (
    <div className="flex items-center gap-1.5">
      <div className="no-scrollbar flex min-w-0 flex-1 gap-1.5 overflow-x-auto pb-0.5">
        {students.map((s) => {
          const active = s.id === value && !adding;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => onChange(s.id)}
              className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-bold transition ${
                active
                  ? "border-brand/60 bg-sub text-ink"
                  : "border-line bg-card text-muted hover:text-ink"
              }`}
            >
              {lights?.[s.id] && <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${lights[s.id]}`} />}
              <span>{s.name}</span>
            </button>
          );
        })}
      </div>
      {onAdd && (
        <button
          type="button"
          onClick={onAdd}
          aria-label="新增學員"
          title="新增學員"
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border text-base font-extrabold transition ${
            adding
              ? "btn-primary border-transparent"
              : "border-line bg-card text-ink hover:border-brand/60 hover:text-brand"
          }`}
        >
          ＋
        </button>
      )}
    </div>
  );
}
