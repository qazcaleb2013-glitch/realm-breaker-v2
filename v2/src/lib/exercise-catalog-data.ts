import type { CatalogEntry } from "@/lib/exercise-catalog";

/**
 * 精簡實用健身房與健力動作庫（104 項），依六大器材分類：
 * 1. barbell（槓鈴）
 * 2. machine（器械）
 * 3. cable（Cable / 滑輪）
 * 4. dumbbell（啞鈴）
 * 5. kettlebell（壺鈴）
 * 6. other（其他：特殊槓、史密斯、徒手、彈力帶）
 */
export const EXERCISE_CATALOG_DATA: readonly CatalogEntry[] = [
  // =========================================================================
  // 1. 槓鈴（barbell，34 項）
  // =========================================================================
  // --- 深蹲 ---
  {
    id: "bb-sq-low-bar", name: "低槓深蹲", en: "Low Bar Squat",
    aliases: ["低槓", "LBBS", "比賽深蹲", "賽蹲", "背蹲", "槓鈴深蹲", "Back Squat", "BS", "SQ"],
    role: "main", isCompetition: true, equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "squat", patterns: ["squat"], reportCategory: "squat",
  },
  {
    id: "bb-sq-high-bar", name: "高槓深蹲", en: "High Bar Squat",
    aliases: ["高槓", "HBBS", "背蹲", "槓鈴深蹲", "Back Squat", "BS", "SQ"],
    role: "main", isCompetition: true, equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "squat", patterns: ["squat"], reportCategory: "squat",
  },
  {
    id: "bb-sq-front", name: "前蹲", en: "Front Squat",
    aliases: ["前蹲舉", "槓鈴前蹲", "FS"],
    role: "main", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "squat", patterns: ["squat"], reportCategory: "squat",
  },
  {
    id: "bb-sq-pause", name: "暫停深蹲", en: "Pause Squat",
    aliases: ["底部暫停深蹲", "停頓深蹲", "Paused Squat"],
    role: "main", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "squat", patterns: ["squat"], reportCategory: "squat",
  },
  {
    id: "bb-sq-box", name: "箱蹲", en: "Box Squat",
    aliases: ["箱式深蹲", "坐箱深蹲"],
    role: "main", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "squat", patterns: ["squat"], reportCategory: "squat",
  },
  {
    id: "bb-sq-tempo", name: "節奏深蹲", en: "Tempo Squat",
    aliases: ["慢速離心深蹲"],
    role: "main", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "squat", patterns: ["squat"], reportCategory: "squat",
  },
  {
    id: "bb-sq-heel-elevated", name: "腳跟墊高深蹲", en: "Heel Elevated Squat",
    aliases: ["墊高深蹲", "高腳跟深蹲"],
    role: "accessory", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "squat", patterns: ["squat"], reportCategory: "squat",
  },
  // --- 髖鉸鏈 ---
  {
    id: "bb-dl-conv", name: "傳統硬舉", en: "Conventional Deadlift",
    aliases: ["傳統", "傳統硬拉", "CVDL", "DL", "硬舉", "Deadlift"],
    role: "main", isCompetition: true, equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "hinge", patterns: ["hinge"], reportCategory: "hinge",
  },
  {
    id: "bb-dl-sumo", name: "相撲硬舉", en: "Sumo Deadlift",
    aliases: ["相撲", "相撲硬拉", "Sumo DL", "硬舉", "DL", "Deadlift"],
    role: "main", isCompetition: true, equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "hinge", patterns: ["hinge"], reportCategory: "hinge",
  },
  {
    id: "bb-dl-rdl", name: "羅馬尼亞硬舉", en: "Romanian Deadlift",
    aliases: ["RDL", "槓鈴RDL", "羅馬尼亞"],
    role: "main", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "hinge", patterns: ["hinge"], reportCategory: "hinge",
  },
  {
    id: "bb-dl-stiff-leg", name: "直腿硬舉", en: "Stiff Leg Deadlift",
    aliases: ["SLDL", "直腿", "直腿硬拉"],
    role: "main", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "hinge", patterns: ["hinge"], reportCategory: "hinge",
  },
  {
    id: "bb-dl-pause", name: "暫停硬舉", en: "Pause Deadlift",
    aliases: ["過膝暫停硬舉", "停頓硬舉", "Paused Deadlift"],
    role: "main", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "hinge", patterns: ["hinge"], reportCategory: "hinge",
  },
  {
    id: "bb-dl-deficit", name: "赤字硬舉", en: "Deficit Deadlift",
    aliases: ["墊高硬舉", "赤字傳統硬舉"],
    role: "main", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "hinge", patterns: ["hinge"], reportCategory: "hinge",
  },
  {
    id: "bb-dl-rack-pull", name: "架上拉", en: "Rack Pull",
    aliases: ["架上硬舉", "護槓拉", "高台硬舉", "區塊拉", "Block Pull"],
    role: "main", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "hinge", patterns: ["hinge"], reportCategory: "hinge",
  },
  {
    id: "bb-dl-good-morning", name: "早安式", en: "Good Morning",
    aliases: ["槓鈴早安", "早安運動", "早安式體前屈"],
    role: "accessory", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "hinge", patterns: ["hinge"], reportCategory: "hinge",
  },
  {
    id: "bb-dl-hip-thrust", name: "槓鈴臀推", en: "Barbell Hip Thrust",
    aliases: ["臀推", "髖推", "Hip Thrust"],
    role: "accessory", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "hinge", patterns: ["hinge"], reportCategory: "hinge",
  },
  // --- 水平推 ---
  {
    id: "bb-bp-comp", name: "競技臥推", en: "Competition Bench Press",
    aliases: ["賽推", "比賽臥推", "比賽推", "Comp Bench", "BP", "槓鈴臥推", "平板臥推", "臥推", "Barbell Bench Press", "觸胸臥推", "TNG臥推"],
    role: "main", isCompetition: true, equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "hpush", patterns: ["hpush"], reportCategory: "hpush",
  },
  {
    id: "bb-bp-medium", name: "中距臥推", en: "Medium Grip Bench Press",
    aliases: ["中握臥推", "中握距臥推", "槓鈴臥推", "平板臥推", "Barbell Bench Press"],
    role: "main", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "hpush", patterns: ["hpush"], reportCategory: "hpush",
  },
  {
    id: "bb-bp-close", name: "窄握臥推", en: "Close Grip Bench Press",
    aliases: ["窄距臥推", "窄推", "CGBP"],
    role: "main", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "hpush", patterns: ["hpush", "arms"], reportCategory: "hpush",
  },
  {
    id: "bb-bp-wide", name: "寬握臥推", en: "Wide Grip Bench Press",
    aliases: ["寬距臥推", "寬推"],
    role: "main", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "hpush", patterns: ["hpush"], reportCategory: "hpush",
  },
  {
    id: "bb-bp-pause", name: "暫停臥推", en: "Pause Bench Press",
    aliases: ["長暫停臥推", "停頓臥推", "2秒暫停臥推", "3秒暫停臥推"],
    role: "main", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "hpush", patterns: ["hpush"], reportCategory: "hpush",
  },
  {
    id: "bb-bp-incline", name: "上斜臥推", en: "Incline Bench Press",
    aliases: ["上斜槓鈴臥推", "上斜推"],
    role: "main", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "hpush", patterns: ["hpush"], reportCategory: "hpush",
  },
  {
    id: "bb-bp-floor", name: "地板臥推", en: "Floor Press",
    aliases: ["地板推", "槓鈴地板推"],
    role: "main", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "hpush", patterns: ["hpush", "arms"], reportCategory: "hpush",
  },
  {
    id: "bb-bp-spoto", name: "Spoto 臥推", en: "Spoto Press",
    aliases: ["Spoto推", "懸空暫停臥推"],
    role: "main", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "hpush", patterns: ["hpush"], reportCategory: "hpush",
  },
  {
    id: "bb-bp-larsen", name: "無腿臥推", en: "Larsen Press",
    aliases: ["Larsen 臥推", "拉森臥推", "舉腳臥推"],
    role: "main", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "hpush", patterns: ["hpush"], reportCategory: "hpush",
  },
  {
    id: "bb-bp-tempo", name: "節奏臥推", en: "Tempo Bench Press",
    aliases: ["慢速離心臥推"],
    role: "main", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "hpush", patterns: ["hpush"], reportCategory: "hpush",
  },
  // --- 垂直推 ---
  {
    id: "bb-vp-ohp", name: "槓鈴肩推", en: "Overhead Press",
    aliases: ["實力推", "站姿肩推", "軍事推舉", "OHP", "軍推"],
    role: "main", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "vpush", patterns: ["vpush", "shoulders"], reportCategory: "vpush",
  },
  // --- 水平拉 ---
  {
    id: "bb-hp-row", name: "槓鈴划船", en: "Barbell Row",
    aliases: ["俯身槓鈴划船", "曲體划船", "Bent Over Row"],
    role: "accessory", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "hpull", patterns: ["hpull"], reportCategory: "hpull",
  },
  {
    id: "bb-hp-pendlay", name: "潘德雷划船", en: "Pendlay Row",
    aliases: ["Pendlay 划船", "落地槓鈴划船"],
    role: "accessory", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "hpull", patterns: ["hpull"], reportCategory: "hpull",
  },
  {
    id: "bb-hp-seal", name: "海豹划船", en: "Seal Row",
    aliases: ["俯臥椅划船", "胸靠槓鈴划船"],
    role: "accessory", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "hpull", patterns: ["hpull"], reportCategory: "hpull",
  },
  // --- 手臂 / 肩膀 ---
  {
    id: "bb-arm-curl", name: "槓鈴二頭彎舉", en: "Barbell Bicep Curl",
    aliases: ["槓鈴彎舉", "二頭彎舉", "直槓彎舉"],
    role: "accessory", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "arms", patterns: ["arms"], reportCategory: "single",
  },
  {
    id: "bb-arm-ez-curl", name: "W 槓二頭彎舉", en: "EZ Bar Curl",
    aliases: ["W槓彎舉", "曲槓彎舉", "EZ槓彎舉"],
    role: "accessory", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "arms", patterns: ["arms"], reportCategory: "single",
  },
  {
    id: "bb-arm-skull", name: "仰臥槓鈴臂屈伸", en: "Skull Crusher",
    aliases: ["仰臥槓鈴三頭伸展", "碎顱者", "法式推舉", "EZ槓臂屈伸"],
    role: "accessory", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "arms", patterns: ["arms"], reportCategory: "single",
  },
  {
    id: "bb-sh-shrug", name: "槓鈴聳肩", en: "Barbell Shrug",
    aliases: ["聳肩"],
    role: "accessory", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "shoulders", patterns: ["shoulders"], reportCategory: "single",
  },

  // =========================================================================
  // 2. 器械（machine，19 項）
  // =========================================================================
  {
    id: "mc-sq-leg-press", name: "腿推", en: "Leg Press",
    aliases: ["腿推機", "45度腿推", "坐姿腿推", "倒蹬"],
    role: "accessory", equipmentGroup: "machine", equipment: "器械",
    primaryPattern: "squat", patterns: ["squat"], reportCategory: "squat",
  },
  {
    id: "mc-sq-hack", name: "哈克深蹲", en: "Hack Squat",
    aliases: ["哈克機深蹲", "機械哈克蹲"],
    role: "accessory", equipmentGroup: "machine", equipment: "器械",
    primaryPattern: "squat", patterns: ["squat"], reportCategory: "squat",
  },
  {
    id: "mc-hinge-back-ext", name: "背伸", en: "Back Extension",
    aliases: ["羅馬椅背屈伸", "45度背屈伸", "背伸展", "羅馬椅挺身", "Hyperextension"],
    role: "accessory", equipmentGroup: "machine", equipment: "器械",
    primaryPattern: "hinge", patterns: ["hinge"], reportCategory: "hinge",
  },
  {
    id: "mc-hinge-ghr", name: "GHR", en: "Glute Ham Raise",
    aliases: ["GHR 腿後屈伸", "GHD腿後屈伸", "腿後臀肌抬升"],
    role: "accessory", equipmentGroup: "machine", equipment: "器械",
    primaryPattern: "hinge", patterns: ["hinge"], reportCategory: "hinge",
  },
  {
    id: "mc-hinge-hip-thrust", name: "臀推機", en: "Hip Thrust Machine",
    aliases: ["機械臀推", "Glute Drive"],
    role: "accessory", equipmentGroup: "machine", equipment: "器械",
    primaryPattern: "hinge", patterns: ["hinge"], reportCategory: "hinge",
  },
  {
    id: "mc-hp-chest-press", name: "機械胸推", en: "Machine Chest Press",
    aliases: ["坐姿胸推機", "推胸機", "平板胸推機"],
    role: "accessory", equipmentGroup: "machine", equipment: "器械",
    primaryPattern: "hpush", patterns: ["hpush"], reportCategory: "hpush",
  },
  {
    id: "mc-hp-pec-deck", name: "蝴蝶機夾胸", en: "Pec Deck Fly",
    aliases: ["機械夾胸", "夾胸機", "胸肌飛鳥機"],
    role: "accessory", equipmentGroup: "machine", equipment: "器械",
    primaryPattern: "hpush", patterns: ["hpush"], reportCategory: "single",
  },
  {
    id: "mc-vp-shoulder-press", name: "機械肩推", en: "Machine Shoulder Press",
    aliases: ["肩推機", "坐姿肩推機"],
    role: "accessory", equipmentGroup: "machine", equipment: "器械",
    primaryPattern: "vpush", patterns: ["vpush", "shoulders"], reportCategory: "vpush",
  },
  {
    id: "mc-hp-chest-row", name: "胸靠機械划船", en: "Chest Supported Machine Row",
    aliases: ["機械划船", "坐姿胸靠划船", "划船機"],
    role: "accessory", equipmentGroup: "machine", equipment: "器械",
    primaryPattern: "hpull", patterns: ["hpull"], reportCategory: "hpull",
  },
  {
    id: "mc-vp-assisted-pullup", name: "機械輔助引體", en: "Assisted Pull Up Machine",
    aliases: ["輔助引體機"],
    role: "accessory", equipmentGroup: "machine", equipment: "器械",
    primaryPattern: "vpull", patterns: ["vpull"], reportCategory: "vpull",
  },
  {
    id: "mc-sh-reverse-pec", name: "反向蝴蝶機飛鳥", en: "Reverse Pec Deck",
    aliases: ["蝴蝶機後飛鳥", "機械後三角", "後飛鳥機"],
    role: "accessory", equipmentGroup: "machine", equipment: "器械",
    primaryPattern: "shoulders", patterns: ["shoulders", "hpull"], reportCategory: "hpull",
  },
  {
    id: "mc-arm-preacher", name: "牧師椅彎舉", en: "Preacher Curl",
    aliases: ["機械二頭彎舉", "傳教士彎舉", "二頭彎舉機"],
    role: "accessory", equipmentGroup: "machine", equipment: "器械",
    primaryPattern: "arms", patterns: ["arms"], reportCategory: "single",
  },
  {
    id: "mc-leg-ext", name: "腿伸展", en: "Leg Extension",
    aliases: ["坐姿腿伸展", "坐姿腿屈伸", "股四頭伸展", "腿屈伸機"],
    role: "accessory", equipmentGroup: "machine", equipment: "器械",
    primaryPattern: "leg_iso", patterns: ["leg_iso"], reportCategory: "single",
  },
  {
    id: "mc-leg-curl-lying", name: "俯臥腿彎舉", en: "Lying Leg Curl",
    aliases: ["俯臥腿後彎舉", "趴姿腿彎舉", "俯臥腿後勾", "腿後彎舉"],
    role: "accessory", equipmentGroup: "machine", equipment: "器械",
    primaryPattern: "leg_iso", patterns: ["leg_iso"], reportCategory: "single",
  },
  {
    id: "mc-leg-curl-seated", name: "坐姿腿彎舉", en: "Seated Leg Curl",
    aliases: ["坐姿腿後彎舉", "坐姿腿後勾", "腿後彎舉", "腿彎舉機"],
    role: "accessory", equipmentGroup: "machine", equipment: "器械",
    primaryPattern: "leg_iso", patterns: ["leg_iso"], reportCategory: "single",
  },
  {
    id: "mc-leg-abduction", name: "機械髖外展", en: "Hip Abduction Machine",
    aliases: ["坐姿髖外展", "外展機"],
    role: "accessory", equipmentGroup: "machine", equipment: "器械",
    primaryPattern: "leg_iso", patterns: ["leg_iso"], reportCategory: "single",
  },
  {
    id: "mc-leg-adduction", name: "機械髖內收", en: "Hip Adduction Machine",
    aliases: ["坐姿髖內收", "內收機"],
    role: "accessory", equipmentGroup: "machine", equipment: "器械",
    primaryPattern: "leg_iso", patterns: ["leg_iso"], reportCategory: "single",
  },
  {
    id: "mc-calf-standing", name: "站姿提踵", en: "Standing Calf Raise",
    aliases: ["站姿小腿提踵", "提踵機"],
    role: "accessory", equipmentGroup: "machine", equipment: "器械",
    primaryPattern: "calves", patterns: ["calves"], reportCategory: "single",
  },
  {
    id: "mc-calf-seated", name: "坐姿提踵", en: "Seated Calf Raise",
    aliases: ["坐姿小腿提踵", "坐姿小腿機"],
    role: "accessory", equipmentGroup: "machine", equipment: "器械",
    primaryPattern: "calves", patterns: ["calves"], reportCategory: "single",
  },

  // =========================================================================
  // 3. Cable（滑輪）（cable，13 項）
  // =========================================================================
  {
    id: "cb-vp-lat-pulldown", name: "滑輪下拉", en: "Lat Pulldown",
    aliases: ["高位下拉", "背闊下拉", "正握下拉", "寬握下拉", "Pulldown", "Cable下拉"],
    role: "accessory", equipmentGroup: "cable", equipment: "Cable",
    primaryPattern: "vpull", patterns: ["vpull"], reportCategory: "vpull",
  },
  {
    id: "cb-vp-neutral-pulldown", name: "窄握對握下拉", en: "Close Neutral Grip Pulldown",
    aliases: ["V把下拉", "窄距下拉", "對握下拉", "MAG把下拉"],
    role: "accessory", equipmentGroup: "cable", equipment: "Cable",
    primaryPattern: "vpull", patterns: ["vpull"], reportCategory: "vpull",
  },
  {
    id: "cb-vp-single-pulldown", name: "單臂滑輪下拉", en: "Single Arm Lat Pulldown",
    aliases: ["單手下拉", "跪姿單臂下拉"],
    role: "accessory", equipmentGroup: "cable", equipment: "Cable",
    primaryPattern: "vpull", patterns: ["vpull"], reportCategory: "vpull",
  },
  {
    id: "cb-hp-seated-row", name: "坐姿划船", en: "Seated Cable Row",
    aliases: ["坐姿繩索划船", "繩索划船", "滑輪划船", "Cable Row", "V把划船"],
    role: "accessory", equipmentGroup: "cable", equipment: "Cable",
    primaryPattern: "hpull", patterns: ["hpull"], reportCategory: "hpull",
  },
  {
    id: "cb-hp-single-row", name: "單臂繩索划船", en: "Single Arm Cable Row",
    aliases: ["單手滑輪划船"],
    role: "accessory", equipmentGroup: "cable", equipment: "Cable",
    primaryPattern: "hpull", patterns: ["hpull"], reportCategory: "hpull",
  },
  {
    id: "cb-hp-face-pull", name: "臉拉", en: "Face Pull",
    aliases: ["繩索面拉", "滑輪面拉", "面拉", "Cable Face Pull"],
    role: "accessory", equipmentGroup: "cable", equipment: "Cable",
    primaryPattern: "hpull", patterns: ["hpull", "shoulders"], reportCategory: "hpull",
  },
  {
    id: "cb-hp-fly-mid", name: "繩索夾胸", en: "Cable Chest Fly",
    aliases: ["滑輪夾胸", "繩索飛鳥"],
    role: "accessory", equipmentGroup: "cable", equipment: "Cable",
    primaryPattern: "hpush", patterns: ["hpush"], reportCategory: "single",
  },
  {
    id: "cb-sh-lat-raise", name: "繩索側平舉", en: "Cable Lateral Raise",
    aliases: ["滑輪側平舉", "單手繩索側平舉"],
    role: "accessory", equipmentGroup: "cable", equipment: "Cable",
    primaryPattern: "shoulders", patterns: ["shoulders"], reportCategory: "single",
  },
  {
    id: "cb-arm-pushdown", name: "三頭下壓", en: "Cable Tricep Pushdown",
    aliases: ["繩索三頭下壓", "滑輪下壓", "繩索下壓", "Tricep Pushdown"],
    role: "accessory", equipmentGroup: "cable", equipment: "Cable",
    primaryPattern: "arms", patterns: ["arms"], reportCategory: "single",
  },
  {
    id: "cb-arm-oh-ext", name: "過頭繩索三頭伸展", en: "Overhead Cable Tricep Extension",
    aliases: ["過頭三頭伸展", "三頭過頭伸展"],
    role: "accessory", equipmentGroup: "cable", equipment: "Cable",
    primaryPattern: "arms", patterns: ["arms"], reportCategory: "single",
  },
  {
    id: "cb-arm-straight-pd", name: "直臂下壓", en: "Straight Arm Pulldown",
    aliases: ["繩索直臂下壓", "直臂下拉"],
    role: "accessory", equipmentGroup: "cable", equipment: "Cable",
    primaryPattern: "arms", patterns: ["arms", "vpull"], reportCategory: "single",
  },
  {
    id: "cb-arm-curl", name: "繩索二頭彎舉", en: "Cable Bicep Curl",
    aliases: ["滑輪二頭彎舉"],
    role: "accessory", equipmentGroup: "cable", equipment: "Cable",
    primaryPattern: "arms", patterns: ["arms"], reportCategory: "single",
  },
  {
    id: "cb-core-crunch", name: "繩索捲腹", en: "Cable Crunch",
    aliases: ["跪姿繩索捲腹", "滑輪捲腹"],
    role: "accessory", equipmentGroup: "cable", equipment: "Cable",
    primaryPattern: "core", patterns: ["core"], reportCategory: "core",
  },

  // =========================================================================
  // 4. 啞鈴（dumbbell，18 項）
  // =========================================================================
  {
    id: "db-sq-goblet", name: "酒杯深蹲", en: "Goblet Squat",
    aliases: ["高腳杯深蹲", "啞鈴酒杯蹲"],
    role: "accessory", equipmentGroup: "dumbbell", equipment: "啞鈴",
    primaryPattern: "squat", patterns: ["squat"], reportCategory: "squat",
  },
  {
    id: "db-uni-bulgarian", name: "保加利亞分腿蹲", en: "Bulgarian Split Squat",
    aliases: ["保加利亞蹲", "後腳抬高分腿蹲", "分腿蹲", "BSS"],
    role: "accessory", equipmentGroup: "dumbbell", equipment: "啞鈴",
    primaryPattern: "unilateral", patterns: ["unilateral", "squat"], reportCategory: "squat",
  },
  {
    id: "db-uni-lunge", name: "弓步蹲", en: "Dumbbell Lunge",
    aliases: ["啞鈴弓步蹲", "行走弓步", "後跨弓步蹲", "箭步蹲", "弓步", "Walking Lunge"],
    role: "accessory", equipmentGroup: "dumbbell", equipment: "啞鈴",
    primaryPattern: "unilateral", patterns: ["unilateral", "squat"], reportCategory: "squat",
  },
  {
    id: "db-uni-step-up", name: "登階", en: "Step Up",
    aliases: ["負重登階", "箱上登階", "啞鈴登階"],
    role: "accessory", equipmentGroup: "dumbbell", equipment: "啞鈴",
    primaryPattern: "unilateral", patterns: ["unilateral", "squat"], reportCategory: "squat",
  },
  {
    id: "db-uni-sl-rdl", name: "單腿羅馬尼亞硬舉", en: "Single Leg RDL",
    aliases: ["單腳RDL", "單腿硬舉", "SLRDL"],
    role: "accessory", equipmentGroup: "dumbbell", equipment: "啞鈴",
    primaryPattern: "unilateral", patterns: ["unilateral", "hinge"], reportCategory: "hinge",
  },
  {
    id: "db-hinge-rdl", name: "啞鈴羅馬尼亞硬舉", en: "Dumbbell Romanian Deadlift",
    aliases: ["啞鈴RDL", "DB RDL"],
    role: "accessory", equipmentGroup: "dumbbell", equipment: "啞鈴",
    primaryPattern: "hinge", patterns: ["hinge"], reportCategory: "hinge",
  },
  {
    id: "db-hp-flat", name: "啞鈴臥推", en: "Dumbbell Bench Press",
    aliases: ["啞鈴平板臥推", "DB Bench", "平躺啞鈴推胸"],
    role: "accessory", equipmentGroup: "dumbbell", equipment: "啞鈴",
    primaryPattern: "hpush", patterns: ["hpush"], reportCategory: "hpush",
  },
  {
    id: "db-hp-incline", name: "啞鈴上斜臥推", en: "Incline Dumbbell Press",
    aliases: ["上斜啞鈴臥推", "上斜啞鈴胸推"],
    role: "accessory", equipmentGroup: "dumbbell", equipment: "啞鈴",
    primaryPattern: "hpush", patterns: ["hpush"], reportCategory: "hpush",
  },
  {
    id: "db-hp-fly", name: "啞鈴飛鳥", en: "Dumbbell Chest Fly",
    aliases: ["啞鈴平板飛鳥", "啞鈴上斜飛鳥", "平躺啞鈴夾胸", "飛鳥"],
    role: "accessory", equipmentGroup: "dumbbell", equipment: "啞鈴",
    primaryPattern: "hpush", patterns: ["hpush"], reportCategory: "single",
  },
  {
    id: "db-vp-seated", name: "啞鈴肩推", en: "Dumbbell Shoulder Press",
    aliases: ["坐姿啞鈴肩推", "站姿啞鈴肩推", "DB OHP"],
    role: "accessory", equipmentGroup: "dumbbell", equipment: "啞鈴",
    primaryPattern: "vpush", patterns: ["vpush", "shoulders"], reportCategory: "vpush",
  },
  {
    id: "db-hp-single-row", name: "啞鈴划船", en: "Dumbbell Row",
    aliases: ["單臂啞鈴划船", "單手啞鈴划船", "單手划船", "DB Row"],
    role: "accessory", equipmentGroup: "dumbbell", equipment: "啞鈴",
    primaryPattern: "hpull", patterns: ["hpull"], reportCategory: "hpull",
  },
  {
    id: "db-hp-chest-row", name: "胸靠啞鈴划船", en: "Chest Supported Dumbbell Row",
    aliases: ["斜板胸靠啞鈴划船", "俯臥上斜板划船"],
    role: "accessory", equipmentGroup: "dumbbell", equipment: "啞鈴",
    primaryPattern: "hpull", patterns: ["hpull"], reportCategory: "hpull",
  },
  {
    id: "db-hp-rear-delt", name: "俯身反向飛鳥", en: "Rear Delt Fly",
    aliases: ["俯身啞鈴反向飛鳥", "後三角飛鳥", "反向飛鳥"],
    role: "accessory", equipmentGroup: "dumbbell", equipment: "啞鈴",
    primaryPattern: "hpull", patterns: ["hpull", "shoulders"], reportCategory: "hpull",
  },
  {
    id: "db-sh-lat-raise", name: "啞鈴側平舉", en: "Dumbbell Lateral Raise",
    aliases: ["側平舉", "中束側平舉", "Lateral Raise"],
    role: "accessory", equipmentGroup: "dumbbell", equipment: "啞鈴",
    primaryPattern: "shoulders", patterns: ["shoulders"], reportCategory: "single",
  },
  {
    id: "db-arm-curl", name: "啞鈴二頭彎舉", en: "Dumbbell Bicep Curl",
    aliases: ["啞鈴彎舉", "交替彎舉", "DB Curl"],
    role: "accessory", equipmentGroup: "dumbbell", equipment: "啞鈴",
    primaryPattern: "arms", patterns: ["arms"], reportCategory: "single",
  },
  {
    id: "db-arm-hammer", name: "啞鈴鎚式彎舉", en: "Hammer Curl",
    aliases: ["啞鈴錘式彎舉", "錘式彎舉", "鎚式彎舉"],
    role: "accessory", equipmentGroup: "dumbbell", equipment: "啞鈴",
    primaryPattern: "arms", patterns: ["arms"], reportCategory: "single",
  },
  {
    id: "db-arm-oh-ext", name: "啞鈴過頭三頭伸展", en: "Dumbbell Overhead Tricep Extension",
    aliases: ["頸後三頭伸展", "坐姿啞鈴頸後臂屈伸"],
    role: "accessory", equipmentGroup: "dumbbell", equipment: "啞鈴",
    primaryPattern: "arms", patterns: ["arms"], reportCategory: "single",
  },
  {
    id: "db-core-farmers", name: "農夫走路", en: "Farmer's Walk",
    aliases: ["農夫行走", "負重行走", "啞鈴農夫走路"],
    role: "accessory", equipmentGroup: "dumbbell", equipment: "啞鈴",
    primaryPattern: "core", patterns: ["core"], reportCategory: "core",
  },

  // =========================================================================
  // 5. 壺鈴（kettlebell，3 項）
  // =========================================================================
  {
    id: "kb-hinge-swing", name: "壺鈴擺盪", en: "Kettlebell Swing",
    aliases: ["壺鈴甩盪", "KB Swing"],
    role: "accessory", equipmentGroup: "kettlebell", equipment: "壺鈴",
    primaryPattern: "hinge", patterns: ["hinge"], reportCategory: "hinge",
  },
  {
    id: "kb-sq-goblet", name: "壺鈴酒杯深蹲", en: "Kettlebell Goblet Squat",
    aliases: ["壺鈴高腳杯蹲"],
    role: "accessory", equipmentGroup: "kettlebell", equipment: "壺鈴",
    primaryPattern: "squat", patterns: ["squat"], reportCategory: "squat",
  },
  {
    id: "kb-hinge-rdl", name: "壺鈴羅馬尼亞硬舉", en: "Kettlebell RDL",
    aliases: ["壺鈴RDL", "KB RDL"],
    role: "accessory", equipmentGroup: "kettlebell", equipment: "壺鈴",
    primaryPattern: "hinge", patterns: ["hinge"], reportCategory: "hinge",
  },

  // =========================================================================
  // 6. 其他（other：特殊槓、史密斯、徒手、彈力帶，17 項）
  // =========================================================================
  // --- 特殊槓 ---
  {
    id: "sp-sq-ssb", name: "SSB 深蹲", en: "Safety Bar Squat",
    aliases: ["安全槓深蹲", "SSB深蹲", "SSB", "安全槓"],
    role: "main", equipmentGroup: "other", equipment: "特殊槓",
    primaryPattern: "squat", patterns: ["squat"], reportCategory: "squat",
  },
  {
    id: "sp-hinge-trap-dl", name: "六角槓硬舉", en: "Trap Bar Deadlift",
    aliases: ["六角槓", "Hex Bar Deadlift"],
    role: "main", equipmentGroup: "other", equipment: "特殊槓",
    primaryPattern: "hinge", patterns: ["hinge", "squat"], reportCategory: "hinge",
  },
  {
    id: "sp-hp-tbar", name: "T 槓划船", en: "T-Bar Row",
    aliases: ["T槓划船", "地雷管划船", "胸靠T槓划船"],
    role: "accessory", equipmentGroup: "other", equipment: "特殊槓",
    primaryPattern: "hpull", patterns: ["hpull"], reportCategory: "hpull",
  },
  // --- 史密斯 ---
  {
    id: "sm-sq-squat", name: "史密斯深蹲", en: "Smith Machine Squat",
    aliases: ["史密斯前移深蹲"],
    role: "accessory", equipmentGroup: "other", equipment: "史密斯",
    primaryPattern: "squat", patterns: ["squat"], reportCategory: "squat",
  },
  {
    id: "sm-hp-bench", name: "史密斯臥推", en: "Smith Machine Bench Press",
    aliases: ["史密斯平板臥推", "史密斯上斜臥推"],
    role: "accessory", equipmentGroup: "other", equipment: "史密斯",
    primaryPattern: "hpush", patterns: ["hpush"], reportCategory: "hpush",
  },
  {
    id: "sm-hinge-hip-thrust", name: "史密斯臀推", en: "Smith Machine Hip Thrust",
    aliases: ["史密斯髖推"],
    role: "accessory", equipmentGroup: "other", equipment: "史密斯",
    primaryPattern: "hinge", patterns: ["hinge"], reportCategory: "hinge",
  },
  // --- 徒手 ---
  {
    id: "bw-vp-pullup", name: "引體向上", en: "Pull Up",
    aliases: ["正握引體", "拉單槓", "寬握引體", "Pull-up"],
    role: "accessory", equipmentGroup: "other", equipment: "徒手",
    primaryPattern: "vpull", patterns: ["vpull"], reportCategory: "vpull",
  },
  {
    id: "bw-vp-chinup", name: "反握引體向上", en: "Chin Up",
    aliases: ["反手引體", "二頭引體", "Chin-up"],
    role: "accessory", equipmentGroup: "other", equipment: "徒手",
    primaryPattern: "vpull", patterns: ["vpull", "arms"], reportCategory: "vpull",
  },
  {
    id: "bw-vp-weighted-pullup", name: "負重引體向上", en: "Weighted Pull Up",
    aliases: ["加負重引體", "負重拉單槓"],
    role: "accessory", equipmentGroup: "other", equipment: "徒手",
    primaryPattern: "vpull", patterns: ["vpull"], reportCategory: "vpull",
  },
  {
    id: "bw-hp-inverted-row", name: "反向划船", en: "Inverted Row",
    aliases: ["澳式引體", "TRX划船"],
    role: "accessory", equipmentGroup: "other", equipment: "徒手",
    primaryPattern: "hpull", patterns: ["hpull"], reportCategory: "hpull",
  },
  {
    id: "bw-hp-dip", name: "雙槓撐體", en: "Dip",
    aliases: ["雙槓臂屈伸", "負重雙槓撐體", "Dips"],
    role: "accessory", equipmentGroup: "other", equipment: "徒手",
    primaryPattern: "hpush", patterns: ["hpush", "arms"], reportCategory: "hpush",
  },
  {
    id: "bw-hp-pushup", name: "伏地挺身", en: "Push Up",
    aliases: ["掌上壓", "俯臥撐", "負重伏地挺身"],
    role: "accessory", equipmentGroup: "other", equipment: "徒手",
    primaryPattern: "hpush", patterns: ["hpush"], reportCategory: "hpush",
  },
  {
    id: "bw-core-plank", name: "棒式", en: "Plank",
    aliases: ["平板支撐", "側棒式", "負重棒式"],
    role: "accessory", equipmentGroup: "other", equipment: "徒手",
    primaryPattern: "core", patterns: ["core"], reportCategory: "core",
  },
  {
    id: "bw-core-ab-wheel", name: "腹輪", en: "Ab Wheel Rollout",
    aliases: ["腹肌滾輪", "健腹輪", "滾輪", "Ab Wheel"],
    role: "accessory", equipmentGroup: "other", equipment: "徒手",
    primaryPattern: "core", patterns: ["core"], reportCategory: "core",
  },
  {
    id: "bw-core-hlr", name: "懸吊舉腿", en: "Hanging Leg Raise",
    aliases: ["吊單槓舉腿", "懸吊抬腿", "HLR"],
    role: "accessory", equipmentGroup: "other", equipment: "徒手",
    primaryPattern: "core", patterns: ["core"], reportCategory: "core",
  },
  {
    id: "bw-core-dead-bug", name: "死蟲式", en: "Dead Bug",
    aliases: ["死蟲核心"],
    role: "accessory", equipmentGroup: "other", equipment: "徒手",
    primaryPattern: "core", patterns: ["core"], reportCategory: "core",
  },
  // --- 彈力帶 ---
  {
    id: "bd-hp-pull-apart", name: "彈力帶水平拉開", en: "Band Pull Apart",
    aliases: ["彈力帶後拉", "Band Pull-Apart"],
    role: "accessory", equipmentGroup: "other", equipment: "彈力帶",
    primaryPattern: "hpull", patterns: ["hpull", "shoulders"], reportCategory: "hpull",
  },
];
