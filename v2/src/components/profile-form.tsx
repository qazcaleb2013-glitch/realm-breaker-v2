"use client";

import { useState } from "react";
import { Skeleton, inputCls } from "@/components/shell";
import { api, useRemote } from "@/lib/client";
import type { Readiness as ReadinessRow, StudentProfile } from "@/lib/types";

const q = (studentId?: string) => (studentId ? `?studentId=${studentId}` : "");

/** 基本資料表單：學員在「我」填；教練在學員頁也能改。 */
export function ProfileForm({ studentId, onSaved }: { studentId?: string; onSaved?: () => void }) {
  const { data, reload } = useRemote(() => api<{ profile: StudentProfile | null }>(`/api/profile${q(studentId)}`), `profile|${studentId ?? "me"}`);
  // S10：體重只留在每日狀態改，這裡只讀最近一筆（學員看自己的、教練看該學員的）
  const { data: bw } = useRemote(
    () => api<{ readiness: ReadinessRow[] }>(studentId ? `/api/coach/readiness?studentId=${studentId}` : "/api/student/readiness"),
    `profile-bw|${studentId ?? "me"}`,
  );
  const latestBw = [...(bw?.readiness ?? [])].filter((r) => r.bodyweightKg != null).sort((a, b) => b.date.localeCompare(a.date))[0];
  const [draft, setDraft] = useState<Record<string, string> | null>(null);
  const [msg, setMsg] = useState("");
  if (!data) return <Skeleton rows={3} />;
  const p = data.profile;
  const v = draft ?? {
    birthDate: p?.birthDate ?? "", heightCm: p?.heightCm?.toString() ?? "",
    bodyweightKg: p?.bodyweightKg?.toString() ?? "", trainingSinceYear: p?.trainingSinceYear?.toString() ?? "",
  };
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement>) => { setDraft({ ...v, [k]: e.target.value }); setMsg(""); };
  async function save() {
    try {
      await api(`/api/profile${q(studentId)}`, { method: "PUT", body: v });
      setDraft(null); setMsg("已儲存"); reload(); onSaved?.();
    } catch (e) { setMsg(e instanceof Error ? e.message : "儲存失敗"); }
  }
  return (
    <div className="space-y-2 text-sm">
      <div className="grid grid-cols-2 gap-2">
        <label className="space-y-1"><span className="text-xs text-muted">生日</span><input type="date" className={inputCls} value={v.birthDate} onChange={set("birthDate")} /></label>
        <label className="space-y-1"><span className="text-xs text-muted">身高（cm）</span><input inputMode="decimal" className={inputCls} value={v.heightCm} onChange={set("heightCm")} placeholder="例：170" /></label>
        <div className="space-y-1">
          <span className="text-xs text-muted">體重（kg）</span>
          <p className="rounded-lg border border-line bg-bg px-3 py-2">
            {!bw ? "載入中…"
              : latestBw ? `${latestBw.bodyweightKg} kg（來自每日狀態，${latestBw.date.slice(5).replace("-", "/")} 更新）`
              : p?.bodyweightKg ? `${p.bodyweightKg} kg（舊資料，尚未在每日狀態記錄）`
              : "尚未在每日狀態記錄體重"}
          </p>
          <p className="text-[11px] text-muted">體重請到「今天的狀態」填寫，這裡只顯示。</p>
        </div>
        <label className="space-y-1"><span className="text-xs text-muted">開始重訓（年，選填）</span><input inputMode="numeric" className={inputCls} value={v.trainingSinceYear} onChange={set("trainingSinceYear")} placeholder="例：2021" /></label>
      </div>
      <p className="text-xs text-muted">體重若有在每日狀態裡記錄，會優先用近 30 天的平均。</p>
      <div className="flex items-center gap-3 pt-1">
        <button type="button" onClick={save} disabled={!draft} className="btn-primary min-h-11 rounded-[12px] px-5 py-2 text-sm font-semibold disabled:opacity-40">儲存</button>
        {msg && <span className={`text-xs ${msg === "已儲存" ? "text-[var(--text-primary)]" : "text-[var(--accent)]"}`}>{msg}</span>}
      </div>
    </div>
  );
}
