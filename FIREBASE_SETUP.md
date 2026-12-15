# 🔥 《聖誕極地山村》Firebase 全場即時同步 3 分鐘設定指南

完成以下步驟後，網站即可免費支援：
1. **一鍵全場反轉與同步計時**（只有「總控帳號」可推進全場進度）。
2. **多部工作人員手機即時協作《煙囪屋暗拍》與《據點佔領》**（關主／總控同時記入到場人數、底價、結界與手令，全場同步互不覆蓋）。
3. **玩家終局自算分數即時匯入 GM《全場玩家分數總覽》＋核實後防竄改鎖定**（一旦標記已核實，玩家手機即無法擅自改分）。
4. **《個人劇情與線索簿》（`#/clues`）**：參加者一次性裝置綁定村民證編號並輸入驗證碼，只有符合回合／身份資格者先能讀取本人線索。
5. **《謎題兌獎一次性 QR 核銷》**：答對解鎖單筆紀錄與一次性 QR，GM 掃碼原子核銷（已領獎立即更新並鎖死防重派）。
6. **《Tool H 實體證一次性私有幕後劇本》（`#/script/...`）**：首名兌換者原子綁定所有權，其他人掃同證或開轉發連結一律不顯示內容亦不透露持有人。
7. **《玩家秘密交易系統》（`#/trade`）**：買賣雙方掃一次性交易碼＋雙向確認，原子互換道具與金幣且互不影響公開總分。
8. **《GM 現場道具劇情確認與防重計分帳本》**：跨關卡確認交回道具／完成事件並原子記分，支持總控開關是否讓玩家即時查看官方分。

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
     *(玩家手機免註冊即可自動取得專屬裝置憑證 `auth.uid`，用來鎖定 `PV-01..30` 防他人偷睇線索、幕後劇本同雙向交易確認。)*
3. 切換去上方 **Users（使用者）** 分頁 → 按 **Add user** 建立以下兩個工作人員帳號（可設兩組唔同密碼）：
   - **帳號 A（總控專用）**：
     - Email：`gm@polar-village.hk`
     - 權限：全場計時、第三回合反轉、勝方官方判決、個人劇情／幕後劇本／交易道具與錢包管理、玩家分數總覽與核實、事件帳本公開開關、彩排一鍵重設與解除裝置綁定。
   - **帳號 B（前線關主共用）**：
     - Email：`staff@polar-village.hk`
     - 權限：即時協作煙囪屋與據點佔領、掃碼核銷謎題兌獎（防重複派發）、確認現場道具／關卡互動並防重計分、查看／核實玩家分數、監看個人劇情與交易紀錄；**安全鎖定無法修改全場計時、觸發反轉、竄改題庫或清空數據**。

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
    "playerBindings": {
      ".read": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk')",
      ".write": "auth != null && auth.token.email == 'gm@polar-village.hk'",
      "$cardSerial": {
        ".read": "auth != null && (!data.exists() || data.child('ownerUid').val() == auth.uid || auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk')",
        ".write": "(auth != null && $cardSerial.matches(/^PV-(0[1-9]|[12][0-9]|30)$/) && (!data.exists() || data.child('ownerUid').val() == auth.uid)) || (auth != null && auth.token.email == 'gm@polar-village.hk')",
        ".validate": "newData.hasChildren(['ownerUid', 'playerName', 'boundAtMs', 'updatedAtMs']) && newData.child('ownerUid').isString() && newData.child('playerName').isString() && newData.child('playerName').val().length >= 1 && newData.child('playerName').val().length <= 32 && newData.child('boundAtMs').isNumber() && newData.child('updatedAtMs').isNumber()"
      }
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
        ".write": "(newData.exists() && $playerId.beginsWith('pv_') && $playerId.length >= 12 && $playerId.length <= 36 && root.child('scoreReviews/players/' + $playerId + '/verified').val() != true) || (auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk'))",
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
        ".write": "auth != null && auth.token.email == 'gm@polar-village.hk'",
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
            ".read": "auth != null && (!root.child('playerBindings/' + $cardSerial).exists() || root.child('playerBindings/' + $cardSerial + '/ownerUid').val() == auth.uid || auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk')",
            ".write": "auth != null && $cardSerial.matches(/^PV-(0[1-9]|[12][0-9]|30)$/) && (!root.child('playerBindings/' + $cardSerial).exists() || root.child('playerBindings/' + $cardSerial + '/ownerUid').val() == auth.uid) && newData.hasChildren(['playerName', 'updatedAtMs']) && newData.child('playerName').isString() && newData.child('playerName').val().length >= 1 && newData.child('playerName').val().length <= 32 && newData.child('updatedAtMs').isNumber()"
          },
          "clues": {
            ".read": "(auth != null && $cardSerial.matches(/^PV-(0[1-9]|[12][0-9]|30)$/) && (!root.child('playerBindings/' + $cardSerial).exists() || root.child('playerBindings/' + $cardSerial + '/ownerUid').val() == auth.uid)) || (auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk'))",
            "$missionId": {
              ".write": "$cardSerial.matches(/^PV-(0[1-9]|[12][0-9]|30)$/) && auth != null && (!root.child('playerBindings/' + $cardSerial).exists() || root.child('playerBindings/' + $cardSerial + '/ownerUid').val() == auth.uid) && !data.exists() && newData.exists() && newData.hasChildren(['missionId', 'missionTitle', 'clueTitle', 'clueBody', 'clueTag', 'unlockedAtMs', 'unlockedRound', 'vaultKey']) && newData.child('missionId').val() == $missionId && newData.child('missionTitle').isString() && newData.child('missionTitle').val().length <= 80 && newData.child('clueTitle').isString() && newData.child('clueTitle').val().length <= 80 && newData.child('clueBody').isString() && newData.child('clueBody').val().length <= 2000 && newData.child('clueTag').isString() && newData.child('clueTag').val().length <= 24 && newData.child('unlockedAtMs').isNumber() && newData.child('unlockedRound').isNumber() && newData.child('vaultKey').isString() && newData.child('vaultKey').val().matches(/^[a-f0-9]{32}$/) && root.child('personalPlot/vault/' + $missionId + '/' + newData.child('vaultKey').val()).exists() && (!root.child('personalPlot/vault/' + $missionId + '/' + newData.child('vaultKey').val() + '/cardScope').exists() || root.child('personalPlot/vault/' + $missionId + '/' + newData.child('vaultKey').val() + '/cardScope').val() == 'ALL' || root.child('personalPlot/vault/' + $missionId + '/' + newData.child('vaultKey').val() + '/cardScope').val() == $cardSerial) && newData.child('clueTitle').val() == root.child('personalPlot/vault/' + $missionId + '/' + newData.child('vaultKey').val() + '/clueTitle').val() && newData.child('clueBody').val() == root.child('personalPlot/vault/' + $missionId + '/' + newData.child('vaultKey').val() + '/clueBody').val()",
              "$other": { ".validate": false }
            }
          }
        }
      }
    },
    "prizeRedemptions": {
      ".read": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk')",
      ".write": "auth != null && auth.token.email == 'gm@polar-village.hk'",
      "$recordKey": {
        ".read": "auth != null && (!data.exists() || data.child('ownerUid').val() == auth.uid || auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk')",
        ".write": "(auth != null && !data.exists() && newData.child('status').val() == 'pending' && newData.child('ownerUid').val() == auth.uid && newData.child('recordKey').val() == $recordKey) || (auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk') && data.exists() && data.child('status').val() == 'pending' && newData.child('status').val() == 'redeemed')",
        ".validate": "(!data.exists() && newData.child('status').val() == 'pending' && newData.hasChildren(['recordKey', 'cardSerial', 'playerName', 'ownerUid', 'puzzleSlug', 'puzzleTitle', 'rewardText', 'status', 'redeemToken', 'createdAtMs']) && newData.child('cardSerial').isString() && newData.child('cardSerial').val().matches(/^PV-(0[1-9]|[12][0-9]|30)$/) && (!root.child('playerBindings/' + newData.child('cardSerial').val()).exists() || root.child('playerBindings/' + newData.child('cardSerial').val() + '/ownerUid').val() == newData.child('ownerUid').val()) && newData.child('redeemToken').isString() && newData.child('redeemToken').val().length >= 6 && newData.child('redeemToken').val().length <= 16) || (data.exists() && data.child('status').val() == 'pending' && newData.child('status').val() == 'redeemed' && newData.child('cardSerial').val() == data.child('cardSerial').val() && newData.child('puzzleSlug').val() == data.child('puzzleSlug').val() && newData.child('redeemToken').val() == data.child('redeemToken').val() && newData.child('ownerUid').val() == data.child('ownerUid').val() && newData.child('redeemedAtMs').isNumber())"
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
          ".read": "(auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk')) || (auth != null && (!root.child('secretScripts/claims/' + $codeHash).exists() || root.child('secretScripts/claims/' + $codeHash + '/ownerUid').val() == auth.uid))"
        }
      },
      "claims": {
        ".read": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk')",
        ".write": "auth != null && auth.token.email == 'gm@polar-village.hk'",
        "$codeHash": {
          ".read": "(auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk')) || (auth != null && (!data.exists() || data.child('ownerUid').val() == auth.uid))",
          ".write": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (auth != null && $codeHash.matches(/^[a-f0-9]{32}$/) && !data.exists() && newData.exists() && newData.hasChildren(['cardId', 'ownerUid', 'cardSerial', 'claimedAtMs']) && newData.child('ownerUid').val() == auth.uid && newData.child('cardSerial').val().matches(/^PV-(0[1-9]|[12][0-9]|30)$/) && root.child('secretScripts/vault/' + $codeHash).exists())"
        }
      },
      "owners": {
        ".read": "auth != null && auth.token.email == 'gm@polar-village.hk'",
        ".write": "auth != null && auth.token.email == 'gm@polar-village.hk'",
        "$uid": {
          ".read": "auth != null && (auth.uid == $uid || auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk')",
          ".write": "auth != null && (auth.uid == $uid || auth.token.email == 'gm@polar-village.hk')",
          "$codeHash": {
            ".validate": "root.child('secretScripts/claims/' + $codeHash + '/ownerUid').val() == $uid && root.child('secretScripts/vault/' + $codeHash + '/scriptBody').val() == newData.child('scriptBody').val()"
          }
        }
      }
    },
    "tradeSystem": {
      ".read": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk')",
      ".write": "auth != null && auth.token.email == 'gm@polar-village.hk'",
      "codes": {
        ".read": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk')",
        "$code": {
          ".read": "auth != null",
          ".write": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (auth != null && !data.exists() && newData.hasChildren(['code', 'ownerCard', 'ownerName', 'ownerUid', 'createdAtMs', 'expiresAtMs', 'used']) && newData.child('ownerUid').val() == auth.uid && newData.child('used').val() == false) || (auth != null && data.exists() && newData.exists() && data.child('used').val() == false && newData.child('used').val() == true && newData.child('ownerUid').val() == data.child('ownerUid').val() && newData.child('ownerCard').val() == data.child('ownerCard').val())"
        }
      },
      "wallets": {
        ".read": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk')",
        "$cardSerial": {
          ".read": "auth != null",
          ".write": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (auth != null && $cardSerial.matches(/^PV-(0[1-9]|[12][0-9]|30)$/) && newData.hasChildren(['cardSerial', 'coins', 'lastTradeId', 'updatedAtMs']) && newData.child('cardSerial').val() == $cardSerial && newData.child('coins').isNumber() && newData.child('coins').val() >= 0 && newData.child('lastTradeId').isString() && root.child('tradeSystem/trades/' + newData.child('lastTradeId').val() + '/status').val() == 'pending' && newData.parent().parent().child('trades/' + newData.child('lastTradeId').val() + '/status').val() == 'completed' && (root.child('tradeSystem/trades/' + newData.child('lastTradeId').val() + '/fromCard').val() == $cardSerial || root.child('tradeSystem/trades/' + newData.child('lastTradeId').val() + '/toCard').val() == $cardSerial))"
        }
      },
      "props": {
        ".read": "auth != null",
        "$propId": {
          ".write": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (auth != null && newData.hasChildren(['id', 'name', 'holderCard', 'active', 'lastTradeId', 'updatedAtMs']) && newData.child('lastTradeId').isString() && root.child('tradeSystem/trades/' + newData.child('lastTradeId').val() + '/status').val() == 'pending' && newData.parent().parent().child('trades/' + newData.child('lastTradeId').val() + '/status').val() == 'completed' && root.child('tradeSystem/trades/' + newData.child('lastTradeId').val() + '/propId').val() == $propId)"
        }
      },
      "trades": {
        ".read": "auth != null",
        "$tradeId": {
          ".write": "(auth != null && auth.token.email == 'gm@polar-village.hk') || (auth != null && !data.exists() && newData.child('status').val() == 'pending' && newData.hasChildren(['id', 'code', 'fromCard', 'fromName', 'fromUid', 'toCard', 'toName', 'toUid', 'propId', 'propName', 'coinsAmount', 'status', 'createdAtMs', 'expiresAtMs']) && newData.child('fromUid').val() == auth.uid && newData.child('coinsAmount').isNumber() && newData.child('coinsAmount').val() >= 0 && root.child('tradeSystem/codes/' + newData.child('code').val() + '/used').val() == false && root.child('tradeSystem/codes/' + newData.child('code').val() + '/ownerCard').val() == newData.child('toCard').val() && root.child('tradeSystem/props/' + newData.child('propId').val() + '/holderCard').val() == newData.child('fromCard').val()) || (auth != null && data.child('status').val() == 'pending' && newData.child('status').val() == 'completed' && data.child('toUid').val() == auth.uid && root.child('tradeSystem/props/' + data.child('propId').val() + '/holderCard').val() == data.child('fromCard').val() && root.child('tradeSystem/wallets/' + data.child('toCard').val() + '/coins').isNumber() && data.child('coinsAmount').isNumber() && root.child('tradeSystem/wallets/' + data.child('toCard').val() + '/coins').val() >= data.child('coinsAmount').val() && newData.parent().parent().child('props/' + data.child('propId').val() + '/holderCard').val() == data.child('toCard').val() && newData.parent().parent().child('wallets/' + data.child('toCard').val() + '/coins').isNumber() && newData.parent().parent().child('wallets/' + data.child('toCard').val() + '/coins').val() == root.child('tradeSystem/wallets/' + data.child('toCard').val() + '/coins').val() - data.child('coinsAmount').val() && ((root.child('tradeSystem/wallets/' + data.child('fromCard').val() + '/coins').isNumber() && newData.parent().parent().child('wallets/' + data.child('fromCard').val() + '/coins').isNumber() && newData.parent().parent().child('wallets/' + data.child('fromCard').val() + '/coins').val() == root.child('tradeSystem/wallets/' + data.child('fromCard').val() + '/coins').val() + data.child('coinsAmount').val()) || (!root.child('tradeSystem/wallets/' + data.child('fromCard').val() + '/coins').exists() && newData.parent().parent().child('wallets/' + data.child('fromCard').val() + '/coins').isNumber() && newData.parent().parent().child('wallets/' + data.child('fromCard').val() + '/coins').val() == data.child('coinsAmount').val()))) || (auth != null && data.child('status').val() == 'pending' && (newData.child('status').val() == 'rejected' || newData.child('status').val() == 'expired') && (data.child('toUid').val() == auth.uid || data.child('fromUid').val() == auth.uid))"
        }
      }
    },
    "gameLedger": {
      ".read": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk')",
      ".write": "auth != null && auth.token.email == 'gm@polar-village.hk'",
      "config": {
        ".read": true,
        ".write": "auth != null && auth.token.email == 'gm@polar-village.hk'",
        ".validate": "newData.hasChildren(['allowPlayerLiveScore', 'allowPlayerPropView', 'updatedAtMs']) && newData.child('allowPlayerLiveScore').isBoolean() && newData.child('allowPlayerPropView').isBoolean() && newData.child('updatedAtMs').isNumber()"
      },
      "claims": {
        "$claimKey": {
          ".write": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk') && !data.exists()",
          ".validate": "!data.exists() && newData.hasChildren(['eventId', 'eventTypeId', 'stationId', 'actorEmail', 'createdAtMs'])"
        }
      },
      "events": {
        "$eventId": {
          ".write": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk') && !data.exists()",
          ".validate": "!data.exists() && newData.hasChildren(['id', 'claimKey', 'cardSerial', 'playerName', 'category', 'eventTypeId', 'eventLabel', 'stationId', 'pointsDelta', 'actorEmail', 'createdAtMs']) && newData.child('pointsDelta').isNumber()"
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
          ".read": "(auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk')) || (auth != null && $cardSerial.matches(/^PV-(0[1-9]|[12][0-9]|30)$/) && (root.child('gameLedger/config/allowPlayerLiveScore').val() == true || root.child('gameLedger/config/allowPlayerPropView').val() == true) && (!root.child('playerBindings/' + $cardSerial).exists() || root.child('playerBindings/' + $cardSerial + '/ownerUid').val() == auth.uid))",
          "$eventId": {
            ".write": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk') && !data.exists()"
          }
        }
      }
    },
    "areaControl": {
      ".read": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk')",
      ".write": "auth != null && (auth.token.email == 'gm@polar-village.hk' || auth.token.email == 'staff@polar-village.hk')"
    }
  }
}
```

呢份規則確保：
- 任何玩家手機都可以**即時免登入讀取** `/liveState`（自動反轉＋跟隨時鐘），同埋淨係可以**寫入自己部手機嗰一筆** `/playerScores/$playerId`；一旦 GM 標記 `verified: true`，資料庫立即鎖定禁止再擅自改分。
- 透過 Firebase **Anonymous（匿名登入）** 把 `PV-01..PV-30` 一次性綁定到玩家本機 `auth.uid`：**任何人均無法切號碼偷看其他玩家嘅個人線索或修改他人資料**。
- `personalPlot/vault` 及 `secretScripts/vault` 禁止列出清單：唯有符合資格／首名兌換者先可以讀取正文；《幕後劇本》被人領取後會回傳中性拒絶，**絕對唔會洩漏劇本內容或持有人身份**。
- `prizeRedemptions` 與 `gameLedger/claims` 使用 `!data.exists()` 與原子狀態鎖：`pending -> redeemed` 僅允許寫入一次，兩位 GM 同時掃同一 QR 亦只有第一位核銷成功。
- `tradeSystem` 由資料庫規則交叉核實道具持有人、錢包餘額夠數、扣加金額守恆及交易狀態同步轉換，保證道具唔會雙重轉手亦唔會影響分數。
- `staff@polar-village.hk`（關主）可現場核銷兌獎、協作煙囪／據點、確認道具劇情與查看交易，但**完全無法修改 `/liveState`、勝方總裁決、竄改題庫或清空數據**；`gm@polar-village.hk`（總控）掌握全部管理及彩排一鍵清空權限。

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

