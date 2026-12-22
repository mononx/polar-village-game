import type { GameItemRecord } from '../lib/itemSystem';

/**
 * 《極地山村》道具列表 — Google Sheets「道具列表」分頁嘅標準化 snapshot。
 *
 * 來源：https://docs.google.com/spreadsheets/d/1Co89FGJCBE3nyaZNSO8jubybJSnfb9Zj4TG1DsYsZKg
 * 抽取日期：2026-12-23（道具列表分頁 B3:L71，46 件完整道具）
 *
 * 欄位映射規則：
 * - id ←「私有碼」（L 欄）；publicCode ←「公開碼」（K 欄）
 * - name ←「道具名稱」（E 欄）；名稱為空時 fallback「設計代號」（D 欄），
 *   但排除「…Skills」「…favorite」類占位代號（N-07/N-09/S-02～S-09 因此不入列表）
 * - description ←「道具效果」欄嘅指令文本（【指令：…】原文；唔加稀有度標籤、唔混入 Flavor／獲得方式；無值時空字串）
 * - maxUses ←「消耗?」（H 欄）：消耗→1、永久持有→99；H 欄空白時按使用時機（F 欄）
 *   含「永久持有」→99，否則→1
 * - 全部 status 'valid'／usedCount 0／updatedAtMs 0（匯入時先蓋 timestamp；新版道具模型已無持有者欄位，玩家於 2.2 以私碼激活使用）
 *
 * 未匯入（表格資料未完成；補齊後重跑「一鍵匯入」即可冪等補入）：
 * N-03、N-07、N-09、N-19、L-09（轉身份，無碼无名）、S-02～S-11、以及第 52 行 L09 預留碼列。
 *
 * ⚠️ 呢份係 snapshot：表格其後改動唔會自動同步，要重新抽取先會更新。
 */
export const POLAR_VILLAGE_ITEM_LIST: readonly GameItemRecord[] = [
  {"id":"K7M4P9","publicCode":"N00","name":"Test","description":"","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"X3V8N2","publicCode":"N01","name":"一小袋金幣","description":"【指令：在日間，向任意工作人員出示此卡: 以換取 少量 金幣。〔消耗〕】","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"H9R2W6","publicCode":"N02","name":"縮小魔藥配模型床","description":"【指令：在黃昏，任意服務員出示此卡: 今晚 他會為你提供一個額外床位。〔消耗〕】","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"J2F7C4","publicCode":"N04","name":"一份特盛三文魚刺身","description":"【指令：在日間，向任意工作人員出示此卡: 以換取 神秘獎勵 (如果該成員喜歡這物品，獎勵將會非常豐厚) 。〔消耗〕】","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"M8D3Y6","publicCode":"N05","name":"劍玉","description":"【指令：在日間，向任意工作人員出示此卡: 以換取 神秘獎勵 (如果該成員喜歡這物品，獎勵將會非常豐厚) 。〔消耗〕】","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"P4N9Z2","publicCode":"N06","name":"一張Nvidia 5090顯示卡","description":"【指令：在日間，向任意工作人員出示此卡: 以換取 神秘獎勵 (如果該成員喜歡這物品，獎勵將會非常豐厚) 。〔消耗〕】","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"R2T7V5","publicCode":"N08","name":"一個白色士兵","description":"【指令：在日間，向任意工作人員出示此卡: 以換取 神秘獎勵 (如果該成員喜歡這物品，獎勵將會非常豐厚) 。〔消耗〕】","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"F5Q8M2","publicCode":"N10","name":"一份香料","description":"【指令：在日間，向任意工作人員出示此卡: 以換取 神秘獎勵 (如果該成員喜歡這物品，獎勵將會非常豐厚) 。〔消耗〕】","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"B3Z6J9","publicCode":"N11","name":"一筒品客薯片","description":"【指令：在日間，向任意工作人員出示此卡: 以換取 神秘獎勵 (如果該成員喜歡這物品，獎勵將會非常豐厚) 。〔消耗〕】","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"N7W2D4","publicCode":"N12","name":"地遁魔法卷軸","description":"【指令：在日間，在監獄服刑時，向獄卒出示此卡，你立即離開監獄。〔消耗〕】","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"Y4K9P6","publicCode":"N13","name":"一記悶棍","description":"【指令：指定一名玩家，對方需立即在原地自轉十個圈，方可繼續行動。】","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"V8C3R5","publicCode":"N14","name":"身份檢測器","description":"【指令：向一名其他玩家出示持卡後，你可以用防偽檢測器查驗對方的身份卡，對方必須向你交出身份牌。〔消耗〕】","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"G2M7T8","publicCode":"N15","name":"無從入手","description":"【指令: 對方需選擇 3 金幣或一張道具卡，然後向你支付。〔消耗〕】","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"D6P4F9","publicCode":"N16","name":"薑餅","description":"【指令：向任意工作人員出示此卡: 以換取 一包。】","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"Q9X2B7","publicCode":"N17","name":"強制交易","description":"【指令: 使用者和對方各選擇一張道具卡，進行交換。】","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"Z3J8H5","publicCode":"N18","name":"決鬥吧!","description":"【指令：向一名玩家發起猜拳邀請，若你嬴了，可從其手上隨機抽取一張道具卡或獲得 5 金幣】","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"A4W9R3","publicCode":"R01","name":"一大袋金幣","description":"【指令：向任意溫迪哥部隊出示此卡: 以換取 大量 金幣。消耗】","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"U8H2K6","publicCode":"R02","name":"土炮煙霧彈","description":"【指令：在夜晚 被溫迪哥部隊襲擊時: 出示此卡，對方會給予你一次逃走的機會。】","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"S3D7M5","publicCode":"R03","name":"敲門磚","description":"【指令: 對方需在10分鐘內 到202報到，否則將會受到懲罰。】","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"C6F2Y9","publicCode":"R04","name":"_ _ 主義","description":"【指令：在完成任務時 向關主出示此卡: 所有隊伍成員將所有道具卡交給溫迪哥部隊洗混，然後按原有張數重新分配。】","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"P9T4G2","publicCode":"R05","name":"All in or Nothing","description":"【指令：在完成任務時 向關主出示此卡: 本次獲得的金幣翻倍。】","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"M2N8V7","publicCode":"R06","name":"手銬","description":"【指令: 對方需在接下來 5分鐘內 與使用者共同行動 (任務和投幣 皆共同進行)。】","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"H5X3Q8","publicCode":"R07","name":"一張毛氈","description":"【指令：擁有此卡時，可以乘搭校巴】","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"K9B4Z6","publicCode":"R08","name":"登山俱樂部會員卡","description":"【指令：擁有此卡時，可以在夜間走山路捷徑，但不得停留】","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"W7J2R9","publicCode":"R09","name":"「真主不過聖誕！」","description":"【指令：在完成關卡時，向關主出示此卡：參與該關的所有隊員需盡快前往監獄報到。(包括使用者自己)】","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"R4C8N5","publicCode":"E01","name":"假卡","description":"不適用","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"T2P6D9","publicCode":"E02","name":"No Goal！","description":"【指令：在其他玩家對你使用道具時展示此卡，使其道具無效。】","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"F8K3W4","publicCode":"E03","name":"無盡財寶","description":"【指令：向任意溫迪哥部隊出示此卡: 以換取 超他媽巨量 金幣。】","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"X5M9H2","publicCode":"E04","name":"The Snow Must Fall!","description":"【指令：遊戲結束時，你獲得額外+10分】","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"G7Q4V6","publicCode":"E05","name":"如意金箍棒","description":"【指令: 指定一名溫迪哥部隊，對方需前往該據點報到，否則無法進行任務/使用道具。】","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"N3Y8B5","publicCode":"E06","name":"「和老闆的合照」","description":"【指令：持有此道具的玩家，可以到202室商店出售該道具，換取數量與稀有度相符的金幣】","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"J6D2Z9","publicCode":"E07","name":"發財啦！","description":"【指令：如果此卡是你手上唯一一張卡牌，你可以向任意溫迪哥部隊出示並棄置此卡，立即抽取 2 張道具卡（普通至史詩）。】","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"V4R7P3","publicCode":"E08","name":"生命之水","description":"【指令：向任意溫迪哥部隊展示並棄置此卡，自行選擇棄掉手上任意數量的道具卡：每燒毀 1 張卡牌，立即獲得 5 金幣或推進 2 格據點進度。】","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"B9M5K2","publicCode":"L01","name":"龍珠1","description":"【指令：遊戲結束時，你獲得額外N分。(N為你持有的龍珠數量)  (每顆龍珠計算一次)】","status":"valid","usedCount":0,"maxUses":99,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"D3H7X8","publicCode":"L02","name":"龍珠2","description":"【指令：遊戲結束時，你獲得額外N分。(N為你持有的龍珠數量)  (每顆龍珠計算一次)】","status":"valid","usedCount":0,"maxUses":99,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"Q2W6T4","publicCode":"L03","name":"龍珠3","description":"【指令：遊戲結束時，你獲得額外N分。(N為你持有的龍珠數量)  (每顆龍珠計算一次)】","status":"valid","usedCount":0,"maxUses":99,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"Z8F3C7","publicCode":"L04","name":"龍珠4","description":"【指令：遊戲結束時，你獲得額外N分。(N為你持有的龍珠數量)  (每顆龍珠計算一次)】","status":"valid","usedCount":0,"maxUses":99,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"Y5N9G2","publicCode":"L05","name":"龍珠5","description":"【指令：遊戲結束時，你獲得額外N分。(N為你持有的龍珠數量)  (每顆龍珠計算一次)】","status":"valid","usedCount":0,"maxUses":99,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"C4V8J6","publicCode":"L06","name":"龍珠6","description":"【指令：遊戲結束時，你獲得額外N分。(N為你持有的龍珠數量)  (每顆龍珠計算一次)】","status":"valid","usedCount":0,"maxUses":99,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"W9P3R5","publicCode":"L07","name":"龍珠7","description":"【指令：遊戲結束時，你獲得額外N分。(N為你持有的龍珠數量)  (每顆龍珠計算一次)】","status":"valid","usedCount":0,"maxUses":99,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"K2T7M8","publicCode":"L08","name":"村莊軼聞","description":"【指令：村莊隱藏軼聞，請登入異空間接續：\n/workspace 輸入id_001】","status":"valid","usedCount":0,"maxUses":99,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"M7Q2X5","publicCode":"L10","name":"紅鼻法寶","description":"【指令：獲得「紅鼻子隊長」的一應能力。詳情參閲附送的規則書。〔不可交易〕〔不可被偷竊〕】","status":"valid","usedCount":0,"maxUses":99,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"P3Z8F4","publicCode":"L11","name":"聖誕之父的手令","description":"【指令：結算據點勝利時最後發動，強制逆轉任意 1 個據點之所屬陣營。】","status":"valid","usedCount":0,"maxUses":99,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"T9G5N2","publicCode":"L12","name":"坎卜斯的殘念","description":"【指令：結算據點勝利時，持有者所屬陣營於所有中立據點一律判作勝出。】","status":"valid","usedCount":0,"maxUses":99,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"F4J6V8","publicCode":"L13","name":"魔法反射鏡","description":"【指令：在其他玩家對你使用道具時展示此卡，使其道具無效，並視為你向對方使用該道具。 消耗】","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"X8R3K7","publicCode":"S01","name":"🐦李！健！昌！之終極無間🐦","description":"【指令：玩家李健昌 是一名隱藏的捉人者。你被捉到，請前往監獄。\n 別擔心，遊戲最後會為你帶來分數的補償的，但愈少人知道愈好~ (在「我諗諗先」中輸入\"LKC25\" 即可獲得額外分數)】","status":"valid","usedCount":0,"maxUses":99,"lastUsedAt":null,"updatedAtMs":0},
];
