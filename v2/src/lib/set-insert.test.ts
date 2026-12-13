import { describe, expect, it } from "vitest";
import { missingSetNos } from "./set-insert";

describe("missingSetNos 組號缺口偵測", () => {
  it("誤刪第 1 組後只剩第 2、3 組，提示缺第 1 組", () => {
    expect(missingSetNos([2, 3])).toEqual([1]);
  });

  it("中間缺組與多個缺口都找得出來", () => {
    expect(missingSetNos([1, 3])).toEqual([2]);
    expect(missingSetNos([2, 4, 7])).toEqual([1, 3, 5, 6]);
  });

  it("組號連續、未排序或重複時不誤報", () => {
    expect(missingSetNos([1, 2, 3])).toEqual([]);
    expect(missingSetNos([3, 1, 2, 2])).toEqual([]);
    expect(missingSetNos([])).toEqual([]);
  });

  it("忽略非正整數的異常舊資料", () => {
    expect(missingSetNos([0, -1, 1.5, 2])).toEqual([1]);
  });
});
