import { describe, expect, it } from "vitest";
import { patternOf, type Pattern } from "./accessory-pattern";

const cases: [Pattern, string[]][] = [
  ["hpull", ["啞鈴划船", "啞鈴斜板划船", "對握cable划船", "潘德雷划船", "面拉 (FacePull)", "蝴蝶機反向飛鳥", "水平拉類 (動作自選)"]],
  ["vpull", ["引體", "對握引體向上", "寬距高位下拉", "對握滑輪下拉", "單臂cable下拉", "垂直拉類 (動作自選)"]],
  ["hpush", ["DIP", "窄距臥推", "啞鈴上斜臥推", "伏地挺身", "負重俯臥撐", "器械推胸", "上斜槓鈴推", "Larsen Press"]],
  ["vpush", ["啞鈴肩推", "站姿肩推", "實力推", "垂直推類 (動作自選)"]],
  ["core", ["懸垂舉腿", "捲腹", "死蟲式核心", "側棒式", "哥本哈根支撐"]],
  ["single", ["啞鈴側平舉", "直臂下壓", "Cable三頭下壓", "啞鈴二頭彎舉", "腿屈伸", "蝴蝶機夾胸", "法式推舉"]],
  ["lower", ["腿推機", "單腿臀推", "山羊挺身", "啞鈴單腿蹲", "啞鈴RDL", "Pause Sumo"]],
  ["unknown", ["負重走路", "壺鈴高翻", "Main"]],
];

describe("輔助項分類", () => {
  it.each(cases)("%s", (pattern, names) => {
    for (const n of names) expect([n, patternOf(n)]).toEqual([n, pattern]);
  });
});
