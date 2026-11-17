"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api-client";
import type { MainLift } from "@/lib/domain";
import type { StudentRpeSystem } from "@/lib/rpe-calibration";
import {
  FEEL_LEVELS,
  RIR_LABEL,
  RPE_LIFT_LABEL,
  SPEED_KEYS,
  SPEED_LABEL,
  applySuggestion,
  type CalibrationSuggestion,
  type LiftRpeProfile,
  type RpeVerdict,
} from "@/lib/rpe-profile";

const VERDICT_LABEL: Record<RpeVerdict, string> = {
  aligned: "一致",
  rir_only: "只有次數偏差",
  speed_off: "速度不一致",
  both_off: "體感需重校",
};

const SPEED_OPTIONS = Array.from({ length: 11 }, (_, i) => 5 + i * 0.5);

/** 教練端：這位學員的個人 RPE 量表（蹲／推／拉各一份）與校正建議。 */
export function RpeProfilePanel({ studentId }: { studentId: string }) {
  const [data, setData] = useState<StudentRpeSystem | null>(null);
  const [lift, setLift] = useState<MainLift>("squat");
  const [draft, setDraft] = useState<LiftRpeProfile | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    api<StudentRpeSystem>(`/api/coach/rpe-profile?studentId=${encodeURIComponent(studentId)}`)
      .then((payload) => {
        if (active) setData(payload);
      })
      .catch((caught) => {
        if (active) setError(caught instanceof Error ? caught.message : "讀取失敗");
      });
    return () => {
      active = false;
    };
  }, [studentId]);

  const entry = data?.lifts.find((item) => item.profile.lift === lift) ?? null;
  const profile = draft ?? entry?.profile ?? null;

  async function save(next: LiftRpeProfile | null, message: string) {
    setBusy(true);
    setError(null);
    try {
      const payload = await api<StudentRpeSystem>("/api/coach/rpe-profile", {
        method: "PUT",
        body: JSON.stringify(next ? { studentId, lift, profile: next } : { studentId, lift, reset: true }),
      });
      setData(payload);
      setDraft(null);
      setNote(message);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "儲存失敗");
    } finally {
      setBusy(false);
    }
  }

  function edit(update: (current: LiftRpeProfile) => LiftRpeProfile) {
    if (!profile) return;
    setNote(null);
    setDraft(update(profile));
  }

  if (error && !data) return <p className="text-sm text-destructive" role="alert">{error}</p>;
  if (!data || !entry || !profile) return <p className="text-sm text-muted-foreground">正在讀取個人 RPE 量表…</p>;

  const { calibration } = entry;
  return (
    <section aria-label="個人 RPE 量表" className="glass-card grid gap-4 px-4 py-4">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-[15px] font-semibold">個人 RPE 量表</h2>
        <button type="button" className="text-[13px] text-brand" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
          {open ? "收起" : "展開"}
        </button>
      </div>
      <p className="text-[12px] leading-5 text-muted-foreground">
        判斷順序：個人體感 ＞ 客觀速度 ＞ 剩餘次數。最終 RPE 永遠是學生的體感；速度、次數只用來檢查，對照表依這位學生、這個動作校正。
      </p>

      <div role="tablist" className="grid grid-cols-3 gap-1.5">
        {data.lifts.map((item) => {
          const issues = item.calibration.verdicts.speed_off + item.calibration.verdicts.both_off;
          return (
            <button
              key={item.profile.lift}
              type="button"
              role="tab"
              aria-selected={lift === item.profile.lift}
              onClick={() => {
                setLift(item.profile.lift);
                setDraft(null);
                setNote(null);
              }}
              className={`h-10 rounded-lg border text-[14px] ${lift === item.profile.lift ? "border-brand bg-brand/10" : "border-border"}`}
            >
              {RPE_LIFT_LABEL[item.profile.lift]}
              {item.calibration.suggestions.length ? <span className="ml-1 text-[11px] text-brand">建議 {item.calibration.suggestions.length}</span> : null}
              {issues ? <span className="ml-1 text-[11px] text-destructive">!{issues}</span> : null}
            </button>
          );
        })}
      </div>

      <div className="grid gap-1 text-[13px]">
        <p>
          已確認 {calibration.samples} 組頂組
          {calibration.samples
            ? `：${(Object.keys(VERDICT_LABEL) as RpeVerdict[])
                .filter((key) => calibration.verdicts[key])
                .map((key) => `${VERDICT_LABEL[key]} ${calibration.verdicts[key]}`)
                .join("、")}`
            : "，學生在頂組做速度／次數確認後就會開始累積"}
        </p>
        {calibration.rirBias != null ? (
          <p className="text-muted-foreground">
            次數估計偏差：平均 {calibration.rirBias > 0 ? "+" : ""}
            {calibration.rirBias}（正數＝習慣把剩餘次數講多）
          </p>
        ) : null}
        <p className="text-muted-foreground">{profile.updatedAt ? `上次校正 ${profile.updatedAt.slice(0, 10)}` : "目前用預設量表"}</p>
      </div>

      {calibration.suggestions.length ? (
        <ul className="grid gap-2">
          {calibration.suggestions.map((suggestion) => (
            <SuggestionRow
              key={`${suggestion.field}-${suggestion.key ?? ""}`}
              suggestion={suggestion}
              busy={busy}
              onApply={() => void save(applySuggestion(entry.profile, suggestion), "已套用建議")}
            />
          ))}
        </ul>
      ) : null}

      {open ? (
        <div className="grid gap-4">
          <fieldset className="grid gap-2">
            <legend className="text-[14px] font-medium">疲勞百分比量表（{RPE_LIFT_LABEL[lift]}：次數 × RPE → %1RM）</legend>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[360px] text-center text-[13px] tabular-nums">
                <thead>
                  <tr className="text-muted-foreground">
                    <th className="py-1 text-left font-normal">次數＼RPE</th>
                    {entry.chart[0].cells.map((cell) => (
                      <th key={cell.rpe} className="py-1 font-normal">{cell.rpe}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {entry.chart.map((row) => (
                    <tr key={row.reps} className="border-t border-border">
                      <td className="py-1 text-left">{row.reps}</td>
                      {row.cells.map((cell) => (
                        <td key={cell.rpe} className="py-1">
                          {cell.pct}%
                          {entry.anchor ? <span className="block text-[11px] text-muted-foreground">{Math.round(((entry.anchor.kg * cell.pct) / 100) / 1.25) * 1.25} kg</span> : null}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-[11px] text-muted-foreground">
              {entry.anchor
                ? `以 ${entry.anchor.kg} kg 為 1RM（${entry.anchor.source}）。${entry.chartFit.medianGapPts != null ? `正式組 ${entry.chartFit.n} 組平均比表上${entry.chartFit.medianGapPts >= 0 ? "高" : "低"} ${Math.abs(entry.chartFit.medianGapPts)} 個百分點。` : ""}`
                : "還沒有 1RM 錨點（測試／比賽成績或學員自填 PR），所以只顯示 %，不換算 kg，也不會給百分比建議。"}
            </p>
            <label className="flex items-center justify-between gap-2 text-[13px]">
              <span>個人修正（百分點，正數＝同樣次數與 RPE 能用更高 %）</span>
              <select
                value={profile.chartOffset}
                onChange={(event) => edit((current) => ({ ...current, chartOffset: Number(event.target.value) }))}
                className="h-9 rounded-lg border border-border bg-transparent px-2 text-[14px]"
              >
                {Array.from({ length: 41 }, (_, i) => -10 + i * 0.5).map((value) => (
                  <option key={value} value={value}>{value > 0 ? `+${value}` : value}</option>
                ))}
              </select>
            </label>
          </fieldset>

          <fieldset className="grid gap-2">
            <legend className="text-[14px] font-medium">1. 個人體感錨點（學生選 RPE 時看到這幾句）</legend>
            {[...FEEL_LEVELS].reverse().map((level) => (
              <label key={level} className="grid grid-cols-[2.5rem_1fr] items-start gap-2 text-[13px]">
                <span className="pt-2 tabular-nums">RPE {level}</span>
                <textarea
                  value={profile.feelAnchors[level]}
                  maxLength={120}
                  onChange={(event) => edit((current) => ({ ...current, feelAnchors: { ...current.feelAnchors, [level]: event.target.value } }))}
                  className="min-h-12 rounded-lg border border-border bg-transparent px-2 py-1.5 text-[14px]"
                />
              </label>
            ))}
          </fieldset>

          <fieldset className="grid gap-2">
            <legend className="text-[14px] font-medium">2. 速度對照（這個人這一項，看起來這樣是 RPE 幾）</legend>
            {SPEED_KEYS.map((key) => (
              <label key={key} className="flex items-center justify-between gap-2 text-[13px]">
                <span>
                  {SPEED_LABEL[key].short}
                  <span className="ml-1.5 text-muted-foreground">{SPEED_LABEL[key].long}</span>
                  {calibration.speedFeel[key] ? (
                    <span className="ml-1.5 text-[11px] text-muted-foreground">
                      （實際體感中位數 {calibration.speedFeel[key]!.median}，{calibration.speedFeel[key]!.n} 組）
                    </span>
                  ) : null}
                </span>
                <select
                  value={profile.speedMap[key]}
                  onChange={(event) => edit((current) => ({ ...current, speedMap: { ...current.speedMap, [key]: Number(event.target.value) } }))}
                  className="h-9 rounded-lg border border-border bg-transparent px-2 text-[14px]"
                >
                  {SPEED_OPTIONS.map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </select>
              </label>
            ))}
            <div className="grid grid-cols-2 gap-2 text-[13px]">
              <VelocityField
                key={`${lift}-${entry.profile.updatedAt}-8`}
                label="VBT：RPE 8 的速度"
                value={profile.velocity.at8}
                onChange={(value) => edit((current) => ({ ...current, velocity: { ...current.velocity, at8: value } }))}
              />
              <VelocityField
                key={`${lift}-${entry.profile.updatedAt}-10`}
                label="VBT：RPE 10 的速度"
                value={profile.velocity.at10}
                onChange={(value) => edit((current) => ({ ...current, velocity: { ...current.velocity, at10: value } }))}
              />
            </div>
            <p className="text-[11px] text-muted-foreground">兩個都填才會啟用；學生在頂組可填實測平均速度，實測優先於速度描述。</p>
          </fieldset>

          <fieldset className="grid gap-2">
            <legend className="text-[14px] font-medium">3. 剩餘次數修正（可信度最低）</legend>
            <label className="flex items-center justify-between gap-2 text-[13px]">
              <span>
                修正值（{RIR_LABEL["1"]} 會被當成 RPE {Math.min(10, Math.max(5, 9 + profile.rirOffset))}）
              </span>
              <select
                value={profile.rirOffset}
                onChange={(event) => edit((current) => ({ ...current, rirOffset: Number(event.target.value) }))}
                className="h-9 rounded-lg border border-border bg-transparent px-2 text-[14px]"
              >
                {[-2, -1.5, -1, -0.5, 0, 0.5, 1, 1.5, 2].map((value) => (
                  <option key={value} value={value}>
                    {value > 0 ? `+${value}` : value}
                  </option>
                ))}
              </select>
            </label>
          </fieldset>

          <fieldset className="grid gap-2">
            <legend className="text-[14px] font-medium">容許差距（差多少才算不一致）</legend>
            {(["speed", "rir"] as const).map((key) => (
              <label key={key} className="flex items-center justify-between gap-2 text-[13px]">
                <span>{key === "speed" ? "速度" : "次數（不能小於速度）"}</span>
                <select
                  value={profile.tolerance[key]}
                  onChange={(event) => edit((current) => ({ ...current, tolerance: { ...current.tolerance, [key]: Number(event.target.value) } }))}
                  className="h-9 rounded-lg border border-border bg-transparent px-2 text-[14px]"
                >
                  {[0.5, 1, 1.5, 2, 2.5, 3].map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </fieldset>

          <label className="grid gap-1 text-[13px]">
            教練備註
            <textarea
              value={profile.coachNote}
              maxLength={300}
              placeholder="例：離地慢是常態，看鎖定段的速度"
              onChange={(event) => edit((current) => ({ ...current, coachNote: event.target.value }))}
              className="min-h-12 rounded-lg border border-border bg-transparent px-2 py-1.5 text-[14px]"
            />
          </label>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={busy || !draft}
              onClick={() => draft && void save(draft, `已儲存${RPE_LIFT_LABEL[lift]}量表`)}
              className="h-11 rounded-xl bg-brand text-[15px] font-semibold text-black disabled:opacity-40"
            >
              儲存{RPE_LIFT_LABEL[lift]}量表
            </button>
            <button
              type="button"
              disabled={busy || !entry.profile.updatedAt}
              onClick={() => void save(null, "已改回預設")}
              className="h-11 rounded-xl border border-border text-[15px] disabled:opacity-40"
            >
              改回預設
            </button>
          </div>
        </div>
      ) : null}

      {entry.recent.length ? (
        <details className="text-[13px]">
          <summary className="cursor-pointer text-muted-foreground">最近 {entry.recent.length} 組頂組確認</summary>
          <ul className="mt-2 grid gap-1">
            {entry.recent.map((sample, index) => (
              <li key={`${sample.date}-${index}`} className="tabular-nums">
                {sample.date.slice(5)} · 體感 {sample.feel} · {SPEED_LABEL[sample.speed].short}
                {sample.velocityMs != null ? ` ${sample.velocityMs} m/s` : ""} · RIR {sample.rir}
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      {note ? <p className="text-[13px] text-success">{note}</p> : null}
      {error ? <p className="text-[13px] text-destructive" role="alert">{error}</p> : null}
    </section>
  );
}

function SuggestionRow({ suggestion, busy, onApply }: { suggestion: CalibrationSuggestion; busy: boolean; onApply: () => void }) {
  const what =
    suggestion.field === "speedMap" && suggestion.key
      ? `速度「${SPEED_LABEL[suggestion.key].short}」`
      : suggestion.field === "chartOffset"
        ? "百分比修正（百分點）"
      : suggestion.field === "rirOffset"
        ? "次數修正"
        : "VBT 速度（RPE 8 / 10）";
  return (
    <li className="flex items-start justify-between gap-3 rounded-lg bg-brand/10 px-3 py-2">
      <div className="grid gap-0.5 text-[13px]">
        <p className="font-medium">
          {what}：{suggestion.current} → {suggestion.suggested}
        </p>
        <p className="text-[12px] text-muted-foreground">{suggestion.reason}</p>
      </div>
      <button type="button" disabled={busy} onClick={onApply} className="h-9 shrink-0 rounded-lg border border-brand px-3 text-[13px] text-brand">
        套用
      </button>
    </li>
  );
}

function VelocityField({ label, value, onChange }: { label: string; value: number | null; onChange: (value: number | null) => void }) {
  const [text, setText] = useState(value == null ? "" : String(value));
  return (
    <label className="grid gap-1">
      <span className="text-muted-foreground">{label}（m/s）</span>
      <input
        inputMode="decimal"
        value={text}
        placeholder="未設定"
        onChange={(event) => {
          setText(event.target.value);
          const parsed = Number(event.target.value);
          onChange(event.target.value.trim() && Number.isFinite(parsed) ? parsed : null);
        }}
        className="h-9 rounded-lg border border-border bg-transparent px-2 text-[14px]"
      />
    </label>
  );
}
