"use client";

import { useState } from "react";
import { api } from "@/lib/api-client";
import type { MainLift, StudentProfile } from "@/lib/domain";
import { missingFields, parseProfile } from "@/lib/profile";

export type ProfileResponse = {
  profile: StudentProfile;
  missing: string[];
  complete: boolean;
  mustSave: boolean;
};

export const LIFTS: { key: MainLift; label: string; en: string }[] = [
  { key: "squat", label: "深蹲", en: "SQUAT" },
  { key: "bench", label: "臥推", en: "BENCH" },
  { key: "deadlift", label: "硬拉", en: "DEADLIFT" },
];
const MONO = { fontFamily: "var(--font-geist-mono), ui-monospace, SFMono-Regular, Menlo, monospace" };

export const WORK_TYPES = ["久坐", "站立", "體力勞動", "輪班", "其他"];
export const isOtherWork = (v: string) => v !== "" && !WORK_TYPES.slice(0, 4).includes(v);

export type Draft = Record<string, string>;

export function toDraft(p: StudentProfile): Draft {
  const s = (v: number | null) => (v == null ? "" : String(v));
  const d: Draft = {
    heightCm: s(p.heightCm),
    bodyweightKg: s(p.bodyweightKg),
    trainingYears: s(p.trainingYears),
    workType: p.workType ?? "",
    trainingHistory: p.trainingHistory,
    injuryHistory: p.injuryHistory,
    weightClass: p.weightClass ?? "",
  };
  for (const { key } of LIFTS) {
    d[`${key}.prKg`] = s(p[key].prKg);
    d[`${key}.set3Kg`] = s(p[key].set3Kg);
    d[`${key}.set5Kg`] = s(p[key].set5Kg);
  }
  return d;
}

export function toBody(d: Draft) {
  const n = (v: string) => (v.trim() === "" ? null : Number(v));
  const body: Record<string, unknown> = {
    heightCm: n(d.heightCm),
    bodyweightKg: n(d.bodyweightKg),
    trainingYears: n(d.trainingYears),
    workType: d.workType,
    trainingHistory: d.trainingHistory,
    injuryHistory: d.injuryHistory,
    weightClass: d.weightClass ?? "",
  };
  for (const { key } of LIFTS) {
    body[key] = { prKg: n(d[`${key}.prKg`]), set3Kg: n(d[`${key}.set3Kg`]), set5Kg: n(d[`${key}.set5Kg`]) };
  }
  return body;
}

const inputCls =
  "h-11 w-full rounded-lg border border-white/10 bg-white/[0.04] px-3 text-[15px] text-foreground outline-none transition placeholder:text-subtle-foreground focus:border-brand/60 focus:bg-white/[0.06] focus:ring-2 focus:ring-brand/20";

function Field({ label, unit, value, onChange, step = "0.5", id }: {
  label: string; unit: string; value: string; onChange: (v: string) => void; step?: string; id: string;
}) {
  return (
    <label htmlFor={id} className="grid gap-1.5">
      <span className="text-xs text-muted-foreground">{label}</span>
      <div className="relative">
        <input id={id} type="number" inputMode="decimal" step={step} min={0} value={value}
          onChange={(e) => onChange(e.target.value)} className={`${inputCls} pr-11`} placeholder="—" />
        <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-[11px] text-muted-foreground" style={MONO}>{unit}</span>
      </div>
    </label>
  );
}

export function ProfileGate({ data, onSaved, onLater, onClose }: {
  data: ProfileResponse;
  onSaved: (next: ProfileResponse) => void;
  /** 「稍後」：僅在非必填時提供 */
  onLater?: () => void;
  /** 從設定開啟時可直接關閉 */
  onClose?: () => void;
}) {
  const [draft, setDraft] = useState<Draft>(() => toDraft(data.profile));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: string) => (v: string) => setDraft((d) => ({ ...d, [k]: v }));
  const firstRun = data.mustSave || !data.profile.savedAt;
  let liveMissing = data.missing;
  try {
    liveMissing = missingFields(parseProfile(toBody(draft)));
  } catch {
    /* 數字超出範圍時沿用伺服器上的缺項，按儲存會顯示錯誤 */
  }

  async function save() {
    setBusy(true);
    setError(null);
    try {
      parseProfile(toBody(draft));
      const next = await api<ProfileResponse>("/api/student/profile", { method: "PUT", body: JSON.stringify(toBody(draft)) });
      onSaved(next);
    } catch (e) {
      setError(e instanceof Error ? e.message : "儲存失敗");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="profile-title"
      className="fixed inset-0 z-50 overflow-y-auto bg-background text-foreground">
      <div aria-hidden className="pointer-events-none fixed inset-0 [mask-image:radial-gradient(ellipse_70%_60%_at_50%_30%,#000_30%,transparent_80%)]"
        style={{ backgroundImage: "linear-gradient(to right, rgba(255,255,255,0.045) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.045) 1px, transparent 1px)", backgroundSize: "32px 32px" }} />
      <div aria-hidden className="pointer-events-none fixed left-1/2 top-[-10%] h-[420px] w-[620px] -translate-x-1/2 rounded-full bg-brand/10 blur-3xl" />
      <form className="relative mx-auto grid w-full max-w-2xl gap-6 px-5 pb-32 pt-10"
        onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <header className="grid gap-2">
          <p className="text-[11px] tracking-[0.3em] text-brand/80" style={MONO}>
            REALM BREAKER · {firstRun ? "ATHLETE ONBOARDING" : "ATHLETE PROFILE"}
          </p>
          <h1 id="profile-title" className="text-2xl font-semibold tracking-tight">{firstRun ? "填寫個人資料" : "個人資料"}</h1>
          <p className="text-sm leading-6 text-muted-foreground">
            {firstRun ? "可以先填基本資料，讓教練迦勒掌握你的狀態。沒填完也能先離開，之後到「設定」補。" : "可隨時更新，教練會看到最新版本。"}
            {liveMissing.length ? <span className="block text-warning">尚未填寫：{liveMissing.join("、")}</span> : null}
          </p>
        </header>

        <section className="grid gap-4 rounded-2xl border border-white/10 bg-white/[0.03] p-5 backdrop-blur">
          <p className="text-[11px] tracking-[0.25em] text-muted-foreground" style={MONO}>01 · BODY</p>
          <div className="grid grid-cols-3 gap-3">
            <Field id="pf-height" label="身高" unit="cm" step="0.5" value={draft.heightCm} onChange={set("heightCm")} />
            <Field id="pf-bw" label="體重" unit="kg" step="0.1" value={draft.bodyweightKg} onChange={set("bodyweightKg")} />
            <Field id="pf-years" label="訓練年限" unit="年" step="0.5" value={draft.trainingYears} onChange={set("trainingYears")} />
          </div>
        </section>

        <section className="grid gap-4 rounded-2xl border border-white/10 bg-white/[0.03] p-5 backdrop-blur">
          <p className="text-[11px] tracking-[0.25em] text-muted-foreground" style={MONO}>02 · SBD 最高／做組穩態（kg）</p>
          <div className="grid gap-4">
            {LIFTS.map(({ key, label, en }) => (
              <div key={key} className="grid gap-2">
                <p className="flex items-baseline gap-2 text-sm font-medium">{label}
                  <span className="text-[10px] tracking-[0.2em] text-muted-foreground" style={MONO}>{en}</span></p>
                <div className="grid grid-cols-3 gap-3">
                  <Field id={`pf-${key}-pr`} label={`${label} PR`} unit="kg" value={draft[`${key}.prKg`]} onChange={set(`${key}.prKg`)} />
                  <Field id={`pf-${key}-3`} label={`${label} 3次組`} unit="kg" value={draft[`${key}.set3Kg`]} onChange={set(`${key}.set3Kg`)} />
                  <Field id={`pf-${key}-5`} label={`${label} 5次組`} unit="kg" value={draft[`${key}.set5Kg`]} onChange={set(`${key}.set5Kg`)} />
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="grid gap-4 rounded-2xl border border-white/10 bg-white/[0.03] p-5 backdrop-blur">
          <p className="text-[11px] tracking-[0.25em] text-muted-foreground" style={MONO}>03 · LIFESTYLE &amp; HISTORY</p>
          <div className="grid gap-2">
            <span className="text-xs text-muted-foreground">工作類型</span>
            <div className="flex flex-wrap gap-2">
              {WORK_TYPES.map((w) => {
                const on = w === "其他" ? isOtherWork(draft.workType) : draft.workType === w;
                return (
                  <button key={w} type="button" aria-pressed={on}
                    onClick={() => set("workType")(w === "其他" ? (isOtherWork(draft.workType) && draft.workType ? draft.workType : "其他：") : w)}
                    className={`h-9 rounded-full border px-4 text-sm transition ${on ? "border-brand/70 bg-brand/15 text-brand-soft" : "border-white/10 bg-white/[0.03] text-muted-foreground hover:text-foreground"}`}>
                    {w}
                  </button>
                );
              })}
            </div>
            {isOtherWork(draft.workType) ? (
              <input value={draft.workType} onChange={(e) => set("workType")(e.target.value)} maxLength={100}
                placeholder="其他：例如 外送、工程師＋假日搬貨" className={inputCls} aria-label="工作類型（其他）" />
            ) : null}
          </div>
          <label className="grid gap-1.5">
            <span className="text-xs text-muted-foreground">訓練史</span>
            <textarea rows={4} value={draft.trainingHistory} onChange={(e) => set("trainingHistory")(e.target.value)}
              placeholder="例如：健力 2 年、曾參加比賽、過去課表類型…" className={`${inputCls} h-auto py-2.5 leading-6`} />
          </label>
          <label className="grid gap-1.5">
            <span className="text-xs text-muted-foreground">傷病史</span>
            <textarea rows={3} value={draft.injuryHistory} onChange={(e) => set("injuryHistory")(e.target.value)}
              placeholder="例如：右膝半月板（2024）、下背偶發痠痛；無則填「無」" className={`${inputCls} h-auto py-2.5 leading-6`} />
          </label>
        </section>

        {error ? <p role="alert" className="text-sm text-rose-400">{error}</p> : null}

        <div className="fixed inset-x-0 bottom-0 border-t border-white/10 bg-background/90 px-5 py-4 backdrop-blur">
          <div className="mx-auto flex max-w-2xl items-center justify-end gap-3">
            {onClose ? <button type="button" onClick={onClose} className="h-11 rounded-lg px-4 text-sm text-muted-foreground hover:text-foreground">關閉</button> : null}
            {onLater && !onClose ? <button type="button" onClick={onLater} className="h-11 rounded-lg px-4 text-sm text-muted-foreground hover:text-foreground">稍後</button> : null}
            <button type="submit" disabled={busy}
              className="h-11 rounded-lg bg-white px-6 text-sm font-semibold text-black transition hover:bg-white/85 disabled:opacity-60">
              {busy ? "儲存中…" : "儲存資料"}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
