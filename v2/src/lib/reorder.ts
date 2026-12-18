/** 把 arr[from] 移到 to 的位置（其他項目依序往前或往後挪）。 */
export function moveItem<T>(arr: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || from >= arr.length || to < 0 || to >= arr.length) return arr;
  const next = [...arr];
  const [x] = next.splice(from, 1);
  next.splice(to, 0, x);
  return next;
}

/**
 * 拖曳時手指／滑鼠在 y，被拖的是第 from 個：回傳它應該放到第幾個。
 * centers 是每個項目目前中心點的 y（照現在的順序）；被拖的那個不算。
 */
export function dropIndex(centers: number[], from: number, y: number): number {
  let n = 0;
  centers.forEach((c, i) => { if (i !== from && c < y) n++; });
  return n;
}
