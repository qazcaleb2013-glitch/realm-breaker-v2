import type { Unit } from "./types";
import { UNIT_1 } from "./unit-01";
import { UNIT_2 } from "./unit-02";
import { UNIT_3 } from "./unit-03";
import { UNIT_4 } from "./unit-04";
import { UNIT_5 } from "./unit-05";
import { UNIT_6 } from "./unit-06";
import { UNIT_7 } from "./unit-07";
import { UNIT_8 } from "./unit-08";
import { UNIT_9 } from "./unit-09";
import { UNIT_10 } from "./unit-10";
import { UNIT_11 } from "./unit-11";
import { REVIEW } from "./review";

export type { Block, Section, Unit, Tone } from "./types";

export const METHODOLOGY_TITLE = "GTG 非疲勞訓練法與 8 種短週期策略";
export { METHODOLOGY_INTRO } from "./intro";

/** 依教材順序：單元一到十一，最後是重點回顧。 */
export const UNITS: Unit[] = [UNIT_1, UNIT_2, UNIT_3, UNIT_4, UNIT_5, UNIT_6, UNIT_7, UNIT_8, UNIT_9, UNIT_10, UNIT_11, REVIEW];

export function getUnit(slug: string): Unit | undefined {
  return UNITS.find((u) => u.slug === slug);
}

export function neighbours(slug: string): { prev?: Unit; next?: Unit } {
  const i = UNITS.findIndex((u) => u.slug === slug);
  return { prev: i > 0 ? UNITS[i - 1] : undefined, next: i >= 0 && i < UNITS.length - 1 ? UNITS[i + 1] : undefined };
}
