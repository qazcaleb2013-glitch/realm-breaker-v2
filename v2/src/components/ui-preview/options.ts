export type Nav = "bottom" | "pill" | "top" | "rail" | "fab";
export type UiOption = { n: number; name: string; desc: string; home: 1 | 2 | 3 | 4 | 5; log: 1 | 2 | 3 | 4 | 5; chart: 1 | 2 | 3 | 4 | 5; nav: Nav; coach: 1 | 2; light?: boolean };

export const UI_OPTIONS: UiOption[] = [
  { n: 1, name: "暗黑競技", desc: "黑底橘光、大圓環進度，經典運動 App 的沉穩感。", home: 1, log: 1, chart: 1, nav: "bottom", coach: 1 },
  { n: 2, name: "純白清爽", desc: "白底細線、清單式排版，資訊一目了然、最好讀。", home: 2, log: 2, chart: 2, nav: "top", coach: 2, light: true },
  { n: 3, name: "數據終端", desc: "等寬字、表格與 ASCII 感圖表，像在看訓練儀表。", home: 5, log: 2, chart: 5, nav: "fab", coach: 2 },
  { n: 4, name: "三環健身", desc: "仿 Apple 健身三色圓環，組數、強度、目標一圈看完。", home: 1, log: 3, chart: 4, nav: "bottom", coach: 1 },
  { n: 5, name: "粗獷野獸派", desc: "粗黑框、硬陰影、大色塊，直接、有力、不修飾。", home: 4, log: 2, chart: 2, nav: "top", coach: 2, light: true },
  { n: 6, name: "毛玻璃光暈", desc: "流動橘紅光暈加毛玻璃卡片，懸浮膠囊導覽列。", home: 1, log: 3, chart: 1, nav: "pill", coach: 1 },
  { n: 7, name: "訓練筆記本", desc: "米色橫線紙、紅色邊線，像教練手寫的訓練日誌。", home: 3, log: 2, chart: 1, nav: "top", coach: 1, light: true },
  { n: 8, name: "比賽計分板", desc: "黑白紅高對比、三盞裁判燈，像站上比賽平台。", home: 5, log: 3, chart: 3, nav: "bottom", coach: 2 },
  { n: 9, name: "極簡黑白", desc: "只有黑白與大量留白，細線圖表，安靜專注。", home: 5, log: 1, chart: 1, nav: "fab", coach: 1, light: true },
  { n: 10, name: "霓虹夜場", desc: "深紫夜色配霓虹橘粉發光，槓片視覺化加片。", home: 4, log: 5, chart: 1, nav: "pill", coach: 1 },
  { n: 11, name: "溫暖健身房", desc: "木頭棕、鎂粉米、琥珀燈，老派重訓室的溫度。", home: 3, log: 5, chart: 2, nav: "bottom", coach: 1 },
  { n: 12, name: "側欄專業版", desc: "左側直立導覽、石板灰，密度高，適合長時間使用。", home: 2, log: 2, chart: 3, nav: "rail", coach: 2 },
  { n: 13, name: "瑞士編輯風", desc: "大字號網格排版、紅色細線，像運動雜誌內頁。", home: 5, log: 4, chart: 2, nav: "top", coach: 2, light: true },
  { n: 14, name: "運動品牌海報", desc: "粗斜體大寫標題、滿版色塊，強烈品牌感。", home: 1, log: 3, chart: 2, nav: "bottom", coach: 1 },
  { n: 15, name: "戰術 HUD", desc: "軍綠暗底、模板字與準星框線，任務簡報感。", home: 2, log: 4, chart: 5, nav: "rail", coach: 2 },
  { n: 16, name: "柔和浮雕", desc: "淺灰柔光浮雕按鈕，圓潤好按，親切不刺眼。", home: 4, log: 1, chart: 4, nav: "pill", coach: 1, light: true },
  { n: 17, name: "和風靜境", desc: "和紙米白、墨色與紅印，時間軸排課，東方靜謐。", home: 3, log: 1, chart: 3, nav: "top", coach: 1, light: true },
  { n: 18, name: "貼紙漫畫", desc: "亮色粗描邊、貼紙標籤，活潑有趣、適合年輕學員。", home: 4, log: 3, chart: 2, nav: "bottom", coach: 1, light: true },
  { n: 19, name: "密集儀表板", desc: "小字多欄、數字優先，一個畫面塞滿所有關鍵指標。", home: 2, log: 2, chart: 3, nav: "top", coach: 2 },
  { n: 20, name: "復古街機", desc: "像素字、CRT 掃描線與 8-bit 配色，練到破關。", home: 4, log: 4, chart: 5, nav: "bottom", coach: 2 },
];
