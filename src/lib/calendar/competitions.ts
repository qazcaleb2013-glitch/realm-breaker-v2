import type { Competition, Database } from "@/lib/domain";

export const DEFAULT_REMIND = [7, 1, 0];

/** 台灣時間的今天（YYYY-MM-DD）。 */
export function todayTaipei(now = new Date()): string {
  return new Date(now.getTime() + 8 * 3600_000).toISOString().slice(0, 10);
}

export function daysUntil(date: string, today: string): number {
  const a = Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 1, +today.slice(8, 10));
  const b = Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10));
  return Math.round((b - a) / 86_400_000);
}

export function reminderLabel(days: number) {
  return days === 0 ? "比賽當天" : `比賽前 ${days} 天`;
}

/** 依提醒設定，今天到期的提醒天數（剛好 T-n）。 */
export function dueReminder(c: Competition, today: string): number | null {
  const d = daysUntil(c.date, today);
  return (c.remindDaysBefore ?? DEFAULT_REMIND).includes(d) ? d : null;
}

export function view(c: Competition, today: string) {
  const d = daysUntil(c.date, today);
  const due = dueReminder(c, today);
  return {
    ...c,
    remindDaysBefore: c.remindDaysBefore ?? DEFAULT_REMIND,
    daysLeft: d,
    dueToday: due !== null,
    dueLabel: due !== null ? reminderLabel(due) : null,
    acknowledgedToday: due !== null && (c.acknowledged ?? []).includes(due),
  };
}
export type CompetitionView = ReturnType<typeof view>;

export function listFor(db: Database, studentId: string, today = todayTaipei()) {
  return (db.competitions ?? [])
    .filter((c) => c.studentId === studentId)
    .sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? "").localeCompare(b.time ?? ""))
    .map((c) => view(c, today));
}

function str(v: unknown, max: number, label: string, required = false) {
  const s = typeof v === "string" ? v.trim() : "";
  if (required && !s) throw new Error(`請填${label}`);
  if (s.length > max) throw new Error(`${label}請少於 ${max} 字`);
  return s;
}

export function parseCompetition(body: Record<string, unknown>) {
  const name = str(body.name, 100, "比賽名稱", true);
  const date = str(body.date, 10, "日期", true);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) throw new Error("日期格式需為 YYYY-MM-DD");
  const time = str(body.time, 5, "時間");
  if (time && !/^\d{2}:\d{2}$/.test(time)) throw new Error("時間格式需為 HH:MM");
  let remind = DEFAULT_REMIND;
  if (Array.isArray(body.remindDaysBefore)) {
    remind = [...new Set(body.remindDaysBefore.map(Number))]
      .filter((n) => Number.isInteger(n) && n >= 0 && n <= 60)
      .sort((a, b) => b - a);
  }
  return {
    name,
    date,
    time: time || undefined,
    location: str(body.location, 200, "地點") || undefined,
    notes: str(body.notes, 1000, "備註") || undefined,
    remindDaysBefore: remind,
  };
}

/** 今日到期提醒：學生個別 + 教練彙總。 */
export function dueReport(db: Database, today = todayTaipei(), studentId?: string) {
  const name = (id: string) => db.students.find((s) => s.id === id)?.name ?? id;
  const items = (db.competitions ?? [])
    .filter((c) => !studentId || c.studentId === studentId)
    .map((c) => view(c, today))
    .filter((c) => c.dueToday)
    .map((c) => ({
      competitionId: c.id,
      studentId: c.studentId,
      studentName: name(c.studentId),
      studentEmail: db.users.find((u) => u.studentId === c.studentId)?.email ?? null,
      name: c.name,
      date: c.date,
      time: c.time ?? null,
      location: c.location ?? null,
      daysLeft: c.daysLeft,
      label: c.dueLabel,
      acknowledgedByStudent: c.acknowledgedToday,
      message: `${name(c.studentId)}：「${c.name}」${c.daysLeft === 0 ? "就是今天" : `還有 ${c.daysLeft} 天`}（${c.date}${c.time ? " " + c.time : ""}${c.location ? " · " + c.location : ""}）`,
    }));
  const coachEmails = db.users.filter((u) => u.role === "coach").map((u) => u.email);
  return {
    today,
    timezone: "Asia/Taipei",
    student: items,
    coach: { recipients: coachEmails, count: items.length, items },
  };
}
