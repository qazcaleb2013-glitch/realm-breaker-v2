/** 輔助項的動作分類（看動作名稱）。分不出來的回 "unknown"，畫面上會列給教練看，不猜。 */
export type Pattern = "hpush" | "vpush" | "hpull" | "vpull" | "core" | "single" | "lower" | "unknown";

export const PATTERN_LABEL: Record<Pattern, string> = {
  hpush: "水平推", vpush: "垂直推", hpull: "水平拉", vpull: "垂直拉", core: "核心", single: "單關節", lower: "下肢", unknown: "未分類",
};

/** 排完課要逐類看進退的：水平／垂直的推和拉、核心。 */
export const REPORT_PATTERNS: Pattern[] = ["hpush", "vpush", "hpull", "vpull", "core"];

// 由上往下比對，先中先算。順序有意義：例如「直臂下壓」不是下拉、「臀推／腿推」不是上肢推、「伏地挺身」不是挺身。
const RULES: [Pattern, RegExp][] = [
  ["core", /舉腿|捲腹|卷腹|腹肌|腹部|滾輪|死蟲|側棒|棒式|平板支撐|哥本哈根|砍柴|核心|pallof|帕洛夫/i],
  ["hpull", /面拉|facepull|face pull|反向飛鳥|後飛鳥|反向蝴蝶/i],
  ["single", /彎舉|臂屈伸|三頭|二頭|側平舉|前平舉|夾胸|飛鳥|飞鸟|飞鳥|直臂|下壓|碎顱|法式|腿屈伸|腿彎舉|腿伸展|內收|外展|手指|蚌殼|^錘式$/],
  ["lower", /腿推|臀推|臀橋/],
  ["vpull", /引體|下拉|垂直拉|pull[ -]?up|pull ?down/i],
  ["hpull", /划船|滑船|水平拉|\brow\b/i],
  ["vpush", /肩推|實力推|站姿推|過頭推|軍推|垂直推|shoulder press|overhead press/i],
  ["hpush", /臥推|賽推|窄推|中距推|握距推|暫停推|推胸|胸推|上斜.*推|水平推|伏地挺身|地挺身|俯臥撐|dip|雙槓|撐體|press/i],
  ["lower", /蹲|硬舉|硬拉|rdl|sumo|deadlift|squat|挺身|登階|弓步|箭步|早安|相撲|傳統|cvdl|羅馬椅/i],
];

export function patternOf(exercise: string): Pattern {
  const name = exercise.trim();
  return RULES.find(([, re]) => re.test(name))?.[0] ?? "unknown";
}
