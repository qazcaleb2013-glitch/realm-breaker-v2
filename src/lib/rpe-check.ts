/**
 * RPE 三維確認：主觀體感第一、客觀速度第二、保留次數第三。
 * 學生不確定體感時才用。最終 RPE 永遠以體感為準；速度與次數只用來檢查是否一致。
 */

/**
 * 教練的 RPE 定義（學生按住 RPE 數字時顯示）。
 * 7 以下看「最後一下能不能主動加速」，不用剩餘次數判斷；9、10 才以剩餘次數為主。
 */
export const RPE_DEFINITIONS: Record<number, string> = {
  3: "比熱身還輕，幾乎沒有負擔",
  4: "完全熱身的體感；沒什麼壓力，高次數後會有痠脹感",
  5: "熱身重量的上緣，熱身組的邊緣範圍",
  6: "不需要任何努力就能加速，想多快都可以",
  7: "最後一下還能用速度拉升功率，願意的話可以飛速完成",
  8: "很吃力，最後一下無法再拉升速度，但還能做 2–4 下",
  9: "最後一下明顯大幅減速，但肯定還能再做 1 下",
  10: "完全力竭，沒辦法再做一下",
};

export const FEEL_OPTIONS = [5, 6, 7, 8, 9, 10] as const;

/** 最後一下的速度（依 Realm Breaker RPE 定義） */
export const SPEED_OPTIONS = [
  { rpe: 6, label: "不費力，想多快就多快" },
  { rpe: 7, label: "最後一下還能用力加速、飛速完成" },
  { rpe: 8, label: "最後一下很難再加速，但還推得動" },
  { rpe: 9, label: "最後一下明顯大幅減速" },
  { rpe: 10, label: "力竭，做不起來了" },
] as const;

/** 保留次數。依 RB 定義：RPE 8 = 還能做 2–4 下。 */
export const RIR_OPTIONS = [
  { key: "4+", label: "4 下以上", rpe: 7, atMost: true },
  { key: "2-4", label: "2–4 下", rpe: 8, atMost: false },
  { key: "1", label: "1 下", rpe: 9, atMost: false },
  { key: "0", label: "0 下", rpe: 10, atMost: false },
] as const;

export type { RirKey } from "@/lib/rpe-profile";

export interface RpeCheckResult {
  /** 最終 RPE（= 體感） */
  rpe: number;
  consistent: boolean;
  /** 不一致時的說明，例如「體感 8，但速度像 RPE 9」 */
  message: string;
}

export function checkRpe(feel: number, speedRpe: number, rir: (typeof RIR_OPTIONS)[number]["key"]): RpeCheckResult {
  const rirOption = RIR_OPTIONS.find((option) => option.key === rir);
  if (!rirOption) throw new Error(`unknown RIR option: ${rir}`);
  const speedOk = Math.abs(feel - speedRpe) < 1;
  const rirOk = rirOption.atMost ? feel <= rirOption.rpe : Math.abs(feel - rirOption.rpe) < 1;
  const parts: string[] = [];
  if (!speedOk) parts.push(`速度像 RPE ${speedRpe}`);
  if (!rirOk) parts.push(`次數像 RPE ${rirOption.atMost ? `≤${rirOption.rpe}` : rirOption.rpe}`);
  const consistent = parts.length === 0;
  return {
    rpe: feel,
    consistent,
    message: consistent ? "體感、速度、次數指向同一個 RPE" : `體感 ${feel}，但${parts.join("、")}`,
  };
}
