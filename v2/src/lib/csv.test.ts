import { describe, expect, it } from "vitest";
import { csvCell, toCsv } from "./csv";

describe("CSV", () => {
  it("逗號、引號、換行會加引號並跳脫", () => {
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell("line1\nline2")).toBe('"line1\nline2"');
  });
  it("以 = + - @ 開頭的文字不會被當成公式", () => {
    expect(csvCell("=SUM(A1)")).toBe("'=SUM(A1)");
    expect(csvCell("@cmd")).toBe("'@cmd");
    expect(csvCell("+1")).toBe("'+1");
  });
  it("數字（含負數）原樣輸出", () => {
    expect(csvCell(-2.5)).toBe("-2.5");
    expect(csvCell(100)).toBe("100");
    expect(csvCell(null)).toBe("");
  });
  it("帶 BOM 並用 CRLF 換行", () => {
    const out = toCsv([["a", "b"], [1, 2]]);
    expect(out.startsWith("﻿")).toBe(true);
    expect(out).toBe("﻿a,b\r\n1,2\r\n");
  });
});
