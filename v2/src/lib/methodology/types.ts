/**
 * 教練端「方法論」教材的資料型別。內容逐字轉錄自教材 PDF「GTG 非疲勞訓練法與 8 種短週期策略」，
 * 不改寫、不補數字。行內粗體用 **文字** 標記（PDF 裡的粗體引導詞，例如「**深蹲是軸心。**」）。
 */
export type Tone = "default" | "good" | "bad";

export type Block =
  /** 一般段落。 */
  | { t: "p"; text: string }
  /** 項目符號清單（PDF 的 •）。 */
  | { t: "ul"; items: string[] }
  /** 編號清單（PDF 的 1. 2. 3.）。 */
  | { t: "ol"; items: string[] }
  /**
   * 表格。columns 是表頭，rows 每列的儲存格數量必須等於 columns。
   * colTone：各欄語氣（例如單元十一：「優先考慮」用 good、「先不要用」用 bad）。
   */
  | { t: "table"; title?: string; columns: string[]; rows: string[][]; colTone?: Tone[] }
  /** 教材裡的提示框，例如「教練判斷點」「排課提醒」。label 不含冒號。 */
  | { t: "callout"; label: string; text: string }
  /** 可勾選的檢核清單（單元十一的教練檢核清單）。 */
  | { t: "checklist"; title?: string; items: string[] };

export type Section = { title: string; blocks: Block[] };

export type Unit = {
  /** 網址用：1–11 與 review。 */
  slug: string;
  /** 單元編號字樣：一、二…十一；重點回顧用「—」。 */
  no: string;
  /** 單元總覽表的「主題」。 */
  title: string;
  /** 單元總覽表的「核心機制」。 */
  mechanism: string;
  /** 單元總覽表的「最適合的情境」。 */
  bestFor: string;
  /** 單元頁頂端的完整標題，例如「單元一　GTG 非疲勞訓練法」。 */
  heading: string;
  sections: Section[];
  /** 自我檢核題（教材沒有提供答案，所以只有題目）。 */
  selfCheck: string[];
};
