"use client";

import { useState } from "react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { CoachStudentDetail, CoachStudentSummary, SetPoint } from "@/lib/coach/dashboard";
import type { Lamp, Signal } from "@/lib/coach/status";
import { api } from "@/lib/api-client";
import { formatKg } from "@/lib/labels";

const LAMP_CLASS: Record<Lamp, string> = {
  red: "bg-destructive",
  yellow: "bg-warning",
  green: "bg-success",
  unknown: "bg-[#6b6b6b]",
};

const LAMP_LABEL: Record<Lamp, string> = {
  red: "紅燈",
  yellow: "黃燈",
  green: "綠燈",
  unknown: "資料不足",
};

const SIGNAL_TEXT: Record<Signal, string> = {
  red: "text-destructive",
  yellow: "text-warning",
  green: "text-muted-foreground",
  skip: "text-muted-foreground",
};

function md(iso: string) {
  const [, month, day] = iso.split("-");
  return `${Number(month)}/${Number(day)}`;
}

function signed(value: number | null): string {
  if (value == null) return "—";
  const text = (Math.round(value * 10) / 10).toFixed(1);
  return value > 0 ? `+${text}` : text;
}

function setText(point: SetPoint | null): string {
  if (!point) return "—";
  return `${formatKg(point.loadKg)}×${point.reps} @${formatKg(point.rpe)}`;
}

function LampDot({ lamp }: { lamp: Lamp }) {
  return (
    <span className="inline-flex items-center gap-2 text-[12px]">
      <span className={`inline-block size-2.5 rounded-full ${LAMP_CLASS[lamp]}`} aria-hidden />
      <span className="sr-only">{LAMP_LABEL[lamp]}</span>
    </span>
  );
}

export function CoachStudentList({
  students,
  onOpen,
}: {
  students: CoachStudentSummary[];
  onOpen: (id: string) => void;
}) {
  if (students.length === 0) {
    return <p className="text-[15px] text-muted-foreground">目前沒有在學學生。</p>;
  }
  return (
    <ul className="grid gap-3">
      {students.map((student) => (
        <li key={student.id}>
          <button
            type="button"
            className="glass-card grid w-full gap-2 px-4 py-3 text-left"
            onClick={() => onOpen(student.id)}
          >
            <span className="flex items-center justify-between gap-3">
              <span className="flex min-w-0 items-center gap-2">
                <LampDot lamp={student.lamp} />
                <span className="truncate text-[15px] font-medium">{student.name}</span>
              </span>
              <span className="rb-num shrink-0 text-[15px]">
                {student.weekPlanned === 0 ? "—" : `${student.weekDone}/${student.weekPlanned}`}
              </span>
            </span>
            {student.reasons.length > 0 ? (
              <span className={`text-[12px] ${student.lamp === "red" ? "text-destructive" : "text-warning"}`}>{student.reasons.join(" · ")}</span>
            ) : null}
            <span className="flex items-baseline justify-between gap-3 text-[12px] text-muted-foreground">
              <span className="rb-num">RPE {signed(student.rpeBias)}</span>
              <span className="rb-num truncate">
                {student.e1rmDelta.map((item) => `${item.label} ${signed(item.deltaKg)}`).join("  ")}
              </span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function Metric({ label, signal, children }: { label: string; signal?: Signal; children: string }) {
  return (
    <div className="rounded-xl bg-[#1c1c20] px-3 py-2">
      <p className={`text-[12px] ${signal ? SIGNAL_TEXT[signal] : "text-muted-foreground"}`}>{label}</p>
      <p className="rb-num mt-1 text-[15px]">{children}</p>
    </div>
  );
}

function Trend({
  title,
  data,
  dataKey,
  baseline,
  unit,
}: {
  title: string;
  data: { date: string; value: number | null }[];
  dataKey?: string;
  baseline: number | null;
  unit: string;
}) {
  const points = data.map((point) => ({ ...point, label: md(point.date) }));
  const hasValue = points.some((point) => point.value != null);
  return (
    <div>
      <p className="text-[12px] text-muted-foreground">{title}</p>
      {hasValue ? (
        <div className="mt-2 h-36">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={points} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
              <CartesianGrid stroke="var(--border)" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 12, fill: "var(--muted-foreground)" }} tickLine={false} axisLine={false} />
              <YAxis tick={{ fontSize: 12, fill: "var(--muted-foreground)" }} tickLine={false} axisLine={false} width={36} />
              <Tooltip formatter={(value) => [`${value ?? "—"} ${unit}`, title]} />
              {baseline != null ? <ReferenceLine y={roundLine(baseline)} stroke="#a1a1aa" strokeDasharray="4 4" /> : null}
              <Line type="monotone" dataKey={dataKey ?? "value"} name={title} stroke="var(--brand)" strokeWidth={2} dot={{ r: 2 }} connectNulls />
            </LineChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <p className="mt-2 text-[12px] text-muted-foreground">這 7 天沒有資料。</p>
      )}
    </div>
  );
}

function ReplyBox({ studentId, initialDays, initialTotal }: { studentId: string; initialDays: CoachStudentDetail["replies"]; initialTotal: number }) {
  const [page, setPage] = useState(0);
  const [total, setTotal] = useState(initialTotal);
  const [days, setDays] = useState(initialDays);
  const [dayId, setDayId] = useState(initialDays[0]?.id ?? "");
  const [text, setText] = useState(initialDays[0]?.coachReply ?? "");
  const [date, setDate] = useState("");
  const [message, setMessage] = useState<string | null>(null);

  function load(nextPage: number, nextDate?: string) {
    const query = new URLSearchParams({ studentId, page: String(nextPage) });
    if (nextDate) query.set("date", nextDate);
    return api<{ total: number; page: number; matched: boolean; days: CoachStudentDetail["replies"] }>(`/api/coach/day-reply?${query}`).then((result) => {
      setTotal(result.total);
      setPage(result.page);
      setDays(result.days);
      const picked = (nextDate && result.days.find((day) => day.date === nextDate)) || result.days[0];
      setDayId(picked?.id ?? "");
      setText(picked?.coachReply ?? "");
      setMessage(nextDate && !result.matched ? "這一天沒有課" : null);
      return result;
    });
  }

  const pages = Math.max(1, Math.ceil(total / 20));
  return (
    <form className="grid gap-2" onSubmit={(event) => {
      event.preventDefault();
      setMessage(null);
      void api("/api/coach/day-reply", { method: "POST", body: JSON.stringify({ dayId, text }) })
        .then(() => setMessage("已回覆"))
        .catch((error: unknown) => setMessage(error instanceof Error ? error.message : "沒有存進去"));
    }}>
      <label className="grid gap-1 text-[12px] text-muted-foreground">
        跳到日期
        <input type="date" value={date} onChange={(event) => { setDate(event.target.value); if (event.target.value) void load(0, event.target.value); }} className="h-11 rounded-lg border border-[#2a2a2f] bg-[#1c1c20] px-3 text-[15px]" />
      </label>
      <label className="grid gap-1 text-[12px] text-muted-foreground">
        回覆哪一天
        <select className="h-11 rounded-lg border border-[#2a2a2f] bg-[#1c1c20] px-3 text-[15px] text-foreground" value={dayId} onChange={(event) => {
          const next = days.find((day) => day.id === event.target.value);
          setDayId(event.target.value);
          setText(next?.coachReply ?? "");
        }}>
          {days.map((day) => <option key={day.id} value={day.id}>{md(day.date)} · D{day.dayNo}</option>)}
        </select>
      </label>
      <div className="flex items-center justify-between text-[12px] text-muted-foreground">
        <button type="button" disabled={page <= 0} onClick={() => void load(page - 1)}>上一頁</button>
        <span>{page + 1} / {pages}</span>
        <button type="button" disabled={page + 1 >= pages} onClick={() => void load(page + 1)}>下一頁</button>
      </div>
      <textarea value={text} onChange={(event) => setText(event.target.value)} className="min-h-16 rounded-lg border border-[#2a2a2f] bg-[#1c1c20] px-3 py-2 text-[15px]" />
      <button type="submit" className="h-11 rounded-xl bg-brand text-[15px] text-black" disabled={!dayId}>送出回覆</button>
      {message ? <p className="text-[12px]">{message}</p> : null}
    </form>
  );
}

function roundLine(value: number) {
  return Math.round(value * 10) / 10;
}

export function CoachStudentDashboard({ detail }: { detail: CoachStudentDetail }) {
  const latest = detail.days[detail.days.length - 1];
  return (
    <div className="grid gap-3">
      <section className={`glass-card grid gap-2 border px-4 py-4 ${detail.reasons.length === 0 ? "border-transparent" : detail.signals.hrv === "red" || detail.signals.sleep === "red" || detail.signals.rpe === "red" || detail.signals.weight === "red" ? "border-destructive" : "border-warning"}`}>
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-[24px] leading-tight font-semibold">本週</h2>
          {detail.sheetUrl ? (
            <a href={detail.sheetUrl} target="_blank" rel="noopener noreferrer" className="text-[12px] text-brand">
              試算表
            </a>
          ) : (
            <span className="text-[12px] text-muted-foreground">尚未連結試算表</span>
          )}
        </div>
        {detail.reasons.length > 0 ? (
          <p className={`text-[12px] ${detail.signals.hrv === "red" || detail.signals.sleep === "red" || detail.signals.rpe === "red" || detail.signals.weight === "red" ? "text-destructive" : "text-warning"}`}>
            {detail.reasons.join(" · ")}
          </p>
        ) : null}
        {detail.progression.length === 0 ? (
          <p className="text-[15px] text-muted-foreground">本週還沒有主項。</p>
        ) : (
          <ul className="grid gap-3">
            {detail.progression.map((row) => (
              <li key={row.lift} className="grid gap-1">
                <p className="text-[15px]">{row.exercise}</p>
                <p className={`rb-num text-[15px] ${row.actual && row.target && row.actual.loadKg > row.target.loadKg ? "text-destructive" : "text-done"}`}>
                  目標 {setText(row.target)} → 實際 {setText(row.actual)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="glass-card grid gap-2 px-4 py-4">
        <h2 className="text-[24px] leading-tight font-semibold">今天狀況</h2>
        {detail.note ? <p className="text-[15px]">{md(detail.note.date)} · {detail.note.text}</p> : <p className="text-[15px] text-muted-foreground">還沒有今天狀況。</p>}
        {detail.mismatches.map((item) => (
          <p key={`${item.date}-${item.exercise}`} className="text-[12px] text-destructive">{md(item.date)} {item.exercise} · {item.message}</p>
        ))}
        <ReplyBox key={detail.studentId} studentId={detail.studentId} initialDays={detail.replies} initialTotal={detail.replyTotal} />
      </section>

      <section className="glass-card grid gap-3 px-4 py-4">
        <h2 className="text-[24px] leading-tight font-semibold">疲勞</h2>
        <div className="grid grid-cols-3 gap-2">
          <Metric label="HRV" signal={detail.signals.hrv}>
            {latest?.hrv == null ? "—" : `${formatKg(latest.hrv)}`}
          </Metric>
          <Metric label="睡眠" signal={detail.signals.sleep}>
            {latest?.sleep == null ? "—" : `${formatKg(latest.sleep)}h`}
          </Metric>
          <Metric label="體重" signal={detail.signals.weight}>
            {latest?.weight == null ? "—" : `${formatKg(latest.weight)}`}
          </Metric>
        </div>
        <Trend title="HRV" data={detail.days.map((day) => ({ date: day.date, value: day.hrv }))} baseline={detail.baseline.hrv} unit="ms" />
        <Trend title="睡眠" data={detail.days.map((day) => ({ date: day.date, value: day.sleep }))} baseline={detail.baseline.sleep} unit="h" />
        <Trend title="體重" data={detail.days.map((day) => ({ date: day.date, value: day.weight }))} baseline={detail.baseline.weight} unit="kg" />
        <Trend title="RPE 偏差" data={detail.days.map((day) => ({ date: day.date, value: day.rpeBias }))} baseline={null} unit="" />
        <div>
          <p className="text-[12px] text-muted-foreground">每週訓練量</p>
          {detail.weeklyVolume.length === 0 ? (
            <p className="mt-2 text-[12px] text-muted-foreground">還沒有訓練量。</p>
          ) : (
            <ul className="mt-2 grid gap-1">
              {detail.weeklyVolume.slice(-8).map((week) => (
                <li key={week.weekStart} className="flex items-baseline justify-between text-[12px]">
                  <span className="text-muted-foreground">{md(week.weekStart)}</span>
                  <span className="rb-num">{week.tonnageKg.toLocaleString("zh-TW")} kg · {week.workingSets} 組</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <section className="glass-card grid gap-3 px-4 py-4">
        <h2 className="text-[24px] leading-tight font-semibold">身體</h2>
        <Trend title="體重趨勢" data={detail.weight.map((point) => ({ date: point.date, value: point.kg }))} baseline={null} unit="kg" />
        {detail.grip.length > 0 ? (
          <Trend title="握力" data={detail.grip.map((point) => ({ date: point.date, value: point.kg }))} baseline={null} unit="kg" />
        ) : null}
        {detail.waist.length > 0 ? (
          <Trend title="腰圍" data={detail.waist.map((point) => ({ date: point.date, value: point.cm }))} baseline={null} unit="cm" />
        ) : null}
      </section>

      <section className="glass-card px-4 py-4">
        <h2 className="text-[24px] leading-tight font-semibold">蹲／推／拉</h2>
        {detail.e1rm.length === 0 ? (
          <p className="mt-2 text-[15px] text-muted-foreground">還沒有足夠紀錄。</p>
        ) : (
          <div className="mt-3 h-56">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={detail.e1rm.map((row) => ({ ...row, label: md(row.weekStart) }))} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid stroke="var(--border)" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 12, fill: "var(--muted-foreground)" }} tickLine={false} axisLine={false} />
                <YAxis tick={{ fontSize: 12, fill: "var(--muted-foreground)" }} tickLine={false} axisLine={false} width={36} />
                <Tooltip formatter={(value, name) => [`${value ?? "—"} kg`, name]} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Line dataKey="squat" name="蹲" stroke="var(--brand)" strokeWidth={2} dot={{ r: 2 }} connectNulls />
                <Line dataKey="bench" name="推" stroke="var(--done)" strokeWidth={2} dot={{ r: 2 }} connectNulls />
                <Line dataKey="deadlift" name="拉" stroke="#52525b" strokeWidth={2} dot={{ r: 2 }} connectNulls />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>
    </div>
  );
}
