"use client";

import { useState } from "react";
import { Card, Skeleton, inputCls } from "@/components/shell";
import { api, useRemote } from "@/lib/client";
import { LVL_LABEL, STAGES, type Assessment, type RecoveryInputs, type Stage } from "@/lib/recovery-assessment";

interface Payload { inputs: RecoveryInputs | null; updatedAt: string | null; result: Assessment | null }

const EMPTY: RecoveryInputs = { boneVsHeight: "mid", strengthBase: "mid", testosterone: "mid", naturalWeight: "mid", aerobic: "ok", stage: 2, mental: "mid", technique: "mid", volumeBase: "mid", squatBaseKg: null, note: "" };

function Seg<T extends string | number>({ label, hint, value, options, onChange }: { label: string; hint?: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="space-y-1">
      <div className="text-xs font-semibold">{label}{hint && <span className="ml-1 font-normal text-muted">{hint}</span>}</div>
      <div className="flex gap-1.5">
        {options.map(([v, t]) => (
          <button key={String(v)} type="button" onClick={() => onChange(v)}
            className={`flex-1 rounded-lg border px-2 py-2 text-xs font-semibold ${value === v ? "border-brand bg-brand text-white" : "border-line bg-card text-muted"}`}>{t}</button>
        ))}
      </div>
    </div>
  );
}

const L3: [("low" | "mid" | "high"), string][] = [["low", "低"], ["mid", "中"], ["high", "高"]];

/** 恢復力四元素評估：教練填條件，系統給「建議」（不會改課表）。 */
export function RecoveryAssessmentCard({ studentId }: { studentId: string }) {
  const { data, reload } = useRemote(() => api<Payload>(`/api/recovery-assessment?studentId=${studentId}`), `ra4|${studentId}`);
  const [draft, setDraft] = useState<RecoveryInputs | null>(null);
  const [msg, setMsg] = useState("");
  const [guide, setGuide] = useState(false);
  if (!data) return <Card><Skeleton rows={4} /></Card>;
  const v = draft ?? data.inputs ?? EMPTY;
  const set = <K extends keyof RecoveryInputs>(k: K, x: RecoveryInputs[K]) => { setDraft({ ...v, [k]: x }); setMsg(""); };
  async function save() {
    try {
      await api(`/api/recovery-assessment?studentId=${studentId}`, { method: "PUT", body: v });
      setDraft(null); setMsg("已儲存"); reload();
    } catch (e) { setMsg(e instanceof Error ? e.message : "儲存失敗"); }
  }
  const r = draft ? null : data.result;
  return (
    <Card>
      <h2 className="font-bold">恢復力四元素評估</h2>
      <p className="mb-3 text-xs text-muted">只從「練」的角度看（飲食、睡眠不算）。這裡只給建議，不會自動改課表，由教練決定。年齡、體重、訓練年份取自「基本資料」。</p>

      <section className="space-y-2">
        <h3 className="text-sm font-bold">一、單位增益尺度 <span className="text-xs font-normal text-muted">決定每次加重的跨度</span></h3>
        <Seg label="相對身高骨量" hint="高＝身高矮、骨架大" value={v.boneVsHeight} options={L3} onChange={(x) => set("boneVsHeight", x)} />
        <Seg label="基礎力量穩態水平" hint="約 5×5 的能力" value={v.strengthBase} options={L3} onChange={(x) => set("strengthBase", x)} />
        <Seg label="睾酮水平" value={v.testosterone} options={L3} onChange={(x) => set("testosterone", x)} />
      </section>

      <section className="mt-4 space-y-2">
        <h3 className="text-sm font-bold">二、單位恢復速度（深蹲基準） <span className="text-xs font-normal text-muted">決定每週深蹲頻率</span></h3>
        <Seg label="自然體重區間" hint="目前體重在自己這個大週期的位置" value={v.naturalWeight} options={[["low", "較低"], ["mid", "中間"], ["high", "較高"]]} onChange={(x) => set("naturalWeight", x)} />
      </section>

      <section className="mt-4 space-y-2">
        <h3 className="text-sm font-bold">三、浮動微週期恢復上限 <span className="text-xs font-normal text-muted">決定每週量的上限與怎麼貼近</span></h3>
        <Seg label="有氧能力（心臟機能）" value={v.aerobic} options={[["poor", "弱"], ["ok", "普通"], ["good", "好"]]} onChange={(x) => set("aerobic", x)} />
        <label className="block space-y-1"><span className="text-xs font-semibold">力訓水平分階</span>
          <select className={inputCls} value={v.stage} onChange={(e) => set("stage", Number(e.target.value) as Stage)}>
            {(Object.keys(STAGES) as unknown as Stage[]).map((k) => <option key={k} value={k}>{k}. {STAGES[k]}</option>)}
          </select>
        </label>
        <label className="block space-y-1"><span className="text-xs font-semibold">深蹲根基重量（kg，選填）<span className="ml-1 font-normal text-muted">用來判斷年齡窗口</span></span>
          <input inputMode="decimal" className={inputCls} value={v.squatBaseKg ?? ""} placeholder="例：180"
            onChange={(e) => set("squatBaseKg", e.target.value === "" ? null : Number(e.target.value))} />
        </label>
      </section>

      <section className="mt-4 space-y-2">
        <h3 className="text-sm font-bold">四、抗逆性（超級適應） <span className="text-xs font-normal text-muted">訓練經驗取自基本資料</span></h3>
        <Seg label="心理素質（堅忍不拔）" value={v.mental} options={L3} onChange={(x) => set("mental", x)} />
        <Seg label="基礎技術框架穩定度" value={v.technique} options={L3} onChange={(x) => set("technique", x)} />
        <Seg label="本輪大週期訓練量厚度" value={v.volumeBase} options={L3} onChange={(x) => set("volumeBase", x)} />
      </section>

      <label className="mt-3 block space-y-1"><span className="text-xs font-semibold">教練備註（選填）</span>
        <textarea className={inputCls} rows={2} value={v.note} onChange={(e) => set("note", e.target.value)} />
      </label>

      <div className="mt-3 flex items-center gap-3">
        <button onClick={save} disabled={!draft && !!data.inputs} className="rounded-lg bg-brand px-4 py-2 font-bold text-white disabled:opacity-40">{data.inputs ? "儲存" : "儲存並產生建議"}</button>
        {msg && <span className={`text-xs ${msg === "已儲存" ? "text-ok" : "text-warn"}`}>{msg}</span>}
        {data.updatedAt && !draft && <span className="text-xs text-muted">上次更新 {data.updatedAt.slice(0, 10)}</span>}
      </div>

      {r && (
        <div className="mt-4 space-y-3 rounded-xl border border-line bg-bg p-3 text-sm">
          <div className="text-xs font-bold text-muted">建議（供教練參考，不會自動套用）</div>
          {r.missing.length > 0 && <p className="rounded-lg bg-amber-50 p-2 text-xs text-warn">還缺：{r.missing.join("、")}。到「基本資料」補上，建議會更準。</p>}
          <div>
            <div className="font-bold">① 單位增益尺度：{LVL_LABEL[r.gain.level]}（{r.gain.score}／6）</div>
            <ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs text-muted">{r.gain.lines.map((t) => <li key={t}>{t}</li>)}</ul>
          </div>
          <div>
            <div className="font-bold">② 深蹲頻率：參考每週 {r.speed.recommended} 次（可調 {r.speed.min} 至 {r.speed.max}）</div>
            <div className="text-xs text-muted">{[r.speed.weightClass && `體重級 ${r.speed.weightClass}`, r.speed.ageLabel].filter(Boolean).join("　")}</div>
            <ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs text-muted">{r.speed.reasons.map((t) => <li key={t}>{t}</li>)}</ul>
          </div>
          <div>
            <div className="font-bold">③ 恢復上限（逐週貼近，別第一週就練滿）</div>
            {r.ceiling.warnings.map((t) => <p key={t} className="mt-1 rounded-lg bg-amber-50 p-2 text-xs text-warn">⚠ {t}</p>)}
            <ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs text-muted">{r.ceiling.lines.map((t) => <li key={t}>{t}</li>)}</ul>
          </div>
          <div>
            <div className="font-bold">④ 抗逆性：{LVL_LABEL[r.resilience.level]}（{r.resilience.score}／8）</div>
            <ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs text-muted">{r.resilience.lines.map((t) => <li key={t}>{t}</li>)}</ul>
          </div>
          <p className="text-xs text-muted">重要性順序：單位增益尺度 ＞ 單位恢復速度 ＞ 浮動微週期恢復上限 ＞ 抗逆性。</p>
        </div>
      )}

      <button onClick={() => setGuide(!guide)} className="mt-3 text-xs font-semibold text-brand underline">{guide ? "收起完整說明" : "看完整說明與常見錯誤"}</button>
      {guide && <Guide />}
    </Card>
  );
}

function Guide() {
  return (
    <div className="mt-2 space-y-3 rounded-xl border border-line p-3 text-xs leading-relaxed text-muted">
      <section>
        <h4 className="font-bold text-ink">一、單位增益尺度</h4>
        <p>每位訓練者兩次訓練之間能適應的重量跨度。看三個條件：相對身高骨量（身高矮、骨架大，潛能突出）、基礎力量穩態水平（約 5×5 的能力，力量與體格天賦可靠後天鑄造）、睾酮水平。用來決定每次（每週）的加重幅度：排太大計畫會提前崩盤（能推 12 週，6 週就撐不住）；排太小進步只有理想的一半，還沒到潛力峰值就出現適應抵抗。基礎力量提高後，下一輪要重新評估。</p>
      </section>
      <section>
        <h4 className="font-bold text-ink">二、單位恢復速度（深蹲基準）</h4>
        <p>深蹲最能代表全身系統的恢復進度與節奏，是整個計畫的「定海神針」。看體重級（70 以下、70 至 85、85 至 105、105 至 120、120 以上）、自然體重波動區間（較低區間可 +0.5 至 1 次／週，較高區間可 −0.5 至 1 次）、年齡（14 至 20 歲疲勞來得快去得也快可增加頻率；20 至 25 歲側重築基；25 至 32 歲耐受提高，可降 0.5 至 1 次；32 歲以上零基礎可調空間不大）。微週期以 7 至 8 天設定，深蹲頻率只有 1.5、2、2.5、3 次，一般推進期 2 或 3 次。不要因為「能一週四推」就硬排三蹲四推：先定深蹲，再把其他項目放進同一個微週期一起排。</p>
      </section>
      <section>
        <h4 className="font-bold text-ink">三、浮動微週期恢復上限（MRV）</h4>
        <p>每週的最大可恢復容量是浮動的，要逐週貼近：一個中週期四個微週期，量逐週遞增（臥推例：10 → 12 → 14 → 17 組）。MRV 不是越高或越低越好：青少年偏低是良性，暴飲暴食變虛胖而降低是惡性。看年齡、有氧能力、力訓水平分階。有氧只做低強度「鍛鍊」不做「運動訓練」，每週消耗盡量不超過約 1,500 大卡。年齡窗口：27 歲以前沒築起深蹲基礎、根基仍低於 200 公斤者，不適用長週期，改用短週期開發力量基礎。</p>
        <ul className="mt-1 list-disc space-y-0.5 pl-5">
          {Object.entries(STAGES).map(([k, t]) => <li key={k}>{k}. {t}</li>)}
        </ul>
        <p className="mt-1">處理方式：初階以「最佳適應容量」練基礎力量穩態；進階給力量短週期加擴容；中階前期靠主項擴容；中後期靠二級輔助動作增肌；高級才會出現最高可恢復容量反向降低。</p>
      </section>
      <section>
        <h4 className="font-bold text-ink">四、抗逆性（超級適應）</h4>
        <p>體魄與技術在長期錘煉中，抵抗「適應抵抗」的能力。看心理素質、訓練經驗、基礎技術框架穩定度、本輪大週期訓練量厚度。排課不用意志力強撐，也不用額外加碼；把技術框架與訓練量打厚，就是在提高它。長期進步只和正確的實踐有關。</p>
      </section>
      <section>
        <h4 className="font-bold text-ink">常見錯誤與修正</h4>
        <ul className="list-disc space-y-0.5 pl-5">
          <li>加重跨度排得比實際大 → 依單位增益尺度貼近真實推進能力。</li>
          <li>加重跨度排得太小 → 重新評估三個條件。</li>
          <li>能一週四推就硬排三蹲四推 → 以深蹲定頻率，其他項目放同一個微週期。</li>
          <li>評估出最大量，第一週就練滿 → 四個微週期逐週遞增。</li>
          <li>認為 MRV 越高（或越低）越好 → 先分辨良性或惡性。</li>
          <li>把有氧當成另一份訓練 → 只做低強度，每週不超過約 1,500 大卡。</li>
          <li>靠意志力強撐 → 從技術框架穩定度、訓練量厚度等客觀條件下手。</li>
        </ul>
      </section>
    </div>
  );
}
