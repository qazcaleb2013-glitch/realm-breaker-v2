import { addDays } from "@/lib/dates";
import { isValidRpeValue } from "@/lib/input-validation";
import type { PlanDayInput, PlanItemInput } from "@/lib/plan";

/**
 * 試算表貼上匯入。每一列：天｜動作｜組｜次｜RPE｜重量｜備註（Tab、逗號或兩個以上空白分隔）。
 * 天：D1／DAY 1／1（D1 = 週一）。重量：單一數字或「80-87.5」；空白 = 輔助項（只記錄）。
 * RPE 欄寫「RIR2」= 輔助項用 RIR；寫「MRS」或「力竭」= 做到技術力竭。標題列（含「動作」）會略過。
 */
export function parseSheet(text: string, week: string): { days: PlanDayInput[]; errors: string[] } {
  const errors: string[] = [];
  const map = new Map<number, PlanDayInput>();
  text.split(/\r?\n/).forEach((line, i) => {
    if (!line.trim() || /動作|exercise/i.test(line)) return;
    const c = (line.includes("\t") ? line.split("\t") : line.includes(",") ? line.split(",") : line.trim().split(/\s{2,}|\s+(?=\S)/)).map((x) => x.trim());
    const where = `第 ${i + 1} 列`;
    const dm = /(\d+)/.exec(c[0] ?? "");
    const dayNo = dm ? Number(dm[1]) : NaN;
    if (!(dayNo >= 1 && dayNo <= 7)) return void errors.push(`${where}：第一欄要是 D1～D7`);
    const exercise = (c[1] ?? "").slice(0, 60);
    if (!exercise) return void errors.push(`${where}：缺動作名稱`);
    const sets = Number(c[2]), reps = Number(c[3]);
    if (!Number.isInteger(sets) || sets < 1 || sets > 20) return void errors.push(`${where}：組數需是 1 至 20 的整數`);
    if (!Number.isInteger(reps) || reps < 1 || reps > 100) return void errors.push(`${where}：次數需是 1 至 100 的整數`);
    const eff = (c[4] ?? "").toUpperCase();
    const w = (c[5] ?? "").replace(/kg/i, "");
    const range = /^(\d+(?:\.\d+)?)(?:\s*[-~～]\s*(\d+(?:\.\d+)?))?$/.exec(w);
    const isMain = !!range;
    let item: PlanItemInput = {
      exercise, isMain, sets, reps, targetRpe: 7, effort: "rpe", loadMinKg: 0, loadMaxKg: 0, plannedKg: 0,
      volumeMode: isMain ? "anchored" : "capacity", maxExtraSets: 0, note: (c[6] ?? "").slice(0, 200), scheme: "straight",
    };
    if (!isMain && /MRS|力竭/.test(eff)) item = { ...item, effort: "mrs", targetRpe: 10 };
    else if (!isMain && /^RIR\s*\d+$/.test(eff)) { const r = Number(eff.replace(/\D/g, "")); item = { ...item, effort: "rir", targetRir: r, targetRpe: 10 - r }; }
    else {
      const rpe = Number(eff.replace(/^RPE\s*/, "").replace(/@/, ""));
      if (!isValidRpeValue(rpe)) return void errors.push(`${where}：RPE 需為 0 或 4 至 10（以 0.5 為單位）${isMain ? "" : "（輔助項也可以寫 RIR2 或 MRS）"}`);
      item.targetRpe = rpe;
    }
    if (range) {
      const lo = Number(range[1]), hi = range[2] ? Number(range[2]) : lo;
      if (hi < lo) return void errors.push(`${where}：重量區間下限大於上限`);
      item = { ...item, loadMinKg: lo, loadMaxKg: hi, plannedKg: (lo + hi) / 2 };
    } else if (w) return void errors.push(`${where}：重量看不懂（「${w}」），輔助項請留空`);
    const day = map.get(dayNo) ?? { date: addDays(week, dayNo - 1), title: "", isD2: false, items: [] };
    day.items.push(item);
    map.set(dayNo, day);
  });
  return { days: [...map.entries()].sort((a, b) => a[0] - b[0]).map(([, d]) => d), errors };
}
