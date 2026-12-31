import { describe, expect, it } from "vitest";
import {
  EXERCISE_CATALOG,
  findCatalogEntry,
  isCatalogExerciseName,
  searchExerciseCatalog,
} from "@/lib/exercise-catalog";
import { defaultLibrary } from "@/lib/exercise-library";
import { classifyMovement } from "@/lib/six-patterns";

describe("EXERCISE_CATALOG 內建動作庫完整性", () => {
  it("所有項目 id 與中文名稱皆唯一且涵蓋健力主項與六大模式輔助項", () => {
    const ids = new Set(EXERCISE_CATALOG.map((e) => e.id));
    const names = new Set(EXERCISE_CATALOG.map((e) => e.name));
    expect(ids.size).toBe(EXERCISE_CATALOG.length);
    expect(names.size).toBe(EXERCISE_CATALOG.length);
    expect(EXERCISE_CATALOG.length).toBeGreaterThanOrEqual(90);

    // 確認六大動作模式與輔助類別皆有動作
    const requiredPatterns = [
      "squat", "hinge", "hpush", "vpush", "hpull", "vpull",
      "unilateral", "core", "arms", "shoulders", "calves",
    ] as const;
    for (const pat of requiredPatterns) {
      const hits = EXERCISE_CATALOG.filter((e) => e.patterns.includes(pat));
      expect(hits.length, `模式 ${pat} 應有動作`).toBeGreaterThan(0);
    }

    // 確認比賽主項有正確標記
    expect(findCatalogEntry("低槓深蹲")?.isCompetition).toBe(true);
    expect(findCatalogEntry("競技臥推")?.isCompetition).toBe(true);
    expect(findCatalogEntry("傳統硬舉")?.isCompetition).toBe(true);
    expect(findCatalogEntry("相撲硬舉")?.isCompetition).toBe(true);
  });

  it("動作庫所有名稱與別名在週報六大動作分類器中皆與預期分類一致且無 unknown", () => {
    const lib = defaultLibrary();
    for (const entry of EXERCISE_CATALOG) {
      const got = classifyMovement(entry.name, lib);
      expect(got, `動作「${entry.name}」分類錯誤`).toBe(entry.reportCategory);
      expect(got).not.toBe("unknown");
      // 英文名稱也應分類一致
      expect(classifyMovement(entry.en, lib), `英文「${entry.en}」分類錯誤`).toBe(entry.reportCategory);
    }

    // 變化名稱（帶前綴修飾）也能正確歸類
    expect(classifyMovement("2秒暫停Spoto臥推", lib)).toBe("hpush");
    expect(classifyMovement("無腰帶架上拉", lib)).toBe("hinge");
    expect(classifyMovement("神祕自創動作XYZ", lib)).toBe("unknown");
  });
});

describe("searchExerciseCatalog 搜尋排序與模式查詢", () => {
  it("輸入「深蹲」時列出低槓、高槓、前蹲、安全槓、暫停、箱蹲、腳跟墊高等，且深蹲分組排最前", () => {
    const groups = searchExerciseCatalog("深蹲");
    expect(groups.length).toBeGreaterThan(0);
    expect(groups[0].groupKey).toBe("squat");
    const names = groups.flatMap((g) => g.items.map((it) => it.name));
    for (const expected of ["低槓深蹲", "高槓深蹲", "前蹲", "安全槓深蹲", "暫停深蹲", "箱蹲", "腳跟墊高深蹲"]) {
      expect(names).toContain(expected);
    }
    // 比賽主項低槓深蹲排在第一位，且在輔助項之前
    const squatItems = groups[0].items.map((it) => it.name);
    expect(squatItems[0]).toBe("低槓深蹲");
    expect(squatItems.indexOf("低槓深蹲")).toBeLessThan(squatItems.indexOf("酒杯深蹲"));
  });

  it("輸入動作模式「垂直拉」時列出該模式所有動作並集中於垂直拉分組", () => {
    const groups = searchExerciseCatalog("垂直拉");
    expect(groups.length).toBeGreaterThan(0);
    expect(groups[0].groupKey).toBe("vpull");
    const names = groups[0].items.map((it) => it.name);
    for (const expected of ["引體向上", "反握引體向上", "對握引體向上", "滑輪下拉", "單臂滑輪下拉", "機械輔助引體"]) {
      expect(names).toContain(expected);
    }
  });

  it("輸入其他動作模式與類別（水平推、髖鉸鏈、核心、單腳）皆列出該類所有動作", () => {
    const hpush = searchExerciseCatalog("水平推").flatMap((g) => g.items.map((it) => it.name));
    expect(hpush).toContain("競技臥推");
    expect(hpush).toContain("Spoto 臥推");
    expect(hpush).toContain("地板臥推");

    const hinge = searchExerciseCatalog("髖鉸鏈").flatMap((g) => g.items.map((it) => it.name));
    expect(hinge).toContain("傳統硬舉");
    expect(hinge).toContain("羅馬尼亞硬舉");
    expect(hinge).toContain("架上拉");

    const core = searchExerciseCatalog("核心").flatMap((g) => g.items.map((it) => it.name));
    expect(core).toContain("腹肌滾輪");
    expect(core).toContain("帕洛夫抗旋轉推舉");

    const uni = searchExerciseCatalog("單腳").flatMap((g) => g.items.map((it) => it.name));
    expect(uni).toContain("保加利亞分腿蹲");
    expect(uni).toContain("單腿羅馬尼亞硬舉");
  });

  it("排序優先順序：精確名稱 > 別名精確 > 名稱前綴 > 名稱子字串 > 英文別名", () => {
    // 精確名稱排第一
    const exact = searchExerciseCatalog("前蹲").flatMap((g) => g.items);
    expect(exact[0].name).toBe("前蹲");

    // 別名精確（RDL / SSB / Spoto）
    const rdl = searchExerciseCatalog("RDL").flatMap((g) => g.items);
    expect(rdl[0].name).toBe("羅馬尼亞硬舉");
    expect(rdl[0].matchedAlias).toBe("RDL");

    const ssb = searchExerciseCatalog("SSB").flatMap((g) => g.items);
    expect(ssb[0].name).toBe("安全槓深蹲");

    const spoto = searchExerciseCatalog("spoto").flatMap((g) => g.items);
    expect(spoto[0].name).toBe("Spoto 臥推");

    // 前綴優於子字串：「寬握」優先命中「寬握臥推」而非「寬距...」以外的子字串
    const prefix = searchExerciseCatalog("寬握").flatMap((g) => g.items);
    expect(prefix[0].name).toBe("寬握臥推");
  });

  it("合併教練常用自訂名稱並自動與內建動作庫去重", () => {
    const custom = ["低槓深蹲", "彈力帶深蹲走", "斜坡板前蹲"];
    const groups = searchExerciseCatalog("彈力帶深蹲", custom);
    const customGroup = groups.find((g) => g.groupKey === "custom");
    expect(customGroup).toBeDefined();
    expect(customGroup!.items.map((i) => i.name)).toEqual(["彈力帶深蹲走"]);
    expect(isCatalogExerciseName("低槓深蹲")).toBe(true);
    expect(isCatalogExerciseName("彈力帶深蹲走")).toBe(false);

    // 空查詢時也會在頂部呈現教練常用自訂與常用主項
    const empty = searchExerciseCatalog("", custom);
    expect(empty[0].groupKey).toBe("custom");
    expect(empty[0].items.map((i) => i.name)).toEqual(["彈力帶深蹲走", "斜坡板前蹲"]);
  });
});
