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
 * 學員切換列（RB-16 混合方向）：>=44px 大觸控圓角鍵與 6px 狀態圓點。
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
    <div className="flex items-center gap-2">
      <div className="no-scrollbar flex min-w-0 flex-1 gap-1.5 overflow-x-auto pb-0.5">
        {students.map((s) => {
          const active = s.id === value && !adding;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => onChange(s.id)}
              className={`inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-[12px] border px-3.5 text-[13px] font-medium transition ${
                active
                  ? "border-[var(--text-primary)] bg-[var(--cta-bg)] text-[var(--cta-text)]"
                  : "border-[var(--border-control)] bg-[var(--surface-control)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              {lights?.[s.id] && (
                <span aria-hidden="true" className={`h-[6px] w-[6px] shrink-0 rounded-full ${lights[s.id]}`} />
              )}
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
          className={`flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-[12px] border text-[18px] font-medium transition ${
            adding
              ? "btn-primary border-transparent"
              : "border-[var(--border-control)] bg-[var(--surface-control)] text-[var(--text-primary)] hover:bg-[var(--surface-control-hover)]"
          }`}
        >
          ＋
        </button>
      )}
    </div>
  );
}
