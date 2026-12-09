# 《聖誕極地山村》Polar Village — 實境解謎純靜態網站（方案 A）

為棋會聖誕聯歡《聖誕極地山村》（30 人陣營對抗＋校園定向解謎）度身訂造的**零伺服器、零資料庫、純靜態 GitHub Pages 手機網頁應用**。  
整體視覺對齊官方過膠身份證件與《證件防偽檢測器》的 **松針深綠（`#081913`）× 古典聖誕金（`#dfb860`）× 緋紅／午夜藍** 美學。

---

## 功能一覽

### 1. 玩家主站（`#/`）
- **雙階段劇情面板**：前半場只顯示逃離暴風雪與基本規則，防劇透；中場由工作人員公佈暗號（Demo：`AWAKEN`／`SANTA`／`1225`／`感化村`／`反轉`）後即時解鎖「聖誕感化村」紅藍陣營真相、5 據點結界拔河表、不對稱控制表與 Round 4 雪橇座位規則。
- **4 小時 16 階段完整行程表**、**5 大中大據點＋炎公雪具（龐萬倫 202）＋大學站／Inno 330 地圖指引**、**6 張異星噩兆卡圖鑑**。

### 2. 7 款手機觸控解謎機（`#/p/<slug>`）
所有謎題均共用防作弊外殼（`PuzzleShell`）：5 分鐘獨立倒數、**4 層防 F5 重整持久計時**（Cookie + `localStorage` + `sessionStorage` + `window.name`）、`beforeunload` 警告、Web Audio 零依賴合成音效、螢幕震動回饋、通關結算憑證與關主 PIN 驗收功能。

| 編號 | 謎題名稱 | 路線 | 類型與機制 |
| --- | --- | --- | --- |
| **逃 R1.1** | 塵封倉庫 | `#/p/tao-r1-1` | 4×5 滑塊華容道（BFS 驗證最優 49 單位步，支援流暢手機拖曳） |
| **逃 R1.2** | 結霜油泵 | `#/p/tao-r1-2` | 盲測機械磅燃料台（精確 1/4 L 整數運算、4.0 kg 皮重、6 步最優解 11L / 20.5kg、5 秒點火冷卻） |
| **願 R3.1** | 星願圖靈機 | `#/p/yuan-r3-1` | 致敬《Turing Machine》桌遊（18 組驗證機家族、4 位題號確定性嚴格最小唯一解、每輪 3 問、5 秒校準／8 秒誤判冷卻） |
| **願 R3.2** | 星環雙願陣 | `#/p/yuan-r3-2` | 極難無邊界 5×5 紅藍雙色星環盲測（上下①–⑤／左右A–E相通、2.5 秒高壓透視＋5 秒過載冷卻） |
| **願 R3.3** | 願力彩繪窗 | `#/p/yuan-r3-3` | 致敬《Sagrada 聖家堂》4×4 彩窗骰子（相鄰異色異點＋行列總和約束、4 位題號確定性生成） |
| **願 R4.1** | 冰盤孤騎 | `#/p/yuan-r4-1` | 5×5 西洋棋 Solitaire Chess 6 步連鎖吃子清盤至中心 `c3` |
| **憶 R1.1** | 千里奔襲 | `#/p/yi-r1-1` | 中國象棋殘局《雙馬飲泉》紅先 3 步殺互動練習版 |

### 3. 證件防偽檢測器（`#/verify`）
- 內置 **30 張 Demo 身份證號**（`PV-01`–`PV-20` 紅隊壞細路、`PV-21`–`PV-30` 藍隊好細路），以雜湊比對防玩家直接打開原始碼劇透。
- **基礎模式**：任何玩家輸入編號即可驗明真偽，假證顯示偽造警告。
- **陣營查驗模式**：需輸入一次性技能授權碼（Demo：`SCAN-2026`／`EYE-SANTA`／`VERIFY-01`／`1225`）方可查驗「紅隊・壞細路」或「藍隊・好細路」。

### 4. 結界推算與雪橇計分器（`#/score`）
- 依《規則總覽》實作 30 人（20 紅 vs 10 藍）完整計分公式、5 據點結界控制計算、聖誕之父手令（反轉 1 個據點）與 Round 4 雪橇登車名額（`0 據點 ➔ 3 位｜1 ➔ 8 位｜2 ➔ 14 位｜3+ ➔ 全員無限`）。

### 5. 關主 PIN 控制台（`#/gm`）
- 以關主 PIN（Demo：`1225`）解鎖。
- **5 據點結界即時儀表板**：一鍵以官方不對稱規則加減各據點控制值（`-5..+5`），即時換算紅藍控場與雪橇名額。
- **全題庫正解與 4 位題號即時反查**：輸入玩家手機上的 `#1000–#9999` 題號，即時還原《星願圖靈機》密碼與 5 條真條件、《星環雙願陣》彩色正解圖、《願力彩繪窗》16 格解答與《冰盤孤騎》完整 6 步吃子順序。

### 6. 38×38mm A4 過膠題紙 QR 總表（`public/qr/print-sheet.html`）
- 內建 `npm run qr` 批次產生全部 11 個入口的 **SVG 向量檔**、**600px 高清 PNG** 與 **100% 實寸 38×38mm A4 列印總表**（部署後亦可直接開啟 `/qr/print-sheet.html` 列印）。

---

## 本地開發與測試

```bash
npm install
npm test        # 執行 Vitest 單元測試（驗證華容道、油泵、圖靈機、雙願陣、彩繪窗、孤騎、象棋、防偽與計分）
npm run qr      # 重新生成 public/qr/*.svg、*.png 與 print-sheet.html
npm run build   # TypeScript 檢查 + Vite 靜態打包至 dist/
npm run dev     # 啟動本地開發伺服器
```

如需指定自訂網域生成 QR Code：
```bash
BASE_URL=https://你的帳號.github.io/polar-village-game/ npm run qr
```

---

## 活動前必改設定（正式上場前）

1. **更改關主 PIN 與中場反轉暗號**：編輯 [`src/lib/prng.ts`](src/lib/prng.ts) 內的雜湊值（可使用 `fnv1aHash` 預先計算新 PIN 與新暗號的雜湊）。
2. **替換 30 張實體身份證編號與技能授權碼**：編輯 [`src/data/cards.ts`](src/data/cards.ts)，將正式印製的 30 個證件序號改以 `fnv1aHash` 雜湊寫入。
3. **列印 QR Code**：執行 `npm run qr`，以瀏覽器打開 `public/qr/print-sheet.html`（或部署後的 `https://mononx.github.io/polar-village-game/qr/print-sheet.html`），列印時選 **「實際大小 100%」**，剪下過膠貼於 A4 題紙。

---

## 部署到 GitHub Pages（一鍵自動化）

本 repo 已內置 [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml)（每次 push 到 `main` 自動跑測試 ➔ 生成 QR ➔ 打包 ➔ 部署 Pages）：

```bash
# 1. 於 GitHub 建立公開空 repo：https://github.com/new  (名稱：polar-village-game)
# 2. 推送本地 main 分支
git push -u origin main
```

3. 到 GitHub Repo 的 **Settings ➔ Pages ➔ Build and deployment ➔ Source** 選擇 **GitHub Actions**。
4. 約 1 分鐘後即可於 **`https://mononx.github.io/polar-village-game/`** 正式啟用！
