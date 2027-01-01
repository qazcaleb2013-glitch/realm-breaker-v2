import { describe, expect, it } from "vitest";
import { cardChips, flagTone, needsRedEdge, shortCompName } from "@/lib/overview-card";

describe("總覽學員卡膠囊整理（RB-16）", () => {
  it("疼痛與太久沒練算危險，其他算留意", () => {
    expect(flagTone("身體不適 下背 5/10")).toBe("danger");
    expect(flagTone("5 天沒練")).toBe("danger");
    expect(flagTone("RPE 平均比目標高 1.5")).toBe("warn");
  });

  it("危險警示排最前面，好消息最後，最多 2 個，其餘算進 +N", () => {
    const r = cardChips(["RPE 平均比目標高 1.5", "身體不適 下背 5/10"], ["新紀錄 背蹲 115kg×5"]);
    expect(r.chips.map((c) => c.tone)).toEqual(["danger", "warn"]);
    expect(r.chips[0].text).toContain("不適");
    expect(r.more).toBe(1);
  });

  it("沒有警示時好消息照樣顯示", () => {
    const r = cardChips([], ["新紀錄 槓鈴臥推 92.5kg×3"]);
    expect(r.chips).toEqual([{ text: "新紀錄 槓鈴臥推 92.5kg×3", tone: "good" }]);
    expect(r.more).toBe(0);
  });

  it("一筆都不會不見：顯示數加 +N 等於總數", () => {
    const flags = ["a", "b 天沒練", "c", "d"];
    const news = ["e", "f"];
    const r = cardChips(flags, news, 2);
    expect(r.chips.length + r.more).toBe(flags.length + news.length);
  });

  it("紅框只在紅燈或身體不適時出現", () => {
    expect(needsRedEdge("red", [])).toBe(true);
    expect(needsRedEdge("yellow", ["身體不適 膝 3/10"])).toBe(true);
    expect(needsRedEdge("yellow", ["RPE 偏高"])).toBe(false);
    expect(needsRedEdge("green", [])).toBe(false);
    expect(needsRedEdge(null, [])).toBe(false);
  });

  it("比賽名稱縮短", () => {
    expect(shortCompName("2027 全國青年盃健力錦標賽")).toBe("全國青年盃");
    expect(shortCompName("北市春季健力公開賽")).toBe("北市春季健力");
  });
});
