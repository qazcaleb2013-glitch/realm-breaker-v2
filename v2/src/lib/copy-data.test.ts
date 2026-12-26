import { describe, expect, it } from "vitest";
import { copyData } from "@/lib/db";

describe("copyData（寫入用的副本）", () => {
  it("內容和原本一樣，改副本不影響原本（含凍結過的快取）", () => {
    const inner = Object.freeze({ kg: 100, note: undefined, tags: Object.freeze(["a"]) });
    const source = Object.freeze({ sets: Object.freeze([inner]), empty: null, n: 0 });
    const copy = copyData(source) as unknown as { sets: { kg: number; tags: string[] }[]; n: number };
    expect(copy).toEqual(source);
    copy.sets[0].kg = 120;
    copy.sets[0].tags.push("b");
    expect(inner.kg).toBe(100);
    expect(inner.tags).toEqual(["a"]);
  });

  it("不是純物件的值（例如日期）照樣保留型別", () => {
    const copy = copyData({ at: new Date(0) });
    expect(copy.at).toBeInstanceOf(Date);
  });
});
