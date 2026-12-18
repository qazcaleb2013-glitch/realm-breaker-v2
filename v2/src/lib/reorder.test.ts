import { describe, expect, it } from "vitest";
import { dropIndex, moveItem } from "./reorder";

describe("拖曳調換順序", () => {
  it("moveItem 往前、往後都對", () => {
    expect(moveItem(["a", "b", "c", "d"], 0, 2)).toEqual(["b", "c", "a", "d"]);
    expect(moveItem(["a", "b", "c", "d"], 3, 1)).toEqual(["a", "d", "b", "c"]);
  });
  it("moveItem 位置不合法就原樣回傳", () => {
    const arr = ["a", "b"];
    expect(moveItem(arr, 0, 5)).toBe(arr);
    expect(moveItem(arr, 1, 1)).toBe(arr);
  });
  it("dropIndex 依手指位置決定放到哪", () => {
    const centers = [50, 150, 250, 350];
    expect(dropIndex(centers, 0, 40)).toBe(0);
    expect(dropIndex(centers, 0, 200)).toBe(1);
    expect(dropIndex(centers, 0, 400)).toBe(3);
    expect(dropIndex(centers, 3, 100)).toBe(1);
    expect(dropIndex(centers, 3, 10)).toBe(0);
  });
});
