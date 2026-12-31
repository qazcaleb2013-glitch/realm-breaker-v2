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

describe("EXERCISE_CATALOG 內建動作庫完整性與器材覆蓋", () => {
  it("所有項目 id 與中文名稱皆唯一，且涵蓋六大器材與全部動作模式", () => {
    const ids = new Set(EXERCISE_CATALOG.map((e) => e.id));
    const names = new Set(EXERCISE_CATALOG.map((e) => e.name));
    expect(ids.size).toBe(EXERCISE_CATALOG.length);
    expect(names.size).toBe(EXERCISE_CATALOG.length);
    expect(EXERCISE_CATALOG.length).toBeGreaterThanOrEqual(220);

    // 六大器材皆有充足項目
    for (const eq of EQUIPMENT_GROUPS) {
      const hits = EXERCISE_CATALOG.filter((e) => e.equipmentGroup === eq.key);
      expect(hits.length, `器材 ${eq.label} 應有完整清單`).toBeGreaterThanOrEqual(20);
    }

    // 確認「其他」類別包含自體重、彈力帶、史密斯、特殊槓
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

    // 確認籠統項目已從動作庫移除，改由具體變化承接別名
    expect(EXERCISE_CATALOG.some((e) => e.name === "背蹲")).toBe(false);
    expect(EXERCISE_CATALOG.some((e) => e.name === "槓鈴深蹲")).toBe(false);
    expect(EXERCISE_CATALOG.some((e) => e.name === "槓鈴臥推")).toBe(false);

    // 確認比賽主項有正確標記
    expect(findCatalogEntry("低槓深蹲")?.isCompetition).toBe(true);
    expect(findCatalogEntry("高槓深蹲")?.isCompetition).toBe(true);
    expect(findCatalogEntry("競技臥推")?.isCompetition).toBe(true);
    expect(findCatalogEntry("傳統硬舉")?.isCompetition).toBe(true);
    expect(findCatalogEntry("相撲硬舉")?.isCompetition).toBe(true);
  });

  it("動作庫所有名稱與英文名稱在週報六大動作分類器中皆與預期分類一致且無 unknown", () => {
    const lib = defaultLibrary();
    for (const entry of EXERCISE_CATALOG) {
      const got = classifyMovement(entry.name, lib);
      expect(got, `動作「${entry.name}」分類錯誤`).toBe(entry.reportCategory);
      expect(got).not.toBe("unknown");
      expect(classifyMovement(entry.en, lib), `英文「${entry.en}」分類錯誤`).toBe(entry.reportCategory);
    }

    // 變化名稱與已移除／已改名的舊名稱皆可正確分類
    expect(classifyMovement("2秒暫停Spoto臥推", lib)).toBe("hpush");
    expect(classifyMovement("無腰帶架上拉", lib)).toBe("hinge");
    expect(classifyMovement("背蹲", lib)).toBe("squat");
    expect(classifyMovement("槓鈴深蹲", lib)).toBe("squat");
    expect(classifyMovement("槓鈴臥推", lib)).toBe("hpush");
    expect(classifyMovement("安全槓深蹲", lib)).toBe("squat");
    expect(classifyMovement("平板支撐", lib)).toBe("core");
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

    // Cable（滑輪）應包含滑輪下拉、坐姿繩索划船、繩索面拉、繩索三頭下壓、帕洛夫抗旋轉推舉
    const cableNames = browseExerciseCatalog("", { equipmentGroup: "cable" })
      .flatMap((g) => g.items.map((i) => i.name));
    expect(cableNames).toContain("滑輪下拉");
    expect(cableNames).toContain("坐姿繩索划船");
    expect(cableNames).toContain("繩索面拉");
    expect(cableNames).toContain("繩索三頭下壓");
    expect(cableNames).toContain("Pallof 抗旋轉推");

    // 槓鈴 + 水平推 雙重篩選只留槓鈴水平推
    const bbHpush = browseExerciseCatalog("", { equipmentGroup: "barbell", pattern: "hpush" })
      .flatMap((g) => g.items);
    expect(bbHpush.length).toBeGreaterThanOrEqual(10);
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
    expect(core).toContain("棒式");
    expect(core).toContain("Pallof 抗旋轉推");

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
