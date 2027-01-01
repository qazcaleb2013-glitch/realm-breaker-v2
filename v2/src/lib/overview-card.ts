/**
 * 教練總覽學員卡的顯示整理（RB-16）：把警示與好消息合併成少量膠囊，避免一張卡塞滿徽章。
 * 純函式，不碰畫面，方便測試。
 */
export type ChipTone = "danger" | "warn" | "good";
export interface CardChip {
  text: string;
  tone: ChipTone;
}

/** 疼痛、太久沒練屬於危險；其他警示是留意。 */
export function flagTone(flag: string): ChipTone {
  return flag.includes("不適") || flag.includes("天沒練") ? "danger" : "warn";
}

/**
 * 警示優先（危險在前），再放好消息；最多顯示 max 個，其餘用「+N」表示。
 * 不會丟掉任何一筆：隱藏的筆數一定算進 more。
 */
export function cardChips(flags: string[], news: string[], max = 2): { chips: CardChip[]; more: number } {
  const all: CardChip[] = [
    ...flags.filter((f) => flagTone(f) === "danger").map((text) => ({ text, tone: "danger" as const })),
    ...flags.filter((f) => flagTone(f) === "warn").map((text) => ({ text, tone: "warn" as const })),
    ...news.map((text) => ({ text, tone: "good" as const })),
  ];
  return { chips: all.slice(0, max), more: Math.max(0, all.length - max) };
}

/** 卡片左側紅框只留給真正要馬上看的：紅燈或身體不適。 */
export function needsRedEdge(light: "red" | "yellow" | "green" | null | undefined, flags: string[]): boolean {
  return light === "red" || flags.some((f) => f.includes("不適"));
}

/** 比賽名稱縮短成 6 個字以內（去掉年份與「錦標賽」等字尾），給資訊列用。 */
export function shortCompName(name: string): string {
  return name
    .replace(/^20\d{2}\s*/, "")
    .replace(/健力錦標賽$|健力賽$|錦標賽$|邀請賽$/, "")
    .trim()
    .slice(0, 6);
}
