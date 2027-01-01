"use client";

import { useState } from "react";
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CyclePicker } from "@/components/imported-history";
import { Card, Skeleton } from "@/components/shell";
import { api, useRemote } from "@/lib/client";
import type { CycleSheet, SheetItem } from "@/lib/cycle-sheet";
import type { Lift } from "@/lib/analytics";

const LIFTS: Lift[] = ["squat", "bench", "deadlift"];
const COLORS: Record<Lift, string> = { squat: "#c8102e", bench: "var(--color-chart-blue)", deadlift: "#1f8a4c" };
const kg = (n: number) => String(Math.round(n * 100) / 100);

/** 週期總表：週為欄、動作為列。這一頁只讀，要修改請到「排課」。 */
export function CycleSheetView({ studentId }: { studentId: string }) {
  const [pick, setPick] = useState<string | null>(null);
  const q = pick ? `&cycleId=${encodeURIComponent(pick)}` : "";
  const { data, error } = useRemote(() => api<CycleSheet>(`/api/coach/cycle-sheet?studentId=${studentId}${q}`), `sheet|${studentId}|${pick ?? ""}`);
  const [day, setDay] = useState(0);
  const [week, setWeek] = useState<number | null>(null);
  const [mode, setMode] = useState<"kg" | "pct">("kg");
  if (!data) return (error ? <Card className="text-sm text-muted">{error}</Card> : <Skeleton rows={1} />);

  const { cycle, weeks, rows } = data;
  const current = cycle?.currentWeek ?? weeks.find((w) => w.days.length > 0)?.weekNo ?? 1;
  const sel = week ?? current;
  const selWeek = weeks[sel - 1];
  const dayIdx = Math.min(day, Math.max(0, rows.length - 1));
  const row = rows[dayIdx];

  const trend = weeks.map((w) => ({
    label: `W${w.weekNo}`,
    squat: w.summary.lifts.squat.topKg, bench: w.summary.lifts.bench.topKg, deadlift: w.summary.lifts.deadlift.topKg,
    accTonnage: w.summary.accessory.actualTonnage, accSets: w.summary.accessory.sets, accReps: w.summary.accessory.reps,
  }));
  // 相對第 1 個有數字的那週的 %，讓三項（重量差很多）可以放在一起比推進幅度
  const base = Object.fromEntries(LIFTS.map((l) => [l, trend.find((t) => t[l] !== null)?.[l] ?? null])) as Record<Lift, number | null>;
  const lineData = trend.map((t) => ({
    label: t.label,
    ...Object.fromEntries(LIFTS.map((l) => {
      const v = t[l], b = base[l];
      return [l, v === null ? null : mode === "kg" ? v : b ? Math.round((v / b - 1) * 1000) / 10 : null];
    })),
  }));

  if (rows.length === 0) {
    return <Card className="text-sm text-muted">這位學員還沒有排任何課。到「排課」頁排好第 1 週後，這裡會顯示整個週期。</Card>;
  }

  return (
    <div className="space-y-4">
      <CyclePicker cycles={data.cycles ?? []} value={cycle?.id ?? null} onChange={(id) => { setPick(id); setWeek(null); setDay(0); }} />
      <Card>
        <p className="text-xs text-muted">{cycle ? "訓練週期" : "最近 8 週（尚未設定週期）"}</p>
        <h2 className="text-lg font-bold">{cycle?.name ?? "課表總表"}</h2>
        {cycle && <p className="text-sm text-muted">共 {cycle.weeks} 週{cycle.currentWeek ? `　目前第 ${cycle.currentWeek} 週` : ""}</p>}
      </Card>

      <Card>
        <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-2">
          {rows.map((r, i) => (
            <button key={i} onClick={() => setDay(i)}
              className={`shrink-0 rounded-full border px-3 py-1 text-sm ${i === dayIdx ? "border-brand bg-brand text-white" : "border-line bg-white"}`}>
              第 {i + 1} 天 {r.title}
            </button>
          ))}
        </div>

        <div className="overflow-x-auto rounded-lg border border-line">
          <table className="border-collapse text-xs">
            <thead>
              <tr>
                <th className="sticky left-0 z-10 bg-sub px-2 py-2 text-left font-semibold text-muted">動作</th>
                {weeks.map((w) => (
                  <th key={w.weekNo} onClick={() => setWeek(w.weekNo)}
                    className={`cursor-pointer whitespace-nowrap border-l border-line px-2 py-2 font-semibold ${w.weekNo === cycle?.currentWeek ? "bg-brand-soft text-brand" : "bg-sub text-muted"}`}>
                    W{w.weekNo}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {row.exercises.map((ex) => (
                <tr key={ex.name}>
                  <td className={`sticky left-0 z-10 whitespace-nowrap border-t border-line bg-white px-2 py-2 font-semibold ${ex.isMain ? "text-brand" : ""}`}>
                    {ex.name}{ex.isMain && <span className="ml-1 text-[10px] font-normal text-muted">主</span>}
                  </td>
                  {weeks.map((w, wi) => {
                    const item = w.days[dayIdx]?.items.find((i) => i.exercise === ex.name);
                    const prev = wi > 0 ? weeks[wi - 1].days[dayIdx]?.items.find((i) => i.exercise === ex.name) : undefined;
                    return <Cell key={w.weekNo} item={item} prev={prev} current={w.weekNo === cycle?.currentWeek} main={ex.isMain} />;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-[11px] text-muted">格子：重量區間 kg／組×次 與強度（@RPE、RIR 或 MRS）。輔助項沒有重量區間。▲▼ 是和上一週的區間中點相比，＋組／－組是組數變化。點週次可以看右下方對比。要修改請到「排課」。</p>
      </Card>

      <Card>
        <h2 className="font-bold">蹲／臥／硬 對比</h2>
        <p className="text-xs text-muted">W{sel} 排定的數字（點上面的週次切換）。計畫噸位 = 區間中點 ×（Top set 按 Top 次數＋回拉% 計）（估計值）；實際噸位 = 學員記錄的重量 × 次數。</p>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="text-left text-muted"><tr><th className="py-1">項目</th><th>區間中點 kg</th><th>組數</th><th>計畫噸位</th><th>實際噸位</th></tr></thead>
            <tbody>
              {LIFTS.map((l) => {
                const s = selWeek.summary.lifts[l];
                return (
                  <tr key={l} className="border-t border-line">
                    <td className="py-1.5 font-semibold" style={{ color: COLORS[l] }}>{data.liftLabels[l]}</td>
                    <td>{s.topKg === null ? "－" : kg(s.topKg)}</td><td>{s.sets || "－"}</td><td>{s.tonnage ? s.tonnage.toLocaleString() : "－"}</td><td>{s.actualTonnage ? s.actualTonnage.toLocaleString() : "－"}</td>
                  </tr>
                );
              })}
              <tr className="border-t border-line text-muted">
                <td className="py-1.5">輔助</td><td>－</td><td>{selWeek.summary.accessory.sets || "－"}</td>
                <td>－</td><td>{selWeek.summary.accessory.actualTonnage ? selWeek.summary.accessory.actualTonnage.toLocaleString() : "－"}</td>
              </tr>
              <tr className="border-t border-line font-semibold">
                <td className="py-1.5">主項噸位</td><td>－</td><td>－</td><td>{(selWeek.summary.lifts.squat.tonnage + selWeek.summary.lifts.bench.tonnage + selWeek.summary.lifts.deadlift.tonnage).toLocaleString()}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="mt-4 flex items-center justify-between">
          <h3 className="text-sm font-semibold">重量區間中點走勢（整個週期）</h3>
          <div className="flex rounded-lg border border-line text-xs">
            {([["kg", "kg"], ["pct", "相對 W1 %"]] as const).map(([k, l]) => (
              <button key={k} onClick={() => setMode(k)} className={`px-2.5 py-1 ${mode === k ? "bg-brand font-semibold text-white" : "text-muted"} ${k === "kg" ? "rounded-l-lg" : "rounded-r-lg"}`}>{l}</button>
            ))}
          </div>
        </div>
        <div className="mt-2 h-52">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={lineData} margin={{ left: -14, right: 8, top: 6 }}>
              <CartesianGrid stroke="var(--color-line)" strokeDasharray="3 3" />
              <XAxis dataKey="label" fontSize={11} />
              <YAxis fontSize={11} domain={["auto", "auto"]} />
              <Tooltip />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              {LIFTS.map((l) => <Line key={l} dataKey={l} name={data.liftLabels[l]} stroke={COLORS[l]} strokeWidth={2} connectNulls dot={{ r: 3 }} isAnimationActive={false} />)}
            </LineChart>
          </ResponsiveContainer>
        </div>
      </Card>

      <Card>
        <h2 className="font-bold">輔助項整體容量趨勢</h2>
        <p className="text-xs text-muted">輔助項不設重量，所以用學員每週實際記錄的噸位（重量 × 次數，正式組）。下方是每週排定的輔助總組數與總次數。</p>
        <div className="mt-2 h-48">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={trend} margin={{ left: -10, right: 8, top: 6 }}>
              <CartesianGrid stroke="var(--color-line)" strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="label" fontSize={11} />
              <YAxis fontSize={11} />
              <Tooltip />
              <Bar dataKey="accTonnage" name="輔助實際噸位 kg" fill="#c8102e" radius={[3, 3, 0, 0]} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <p className="mt-1 text-[11px] text-muted">排定總組數×次數：{trend.map((t) => `${t.label} ${t.accSets}組/${t.accReps}下`).join("　")}</p>
      </Card>
    </div>
  );
}

function Cell({ item, prev, current, main }: { item?: SheetItem; prev?: SheetItem; current: boolean; main: boolean }) {
  const base = `whitespace-nowrap border-l border-t border-line px-2 py-1.5 text-center ${current ? "bg-brand-soft/50" : ""}`;
  if (!item) return <td className={`${base} text-muted`}>－</td>;
  let mark = "";
  if (prev) {
    if (item.plannedKg > prev.plannedKg) mark = "▲";
    else if (item.plannedKg < prev.plannedKg) mark = "▼";
    else if (item.sets > prev.sets) mark = "＋組";
    else if (item.sets < prev.sets) mark = "－組";
  }
  const markColor = mark === "▼" || mark === "－組" ? "text-brand" : "text-ok";
  return (
    <td className={base}>
      {item.loadMaxKg > 0 && <b className={main ? "text-brand" : ""}>{item.loadMinKg === item.loadMaxKg ? kg(item.loadMaxKg) : `${kg(item.loadMinKg)} 至 ${kg(item.loadMaxKg)}`}</b>}
      <div className="text-muted">{item.sets}×{item.reps} {item.effort === "rir" ? `RIR ${item.targetRir ?? ""}` : item.effort === "mrs" ? "MRS" : `@${item.targetRpe}`}</div>
      {mark && <div className={`text-[10px] font-semibold ${markColor}`}>{mark}</div>}
    </td>
  );
}
