import { requireStudent } from "@/lib/auth";
import type { Database, ReadinessEntry } from "@/lib/domain";
import { fail, messageOf, readJson } from "@/lib/request";
import { updateDb, viewDb } from "@/lib/store";
import { READINESS_RANGES, readNumber, type ReadinessMetricKey } from "@/lib/validate";

/**
 * 健康紀錄（每日一筆，存在 db.readiness，與晨測共用）。
 * 目前為手動輸入；日後 iOS（HealthKit，經 Capacitor Health plugin）／Android（Health Connect）
 * 原生殼同步會寫入同一個端點。網頁版無法直接讀取 HealthKit。
 */
const KEYS = Object.keys(READINESS_RANGES) as ReadinessMetricKey[];
const STEPS = { min: 0, max: 100000 };

function list(db: Database, studentId: string) {
  return {
    entries: db.readiness
      .filter((r) => r.studentId === studentId)
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 14)
      .map((r) => ({
        date: r.date,
        steps: r.steps ?? null,
        ...Object.fromEntries(KEYS.map((k) => [k, typeof r[k] === "number" ? r[k] : null])),
        note: r.note ?? "",
      })),
  };
}

export async function GET() {
  const gate = await requireStudent();
  if (gate.error) return gate.error;
  const id = gate.id;
  return Response.json(await viewDb((db) => list(db, id)));
}

export async function PUT(request: Request) {
  const gate = await requireStudent();
  if (gate.error) return gate.error;
  const studentId = gate.id;
  const body = await readJson(request);
  if (!body) return fail("格式不正確");
  const date = typeof body.date === "string" ? body.date : "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return fail("日期格式不正確");

  const values: Partial<Record<ReadinessMetricKey | "steps", number>> = {};
  for (const key of KEYS) {
    const v = readNumber(body[key]);
    if (v === null) continue;
    const r = READINESS_RANGES[key];
    if (v < r.min || v > r.max) return fail(`${r.label}請填 ${r.min}–${r.max} ${r.unit}`);
    values[key] = v;
  }
  const steps = readNumber(body.steps);
  if (steps !== null) {
    if (steps < STEPS.min || steps > STEPS.max) return fail(`步數請填 ${STEPS.min}–${STEPS.max}`);
    values.steps = Math.round(steps);
  }
  if (Object.keys(values).length === 0) return fail("請至少填一項");
  const note = typeof body.note === "string" ? body.note.trim() : "";
  if (note.length > 300) return fail("備註請少於 300 字");

  try {
    const payload = await updateDb((db) => {
      const existing = db.readiness.find((r) => r.studentId === studentId && r.date === date);
      if (existing) {
        Object.assign(existing, values);
        if (note) existing.note = note;
      } else {
        db.readiness.push({ id: crypto.randomUUID(), studentId, date, note, ...values } as ReadinessEntry);
      }
      return list(db, studentId);
    });
    return Response.json(payload);
  } catch (error) {
    return fail(messageOf(error));
  }
}
