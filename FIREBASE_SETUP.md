# 🔥 《聖誕極地山村》Firebase 全場即時同步 3 分鐘設定指南

完成以下步驟後，網站即可免費支援：
1. **一鍵全場反轉與同步計時**（只有「總控帳號」可推進全場進度）。
2. **多部工作人員手機即時協作《煙囪屋暗拍》**（關主／總控同時記入到場人數與最低成交價，互不覆蓋）。
3. **玩家終局自算分數即時匯入 GM《全場玩家分數總覽》**（只有關主／總控可查看及核實，其他玩家看不到）。
4. **《個人劇情與線索簿》（`#/clues`）**：參加者綁定村民證編號並輸入任務驗證碼，只有符合回合／身份資格者先能讀取自己已解鎖嘅線索卡；GM 可隨時編輯任務及開放「最終線索兌換」。

---

## 步驟 1：免費建立 Firebase 專案（免信用卡）

1. 用活動專用或你的 Google 帳號打開 [Firebase Console](https://console.firebase.google.com/)。
2. 點擊 **「建立專案 (Create a project)」**，專案名稱輸入例如 `polar-village-live`。
3. 點 **「建立專案」** 等待約 20 秒完成（Spark 免費方案免綁信用卡，不會意外扣費）。

---

## 步驟 2：建立新加坡 Realtime Database

1. 左側選單打開 **Build（建構）→ Realtime Database**。
2. 點 **「Create Database（建立資料庫）」**。
3. **地區務必揀 `Singapore (asia-southeast1)`**（香港／中大戶外連線延遲最低）。
4. 安全規則先揀 **Start in locked mode（鎖定模式）** 即可，第 4 步會貼入完整權限規則。

---

## 步驟 3：建立 2 個雲端分級帳號（Email／密碼）

1. 左側選單打開 **Build（建構）→ Authentication** → 點 **Get started**。
2. 喺 **Sign-in method（登入方式）** 揀 **Email/Password**，打開第一個 **Email/Password** 開關 → 按 **Save**。
3. 切換去上方 **Users（使用者）** 分頁 → 按 **Add user** 建立以下兩個帳號（可設兩組唔同密碼）：
   - **帳號 A（總控專用）**：
     - Email：`gm@polar-village.hk`
     - 權限：全場計時、第三回合反轉、煙囪屋紀錄、玩家分數總覽與核實、**個人劇情任務管理／最終線索兌換開關**、彩排清空全部雲端紀錄。
   - **帳號 B（前線關主共用）**：
     - Email：`staff@polar-village.hk`
     - 權限：即時填寫與查看 5 間煙囪屋數據、查看與核實玩家分數總覽、查看個人劇情驗證碼及玩家解鎖進度；**安全鎖定無法修改全場計時、觸發反轉或竄改任務題庫**。

---

## 步驟 4：貼上完整鎖定安全規則（最重要！）

返去 **Realtime Database → Rules（規則）** 分頁，全選覆蓋並貼上以下完整規則，然後按 **Publish（發布）**：

> 注意：如果步驟 3 你自訂咗其他電郵，請把下面規則入面嘅 `'gm@polar-village.hk'` 同 `'staff@polar-village.hk'` 改成對應電郵！

```json
{
  "rules": {
    ".read": false,
    ".write": false,
    "liveState": {
      ".read": true,
      ".write": "auth != null && auth.token.email == 'gm@polar-village.hk'",
      ".validate": "newData.hasChildren(['twistUnlocked', 'twistUpdatedAtMs', 'updatedAtMs']) && newData.child('twistUnlocked').isBoolean() && newData.child('twistUpdatedAtMs').isNumber() && newData.child('updatedAtMs').isNumber()"
    },
    "duskAuctions": {
      ".read": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk')",
      ".write": "auth != null && auth.token.email == 'gm@polar-village.hk'",
      "$nightKey": {
        ".validate": "$nightKey == 'n1' || $nightKey == 'n2' || $nightKey == 'n3'",
        "bedsPerHouse": {
          ".write": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk')",
          ".validate": "newData.isNumber() && (newData.val() == 3 || newData.val() == 4)"
        },
        "bedsUpdatedAtMs": {
          ".write": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk')",
          ".validate": "newData.isNumber()"
        },
        "bedsUpdatedBy": {
          ".write": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk')",
          ".validate": "newData.isString() && newData.val().length <= 32"
        },
        "houses": {
          "$houseId": {
            ".write": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk')",
            ".validate": "($houseId == '1' || $houseId == '2' || $houseId == '3' || $houseId == '4' || $houseId == '5') && newData.hasChildren(['attendance', 'minBid', 'updatedAtMs']) && newData.child('attendance').isNumber() && newData.child('attendance').val() >= 0 && newData.child('attendance').val() <= 99 && newData.child('minBid').isNumber() && newData.child('minBid').val() >= 0 && newData.child('minBid').val() <= 999 && newData.child('updatedAtMs').isNumber() && (!newData.hasChild('updatedBy') || (newData.child('updatedBy').isString() && newData.child('updatedBy').val().length <= 32))"
          }
        }
      }
    },
    "playerScores": {
      ".read": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk')",
      ".write": "auth != null && auth.token.email == 'gm@polar-village.hk'",
      "$playerId": {
        ".write": "(newData.exists() && $playerId.beginsWith('pv_') && $playerId.length >= 12 && $playerId.length <= 36) || (auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk'))",
        ".validate": "newData.hasChildren(['playerName', 'faction', 'teamWon', 'boardedSled', 'honorStickers', 'remainingCoins', 'premiumGifts', 'lostLoreFragments', 'coalCards', 'updatedAtMs'])",
        "playerName": { ".validate": "newData.isString() && newData.val().length >= 1 && newData.val().length <= 32" },
        "playerGroup": { ".validate": "newData.isString() && newData.val().length <= 24" },
        "faction": { ".validate": "newData.val() == 'red' || newData.val() == 'blue'" },
        "teamWon": { ".validate": "newData.isBoolean()" },
        "boardedSled": { ".validate": "newData.isBoolean()" },
        "honorStickers": { ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 999" },
        "remainingCoins": { ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 999" },
        "premiumGifts": { ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 999" },
        "lostLoreFragments": { ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 99" },
        "coalCards": { ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 99" },
        "updatedAtMs": { ".validate": "newData.isNumber()" },
        "$other": { ".validate": false }
      }
    },
    "scoreReviews": {
      ".read": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk')",
      ".write": "auth != null && auth.token.email == 'gm@polar-village.hk'",
      "officialWinner": {
        ".write": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk')",
        ".validate": "newData.val() == 'auto' || newData.val() == 'red' || newData.val() == 'blue'"
      },
      "metaUpdatedAtMs": {
        ".write": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk')",
        ".validate": "newData.isNumber()"
      },
      "metaUpdatedBy": {
        ".write": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk')",
        ".validate": "newData.isString() && newData.val().length <= 32"
      },
      "players": {
        "$playerId": {
          ".write": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk')",
          ".validate": "newData.hasChildren(['verified', 'wokeSanta', 'redNoseFromRed', 'redNoseFromBlue', 'updatedAtMs']) && newData.child('verified').isBoolean() && newData.child('wokeSanta').isBoolean() && newData.child('redNoseFromRed').isBoolean() && newData.child('redNoseFromBlue').isBoolean() && newData.child('updatedAtMs').isNumber() && (!newData.hasChild('updatedBy') || (newData.child('updatedBy').isString() && newData.child('updatedBy').val().length <= 32))"
        }
      }
    },
    "personalPlot": {
      "config": {
        ".read": true,
        ".write": "auth != null && auth.token.email == 'gm@polar-village.hk'",
        ".validate": "newData.hasChildren(['finalClueOpen', 'currentRoundOverride', 'updatedAtMs']) && newData.child('finalClueOpen').isBoolean() && newData.child('currentRoundOverride').isNumber() && newData.child('currentRoundOverride').val() >= 0 && newData.child('currentRoundOverride').val() <= 4 && newData.child('updatedAtMs').isNumber()"
      },
      "missions": {
        ".read": true,
        ".write": "auth != null && auth.token.email == 'gm@polar-village.hk'"
      },
      "gmMissions": {
        ".read": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk')",
        ".write": "auth != null && auth.token.email == 'gm@polar-village.hk'"
      },
      "vault": {
        ".read": false,
        ".write": "auth != null && auth.token.email == 'gm@polar-village.hk'",
        "$missionId": {
          "$vaultKey": {
            ".read": "!data.exists() || ((!data.child('requiresFinalOpen').exists() || data.child('requiresFinalOpen').val() != true || root.child('personalPlot/config/finalClueOpen').val() == true) && (!data.child('requiresTwist').exists() || data.child('requiresTwist').val() != true || root.child('liveState/twistUnlocked').val() == true) && (!data.child('minRound').exists() || (data.child('minRound').isNumber() && data.child('minRound').val() <= 1) || (data.child('minRound').val() == 2 && ((root.child('liveState/clock/stepIdx').isNumber() && root.child('liveState/clock/stepIdx').val() >= 5) || root.child('liveState/twistUnlocked').val() == true || (root.child('personalPlot/config/currentRoundOverride').isNumber() && root.child('personalPlot/config/currentRoundOverride').val() >= 2))) || (data.child('minRound').val() == 3 && ((root.child('liveState/clock/stepIdx').isNumber() && root.child('liveState/clock/stepIdx').val() >= 10) || root.child('liveState/twistUnlocked').val() == true || (root.child('personalPlot/config/currentRoundOverride').isNumber() && root.child('personalPlot/config/currentRoundOverride').val() >= 3))) || (data.child('minRound').val() == 4 && ((root.child('liveState/clock/stepIdx').isNumber() && root.child('liveState/clock/stepIdx').val() >= 16) || (root.child('personalPlot/config/currentRoundOverride').isNumber() && root.child('personalPlot/config/currentRoundOverride').val() >= 4))))) || (auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk'))"
          }
        }
      },
      "unlocks": {
        ".read": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk')",
        ".write": "auth != null && auth.token.email == 'gm@polar-village.hk'",
        "$cardSerial": {
          "profile": {
            ".read": true,
            ".write": "$cardSerial.matches(/^PV-(0[1-9]|[12][0-9]|30)$/) && newData.hasChildren(['playerName', 'updatedAtMs']) && newData.child('playerName').isString() && newData.child('playerName').val().length >= 1 && newData.child('playerName').val().length <= 32 && newData.child('updatedAtMs').isNumber()"
          },
          "clues": {
            ".read": "$cardSerial.matches(/^PV-(0[1-9]|[12][0-9]|30)$/) || (auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk'))",
            "$missionId": {
              ".write": "$cardSerial.matches(/^PV-(0[1-9]|[12][0-9]|30)$/) && !data.exists() && newData.exists() && newData.hasChildren(['missionId', 'missionTitle', 'clueTitle', 'clueBody', 'clueTag', 'unlockedAtMs', 'unlockedRound', 'vaultKey']) && newData.child('missionId').val() == $missionId && newData.child('missionTitle').isString() && newData.child('clueTitle').isString() && newData.child('clueBody').isString() && newData.child('clueTag').isString() && newData.child('unlockedAtMs').isNumber() && newData.child('unlockedRound').isNumber() && newData.child('vaultKey').isString() && newData.child('vaultKey').val().matches(/^[a-f0-9]{32}$/) && root.child('personalPlot/vault/' + $missionId + '/' + newData.child('vaultKey').val()).exists()"
            }
          }
        }
      }
    }
  }
}
```

呢份規則確保：
- 任何玩家手機都可以**即時免登入讀取** `/liveState`（自動反轉＋跟隨時鐘），同埋淨係可以**寫入自己部手機嗰一筆** `/playerScores/$playerId`（無辦法讀取或修改其他人嘅分數）。
- `personalPlot/vault` 禁止列出清單：未到達指定回合、未解鎖中場真相、GM 未開放「最終線索兌換」、或驗證碼／村民證資格不符時，Firebase 直接拒絕讀取，**線索正文完全唔會傳送到玩家手機**；同一個任務重複提交亦因為 `!data.exists()` 規則而只記一次。
- `staff@polar-village.hk`（關主）可以協作更新煙囪屋、查看／核實玩家分數總覽，以及查看個人劇情驗證碼同解鎖進度，但**完全無法寫入 `/liveState`、竄改任務題庫或清空全場數據**。
- `gm@polar-village.hk`（總控）掌握全場推進、第三回合反轉、個人劇情管理／最終線索開關同彩排一鍵清空權限。

---

## 步驟 5：接駁設定（GitHub Actions Variables 或本機 `.env.local`）

為免將專案的 Firebase Web 設定直接硬編碼到公開程式碼庫，Firebase 連線設定會於建置時由 GitHub Repo **Settings → Secrets and variables → Actions → Variables**（或本機 `.env.local`）注入 [`src/lib/firebaseConfig.ts`](src/lib/firebaseConfig.ts)（預設總控電郵為 `gm@polar-village.hk`、預設關主協作電郵為 `staff@polar-village.hk`）。請設定以下變數：
- `VITE_FIREBASE_API_KEY`
- `VITE_FIREBASE_AUTH_DOMAIN`
- `VITE_FIREBASE_DATABASE_URL`
- `VITE_FIREBASE_PROJECT_ID`
- `VITE_FIREBASE_APP_ID`
- `VITE_FIREBASE_GM_EMAIL`（選填，預設為 `gm@polar-village.hk`）
- `VITE_FIREBASE_STAFF_EMAIL`（選填，預設為 `staff@polar-village.hk`）

---

## 步驟 6：活動前 1 分鐘實測清單

1. **手機 A（玩家）**：打開首頁 `#/`（唔使入控場台），試點底部 **「📖 線索簿（#/clues）」** 綁定村民證編號同姓名。
2. **手機 B（總控）**：打開 `#/gm` → **總控崗位 → 場務與重設**，用 `gm@polar-village.hk` 登入雲端主控，再打開底部 **「📜 個人劇情」** → 點 **「✨ 一鍵載入示範任務範本」**。
3. **手機 C（關主，例如 點1-2）**：打開 `#/gm` → 切換去 **點1-2** → 點 **🏠 煙囪暗拍 → 登入雲端同步**，用 `staff@polar-village.hk` 登入。
4. **實測煙囪屋與線索解鎖**：
   - 手機 C 更新「煙囪屋 1」人數與底價，確認手機 B 喺 1–2 秒內即時見到數字更新。
   - 手機 A 喺 **「📖 線索簿」** 試用錯誤驗證碼（顯示「暫時未能解鎖，線索簿維持不變」），再用正確驗證碼 `SNOW-101` 解鎖第一條線索並確認重複提交唔會重複計算；最後喺手機 B 開啟 **「🗝️ 最終線索兌換」** 後再用 `STAR-404` 驗證解鎖。
5. **實測反轉與玩家分數匯總**：
   - 手機 B 點 **「⚡ 開啟第三回合真相」→ 雙擊「⚡ 一鍵全場反轉」**，確認手機 A 喺 1–2 秒內自動進入下半場。
   - 手機 A 打開 **「🧮 終局積分試算（#/score）」**，輸入姓名與幾張貼紙後，確認手機 B／C 打開底部 **「🏆 玩家分數總覽」** 即時見到該名玩家同分數，並試用 **「🔴 紅隊勝／🔵 藍隊勝」** 及 **「✅ 標記已核實」**。
6. **彩排完畢復原**：手機 B（總控）喺分數總覽點 **「🧹 清空全部雲端分數」**、喺個人劇情紀錄點 **「🧹 清空全部解鎖紀錄」**（並視乎需要關閉「最終線索兌換」）、喺煙囪屋各晚點 **「清空暗拍紀錄」**、雙擊 **「🔒 全場切回上半場」** 並把計時重設返 `1/18`，全場即恢復正式開場狀態！

