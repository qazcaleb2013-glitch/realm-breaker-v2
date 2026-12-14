/**
 * 影片系統總開關（上傳、播放、教練回饋、VBT）：先關閉，只留純課表紀錄。
 * 程式、既有影片資料與 Drive 檔案都保留不刪；手機佇列裡未傳完的影片也保留、關閉期間不主動上傳。
 * 要重開把這裡改成 true 重新部署即可，入口與 API 會一起回來。
 */
export const VIDEO_ENABLED = false;

/** 影片關閉時 API 統一回的訊息。 */
export const VIDEO_DISABLED_MESSAGE = "影片系統目前關閉中";

/** 功能開關。VBT（影片測槓速）還不夠成熟，先關閉；程式與已存的資料都保留，修好後把這裡改成 true 即可重新開啟。 */
export const VBT_ENABLED = false;

/** 排行榜：怕造成學生焦慮，先關閉；程式與比賽成績資料都保留，要開再改成 true。 */
export const LEADERBOARD_ENABLED = false;

/**
 * 「載入完整示範資料」按鈕：會清掉這位學員原有的課表、紀錄、週期與狀態，正式站不能有。
 * 預設關閉；本機或測試站要看完整畫面時，把環境變數 NEXT_PUBLIC_DEMO_DATA 設成 "1" 再重新建置。
 * 前端藏按鈕，後端 /api/coach/demo 也一起擋，避免有人直接打 API。
 */
export const DEMO_DATA_ENABLED = process.env.NEXT_PUBLIC_DEMO_DATA === "1";
