# 🔥 《聖誕極地山村》Firebase 全場即時同步 3 分鐘設定指南

完成以下步驟後，總控只需要喺「工作人員控場台」按一次，**全場玩家同工作人員手機都會喺 1–2 秒內自動反轉畫面並同步全場計時進度**（同時保留 WhatsApp 連結／QR 作為戶外斷網後備）。

---

## 步驟 1：免費建立 Firebase 專案（免信用卡）

1. 用活動專用或你的 Google 帳號打開 [Firebase Console](https://console.firebase.google.com/)。
2. 點擊 **「建立專案 (Create a project)」**，專案名稱輸入例如 `polar-village-live`。
3. Google Analytics 可直接關閉（無需開啟），點 **「建立專案」** 等待約 20 秒完成。

---

## 步驟 2：建立新加坡 Realtime Database

1. 左側選單打開 **Build（建構）→ Realtime Database**。
2. 點 **「Create Database（建立資料庫）」**。
3. **地區請務必揀 `Singapore (asia-southeast1)`**（香港／中大戶外連線延遲最低）。
4. 安全規則先揀 **Start in locked mode（鎖定模式）** 即可，下一步會貼入專用安全規則。

---

## 步驟 3：建立唯一「總控雲端帳號」（Email／密碼）

1. 左側選單打開 **Build（建構）→ Authentication** → 點 **Get started**。
2. 喺 **Sign-in method（登入方式）** 揀 **Email/Password**，打開第一個 **Email/Password** 開關 → 按 **Save**。
3. 切換去上方 **Users（使用者）** 分頁 → 點 **Add user**：
   - **Email**：輸入 `gm@polar-village.hk`（或你自訂嘅總控電郵，需記住並配合規則使用）
   - **Password**：設定一組強密碼（至少 8 位，活動當日只交畀總控登入一次即可）

---

## 步驟 4：貼上鎖定安全規則（防玩家亂改）

返去 **Realtime Database → Rules（規則）** 分頁，全選覆蓋並貼上以下規則，然後按 **Publish（發布）**：

> 注意：如果步驟 3 你唔係用 `gm@polar-village.hk`，請把下面嘅 `'gm@polar-village.hk'` 改成你設定嗰個總控電郵！

```json
{
  "rules": {
    ".read": false,
    ".write": false,
    "liveState": {
      ".read": true,
      ".write": "auth != null && auth.token.email == 'gm@polar-village.hk'",
      ".validate": "newData.hasChildren(['twistUnlocked', 'twistUpdatedAtMs', 'updatedAtMs']) && newData.child('twistUnlocked').isBoolean() && newData.child('twistUpdatedAtMs').isNumber() && newData.child('updatedAtMs').isNumber()"
    }
  }
}
```

呢份規則確保：
- 任何玩家手機都可以**即時免登入讀取** `/liveState`（零門檻、全自動反轉及跟隨時鐘）。
- 只有登入咗你指定總控電郵嘅手機先有權限寫入反轉或修改計時，就算有人打開網頁原始碼都改唔到全場狀態。

---

## 步驟 5：複製設定接駁網站（二選一）

1. 去 Firebase 左上角 ⚙️ **Project settings（專案設定）→ General（一般設定）**。
2. 碌落去 **Your apps**，點 **Web 圖示 `</>`** → 輸入名稱 `polar-village-web`（唔使勾 Firebase Hosting）→ 點 **Register app**。
3. 你會見到一段 `firebaseConfig = { apiKey: "...", authDomain: "...", databaseURL: "...", projectId: "...", ... }`（留意確保包含 **`databaseURL`**；如果無顯示，可去 Realtime Database → Data 頁頂端複製 `https://...-default-rtdb.asia-southeast1.firebasedatabase.app`）。

### 方法 A：直接貼返畀我（最快）
直接把呢段 `firebaseConfig`（同你設嘅總控電郵，如非預設 `gm@polar-village.hk`）貼喺對話回覆我，我幫你填入 [`src/lib/firebaseConfig.ts`](src/lib/firebaseConfig.ts) 並 push 上 GitHub Pages。

### 方法 B：自己設喺 GitHub Actions Variables（唔使寫入程式碼）
去 GitHub Repo **Settings → Secrets and variables → Actions → Variables** 新增以下 Repository Variables，再觸發 Deploy Workflow：
- `VITE_FIREBASE_API_KEY`
- `VITE_FIREBASE_AUTH_DOMAIN`
- `VITE_FIREBASE_DATABASE_URL`
- `VITE_FIREBASE_PROJECT_ID`
- `VITE_FIREBASE_APP_ID`
- `VITE_FIREBASE_GM_EMAIL`（選填，預設為 `gm@polar-village.hk`）

---

## 步驟 6：活動前雙手機 30 秒實測清單

1. 手機 A（玩家）：打開首頁 `#/`（唔使入控場台）。
2. 手機 B（總控）：打開控場台 `#/gm` → 右上角 **☁️ → 場務與重設（或開啟第三回合真相彈窗）**，用 `gm@polar-village.hk` + 密碼登入一次雲端主控（登入狀態會保留）。
3. 喺手機 B 切換時段並按 **▶ 開始倒數**：檢查手機 A 首頁右上角「現場計時」同各時段指引是否 1–2 秒內自動跳同步。
4. 喺手機 B 按 **「⚡ 開啟第三回合真相」→ 雙擊「⚡ 一鍵全場反轉」**：確認手機 A 喺 1–2 秒內自動變暗紫紅、震機並彈出下半場真相！
5. 實測完畢後，喺手機 B 雙擊 **「🔒 全場切回上半場」** 並把全場計時重設返第 1 步（`1/18`），全場就會即刻恢復上半場雪夜狀態，準備好正式開場！
