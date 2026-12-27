# 🔥 《聖誕極地山村》Firebase 全場即時同步 3 分鐘設定指南

完成以下步驟後，網站即可免費支援：
1. **一鍵全場反轉與同步計時**（只有「總控帳號」可推進全場進度）。
2. **多部工作人員手機即時協作《煙囪屋暗拍》與《據點佔領》**（關主／總控同時記入到場人數、底價、結界與手令，並自動投影到參加者唯讀「據點現況」`/areaControlPublic`）。
3. **即時《公告欄》（`/announcements`）**：GM 可直接於公告欄發佈、置頂或刪除公告，參加者端顯示未讀提醒並即時同步收看。
4. **玩家終局自算分數即時匯入 GM《全場玩家分數總覽》＋核實後防竄改鎖定**（一旦標記已核實，玩家手機即無法擅自改分）。
5. **《個人劇情與線索簿》（`#/clues`）**：參加者一次性裝置綁定村民證編號並輸入驗證碼，只有符合回合／身份資格者先能讀取本人線索。
6. **《謎題兌獎與防重複發獎核銷》**：答對後於雲端建立單筆任務完成兌獎紀錄，GM 可即時核對並原子核銷（已領獎立即更新並鎖死防重派）。
7. **《Tool H 實體證一次性私有幕後劇本》（`#/script/...`）**：首名兌換者原子綁定所有權，其他人掃同證或開轉發連結一律不顯示內容亦不透露持有人。
8. **《獨立防作弊道具狀態與次數核銷系統》（`#/items`）**：支援單次與多次道具、即時狀態驗證（2.1）及 Firebase Transaction 原子扣次防連點（2.2），次數耗盡立即鎖死。
9. **《篤灰（陣營指認）、坐監封鎖與獄卒放監系統》（`#/snitch`、`#/jailer`）**：每位參加者全場限用 1 次（固定指認 3 位參加者與陣營），由 Firebase 安全規則對照 GM 保密庫執行**逐一盲測核對**（舉報者絕對不會得知猜中幾位或哪幾位對錯）。被成功指證累計滿 5 次即觸發 `isJailed: true` 強制坐監封鎖（獨立狀態，防止釋放後瞬間重抓），鎖死所有【遊戲互動】功能並於 RTDB 規則層阻擋寫入；**全體管理人員（`gm` / `staff` / `jailer`）皆可強制坐監，前線一般關主（`staff`）嚴格無權解除坐監；日常放監由獄卒（`jailer@polar-village.hk`）負責，緊急排解亦可由總控（`gm@polar-village.hk`）透過「⚡ 開發者模式」God Mode 執行**。
10. **《GM 現場道具劇情確認與防重計分帳本》**：跨關卡確認交回道具／完成事件並原子記分，支持總控開關是否讓玩家即時查看官方分。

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

## 步驟 3：啟用 2 種登入方式並建立工作人員帳號

1. 左側選單打開 **Build（建構）→ Authentication** → 點 **Get started**。
2. 喺 **Sign-in method（登入方式）** 啟用以下兩個 Provider：
   - **Email/Password（電子郵件／密碼）**：打開第一個開關 → 按 **Save**。
   - **Anonymous（匿名登入 — 必須開啟！）**：按 **Add new provider → Anonymous → Enable → Save**。  
     *(玩家手機免註冊即可自動取得專屬裝置憑證 `auth.uid`，用來綁定純數字玩家編號 `1..50`（開局可動態調整 `30–50` 人）搭配姓名至 `players/player_<編號>`、防止道具冒用並確保篤灰全場僅限 1 次，且同姓名可跨裝置重入取回原進度。)*
3. 切換去上方 **Users（使用者）** 分頁 → 按 **Add user** 建立工作人員帳號（帳號 A、B、D 建議必建，帳號 C 選填；可設不同密碼）：
   - **帳號 A（總控專用 — 3 大主分頁＋齒輪設定選單＋God Mode 開發者模式）**：
     - Email：`gm@polar-village.hk`
     - 權限：戰況總覽（半自動多回合倒計時、**⚡ 中場反轉・一鍵切換**、據點即時控制、**煙囪屋床位總覽與最低價**、篤灰與玩家狀態總覽、**30–50 人動態 1:2 隨機／手動陣營派發**及**強制坐監**）、現場救援與查驗（道具快查／作廢、任務答案備查）、公告與廣播（分色公告發布＋當前／下一階段廣播稿），以及齒輪設定選單（道具庫、多答案題庫暗號與 `/workspace`、回合預設時長、系統維護，以及 **⚡ 開發者模式（God Mode）** 單一玩家強制修復／Raw Data Inspector／T000 測試開關）。擁有全資料庫最高讀寫權限（含 `.validate` 覆寫 bypass）；日常戰況總覽頁維持不顯示解除坐監按鈕，僅於開發者模式內提供緊急釋放。
   - **帳號 B（前線關主共用 — 極簡 2 分頁）**：
     - Email：`staff@polar-village.hk`
     - 權限：現場救援與查驗（查詢玩家編號與**強制坐監**、**煙囪屋床位總覽與最低價（完整讀寫：可自訂統一／單屋 0–20 床、到場人數、最低價與清空本晚紀錄）**、道具真偽快查與作廢、任務答案備查）及唯讀公告與廣播／規則手冊；亦支援協作煙囪屋與據點。**隱藏齒輪設定與敏感陣營資訊，且無權解除坐監（`isJailed: false`）**。
   - **帳號 C（文案編輯員，選填 — 供組員填 36 題／改文案專用）**：
     - Email：`editor@polar-village.hk`
     - 權限：專用登入 `#/editor`「文案與 36 題編輯室」，只可進行「✏️ 點字直編」、修改 36 題題庫（題目／答案／提示）及 Excel／CSV 匯入匯出（同步至 `/siteCopy`）；**無法登入總控控場、無法改動計時、反轉或保密陣營庫**。
   - **帳號 D（獄卒專用 — 極簡 2 分頁＋`#/jailer` 專屬放監權限）**：
     - Email：`jailer@polar-village.hk`（可用環境變數 `VITE_FIREBASE_JAILER_EMAIL` 自訂）
     - 密碼：請於 Firebase Console → Authentication → Users 建立此帳號時自行設定（建議高強度密碼，如 `PolarJailer2026!`）；**單機／離線測試模式**的預設獄卒通行碼為 `660125`。
     - 權限：**最小權限設計＋前線唯一放監權限**——可讀取 `players`、`snitchSystem/config`、`snitchSystem/roster`、`snitchSystem/exposures`、`duskAuctions`（煙囪屋床位與最低價）、`siteCopy/staff` 及快查／作廢道具，執行**「強制坐監（現場收押）」**與日常**「一鍵解除坐監（`isJailed: false`）」**；**無法讀取 `gmFactions` 保密陣營庫、無法看篤灰明細、無法改動計時／反轉或清空數據**。

---

## 步驟 4：貼上完整鎖定安全規則（最重要！）

返去 **Realtime Database → Rules（規則）** 分頁，全選覆蓋並貼上以下完整規則，然後按 **Publish（發布）**：

> 注意：如果步驟 3 你自訂咗其他電郵，請把下面規則入面嘅 `'gm@polar-village.hk'`、`'staff@polar-village.hk'`、`'editor@polar-village.hk'` 同 `'jailer@polar-village.hk'` 改成對應電郵！

```json
{
  "rules": {
    ".read": "auth != null && auth.token.email == 'gm@polar-village.hk'",
    ".write": "auth != null && auth.token.email == 'gm@polar-village.hk'",
    "liveState": {
      ".read": true,
      ".write": "auth != null && auth.token.email == 'gm@polar-village.hk'",
      ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.hasChildren(['twistUnlocked', 'twistUpdatedAtMs', 'updatedAtMs']) && newData.child('twistUnlocked').isBoolean() && newData.child('twistUpdatedAtMs').isNumber() && newData.child('updatedAtMs').isNumber())"
    },
    "players": {
      ".read": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk' || auth.token.email == 'jailer@polar-village.hk' || (root.child('snitchSystem/robinCard').exists() && root.child('players/player_' + root.child('snitchSystem/robinCard').val() + '/ownerUid').val() == auth.uid))",
      ".write": "auth != null && auth.token.email == 'gm@polar-village.hk'",
      "$playerId": {
        ".read": "auth != null",
        ".write": "auth != null && (auth.token.email == 'gm@polar-village.hk' || ($playerId.matches(/^player_([1-9]|[1-4][0-9]|50)$/) && newData.exists() && newData.child('ownerUid').val() == auth.uid && newData.child('playerId').val() == $playerId && newData.child('clientRev').val() >= 2 && (!data.exists() || data.child('playerName').val() == newData.child('playerName').val())))",
        ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.hasChildren(['playerId', 'playerNumber', 'playerName', 'ownerUid', 'boundAtMs', 'updatedAtMs']) && newData.child('playerId').val() == $playerId && newData.child('playerNumber').isString() && newData.child('playerNumber').val().matches(/^([1-9]|[1-4][0-9]|50)$/) && newData.child('playerId').val() == 'player_' + newData.child('playerNumber').val() && newData.child('playerName').isString() && newData.child('playerName').val().length >= 1 && newData.child('playerName').val().length <= 32 && newData.child('ownerUid').isString() && newData.child('boundAtMs').isNumber() && newData.child('updatedAtMs').isNumber())"
      }
    },
    "playerBindings": {
      ".read": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk')",
      ".write": "auth != null && auth.token.email == 'gm@polar-village.hk'"
    },
    "announcements": {
      ".read": true,
      ".write": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk')",
      "$announcementId": {
        ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.hasChildren(['id', 'title', 'body', 'category', 'pinned', 'authorTag', 'createdAtMs', 'updatedAtMs']) && newData.child('title').isString() && newData.child('title').val().length >= 1 && newData.child('title').val().length <= 80 && newData.child('body').isString() && newData.child('body').val().length >= 1 && newData.child('body').val().length <= 2000 && newData.child('pinned').isBoolean() && newData.child('createdAtMs').isNumber())"
      }
    },
    "duskAuctions": {
      ".read": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk' || auth.token.email == 'jailer@polar-village.hk')",
      ".write": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk')",
      "$nightKey": {
        ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || ($nightKey == 'n1' || $nightKey == 'n2' || $nightKey == 'n3')",
        "bedsPerHouse": {
          ".write": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk' || auth.token.email == 'jailer@polar-village.hk')",
          ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.isNumber() && newData.val() >= 0 && newData.val() <= 20)"
        },
        "bedsUpdatedAtMs": {
          ".write": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk' || auth.token.email == 'jailer@polar-village.hk')",
          ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.isNumber())"
        },
        "bedsUpdatedBy": {
          ".write": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk' || auth.token.email == 'jailer@polar-village.hk')",
          ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.isString() && newData.val().length <= 32)"
        },
        "houses": {
          "$houseId": {
            ".write": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk' || auth.token.email == 'jailer@polar-village.hk')",
            ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (($houseId == '1' || $houseId == '2' || $houseId == '3' || $houseId == '4' || $houseId == '5') && newData.hasChildren(['attendance', 'minBid', 'updatedAtMs']) && newData.child('attendance').isNumber() && newData.child('attendance').val() >= 0 && newData.child('attendance').val() <= 99 && newData.child('minBid').isNumber() && newData.child('minBid').val() >= 0 && newData.child('minBid').val() <= 999 && (!newData.hasChild('beds') || (newData.child('beds').isNumber() && newData.child('beds').val() >= 0 && newData.child('beds').val() <= 20)) && newData.child('updatedAtMs').isNumber() && (!newData.hasChild('updatedBy') || (newData.child('updatedBy').isString() && newData.child('updatedBy').val().length <= 32)))"
          }
        }
      }
    },
    "playerScores": {
      ".read": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk')",
      ".write": "auth != null && auth.token.email == 'gm@polar-village.hk'",
      "$playerId": {
        ".write": "(newData.exists() && $playerId.beginsWith('pv_') && $playerId.length >= 12 && $playerId.length <= 36 && root.child('scoreReviews/players/' + $playerId + '/verified').val() != true) || (auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk'))",
        ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.hasChildren(['playerName', 'faction', 'teamWon', 'boardedSled', 'honorStickers', 'remainingCoins', 'premiumGifts', 'lostLoreFragments', 'coalCards', 'updatedAtMs']))",
        "playerName": {
          ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.isString() && newData.val().length >= 1 && newData.val().length <= 32)"
        },
        "playerGroup": {
          ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.isString() && newData.val().length <= 24)"
        },
        "faction": {
          ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.val() == 'red' || newData.val() == 'blue')"
        },
        "teamWon": {
          ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.isBoolean())"
        },
        "boardedSled": {
          ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.isBoolean())"
        },
        "honorStickers": {
          ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.isNumber() && newData.val() >= 0 && newData.val() <= 999)"
        },
        "remainingCoins": {
          ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.isNumber() && newData.val() >= 0 && newData.val() <= 999)"
        },
        "premiumGifts": {
          ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.isNumber() && newData.val() >= 0 && newData.val() <= 999)"
        },
        "lostLoreFragments": {
          ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.isNumber() && newData.val() >= 0 && newData.val() <= 99)"
        },
        "coalCards": {
          ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.isNumber() && newData.val() >= 0 && newData.val() <= 99)"
        },
        "updatedAtMs": {
          ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.isNumber())"
        },
        "$other": {
          ".validate": "auth != null && auth.token.email == 'gm@polar-village.hk'"
        }
      }
    },
    "scoreReviews": {
      ".read": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk')",
      ".write": "auth != null && auth.token.email == 'gm@polar-village.hk'",
      "officialWinner": {
        ".write": "auth != null && auth.token.email == 'gm@polar-village.hk'",
        ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.val() == 'auto' || newData.val() == 'red' || newData.val() == 'blue')"
      },
      "metaUpdatedAtMs": {
        ".write": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk')",
        ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.isNumber())"
      },
      "metaUpdatedBy": {
        ".write": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk')",
        ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.isString() && newData.val().length <= 32)"
      },
      "players": {
        "$playerId": {
          ".write": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk')",
          ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.hasChildren(['verified', 'wokeSanta', 'redNoseFromRed', 'redNoseFromBlue', 'updatedAtMs']) && newData.child('verified').isBoolean() && newData.child('wokeSanta').isBoolean() && newData.child('redNoseFromRed').isBoolean() && newData.child('redNoseFromBlue').isBoolean() && newData.child('updatedAtMs').isNumber() && (!newData.hasChild('updatedBy') || (newData.child('updatedBy').isString() && newData.child('updatedBy').val().length <= 32)))"
        }
      }
    },
    "personalPlot": {
      "config": {
        ".read": true,
        ".write": "auth != null && auth.token.email == 'gm@polar-village.hk'",
        ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.hasChildren(['finalClueOpen', 'currentRoundOverride', 'updatedAtMs']) && newData.child('finalClueOpen').isBoolean() && newData.child('currentRoundOverride').isNumber() && newData.child('currentRoundOverride').val() >= 0 && newData.child('currentRoundOverride').val() <= 4 && newData.child('updatedAtMs').isNumber())"
      },
      "missions": {
        ".read": true,
        ".write": "auth != null && auth.token.email == 'gm@polar-village.hk'",
        "t000": {
          ".write": "auth != null && (auth.token.email == 'gm@polar-village.hk' || (!data.exists() && newData.exists() && newData.child('id').val() == 't000' && newData.hasChildren(['id', 'title', 'subtitle', 'minRound', 'requiresFinalOpen', 'requiresTwist', 'targetScope', 'order', 'active', 'updatedAtMs'])))"
        }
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
            ".read": "!data.exists() || ((!data.child('requiresFinalOpen').exists() || data.child('requiresFinalOpen').val() != true || root.child('personalPlot/config/finalClueOpen').val() == true) && (!data.child('requiresTwist').exists() || data.child('requiresTwist').val() != true || root.child('liveState/twistUnlocked').val() == true) && (!data.child('minRound').exists() || (data.child('minRound').isNumber() && data.child('minRound').val() <= 1) || (data.child('minRound').val() == 2 && ((root.child('liveState/clock/stepIdx').isNumber() && root.child('liveState/clock/stepIdx').val() >= 3) || root.child('liveState/twistUnlocked').val() == true || (root.child('personalPlot/config/currentRoundOverride').isNumber() && root.child('personalPlot/config/currentRoundOverride').val() >= 2))) || (data.child('minRound').val() == 3 && ((root.child('liveState/clock/stepIdx').isNumber() && root.child('liveState/clock/stepIdx').val() >= 6) || root.child('liveState/twistUnlocked').val() == true || (root.child('personalPlot/config/currentRoundOverride').isNumber() && root.child('personalPlot/config/currentRoundOverride').val() >= 3))) || (data.child('minRound').val() == 4 && ((root.child('liveState/clock/stepIdx').isNumber() && root.child('liveState/clock/stepIdx').val() >= 10) || (root.child('personalPlot/config/currentRoundOverride').isNumber() && root.child('personalPlot/config/currentRoundOverride').val() >= 4))))) || (auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk'))"
          }
        }
      },
      "unlocks": {
        ".read": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk')",
        ".write": "auth != null && auth.token.email == 'gm@polar-village.hk'",
        "$cardSerial": {
          "profile": {
            ".read": "auth != null && (!root.child('players/player_' + $cardSerial).exists() || root.child('players/player_' + $cardSerial + '/ownerUid').val() == auth.uid || auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk')",
            ".write": "auth != null && $cardSerial.matches(/^([1-9]|[1-4][0-9]|50)$/) && (!root.child('players/player_' + $cardSerial).exists() || root.child('players/player_' + $cardSerial + '/ownerUid').val() == auth.uid) && newData.hasChildren(['playerName', 'updatedAtMs']) && newData.child('playerName').isString() && newData.child('playerName').val().length >= 1 && newData.child('playerName').val().length <= 32 && newData.child('updatedAtMs').isNumber()"
          },
          "clues": {
            ".read": "(auth != null && $cardSerial.matches(/^([1-9]|[1-4][0-9]|50)$/) && (!root.child('players/player_' + $cardSerial).exists() || root.child('players/player_' + $cardSerial + '/ownerUid').val() == auth.uid)) || (auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk'))",
            "t000": {
              ".write": "auth != null && $cardSerial.matches(/^([1-9]|[1-4][0-9]|50)$/) && (!root.child('players/player_' + $cardSerial).exists() || root.child('players/player_' + $cardSerial + '/ownerUid').val() == auth.uid) && (root.child('snitchSystem/exposures/' + $cardSerial + '/isJailed').val() != true || root.child('snitchSystem/exposures/' + $cardSerial + '/jailEndAtMs').val() <= now) && !data.exists() && newData.exists() && newData.hasChildren(['missionId', 'missionTitle', 'clueTitle', 'clueBody', 'clueTag', 'unlockedAtMs', 'unlockedRound', 'vaultKey']) && newData.child('missionId').val() == 't000' && newData.child('clueTitle').isString() && newData.child('clueBody').isString() && newData.child('unlockedAtMs').isNumber()"
            },
            "$missionId": {
              ".write": "$cardSerial.matches(/^([1-9]|[1-4][0-9]|50)$/) && auth != null && (!root.child('players/player_' + $cardSerial).exists() || root.child('players/player_' + $cardSerial + '/ownerUid').val() == auth.uid) && ($missionId.beginsWith('riddle_') || root.child('snitchSystem/exposures/' + $cardSerial + '/isJailed').val() != true || root.child('snitchSystem/exposures/' + $cardSerial + '/jailEndAtMs').val() <= now) && !data.exists() && newData.exists() && newData.hasChildren(['missionId', 'missionTitle', 'clueTitle', 'clueBody', 'clueTag', 'unlockedAtMs', 'unlockedRound', 'vaultKey']) && newData.child('vaultKey').val().matches(/^[a-f0-9]{32}$/) && ((root.child('personalPlot/vault/' + $missionId + '/' + newData.child('vaultKey').val()).exists() && (!root.child('personalPlot/vault/' + $missionId + '/' + newData.child('vaultKey').val() + '/cardScope').exists() || root.child('personalPlot/vault/' + $missionId + '/' + newData.child('vaultKey').val() + '/cardScope').val() == 'ALL' || root.child('personalPlot/vault/' + $missionId + '/' + newData.child('vaultKey').val() + '/cardScope').val() == $cardSerial) && newData.child('clueTitle').val() == root.child('personalPlot/vault/' + $missionId + '/' + newData.child('vaultKey').val() + '/clueTitle').val() && newData.child('clueBody').val() == root.child('personalPlot/vault/' + $missionId + '/' + newData.child('vaultKey').val() + '/clueBody').val()) || ($missionId.matches(/^((tao|yi|shi|yuan)-r[1-4]-[1-9]|(blk|box|jail)-0?[1-9])$/) && root.child('prizeRedemptions/' + $cardSerial + '__' + $missionId + '/ownerUid').val() == auth.uid) || ($missionId.beginsWith('riddle_') && root.child('secretRiddles/claims/' + $cardSerial + '/' + $missionId + '/ownerUid').val() == auth.uid) || (newData.child('passCode').isString() && newData.child('passCode').val().matches(/^[0-9]{6}$/) && root.child('staffCluePasses/' + newData.child('passCode').val() + '/puzzleSlug').val() == $missionId && root.child('staffCluePasses/' + newData.child('passCode').val() + '/claimedBy/' + $cardSerial).val() == auth.uid))",
              "missionId": {
                ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.val() == $missionId)"
              },
              "missionTitle": {
                ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.isString() && newData.val().length <= 80)"
              },
              "clueTitle": {
                ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.isString() && newData.val().length >= 1 && newData.val().length <= 80)"
              },
              "clueBody": {
                ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.isString() && newData.val().length >= 1 && newData.val().length <= 2000)"
              },
              "clueTag": {
                ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.isString() && newData.val().length <= 24)"
              },
              "unlockedAtMs": {
                ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.isNumber())"
              },
              "unlockedRound": {
                ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.isNumber() && newData.val() >= 1 && newData.val() <= 4)"
              },
              "vaultKey": {
                ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.isString() && newData.val().matches(/^[a-f0-9]{32}$/))"
              },
              "passCode": {
                ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.isString() && newData.val().matches(/^[0-9]{6}$/))"
              },
              "$other": {
                ".validate": "auth != null && auth.token.email == 'gm@polar-village.hk'"
              }
            }
          }
        }
      }
    },
    "prizeRedemptions": {
      ".read": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk')",
      ".write": "auth != null && auth.token.email == 'gm@polar-village.hk'",
      "$recordKey": {
        ".read": "auth != null && (!data.exists() || data.child('ownerUid').val() == auth.uid || (data.child('cardSerial').isString() && root.child('players/player_' + data.child('cardSerial').val() + '/ownerUid').val() == auth.uid) || auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk')",
        ".write": "(auth != null && !data.exists() && newData.child('status').val() == 'pending' && newData.child('ownerUid').val() == auth.uid && newData.child('recordKey').val() == $recordKey && (newData.child('puzzleSlug').val().matches(/^jail-0[1-3]$/) || root.child('snitchSystem/exposures/' + newData.child('cardSerial').val() + '/isJailed').val() != true || root.child('snitchSystem/exposures/' + newData.child('cardSerial').val() + '/jailEndAtMs').val() <= now)) || (auth != null && data.exists() && data.child('status').val() == 'pending' && newData.child('status').val() == 'redeemed' && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk' || data.child('ownerUid').val() == auth.uid || (data.child('cardSerial').isString() && root.child('players/player_' + data.child('cardSerial').val() + '/ownerUid').val() == auth.uid)))",
        ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || ((!data.exists() && newData.child('status').val() == 'pending' && newData.hasChildren(['recordKey', 'cardSerial', 'playerName', 'ownerUid', 'puzzleSlug', 'puzzleTitle', 'rewardText', 'status', 'redeemToken', 'createdAtMs']) && newData.child('cardSerial').isString() && newData.child('cardSerial').val().matches(/^([1-9]|[1-4][0-9]|50)$/) && (!root.child('players/player_' + newData.child('cardSerial').val()).exists() || root.child('players/player_' + newData.child('cardSerial').val() + '/ownerUid').val() == newData.child('ownerUid').val()) && newData.child('redeemToken').isString() && newData.child('redeemToken').val().length >= 6 && newData.child('redeemToken').val().length <= 16) || (data.exists() && data.child('status').val() == 'pending' && newData.child('status').val() == 'redeemed' && newData.child('cardSerial').val() == data.child('cardSerial').val() && newData.child('puzzleSlug').val() == data.child('puzzleSlug').val() && newData.child('redeemToken').val() == data.child('redeemToken').val() && newData.child('ownerUid').val() == data.child('ownerUid').val() && newData.child('redeemedAtMs').isNumber()))"
      }
    },
    "secretScripts": {
      "gmCards": {
        ".read": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk')",
        ".write": "auth != null && auth.token.email == 'gm@polar-village.hk'"
      },
      "vault": {
        ".read": false,
        ".write": "auth != null && auth.token.email == 'gm@polar-village.hk'",
        "$codeHash": {
          ".read": "(auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk')) || (auth != null && (!root.child('secretScripts/claims/' + $codeHash).exists() || root.child('secretScripts/claims/' + $codeHash + '/ownerUid').val() == auth.uid || root.child('players/player_' + root.child('secretScripts/claims/' + $codeHash + '/cardSerial').val() + '/ownerUid').val() == auth.uid))"
        }
      },
      "claims": {
        ".read": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk')",
        ".write": "auth != null && auth.token.email == 'gm@polar-village.hk'",
        "$codeHash": {
          ".read": "(auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk')) || (auth != null && (!data.exists() || data.child('ownerUid').val() == auth.uid || (data.child('cardSerial').isString() && root.child('players/player_' + data.child('cardSerial').val() + '/ownerUid').val() == auth.uid)))",
          ".write": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (auth != null && $codeHash.matches(/^[a-f0-9]{32}$/) && !data.exists() && newData.exists() && newData.hasChildren(['cardId', 'ownerUid', 'cardSerial', 'claimedAtMs']) && newData.child('ownerUid').val() == auth.uid && newData.child('cardSerial').val().matches(/^([1-9]|[1-4][0-9]|50)$/) && root.child('secretScripts/vault/' + $codeHash).exists())"
        }
      },
      "owners": {
        ".read": "auth != null && auth.token.email == 'gm@polar-village.hk'",
        ".write": "auth != null && auth.token.email == 'gm@polar-village.hk'",
        "$uid": {
          ".read": "auth != null && (auth.uid == $uid || auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk')",
          ".write": "auth != null && (auth.uid == $uid || auth.token.email == 'gm@polar-village.hk')",
          "$codeHash": {
            ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (root.child('secretScripts/claims/' + $codeHash + '/ownerUid').val() == $uid && root.child('secretScripts/vault/' + $codeHash + '/scriptBody').val() == newData.child('scriptBody').val())"
          }
        }
      }
    },
    "itemSystem": {
      ".write": "auth != null && auth.token.email == 'gm@polar-village.hk'",
      "publicStatus": {
        ".read": false,
        ".write": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk' || auth.token.email == 'jailer@polar-village.hk')",
        "$publicCode": {
          ".read": "auth != null",
          ".write": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk' || auth.token.email == 'jailer@polar-village.hk' || (!data.exists() && newData.exists() && ($publicCode == 'TEST-ITEM-01' || $publicCode == 'TEST-ITEM-02') && newData.child('status').val() == 'valid') || (data.exists() && newData.exists() && data.child('status').val() == 'valid' && newData.child('status').val() == 'invalid' && root.child('itemSystem/publicToSecret/' + $publicCode).exists() && root.child('itemSystem/secretItems/' + root.child('itemSystem/publicToSecret/' + $publicCode).val() + '/status').val() != 'valid'))",
          ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.hasChildren(['status', 'updatedAtMs']) && (newData.child('status').val() == 'valid' || newData.child('status').val() == 'invalid') && newData.child('updatedAtMs').isNumber() && (!newData.hasChild('expiresAt') || newData.child('expiresAt').isNumber()))"
        }
      },
      "publicToSecret": {
        ".read": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk' || auth.token.email == 'jailer@polar-village.hk')",
        ".write": "auth != null && auth.token.email == 'gm@polar-village.hk'",
        "$publicCode": {
          ".write": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk' || (!data.exists() && newData.exists() && (($publicCode == 'TEST-ITEM-01' && newData.val() == 'TEST-ITEM-01') || ($publicCode == 'TEST-ITEM-02' && newData.val() == 'TEST-ITEM-02'))))",
          ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.isString() && newData.val().matches(/^[A-Z0-9][A-Z0-9_-]{2,31}$/))"
        }
      },
      "secretItems": {
        ".read": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk' || auth.token.email == 'jailer@polar-village.hk')",
        "$secretPin": {
          ".read": "auth != null",
          ".write": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk' || auth.token.email == 'jailer@polar-village.hk' || (data.exists() && newData.exists() && newData.child('lastActorCard').isString() && newData.child('lastActorCard').val().matches(/^([1-9]|[1-4][0-9]|50)$/) && (!root.child('players/player_' + newData.child('lastActorCard').val()).exists() || root.child('players/player_' + newData.child('lastActorCard').val() + '/ownerUid').val() == auth.uid) && (root.child('snitchSystem/exposures/' + newData.child('lastActorCard').val() + '/isJailed').val() != true || root.child('snitchSystem/exposures/' + newData.child('lastActorCard').val() + '/jailEndAtMs').val() <= now)) || (!data.exists() && newData.exists() && (($secretPin == 'TEST-ITEM-01' && newData.child('maxUses').val() == 5) || ($secretPin == 'TEST-ITEM-02' && newData.child('maxUses').val() == 1))))",
          ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.hasChildren(['id', 'publicCode', 'name', 'status', 'usedCount', 'maxUses', 'updatedAtMs']) && newData.child('updatedAtMs').isNumber() && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk' || auth.token.email == 'jailer@polar-village.hk' || (((!data.child('expiresAt').exists() && !newData.child('expiresAt').exists()) || (data.child('expiresAt').exists() && newData.child('expiresAt').val() == data.child('expiresAt').val())) && (!data.child('description').exists() || newData.child('description').val() == data.child('description').val()))))",
          "id": {
            ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.val() == $secretPin)"
          },
          "publicCode": {
            ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.isString() && newData.val().matches(/^[A-Z0-9][A-Z0-9_-]{2,31}$/) && (!data.exists() || newData.val() == data.val() || auth.token.email == 'gm@polar-village.hk'))"
          },
          "name": {
            ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.isString() && newData.val().length >= 1 && newData.val().length <= 80 && (!data.exists() || newData.val() == data.val() || auth.token.email == 'gm@polar-village.hk'))"
          },
          "description": {
            ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.isString() && newData.val().length <= 320 && (!data.exists() || newData.val() == data.val() || auth.token.email == 'gm@polar-village.hk'))"
          },
          "maxUses": {
            ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.isNumber() && newData.val() >= 1 && newData.val() <= 99 && (!data.exists() || newData.val() == data.val() || auth.token.email == 'gm@polar-village.hk'))"
          },
          "usedCount": {
            ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.isNumber() && newData.val() >= 0 && newData.val() <= newData.parent().child('maxUses').val() && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk' || auth.token.email == 'jailer@polar-village.hk' || (!data.exists() && newData.val() == 0) || (data.exists() && data.parent().child('status').val() == 'valid' && newData.val() == data.val() + 1 && (!data.parent().child('expiresAt').exists() || now < data.parent().child('expiresAt').val()))))"
          },
          "status": {
            ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || ((newData.val() == 'expired' && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk' || auth.token.email == 'jailer@polar-village.hk' || (data.exists() && data.val() == 'expired'))) || (newData.val() == 'exhausted' && newData.parent().child('usedCount').val() >= newData.parent().child('maxUses').val() && (!data.exists() || data.val() != 'expired' || auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk' || auth.token.email == 'jailer@polar-village.hk')) || (newData.val() == 'valid' && newData.parent().child('usedCount').val() < newData.parent().child('maxUses').val() && (!data.exists() || data.val() != 'expired' || auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk' || auth.token.email == 'jailer@polar-village.hk')))"
          },
          "effectType": {
            ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.isString() && (newData.val() == 'standard' || newData.val() == 'extend_puzzle_3m' || newData.val() == 'wine_aging') && (!data.exists() || newData.val() == data.val()))"
          },
          "activatedAtMs": {
            ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.isNumber() && newData.val() > 0 && (!data.exists() || newData.val() == data.val()))"
          },
          "activatedRound": {
            ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.isNumber() && newData.val() >= 1 && newData.val() <= 4 && (!data.exists() || newData.val() == data.val()))"
          }
        }
      },
      "usageLogs": {
        ".read": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk' || auth.token.email == 'jailer@polar-village.hk')",
        "$logId": {
          ".write": "auth != null && !data.exists() && newData.exists() && newData.child('itemId').isString() && newData.child('itemName').isString() && newData.child('itemName').val().length <= 80 && root.child('itemSystem/secretItems/' + newData.child('itemId').val()).exists() && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk' || auth.token.email == 'jailer@polar-village.hk' || (newData.child('actorCard').isString() && root.child('players/player_' + newData.child('actorCard').val() + '/ownerUid').val() == auth.uid && (root.child('snitchSystem/exposures/' + newData.child('actorCard').val() + '/isJailed').val() != true || root.child('snitchSystem/exposures/' + newData.child('actorCard').val() + '/jailEndAtMs').val() <= now)))",
          ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.hasChildren(['itemId', 'itemName', 'usedCountAfter', 'maxUses', 'usedAtMs']) && newData.child('itemId').val().length <= 32 && (!newData.hasChild('actorName') || (newData.child('actorName').isString() && newData.child('actorName').val().length <= 48)) && (!newData.hasChild('actorCard') || (newData.child('actorCard').isString() && newData.child('actorCard').val().length <= 24)) && (!newData.hasChild('targetCard') || (newData.child('targetCard').isString() && newData.child('targetCard').val().length <= 24)) && newData.child('usedCountAfter').isNumber() && newData.child('maxUses').isNumber() && newData.child('usedAtMs').isNumber())"
        }
      },
      "effectEvents": {
        ".read": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk' || auth.token.email == 'jailer@polar-village.hk')",
        ".write": "auth != null && auth.token.email == 'gm@polar-village.hk'",
        "$eventId": {
          ".read": "auth != null && (!data.exists() || data.child('actorUid').val() == auth.uid || (data.child('targetCard').isString() && root.child('players/player_' + data.child('targetCard').val() + '/ownerUid').val() == auth.uid) || auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk' || auth.token.email == 'jailer@polar-village.hk')",
          ".write": "auth!=null&&(auth.token.email=='staff@polar-village.hk'||auth.token.email=='jailer@polar-village.hk'||(!data.exists()&&newData.exists()&&newData.child('actorUid').val()==auth.uid&&(newData.child('status').val()=='pending'||(newData.child('status').val()=='settled'&&newData.child('settledByMode').val()=='face_to_face'))&&(newData.child('actorCard').val()==''||(root.child('players/player_'+newData.child('actorCard').val()+'/ownerUid').val()==auth.uid&&(root.child('snitchSystem/exposures/'+newData.child('actorCard').val()+'/isJailed').val()!=true||root.child('snitchSystem/exposures/'+newData.child('actorCard').val()+'/jailEndAtMs').val()<=now))))||(data.exists()&&newData.exists()&&data.child('status').val()=='pending'&&newData.child('status').val()=='settled'&&(data.child('actorUid').val()==auth.uid||(data.child('targetCard').isString()&&root.child('players/player_'+data.child('targetCard').val()+'/ownerUid').val()==auth.uid))))",
          ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.hasChildren(['id', 'itemName', 'usedCountAfter', 'maxUses', 'actorUid', 'targetMode', 'status', 'createdAtMs']) && (newData.child('targetMode').val() != 'player' || newData.child('targetCard').exists()))",
          "id": {
            ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.val() == $eventId)"
          },
          "itemName": {
            ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.isString() && newData.val().length >= 1 && newData.val().length <= 80 && (!data.exists() || newData.val() == data.val()))"
          },
          "itemDescription": {
            ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.isString() && newData.val().length <= 320 && (!data.exists() || newData.val() == data.val()))"
          },
          "usedCountAfter": {
            ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.isNumber() && newData.val() >= 1 && newData.val() <= 99 && (!data.exists() || newData.val() == data.val()))"
          },
          "maxUses": {
            ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.isNumber() && newData.val() >= 1 && newData.val() <= 99 && (!data.exists() || newData.val() == data.val()))"
          },
          "actorUid": {
            ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.isString() && (!data.exists() || newData.val() == data.val()))"
          },
          "targetMode": {
            ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || ((newData.val() == 'player' || newData.val() == 'self_or_field') && (!data.exists() || newData.val() == data.val()))"
          },
          "targetCard": {
            ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.isString() && newData.val().matches(/^([1-9]|[1-4][0-9]|50)$/) && (!data.exists() || newData.val() == data.val()))"
          },
          "createdAtMs": {
            ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.isNumber() && (!data.exists() || newData.val() == data.val()))"
          },
          "status": {
            ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.val() == 'pending' || (newData.val() == 'settled' && newData.parent().child('settledAtMs').isNumber()))"
          }
        }
      },
      "playerInbox": {
        ".read": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk' || auth.token.email == 'jailer@polar-village.hk')",
        ".write": "auth != null && auth.token.email == 'gm@polar-village.hk'",
        "$targetCard": {
          ".read": "auth != null && (($targetCard.matches(/^([1-9]|[1-4][0-9]|50)$/) && root.child('players/player_' + $targetCard + '/ownerUid').val() == auth.uid) || auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk' || auth.token.email == 'jailer@polar-village.hk')",
          "$eventId": {
            ".write": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk' || auth.token.email == 'jailer@polar-village.hk' || (!data.exists() && newData.exists() && $targetCard.matches(/^([1-9]|[1-4][0-9]|50)$/) && newData.child('actorUid').val() == auth.uid && newData.child('status').val() == 'pending' && root.child('itemSystem/effectEvents/' + $eventId).exists()) || (data.exists() && newData.exists() && data.child('status').val() == 'pending' && newData.child('status').val() == 'settled' && (root.child('players/player_' + $targetCard + '/ownerUid').val() == auth.uid || data.child('actorUid').val() == auth.uid)))",
            ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.hasChildren(['id', 'itemName', 'usedCountAfter', 'maxUses', 'actorUid', 'actorName', 'targetMode', 'targetCard', 'status', 'createdAtMs']) && !newData.hasChild('itemId') && newData.child('id').val() == $eventId && newData.child('targetCard').val() == $targetCard && (newData.child('status').val() == 'pending' || (newData.child('status').val() == 'settled' && newData.child('settledAtMs').isNumber())) && (!data.exists() || (newData.child('actorUid').val() == data.child('actorUid').val() && newData.child('itemName').val() == data.child('itemName').val() && newData.child('createdAtMs').val() == data.child('createdAtMs').val())))"
          }
        }
      }
    },
    "snitchSystem": {
      ".write": "auth != null && auth.token.email == 'gm@polar-village.hk'",
      "config": {
        ".read": true,
        ".write": "auth != null && auth.token.email == 'gm@polar-village.hk'",
        ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.hasChildren(['requiredCount', 'updatedAtMs']) && newData.child('requiredCount').isNumber() && newData.child('requiredCount').val() == 3 && (!newData.hasChild('playerCount') || (newData.child('playerCount').isNumber() && newData.child('playerCount').val() >= 30 && newData.child('playerCount').val() <= 50)) && (!newData.hasChild('randomizedAtMs') || newData.child('randomizedAtMs').isNumber()) && newData.child('updatedAtMs').isNumber())"
      },
      "roster": {
        ".read": true,
        ".write": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk')",
        "$cardSerial": {
          ".write": "auth != null && ($cardSerial.matches(/^([1-9]|[1-4][0-9]|50)$/) && newData.exists() && root.child('players/player_' + $cardSerial + '/ownerUid').val() == auth.uid && newData.child('cardSerial').val() == $cardSerial && newData.child('playerName').val() == root.child('players/player_' + $cardSerial + '/playerName').val())",
          ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.hasChildren(['cardSerial', 'playerName']) && newData.child('cardSerial').val() == $cardSerial && newData.child('playerName').isString() && newData.child('playerName').val().length >= 1 && newData.child('playerName').val().length <= 32)"
        }
      },
      "gmFactions": {
        ".read": "auth != null && auth.token.email == 'gm@polar-village.hk'",
        ".write": "auth != null && auth.token.email == 'gm@polar-village.hk'"
      },
      "robinCard": {
        ".read": "auth != null && auth.token.email == 'gm@polar-village.hk'",
        ".write": "auth != null && auth.token.email == 'gm@polar-village.hk'",
        ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.isString() && newData.val().matches(/^([1-9]|[1-4][0-9]|50)$/))"
      },
      "attempts": {
        ".read": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk')",
        "$cardSerial": {
          ".read": "auth != null && ((!root.child('players/player_' + $cardSerial).exists() || root.child('players/player_' + $cardSerial + '/ownerUid').val() == auth.uid) || auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk')",
          ".write": "auth != null && (auth.token.email == 'gm@polar-village.hk' || ($cardSerial.matches(/^([1-9]|[1-4][0-9]|50)$/) && !data.exists() && newData.exists() && (!root.child('players/player_' + $cardSerial).exists() || root.child('players/player_' + $cardSerial + '/ownerUid').val() == auth.uid) && (root.child('snitchSystem/exposures/' + $cardSerial + '/isJailed').val() != true || root.child('snitchSystem/exposures/' + $cardSerial + '/jailEndAtMs').val() <= now) && newData.child('ownerUid').val() == auth.uid && newData.child('requiredCount').val() == 3))",
          "picks": {
            "$idx": {
              ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || ($idx.matches(/^[0-2]$/) && newData.hasChildren(['targetCard', 'guessedFaction']) && newData.child('targetCard').val().matches(/^([1-9]|[1-4][0-9]|50)$/) && newData.child('targetCard').val() != $cardSerial && (newData.child('guessedFaction').val() == 'red' || newData.child('guessedFaction').val() == 'blue') && newData.parent().parent().child('targetIndex/' + newData.child('targetCard').val()).val() == $idx)"
            }
          }
        }
      },
      "submissions": {
        ".read": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk')",
        "$cardSerial": {
          ".read": "auth != null && ((!root.child('players/player_' + $cardSerial).exists() || root.child('players/player_' + $cardSerial + '/ownerUid').val() == auth.uid) || auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk')",
          ".write": "auth != null && (auth.token.email == 'gm@polar-village.hk' || (!data.exists() && newData.exists() && $cardSerial.matches(/^([1-9]|[1-4][0-9]|50)$/) && newData.child('ownerUid').val() == auth.uid && newData.child('reportStatus').val() == 'used' && (root.child('snitchSystem/exposures/' + $cardSerial + '/isJailed').val() != true || root.child('snitchSystem/exposures/' + $cardSerial + '/jailEndAtMs').val() <= now) && root.child('snitchSystem/attempts/' + $cardSerial + '/ownerUid').val() == auth.uid))",
          ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.hasChildren(['cardSerial', 'playerName', 'ownerUid', 'reportStatus', 'requiredCount', 'submittedAtMs']) && newData.child('cardSerial').val() == $cardSerial && newData.child('reportStatus').val() == 'used' && newData.child('requiredCount').val() == 3 && (!data.exists() || newData.child('ownerUid').val() == data.child('ownerUid').val()))"
        }
      },
      "exposures": {
        ".read": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk' || auth.token.email == 'jailer@polar-village.hk' || (root.child('snitchSystem/robinCard').exists() && root.child('players/player_' + root.child('snitchSystem/robinCard').val() + '/ownerUid').val() == auth.uid))",
        ".write": "auth != null && auth.token.email == 'gm@polar-village.hk'",
        "$targetCard": {
          ".read": "auth != null",
          ".write": "auth!=null&&$targetCard.matches(/^([1-9]|[1-4][0-9]|50)$/)&&newData.exists()&&(auth.token.email=='staff@polar-village.hk'||auth.token.email=='jailer@polar-village.hk'||(root.child('snitchSystem/robinCard').exists()&&$targetCard!=root.child('snitchSystem/robinCard').val()&&root.child('players/player_'+root.child('snitchSystem/robinCard').val()+'/ownerUid').val()==auth.uid&&newData.child('jailedBy').val()=='隱藏捉人者收押'&&newData.child('jailCount').val()!=data.child('jailCount').val())||(root.child('snitchSystem/submissions/'+newData.child('lastBy').val()+'/ownerUid').val()==auth.uid&&!data.child('exposedBy/player_'+newData.child('lastBy').val()).exists()&&root.child('snitchSystem/attempts/'+newData.child('lastBy').val()+'/picks/'+root.child('snitchSystem/attempts/'+newData.child('lastBy').val()+'/targetIndex/'+$targetCard).val()+'/guessedFaction').val()==root.child('snitchSystem/gmFactions/'+$targetCard+'/faction').val()))",
          ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.hasChildren(['cardSerial', 'playerId', 'exposedCount', 'isJailed', 'jailCount', 'isExposedPunished', 'updatedAtMs']) && newData.child('cardSerial').val() == $targetCard && newData.child('playerId').val() == 'player_' + $targetCard && newData.child('updatedAtMs').isNumber() && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk' || auth.token.email == 'jailer@polar-village.hk' || (root.child('snitchSystem/robinCard').exists()&&root.child('players/player_'+root.child('snitchSystem/robinCard').val()+'/ownerUid').val()==auth.uid&&newData.child('isJailed').val()==true&&newData.child('jailedBy').val()=='隱藏捉人者收押') || newData.child('exposedBy/player_' + newData.child('lastBy').val()).val() == true))",
          "exposedCount": {
            ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.isNumber() && newData.val() >= 0 && newData.val() <= 50 && (auth.token.email == 'gm@polar-village.hk' || ((auth.token.email == 'staff@polar-village.hk' || auth.token.email == 'jailer@polar-village.hk' || (root.child('snitchSystem/robinCard').exists()&&root.child('players/player_'+root.child('snitchSystem/robinCard').val()+'/ownerUid').val()==auth.uid&&newData.parent().child('isJailed').val()==true&&newData.parent().child('jailedBy').val()=='隱藏捉人者收押')) && ((!data.exists() && newData.val() == 0) || (data.exists() && newData.val() == data.val()))) || (!data.exists() && newData.val() == 1) || (data.exists() && newData.val() == data.val() + 1)))"
          },
          "isJailed": {
            ".write": "auth != null && ((newData.val() == true && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk' || auth.token.email == 'jailer@polar-village.hk' || (data.exists() && newData.parent().child('exposedCount').val() >= 5) || (root.child('snitchSystem/robinCard').exists()&&$targetCard!=root.child('snitchSystem/robinCard').val()&&root.child('players/player_'+root.child('snitchSystem/robinCard').val()+'/ownerUid').val()==auth.uid&&newData.parent().child('jailedBy').val()=='隱藏捉人者收押'))) || (newData.val() == false && (auth.token.email == 'jailer@polar-village.hk' || auth.token.email == 'gm@polar-village.hk')) || (newData.val() == false && data.val() == true && data.parent().child('jailEndAtMs').isNumber() && data.parent().child('jailEndAtMs').val() <= now))",
            ".validate": "(auth!=null&&auth.token.email == 'gm@polar-village.hk')||(newData.isBoolean()&&((newData.val()==true&&(((auth.token.email=='staff@polar-village.hk'||auth.token.email=='jailer@polar-village.hk'||(root.child('snitchSystem/robinCard').exists()&&$targetCard!=root.child('snitchSystem/robinCard').val()&&root.child('players/player_'+root.child('snitchSystem/robinCard').val()+'/ownerUid').val()==auth.uid&&newData.parent().child('jailedBy').val()=='隱藏捉人者收押'))&&newData.parent().child('jailedAtMs').isNumber())||(data.exists()&&(data.val()==true||newData.parent().child('exposedCount').val() >= 5))))||(newData.val()==false&&((data.val()==true&&(auth.token.email=='jailer@polar-village.hk'||(data.parent().child('jailEndAtMs').isNumber()&&data.parent().child('jailEndAtMs').val()<=now))&&newData.parent().child('releasedAtMs').isNumber())||(auth.token.email!='staff@polar-village.hk'&&auth.token.email!='jailer@polar-village.hk'&&data.val()!=true)))))"
          },
          "jailCount": {
            ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.isNumber() && newData.val() >= 0 && newData.val() <= 50 && (auth.token.email == 'gm@polar-village.hk' || (!data.exists() && newData.val() <= 1) || (data.exists() && newData.val() >= data.val() && newData.val() <= data.val() + 1)))"
          },
          "isExposedPunished": {
            ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.isBoolean() && newData.val() == newData.parent().child('isJailed').val())"
          },
          "exposedBy": {
            ".validate": "auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk' || auth.token.email == 'jailer@polar-village.hk' || (root.child('snitchSystem/robinCard').exists()&&root.child('players/player_'+root.child('snitchSystem/robinCard').val()+'/ownerUid').val()==auth.uid&&newData.parent().child('isJailed').val()==true&&newData.parent().child('jailedBy').val()=='隱藏捉人者收押') || newData.child('player_' + newData.parent().child('lastBy').val()).val() == true",
            "$reporterKey": {
              ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || ($reporterKey.matches(/^player_([1-9]|[1-4][0-9]|50)$/) && newData.val() == true)"
            }
          }
        }
      }
    },
    "gameLedger": {
      ".read": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk')",
      ".write": "auth != null && auth.token.email == 'gm@polar-village.hk'",
      "config": {
        ".read": true,
        ".write": "auth != null && auth.token.email == 'gm@polar-village.hk'",
        ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.hasChildren(['allowPlayerLiveScore', 'allowPlayerPropView', 'updatedAtMs']) && newData.child('allowPlayerLiveScore').isBoolean() && newData.child('allowPlayerPropView').isBoolean() && newData.child('updatedAtMs').isNumber())"
      },
      "claims": {
        "$claimKey": {
          ".write": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk') && !data.exists()",
          ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (!data.exists() && newData.hasChildren(['eventId', 'eventTypeId', 'stationId', 'actorEmail', 'createdAtMs']))"
        }
      },
      "events": {
        "$eventId": {
          ".write": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk') && !data.exists()",
          ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (!data.exists() && newData.hasChildren(['id', 'claimKey', 'cardSerial', 'playerName', 'category', 'eventTypeId', 'eventLabel', 'stationId', 'pointsDelta', 'actorEmail', 'createdAtMs']) && newData.child('pointsDelta').isNumber())"
        }
      },
      "stationLogs": {
        "$stationId": {
          ".read": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk')",
          "$eventId": {
            ".write": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk') && !data.exists()"
          }
        }
      },
      "playerEvents": {
        "$cardSerial": {
          ".read": "(auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk')) || (auth != null && $cardSerial.matches(/^([1-9]|[1-4][0-9]|50)$/) && (root.child('gameLedger/config/allowPlayerLiveScore').val() == true || root.child('gameLedger/config/allowPlayerPropView').val() == true) && (!root.child('players/player_' + $cardSerial).exists() || root.child('players/player_' + $cardSerial + '/ownerUid').val() == auth.uid))",
          "$eventId": {
            ".write": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk') && !data.exists()"
          }
        }
      }
    },
    "areaControl": {
      ".read": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk')",
      ".write": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk')"
    },
    "areaControlPublic": {
      ".read": "root.child('liveState/twistUnlocked').val() == true || (auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk'))",
      ".write": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk')",
      ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.hasChildren(['barriers', 'updatedAtMs']) && newData.child('updatedAtMs').isNumber())"
    },
    "baseSystem": {
      ".write": "auth != null && auth.token.email == 'gm@polar-village.hk'",
      "config": {
        ".read": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk')",
        ".write": "auth != null && auth.token.email == 'gm@polar-village.hk'",
        ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.hasChildren(['cooldownMinutes', 'updatedAtMs']) && newData.child('cooldownMinutes').isNumber() && newData.child('cooldownMinutes').val() >= 1 && newData.child('cooldownMinutes').val() <= 60 && newData.child('updatedAtMs').isNumber())"
      },
      "gmFactionOverrides": {
        ".read": "auth != null && auth.token.email == 'gm@polar-village.hk'",
        ".write": "auth != null && auth.token.email == 'gm@polar-village.hk'",
        "$playerId": {
          ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || !newData.exists() || ($playerId.matches(/^player_([1-9]|[1-4][0-9]|50)$/) && newData.hasChildren(['playerId', 'cardSerial', 'faction', 'active', 'updatedAtMs']) && newData.child('playerId').val() == $playerId && (newData.child('faction').val() == 'red' || newData.child('faction').val() == 'blue') && newData.child('active').isBoolean() && newData.child('updatedAtMs').isNumber())"
        }
      },
      "cooldowns": {
        ".read": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk')",
        ".write": "auth != null && auth.token.email == 'gm@polar-village.hk'",
        "$baseId": {
          "$playerId": {
            ".write": "auth != null && (auth.token.email == 'gm@polar-village.hk' || (auth.token.email == 'staff@polar-village.hk' && $baseId.matches(/^[1-5]$/) && $playerId.matches(/^player_([1-9]|[1-4][0-9]|50)$/) && newData.exists() && newData.child('cardSerial').isString() && $playerId == 'player_' + newData.child('cardSerial').val() && (root.child('snitchSystem/exposures/' + newData.child('cardSerial').val() + '/isJailed').val() != true || root.child('snitchSystem/exposures/' + newData.child('cardSerial').val() + '/jailEndAtMs').val() <= now) && (!data.exists() || data.child('cooldownEndAt').val() <= now)))",
            ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.hasChildren(['baseId', 'playerId', 'cardSerial', 'betAtMs', 'betTimeText', 'cooldownEndAt', 'cooldownMinutes', 'lastLogId', 'updatedAtMs']) && newData.child('playerId').val() == $playerId && newData.child('cardSerial').isString() && $playerId == 'player_' + newData.child('cardSerial').val() && newData.child('cooldownEndAt').val() == newData.child('betAtMs').val() + newData.child('cooldownMinutes').val() * 60000)",
            "betAtMs": {
              ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.isNumber() && newData.val() >= now - 120000 && newData.val() <= now + 30000)"
            },
            "cooldownMinutes": {
              ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.isNumber() && newData.val() >= 1 && newData.val() <= 60 && ((root.child('baseSystem/config/cooldownMinutes').exists() && newData.val() == root.child('baseSystem/config/cooldownMinutes').val()) || (!root.child('baseSystem/config/cooldownMinutes').exists() && newData.val() == 10)))"
            }
          }
        }
      },
      "coinLogs": {
        ".read": "auth != null && auth.token.email == 'gm@polar-village.hk'",
        ".write": "auth != null && auth.token.email == 'gm@polar-village.hk'",
        "$logId": {
          ".write": "auth != null && (auth.token.email == 'gm@polar-village.hk' || (auth.token.email == 'staff@polar-village.hk' && !data.exists() && newData.exists() && newData.child('status').val() == 'pending' && !newData.hasChild('direction') && !newData.hasChild('manualDirection') && !newData.hasChild('delta') && !newData.hasChild('hasBlue') && !newData.hasChild('resolvedMembers') && !newData.hasChild('stepCount') && !newData.hasChild('coinsPerStep') && !newData.hasChild('stickersToAward')))",
          ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || !newData.exists() || (newData.hasChildren(['id', 'baseId', 'playerIds', 'cardSerials', 'coins', 'betAtMs', 'cooldownEndAt', 'status', 'updatedAtMs']) && newData.child('id').val() == $logId && newData.child('baseId').isNumber() && newData.child('baseId').val() >= 1 && newData.child('baseId').val() <= 5 && newData.child('coins').isNumber() && newData.child('coins').val() >= 1 && newData.child('coins').val() <= 99 && (!newData.hasChild('stepCount') || (newData.child('stepCount').isNumber() && newData.child('stepCount').val() >= 0 && newData.child('stepCount').val() <= 4)) && (!newData.hasChild('hasRedNoseCaptain') || newData.child('hasRedNoseCaptain').isBoolean()) && (newData.child('status').val() == 'pending' || newData.child('status').val() == 'settled'))"
        }
      },
      "betQueues": {
        ".read": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk')",
        ".write": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk')",
        "$baseId": {
          "$cardSerial": {
            ".read": "auth != null && ($cardSerial.matches(/^([1-9]|[1-4][0-9]|50)$/) && root.child('players/player_' + $cardSerial + '/ownerUid').val() == auth.uid)",
            ".write": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk' || ($baseId.matches(/^[1-5]$/) && $cardSerial.matches(/^([1-9]|[1-4][0-9]|50)$/) && root.child('players/player_' + $cardSerial + '/ownerUid').val() == auth.uid && (!newData.exists() || root.child('snitchSystem/exposures/' + $cardSerial + '/isJailed').val() != true || root.child('snitchSystem/exposures/' + $cardSerial + '/jailEndAtMs').val() <= now)))",
            ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || !newData.exists() || (newData.hasChildren(['baseId', 'cardSerial', 'playerName', 'joinedAtMs']) && newData.child('baseId').isNumber() && newData.child('baseId').val() >= 1 && newData.child('baseId').val() <= 5 && newData.child('cardSerial').val() == $cardSerial && newData.child('playerName').isString() && newData.child('playerName').val().length <= 32 && newData.child('joinedAtMs').isNumber())"
          }
        }
      }
    },
    "siteCopy": {
      ".write": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'editor@polar-village.hk')",
      "public": {
        ".read": true,
        ".write": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'editor@polar-village.hk')",
        "texts": {
          "$copyKey": {
            ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (!newData.exists() || (newData.isString() && newData.val().length <= 4000))"
          }
        },
        "puzzles": {
          "$slug": {
            ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (!newData.exists() || (newData.hasChildren(['updatedAtMs']) && newData.child('updatedAtMs').isNumber()))"
          }
        },
        "meta": {
          ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (!newData.exists() || (newData.hasChildren(['updatedAtMs']) && newData.child('updatedAtMs').isNumber()))"
        }
      },
      "staff": {
        ".read": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk' || auth.token.email == 'jailer@polar-village.hk' || auth.token.email == 'editor@polar-village.hk')",
        ".write": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'editor@polar-village.hk')",
        "puzzles": {
          "$slug": {
            ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (!newData.exists() || (newData.hasChildren(['updatedAtMs']) && newData.child('updatedAtMs').isNumber()))"
          }
        }
      }
    },
    "secretRiddles": {
      ".write": "auth != null && auth.token.email == 'gm@polar-village.hk'",
      "gmList": {
        ".read": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk')",
        ".write": "auth != null && auth.token.email == 'gm@polar-village.hk'"
      },
      "answers": {
        ".read": false,
        ".write": "auth != null && auth.token.email == 'gm@polar-village.hk'",
        "$normalizedCode": {
          ".read": "auth != null"
        }
      },
      "claims": {
        ".read": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk')",
        ".write": "auth != null && auth.token.email == 'gm@polar-village.hk'",
        "$cardSerial": {
          ".read": "auth != null && (($cardSerial.matches(/^([1-9]|[1-4][0-9]|50)$/) && (!root.child('players/player_' + $cardSerial).exists() || root.child('players/player_' + $cardSerial + '/ownerUid').val() == auth.uid)) || auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk')",
          "$riddleId": {
            ".write": "auth != null && (auth.token.email == 'gm@polar-village.hk' || ($cardSerial.matches(/^([1-9]|[1-4][0-9]|50)$/) && $riddleId.matches(/^riddle_[a-z0-9_-]{3,32}$/) && !data.exists() && newData.exists() && (!root.child('players/player_' + $cardSerial).exists() || root.child('players/player_' + $cardSerial + '/ownerUid').val() == auth.uid) && newData.child('ownerUid').val() == auth.uid && newData.child('riddleId').val() == $riddleId && newData.child('cardSerial').val() == $cardSerial && newData.child('codeProof').isString() && root.child('secretRiddles/answers/' + newData.child('codeProof').val() + '/id').val() == $riddleId && newData.child('claimedAtMs').isNumber()))"
          }
        }
      }
    },
    "gameSystem": {
      ".write": "auth != null && auth.token.email == 'gm@polar-village.hk'",
      "schedule": {
        ".read": true,
        ".write": "auth != null && auth.token.email == 'gm@polar-village.hk'",
        ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (!newData.exists() || (newData.hasChildren(['isPaused', 'updatedAtMs']) && newData.child('isPaused').isBoolean() && newData.child('updatedAtMs').isNumber() && (!newData.hasChild('pausedAt') || newData.child('pausedAt').isNumber())))",
        "phases": {
          "$idx": {
            ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.hasChildren(['phaseId', 'phaseName', 'startTime', 'endTime']) && newData.child('phaseId').isString() && newData.child('phaseId').val().length <= 48 && newData.child('phaseName').isString() && newData.child('phaseName').val().length >= 1 && newData.child('phaseName').val().length <= 80 && newData.child('startTime').isNumber() && newData.child('endTime').isNumber() && newData.child('endTime').val() > newData.child('startTime').val())"
          }
        }
      },
      "devConfig": {
        ".read": true,
        ".write": "auth != null && auth.token.email == 'gm@polar-village.hk'",
        ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || !newData.exists() || (newData.hasChildren(['showT000', 'updatedAtMs']) && newData.child('showT000').isBoolean() && newData.child('updatedAtMs').isNumber())"
      }
    },
    "secretWorkspaces": {
      ".read": false,
      ".write": "auth != null && auth.token.email == 'gm@polar-village.hk'",
      "$fileId": {
        ".read": "auth != null",
        ".write": "auth != null && auth.token.email == 'gm@polar-village.hk'",
        ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (!newData.exists() || ($fileId.matches(/^[a-z0-9][a-z0-9_-]{1,31}$/) && newData.hasChildren(['title', 'content']) && newData.child('title').isString() && newData.child('title').val().length >= 1 && newData.child('title').val().length <= 120 && newData.child('content').isString() && newData.child('content').val().length >= 1 && newData.child('content').val().length <= 8000 && (!newData.hasChild('hint') || (newData.child('hint').isString() && newData.child('hint').val().length <= 1000)) && (!newData.hasChild('updatedAtMs') || newData.child('updatedAtMs').isNumber())))"
      }
    },
    "secretWorkspacesGm": {
      ".read": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk')",
      ".write": "auth != null && auth.token.email == 'gm@polar-village.hk'"
    },
    "puzzleExtensions": {
      ".read": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk' || auth.token.email == 'jailer@polar-village.hk')",
      ".write": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk' || auth.token.email == 'jailer@polar-village.hk')",
      "$cardSerial": {
        "$puzzleSlug": {
          ".read": "auth != null",
          ".write": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk' || auth.token.email == 'jailer@polar-village.hk' || (!data.exists() && newData.exists() && $cardSerial.matches(/^([1-9]|[1-4][0-9]|50)$/) && root.child('players/player_' + $cardSerial + '/ownerUid').val() == auth.uid && newData.child('effectEventId').isString() && root.child('itemSystem/effectEvents/' + newData.child('effectEventId').val() + '/actorUid').val() == auth.uid && root.child('itemSystem/effectEvents/' + newData.child('effectEventId').val() + '/effectType').val() == 'extend_puzzle_3m'))",
          ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.hasChildren(['cardSerial', 'puzzleSlug', 'extraDurationMs', 'grantedAtMs']) && newData.child('extraDurationMs').isNumber() && newData.child('extraDurationMs').val() > 0 && newData.child('extraDurationMs').val() <= 180000)"
        }
      }
    },
    "coalGrants": {
      ".read": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk' || auth.token.email == 'jailer@polar-village.hk')",
      ".write": "auth != null && auth.token.email == 'gm@polar-village.hk'",
      "$grantId": {
        ".write": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk' || auth.token.email == 'jailer@polar-village.hk') && ((auth.token.email == 'gm@polar-village.hk') || newData.exists())",
        ".validate": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (newData.hasChildren(['id', 'cardSerial', 'delta', 'reason', 'grantedBy', 'grantedAtMs']) && newData.child('cardSerial').isString() && newData.child('cardSerial').val().matches(/^([1-9]|[1-4][0-9]|50)$/) && newData.child('delta').isNumber() && newData.child('delta').val() >= -5 && newData.child('delta').val() <= 5 && newData.child('delta').val() != 0 && newData.child('reason').isString() && newData.child('reason').val().length <= 80 && newData.child('grantedBy').isString() && newData.child('grantedBy').val().length <= 32 && newData.child('grantedAtMs').isNumber())"
      }
    },
    "staffCluePasses": {
      ".read": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk' || auth.token.email == 'jailer@polar-village.hk')",
      ".write": "auth != null && auth.token.email == 'gm@polar-village.hk'",
      "$passCode": {
        ".read": "auth != null && $passCode.matches(/^[0-9]{6}$/)",
        ".write": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk' || auth.token.email == 'jailer@polar-village.hk')",
        "claimedBy": {
          "$cardSerial": {
            ".write": "auth != null && $cardSerial.matches(/^([1-9]|[1-4][0-9]|50)$/) && (!root.child('players/player_' + $cardSerial).exists() || root.child('players/player_' + $cardSerial + '/ownerUid').val() == auth.uid) && (root.child('snitchSystem/exposures/' + $cardSerial + '/isJailed').val() != true || root.child('snitchSystem/exposures/' + $cardSerial + '/jailEndAtMs').val() <= now) && (!data.exists() || root.child('players/player_' + $cardSerial + '/ownerUid').val() == auth.uid) && newData.val() == auth.uid && root.child('staffCluePasses/' + $passCode + '/puzzleSlug').exists() && root.child('staffCluePasses/' + $passCode + '/revoked').val() != true && now <= root.child('staffCluePasses/' + $passCode + '/expiresAtMs').val()"
          }
        }
      }
    }
  }
}
```

呢份規則確保：
- **總控開發者模式（God Mode）**：根節點 `/rules` 賦予 `gm@polar-village.hk` 最高 `.read`／`.write` 權限，且所有子節點 `.validate` 均包含 `gm@polar-village.hk` bypass，避免救場或 Raw Data Inspector 除錯時發生 `PERMISSION_DENIED`。
- 任何玩家手機都可以**即時免登入讀取** `/liveState`（自動反轉＋跟隨時鐘）、`/gameSystem/schedule`（伺服器絕對時間多回合倒數與統一暫停／順延時間表）、`/gameSystem/devConfig`（總控動態開關 `T000` 測試任務入口）、`/announcements`（即時公告欄）及 `/siteCopy/public`（線上直編／Excel 匯入的公開文案、活動設定與題目公開描述／答案雜湊；**絕對不含明文答案或提示**）；而 `/areaControlPublic`（參加者於每 10 分鐘整點抓取「據點現況」4 項資訊）會在總控觸發第三回合反轉（`liveState/twistUnlocked == true`）後才開放參加者讀取，反轉前完全隱藏防劇透。
- `secretRiddles/answers` 父層設為 `.read: false`，任何玩家或前端都**無法列出或偷看所有暗號庫**，僅能對精確標準化後的單一節點 `$normalizedCode` 查詢；支援**多組可接受答案**皆映射至同一 `riddleId`，答對寫入 `secretRiddles/claims/$cardSerial/$riddleId`（坐監期間封鎖寫入、同一 `riddleId` 防重複領獎）並憑 `ownerUid` 權限自動寫入線索冊或綁定指定道具。
- `secretWorkspaces`（隱藏 `/workspace` 異空間機密檔案）父層設為 `.read: false`，禁止列出全部檔案清單；已登入玩家僅能憑精確代碼讀取單筆 `secretWorkspaces/$fileId`（`title`、`content`、`hint`），寫入與管理清單（`secretWorkspacesGm`）僅限總控 `gm@polar-village.hk`。
- `/siteCopy/staff` 僅限總控、關主及文案編輯員（`editor@polar-village.hk`）讀取並由總控或編輯員寫入，用來安全存放 36 題題庫的明文參考答案與關主提示。
- 透過 Firebase **Anonymous（匿名登入）** 建立以純數字 `1..50`（開局可調整 `30–50` 人）搭配名字為 Key 之 `players/player_<編號>` 主檔：同名字可跨裝置或重開瀏覽器無縫重入取回原帳號進度，不同名字嘗試綁定相同編號會被拒絕。
- `personalPlot/vault` 及 `secretScripts/vault` 禁止列出清單：唯有符合資格／首名兌換者先可以讀取正文；《幕後劇本》被人領取後會回傳中性拒絕，**絕對唔會洩漏劇本內容或持有人身份**；另開放全流程測試任務 `personalPlot/missions/t000`、`t000` 測試線索，以及正式 36 題憑 `prizeRedemptions`（且 `ownerUid == auth.uid`、未坐監）於解謎成功後自動將「解謎後線索」收藏至 `personalPlot/unlocks/$cardSerial/clues/$missionId`。
- `itemSystem` 拆分為公開二元驗證節點 `publicStatus/$publicCode`（`2.1` 僅能讀取 `valid` / `invalid`，無法讀取名稱或次數）、私密核心節點 `secretItems/$secretPin`（寫入必須附帶未坐監且符合 `auth.uid` 綁定的 `lastActorCard`，透過 Transaction 原子扣次 `usedCount + 1`，達 `maxUses` 自動變 `'exhausted'` 且同步封存 `publicStatus`）、與結算紀錄節點 `effectEvents/$eventId`／`usageLogs/$logId`（皆於規則層封鎖坐監玩家寫入）；並支援冪等建立 `TEST-ITEM-01` 與 `TEST-ITEM-02` 測試道具。
- `baseSystem`（1～5 人組隊自動判定方向投幣與 10 分鐘獨立冷卻系統）：`cooldowns/$baseId/$playerId` 支援動態 `1..50` 號玩家與每據點獨立冷卻（強制驗證 `cardSerial` 與 `$playerId` 對應、串接 `snitchSystem/exposures/$cardSerial/isJailed` 真實坐監狀態並禁止前線縮短／刪除）；`coinLogs` 設為 **GM 專屬讀取**，前線關主僅能寫入含 `coins` 且不含方向／陣營／換算率／格數／貼紙數之 `pending` 紀錄（支援選填 `hasRedNoseCaptain`）。總控後台自動依真實有效陣營（含 `gmFactionOverrides` 轉身份覆寫）與正式規則結算並同步推動據點：**藍隊單人每 2 幣 +1 格｜1–2 人每 3 幣 ±1 格｜3–5 人每 2 幣 ±1 格｜一般上限 3 格；紅鼻隊長強制歸藍並於上限外額外 +1 格（最高 +4 格）；每「付費」推動 1 格派發 2 張統一金色貼紙（紅鼻隊長免費 +1 格不計貼紙）**。
- `snitchSystem/gmFactions` **嚴格限制僅總控（`gm@polar-village.hk`）可讀取**（禁止任何參加者、關主及獄卒讀取）；玩家只可寫入 1 筆 `attempts`（預設 3 位、對象不重複且非本人、未坐監）並寫入 `submissions`（單一鎖定狀態 `'used'`，無 Legendary 兌獎）。伺服器規則在 `exposures/$targetCard` **逐一比對**該名目標的猜測陣營與保密庫 `gmFactions/$targetCard/faction`，命中者原子 `+1`（以 `exposedBy/player_<編號>` 去重）；未命中者回傳 `PERMISSION_DENIED` 由前端靜默吞掉，**絕對不向舉報者透露猜中幾位或對錯**。累計達 `5` 次觸發獨立狀態 `isJailed: true`（`jailCount + 1`）；**全體管理人員（`gm` / `staff` / `jailer`）皆可強制坐監（`isJailed: true`）；一般關主（`staff`）嚴格無權將 `isJailed` 改回 `false`，日常放監由獄卒（`jailer@polar-village.hk`）執行，緊急救場可由總控（`gm@polar-village.hk`）於「⚡ 開發者模式」God Mode 執行**，且釋放後保留 `exposedCount` 不會瞬間重抓。
- `prizeRedemptions` 與 `gameLedger/claims` 使用 `!data.exists()` 與原子狀態鎖：`pending -> redeemed` 僅允許單向寫入一次；且坐監期間（`isJailed == true`）禁止建立新的 `prizeRedemptions`。
- 權限邊界：`jailer@polar-village.hk`（獄卒）可讀取 `players`、`snitchSystem/config`、`snitchSystem/roster`、`snitchSystem/exposures`、`duskAuctions`（支援檢視與修改 `0–20` 床位及最低價）、`siteCopy/staff` 及快查／作廢道具，負責日常解除坐監 `isJailed: false`；`staff@polar-village.hk`（關主）可強制坐監、快查／作廢道具、現場核銷兌獎、完整讀寫 `duskAuctions`（煙囪屋床位總覽、統一與單屋 `0–20` 床位自訂、到場人數、最低價及清空本晚紀錄）、協作據點及唯讀公告廣播，**嚴格無權解除坐監**；`editor@polar-village.hk`（文案編輯員）僅可讀寫 `/siteCopy`；`gm@polar-village.hk`（總控）擁有全資料庫最高讀寫權限（God Mode），日常介面維持不顯示解除坐監按鈕，僅於「設定 → ⚡ 開發者」救援模式提供強制釋放與 Raw Data Inspector。

---

## 步驟 5：接駁設定（GitHub Actions Variables 或本機 `.env.local`）

為免將專案的 Firebase Web 設定直接硬編碼到公開程式碼庫，Firebase 連線設定會於建置時由 GitHub Repo **Settings → Secrets and variables → Actions → Variables**（或本機 `.env.local`）注入 [`src/lib/firebaseConfig.ts`](src/lib/firebaseConfig.ts)（預設總控電郵為 `gm@polar-village.hk`、預設關主協作電郵為 `staff@polar-village.hk`、預設文案編輯員電郵為 `editor@polar-village.hk`、預設獄卒電郵為 `jailer@polar-village.hk`）。請設定以下變數：
- `VITE_FIREBASE_API_KEY`
- `VITE_FIREBASE_AUTH_DOMAIN`
- `VITE_FIREBASE_DATABASE_URL`
- `VITE_FIREBASE_PROJECT_ID`
- `VITE_FIREBASE_APP_ID`
- `VITE_FIREBASE_GM_EMAIL`（選填，預設為 `gm@polar-village.hk`）
- `VITE_FIREBASE_STAFF_EMAIL`（選填，預設為 `staff@polar-village.hk`）
- `VITE_FIREBASE_EDITOR_EMAIL`（選填，預設為 `editor@polar-village.hk`）
- `VITE_FIREBASE_JAILER_EMAIL`（選填，預設為 `jailer@polar-village.hk`）

---

## 步驟 6：活動前 1 分鐘實測清單

1. **手機 A（玩家）**：打開首頁 `#/`（底部為 `資訊查詢 / 遊戲互動 / 據點現況 / 公告欄`），進入 **遊戲互動 → 1. 進行任務**，點選「🧪 開始測試任務 T000」或輸入 `T000` → 綁定純數字編號（如 `1`）與名字並按「✅ 完成任務」，確認自動寫入 `T000` 測試線索、自動進入兌獎畫面並可在 **資訊查詢 → 1. 線索冊** 即時看見該筆測試線索（換另一部手機輸入相同數字＋名字可無縫重入）。
2. **手機 B（總控）**：打開 `#/gm` → 右上角 **設定（齒輪）→ 系統維護**，用 `gm@polar-village.hk` 登入雲端主控：
   - 切去 **設定 → 🎒 道具庫** 確認已自動初始化 `TEST-ITEM-01`（`0/5`）與 `TEST-ITEM-02`（`0/1`），並可匯出雙碼清單 CSV。
   - 切去 **設定 → 🛠️ 系統維護** 調整總人數（預設 40，可調 `30–50` 人）並按「🎲 隨機派發陣營並同步保密庫」（藍:紅 = 1:2）；亦可於 **戰況總覽 → 篤灰與玩家狀態總覽** 直接點擊個別玩家的紅／藍標籤手動調整以對齊實體卡。
   - 切去主畫面 **公告與廣播** 直接發布一則測試公告並複製當前／下一階段廣播稿。
3. **手機 C（獄卒）與手機 A（玩家）實測道具、篤灰、強制坐監與專屬放監**：
   - 手機 A 打開 **遊戲互動 → 2. 道具 → 2.1 查詢道具狀態** 輸入 `TEST-ITEM-01`；切至 `2.2 使用道具` 綁定 `1` 號後輸入私碼原子扣次。
   - 手機 A 打開 **遊戲互動 → 3. 篤灰**，選擇 **3 位**參加者與猜測陣營送出，確認僅顯示中性完成提示，且外層【3. 篤灰】按鈕變為禁用（`已使用`）。
   - 於 **總控（`gm`）** 或 **關主（`staff`）** 點擊「強制坐監」，確認雙方畫面皆**不會出現解除坐監按鈕**（僅顯示 `🔒 坐監中（需由獄卒釋放）`）。
   - 手機 C 打開 `#/gm`（登入 `jailer@polar-village.hk`）或 `#/jailer`（單機模式輸入通行碼 `660125`），確認坐監玩家旁顯示大顆「一鍵解除坐監」按鈕，雙擊釋放後手機 A 封鎖立即自動消失且累計次數維持不重抓！
   - 手機 B 於 GM **設定 → 系統維護** 雙擊「切換回玩家身份（登出工作人員模式）」，確認平順切回首頁且不會出現 `PERMISSION_DENIED` 寫入錯誤提示。
4. **彩排完畢復原**：手機 B（總控）於 **設定 → 系統維護** 點擊雙擊「一鍵重設全場遊戲資料」，全場即恢復正式開場狀態！
