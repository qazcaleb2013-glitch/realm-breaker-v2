# 力量課表

力量訓練學生端的 Web 原型（Traditional Chinese UI）。學生看今日課表、記錄每一組、填體重和準備度；系統用可解釋規則引擎提出調整，不靠模型決定重量。

本系統是訓練管理工具，不提供醫療診斷或治療建議。

規則版本：**v0.4**。

## 啟動

```bash
npm install
npm test
npm run dev
```

瀏覽器打開 [http://127.0.0.1:4317](http://127.0.0.1:4317)。

資料存在本機 `data/db.json`（第一次啟動、檔案還不在時才從 seed 建立）。不需要資料庫服務。正式 Blob 不會被這份 seed 覆蓋。

學生註冊：`POST /api/auth/register` 只建立學生。`STUDENT_INVITE_CODE` 未設定就關閉註冊；`STUDENT_EMAIL_ALLOWLIST`（或資料裡的 `allowedEmails`）未列入的 Email 不能註冊。

教練不能自行註冊。`COACH_EMAIL_ALLOWLIST` 未設定就是空的；公開註冊不會讀它，也不會因此建立教練。新教練只由管理員寫入資料庫。

## 學員試算表連結

每位學員可以帶選填的 `spreadsheetId` 與 `sheetUrl`。教練覆核（`/coach`）列出這位教練底下所有在學學員，點名字切換；有 `sheetUrl` 就另開該員的 Google 試算表。`GET /api/coach/overview?studentId=` 讀取指定學員，沒帶參數時用第一位在學學員。調整、通知、處方也吃 `studentId`（query 或 JSON），避免改到別人的課。

正式環境 Blob 的 `db.json` 已經有 14 位學員的連結。`ensureStudentSheetLinks`（`src/lib/student-sheets.ts`）只在 `spreadsheetId`／`sheetUrl` 都空著時，依姓名（本機示範 id `stu-zhongzhe`、`stu-guanlin` 對到仲哲、冠霖）補上。同步分頁一律對齊「本週」（舊的週期分頁名會改過來）。不會清課表、不會重置 Blob。

## 同步「本週」

App 的課表只讀每個學員試算表的第一個分頁，名稱必須是「本週」。歷史分頁不要改。空的「本週」（例如冠霖）會匯入 0 堂，不會當機。

匯入只替換**這位學員、這個日曆週、由試算表來的** TrainingDay 與處方（id 形如 `day-sheet-<studentId>-w6d5`）。不刪其他學員，不刪準備度，不刪別天的組數。第 1 天對週起始日（預設台北本週一），第 5 天就是該週週五。學員打開今日課表會看到對到今天的那一堂，而不是「今天沒有課表」。

King 可以這樣做（擇一）：

1. **網站（建議）**：教練帳號登入後打開行事曆 `/coach/calendar`（「學生與試算表」）。有設定 `GOOGLE_SERVICE_ACCOUNT_EMAIL` 與 `GOOGLE_SERVICE_ACCOUNT_KEY`、且 14 張表都分享給服務帳戶時，按「同步全部學員的本週」。沒有這兩個環境變數時，到各表的「本週」→ 檔案 → 下載 → CSV，貼到該學員的「貼上本週 CSV」。
2. **指令（一次性）**：在已設定上述環境變數的機器執行 `npx vite-node scripts/sync-week-tab.ts`。加上 `--student 小呂` 只同步一位；`--week-start 2026-11-02` 指定第 1 天；`--week 6` 指定分頁裡的週次；`--csv 檔案.csv` 不呼叫 Google；`--dry-run` 只印出解析結果。有 `BLOB_READ_WRITE_TOKEN` 時寫入 Blob，否則寫入本機 `data/db.json`。不會改寫試算表。

分頁裡若同時有多週：有「實際重量」時採用尚未做完的那一週；沒有實際重量時先匯入第 1 週，畫面會註明，可用週次欄改。

## 標準課表格式

所有學員的「本週」統一成同一種版面：`WEEK n` → `DAY n　標題` → 表頭（`日期、動作、組數、次數、目標RPE、建議重量(kg)、實際重量(kg)、備註`）→ 動作列。解析器仍讀得懂舊版面，不會因此匯入失敗；`src/lib/schedule-format.ts` 負責檢查與轉換。

* 每次同步會檢查格式，結果存在 `student.sheet.format`，教練端「學生與試算表」每位學員會顯示「標準格式」或「需要整理」與原因，頂端顯示幾位已標準化。
* `GET /api/coach/schedule-format?template=1` 下載空白範本；`?studentId=` 把該學員目前的「本週」轉成標準格式 CSV；`POST` 貼任何版面的 CSV 回傳標準格式（不寫入）。
* 網站不會改寫 Google 試算表；轉出的 CSV 由教練貼回「本週」。

## 個人 RPE 量表（每位學員 × 蹲／推／拉各一份）

判斷順序是分級，不是平均：**個人體感 ＞ 客觀速度 ＞ 剩餘次數**。最終 RPE 永遠等於學生的體感；速度與次數只用來檢查，而且怎麼換算成 RPE 因人、因動作而異。

* **體感錨點**：RPE 6–10 各一句「這位學員在這一項上的感覺」。學生記 RPE 時看到目標 RPE 那一句；按「不確定？」時看到整份量表。
* **速度對照**：輕鬆／快／正常／慢／磨 → RPE，必須遞增。預設已依動作不同：臥推速度衰減平緩（慢＝8.5、磨＝9.5）；硬舉離地本來就慢，容許差距放寬到 1.5。選填 VBT：填 RPE 8 與 RPE 10 的平均速度（m/s）後，學生頂組可輸入實測速度，實測優先於描述。
* **次數修正**：`rirOffset`，正數＝這位學員習慣把剩餘次數講多。次數的容許差距不能小於速度。
* **判斷結果**：`aligned` 一致；`rir_only` 體感與速度一致、只有次數不合（記為次數估計偏差，不算不一致、不通知）；`speed_off` 速度不合（請教練看影片）；`both_off` 速度與次數都朝同一邊偏離（體感本身可能要重新校正）。
* **校正**：資料來自主項頂組確認。速度描述用「選這個描述時的體感中位數」（≥3 組）、次數用平均偏差（≥4 組）、VBT 用體感對速度的線性迴歸（≥4 組）算出建議。**只建議、不自動改**；教練在學員頁「個人 RPE 量表」按「套用」或手動改、改回預設。
* **疲勞百分比量表**：每項各一張「次數 × RPE → %1RM」對照表（`src/lib/rpe-chart.ts`）。力竭次數 = 次數 +（10 − RPE），深蹲／臥推／硬舉各用自己的 %–次數曲線，所以同樣 5 下 @8 三項的 % 不同。有 1RM 錨點（最新測試／比賽成績，其次學員自填 PR）就換算成 kg；正式組平均與表上差 ≥1 個百分點（≥6 組）時，建議調整「個人修正」`chartOffset`（百分點），教練決定套不套用。
* 程式：`src/lib/rpe-profile.ts`（純函式，測試 `rpe-profile.test.ts`）、`src/lib/rpe-calibration.ts`、`GET/PUT /api/coach/rpe-profile`。資料存在 `student.rpeProfiles`，沒有就用該動作預設；變化式（暫停蹲、窄推…）跟著本體的量表。

## 教練課表頁（`/coach/plan`）

教練不用試算表，也可以直接在網站排課：底部導覽「課表」→ 選學員、選週 → 一天一張卡，填「動作、組數、次數、目標RPE、建議重量、備註」→ 存檔。學員頁標題旁的「排課表」也會帶到這裡。

* 欄位就是標準課表格式。存檔時先排成標準格式的列，再走「本週」同一套解析與寫入（`src/lib/week-plan.ts` → `applyWeekSchedule`），所以網站輸入和試算表匯入的規則完全一樣。
* 缺組數／次數、RPE 不是數字、同一天重複、次數寫成無法解析的文字，都會擋下並逐條列出，不會默默略過。
* 存檔只替換這位學員、這一週由網站／試算表排進來的課；學員已記的組數保留。紀錄是照動作順序對應的，已經做過的動作不要調換順序。
* 「複製上一週」會帶入上一週的課並把週次加 1，改完重量再存。
* 同一週之後若再從試算表同步，會蓋掉網站上排的內容（兩邊是同一份課）。
* **訓練週期**：頁面上的「訓練週期」卡可設定名稱、時期、開始週（對齊週一）、長度（1–26 週）。排到週期內的週時，「第幾週」自動照週期算（伺服器也以週期為準），存檔的課會標上該時期，學員課表上方顯示對應的時期名稱。週期重疊時以較晚開始的為準；刪除週期不會刪已排好的課。API：`POST／DELETE /api/coach/cycles`。
* **上週頂組與影片**：列出上一週有速度自評或影片的頂組（重量 × 次數、RPE 與目標、速度、保留次數、自評與 RPE 對不上的提示），可直接播放影片，排這週重量時參考。
* 網站存檔的每堂識別碼與該週日期綁定（這週已有同一天的課就沿用原識別碼），不同週即使都是「第 1 週」也不會互相覆蓋；試算表同步仍沿用 wNdN。
* API：`GET /api/coach/week-plan?studentId=&weekStart=`、`PUT /api/coach/week-plan`。

## RPE 定義與推進曲線

### 學生端：按住 RPE 數字看定義

教練的 RPE 量表以「最後一下能不能主動加速」為主；7 以下不用剩餘次數判斷，9、10 才以剩餘次數為主。定義在 `src/lib/rpe-check.ts` 的 `RPE_DEFINITIONS`：

* 4 完全熱身；5 熱身上緣；6 不需努力就能隨意加速；7 最後一下還能拉升速度；8 很吃力、最後一下無法再拉升速度，但還能 2–4 下；9 最後一下大幅減速，確定還能 1 下；10 力竭。
* 學生記 RPE 時**按住數字約 0.4 秒**，下方顯示這一級的定義（蹲推拉另外顯示這位學員的個人說明）。按住後放開不算選取，也不會存檔；不增加任何問題。目標 RPE 照常顯示。

### 教練端：推進曲線（`/coach/plan`）

排某一週的課時，「推進曲線」評估前一週，深蹲、臥推、硬舉各一張卡。**只顯示看法與建議，下週要推多少由教練決定**；按「採用」只是把重量填進建議重量欄，還要存檔。

* **強度**：用學生實際選的重量，不用剩餘次數換算 e1RM。最大強度＝最重的正式組；平均強度＝正式組平均重量。每一項只追蹤近 6 週正式組最多的那個動作名稱（變化式不混在一起）；頂組次數和前一週不同時會註明。
* **個人推進速率**：最大強度的週趨勢（至少 3 週），附波動幅度。
* **判斷**（依序）：重量沒加、頂組 RPE 卻比前一週高 ≥1 →「疲勞訊號」；頂組 RPE 高於目標 ≥1 →「超出目標」；最大強度連 3 週沒上升 →「停滯」；頂組 RPE 低於目標 ≥1 →「還有空間」；其餘「在推進曲線上」。
* **推進後的反應**：正式組完成組數、正式組平均與目標 RPE 的差距、加重後頂組是否仍在目標、學生拒絕的調整、當天有練這一項的學生備註；恢復數據（HRV、靜態心跳、睡眠，與前 3 週平均比）放在面板最上方。
* **下週建議**：在曲線上 → 照個人推進速率（不足 3 週用預設 +2.5%）；還有空間 → 1.5 倍；超出目標、疲勞、停滯 → 維持重量。上限每週 +5%。反應與恢復有 2 項以上警示時推進減半。重量四捨五入到 1.25 kg。課表上同名、同次數的動作旁顯示「採用」；次數不同只顯示 %。
* 門檻在 `CURVE_SETTINGS`；程式 `src/lib/progression-curve.ts`（純函式，測試 `progression-curve.test.ts`），`GET／PUT /api/coach/week-plan` 回傳 `curve`。

## 數據評估與問題討論（教練端）

* 學員頁（`/coach?studentId=`）新增「數據評估」：近 8 週完成堂數／組數、RPE 偏差、噸位，三項 e1RM 與最重組，近 7 天恢復，以及規則產生的「發現」（警示／注意／良好）。門檻在 `src/lib/coach/evaluation.ts` 的 `EVAL_THRESHOLDS`，全部是固定規則。`GET /api/coach/evaluation?studentId=`。
* 「問題討論」：每位學員一條討論串。學生在課表頁底部發問（可附上當天那一堂），教練在該學員頁回覆。教練學員列表的原因列會顯示「提問 N」。API：`/api/student/discussion`、`/api/coach/discussion`。舊的「今天狀況／教練回覆」保留不動。

## 訓練新聞（每日更新不用改程式）

學生與教練的訓練新聞（「訓練新聞」／「頂尖教練看法」、藥檢標籤、點進去的 `body_zh`）都讀同一份 feed。伺服器先讀 Vercel Blob 的 `ipf-news/latest.json`（`access: private`，與 `db/db.json` 同一個 store、同一個 `BLOB_READ_WRITE_TOKEN`）。沒有 token、Blob 裡還沒有這份檔、或內容無法解析時，改讀專案內建的 `data/ipf-news/latest.json`。讀取在伺服器記憶體快取約 5 分鐘，Blob SDK 以 `useCache: false` 繞過 CDN；API 回應是 `Cache-Control: private, no-store`。所以上傳新的一天後，不用重新部署，大約 5 分鐘內會出現。

每天把 bot 產出的 JSON（schema 見 `data/ipf-news/SCHEMA.md`）上傳：

```bash
node scripts/upload-news.mjs path/to/2026-11-09.json
```

指令會檢查 JSON，再和 Blob 裡現有的 `ipf-news/latest.json` 合併：留下較舊、而且 `id` 與 `source_url` 都沒出現在這次檔案裡的項目；同一個 `id` 以這次的內容為準。這次檔案裡若有兩則 `id` 不同但網址相同，兩則都保留，並移除 Blob 裡撞到這些網址的舊則。排序以 `source_date` 新的在前（沒有 `source_date` 就用 `id` 開頭的日期）。然後覆寫：

- `ipf-news/latest.json`（網站讀的完整 feed）
- `ipf-news/YYYY-MM-DD.json`（這次上傳的當日檔，日期用 JSON 的 `date`）

兩份都是 `access: private`、`allowOverwrite: true`、路徑不加隨機後綴。機器上要有 `BLOB_READ_WRITE_TOKEN`。一次只跑一個上傳，避免兩個人同時寫 latest。

## 示範課表（仲哲）

仲哲的歷史與今日課表來自 Google 試算表「仲哲」（凍結於 `data/imports/zhongzhe-history.json`）。分頁對應：橋接週期→gpp_bridge、高容量耐受→high_volume、綜合力量補全→strength_completion、基礎力量穩態／工作表8／全民運→base_strength、工作表9→傷後橋接。今日課表延續「全民運」最近一堂有主項重量的課。訓練日期多為依順序推估；身體數據取自「身體紀錄／meta」。

重新匯入：把分頁 CSV 放到 `data/imports/raw-zhongzhe/` 後執行 `npx vite-node scripts/import-zhongzhe.ts`。

## 建議怎麼點

1. 用學生帳號進入「今日課表」。
2. 體重和四項 1–5 分可以記，也可以稍後再填。準備度僅紀錄、不限制當日重量。
3. 背蹲是容量課：做完最少 4 組後，若 RPE 仍低於目標，可再加到最多 6 組（R-ACC-RANGE）。臥推是強度／技術，組數固定，不加組。
4. 主項第 1 個正式組若 RPE 高於目標，後續組 −3%（R-SD-OVERSHOOT）。任一動作第 1 個正式組若 RPE ≤ 目標 − 1.0，後續組 +3%，且不超過區間上限（R-SD-UNDERSHOOT）。熱身組請關掉「正式組」。
5. 若前段組已經達到目標 RPE，會建議停掉剩餘組（R-SD-STOP）。可以採用，也可以拒絕。
6. 按「拒絕並通知教練」後，該筆標成 `rejected_by_student`，仍可繼續記錄。
7. 登出，改用教練帳號。站內通知會列出拒絕內容（Email／LINE 尚未接上）。教練可以改今日處方（含組數模式），並核准下一堂草稿。
8. 完成組數多於預設且最後正式組達區間上限，下一堂草稿是 +5%（R-B-PLUS5）。若該主項在 D2 的 RPE ≥ 8，會被截成 +2.5%（R-D2CAP）。準備度不再截斷這份草稿。

## 進度頁（`/student/progress`）

學生頁頂端可切換「今日課表 ↔ 進度」。進度頁由 `GET /api/student/progress` 提供，全部用純函式（`src/lib/progress/analytics.ts`，測試在 `analytics.test.ts`）從紀錄推算：

- **初始成績**：seed 裡的 `baselines`（仲哲由試算表首段推估 e1RM；冠霖同理）。
- **各期成績**：依區塊＋時期分段，取正式組最佳 e1RM 與最重一組。
- **力量穩態評估**：近 2 週最佳 e1RM 對比前 2 週（≥ +1% 上升、≤ −2% 下滑），PR＝高於更早紀錄與初始成績；基礎力量穩態以 12 週為上限。
- **每週訓練量**：ISO 週的正式組噸位（重量×次數）與組數。
- **訓練曲線**：每堂噸位＋平均 RPE。**進步曲線**：每週最佳 e1RM，虛線為初始成績。
- e1RM＝重量 ×（1 +（次數 + (10 − RPE)）/ 30），只算背蹲／槓鈴臥推／硬舉本體，超過 12 次不估。

仲哲示範資料由 `src/lib/seed-zhongzhe.ts` 讀取凍結 JSON；冠霖見下方「冠霖舊課表匯入」。重置會重建這些紀錄。

## 規則引擎

純函式在 `src/lib/rules/engine.ts`，測試在 `src/lib/rules/engine.test.ts`。

處方欄位是 `load_range_min`–`load_range_max`，加上 `volumeMode`：

- **anchored（強度／技術）**：重量區間；組數固定為 `default_sets`，不加組。
- **capacity（容量課）**：重量區間；`default_sets` 是最少組數。做完後若 RPE 仍低於目標，可再加到 `max_extra_sets`（R-ACC-RANGE）。3mrs 不加組。RPE 爬升或提前達標時，仍用 R-SD-STOP 建議停掉剩餘組。

判斷順序（下一堂，規則 B）：

1. **過重** → 維持（0%），不自動降重。過重＝最後正式組 RPE ≥ 目標＋1，或任一正式組次數少於處方。
2. **達區間上限且完成組數 > 預設組數** → +5%。達上限＝最後正式組重量 ≥ `load_range_max`。
3. 其餘已完成訓練 → +2.5%。未做完且未採用提前停組 → 維持。
4. 主項在技術／D2 日、任一正式組 RPE ≥ 8 時，R-D2CAP 把 +5% 截成 +2.5%。準備度不參與這一步。

當日另外有：主項第 1 個正式組超標 −3%、任一動作第 1 個正式組偏低 +3%（不超過區間上限）、提前達標停組、容量課加組、3mrs 品質不合格即結束。3mrs 不拿來改其他主項的重量。建議重量四捨五入到 1.25 kg。

## English

Student/coach strength log. Rules are **v0.4**: readiness is log-only, loads are ranges, days are either anchored sets or capacity sets, and a clearly easy first work set suggests +3% up to the range max. `npm install && npm test && npm run dev`, then open port **4317**. The login screen has no built-in accounts. The rule engine is pure TypeScript and covered by Vitest. No external services.


## 冠霖舊課表匯入

來源：Google 試算表「冠霖」（`18NzdiCzRSA_Zg3jzkIDNd8KeLoS35_AEURHbtWzx4Bs`）。各分頁原始 CSV 在 `data/imports/raw/`，解析結果凍結在 `data/imports/guanlin-history.json`，seed 直接讀 JSON（執行時不呼叫 Google，Vercel `/tmp` 冷啟動也有歷史）。舊的 `db.json` 若沒有冠霖，讀取時會自動補上，不動仲哲的紀錄。「基礎力量穩態 冠霖」尚未匯入。

重新匯入：更新 `data/imports/raw/*.csv` 後執行 `npx vite-node scripts/import-guanlin.ts`。

- **匯入分頁**（依分頁順序視為時間順序，每頁一段「舊課表 第 n 段」）：工作表1–6、不要尻太多天、還是不能尻太多次、人妻系列、少婦系列、恢復練、大跳一場、哈梅內衣的天堂生活、工作表14。
- **略過**：備賽（只有表頭）。體成分紀錄只有一筆（8/24：體重 88.7、腰圍 85、睡眠 8），匯成最後一堂的準備度與學員體重；HRV／心跳／握力未記錄存 0。

解析規則（`src/lib/imports/sheet-log-parser.ts`，測試用真實列 `sheet-log-parser.test.ts`）：

1. 含「組數」的列是表頭，依表頭找 動作／組數／次數／重量／RPE／備註 欄（各頁欄序不同；沒有「動作」欄名時取組數左邊一欄）。每個表頭開新的一週。
2. 動作欄左側的日標籤（1、2、Day1…）變了就開新的一堂；沒有日標籤的分頁以空白列切課。動作欄空白的續行沿用上一個動作。
3. 一個表頭區塊內若課表循環（第一堂的前三個動作再次出現），依循環長度切成多週。
4. 重量：`150 145 145` 一組一個；`100 90*3` 表示 90 做 3 組；`180-190` 是處方區間，取中；`*0.85` 為同動作上一個重量 × 85%（`*.08` 視為 0.8）；重量少於組數時沿用最後一個；文字（負重、遞增組、輕量充血）無法解析→重量存 0、備註「未記重量」。
5. 次數取開頭數字（`6+`→6、`5-6`→5）；`1分鐘`、`Amrap` 等略過。RPE：`Rpe6`→6、`5-6`→5.5、`6+`→6.5、`6-`→5.5、`目標9`→9；未填存 0（e1RM 視為 RIR 0，偏保守；平均 RPE 不計入）。
6. 日期：原表沒有日期。最後一週排在本週前一週，往回每週 7 天，週內課平均排開；進度頁標示「日期依匯入順序推估」。
7. 時期：依該頁主項平均次數推估（≥7.5 高容量耐受、≤4.5 綜合力量補全、其餘基礎力量穩態；恢復練＝GPP 橋接）。
8. 主項（e1RM 進步曲線）只認：深蹲／背蹲／低槓深蹲／低槓蹲 → 蹲；臥推／賽推 → 臥推；硬舉／傳統硬舉／相撲硬舉／相撲 → 硬舉。高槓、暫停、SSB、窄距、Spoto、RDL、直腿等變化式不算（仍算進訓練量）。
9. 初始成績：每項在最早出現那段的最佳 e1RM（推估，非實測）。今日課表：延續最後一堂有重量的課，規則引擎不變。

## 比賽行事曆與提醒

- 學生：頂端「今日課表／進度／**行事曆**」→ `/student/calendar`。月曆標記比賽，點日期新增／編輯／刪除（名稱、日期必填；時間、地點、備註選填），提醒預設前 7 天／前 1 天／當天，可改。今日課表上方顯示最近比賽「還有 N 天」與到期提醒。
- 教練：教練帳號登入後進 `/coach/calendar`，列出所有學員即將比賽與今日提醒。
- 資料：`db.competitions[]` `{ id, studentId, name, date, time?, location?, notes?, remindDaysBefore: number[], acknowledged?: number[], createdAt, updatedAt? }`。
- API：`GET/POST /api/student/competitions`、`PUT/DELETE /api/student/competitions/:id`（PUT `{acknowledge:true}` 標記今日提醒已讀）、`GET /api/coach/competitions[?all=1]`、`GET /api/reminders/due[?date=YYYY-MM-DD]`（學生 session 只回自己；教練 session 或 `REMINDER_TOKEN` 回全部，`coach.items` 彙總）。目前沒有寄信，供排程輪詢後由 bot 通知。
- 注意：Vercel 上資料存在 `/tmp`，冷啟動會重置。
