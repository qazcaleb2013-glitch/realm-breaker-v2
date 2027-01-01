import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * RB-16：介面文案不可使用破折號（em dash「—」、en dash「–」）。
 * 掃描所有畫面元件（.tsx），範圍用「至」、空值用全形「－」。
 */
function tsxFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) out.push(...tsxFiles(full));
    else if (name.endsWith(".tsx")) out.push(full);
  }
  return out;
}

describe("介面文案不使用破折號", () => {
  it("src 底下所有 .tsx 都沒有 — 或 –", () => {
    const root = path.join(process.cwd(), "src");
    const hits: string[] = [];
    for (const file of tsxFiles(root)) {
      readFileSync(file, "utf8")
        .split("\n")
        .forEach((line, i) => {
          if (/[\u2013\u2014]/.test(line)) hits.push(`${path.relative(root, file)}:${i + 1}`);
        });
    }
    expect(hits).toEqual([]);
  });
});
