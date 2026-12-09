# 力量訓練紀錄 v2

全新重寫的版本（舊版在上層資料夾，原封不動）。Next.js 16、TypeScript、Tailwind 4。

## 啟動

```bash
cd v2
npm install
npm test
npm run dev        # http://127.0.0.1:4318
```

資料存在 `data/db.json`（第一次啟動自動建立，不進 git）。

開發模式的示範帳號：

| 角色 | Email | 密碼 |
|---|---|---|
| 教練 | coach@example.com | coach1234 |
| 學員 | student@example.com | student1234 |

正式環境（`NODE_ENV=production`）**沒有任何寫死帳密**，必須設定：

- `SESSION_SECRET`：簽 cookie 用，沒設定會直接報錯
- `COACH_EMAIL`、`COACH_PASSWORD`：第一次啟動時建立教練帳號

## 功能

- **學員**：今日課表、逐組記錄（重量／次數／RPE）、規則引擎即時建議（採用／拒絕並通知教練）、每週 e1RM 與訓練量曲線、今日狀態、問教練、訓練新聞
- **教練**：學員列表、給學員的提醒、調整建議回覆、問題討論、整週排課（複製上一週）
- **規則引擎**：`src/lib/rules.ts`，純函式（v0.4，沿用舊版並保留全部 43 個測試）

## 與舊版的差異

- cookie 改成簽章 token（舊版是直接放 userId）
- 資料寫入排隊＋原子替換，避免同時寫入互相覆蓋
- 排課：已有紀錄的動作不能被換掉或刪除，違反時整批不寫並逐條說明
- 學員只能操作自己的資料；教練只能操作自己的學員

## 尚未搬過來

Google 試算表同步、個人 RPE 量表、影片上傳、訓練週期、比賽日曆、Vercel Blob 儲存（目前只有本機 JSON 檔，部署到 Vercel 需先換儲存）。
