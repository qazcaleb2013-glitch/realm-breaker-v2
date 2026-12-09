import { addDays, weekStart } from "@/lib/dates";
import { newId } from "@/lib/db";
import { applyPlan, type PlanDayInput, type PlanItemInput } from "@/lib/plan";
import { DEFAULT_PROGRESSION, midpoint, roundPlate } from "@/lib/progression";
import type { Database, Prescription, SetLog } from "@/lib/types";

/**
 * 完整示範資料：12 週課表（第 6 週是今天所在的週）、學員逐週記錄、狀態數據、訓練筆記。
 * 只動「指定這位學員」的課表／紀錄／週期／狀態，不碰別人，也不碰影片。
 * 純粹是假資料，用來在畫面上看完整的樣子。
 */
const WEEKS = 12;
const CURRENT_WEEK = 6;

// 固定種子的亂數：每次產生的資料一樣，方便檢查
function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

interface MainDef { exercise: string; sets: number; reps: number; rpe: number; min: number; max: number; weeklyPct: number }
interface AccDef { exercise: string; sets: number; reps: number; effort: "rpe" | "rir" | "mrs"; value: number; kg: number; step: number }
const DAYS: { offset: number; title: string; isD2: boolean; main: MainDef; acc: AccDef[] }[] = [
  { offset: 0, title: "下肢 容量", isD2: false,
    main: { exercise: "背蹲", sets: 4, reps: 5, rpe: 7.5, min: 100, max: 110, weeklyPct: 2.5 },
    acc: [{ exercise: "羅馬尼亞硬舉", sets: 3, reps: 8, effort: "rir", value: 2, kg: 80, step: 1.25 }, { exercise: "腿推", sets: 3, reps: 10, effort: "mrs", value: 0, kg: 150, step: 2.5 }] },
  { offset: 1, title: "上肢 技術", isD2: true,
    main: { exercise: "槓鈴臥推", sets: 5, reps: 3, rpe: 7.5, min: 80, max: 87.5, weeklyPct: 1.5 },
    acc: [{ exercise: "引體向上", sets: 4, reps: 6, effort: "rir", value: 1, kg: 5, step: 1.25 }, { exercise: "划船", sets: 3, reps: 10, effort: "rpe", value: 7.5, kg: 60, step: 1.25 }] },
  { offset: 2, title: "硬舉 強度", isD2: false,
    main: { exercise: "硬舉", sets: 4, reps: 3, rpe: 8, min: 140, max: 150, weeklyPct: 2.5 },
    acc: [{ exercise: "前蹲", sets: 3, reps: 5, effort: "rpe", value: 7.5, kg: 80, step: 1.25 }, { exercise: "保加利亞分腿蹲", sets: 3, reps: 8, effort: "mrs", value: 0, kg: 20, step: 1.25 }] },
];

const isDeload = (w: number) => w % 4 === 0;
/** 第 w 週的主項區間：每週複利推進，減載週乘 0.9。 */
function mainRange(m: MainDef, w: number) {
  const f = Math.pow(1 + m.weeklyPct / 100, w - 1) * (isDeload(w) ? 0.9 : 1);
  return { min: roundPlate(m.min * f), max: roundPlate(m.max * f) };
}

function planDays(w: number, ws: string): PlanDayInput[] {
  return DAYS.map((d) => {
    const r = mainRange(d.main, w);
    const main: PlanItemInput = {
      exercise: d.main.exercise, isMain: true, sets: d.main.sets, reps: d.main.reps, targetRpe: d.main.rpe, effort: "rpe",
      loadMinKg: r.min, loadMaxKg: r.max, plannedKg: midpoint(r.min, r.max), volumeMode: "anchored", maxExtraSets: 0, note: "",
    };
    const acc: PlanItemInput[] = d.acc.map((a) => ({
      exercise: a.exercise, isMain: false, sets: w >= 5 ? a.sets + 1 : a.sets, reps: a.reps, effort: a.effort,
      targetRpe: a.effort === "rpe" ? a.value : a.effort === "rir" ? 10 - a.value : 10,
      ...(a.effort === "rir" ? { targetRir: a.value } : {}),
      loadMinKg: 0, loadMaxKg: 0, plannedKg: 0, volumeMode: "anchored", maxExtraSets: 0, note: "",
    }));
    return { date: addDays(ws, d.offset), title: d.title, isD2: d.isD2, items: [main, ...acc] };
  });
}

const NOTES = ["感覺不錯，底部穩定。", "第三組有點晃，膝蓋沒有不舒服。", "睡不好，後半段比較吃力。", "今天狀態很好，重量上得很順。", "落點偏前，下週注意。"];

export function loadDemoData(db: Database, studentId: string, today: string): { weeks: number; loggedDays: number; readinessRows: number } {
  const rand = rng(20261202);
  // 1) 清掉這位學員原有的課表、紀錄、週期、狀態（影片紀錄不動）
  const dayIds = new Set(db.days.filter((d) => d.studentId === studentId).map((d) => d.id));
  const rxIds = new Set(db.prescriptions.filter((p) => p.studentId === studentId).map((p) => p.id));
  db.days = db.days.filter((d) => !dayIds.has(d.id));
  db.prescriptions = db.prescriptions.filter((p) => !rxIds.has(p.id));
  db.sets = db.sets.filter((s) => !rxIds.has(s.prescriptionId) && s.studentId !== studentId);
  db.adjustments = db.adjustments.filter((a) => a.studentId !== studentId);
  db.readiness = db.readiness.filter((r) => r.studentId !== studentId);
  db.cycles = db.cycles.filter((c) => c.studentId !== studentId);

  // 2) 週期：12 週，今天落在第 6 週
  const start = addDays(weekStart(today), -7 * (CURRENT_WEEK - 1));
  db.cycles.push({ id: newId("cyc"), studentId, name: "基礎力量期（示範）", startWeek: start, weeks: WEEKS, progression: DEFAULT_PROGRESSION });

  // 3) 逐週排課＋記錄
  let loggedDays = 0;
  for (let w = 1; w <= WEEKS; w++) {
    const ws = addDays(start, (w - 1) * 7);
    applyPlan(db, studentId, ws, planDays(w, ws), w);
    for (const [di, d] of DAYS.entries()) {
      const date = addDays(ws, d.offset); // 內部排序用的錨點（D1、D2、D3）
      // 本週只做完前兩天，第三天還沒做；之後的週都還沒做
      if (w > CURRENT_WEEK || (w === CURRENT_WEEK && di >= 2)) continue;
      // 真正做的日子（日曆日期）：過去的週大致排在一、三、五，本週最多到今天
      const doneOn = (() => { const d0 = addDays(weekStart(today), 7 * (w - CURRENT_WEEK) + di * 2); return d0 > today ? today : d0; })();
      const day = db.days.find((x) => x.studentId === studentId && x.date === date);
      if (!day) continue;
      if (rand() < 0.08 && w !== CURRENT_WEEK) { day.skipped = true; continue; } // 偶爾缺課：學員按了「這天沒練」
      loggedDays++;
      const rxs = db.prescriptions.filter((p) => p.dayId === day.id).sort((a, b) => a.order - b.order);
      let n = 0;
      const push = (rx: Prescription, over: Partial<SetLog>) => db.sets.push({
        id: newId("set"), prescriptionId: rx.id, studentId, setNo: ++n, isWorking: true, loadKg: 0, reps: rx.reps, rpe: 8, note: "",
        at: `${doneOn}T0${9 + (di % 3)}:${String(10 + n).padStart(2, "0")}:00.000Z`, ...over,
      });
      for (const rx of rxs) {
        n = 0;
        if (rx.isMain) {
          push(rx, { isWorking: false, loadKg: roundPlate(rx.loadMinKg * 0.6), rpe: 5 }); // 熱身
          for (let i = 0; i < rx.sets; i++) {
            const frac = Math.min(0.95, 0.35 + i * 0.14 + rand() * 0.1);
            const rpe = Math.max(6.5, Math.min(9.5, Math.round((rx.targetRpe + (i / rx.sets - 0.4) * 1.5 + (rand() - 0.5)) * 2) / 2));
            push(rx, { loadKg: roundPlate(rx.loadMinKg + (rx.loadMaxKg - rx.loadMinKg) * frac), rpe });
          }
        } else {
          const def = d.acc.find((a) => a.exercise === rx.exercise)!;
          const kg = roundPlate(def.kg + def.step * (w - 1));
          for (let i = 0; i < rx.sets; i++) {
            if (rx.effort === "rir") { const rir = Math.max(0, Math.min(4, (rx.targetRir ?? 2) + (i === rx.sets - 1 ? -1 : 0))); push(rx, { loadKg: kg, rir, rpe: 10 - rir }); }
            else if (rx.effort === "mrs") { const hit = rand() < 0.8; push(rx, { loadKg: kg, mrs: hit, rpe: hit ? 10 : 0 }); }
            else push(rx, { loadKg: kg, rpe: Math.round((rx.targetRpe + (rand() - 0.5)) * 2) / 2 });
          }
        }
      }
      if (rand() < 0.45) day.studentNote = NOTES[Math.floor(rand() * NOTES.length)];
      // 這天做完了：完成時間取最後一組的時間（學員登入後「目前」會停在第一個還沒做完的那天）
      const last = db.sets.filter((x) => rxs.some((p) => p.id === x.prescriptionId)).map((x) => x.at).sort().pop();
      if (last) day.completedAt = last;
    }
  }

  // 4) 狀態數據：最近 35 天（偶爾漏填），HRV 緩降、體重緩降
  let readinessRows = 0;
  for (let i = 34; i >= 0; i--) {
    if (i === 0 || i % 6 === 3) continue; // 今天還沒填：學員登入後會先看到「今天的狀態」
    const date = addDays(today, -i);
    const t = (34 - i) / 34;
    const r = (a: number, b: number) => Math.round((a + rand() * (b - a)) * 10) / 10;
    db.readiness.push({
      id: newId("rd"), studentId, date,
      sleepHours: r(6, 8), hrv: Math.round(70 - t * 10 + (rand() - 0.5) * 8), restingHr: Math.round(52 + t * 4 + (rand() - 0.5) * 3),
      gripKg: r(44, 47), steps: Math.round(6000 + rand() * 5500), bodyweightKg: Math.round((80.8 - t * 1.2 + (rand() - 0.5) * 0.5) * 10) / 10,
      waistCm: Math.round((86 - t * 1.5 + (rand() - 0.5) * 0.6) * 10) / 10, proteinG: Math.round(150 + rand() * 30), carbsG: Math.round(260 + rand() * 60),
      soreness: 1 + Math.floor(rand() * 3), stress: 1 + Math.floor(rand() * 4), mood: 3 + Math.floor(rand() * 3),
    });
    readinessRows++;
  }

  const student = db.students.find((s) => s.id === studentId);
  if (student) { student.targetWeightKg = 78; if (!student.coachNote) student.coachNote = "這週重點：深蹲底部穩定，頂組控制在 RPE 8。"; }
  return { weeks: WEEKS, loggedDays, readinessRows };
}
