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
 * - description ←【稀有度｜使用時機】道具效果 ＋ Flavor Text ＋「獲得：獲得方式」（≤320 字元）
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
  {"id":"K7M4P9","publicCode":"N00","name":"Test","description":"【Normal】（效果待定）","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"X3V8N2","publicCode":"N01","name":"一小袋金幣","description":"【Normal｜日間】【指令：在日間，向任意工作人員出示此卡: 以換取 少量 金幣。〔消耗〕】\n「空無一人的村莊，何來路不拾遺？」\n獲得：基本任務 隨機獲得。","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"H9R2W6","publicCode":"N02","name":"縮小魔藥配模型床","description":"【Normal｜黃昏】【指令：在黃昏，任意服務員出示此卡: 今晚 他會為你提供一個額外床位。〔消耗〕】\n從魔藥工房偷出來的縮小藥，能不為人知地混入煙囱屋留宿而不被服務員發現。\n獲得：基本任務 隨機獲得。","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"J2F7C4","publicCode":"N04","name":"一份特盛三文魚刺身","description":"【Normal｜日間】【指令：在日間，向任意工作人員出示此卡: 以換取 神秘獎勵 (如果該成員喜歡這物品，獎勵將會非常豐厚) 。〔消耗〕】\n\"*發出棕熊的嘶鳴（四足爬行），（張開血盆大口）暗姆暗姆......\"——村中某人吃三文魚時候的神態\n獲得：基本任務 隨機獲得。","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"M8D3Y6","publicCode":"N05","name":"劍玉","description":"【Normal｜日間】【指令：在日間，向任意工作人員出示此卡: 以換取 神秘獎勵 (如果該成員喜歡這物品，獎勵將會非常豐厚) 。〔消耗〕】\n私は大中華清年です\n獲得：基本任務 隨機獲得。","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"P4N9Z2","publicCode":"N06","name":"一張Nvidia 5090顯示卡","description":"【Normal｜日間】【指令：在日間，向任意工作人員出示此卡: 以換取 神秘獎勵 (如果該成員喜歡這物品，獎勵將會非常豐厚) 。〔消耗〕】\n沒錯，它不符合時代背景。當地人只當這是塊會發光的磚頭——唯獨某個神神叨叨的存在，已經找它找瘋了。\n獲得：基本任務 隨機獲得。","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"R2T7V5","publicCode":"N08","name":"一個白色士兵","description":"【Normal｜日間】【指令：在日間，向任意工作人員出示此卡: 以換取 神秘獎勵 (如果該成員喜歡這物品，獎勵將會非常豐厚) 。〔消耗〕】\n一步一格，永不退後。世人皆視我為微不足道的卒子，卻不知在我抵達彼岸的那一刻，連皇后也得敬我三分。\n獲得：基本任務 隨機獲得。","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"F5Q8M2","publicCode":"N10","name":"一份香料","description":"【Normal｜日間】【指令：在日間，向任意工作人員出示此卡: 以換取 神秘獎勵 (如果該成員喜歡這物品，獎勵將會非常豐厚) 。〔消耗〕】\n我要香料！—戒毒所深處傳來咆哮￼￼\n獲得：基本任務 隨機獲得。","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"B3Z6J9","publicCode":"N11","name":"一筒品客薯片","description":"【Normal｜日間】【指令：在日間，向任意工作人員出示此卡: 以換取 神秘獎勵 (如果該成員喜歡這物品，獎勵將會非常豐厚) 。〔消耗〕】\n村落中，有人很喜歡這個東西，會是誰呢?\n獲得：基本任務 隨機獲得。","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"N7W2D4","publicCode":"N12","name":"地遁魔法卷軸","description":"【Normal｜日間】【指令：在日間，在監獄服刑時，向獄卒出示此卡，你立即離開監獄。〔消耗〕】\n「我研究了數十天，終於找到角落鬆散的土質，可以施放這個法術。」——阿梅，◼◼月◼日\n獲得：基本任務 隨機獲得。","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"Y4K9P6","publicCode":"N13","name":"一記悶棍","description":"【Normal｜日間】【指令：指定一名玩家，對方需立即在原地自轉十個圈，方可繼續行動。】\n頓時有了心動的感覺。\n獲得：基本任務 隨機獲得。","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"V8C3R5","publicCode":"N14","name":"身份檢測器","description":"【Normal｜任意階段（中場以外）】【指令：向一名其他玩家出示持卡後，你可以用防偽檢測器查驗對方的身份卡，對方必須向你交出身份牌。〔消耗〕】\n「該死的世界充滿爾虞我詐，騙不了本大爺」——◼◼鬼\n獲得：基本任務 隨機獲得。","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"G2M7T8","publicCode":"N15","name":"無從入手","description":"【Normal｜日間】【指令: 對方需選擇 3 金幣或一張道具卡，然後向你支付。〔消耗〕】\n讓我給你說個笑話吧。\n獲得：基本任務 隨機獲得。","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"D6P4F9","publicCode":"N16","name":"薑餅","description":"【Normal｜任意階段】【指令：向任意工作人員出示此卡: 以換取 一包。】\n一切皆為虛妄，有甚麼能比得上一包真的能吃的餅乾呢?\n獲得：基本任務 隨機獲得。","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"Q9X2B7","publicCode":"N17","name":"強制交易","description":"【Normal｜日間】【指令: 使用者和對方各選擇一張道具卡，進行交換。】\n「這叫等價交換，不許反悔！」——雪原黑市最著名的強買強賣。\n獲得：基本任務 隨機獲得。","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"Z3J8H5","publicCode":"N18","name":"決鬥吧!","description":"【Normal｜日間】【指令：向一名玩家發起猜拳邀請，若你嬴了，可從其手上隨機抽取一張道具卡或獲得 5 金幣】\n用極地山村的規矩，來解決我們之間的矛盾吧！","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"A4W9R3","publicCode":"R01","name":"一大袋金幣","description":"【Rare｜日間】【指令：向任意溫迪哥部隊出示此卡: 以換取 大量 金幣。消耗】","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"U8H2K6","publicCode":"R02","name":"土炮煙霧彈","description":"【Rare｜夜晚】【指令：在夜晚 被溫迪哥部隊襲擊時: 出示此卡，對方會給予你一次逃走的機會。】\n「幼沙100克、黑色炸藥5克、引線1條......準備好後，外圍用報紙包起」——◼◼鬼","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"S3D7M5","publicCode":"R03","name":"敲門磚","description":"【Rare｜日間】【指令: 對方需在10分鐘內 到202報到，否則將會受到懲罰。】\n有這樣敲了又敲，敲了又敲的嗎？","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"C6F2Y9","publicCode":"R04","name":"_ _ 主義","description":"【Rare｜日間 在完成任務時】【指令：在完成任務時 向關主出示此卡: 所有隊伍成員將所有道具卡交給溫迪哥部隊洗混，然後按原有張數重新分配。】\n暴風雪中沒有誰能獨善其身。把物資全交給溫迪哥部隊吧，重新發牌！","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"P9T4G2","publicCode":"R05","name":"All in or Nothing","description":"【Rare｜日間 在完成任務時】【指令：在完成任務時 向關主出示此卡: 本次獲得的金幣翻倍。】\n我全都要.jpg","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"M2N8V7","publicCode":"R06","name":"手銬","description":"【Rare｜日間】【指令: 對方需在接下來 5分鐘內 與使用者共同行動 (任務和投幣 皆共同進行)。】\n數分鐘內，我們便是擁有最強羈絆之人！","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"H5X3Q8","publicCode":"R07","name":"一張毛氈","description":"【Rare｜永久持有】【指令：擁有此卡時，可以乘搭校巴】\n「用毛氈沿着大斜路滑下去是個瘋狂的想法，而我也是個瘋狂的人」——◼◼鬼","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"K9B4Z6","publicCode":"R08","name":"登山俱樂部會員卡","description":"【Rare｜永久持有】【指令：擁有此卡時，可以在夜間走山路捷徑，但不得停留】\n(註：夜間行山請務必遵守守則——切記，夜路莫回頭，本會概不負責。)","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"W7J2R9","publicCode":"R09","name":"「真主不過聖誕！」","description":"【Rare｜日間 在完成任務時】【指令：在完成關卡時，向關主出示此卡：參與該關的所有隊員需盡快前往監獄報到。(包括使用者自己)】\n如果我這樣，再這樣，那你不就炸了嗎？","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"R4C8N5","publicCode":"E01","name":"假卡","description":"【Epic】不適用","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"T2P6D9","publicCode":"E02","name":"No Goal！","description":"【Epic｜日間】【指令：在其他玩家對你使用道具時展示此卡，使其道具無效。】\nVCR ：No Goal！","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"F8K3W4","publicCode":"E03","name":"無盡財寶","description":"【Epic｜日間】【指令：向任意溫迪哥部隊出示此卡: 以換取 超他媽巨量 金幣。】\n在極寒與迷霧交織的盡頭，沉睡著被遺忘的黃金與榮耀。","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"X5M9H2","publicCode":"E04","name":"The Snow Must Fall!","description":"【Epic｜永久持有】【指令：遊戲結束時，你獲得額外+10分】\n某人曰:「帝王攞分。」\n獲得：在202","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"G7Q4V6","publicCode":"E05","name":"如意金箍棒","description":"【Epic｜日間】【指令: 指定一名溫迪哥部隊，對方需前往該據點報到，否則無法進行任務/使用道具。】\n東方神話中的法寶，沒想到可以在這裡看見。","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"N3Y8B5","publicCode":"E06","name":"「和老闆的合照」","description":"【Epic｜店主】【指令：持有此道具的玩家，可以到202室商店出售該道具，換取數量與稀有度相符的金幣】\n跟老闆打好關係，祂就會有人情味。","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"J6D2Z9","publicCode":"E07","name":"發財啦！","description":"【Epic｜日間】【指令：如果此卡是你手上唯一一張卡牌，你可以向任意溫迪哥部隊出示並棄置此卡，立即抽取 2 張道具卡（普通至史詩）。】\n人生太短，出手要更大。","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"V4R7P3","publicCode":"E08","name":"生命之水","description":"【Epic｜日間】【指令：向任意溫迪哥部隊展示並棄置此卡，自行選擇棄掉手上任意數量的道具卡：每燒毀 1 張卡牌，立即獲得 5 金幣或推進 2 格據點進度。】\n這是一杯水，建議搭配打火機飲用。","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"B9M5K2","publicCode":"L01","name":"龍珠1","description":"【Legendary｜永久持有】【指令：遊戲結束時，你獲得額外N分。(N為你持有的龍珠數量)  (每顆龍珠計算一次)】\n遠古冰龍隕落於極北雪原，精魄化作數顆靈珠散落冰封大地，在暴風雪中彼此呼應、微光閃爍。","status":"valid","usedCount":0,"maxUses":99,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"D3H7X8","publicCode":"L02","name":"龍珠2","description":"【Legendary｜永久持有】【指令：遊戲結束時，你獲得額外N分。(N為你持有的龍珠數量)  (每顆龍珠計算一次)】\n遠古冰龍隕落於極北雪原，精魄化作數顆靈珠散落冰封大地，在暴風雪中彼此呼應、微光閃爍。","status":"valid","usedCount":0,"maxUses":99,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"Q2W6T4","publicCode":"L03","name":"龍珠3","description":"【Legendary｜永久持有】【指令：遊戲結束時，你獲得額外N分。(N為你持有的龍珠數量)  (每顆龍珠計算一次)】\n遠古冰龍隕落於極北雪原，精魄化作數顆靈珠散落冰封大地，在暴風雪中彼此呼應、微光閃爍。","status":"valid","usedCount":0,"maxUses":99,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"Z8F3C7","publicCode":"L04","name":"龍珠4","description":"【Legendary｜永久持有】【指令：遊戲結束時，你獲得額外N分。(N為你持有的龍珠數量)  (每顆龍珠計算一次)】\n遠古冰龍隕落於極北雪原，精魄化作數顆靈珠散落冰封大地，在暴風雪中彼此呼應、微光閃爍。","status":"valid","usedCount":0,"maxUses":99,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"Y5N9G2","publicCode":"L05","name":"龍珠5","description":"【Legendary｜永久持有】【指令：遊戲結束時，你獲得額外N分。(N為你持有的龍珠數量)  (每顆龍珠計算一次)】\n遠古冰龍隕落於極北雪原，精魄化作數顆靈珠散落冰封大地，在暴風雪中彼此呼應、微光閃爍。","status":"valid","usedCount":0,"maxUses":99,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"C4V8J6","publicCode":"L06","name":"龍珠6","description":"【Legendary｜永久持有】【指令：遊戲結束時，你獲得額外N分。(N為你持有的龍珠數量)  (每顆龍珠計算一次)】\n遠古冰龍隕落於極北雪原，精魄化作數顆靈珠散落冰封大地，在暴風雪中彼此呼應、微光閃爍。","status":"valid","usedCount":0,"maxUses":99,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"W9P3R5","publicCode":"L07","name":"龍珠7","description":"【Legendary｜永久持有】【指令：遊戲結束時，你獲得額外N分。(N為你持有的龍珠數量)  (每顆龍珠計算一次)】\n遠古冰龍隕落於極北雪原，精魄化作數顆靈珠散落冰封大地，在暴風雪中彼此呼應、微光閃爍。","status":"valid","usedCount":0,"maxUses":99,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"K2T7M8","publicCode":"L08","name":"村莊軼聞","description":"【Legendary｜永久持有】【指令：村莊隱藏軼聞，請登入異空間接續：\n/workspace 輸入id_001】\n進入隱藏入口，獲取魔法村軼聞線索","status":"valid","usedCount":0,"maxUses":99,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"M7Q2X5","publicCode":"L10","name":"紅鼻法寶","description":"【Legendary】【指令：獲得「紅鼻子隊長」的一應能力。詳情參閲附送的規則書。〔不可交易〕〔不可被偷竊〕】","status":"valid","usedCount":0,"maxUses":99,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"P3Z8F4","publicCode":"L11","name":"聖誕之父的手令","description":"【Legendary】【指令：結算據點勝利時最後發動，強制逆轉任意 1 個據點之所屬陣營。】","status":"valid","usedCount":0,"maxUses":99,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"T9G5N2","publicCode":"L12","name":"坎卜斯的殘念","description":"【Legendary】【指令：結算據點勝利時，持有者所屬陣營於所有中立據點一律判作勝出。】","status":"valid","usedCount":0,"maxUses":99,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"F4J6V8","publicCode":"L13","name":"魔法反射鏡","description":"【Legendary】【指令：在其他玩家對你使用道具時展示此卡，使其道具無效，並視為你向對方使用該道具。 消耗】","status":"valid","usedCount":0,"maxUses":1,"lastUsedAt":null,"updatedAtMs":0},
  {"id":"X8R3K7","publicCode":"S01","name":"🐦李！健！昌！之終極無間🐦","description":"【Special】【指令：玩家李健昌 是一名隱藏的捉人者。你被捉到，請前往監獄。\n 別擔心，遊戲最後會為你帶來分數的補償的，但愈少人知道愈好~ (在「我諗諗先」中輸入\"LKC25\" 即可獲得額外分數)】\n向你開 昌!!","status":"valid","usedCount":0,"maxUses":99,"lastUsedAt":null,"updatedAtMs":0},
];
