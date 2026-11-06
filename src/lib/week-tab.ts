/** 課表同步只讀這個分頁。King 指定的固定名稱，不使用舊的週期分頁。 */
export const WEEK_TAB = "本週";

/** 沒有 Google 服務帳戶時，教練畫面與錯誤訊息共用這段說明。 */
export const SHEETS_SETUP_HINT =
  "尚未設定 Google 服務帳戶（GOOGLE_SERVICE_ACCOUNT_EMAIL、GOOGLE_SERVICE_ACCOUNT_KEY），網站沒辦法自己打開試算表。請在試算表的「本週」分頁下載 CSV 後貼上匯入，或在已設定這兩個環境變數的環境執行 npx vite-node scripts/sync-week-tab.ts。試算表要分享給服務帳戶（編輯者）。同步只讀取「本週」，不會改寫試算表，也不會清掉其他學員。";
