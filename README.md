# UniHakka · 客華即時字幕

可直接匯入 Vercel 的客語字幕網站，使用官方 `@aihakkalab/agent-client` v2 前端套件，API 固定連到 `https://hakkagpt.ouob.net`。

## 在 Vercel 發布

1. 在 Vercel 選 **Add New → Project**，匯入 `nokosii/unihakka`。
2. Root Directory 使用儲存庫根目錄，Framework Preset 選 **Other**。
3. Node.js 使用 **24.x**。專案已附 `vercel.json`：Install Command 為 `npm ci`、Build Command 為 `npm run build`、Output Directory 為 `dist`，不必另外覆寫。
4. 在 Environment Variables 新增 **`HAKKA_API_KEY`**，值填入你的 hakkaGPT API 金鑰。Production 與需要使用的 Preview 環境都要設定。這是伺服器環境變數，勿加 `NEXT_PUBLIC_` 或 `VITE_` 前綴。
5. 按 Deploy。若部署後才新增或修改環境變數，請重新部署。
6. 開啟 HTTPS 網址，按「開始收音」並允許麥克風。

API 金鑰、登入密碼、TOTP 種子與長效 JWT 都沒有放進儲存庫。發布只需要 `HAKKA_API_KEY`，不需要登入測試站，也不需要另外部署 hakkaGPT 或 LiveKit。

## 保留的功能

- 客語語音辨識為客語漢字，並翻譯為繁體華語。
- 客語字幕、華語字幕、雙語字幕切換。
- 雙語左右對照；單語置中，不顯示歷史欄。
- 文字連續顯示，移除原文換行與段落間距，依欄寬自然換行。
- 最多顯示最新 10 個實際行；小螢幕依可用高度顯示較少行。
- 預設字級 28，可調整 24–64；開始／暫停、清除、全螢幕與支援瀏覽器的螢幕常亮。
- 「匯出文字」下載 UTF-8 TXT：包含本頁自開始或上次清除後的全部客語逐字稿與華語譯文，依辨識段落編號配對，方便書面比對，不受畫面 10 行或目前顯示模式限制。翻譯中、翻譯失敗與未定稿文字會明確標示；等待翻譯完成後可重新匯出。檔名及匯出時間使用台灣時區。請在清除或重新整理前匯出。
- 短效權杖更新、簽章 HttpOnly Cookie 訪客隔離、文字串流與套件提供的斷線恢復。

## 部署架構

`dist/` 是靜態前端。`api/index.js` 是原生 Vercel Node.js Web handler，將 `/api/*` 轉給 `server/gateway.js`，直接回傳串流，不先緩衝整段翻譯。

API 金鑰只用來在後端交換短效 `hkt_` 權杖，瀏覽器只取得短效權杖。API 路由固定轉送到 hakkaGPT 的必要 v2 端點；音訊由瀏覽器直接連到 hakkaGPT 的 LiveKit 服務，不經 Vercel Function。沒有自建 WebSocket 伺服器。

`vercel.json` 已啟用 Fluid compute、300 秒函式上限與請求取消。300 秒限制的是單次 API／翻譯串流，不是整場收音時間。

## 本機開發與驗證

需要 Node.js 24。

```sh
npm ci
npm test
npm run build
```

複製 `.env.example` 為 `.env.local`，填入 `HAKKA_API_KEY`，再執行：

```sh
npm run dev
```

開啟 `http://localhost:5187`。未設定金鑰時仍可查看介面及切換模式，收音與翻譯需要有效金鑰。`.env.local` 不會進入 Git。

`npm run check:upstream` 可驗證真實平台的工作階段、客語語音通行證與翻譯；從 stdin 提供一個包含 `apiKey` 的 JSON，不要把金鑰放在命令列參數中。此檢查會使用上游用量。自動測試不需要金鑰，包含字幕行數、連續文字、訪客隔離、路由轉送、權杖更新與 SSE 串流取消。

## 套件與平台限制

官方前端套件採用 `AIHakkaLab/hakkaGPT` 提交 `d9b8c95cb4c6dc150a7007ad68071877374ee01f` 隨附的 `@aihakkalab/agent-client` 0.1.0 tarball，保存於 `vendor/`；LiveKit 客戶端固定為 2.23.0。Vercel 安裝時不需要 GitHub Packages 存取權杖。

華語譯文會比辨識文字稍晚出現。字幕頁不播放助理聲音，辨識後會嘗試取消助理回覆；上游仍未提供專用純 STT 模式，不能保證取消前完全沒有回覆運算。音訊與逐字稿依 hakkaGPT 的保存政策處理；本頁不自行保存錄音或字幕，刷新或清除後移除。實際辨識準確率仍需試講確認。

Vercel 發布後若無法收音，先確認 HTTPS、麥克風權限及 `HAKKA_API_KEY`，再看 Vercel Runtime Logs；翻譯或語音上游錯誤不一定是前端問題。
