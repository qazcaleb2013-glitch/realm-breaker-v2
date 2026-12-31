import type { CatalogEntry } from "@/lib/exercise-catalog";

/**
 * 內建健身房與健力動作庫資料，依六大器材分類組織：
 * 1. barbell（槓鈴）
 * 2. machine（器械）
 * 3. cable（Cable / 滑輪）
 * 4. dumbbell（啞鈴）
 * 5. kettlebell（壺鈴）
 * 6. other（其他：徒手自體重、彈力帶、史密斯、特殊槓、雪橇）
 */
export const EXERCISE_CATALOG_DATA: readonly CatalogEntry[] = [
  // =========================================================================
  // 1. 槓鈴（barbell）
  // =========================================================================
  // --- 深蹲 ---
  {
    id: "bb-sq-low-bar", name: "低槓深蹲", en: "Low Bar Squat",
    aliases: ["低槓", "LBBS", "低槓背蹲", "比賽深蹲", "賽蹲", "背蹲", "槓鈴深蹲", "Back Squat", "BS", "SQ"],
    role: "main", isCompetition: true, equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "squat", patterns: ["squat"], reportCategory: "squat",
  },
  {
    id: "bb-sq-high-bar", name: "高槓深蹲", en: "High Bar Squat",
    aliases: ["高槓", "HBBS", "高槓背蹲", "背蹲", "槓鈴深蹲", "Back Squat", "BS", "SQ"],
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
    id: "bb-sq-heel-elevated", name: "腳跟墊高深蹲", en: "Heel Elevated Squat",
    aliases: ["墊高深蹲", "高腳跟深蹲", "Cyclist Squat"],
    role: "accessory", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "squat", patterns: ["squat"], reportCategory: "squat",
  },
  {
    id: "bb-sq-tempo", name: "節奏深蹲", en: "Tempo Squat",
    aliases: ["慢速離心深蹲", "離心控制深蹲"],
    role: "main", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "squat", patterns: ["squat"], reportCategory: "squat",
  },
  {
    id: "bb-sq-beltless", name: "無腰帶深蹲", en: "Beltless Squat",
    aliases: ["無帶深蹲", "不繫腰帶深蹲"],
    role: "main", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "squat", patterns: ["squat"], reportCategory: "squat",
  },
  {
    id: "bb-sq-pin", name: "護槓深蹲", en: "Pin Squat",
    aliases: ["針式深蹲", "銷釘深蹲", "底點啟動深蹲", "Anderson Squat"],
    role: "main", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "squat", patterns: ["squat"], reportCategory: "squat",
  },
  {
    id: "bb-sq-zercher", name: "Zercher 深蹲", en: "Zercher Squat",
    aliases: ["澤奇深蹲", "肘窩深蹲", "臂彎深蹲"],
    role: "accessory", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "squat", patterns: ["squat", "core"], reportCategory: "squat",
  },
  {
    id: "bb-sq-overhead", name: "過頭深蹲", en: "Overhead Squat",
    aliases: ["高舉深蹲", "OHS"],
    role: "accessory", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "squat", patterns: ["squat", "core"], reportCategory: "squat",
  },
  {
    id: "bb-sq-half", name: "半程深蹲", en: "Half Squat",
    aliases: ["高架深蹲", "超負荷深蹲"],
    role: "accessory", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "squat", patterns: ["squat"], reportCategory: "squat",
  },
  // --- 槓鈴單腳 / 弓步 ---
  {
    id: "bb-uni-split", name: "槓鈴分腿蹲", en: "Barbell Split Squat",
    aliases: ["背扛分腿蹲"],
    role: "accessory", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "unilateral", patterns: ["unilateral", "squat"], reportCategory: "squat",
  },
  {
    id: "bb-uni-bulgarian", name: "槓鈴保加利亞分腿蹲", en: "Barbell Bulgarian Split Squat",
    aliases: ["背扛保加利亞蹲"],
    role: "accessory", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "unilateral", patterns: ["unilateral", "squat"], reportCategory: "squat",
  },
  {
    id: "bb-uni-lunge", name: "槓鈴弓步蹲", en: "Barbell Lunge",
    aliases: ["槓鈴行走弓步", "槓鈴箭步蹲"],
    role: "accessory", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "unilateral", patterns: ["unilateral", "squat"], reportCategory: "squat",
  },
  {
    id: "bb-uni-reverse-lunge", name: "槓鈴後跨弓步蹲", en: "Barbell Reverse Lunge",
    aliases: ["槓鈴後撤步蹲"],
    role: "accessory", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "unilateral", patterns: ["unilateral", "squat"], reportCategory: "squat",
  },
  // --- 槓鈴髖鉸鏈 ---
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
    id: "bb-dl-deficit", name: "赤字硬舉", en: "Deficit Deadlift",
    aliases: ["墊高硬舉", "赤字傳統硬舉"],
    role: "main", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "hinge", patterns: ["hinge"], reportCategory: "hinge",
  },
  {
    id: "bb-dl-rack-pull", name: "架上拉", en: "Rack Pull",
    aliases: ["架上硬舉", "護槓拉"],
    role: "main", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "hinge", patterns: ["hinge"], reportCategory: "hinge",
  },
  {
    id: "bb-dl-block-pull", name: "高台硬舉", en: "Block Pull",
    aliases: ["區塊拉", "墊片硬舉", "槓片墊高硬舉"],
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
    id: "bb-dl-stiff-leg", name: "直腿硬舉", en: "Stiff Leg Deadlift",
    aliases: ["SLDL", "直腿", "直腿硬拉"],
    role: "main", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "hinge", patterns: ["hinge"], reportCategory: "hinge",
  },
  {
    id: "bb-dl-snatch-grip", name: "抓舉寬握硬舉", en: "Snatch Grip Deadlift",
    aliases: ["寬握硬舉", "SGDL"],
    role: "main", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "hinge", patterns: ["hinge"], reportCategory: "hinge",
  },
  {
    id: "bb-dl-beltless", name: "無腰帶硬舉", en: "Beltless Deadlift",
    aliases: ["無帶硬舉"],
    role: "main", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "hinge", patterns: ["hinge"], reportCategory: "hinge",
  },
  {
    id: "bb-dl-tempo", name: "節奏硬舉", en: "Tempo Deadlift",
    aliases: ["慢速離心硬舉"],
    role: "main", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "hinge", patterns: ["hinge"], reportCategory: "hinge",
  },
  {
    id: "bb-dl-good-morning", name: "槓鈴早安", en: "Good Morning",
    aliases: ["早安運動", "早安式", "早安式體前屈"],
    role: "accessory", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "hinge", patterns: ["hinge"], reportCategory: "hinge",
  },
  {
    id: "bb-dl-hip-thrust", name: "槓鈴臀推", en: "Barbell Hip Thrust",
    aliases: ["臀推", "髖推", "Hip Thrust"],
    role: "accessory", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "hinge", patterns: ["hinge"], reportCategory: "hinge",
  },
  {
    id: "bb-dl-glute-bridge", name: "槓鈴臀橋", en: "Barbell Glute Bridge",
    aliases: ["臀橋", "橋式", "Glute Bridge"],
    role: "accessory", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "hinge", patterns: ["hinge"], reportCategory: "hinge",
  },
  {
    id: "bb-dl-power-clean", name: "瞬發上膊", en: "Power Clean",
    aliases: ["爆發上膊", "高翻", "上膊"],
    role: "accessory", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "hinge", patterns: ["hinge"], reportCategory: "hinge",
  },
  // --- 槓鈴水平推 ---
  {
    id: "bb-bp-comp", name: "競技臥推", en: "Competition Bench Press",
    aliases: ["賽推", "比賽臥推", "比賽推", "Comp Bench", "BP", "槓鈴臥推", "平板臥推", "臥推", "Barbell Bench Press", "觸胸臥推", "TNG臥推"],
    role: "main", isCompetition: true, equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "hpush", patterns: ["hpush"], reportCategory: "hpush",
  },
  {
    id: "bb-bp-close", name: "窄握臥推", en: "Close Grip Bench Press",
    aliases: ["窄距臥推", "窄推", "CGBP"],
    role: "main", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "hpush", patterns: ["hpush", "arms"], reportCategory: "hpush",
  },
  {
    id: "bb-bp-medium", name: "中距臥推", en: "Medium Grip Bench Press",
    aliases: ["中握臥推", "中握距臥推", "槓鈴臥推", "平板臥推", "Barbell Bench Press"],
    role: "main", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "hpush", patterns: ["hpush"], reportCategory: "hpush",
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
    id: "bb-bp-floor", name: "地板臥推", en: "Floor Press",
    aliases: ["地板推", "槓鈴地板推"],
    role: "main", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "hpush", patterns: ["hpush", "arms"], reportCategory: "hpush",
  },
  {
    id: "bb-bp-incline", name: "上斜臥推", en: "Incline Bench Press",
    aliases: ["上斜槓鈴臥推", "上斜推"],
    role: "main", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "hpush", patterns: ["hpush"], reportCategory: "hpush",
  },
  {
    id: "bb-bp-decline", name: "下斜臥推", en: "Decline Bench Press",
    aliases: ["下斜槓鈴臥推"],
    role: "accessory", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "hpush", patterns: ["hpush"], reportCategory: "hpush",
  },
  {
    id: "bb-bp-spoto", name: "Spoto 臥推", en: "Spoto Press",
    aliases: ["Spoto推", "懸空暫停臥推", "胸前懸停臥推"],
    role: "main", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "hpush", patterns: ["hpush"], reportCategory: "hpush",
  },
  {
    id: "bb-bp-larsen", name: "Larsen 臥推", en: "Larsen Press",
    aliases: ["無腿臥推", "拉森臥推", "舉腳臥推", "無腳驅動臥推"],
    role: "main", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "hpush", patterns: ["hpush"], reportCategory: "hpush",
  },
  {
    id: "bb-bp-tempo", name: "節奏臥推", en: "Tempo Bench Press",
    aliases: ["慢速離心臥推"],
    role: "main", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "hpush", patterns: ["hpush"], reportCategory: "hpush",
  },
  {
    id: "bb-bp-pin", name: "護槓臥推", en: "Pin Bench Press",
    aliases: ["針式臥推", "底點啟動臥推"],
    role: "main", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "hpush", patterns: ["hpush"], reportCategory: "hpush",
  },
  {
    id: "bb-bp-board", name: "木板臥推", en: "Board Press",
    aliases: ["墊板臥推", "鎖定臥推"],
    role: "main", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "hpush", patterns: ["hpush", "arms"], reportCategory: "hpush",
  },
  {
    id: "bb-bp-reverse", name: "反握臥推", en: "Reverse Grip Bench Press",
    aliases: ["反手臥推"],
    role: "accessory", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "hpush", patterns: ["hpush", "arms"], reportCategory: "hpush",
  },
  // --- 槓鈴垂直推 ---
  {
    id: "bb-vp-ohp", name: "槓鈴肩推", en: "Overhead Press",
    aliases: ["實力推", "站姿肩推", "軍事推舉", "OHP", "軍推", "過頭推"],
    role: "main", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "vpush", patterns: ["vpush", "shoulders"], reportCategory: "vpush",
  },
  {
    id: "bb-vp-seated", name: "坐姿槓鈴肩推", en: "Seated Barbell Overhead Press",
    aliases: ["坐姿實力推", "坐姿軍推"],
    role: "accessory", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "vpush", patterns: ["vpush", "shoulders"], reportCategory: "vpush",
  },
  {
    id: "bb-vp-push-press", name: "借力推舉", en: "Push Press",
    aliases: ["上挺推舉", "爆發力肩推"],
    role: "accessory", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "vpush", patterns: ["vpush"], reportCategory: "vpush",
  },
  {
    id: "bb-vp-z-press", name: "地板坐姿肩推", en: "Z Press",
    aliases: ["Z 字坐姿肩推", "Z推舉"],
    role: "accessory", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "vpush", patterns: ["vpush", "core"], reportCategory: "vpush",
  },
  {
    id: "bb-vp-landmine", name: "地雷管單臂推舉", en: "Landmine Press",
    aliases: ["地雷管肩推", "砲管推舉", "半跪姿地雷管推舉"],
    role: "accessory", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "vpush", patterns: ["vpush", "shoulders"], reportCategory: "vpush",
  },
  // --- 槓鈴水平拉 ---
  {
    id: "bb-hp-row", name: "槓鈴划船", en: "Barbell Row",
    aliases: ["俯身槓鈴划船", "曲體划船", "Bent Over Row"],
    role: "accessory", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "hpull", patterns: ["hpull"], reportCategory: "hpull",
  },
  {
    id: "bb-hp-pendlay", name: "Pendlay 划船", en: "Pendlay Row",
    aliases: ["潘德雷划船", "落地槓鈴划船", "爆發力划船"],
    role: "accessory", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "hpull", patterns: ["hpull"], reportCategory: "hpull",
  },
  {
    id: "bb-hp-seal", name: "海豹划船", en: "Seal Row",
    aliases: ["俯臥椅划船", "胸靠槓鈴划船"],
    role: "accessory", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "hpull", patterns: ["hpull"], reportCategory: "hpull",
  },
  {
    id: "bb-hp-yates", name: "反握槓鈴划船", en: "Yates Row",
    aliases: ["耶茨划船", "反手槓鈴划船"],
    role: "accessory", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "hpull", patterns: ["hpull", "arms"], reportCategory: "hpull",
  },
  {
    id: "bb-hp-meadows", name: "地雷管單臂划船", en: "Meadows Row",
    aliases: ["梅多斯單臂划船", "Meadows 划船", "單手砲管划船"],
    role: "accessory", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "hpull", patterns: ["hpull"], reportCategory: "hpull",
  },
  // --- 槓鈴手臂 / 肩膀 / 核心 / 小腿 ---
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
    id: "bb-arm-rev-curl", name: "反握槓鈴彎舉", en: "Reverse Barbell Curl",
    aliases: ["前臂反握彎舉"],
    role: "accessory", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "arms", patterns: ["arms"], reportCategory: "single",
  },
  {
    id: "bb-arm-skull", name: "仰臥槓鈴三頭伸展", en: "Skull Crusher",
    aliases: ["仰臥槓鈴臂屈伸", "碎顱者", "法式推舉", "躺姿三頭伸展", "EZ槓臂屈伸"],
    role: "accessory", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "arms", patterns: ["arms"], reportCategory: "single",
  },
  {
    id: "bb-arm-jm", name: "JM 臥推", en: "JM Press",
    aliases: ["JM三頭推", "JM推舉"],
    role: "accessory", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "arms", patterns: ["arms", "hpush"], reportCategory: "single",
  },
  {
    id: "bb-sh-shrug", name: "槓鈴聳肩", en: "Barbell Shrug",
    aliases: ["聳肩", "斜方聳肩"],
    role: "accessory", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "shoulders", patterns: ["shoulders"], reportCategory: "single",
  },
  {
    id: "bb-sh-upright", name: "槓鈴直立划船", en: "Barbell Upright Row",
    aliases: ["寬握直立提拉"],
    role: "accessory", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "shoulders", patterns: ["shoulders"], reportCategory: "single",
  },
  {
    id: "bb-core-landmine-rot", name: "地雷管核心旋轉", en: "Landmine Rotation",
    aliases: ["砲管轉體", "槓鈴旋轉"],
    role: "accessory", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "core", patterns: ["core"], reportCategory: "core",
  },
  {
    id: "bb-calf-raise", name: "槓鈴站姿提踵", en: "Barbell Standing Calf Raise",
    aliases: ["背扛提踵"],
    role: "accessory", equipmentGroup: "barbell", equipment: "槓鈴",
    primaryPattern: "calves", patterns: ["calves"], reportCategory: "single",
  },

  // =========================================================================
  // 2. 器械（machine）
  // =========================================================================
  // --- 器械深蹲與下肢 ---
  {
    id: "mc-sq-leg-press", name: "腿推", en: "Leg Press",
    aliases: ["腿推機", "45度腿推", "倒蹬"],
    role: "accessory", equipmentGroup: "machine", equipment: "器械",
    primaryPattern: "squat", patterns: ["squat"], reportCategory: "squat",
  },
  {
    id: "mc-sq-horiz-leg-press", name: "水平坐姿腿推", en: "Horizontal Leg Press",
    aliases: ["坐姿腿推機"],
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
    id: "mc-sq-pendulum", name: "鐘擺深蹲", en: "Pendulum Squat",
    aliases: ["擺錘深蹲"],
    role: "accessory", equipmentGroup: "machine", equipment: "器械",
    primaryPattern: "squat", patterns: ["squat"], reportCategory: "squat",
  },
  {
    id: "mc-sq-belt", name: "腰帶深蹲", en: "Belt Squat",
    aliases: ["腰帶深蹲機", "皮帶深蹲"],
    role: "accessory", equipmentGroup: "machine", equipment: "器械",
    primaryPattern: "squat", patterns: ["squat"], reportCategory: "squat",
  },
  {
    id: "mc-sq-vsquat", name: "V 型深蹲機", en: "V-Squat Machine",
    aliases: ["V蹲", "動力深蹲機"],
    role: "accessory", equipmentGroup: "machine", equipment: "器械",
    primaryPattern: "squat", patterns: ["squat"], reportCategory: "squat",
  },
  {
    id: "mc-uni-single-leg-press", name: "單腿腿推", en: "Single Leg Press",
    aliases: ["單腳腿推"],
    role: "accessory", equipmentGroup: "machine", equipment: "器械",
    primaryPattern: "unilateral", patterns: ["unilateral", "squat"], reportCategory: "squat",
  },
  // --- 器械髖鉸鏈 ---
  {
    id: "mc-hinge-back-ext", name: "羅馬椅背屈伸", en: "45 Degree Back Extension",
    aliases: ["45度背屈伸", "背伸展", "羅馬椅挺身", "Hyperextension"],
    role: "accessory", equipmentGroup: "machine", equipment: "器械",
    primaryPattern: "hinge", patterns: ["hinge"], reportCategory: "hinge",
  },
  {
    id: "mc-hinge-reverse-hyper", name: "反向背屈伸", en: "Reverse Hyperextension",
    aliases: ["反向挺身", "Reverse Hyper"],
    role: "accessory", equipmentGroup: "machine", equipment: "器械",
    primaryPattern: "hinge", patterns: ["hinge"], reportCategory: "hinge",
  },
  {
    id: "mc-hinge-ghr", name: "GHR 腿後屈伸", en: "Glute Ham Raise",
    aliases: ["腿後臀肌抬升", "GHR", "GHD腿後屈伸"],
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
    id: "mc-hinge-glute-kickback", name: "機械臀部後踢", en: "Glute Kickback Machine",
    aliases: ["機械後踢臀", "後踢機", "臀大肌後蹬機"],
    role: "accessory", equipmentGroup: "machine", equipment: "器械",
    primaryPattern: "hinge", patterns: ["hinge"], reportCategory: "hinge",
  },
  // --- 器械推類 ---
  {
    id: "mc-hp-chest-press", name: "機械胸推", en: "Machine Chest Press",
    aliases: ["坐姿胸推機", "推胸機", "平板胸推機"],
    role: "accessory", equipmentGroup: "machine", equipment: "器械",
    primaryPattern: "hpush", patterns: ["hpush"], reportCategory: "hpush",
  },
  {
    id: "mc-hp-incline-chest", name: "上斜機械胸推", en: "Incline Machine Chest Press",
    aliases: ["上斜胸推機", "悍馬上斜推胸"],
    role: "accessory", equipmentGroup: "machine", equipment: "器械",
    primaryPattern: "hpush", patterns: ["hpush"], reportCategory: "hpush",
  },
  {
    id: "mc-hp-decline-chest", name: "下斜機械胸推", en: "Decline Machine Chest Press",
    aliases: ["下斜胸推機", "悍馬下斜推胸"],
    role: "accessory", equipmentGroup: "machine", equipment: "器械",
    primaryPattern: "hpush", patterns: ["hpush"], reportCategory: "hpush",
  },
  {
    id: "mc-hp-converging", name: "坐姿收攏胸推機", en: "Converging Chest Press",
    aliases: ["內收軌道胸推機", "向心收攏胸推機", "等張胸推機"],
    role: "accessory", equipmentGroup: "machine", equipment: "器械",
    primaryPattern: "hpush", patterns: ["hpush"], reportCategory: "hpush",
  },
  {
    id: "mc-hp-pec-deck", name: "蝴蝶機夾胸", en: "Pec Deck Fly",
    aliases: ["機械夾胸", "胸肌飛鳥機"],
    role: "accessory", equipmentGroup: "machine", equipment: "器械",
    primaryPattern: "hpush", patterns: ["hpush"], reportCategory: "single",
  },
  {
    id: "mc-hp-seated-dip", name: "坐姿機械撐體", en: "Seated Dip Machine",
    aliases: ["下壓撐體機", "機械雙槓"],
    role: "accessory", equipmentGroup: "machine", equipment: "器械",
    primaryPattern: "hpush", patterns: ["hpush", "arms"], reportCategory: "hpush",
  },
  {
    id: "mc-vp-shoulder-press", name: "機械肩推", en: "Machine Shoulder Press",
    aliases: ["肩推機", "坐姿肩推機"],
    role: "accessory", equipmentGroup: "machine", equipment: "器械",
    primaryPattern: "vpush", patterns: ["vpush", "shoulders"], reportCategory: "vpush",
  },
  // --- 器械拉類 ---
  {
    id: "mc-hp-chest-row", name: "胸靠機械划船", en: "Chest Supported Machine Row",
    aliases: ["機械划船", "坐姿胸靠划船", "划船機"],
    role: "accessory", equipmentGroup: "machine", equipment: "器械",
    primaryPattern: "hpull", patterns: ["hpull"], reportCategory: "hpull",
  },
  {
    id: "mc-hp-high-row", name: "高位機械划船", en: "High Row Machine",
    aliases: ["悍馬高位划船", "上背划船機"],
    role: "accessory", equipmentGroup: "machine", equipment: "器械",
    primaryPattern: "hpull", patterns: ["hpull"], reportCategory: "hpull",
  },
  {
    id: "mc-hp-low-row", name: "低位機械划船", en: "Low Row Machine",
    aliases: ["悍馬低位划船", "背闊划船機"],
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
    id: "mc-vp-pulldown", name: "插片機械下拉", en: "Plate Loaded Lat Pulldown",
    aliases: ["機械背闊下拉", "悍馬下拉機", "插片下拉機", "機械下拉"],
    role: "accessory", equipmentGroup: "machine", equipment: "器械",
    primaryPattern: "vpull", patterns: ["vpull"], reportCategory: "vpull",
  },
  {
    id: "mc-vp-pullover", name: "機械上拉", en: "Pullover Machine",
    aliases: ["機械仰臥上拉", "背闊上拉機", "諾德士上拉機"],
    role: "accessory", equipmentGroup: "machine", equipment: "器械",
    primaryPattern: "vpull", patterns: ["vpull"], reportCategory: "vpull",
  },
  // --- 器械肩膀 / 手臂 / 核心 / 腿部孤立 / 小腿 ---
  {
    id: "mc-sh-lat-raise", name: "機械側平舉", en: "Machine Lateral Raise",
    aliases: ["側平舉機"],
    role: "accessory", equipmentGroup: "machine", equipment: "器械",
    primaryPattern: "shoulders", patterns: ["shoulders"], reportCategory: "single",
  },
  {
    id: "mc-sh-reverse-pec", name: "反向蝴蝶機飛鳥", en: "Reverse Pec Deck",
    aliases: ["蝴蝶機後飛鳥", "機械後三角", "後飛鳥機"],
    role: "accessory", equipmentGroup: "machine", equipment: "器械",
    primaryPattern: "shoulders", patterns: ["shoulders", "hpull"], reportCategory: "hpull",
  },
  {
    id: "mc-sh-shrug", name: "機械聳肩", en: "Machine Shrug",
    aliases: ["聳肩機"],
    role: "accessory", equipmentGroup: "machine", equipment: "器械",
    primaryPattern: "shoulders", patterns: ["shoulders"], reportCategory: "single",
  },
  {
    id: "mc-arm-preacher", name: "機械二頭彎舉", en: "Preacher Curl Machine",
    aliases: ["牧師椅彎舉", "傳教士彎舉", "二頭彎舉機"],
    role: "accessory", equipmentGroup: "machine", equipment: "器械",
    primaryPattern: "arms", patterns: ["arms"], reportCategory: "single",
  },
  {
    id: "mc-arm-tricep-ext", name: "機械三頭伸展", en: "Machine Tricep Extension",
    aliases: ["三頭伸展機", "坐姿三頭機"],
    role: "accessory", equipmentGroup: "machine", equipment: "器械",
    primaryPattern: "arms", patterns: ["arms"], reportCategory: "single",
  },
  {
    id: "mc-core-crunch", name: "機械捲腹", en: "Abdominal Crunch Machine",
    aliases: ["腹肌機", "坐姿捲腹機"],
    role: "accessory", equipmentGroup: "machine", equipment: "器械",
    primaryPattern: "core", patterns: ["core"], reportCategory: "core",
  },
  {
    id: "mc-core-torso-rot", name: "機械軀幹旋轉", en: "Torso Rotation Machine",
    aliases: ["轉腰機", "腹斜肌旋轉機"],
    role: "accessory", equipmentGroup: "machine", equipment: "器械",
    primaryPattern: "core", patterns: ["core"], reportCategory: "core",
  },
  {
    id: "mc-leg-ext", name: "坐姿腿伸展", en: "Leg Extension",
    aliases: ["坐姿腿屈伸", "腿伸展", "股四頭伸展", "腿屈伸機"],
    role: "accessory", equipmentGroup: "machine", equipment: "器械",
    primaryPattern: "leg_iso", patterns: ["leg_iso"], reportCategory: "single",
  },
  {
    id: "mc-leg-curl-lying", name: "俯臥腿後彎舉", en: "Lying Leg Curl",
    aliases: ["俯臥腿彎舉", "趴姿腿彎舉", "俯臥腿後勾"],
    role: "accessory", equipmentGroup: "machine", equipment: "器械",
    primaryPattern: "leg_iso", patterns: ["leg_iso"], reportCategory: "single",
  },
  {
    id: "mc-leg-curl-seated", name: "坐姿腿後彎舉", en: "Seated Leg Curl",
    aliases: ["坐姿腿彎舉", "坐姿腿後勾", "腿彎舉機"],
    role: "accessory", equipmentGroup: "machine", equipment: "器械",
    primaryPattern: "leg_iso", patterns: ["leg_iso"], reportCategory: "single",
  },
  {
    id: "mc-leg-curl-standing", name: "站姿單腿後彎舉", en: "Standing Single Leg Curl",
    aliases: ["站姿單腿彎舉", "站姿腿後勾"],
    role: "accessory", equipmentGroup: "machine", equipment: "器械",
    primaryPattern: "leg_iso", patterns: ["leg_iso", "unilateral"], reportCategory: "single",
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
    aliases: ["站姿小腿提踵", "站姿小腿機"],
    role: "accessory", equipmentGroup: "machine", equipment: "器械",
    primaryPattern: "calves", patterns: ["calves"], reportCategory: "single",
  },
  {
    id: "mc-calf-seated", name: "坐姿提踵", en: "Seated Calf Raise",
    aliases: ["坐姿小腿提踵", "坐姿小腿機"],
    role: "accessory", equipmentGroup: "machine", equipment: "器械",
    primaryPattern: "calves", patterns: ["calves"], reportCategory: "single",
  },
  {
    id: "mc-calf-leg-press", name: "腿推機提踵", en: "Leg Press Calf Raise",
    aliases: ["小腿推舉"],
    role: "accessory", equipmentGroup: "machine", equipment: "器械",
    primaryPattern: "calves", patterns: ["calves"], reportCategory: "single",
  },

  // =========================================================================
  // 3. Cable（滑輪）（cable）
  // =========================================================================
  // --- Cable 垂直拉 ---
  {
    id: "cb-vp-lat-pulldown", name: "滑輪下拉", en: "Lat Pulldown",
    aliases: ["高位下拉", "背闊下拉", "正握下拉", "Pulldown", "Cable下拉"],
    role: "accessory", equipmentGroup: "cable", equipment: "Cable",
    primaryPattern: "vpull", patterns: ["vpull"], reportCategory: "vpull",
  },
  {
    id: "cb-vp-wide-pulldown", name: "寬距滑輪下拉", en: "Wide Grip Lat Pulldown",
    aliases: ["寬握下拉"],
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
    id: "cb-vp-underhand-pulldown", name: "反握滑輪下拉", en: "Underhand Lat Pulldown",
    aliases: ["反手高位下拉", "反握下拉"],
    role: "accessory", equipmentGroup: "cable", equipment: "Cable",
    primaryPattern: "vpull", patterns: ["vpull", "arms"], reportCategory: "vpull",
  },
  {
    id: "cb-vp-single-pulldown", name: "單臂滑輪下拉", en: "Single Arm Lat Pulldown",
    aliases: ["單手下拉", "跪姿單臂下拉"],
    role: "accessory", equipmentGroup: "cable", equipment: "Cable",
    primaryPattern: "vpull", patterns: ["vpull"], reportCategory: "vpull",
  },
  {
    id: "cb-vp-iliac-pulldown", name: "單臂坐姿下拉", en: "Single Arm Iliac Lat Pulldown",
    aliases: ["單臂坐姿背闊下拉", "髂骨背闊下拉", "側向單臂下拉"],
    role: "accessory", equipmentGroup: "cable", equipment: "Cable",
    primaryPattern: "vpull", patterns: ["vpull"], reportCategory: "vpull",
  },
  // --- Cable 水平拉 ---
  {
    id: "cb-hp-seated-row", name: "坐姿繩索划船", en: "Seated Cable Row",
    aliases: ["繩索划船", "滑輪划船", "坐姿划船", "Cable Row", "V把划船"],
    role: "accessory", equipmentGroup: "cable", equipment: "Cable",
    primaryPattern: "hpull", patterns: ["hpull"], reportCategory: "hpull",
  },
  {
    id: "cb-hp-wide-row", name: "寬距坐姿划船", en: "Wide Grip Seated Cable Row",
    aliases: ["寬握划船", "上背繩索划船", "寬把划船"],
    role: "accessory", equipmentGroup: "cable", equipment: "Cable",
    primaryPattern: "hpull", patterns: ["hpull"], reportCategory: "hpull",
  },
  {
    id: "cb-hp-single-row", name: "單臂繩索划船", en: "Single Arm Cable Row",
    aliases: ["單手滑輪划船", "半跪姿單臂划船"],
    role: "accessory", equipmentGroup: "cable", equipment: "Cable",
    primaryPattern: "hpull", patterns: ["hpull"], reportCategory: "hpull",
  },
  {
    id: "cb-hp-high-to-low-row", name: "高位單臂繩索划船", en: "High to Low Cable Row",
    aliases: ["高拉背闊划船", "斜下拉划船"],
    role: "accessory", equipmentGroup: "cable", equipment: "Cable",
    primaryPattern: "hpull", patterns: ["hpull", "vpull"], reportCategory: "hpull",
  },
  {
    id: "cb-hp-face-pull", name: "繩索面拉", en: "Cable Face Pull",
    aliases: ["臉拉", "滑輪面拉", "面拉", "Face Pull"],
    role: "accessory", equipmentGroup: "cable", equipment: "Cable",
    primaryPattern: "hpull", patterns: ["hpull", "shoulders"], reportCategory: "hpull",
  },
  {
    id: "cb-hp-rear-delt", name: "繩索交叉後三角飛鳥", en: "Cable Rear Delt Fly",
    aliases: ["滑輪後飛鳥", "繩索反向飛鳥"],
    role: "accessory", equipmentGroup: "cable", equipment: "Cable",
    primaryPattern: "hpull", patterns: ["hpull", "shoulders"], reportCategory: "hpull",
  },
  // --- Cable 水平推 / 胸肌 ---
  {
    id: "cb-hp-fly-mid", name: "繩索夾胸", en: "Cable Chest Fly",
    aliases: ["滑輪夾胸", "繩索胸飛鳥", "中位夾胸"],
    role: "accessory", equipmentGroup: "cable", equipment: "Cable",
    primaryPattern: "hpush", patterns: ["hpush"], reportCategory: "single",
  },
  {
    id: "cb-hp-fly-high-low", name: "高位繩索下夾胸", en: "High to Low Cable Fly",
    aliases: ["下胸夾胸", "高位下斜夾胸"],
    role: "accessory", equipmentGroup: "cable", equipment: "Cable",
    primaryPattern: "hpush", patterns: ["hpush"], reportCategory: "single",
  },
  {
    id: "cb-hp-fly-low-high", name: "低位繩索上夾胸", en: "Low to High Cable Fly",
    aliases: ["上胸夾胸", "低位上斜夾胸"],
    role: "accessory", equipmentGroup: "cable", equipment: "Cable",
    primaryPattern: "hpush", patterns: ["hpush"], reportCategory: "single",
  },
  {
    id: "cb-hp-chest-press", name: "站姿繩索推胸", en: "Standing Cable Chest Press",
    aliases: ["滑輪推胸", "單臂繩索推胸"],
    role: "accessory", equipmentGroup: "cable", equipment: "Cable",
    primaryPattern: "hpush", patterns: ["hpush"], reportCategory: "hpush",
  },
  // --- Cable 肩膀 ---
  {
    id: "cb-sh-lat-raise", name: "繩索側平舉", en: "Cable Lateral Raise",
    aliases: ["滑輪側平舉", "單手繩索側平舉"],
    role: "accessory", equipmentGroup: "cable", equipment: "Cable",
    primaryPattern: "shoulders", patterns: ["shoulders"], reportCategory: "single",
  },
  {
    id: "cb-sh-behind-lat", name: "背後繩索側平舉", en: "Behind the Back Cable Lateral Raise",
    aliases: ["身後滑輪側平舉"],
    role: "accessory", equipmentGroup: "cable", equipment: "Cable",
    primaryPattern: "shoulders", patterns: ["shoulders"], reportCategory: "single",
  },
  {
    id: "cb-sh-front-raise", name: "繩索前平舉", en: "Cable Front Raise",
    aliases: ["滑輪前平舉"],
    role: "accessory", equipmentGroup: "cable", equipment: "Cable",
    primaryPattern: "shoulders", patterns: ["shoulders"], reportCategory: "single",
  },
  {
    id: "cb-sh-y-raise", name: "繩索 Y 字上舉", en: "Cable Y Raise",
    aliases: ["滑輪Y平舉", "下斜方Y字舉"],
    role: "accessory", equipmentGroup: "cable", equipment: "Cable",
    primaryPattern: "shoulders", patterns: ["shoulders"], reportCategory: "single",
  },
  {
    id: "cb-sh-upright", name: "繩索直立划船", en: "Cable Upright Row",
    aliases: ["滑輪直立提拉"],
    role: "accessory", equipmentGroup: "cable", equipment: "Cable",
    primaryPattern: "shoulders", patterns: ["shoulders"], reportCategory: "single",
  },
  {
    id: "cb-sh-ext-rot", name: "繩索肩外旋", en: "Cable External Rotation",
    aliases: ["旋轉肌外旋", "肩袖外旋"],
    role: "accessory", equipmentGroup: "cable", equipment: "Cable",
    primaryPattern: "shoulders", patterns: ["shoulders"], reportCategory: "single",
  },
  // --- Cable 手臂 ---
  {
    id: "cb-arm-pushdown", name: "繩索三頭下壓", en: "Cable Tricep Pushdown",
    aliases: ["三頭下壓", "滑輪下壓", "繩索下壓", "Tricep Pushdown"],
    role: "accessory", equipmentGroup: "cable", equipment: "Cable",
    primaryPattern: "arms", patterns: ["arms"], reportCategory: "single",
  },
  {
    id: "cb-arm-single-pushdown", name: "單臂繩索三頭下壓", en: "Single Arm Cable Tricep Pushdown",
    aliases: ["單手三頭下壓"],
    role: "accessory", equipmentGroup: "cable", equipment: "Cable",
    primaryPattern: "arms", patterns: ["arms"], reportCategory: "single",
  },
  {
    id: "cb-arm-oh-ext", name: "過頭繩索三頭伸展", en: "Overhead Cable Tricep Extension",
    aliases: ["過頭三頭伸展", "法式繩索伸展", "三頭過頭伸展"],
    role: "accessory", equipmentGroup: "cable", equipment: "Cable",
    primaryPattern: "arms", patterns: ["arms"], reportCategory: "single",
  },
  {
    id: "cb-arm-katana", name: "繩索交叉三頭伸展", en: "Cable Crossbody Tricep Extension",
    aliases: ["武士刀三頭伸展", "Katana伸展"],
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
    aliases: ["滑輪二頭彎舉", "直把繩索彎舉"],
    role: "accessory", equipmentGroup: "cable", equipment: "Cable",
    primaryPattern: "arms", patterns: ["arms"], reportCategory: "single",
  },
  {
    id: "cb-arm-bayesian", name: "Bayesian 滑輪彎舉", en: "Bayesian Cable Curl",
    aliases: ["貝葉斯繩索彎舉", "背後拉長二頭彎舉", "背向繩索彎舉"],
    role: "accessory", equipmentGroup: "cable", equipment: "Cable",
    primaryPattern: "arms", patterns: ["arms"], reportCategory: "single",
  },
  {
    id: "cb-arm-hammer", name: "繩索鎚式彎舉", en: "Cable Rope Hammer Curl",
    aliases: ["繩索錘式彎舉", "粗繩錘式彎舉", "滑輪錘式彎舉", "滑輪鎚式彎舉"],
    role: "accessory", equipmentGroup: "cable", equipment: "Cable",
    primaryPattern: "arms", patterns: ["arms"], reportCategory: "single",
  },
  {
    id: "cb-arm-high-curl", name: "高位雙臂繩索彎舉", en: "High Cable Bicep Curl",
    aliases: ["十字高位彎舉"],
    role: "accessory", equipmentGroup: "cable", equipment: "Cable",
    primaryPattern: "arms", patterns: ["arms"], reportCategory: "single",
  },
  // --- Cable 下肢與髖鉸鏈 ---
  {
    id: "cb-hinge-pull-through", name: "滑輪髖伸前推", en: "Cable Pull Through",
    aliases: ["繩索跨下後拉", "滑輪髖鉸鏈", "胯下繩索前頂", "Pull Through"],
    role: "accessory", equipmentGroup: "cable", equipment: "Cable",
    primaryPattern: "hinge", patterns: ["hinge"], reportCategory: "hinge",
  },
  {
    id: "cb-hinge-rdl", name: "繩索羅馬尼亞硬舉", en: "Cable Romanian Deadlift",
    aliases: ["滑輪RDL"],
    role: "accessory", equipmentGroup: "cable", equipment: "Cable",
    primaryPattern: "hinge", patterns: ["hinge"], reportCategory: "hinge",
  },
  {
    id: "cb-hinge-kickback", name: "滑輪臀部後踢", en: "Cable Glute Kickback",
    aliases: ["繩索後踢臀", "踝帶後踢", "滑輪後抬腿"],
    role: "accessory", equipmentGroup: "cable", equipment: "Cable",
    primaryPattern: "hinge", patterns: ["hinge"], reportCategory: "hinge",
  },
  {
    id: "cb-leg-abduction", name: "繩索側抬腿髖外展", en: "Cable Hip Abduction",
    aliases: ["踝帶髖外展"],
    role: "accessory", equipmentGroup: "cable", equipment: "Cable",
    primaryPattern: "leg_iso", patterns: ["leg_iso"], reportCategory: "single",
  },
  {
    id: "cb-leg-adduction", name: "繩索髖內收", en: "Cable Hip Adduction",
    aliases: ["踝帶髖內收"],
    role: "accessory", equipmentGroup: "cable", equipment: "Cable",
    primaryPattern: "leg_iso", patterns: ["leg_iso"], reportCategory: "single",
  },
  // --- Cable 核心 ---
  {
    id: "cb-core-pallof", name: "Pallof 抗旋轉推", en: "Pallof Press",
    aliases: ["帕洛夫抗旋轉推舉", "抗旋轉推舉", "繩索抗旋轉", "Pallof"],
    role: "accessory", equipmentGroup: "cable", equipment: "Cable",
    primaryPattern: "core", patterns: ["core"], reportCategory: "core",
  },
  {
    id: "cb-core-crunch", name: "繩索捲腹", en: "Cable Crunch",
    aliases: ["跪姿繩索捲腹", "滑輪捲腹"],
    role: "accessory", equipmentGroup: "cable", equipment: "Cable",
    primaryPattern: "core", patterns: ["core"], reportCategory: "core",
  },
  {
    id: "cb-core-woodchop-hl", name: "滑輪高到低轉體", en: "High to Low Cable Woodchop",
    aliases: ["繩索高位砍柴", "滑輪砍柴", "斜向抗旋轉砍柴", "Woodchopper"],
    role: "accessory", equipmentGroup: "cable", equipment: "Cable",
    primaryPattern: "core", patterns: ["core"], reportCategory: "core",
  },
  {
    id: "cb-core-woodchop-lh", name: "滑輪低到高轉體", en: "Low to High Cable Woodchop",
    aliases: ["繩索低位上砍", "低位斜拉轉體"],
    role: "accessory", equipmentGroup: "cable", equipment: "Cable",
    primaryPattern: "core", patterns: ["core"], reportCategory: "core",
  },

  // =========================================================================
  // 4. 啞鈴（dumbbell）
  // =========================================================================
  // --- 啞鈴深蹲 / 單腳 ---
  {
    id: "db-sq-goblet", name: "酒杯深蹲", en: "Goblet Squat",
    aliases: ["高腳杯深蹲", "啞鈴酒杯蹲"],
    role: "accessory", equipmentGroup: "dumbbell", equipment: "啞鈴",
    primaryPattern: "squat", patterns: ["squat"], reportCategory: "squat",
  },
  {
    id: "db-sq-front", name: "雙啞鈴前蹲", en: "Dumbbell Front Squat",
    aliases: ["啞鈴深蹲"],
    role: "accessory", equipmentGroup: "dumbbell", equipment: "啞鈴",
    primaryPattern: "squat", patterns: ["squat"], reportCategory: "squat",
  },
  {
    id: "db-sq-sumo", name: "啞鈴相撲深蹲", en: "Dumbbell Sumo Squat",
    aliases: ["啞鈴寬距深蹲"],
    role: "accessory", equipmentGroup: "dumbbell", equipment: "啞鈴",
    primaryPattern: "squat", patterns: ["squat"], reportCategory: "squat",
  },
  {
    id: "db-uni-bulgarian", name: "保加利亞分腿蹲", en: "Bulgarian Split Squat",
    aliases: ["保加利亞蹲", "後腳抬高分腿蹲", "BSS", "RFESS"],
    role: "accessory", equipmentGroup: "dumbbell", equipment: "啞鈴",
    primaryPattern: "unilateral", patterns: ["unilateral", "squat"], reportCategory: "squat",
  },
  {
    id: "db-uni-split", name: "分腿蹲", en: "Split Squat",
    aliases: ["靜態分腿蹲", "啞鈴分腿蹲"],
    role: "accessory", equipmentGroup: "dumbbell", equipment: "啞鈴",
    primaryPattern: "unilateral", patterns: ["unilateral", "squat"], reportCategory: "squat",
  },
  {
    id: "db-uni-lunge", name: "啞鈴弓步蹲", en: "Dumbbell Lunge",
    aliases: ["行走弓步", "箭步蹲", "弓步走", "Walking Lunge"],
    role: "accessory", equipmentGroup: "dumbbell", equipment: "啞鈴",
    primaryPattern: "unilateral", patterns: ["unilateral", "squat"], reportCategory: "squat",
  },
  {
    id: "db-uni-reverse-lunge", name: "後跨弓步蹲", en: "Reverse Lunge",
    aliases: ["向後弓步", "後撤箭步蹲"],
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
    id: "db-uni-cossack", name: "啞鈴哥薩克蹲", en: "Dumbbell Cossack Squat",
    aliases: ["側弓步蹲", "哥薩克側蹲"],
    role: "accessory", equipmentGroup: "dumbbell", equipment: "啞鈴",
    primaryPattern: "unilateral", patterns: ["unilateral", "squat"], reportCategory: "squat",
  },
  {
    id: "db-uni-sl-rdl", name: "單腿羅馬尼亞硬舉", en: "Single Leg RDL",
    aliases: ["單腳RDL", "單腿硬舉", "SLRDL"],
    role: "accessory", equipmentGroup: "dumbbell", equipment: "啞鈴",
    primaryPattern: "unilateral", patterns: ["unilateral", "hinge"], reportCategory: "hinge",
  },
  // --- 啞鈴髖鉸鏈 ---
  {
    id: "db-hinge-rdl", name: "啞鈴羅馬尼亞硬舉", en: "Dumbbell Romanian Deadlift",
    aliases: ["啞鈴RDL", "DB RDL"],
    role: "accessory", equipmentGroup: "dumbbell", equipment: "啞鈴",
    primaryPattern: "hinge", patterns: ["hinge"], reportCategory: "hinge",
  },
  {
    id: "db-hinge-sldl", name: "啞鈴直腿硬舉", en: "Dumbbell Stiff Leg Deadlift",
    aliases: ["DB SLDL"],
    role: "accessory", equipmentGroup: "dumbbell", equipment: "啞鈴",
    primaryPattern: "hinge", patterns: ["hinge"], reportCategory: "hinge",
  },
  {
    id: "db-hinge-b-stance", name: "啞鈴錯步 RDL", en: "B-Stance Dumbbell RDL",
    aliases: ["啞鈴分腳站姿硬舉", "B站姿RDL", "錯步RDL"],
    role: "accessory", equipmentGroup: "dumbbell", equipment: "啞鈴",
    primaryPattern: "hinge", patterns: ["hinge", "unilateral"], reportCategory: "hinge",
  },
  // --- 啞鈴水平推 ---
  {
    id: "db-hp-flat", name: "啞鈴平板臥推", en: "Dumbbell Bench Press",
    aliases: ["啞鈴臥推", "DB Bench", "平躺啞鈴推胸"],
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
    id: "db-hp-decline", name: "啞鈴下斜臥推", en: "Decline Dumbbell Press",
    aliases: ["下斜啞鈴胸推"],
    role: "accessory", equipmentGroup: "dumbbell", equipment: "啞鈴",
    primaryPattern: "hpush", patterns: ["hpush"], reportCategory: "hpush",
  },
  {
    id: "db-hp-neutral", name: "對握啞鈴臥推", en: "Neutral Grip Dumbbell Press",
    aliases: ["窄距啞鈴臥推", "平行握啞鈴推胸"],
    role: "accessory", equipmentGroup: "dumbbell", equipment: "啞鈴",
    primaryPattern: "hpush", patterns: ["hpush", "arms"], reportCategory: "hpush",
  },
  {
    id: "db-hp-floor", name: "啞鈴地板臥推", en: "Dumbbell Floor Press",
    aliases: ["啞鈴地板推"],
    role: "accessory", equipmentGroup: "dumbbell", equipment: "啞鈴",
    primaryPattern: "hpush", patterns: ["hpush", "arms"], reportCategory: "hpush",
  },
  {
    id: "db-hp-fly", name: "啞鈴平板飛鳥", en: "Dumbbell Chest Fly",
    aliases: ["啞鈴飛鳥", "平躺啞鈴夾胸"],
    role: "accessory", equipmentGroup: "dumbbell", equipment: "啞鈴",
    primaryPattern: "hpush", patterns: ["hpush"], reportCategory: "single",
  },
  {
    id: "db-hp-incline-fly", name: "啞鈴上斜飛鳥", en: "Incline Dumbbell Fly",
    aliases: ["上斜啞鈴夾胸"],
    role: "accessory", equipmentGroup: "dumbbell", equipment: "啞鈴",
    primaryPattern: "hpush", patterns: ["hpush"], reportCategory: "single",
  },
  {
    id: "db-hp-pullover", name: "啞鈴過頭上拉", en: "Dumbbell Pullover",
    aliases: ["啞鈴仰臥上拉", "仰臥啞鈴過頭拉"],
    role: "accessory", equipmentGroup: "dumbbell", equipment: "啞鈴",
    primaryPattern: "vpull", patterns: ["vpull", "hpush"], reportCategory: "vpull",
  },
  // --- 啞鈴垂直推 ---
  {
    id: "db-vp-seated", name: "坐姿啞鈴肩推", en: "Seated Dumbbell Shoulder Press",
    aliases: ["啞鈴肩推", "坐姿啞鈴推舉", "DB OHP"],
    role: "accessory", equipmentGroup: "dumbbell", equipment: "啞鈴",
    primaryPattern: "vpush", patterns: ["vpush", "shoulders"], reportCategory: "vpush",
  },
  {
    id: "db-vp-standing", name: "站姿啞鈴肩推", en: "Standing Dumbbell Shoulder Press",
    aliases: ["單臂啞鈴肩推"],
    role: "accessory", equipmentGroup: "dumbbell", equipment: "啞鈴",
    primaryPattern: "vpush", patterns: ["vpush", "shoulders"], reportCategory: "vpush",
  },
  {
    id: "db-vp-arnold", name: "阿諾肩推", en: "Arnold Press",
    aliases: ["阿諾推舉"],
    role: "accessory", equipmentGroup: "dumbbell", equipment: "啞鈴",
    primaryPattern: "vpush", patterns: ["vpush", "shoulders"], reportCategory: "vpush",
  },
  // --- 啞鈴水平拉 ---
  {
    id: "db-hp-single-row", name: "單臂啞鈴划船", en: "Single Arm Dumbbell Row",
    aliases: ["單手啞鈴划船", "啞鈴划船", "單手划船", "DB Row"],
    role: "accessory", equipmentGroup: "dumbbell", equipment: "啞鈴",
    primaryPattern: "hpull", patterns: ["hpull"], reportCategory: "hpull",
  },
  {
    id: "db-hp-chest-row", name: "斜板胸靠啞鈴划船", en: "Chest Supported Dumbbell Row",
    aliases: ["俯臥上斜板划船", "雙手啞鈴胸靠划船"],
    role: "accessory", equipmentGroup: "dumbbell", equipment: "啞鈴",
    primaryPattern: "hpull", patterns: ["hpull"], reportCategory: "hpull",
  },
  {
    id: "db-hp-bent-row", name: "俯身雙手啞鈴划船", en: "Bent Over Dumbbell Row",
    aliases: ["雙手啞鈴划船"],
    role: "accessory", equipmentGroup: "dumbbell", equipment: "啞鈴",
    primaryPattern: "hpull", patterns: ["hpull"], reportCategory: "hpull",
  },
  {
    id: "db-hp-kroc-row", name: "Kroc 划船", en: "Kroc Row",
    aliases: ["克羅克划船", "大重量單臂划船"],
    role: "accessory", equipmentGroup: "dumbbell", equipment: "啞鈴",
    primaryPattern: "hpull", patterns: ["hpull"], reportCategory: "hpull",
  },
  {
    id: "db-hp-rear-delt", name: "俯身啞鈴反向飛鳥", en: "Bent Over Rear Delt Fly",
    aliases: ["後三角飛鳥", "俯身飛鳥", "反向飛鳥"],
    role: "accessory", equipmentGroup: "dumbbell", equipment: "啞鈴",
    primaryPattern: "hpull", patterns: ["hpull", "shoulders"], reportCategory: "hpull",
  },
  {
    id: "db-hp-chest-rear-delt", name: "斜板胸靠後三角飛鳥", en: "Chest Supported Rear Delt Fly",
    aliases: ["俯臥上斜反向飛鳥"],
    role: "accessory", equipmentGroup: "dumbbell", equipment: "啞鈴",
    primaryPattern: "hpull", patterns: ["hpull", "shoulders"], reportCategory: "hpull",
  },
  // --- 啞鈴肩膀 ---
  {
    id: "db-sh-lat-raise", name: "啞鈴側平舉", en: "Dumbbell Lateral Raise",
    aliases: ["側平舉", "中束側平舉", "Lateral Raise"],
    role: "accessory", equipmentGroup: "dumbbell", equipment: "啞鈴",
    primaryPattern: "shoulders", patterns: ["shoulders"], reportCategory: "single",
  },
  {
    id: "db-sh-seated-lat", name: "坐姿啞鈴側平舉", en: "Seated Dumbbell Lateral Raise",
    aliases: ["坐姿側平舉"],
    role: "accessory", equipmentGroup: "dumbbell", equipment: "啞鈴",
    primaryPattern: "shoulders", patterns: ["shoulders"], reportCategory: "single",
  },
  {
    id: "db-sh-leaning-lat", name: "傾斜單臂啞鈴側平舉", en: "Leaning Dumbbell Lateral Raise",
    aliases: ["斜靠側平舉"],
    role: "accessory", equipmentGroup: "dumbbell", equipment: "啞鈴",
    primaryPattern: "shoulders", patterns: ["shoulders"], reportCategory: "single",
  },
  {
    id: "db-sh-front-raise", name: "啞鈴前平舉", en: "Dumbbell Front Raise",
    aliases: ["前平舉"],
    role: "accessory", equipmentGroup: "dumbbell", equipment: "啞鈴",
    primaryPattern: "shoulders", patterns: ["shoulders"], reportCategory: "single",
  },
  {
    id: "db-sh-ytw", name: "斜板啞鈴 YTW 舉", en: "Incline Dumbbell YTW Raise",
    aliases: ["YTW肩胛穩定", "俯臥Y平舉"],
    role: "accessory", equipmentGroup: "dumbbell", equipment: "啞鈴",
    primaryPattern: "shoulders", patterns: ["shoulders"], reportCategory: "single",
  },
  {
    id: "db-sh-shrug", name: "啞鈴聳肩", en: "Dumbbell Shrug",
    aliases: ["手提啞鈴聳肩"],
    role: "accessory", equipmentGroup: "dumbbell", equipment: "啞鈴",
    primaryPattern: "shoulders", patterns: ["shoulders"], reportCategory: "single",
  },
  // --- 啞鈴手臂 ---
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
    id: "db-arm-incline-curl", name: "斜板啞鈴彎舉", en: "Incline Dumbbell Curl",
    aliases: ["上斜彎舉"],
    role: "accessory", equipmentGroup: "dumbbell", equipment: "啞鈴",
    primaryPattern: "arms", patterns: ["arms"], reportCategory: "single",
  },
  {
    id: "db-arm-spider-curl", name: "蜘蛛彎舉", en: "Spider Curl",
    aliases: ["俯臥上斜板彎舉"],
    role: "accessory", equipmentGroup: "dumbbell", equipment: "啞鈴",
    primaryPattern: "arms", patterns: ["arms"], reportCategory: "single",
  },
  {
    id: "db-arm-concentration", name: "集中彎舉", en: "Concentration Curl",
    aliases: ["坐姿單臂集中彎舉"],
    role: "accessory", equipmentGroup: "dumbbell", equipment: "啞鈴",
    primaryPattern: "arms", patterns: ["arms"], reportCategory: "single",
  },
  {
    id: "db-arm-zottman", name: "Zottman 彎舉", en: "Zottman Curl",
    aliases: ["佐特曼彎舉", "旋轉前臂彎舉"],
    role: "accessory", equipmentGroup: "dumbbell", equipment: "啞鈴",
    primaryPattern: "arms", patterns: ["arms"], reportCategory: "single",
  },
  {
    id: "db-arm-oh-ext", name: "啞鈴過頭三頭伸展", en: "Dumbbell Overhead Tricep Extension",
    aliases: ["坐姿啞鈴頸後臂屈伸", "頸後三頭伸展"],
    role: "accessory", equipmentGroup: "dumbbell", equipment: "啞鈴",
    primaryPattern: "arms", patterns: ["arms"], reportCategory: "single",
  },
  {
    id: "db-arm-single-oh-ext", name: "單臂啞鈴過頭三頭伸展", en: "Single Arm Dumbbell Overhead Extension",
    aliases: ["單臂啞鈴頸後伸展", "單手頸後三頭伸展"],
    role: "accessory", equipmentGroup: "dumbbell", equipment: "啞鈴",
    primaryPattern: "arms", patterns: ["arms"], reportCategory: "single",
  },
  {
    id: "db-arm-skull", name: "啞鈴仰臥三頭伸展", en: "Dumbbell Skull Crusher",
    aliases: ["啞鈴仰臥臂屈伸", "啞鈴碎顱者"],
    role: "accessory", equipmentGroup: "dumbbell", equipment: "啞鈴",
    primaryPattern: "arms", patterns: ["arms"], reportCategory: "single",
  },
  {
    id: "db-arm-kickback", name: "啞鈴三頭後踢", en: "Dumbbell Tricep Kickback",
    aliases: ["啞鈴俯身三頭後伸", "三頭後踢", "俯身臂屈伸"],
    role: "accessory", equipmentGroup: "dumbbell", equipment: "啞鈴",
    primaryPattern: "arms", patterns: ["arms"], reportCategory: "single",
  },
  // --- 啞鈴核心 / 小腿 ---
  {
    id: "db-core-farmers", name: "農夫走路", en: "Farmer's Walk",
    aliases: ["農夫行走", "負重行走", "啞鈴農夫走路"],
    role: "accessory", equipmentGroup: "dumbbell", equipment: "啞鈴",
    primaryPattern: "core", patterns: ["core"], reportCategory: "core",
  },
  {
    id: "db-core-suitcase", name: "手提箱行走", en: "Suitcase Carry",
    aliases: ["單邊農夫走路", "單手負重行走"],
    role: "accessory", equipmentGroup: "dumbbell", equipment: "啞鈴",
    primaryPattern: "core", patterns: ["core"], reportCategory: "core",
  },
  {
    id: "db-calf-single", name: "啞鈴單腳提踵", en: "Single Leg Dumbbell Calf Raise",
    aliases: ["單腳小腿提踵"],
    role: "accessory", equipmentGroup: "dumbbell", equipment: "啞鈴",
    primaryPattern: "calves", patterns: ["calves"], reportCategory: "single",
  },

  // =========================================================================
  // 5. 壺鈴（kettlebell）
  // =========================================================================
  {
    id: "kb-hinge-swing", name: "壺鈴擺盪", en: "Kettlebell Swing",
    aliases: ["壺鈴甩盪", "俄式壺鈴擺盪", "KB Swing"],
    role: "accessory", equipmentGroup: "kettlebell", equipment: "壺鈴",
    primaryPattern: "hinge", patterns: ["hinge"], reportCategory: "hinge",
  },
  {
    id: "kb-hinge-single-swing", name: "單臂壺鈴擺盪", en: "Single Arm Kettlebell Swing",
    aliases: ["單手壺鈴擺盪"],
    role: "accessory", equipmentGroup: "kettlebell", equipment: "壺鈴",
    primaryPattern: "hinge", patterns: ["hinge", "core"], reportCategory: "hinge",
  },
  {
    id: "kb-hinge-rdl", name: "壺鈴羅馬尼亞硬舉", en: "Kettlebell RDL",
    aliases: ["壺鈴RDL", "KB RDL"],
    role: "accessory", equipmentGroup: "kettlebell", equipment: "壺鈴",
    primaryPattern: "hinge", patterns: ["hinge"], reportCategory: "hinge",
  },
  {
    id: "kb-hinge-deadlift", name: "壺鈴硬舉", en: "Kettlebell Deadlift",
    aliases: ["手提箱壺鈴硬舉", "KB Deadlift"],
    role: "accessory", equipmentGroup: "kettlebell", equipment: "壺鈴",
    primaryPattern: "hinge", patterns: ["hinge"], reportCategory: "hinge",
  },
  {
    id: "kb-hinge-clean", name: "壺鈴上搏", en: "Kettlebell Clean",
    aliases: ["單臂壺鈴上搏", "KB Clean"],
    role: "accessory", equipmentGroup: "kettlebell", equipment: "壺鈴",
    primaryPattern: "hinge", patterns: ["hinge"], reportCategory: "hinge",
  },
  {
    id: "kb-hinge-snatch", name: "壺鈴抓舉", en: "Kettlebell Snatch",
    aliases: ["KB Snatch"],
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
    id: "kb-sq-double-front", name: "雙壺鈴前蹲", en: "Double Kettlebell Front Squat",
    aliases: ["雙壺鈴架式深蹲"],
    role: "accessory", equipmentGroup: "kettlebell", equipment: "壺鈴",
    primaryPattern: "squat", patterns: ["squat", "core"], reportCategory: "squat",
  },
  {
    id: "kb-uni-bulgarian", name: "壺鈴保加利亞分腿蹲", en: "Kettlebell Bulgarian Split Squat",
    aliases: ["壺鈴分腿蹲"],
    role: "accessory", equipmentGroup: "kettlebell", equipment: "壺鈴",
    primaryPattern: "unilateral", patterns: ["unilateral", "squat"], reportCategory: "squat",
  },
  {
    id: "kb-uni-lunge", name: "壺鈴架式弓步蹲", en: "Kettlebell Rack Lunge",
    aliases: ["壺鈴後跨弓步"],
    role: "accessory", equipmentGroup: "kettlebell", equipment: "壺鈴",
    primaryPattern: "unilateral", patterns: ["unilateral", "squat"], reportCategory: "squat",
  },
  {
    id: "kb-vp-ohp", name: "壺鈴單臂肩推", en: "Kettlebell Overhead Press",
    aliases: ["壺鈴過頭推", "單手壺鈴推舉", "KB Press"],
    role: "accessory", equipmentGroup: "kettlebell", equipment: "壺鈴",
    primaryPattern: "vpush", patterns: ["vpush", "shoulders"], reportCategory: "vpush",
  },
  {
    id: "kb-vp-clean-press", name: "壺鈴上搏推舉", en: "Kettlebell Clean and Press",
    aliases: ["KB C&P"],
    role: "accessory", equipmentGroup: "kettlebell", equipment: "壺鈴",
    primaryPattern: "vpush", patterns: ["vpush", "hinge"], reportCategory: "vpush",
  },
  {
    id: "kb-vp-bottoms-up", name: "壺鈴壺底朝上肩推", en: "Bottoms Up Kettlebell Press",
    aliases: ["壺鈴倒立肩推", "壺鈴壺底朝上推舉", "肩穩定壺鈴推"],
    role: "accessory", equipmentGroup: "kettlebell", equipment: "壺鈴",
    primaryPattern: "vpush", patterns: ["vpush", "shoulders"], reportCategory: "vpush",
  },
  {
    id: "kb-hp-floor-press", name: "壺鈴地板臥推", en: "Kettlebell Floor Press",
    aliases: ["單臂壺鈴地板推"],
    role: "accessory", equipmentGroup: "kettlebell", equipment: "壺鈴",
    primaryPattern: "hpush", patterns: ["hpush"], reportCategory: "hpush",
  },
  {
    id: "kb-hp-gorilla-row", name: "壺鈴猩猩划船", en: "Kettlebell Gorilla Row",
    aliases: ["交替壺鈴划船", "Gorilla Row"],
    role: "accessory", equipmentGroup: "kettlebell", equipment: "壺鈴",
    primaryPattern: "hpull", patterns: ["hpull", "hinge"], reportCategory: "hpull",
  },
  {
    id: "kb-hp-single-row", name: "壺鈴單臂划船", en: "Single Arm Kettlebell Row",
    aliases: ["單手壺鈴划船"],
    role: "accessory", equipmentGroup: "kettlebell", equipment: "壺鈴",
    primaryPattern: "hpull", patterns: ["hpull"], reportCategory: "hpull",
  },
  {
    id: "kb-sh-halo", name: "壺鈴繞頭", en: "Kettlebell Halo",
    aliases: ["壺鈴光環", "肩關節繞頭"],
    role: "accessory", equipmentGroup: "kettlebell", equipment: "壺鈴",
    primaryPattern: "shoulders", patterns: ["shoulders", "core"], reportCategory: "single",
  },
  {
    id: "kb-core-tgu", name: "壺鈴土耳其起立", en: "Turkish Get Up",
    aliases: ["土耳其起立", "TGU"],
    role: "accessory", equipmentGroup: "kettlebell", equipment: "壺鈴",
    primaryPattern: "core", patterns: ["core", "shoulders"], reportCategory: "core",
  },
  {
    id: "kb-core-windmill", name: "壺鈴風車", en: "Kettlebell Windmill",
    aliases: ["壺鈴大風車"],
    role: "accessory", equipmentGroup: "kettlebell", equipment: "壺鈴",
    primaryPattern: "core", patterns: ["core", "hinge"], reportCategory: "core",
  },
  {
    id: "kb-core-rack-carry", name: "壺鈴架式行走", en: "Kettlebell Front Rack Carry",
    aliases: ["壺鈴前架行走", "單邊架式負重走"],
    role: "accessory", equipmentGroup: "kettlebell", equipment: "壺鈴",
    primaryPattern: "core", patterns: ["core"], reportCategory: "core",
  },
  {
    id: "kb-core-oh-carry", name: "壺鈴過頭行走", en: "Kettlebell Overhead Carry",
    aliases: ["壺鈴過頭負重走", "侍者行走", "Waiter Carry"],
    role: "accessory", equipmentGroup: "kettlebell", equipment: "壺鈴",
    primaryPattern: "core", patterns: ["core", "shoulders"], reportCategory: "core",
  },

  // =========================================================================
  // 6. 其他（other：特殊槓、史密斯、徒手自體重、彈力帶、雪橇）
  // =========================================================================
  // --- 特殊槓（SSB、六角槓、瑞士槓、弓型槓、T槓） ---
  {
    id: "sp-sq-ssb", name: "SSB 深蹲", en: "Safety Bar Squat",
    aliases: ["安全槓深蹲", "SSB深蹲", "SSB", "安全槓", "安全深蹲槓"],
    role: "main", equipmentGroup: "other", equipment: "特殊槓",
    primaryPattern: "squat", patterns: ["squat"], reportCategory: "squat",
  },
  {
    id: "sp-sq-ssb-pause", name: "SSB 暫停深蹲", en: "SSB Pause Squat",
    aliases: ["安全槓暫停深蹲", "SSB暫停蹲"],
    role: "main", equipmentGroup: "other", equipment: "特殊槓",
    primaryPattern: "squat", patterns: ["squat"], reportCategory: "squat",
  },
  {
    id: "sp-sq-ssb-box", name: "SSB 箱蹲", en: "SSB Box Squat",
    aliases: ["安全槓箱蹲", "SSB坐箱蹲"],
    role: "main", equipmentGroup: "other", equipment: "特殊槓",
    primaryPattern: "squat", patterns: ["squat"], reportCategory: "squat",
  },
  {
    id: "sp-uni-ssb-hatfield", name: "SSB 手扶分腿蹲", en: "SSB Hatfield Split Squat",
    aliases: ["安全槓手扶分腿蹲", "SSB保加利亞蹲", "手扶安全槓分腿蹲"],
    role: "accessory", equipmentGroup: "other", equipment: "特殊槓",
    primaryPattern: "unilateral", patterns: ["unilateral", "squat"], reportCategory: "squat",
  },
  {
    id: "sp-hinge-ssb-gm", name: "SSB 早安", en: "SSB Good Morning",
    aliases: ["安全槓早安運動", "SSB早安"],
    role: "accessory", equipmentGroup: "other", equipment: "特殊槓",
    primaryPattern: "hinge", patterns: ["hinge"], reportCategory: "hinge",
  },
  {
    id: "sp-sq-camber", name: "弓型槓深蹲", en: "Cambered Bar Squat",
    aliases: ["曲槓深蹲", "大彎槓深蹲"],
    role: "main", equipmentGroup: "other", equipment: "特殊槓",
    primaryPattern: "squat", patterns: ["squat"], reportCategory: "squat",
  },
  {
    id: "sp-hinge-trap-dl", name: "六角槓硬舉", en: "Trap Bar Deadlift",
    aliases: ["六角槓", "Hex Bar Deadlift", "框架槓硬舉"],
    role: "main", equipmentGroup: "other", equipment: "特殊槓",
    primaryPattern: "hinge", patterns: ["hinge", "squat"], reportCategory: "hinge",
  },
  {
    id: "sp-hinge-trap-rdl", name: "六角槓羅馬尼亞硬舉", en: "Trap Bar RDL",
    aliases: ["六角槓RDL"],
    role: "accessory", equipmentGroup: "other", equipment: "特殊槓",
    primaryPattern: "hinge", patterns: ["hinge"], reportCategory: "hinge",
  },
  {
    id: "sp-core-trap-carry", name: "六角槓農夫走路", en: "Trap Bar Farmer's Carry",
    aliases: ["六角槓負重走"],
    role: "accessory", equipmentGroup: "other", equipment: "特殊槓",
    primaryPattern: "core", patterns: ["core"], reportCategory: "core",
  },
  {
    id: "sp-hp-swiss-bench", name: "瑞士槓臥推", en: "Swiss Bar Bench Press",
    aliases: ["多握距對握槓臥推", "橄欖球槓臥推", "Football Bar Bench"],
    role: "main", equipmentGroup: "other", equipment: "特殊槓",
    primaryPattern: "hpush", patterns: ["hpush", "arms"], reportCategory: "hpush",
  },
  {
    id: "sp-hp-camber-bench", name: "弓型槓臥推", en: "Cambered Bar Bench Press",
    aliases: ["大行程臥推", "凹槽槓臥推"],
    role: "main", equipmentGroup: "other", equipment: "特殊槓",
    primaryPattern: "hpush", patterns: ["hpush"], reportCategory: "hpush",
  },
  {
    id: "sp-hp-tbar", name: "T 槓划船", en: "T-Bar Row",
    aliases: ["T槓划船", "地雷管划船", "胸靠T槓划船"],
    role: "accessory", equipmentGroup: "other", equipment: "特殊槓",
    primaryPattern: "hpull", patterns: ["hpull"], reportCategory: "hpull",
  },

  // --- 史密斯機（史密斯） ---
  {
    id: "sm-sq-squat", name: "史密斯深蹲", en: "Smith Machine Squat",
    aliases: ["史密斯背蹲", "史密斯前移深蹲"],
    role: "accessory", equipmentGroup: "other", equipment: "史密斯",
    primaryPattern: "squat", patterns: ["squat"], reportCategory: "squat",
  },
  {
    id: "sm-sq-heel-elev", name: "史密斯墊高深蹲", en: "Smith Machine Heel Elevated Squat",
    aliases: ["史密斯股四頭深蹲"],
    role: "accessory", equipmentGroup: "other", equipment: "史密斯",
    primaryPattern: "squat", patterns: ["squat"], reportCategory: "squat",
  },
  {
    id: "sm-uni-bulgarian", name: "史密斯保加利亞分腿蹲", en: "Smith Machine Bulgarian Split Squat",
    aliases: ["史密斯分腿蹲"],
    role: "accessory", equipmentGroup: "other", equipment: "史密斯",
    primaryPattern: "unilateral", patterns: ["unilateral", "squat"], reportCategory: "squat",
  },
  {
    id: "sm-hinge-rdl", name: "史密斯羅馬尼亞硬舉", en: "Smith Machine RDL",
    aliases: ["史密斯RDL"],
    role: "accessory", equipmentGroup: "other", equipment: "史密斯",
    primaryPattern: "hinge", patterns: ["hinge"], reportCategory: "hinge",
  },
  {
    id: "sm-hinge-hip-thrust", name: "史密斯臀推", en: "Smith Machine Hip Thrust",
    aliases: ["史密斯髖推"],
    role: "accessory", equipmentGroup: "other", equipment: "史密斯",
    primaryPattern: "hinge", patterns: ["hinge"], reportCategory: "hinge",
  },
  {
    id: "sm-hp-bench", name: "史密斯平板臥推", en: "Smith Machine Bench Press",
    aliases: ["史密斯臥推"],
    role: "accessory", equipmentGroup: "other", equipment: "史密斯",
    primaryPattern: "hpush", patterns: ["hpush"], reportCategory: "hpush",
  },
  {
    id: "sm-hp-incline", name: "史密斯上斜臥推", en: "Smith Machine Incline Bench Press",
    aliases: ["史密斯上斜胸推"],
    role: "accessory", equipmentGroup: "other", equipment: "史密斯",
    primaryPattern: "hpush", patterns: ["hpush"], reportCategory: "hpush",
  },
  {
    id: "sm-vp-ohp", name: "史密斯坐姿肩推", en: "Smith Machine Shoulder Press",
    aliases: ["史密斯肩推"],
    role: "accessory", equipmentGroup: "other", equipment: "史密斯",
    primaryPattern: "vpush", patterns: ["vpush", "shoulders"], reportCategory: "vpush",
  },
  {
    id: "sm-hp-row", name: "史密斯俯身划船", en: "Smith Machine Bent Over Row",
    aliases: ["史密斯划船"],
    role: "accessory", equipmentGroup: "other", equipment: "史密斯",
    primaryPattern: "hpull", patterns: ["hpull"], reportCategory: "hpull",
  },
  {
    id: "sm-calf-raise", name: "史密斯站姿提踵", en: "Smith Machine Calf Raise",
    aliases: ["史密斯提踵"],
    role: "accessory", equipmentGroup: "other", equipment: "史密斯",
    primaryPattern: "calves", patterns: ["calves"], reportCategory: "single",
  },

  // --- 自體重 / 徒手（徒手） ---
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
    id: "bw-vp-neutral-pullup", name: "對握引體向上", en: "Neutral Grip Pull Up",
    aliases: ["平行握引體", "中性握引體"],
    role: "accessory", equipmentGroup: "other", equipment: "徒手",
    primaryPattern: "vpull", patterns: ["vpull"], reportCategory: "vpull",
  },
  {
    id: "bw-vp-weighted-pullup", name: "負重引體向上", en: "Weighted Pull Up",
    aliases: ["加負重引體", "負重拉單槓"],
    role: "accessory", equipmentGroup: "other", equipment: "徒手",
    primaryPattern: "vpull", patterns: ["vpull"], reportCategory: "vpull",
  },
  {
    id: "bw-hp-inverted-row", name: "反向划船", en: "Inverted Row",
    aliases: ["澳式引體", "仰臥划船", "TRX划船"],
    role: "accessory", equipmentGroup: "other", equipment: "徒手",
    primaryPattern: "hpull", patterns: ["hpull"], reportCategory: "hpull",
  },
  {
    id: "bw-hp-dip", name: "雙槓撐體", en: "Dip",
    aliases: ["雙槓臂屈伸", "胸式雙槓", "Dips"],
    role: "accessory", equipmentGroup: "other", equipment: "徒手",
    primaryPattern: "hpush", patterns: ["hpush", "arms"], reportCategory: "hpush",
  },
  {
    id: "bw-hp-weighted-dip", name: "負重雙槓撐體", en: "Weighted Dip",
    aliases: ["加負重雙槓"],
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
    id: "bw-hp-deficit-pushup", name: "赤字伏地挺身", en: "Deficit Push Up",
    aliases: ["深層伏地挺身", "伏地挺身架推胸"],
    role: "accessory", equipmentGroup: "other", equipment: "徒手",
    primaryPattern: "hpush", patterns: ["hpush"], reportCategory: "hpush",
  },
  {
    id: "bw-hp-diamond-pushup", name: "鑽石伏地挺身", en: "Diamond Push Up",
    aliases: ["窄距伏地挺身", "三頭伏地挺身"],
    role: "accessory", equipmentGroup: "other", equipment: "徒手",
    primaryPattern: "hpush", patterns: ["hpush", "arms"], reportCategory: "hpush",
  },
  {
    id: "bw-vp-pike-pushup", name: "派克伏地挺身", en: "Pike Push Up",
    aliases: ["折體倒立推", "倒V肩推"],
    role: "accessory", equipmentGroup: "other", equipment: "徒手",
    primaryPattern: "vpush", patterns: ["vpush", "shoulders"], reportCategory: "vpush",
  },
  {
    id: "bw-vp-hspu", name: "靠牆倒立撐", en: "Wall Handstand Push Up",
    aliases: ["倒立伏地挺身", "HSPU"],
    role: "accessory", equipmentGroup: "other", equipment: "徒手",
    primaryPattern: "vpush", patterns: ["vpush", "shoulders"], reportCategory: "vpush",
  },
  {
    id: "bw-uni-pistol", name: "單腳手槍深蹲", en: "Pistol Squat",
    aliases: ["手槍蹲", "單腿全蹲"],
    role: "accessory", equipmentGroup: "other", equipment: "徒手",
    primaryPattern: "unilateral", patterns: ["unilateral", "squat"], reportCategory: "squat",
  },
  {
    id: "bw-sq-sissy", name: "西斯深蹲", en: "Sissy Squat",
    aliases: ["後仰股四頭深蹲"],
    role: "accessory", equipmentGroup: "other", equipment: "徒手",
    primaryPattern: "squat", patterns: ["squat"], reportCategory: "squat",
  },
  {
    id: "bw-hinge-nordic", name: "北歐腿後下放", en: "Nordic Hamstring Curl",
    aliases: ["北歐腿後彎舉", "北歐下放", "Nordic Curl"],
    role: "accessory", equipmentGroup: "other", equipment: "徒手",
    primaryPattern: "hinge", patterns: ["hinge", "leg_iso"], reportCategory: "hinge",
  },
  {
    id: "bw-hinge-sl-bridge", name: "單腳臀橋", en: "Single Leg Glute Bridge",
    aliases: ["單腿橋式"],
    role: "accessory", equipmentGroup: "other", equipment: "徒手",
    primaryPattern: "hinge", patterns: ["hinge", "unilateral"], reportCategory: "hinge",
  },
  {
    id: "bw-core-ab-wheel", name: "腹肌滾輪", en: "Ab Wheel Rollout",
    aliases: ["健腹輪", "滾輪", "Ab Wheel"],
    role: "accessory", equipmentGroup: "other", equipment: "徒手",
    primaryPattern: "core", patterns: ["core"], reportCategory: "core",
  },
  {
    id: "bw-core-plank", name: "棒式", en: "Plank",
    aliases: ["平板支撐", "負重棒式"],
    role: "accessory", equipmentGroup: "other", equipment: "徒手",
    primaryPattern: "core", patterns: ["core"], reportCategory: "core",
  },
  {
    id: "bw-core-side-plank", name: "側棒式", en: "Side Plank",
    aliases: ["側平板支撐"],
    role: "accessory", equipmentGroup: "other", equipment: "徒手",
    primaryPattern: "core", patterns: ["core"], reportCategory: "core",
  },
  {
    id: "bw-core-dead-bug", name: "死蟲式", en: "Dead Bug",
    aliases: ["死蟲核心", "抗伸展核心"],
    role: "accessory", equipmentGroup: "other", equipment: "徒手",
    primaryPattern: "core", patterns: ["core"], reportCategory: "core",
  },
  {
    id: "bw-core-bird-dog", name: "鳥狗式", en: "Bird Dog",
    aliases: ["四足跪姿對側伸展"],
    role: "accessory", equipmentGroup: "other", equipment: "徒手",
    primaryPattern: "core", patterns: ["core"], reportCategory: "core",
  },
  {
    id: "bw-core-hollow", name: "Hollow 核心支撐", en: "Hollow Body Hold",
    aliases: ["空心支撐", "船式核心", "Hollow Hold"],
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
    id: "bw-core-hkr", name: "懸吊抬膝", en: "Hanging Knee Raise",
    aliases: ["吊單槓屈膝抬腿"],
    role: "accessory", equipmentGroup: "other", equipment: "徒手",
    primaryPattern: "core", patterns: ["core"], reportCategory: "core",
  },
  {
    id: "bw-core-copenhagen", name: "哥本哈根內收棒式", en: "Copenhagen Plank",
    aliases: ["哥本哈根側棒", "內收肌棒式"],
    role: "accessory", equipmentGroup: "other", equipment: "徒手",
    primaryPattern: "core", patterns: ["core"], reportCategory: "core",
  },
  {
    id: "bw-core-dragon-flag", name: "龍旗", en: "Dragon Flag",
    aliases: ["李小龍旗核心"],
    role: "accessory", equipmentGroup: "other", equipment: "徒手",
    primaryPattern: "core", patterns: ["core"], reportCategory: "core",
  },

  // --- 彈力帶（彈力帶） ---
  {
    id: "bd-hp-pull-apart", name: "彈力帶水平拉開", en: "Band Pull Apart",
    aliases: ["彈力帶擴胸後拉", "Band Pull-Apart"],
    role: "accessory", equipmentGroup: "other", equipment: "彈力帶",
    primaryPattern: "hpull", patterns: ["hpull", "shoulders"], reportCategory: "hpull",
  },
  {
    id: "bd-hp-face-pull", name: "彈力帶面拉", en: "Banded Face Pull",
    aliases: ["彈力帶臉拉"],
    role: "accessory", equipmentGroup: "other", equipment: "彈力帶",
    primaryPattern: "hpull", patterns: ["hpull", "shoulders"], reportCategory: "hpull",
  },
  {
    id: "bd-arm-pushdown", name: "彈力帶三頭下壓", en: "Banded Tricep Pushdown",
    aliases: ["彈力帶手肘伸展"],
    role: "accessory", equipmentGroup: "other", equipment: "彈力帶",
    primaryPattern: "arms", patterns: ["arms"], reportCategory: "single",
  },
  {
    id: "bd-core-pallof", name: "彈力帶 Pallof 抗旋轉推", en: "Banded Pallof Press",
    aliases: ["彈力帶帕洛夫抗旋轉", "彈力帶抗旋轉推舉"],
    role: "accessory", equipmentGroup: "other", equipment: "彈力帶",
    primaryPattern: "core", patterns: ["core"], reportCategory: "core",
  },
  {
    id: "bd-hinge-gm", name: "彈力帶早安", en: "Banded Good Morning",
    aliases: ["彈力帶早安運動", "彈力帶早安式"],
    role: "accessory", equipmentGroup: "other", equipment: "彈力帶",
    primaryPattern: "hinge", patterns: ["hinge"], reportCategory: "hinge",
  },
  {
    id: "bd-leg-monster-walk", name: "彈力帶螃蟹走", en: "Banded Lateral Monster Walk",
    aliases: ["迷你帶側走", "臀中肌側移"],
    role: "accessory", equipmentGroup: "other", equipment: "彈力帶",
    primaryPattern: "leg_iso", patterns: ["leg_iso"], reportCategory: "single",
  },
  {
    id: "bd-leg-clamshell", name: "彈力帶蚌殼式", en: "Banded Clamshell",
    aliases: ["蚌殼開合", "側臥臀外展"],
    role: "accessory", equipmentGroup: "other", equipment: "彈力帶",
    primaryPattern: "leg_iso", patterns: ["leg_iso"], reportCategory: "single",
  },
  {
    id: "bd-sh-ext-rot", name: "彈力帶肩外旋", en: "Banded Shoulder External Rotation",
    aliases: ["彈力帶旋轉肌熱身"],
    role: "accessory", equipmentGroup: "other", equipment: "彈力帶",
    primaryPattern: "shoulders", patterns: ["shoulders"], reportCategory: "single",
  },

  // --- 雪橇（雪橇） ---
  {
    id: "sl-sq-sled-push", name: "雪橇推", en: "Sled Push",
    aliases: ["重雪橇推", "Prowler Push"],
    role: "accessory", equipmentGroup: "other", equipment: "雪橇",
    primaryPattern: "squat", patterns: ["squat"], reportCategory: "squat",
  },
  {
    id: "sl-sq-sled-drag", name: "倒退拉雪橇", en: "Backward Sled Drag",
    aliases: ["雪橇倒拉", "後退雪橇拉"],
    role: "accessory", equipmentGroup: "other", equipment: "雪橇",
    primaryPattern: "squat", patterns: ["squat"], reportCategory: "squat",
  },
];
