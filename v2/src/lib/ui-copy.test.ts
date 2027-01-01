import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * RB-16：介面文案不可出現破折號（em dash「—」、en dash「–」）。
 * 掃描所有畫面元件（.tsx），區間用「至」或「到」，空值用全形「－」。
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

describe("介面文案不使用破折號（RB-16）", () => {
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

  it("技術教材與方法論 UI 文案沒有 — 或 –", () => {
    const root = path.join(process.cwd(), "src");
    const targets = [
      path.join(root, "content", "technique-guide.ts"),
      path.join(root, "lib", "technique.ts"),
      path.join(root, "lib", "recovery-assessment.ts"),
      path.join(root, "lib", "input-validation.ts"),
      path.join(root, "lib", "plan.ts"),
      path.join(root, "lib", "student-prescription.ts"),
      path.join(root, "lib", "set-plan.ts"),
    ];
    const hits: string[] = [];
    for (const file of targets) {
      readFileSync(file, "utf8")
        .split("\n")
        .forEach((line, i) => {
          if (/[\u2013\u2014]/.test(line)) hits.push(`${path.relative(root, file)}:${i + 1}`);
        });
    }
    expect(hits).toEqual([]);
  });
});
