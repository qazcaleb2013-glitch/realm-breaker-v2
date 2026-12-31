import { describe, expect, it } from "vitest";
import {
  browseExerciseCatalog,
  countCatalogByEquipment,
  EQUIPMENT_GROUPS,
  EXERCISE_CATALOG,
  findCatalogEntry,
  isCatalogExerciseName,
  searchExerciseCatalog,
} from "@/lib/exercise-catalog";
import { defaultLibrary } from "@/lib/exercise-library";
import { classifyMovement } from "@/lib/six-patterns";

describe("EXERCISE_CATALOG 精簡實用動作庫完整性與器材覆蓋", () => {
  it("總數落在 80 至 120 項、名稱唯一、涵蓋六大器材與全部動作模式，且無籠統與冷門項目", () => {
    const ids = new Set(EXERCISE_CATALOG.map((e) => e.id));
    const names = new Set(EXERCISE_CATALOG.map((e) => e.name));
    expect(ids.size).toBe(EXERCISE_CATALOG.length);
    expect(names.size).toBe(EXERCISE_CATALOG.length);
    expect(EXERCISE_CATALOG.length).toBeGreaterThanOrEqual(80);
    expect(EXERCISE_CATALOG.length).toBeLessThanOrEqual(120);

    // 六大器材皆有實用項目
    for (const eq of EQUIPMENT_GROUPS) {
      const hits = EXERCISE_CATALOG.filter((e) => e.equipmentGroup === eq.key);
      expect(hits.length, `器材 ${eq.label} 應有項目`).toBeGreaterThanOrEqual(3);
    }

    // 「其他」類別涵蓋徒手、彈力帶、史密斯、特殊槓
    const otherEquip = new Set(
      EXERCISE_CATALOG.filter((e) => e.equipmentGroup === "other").map((e) => e.equipment),
    );
    for (const sub of ["徒手", "彈力帶", "史密斯", "特殊槓"]) {
      expect(otherEquip.has(sub as never), `其他器材應包含 ${sub}`).toBe(true);
    }

    // 確認六大動作模式與輔助類別皆有動作
    const requiredPatterns = [
      "squat", "hinge", "hpush", "vpush", "hpull", "vpull",
      "unilateral", "core", "arms", "shoulders", "calves", "leg_iso",
    ] as const;
    for (const pat of requiredPatterns) {
      const hits = EXERCISE_CATALOG.filter((e) => e.patterns.includes(pat));
      expect(hits.length, `模式 ${pat} 應有動作`).toBeGreaterThan(0);
    }

    // 確認籠統與冷門項目皆已移除
    for (const removed of [
      "背蹲", "槓鈴深蹲", "槓鈴臥推",
      "Zercher 深蹲", "澤奇深蹲", "Kroc 划船", "克羅克划船",
      "Bayesian 滑輪彎舉", "Zottman 彎舉", "Pallof 抗旋轉推",
      "壺鈴壺底朝上肩推", "滑輪髖伸前推", "派克伏地挺身", "滑輪高到低轉體",
    ]) {
      expect(EXERCISE_CATALOG.some((e) => e.name === removed), `不應包含「${removed}」`).toBe(false);
    }

    // 確認自然台灣名稱與比賽主項標記
    for (const natural of ["牧師椅彎舉", "腿伸展", "俯臥腿彎舉", "坐姿腿彎舉", "背伸", "臉拉", "腹輪", "棒式", "坐姿划船", "啞鈴划船", "啞鈴臥推", "啞鈴肩推", "SSB 深蹲", "三頭下壓"]) {
      expect(EXERCISE_CATALOG.some((e) => e.name === natural), `應包含「${natural}」`).toBe(true);
    }
    expect(findCatalogEntry("低槓深蹲")?.isCompetition).toBe(true);
    expect(findCatalogEntry("高槓深蹲")?.isCompetition).toBe(true);
    expect(findCatalogEntry("競技臥推")?.isCompetition).toBe(true);
    expect(findCatalogEntry("傳統硬舉")?.isCompetition).toBe(true);
    expect(findCatalogEntry("相撲硬舉")?.isCompetition).toBe(true);
  });

  it("動作庫所有項目與曾存在於紀錄的舊名稱在週報分類器中皆正確分類", () => {
    const lib = defaultLibrary();
    for (const entry of EXERCISE_CATALOG) {
      const got = classifyMovement(entry.name, lib);
      expect(got, `動作「${entry.name}」分類錯誤`).toBe(entry.reportCategory);
      expect(got).not.toBe("unknown");
      expect(classifyMovement(entry.en, lib), `英文「${entry.en}」分類錯誤`).toBe(entry.reportCategory);
    }

    // 舊名稱與這次精簡移除的冷門動作仍能被週報分類器正確歸類
    expect(classifyMovement("2秒暫停Spoto臥推", lib)).toBe("hpush");
    expect(classifyMovement("無腰帶架上拉", lib)).toBe("hinge");
    expect(classifyMovement("背蹲", lib)).toBe("squat");
    expect(classifyMovement("槓鈴深蹲", lib)).toBe("squat");
    expect(classifyMovement("槓鈴臥推", lib)).toBe("hpush");
    expect(classifyMovement("安全槓深蹲", lib)).toBe("squat");
    expect(classifyMovement("平板支撐", lib)).toBe("core");
    expect(classifyMovement("腹肌滾輪", lib)).toBe("core");
    expect(classifyMovement("繩索面拉", lib)).toBe("hpull");
    expect(classifyMovement("Zercher 深蹲", lib)).toBe("squat");
    expect(classifyMovement("Kroc 划船", lib)).toBe("hpull");
    expect(classifyMovement("Pallof 抗旋轉推", lib)).toBe("core");
    expect(classifyMovement("Bayesian 滑輪彎舉", lib)).toBe("single");
    expect(classifyMovement("滑輪髖伸前推", lib)).toBe("hinge");
    expect(classifyMovement("派克伏地挺身", lib)).toBe("vpush");
    expect(classifyMovement("神祕自創動作XYZ", lib)).toBe("unknown");
  });
});

describe("browseExerciseCatalog 器材與動作模式篩選", () => {
  it("依六大器材篩選只回傳該器材項目，且與 countCatalogByEquipment 數量一致", () => {
    const counts = countCatalogByEquipment();
    expect(counts.all).toBe(EXERCISE_CATALOG.length);

    for (const eq of EQUIPMENT_GROUPS) {
      const groups = browseExerciseCatalog("", { equipmentGroup: eq.key });
      const items = groups.flatMap((g) => g.items);
      expect(items.length).toBe(counts[eq.key]);
      expect(items.every((it) => it.equipmentGroup === eq.key)).toBe(true);
    }

    const cableNames = browseExerciseCatalog("", { equipmentGroup: "cable" })
      .flatMap((g) => g.items.map((i) => i.name));
    expect(cableNames).toContain("滑輪下拉");
    expect(cableNames).toContain("坐姿划船");
    expect(cableNames).toContain("臉拉");
    expect(cableNames).toContain("三頭下壓");

    const bbHpush = browseExerciseCatalog("", { equipmentGroup: "barbell", pattern: "hpush" })
      .flatMap((g) => g.items);
    expect(bbHpush.length).toBeGreaterThanOrEqual(8);
    expect(bbHpush.every((i) => i.equipmentGroup === "barbell" && i.patterns.includes("hpush"))).toBe(true);
    expect(bbHpush.map((i) => i.name)).toContain("競技臥推");
    expect(bbHpush.map((i) => i.name)).toContain("Spoto 臥推");
  });

  it("自訂動作帶器材與模式中繼資料時可被正確歸入對應器材分頁與篩選", () => {
    const custom = [
      {
        id: "cex-1",
        name: "單手飛鳥夾胸機",
        equipmentGroup: "machine" as const,
        equipment: "器械",
        patterns: ["hpush" as const],
        role: "accessory" as const,
      },
      {
        id: "cex-2",
        name: "高滑輪單臂臉拉",
        equipmentGroup: "cable" as const,
        equipment: "Cable",
        patterns: ["hpull" as const, "shoulders" as const],
        role: "accessory" as const,
      },
    ];
    const counts = countCatalogByEquipment(custom);
    expect(counts.custom).toBe(2);

    const cableItems = browseExerciseCatalog("", { equipmentGroup: "cable", customEntries: custom })
      .flatMap((g) => g.items.map((i) => i.name));
    expect(cableItems).toContain("高滑輪單臂臉拉");
    expect(cableItems).not.toContain("單手飛鳥夾胸機");

    const customOnly = browseExerciseCatalog("", { equipmentGroup: "custom", customEntries: custom })
      .flatMap((g) => g.items.map((i) => i.name));
    expect(customOnly).toEqual(["單手飛鳥夾胸機", "高滑輪單臂臉拉"]);
  });
});

describe("searchExerciseCatalog 搜尋排序與模式查詢", () => {
  it("輸入「深蹲」時低槓深蹲排第一，且涵蓋高槓、前蹲、SSB 深蹲、暫停、箱蹲、腳跟墊高等", () => {
    const groups = searchExerciseCatalog("深蹲");
    expect(groups.length).toBeGreaterThan(0);
    expect(groups[0].groupKey).toBe("squat");
    const names = groups.flatMap((g) => g.items.map((it) => it.name));
    for (const expected of ["低槓深蹲", "高槓深蹲", "前蹲", "SSB 深蹲", "暫停深蹲", "箱蹲", "腳跟墊高深蹲"]) {
      expect(names).toContain(expected);
    }
    const squatItems = groups[0].items.map((it) => it.name);
    expect(squatItems[0]).toBe("低槓深蹲");
    expect(squatItems.indexOf("低槓深蹲")).toBeLessThan(squatItems.indexOf("酒杯深蹲"));
  });

  it("輸入已移除的籠統名稱（背蹲、Back Squat、BS、槓鈴臥推、硬舉）可跳出對應具體變化", () => {
    for (const q of ["背蹲", "Back Squat", "BS", "槓鈴深蹲"]) {
      const names = searchExerciseCatalog(q).flatMap((g) => g.items.map((i) => i.name));
      expect(names.slice(0, 2).sort(), `搜尋「${q}」應跳出高槓與低槓深蹲`).toEqual(["低槓深蹲", "高槓深蹲"].sort());
    }
    for (const q of ["槓鈴臥推", "平板臥推", "Barbell Bench Press"]) {
      const names = searchExerciseCatalog(q).flatMap((g) => g.items.map((i) => i.name));
      expect(names).toContain("競技臥推");
      expect(names).toContain("中距臥推");
    }
    for (const q of ["硬舉", "Deadlift", "DL"]) {
      const names = searchExerciseCatalog(q).flatMap((g) => g.items.map((i) => i.name));
      expect(names.slice(0, 2).sort()).toEqual(["傳統硬舉", "相撲硬舉"].sort());
    }
  });

  it("輸入動作模式「垂直拉」時列出該模式所有動作並將引體向上與滑輪下拉排在前列", () => {
    const groups = searchExerciseCatalog("垂直拉");
    expect(groups.length).toBeGreaterThan(0);
    expect(groups[0].groupKey).toBe("vpull");
    const names = groups[0].items.map((it) => it.name);
    expect(names.slice(0, 2).sort()).toEqual(["引體向上", "滑輪下拉"].sort());
    for (const expected of ["引體向上", "反握引體向上", "滑輪下拉", "單臂滑輪下拉", "機械輔助引體"]) {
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
    expect(core).toContain("腹輪");
    expect(core).toContain("棒式");
    expect(core).toContain("農夫走路");

    const uni = searchExerciseCatalog("單腳").flatMap((g) => g.items.map((it) => it.name));
    expect(uni).toContain("保加利亞分腿蹲");
    expect(uni).toContain("單腿羅馬尼亞硬舉");
  });

  it("排序優先順序：精確名稱 > 別名精確 > 名稱前綴 > 名稱子字串 > 英文別名", () => {
    const exact = searchExerciseCatalog("前蹲").flatMap((g) => g.items);
    expect(exact[0].name).toBe("前蹲");

    const rdl = searchExerciseCatalog("RDL").flatMap((g) => g.items);
    expect(rdl[0].name).toBe("羅馬尼亞硬舉");
    expect(rdl[0].matchedAlias).toBe("RDL");

    const ssb = searchExerciseCatalog("SSB").flatMap((g) => g.items);
    expect(ssb[0].name).toBe("SSB 深蹲");

    const oldSsb = searchExerciseCatalog("安全槓深蹲").flatMap((g) => g.items);
    expect(oldSsb[0].name).toBe("SSB 深蹲");

    const spoto = searchExerciseCatalog("spoto").flatMap((g) => g.items);
    expect(spoto[0].name).toBe("Spoto 臥推");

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

    const empty = searchExerciseCatalog("", custom);
    expect(empty[0].groupKey).toBe("custom");
    expect(empty[0].items.map((i) => i.name)).toEqual(["彈力帶深蹲走", "斜坡板前蹲"]);
  });
});
