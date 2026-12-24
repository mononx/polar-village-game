import { PUZZLE_REGISTRY } from '../puzzles/registry';
import { fnv1aHash } from '../lib/prng';

export interface AutoClueReward {
  missionId: string;
  missionTitle: string;
  clueTitle: string;
  clueBody: string;
  clueTag: string;
}

export interface PhysicalPuzzleDef {
  slug: string;
  code: string;
  lookupCode: string;
  stage: 'R1' | 'R2' | 'R3' | 'R4';
  category: '失落村史' | '憶念迴響' | '遁逃構想' | '願力匯聚' | '極地黑匣' | '秘寶密令' | '監獄字謎';
  title: string;
  introText?: string;
  prompt: string;
  answerPlaceholder: string;
  acceptedAnswers: string[];
  durationSec: number;
  hint: string;
  postSolveClue?: string;
  directComplete?: boolean;
  isPlaceholder?: boolean;
  autoClue?: AutoClueReward;
}

export interface PuzzleRouteOverrideLike {
  code?: string;
  lookupCode?: string;
  title?: string;
  requiresTwist?: boolean;
}

/**
 * Physical & field puzzle verification definitions for 《聖誕極地山村》.
 * Synced verbatim from Google Sheets《謎題及線索文字匯總》.
 * Combined with the 5 interactive web puzzles in PUZZLE_REGISTRY, this yields
 * 37 formal missions plus the T000 end-to-end test mission.
 */
export const PHYSICAL_PUZZLES: PhysicalPuzzleDef[] = [
  {
    slug: "t000",
    code: "T000",
    lookupCode: "T000",
    stage: "R1",
    category: "失落村史",
    title: "測試任務（全流程驗證）",
    prompt: "【全流程測試任務】此為系統測試專用題目，無須現場解謎。確認綁定臨時村民證與參加者名稱後點擊下方「完成任務」，系統將自動把測試線索寫入 Firebase 線索庫並跳轉兌獎畫面。",
    answerPlaceholder: "輸入 T000 或 PASS 快速通過",
    acceptedAnswers: ["T000", "PASS", "完成任務"],
    durationSec: 300,
    hint: "點擊下方「完成任務」按鈕或輸入 T000 即可完成全流程測試。",
    directComplete: true,
    autoClue: {
      missionId: "t000",
      missionTitle: "T000・測試任務（全流程驗證）",
      clueTitle: "測試線索：極地雪印認證（T000）",
      clueBody: "【全流程測試完成】你已透過任務 T000 自動解鎖此筆測試線索，並已同步寫入個人 Firebase 線索庫。請向現場 GM 出示任務完成兌獎畫面進行核銷領獎。",
      clueTag: "測試線索",
    },
  },
  {
    slug: "shi-r1-2",
    code: "失 R1.2",
    lookupCode: "S102",
    stage: "R1",
    category: "失落村史",
    title: "密函求援",
    introText: "你們走過村落的中央信箱集羣，在積雪覆蓋的信箱名牌中，你瞥見「血腥老翁」四字，信箱縫隙中，夾住一張邊緣焦損、沾有暗紅血跡的舊信紙。你取出來看，信紙上寫滿了看似毫無意義的英文亂碼，唯獨信封折角留下一行急促的提示——似乎是某人留給同伴的最後訊息。",
    prompt: "LAST CHRISTMAS, SANTA left his fate at the start of this secret letter. Decode the message and find the code.\n\nNLOF HXBYOFULO, OLQFL RLO LUAMOXIT DQ XYO KYVF BMQ AZ FXI ANDDTZ DNT ULQ.\nRDMQTIT, XI XYT YQ FXYO SYNNLKI VBDU RIQTYKD XMQFIBO, OILNIT XYO ULKYH,\nLQT NIVF FXYO HDTI: BIOHMI.",
    answerPlaceholder: "輸入解碼後的英文暗號",
    acceptedAnswers: ["RESCUE"],
    durationSec: 300,
    hint: "【完整明文】\nLAST CHRISTMAS, SANTA WAS AMBUSHED ON HIS GIFT RUN BY THE BLOODY OLD MAN. WOUNDED, HE HID IN THIS VILLAGE FROM WENDIGO HUNTERS, SEALED HIS MAGIC, AND LEFT THIS CODE: RESCUE.\n\n【解題提示順序】\n1. 開頭 Crib：LAST CHRISTMAS, SANTA = NLOF HXBYOFULO, OLQFL（解鎖 A=L, C=H, H=X, I=Y, L=N, M=U, N=Q, R=B, S=O, T=F）\n2. FXI=THE → E=I；RLO=WAS → W=R；DQ=ON/DNT=OLD → O=D, D=T；AZ=BY/ANDDTZ=BLOODY → B=A, Y=Z；BMQ=RUN/LUAMOXIT=AMBUSHED → U=M；ULKYH=MAGIC/KYVF=GIFT → G=K, F=V；SYNNLKI=VILLAGE → V=S\n3. 結尾 HDTI: BIOHMI = CODE: RESCUE\n\n【完整密碼表】\n明文：ABCDEFGHIJKLMNOPQRSTUVWXYZ\n密文：LAHTIVKXYGWNUQDEJBOFMSRCZP",
    postSolveClue: "失落村史・線索卡｜編號：失 R1.2《密函求援》\n\n隨著破譯完成，密函終於顯露全貌：上一個聖誕，聖誕老人在環球派發禮物的途中遭血腥老翁突襲，重傷失蹤並躲藏在村落一角；村莊自此落入血腥老翁之手，老翁派出溫迪哥部隊，四處搜捕聖誕老人的下落。\n為銷聲匿跡，聖誕老人將剩餘的法力悉數封印，並留下暗號「RESCUE」，靜待部下前來營救祂、取走這股力量以對抗血腥老翁。\n\n密函還附著一張焦邊地圖，標記著村內五間「煙囪屋」的位置——標記的樣式與一般建築完全不同！顯然五間屋根本不是一般民居或酒店，而是某種重要設施。那麼，你們睡醒之時，讓你們黃昏找他們辦理入住的五名「屋主」，究竟打甚麼主意呢？夜間温迪哥又為何不會內進呢？\n\n【線索：村長聖誕老人藏身村落某處】\n【線索：五間煙囪屋的屋主可疑】",
  },
  {
    slug: "shi-r2-1",
    code: "失 R2.1",
    lookupCode: "S201",
    stage: "R2",
    category: "失落村史",
    title: "失蹤搜查",
    introText: "你們潛入村落邊緣一間哨站裡，翻出一整疊厚厚的急件檔案，封面全部蓋著鮮紅印章——《行動報告：尋找猩紅鼻》。\n\n翻開一看，原來在溫迪哥部隊隊長「猩紅鼻」失蹤了！\n\n牠的屬下日以繼夜、分秒必爭地展開地毯式搜查，幾乎每隔一段時間就寫下一份新的行動報告。你們一路翻到最底、最後更新的那一頁，卻發現關鍵字句被墨漬與黑框遮去了一大半；但順著報告裡的前後文理，似乎仍能推測出缺失的字母，還原這份最終報告的結論……",
    prompt: "根據圖中規律推斷每行所代表的英文單詞，找出 5 個「■」格對應的字母，再將這 5 個字母重新組合成一個 5 字母英文單詞作為答案。",
    answerPlaceholder: "輸入 5 字母英文指令",
    acceptedAnswers: ["COUNT"],
    durationSec: 300,
    hint: "1. x60 適用於第一行和第二行，以及第二行和第三行之間\n\n【標準解答】\n• 三行分別為時間單位：SECOND（秒）、MINUTE（分）、HOUR（時）\n• 5 個黑格 ■ 對應字母為 C、O、N、T、U，重組即為 COUNT",
    postSolveClue: "失落村史・線索卡｜編號：失 R2.1《失蹤搜查》\n\n五個被塗黑的密碼重新拼湊出最後一道指令——*「清點」*。\n\n隨著字跡補全，這份最新的《行動報告》揭曉驚人的結論：搜尋隊翻遍整座山嶺，始終找不到半點隊長已離開的痕跡，只剩一種可能——「猩紅鼻」根本沒有離開，而是混入了村落的人群之中！\n\n報告最末行用急促的筆跡劃下紅線：*「即刻重新好好清點村落中所有人的數量——若發現比原本『多出了一個人』，那個人，極有可能就是失憶的隊長！」*\n\n讀完這行字，你們忍不住互相打量起來：那位令全村忌憚的隊長，此刻難道就站在我們之中？\n\n**【線索：領隊「猩紅鼻」失憶並混入人群之中，留意「多出來」的人】**",
  },
  {
    slug: "shi-r2-2",
    code: "失 R2.2",
    lookupCode: "S202",
    stage: "R2",
    category: "失落村史",
    title: "蒙塵之戒",
    introText: "你們在山村街巷間遊蕩查探，經過村中心的告示板時，忽然留意到板上方掛著一塊被塵埃與寒霜徹底矇蔽的舊牌匾。\n你們墊起腳尖，伸手把牌匾表面的積灰逐層掃去——木面下漸漸露出十三枚錯落散落的刻字部件，似乎原本刻著一句説話，角落裡還多出了一組意味不明的餘留筆劃。將它們重新拼湊還原，或許就能看清這座村莊最初的秘密……",
    prompt: "將所列 13 個漢字部件組合成一個四字詞語，再將剩餘未用到的部件拼成 1 個中文字作為答案。\n\n將以下部件組合成有意思的詞語後，剩餘的部件可組成一個字，該字就是答案。\n丶 丷 人 十 亠 乂 勹 寸 礻 糹 曲 豆 甫",
    answerPlaceholder: "輸入剩餘部件組成的 1 個中文字",
    acceptedAnswers: ["火"],
    durationSec: 300,
    hint: "1. 先找出構成中大校訓「博文約禮」的四個字所對應之偏旁部首。\n\n【拆解驗算】\n• 博 ＝ 十 ＋ 甫 ＋ 寸\n• 文 ＝ 亠 ＋ 乂\n• 約 ＝ 糹 ＋ 勹 ＋ 丶\n• 禮 ＝ 礻 ＋ 曲 ＋ 豆\n• 剩餘部件：丷 ＋ 人 ＝「火」（對應炎公的火紋印記）",
    postSolveClue: "失落村史・線索卡｜編號：失 R2.2《蒙塵之戒》\n\n塵埃落定，牌匾上竟浮現出四個工整溫厚的金字，旁邊附着一枚火紋金章。你不禁愣住：這座染血山村，為何會在公告板上釘上勸人守禮的格言？\n\n一股古怪的念頭忽然在腦海中翻湧——難道他們本就是同...？再細想下去，你頓時頭痛欲裂，只得甩甩頭強行壓下疑問。\n\n取下牌匾細看，用手觸碰火紋的瞬間，腦中響起一股慈祥、耳熟的聲音：*「我最後的力量藏在一份手令內。這道手令足以扭轉其中一道封印，決定成敗。找到我，我會給予你手令。」*\n\n冷靜下來，你心裡只剩下一個念頭：不論祂究竟是誰，先找出祂、奪得那道力量，才是勝出的關鍵。\n\n{{green|【解答：火紋是誰的？】}}",
  },
  {
    slug: "shi-r3-1",
    code: "失 R3.1",
    lookupCode: "S301",
    stage: "R3",
    category: "失落村史",
    title: "數迷大陣",
    introText: "記憶甦醒後，你們終於明白那些令人聞風喪膽的「溫迪哥」，原來一直是守護山村的「馴鹿護衛隊」——而他們苦苦搜尋、卻早已失憶混入人群的，正是護衛隊的領隊。\n你們在村口哨所的石牆上，發現一幅由紅白雙色數字排成的密陣，旁邊留著一段古奧的口訣。據說唯有依口訣刪去無關的數字、讓正確的格子獨留原處，才能浮現出失蹤隊長的真實代號……",
    prompt: "根據文字條件判斷方陣中應刪去及保留的數字，將保留下來的紅色數字所拼出的英文單詞連同其顏色名稱，組成兩個英文單詞作為答案。\n\n孤立難分者皆屏除，唯聚而可析者，始得獨留；此輩非止元一與自身可分，別有他數能除也。",
    answerPlaceholder: "輸入顏色＋英文字母代號",
    acceptedAnswers: ["RED NOSE", "REDNOSE"],
    durationSec: 300,
    hint: "紅色字組成英文單詞NOSE，紅色的NOSE，答案為NOSE",
    postSolveClue: "失落村史・線索卡｜編號：失 R3.1《數迷大陣》\n\n將所有煙幕刪去之後，盤面上殘留的紅色數字赫然拼出了一個英文單字，就是隊長的真實代號。\n\n你們猛然想起早前的行動報告——「隊長失憶、混跡於人群之中」。利用這個名諱，或許能喚醒他的記憶，使得隊長成為左右整個戰局的關鍵人物。\n\n【解答：隊長的真實代號是甚麼？】",
  },
  {
    slug: "shi-r3-2",
    code: "失 R3.2",
    lookupCode: "S302",
    stage: "R3",
    category: "失落村史",
    title: "軍中暗號",
    introText: "你前往村長辦公室搜查，只見枱面死死釘着一個夾萬，夾萬並非用密碼鎖或鎖頭鎖著，而是有一道火柴謎題。那些火柴應是被施加了魔法，不能被拿開太遠，也不能被截斷。夾萬壓着一張紙條寫：「以馴鹿護衞軍密碼加密」。",
    prompt: "觀察圖中由火柴組成的數字「508」，只移動其中 2 支火柴（不可截斷、增減或倒轉），拼出數值最大的數字作為答案。",
    answerPlaceholder: "輸入最大 5 位數字",
    acceptedAnswers: ["51181"],
    durationSec: 300,
    hint: "1. 別只局限於在原本 3 位數裡改大數字——試試用移動的 2 支火柴「增加位數」！\n2. 把中間數字「0」最上方與最下方的 2 支橫放火柴抽走（原本的「0」會變成「11」），再把這 2 支火柴直放拼到最右邊組成一個新的「1」，即可由 3 位數變成最大 5 位數：51181。",
    postSolveClue: "失落村史・線索卡｜編號：失 R3.2《軍中暗號》\n\n拆解開密碼鎖之後，你從夾萬取出了一張圖畫，上面是聖誕老人面朝讀者，和藹温柔的笑容。你靜心觀察，漸漸地，某些線條聚合，向你傳遞了祂的真身......\n\n「竟然是他！」\n\n你知道，配合這張馴鹿軍暗號，一定能夠取信於祂，但得到手令後要怎樣使用，就要視乎你是怎樣的人了，但無論如何，總不能拿去賣了吧。\n\n【解答：他是誰？】",
  },
  {
    slug: "shi-r4-2",
    code: "失 R4.2",
    lookupCode: "S402",
    stage: "R4",
    category: "失落村史",
    title: "雪夜審問錄",
    introText: "你在煙囪屋的灰燼夾層裡翻出一份泛黃的舊筆錄，封皮寫著去年聖誕前夕那場「冰湖異變」後的緊急審訊紀錄。紙頁邊角被寒氣結出一層不融的白霜，最上方潦草寫著審訊官的警告：「大冰湖底的聖誕惡魔曾將低語滲入村中——被祂蠱惑的人不會發瘋，只會把每一句話都徹底顛倒。」",
    prompt: "編號 1 至 6 號各說了一句話，每人必定只說真話或只說假話。找出所有說假話者的編號，由小至大排列組成多位數作為答案。\n\n1 號：「奇數號之中，恰有 2 人說謊。」\n\n2 號：「4 號與 6 號一真一假。」\n\n3 號：「說真話的總人數是偶數。」\n\n4 號：「說謊的總人數是奇數。」\n\n5 號：「說真話的總人數是 4 人。」\n\n6 號：「3 號說假話。」",
    answerPlaceholder: "輸入說假話者編號（由小至大）",
    acceptedAnswers: ["235"],
    durationSec: 300,
    hint: "由 3 號與 6 號矛盾（必一真一假）切入，再結合 4 號與奇數號說謊人數推導：說假話者為 2、3、5 號，答案 235。",
    postSolveClue: "失落村史・線索卡｜編號：失 R4.2《雪夜審問錄》\n\n回答出答案後，筆錄背面浮現審訊官最後補記的血字：「……原來『溫迪哥』的扭曲幻象並非天生如此。去年聖誕惡魔襲村後被鎮壓於大冰湖底，但封印邊緣仍不斷滲出惡魔的怨念與低語。連你們眼中這座血腥破敗的山村，恐怕也是被祂污染後的假象……」\n\n【解答：大冰湖底封印着誰？】",
  },
  {
    slug: "tao-r2-1",
    code: "逃 R2.1",
    lookupCode: "T201",
    stage: "R2",
    category: "遁逃構想",
    title: "清理積雪",
    introText: "村口的主幹道有大量積雪囤積。\n\n逃走需要空間助跑，必須清理積雪。唯一方法是利用一部老舊剷雪車，但它年事已高，耗油且漏油，必須不斷沿途補給。\n\n你們設法拿到了剷雪車，但引擎老舊，不知道要如何規劃路線？",
    prompt: "由 1 號起點出發抵達 7 號終點，每到達一個站點可按其最大跨度直接跳往前方任一站點（中途不停靠）。找出停靠站點數最少的路線，將依序停靠的編號（含 1 與 7）組成 4 位數作為答案。\n\n【主幹道補給站分佈】\n補給站沿道路排成一條直線：[1號起點] ➔ [2號] ➔ [3號] ➔ [4號] ➔ [5號] ➔ [6號] ➔ [7號出口]\n（括號內的數字代表在該站加滿油後，剷雪車最多能連續向前推進的站點數）\n\n• 1 號站（起點）： 最多向前推進 2 站（可抵達 2 號或 3 號站）\n• 2 號站： 最多向前推進 3 站\n• 3 號站： 最多向前推進 1 站\n• 4 號站： 最多向前推進 2 站\n• 5 號站： 最多向前推進 2 站\n• 6 號站： 最多向前推進 1 站\n• 7 號站（出口）： 抵達村外主幹道，任務完成！\n\n【操作與規則】\n1. 剷雪車從 1 號站出發，每抵達一個補給站加油後，可選擇在該站的最大推進範圍內，直接開往前方任一補給站（中途經過的站點不停靠）。\n2. 為避免引擎過熱報廢，你們必須找出「停靠站點數量最少」的推進路線，從 1 號站一路剷雪抵達 7 號站。\n\n【系統輸入任務】\n請將你們停靠過的所有補給站編號（包含起點 1 與終點 7），依序輸入車載導航終端機（4 位數密碼）：\n• 密碼輸入： [ _ ][ _ ][ _ ][ _ ]",
    answerPlaceholder: "輸入 4 位停靠站點編號",
    acceptedAnswers: ["1257"],
    durationSec: 300,
    hint: "1. 「建議從 7 號出口 往回推算：哪些站點能一步直達 7 號？再看看哪個站點能一步跨到那裡。」",
    postSolveClue: "遁逃構想・線索卡｜編號：逃 R2.1《清理積雪》\n\n引擎發出轟鳴，剷雪車成功啟動！你們沿著這條精心計算的路線順暢穿梭於各個補給點之間，將大門附近的積雪鏟光光。眼見面前通往村外的康莊大道，你腦海中逐漸凝聚了一條路線……\n\n剷雪車駛過村內五間煙囪屋時，你們驚覺屋頂煙囪雖冒著青煙，屋簷積雪卻紋絲不動，雪層底下反倒隱約透出陣法般的淡藍微光——這五間屋子絕非取暖之所。轉角雪地上，還留著一串輕快得不像常人的淺腳印，直直掠上屋簷，只餘一根暗紅細羽隨風飄落。\n\n**【線索：煙囪屋地底似乎藏著魔法陣】**",
  },
  {
    slug: "tao-r2-2",
    code: "逃 R2.2",
    lookupCode: "T202",
    stage: "R2",
    category: "遁逃構想",
    title: "風雪間隙",
    introText: "即使集齊所有逃生工具，要衝出山村仍有個大難題——山谷周圍長年被一陣接一陣的暴風雪封鎖。盲目硬闖，只會葬身雪暴。\n\n你們在村落觀天站翻出一本舊的《天文筆記》，原來以前曾有人試過記錄這股暴風雪的規律：每陣暴風雪都會以固定速度、每隔一段固定時間籠罩山谷。\n\n筆記記下了一次實測：兩名記錄員同時從村口出發，順著風向沿山道往山谷外前進，想試探暴風雪多久才會吹來一陣。只要根據兩人的紀錄算出真正的「風雪間隔」，日後就能看準兩陣暴風雪之間的平靜空檔，一口氣衝出山村！",
    prompt: "已知後方移動目標以固定速度及固定間隔連續出發，根據甲、乙二人順向移動時的相遇間隔，計算原地靜止不動時每隔多少分鐘會遇上一次目標，直接作答該數字。\n\n【探路實測紀錄】\n• 暴風雪每陣速度相同，每隔固定時間從村口吹向山谷。\n• 甲（徒步慢走）沿山道順風前行，發現每隔 18 分鐘，就有一陣暴風雪從身後追上並吹過他。\n• 乙（踩雪板滑行）沿同一山道順風前行，速度剛好是甲的 3 倍，發現每隔 30 分鐘，才有一陣暴風雪從身後追上並吹過他。\n• （兩人各自保持等速前進，且暴風雪比兩人都快。）\n\n【任務目標】\n請問這股暴風雪實際上是每隔幾分鐘吹出一陣？",
    answerPlaceholder: "輸入分鐘數字",
    acceptedAnswers: ["15", "15分鐘"],
    durationSec: 300,
    hint: "1. 可以試著看「同一段時間內」（例如 90 分鐘），甲和乙分別會被幾陣暴風雪追上？\n2. 90 分鐘內，甲（1 倍速）遇上 5 陣，乙（3 倍速）遇上 3 陣——速度差 2 份就少遇 2 陣，那「完全不動（0 倍速）」在 90 分鐘內會遇上幾陣呢？\n\n【標準解答】\n• 解法一（代數）：設風速 a、甲速 b、乙速 3b，間隔 T = 18 - 18b/a = 30 - 90b/a ⇒ 72b/a = 12 ⇒ b/a = 1/6 ⇒ T = 18 - 3 = 15 分鐘。\n• 解法二（90 分鐘直覺）：甲遇 5 陣、乙遇 3 陣，每加 1 份速度少遇 1 陣；原地不動（0 速）遇 5 + 1 = 6 陣 ⇒ 90 ÷ 6 = 15 分鐘。",
    postSolveClue: "遁逃構想・線索卡｜編號：逃 R2.2《風雪間隙》\n\n原來這股看似無休無止的暴風雪，其實每隔 15 分鐘才會吹襲一次！換言之，每一陣狂風過後都有一段短暫而寶貴的平靜空檔。只要算準這個時間差、再配齊逃生工具，你們就真的有機會穿過山道，離開這座極地山村。\n\n天文筆記末頁還寫著一行駭人推論：這股每 15 分鐘一陣的暴風雪根本不是自然天象，而是每逢村內法陣出現法力功率不穩時，便會從冰湖底噴湧而出。\n\n【線索：村內封印着甚麼東西？】",
  },
  {
    slug: "tao-r3-1",
    code: "逃 R3.1",
    lookupCode: "T301",
    stage: "R3",
    category: "遁逃構想",
    title: "斷電越獄",
    introText: "飄浮的魔法電網包圍着村莊上方，只要電網未關閉，絕對無法衝過。\n\n你們前往村莊發電站嘗試關掉電網。在配電箱夾層裡，有一本沾滿烏黑炭灰指印的舊筆記——《斷電秘訣》。\n\n翻開一看，原來一年前曾有人成功切斷高壓電網，當時門鎖由 5 組不同顏色的供電裝置互相牽制，只要剪錯順序便會觸發警報。為了讓後來者也能循線找出逃生線索，她留下了當年的斷電紀錄。試著還原她唯一的「安全剪線順序」……",
    prompt: "根據 4 條先後及優先規則，推斷 5 個項目的唯一合法處理順序，再將排在最後 3 個項目的括號數值相加，作答所得的 3 位數。\n\n【破壞電網紀錄】\n依序剪斷以下 5 組供電裝置（括號為頻率讀數）：\n• 【紅燈】西翼配電箱（50）\n• 【藍燈】中央監視塔（120）\n• 【黃燈】地牢備用電源（90）\n• 【綠燈】鐵閘總掣（80）\n• 【紫燈】反省室大門鎖（130）\n\n拆除規矩：\n1. 剪【藍燈】前，必須先剪【紅燈】。\n2. 剪【綠燈】前，必須先剪【黃燈】。\n3. 剪【紫燈】前，必須先剪【藍燈】與【綠燈】。\n4. 優先規矩：同時有多組可安全剪斷時，必須優先剪頻率讀數較細的一組。\n\n【逃生任務】\n推演出唯一安全的剪線順序，將最後 3 組裝置的頻率相加，即為電網關機密鑰：\n• 順序：[  ] ➔ [  ] ➔ [  ] ➔ [  ] ➔ [  ]\n• 代碼（最後 3 格相加）：[     ]",
    answerPlaceholder: "輸入 3 位數頻率總和",
    acceptedAnswers: ["330"],
    durationSec: 300,
    hint: "1. 優先剪頻率讀數較細的一組\n2. [      ] [      ] [ 綠燈 ] [      ] [      ]\n\n【標準解答】\n安全剪線順序：紅燈(50) ➔ 黃燈(90) ➔ 綠燈(80) ➔ 藍燈(120) ➔ 紫燈(130)\n最後 3 組相加：80 + 120 + 130 = 330",
    postSolveClue: "遁逃構想・線索卡｜編號：逃 R3.1《斷電越獄》\n\n推理完剪電線的順序之後，你們順利關上了電網。筆記最後一頁，寫著一行字跡潦草的留言：\n「一年前，我就是這樣關上電網，逃出極地山村。我知道之後一定還有人想離開，所以我留下了很多暗號，其中一個就留在了你們隨身攜帶的物品上。若想知道怎麼看懂我的秘密，先想想——這座山村裡，大家都怎麼稱呼我？」\n\n{{green|【解答：山村中首個逃脱者的名號是甚麼？（答案三個字）】}}",
  },
  {
    slug: "tao-r3-2",
    code: "逃 R3.2",
    lookupCode: "T302",
    stage: "R3",
    category: "遁逃構想",
    title: "雪域踏痕",
    introText: "要逃生，眼下仍有一個棘手難題：起飛需要足夠距離助跑，但四處皆是溫迪哥巡邏和防盜結界魔法，要如何避開這些障礙？\n\n就在你們一籌莫展之際，你們從驛站夾層中翻出一張滿佈煤灰的路線圖——竟然有條的秘密潛行路徑。試著依圖還原這條唯一合法路線，或許能解決難題……",
    prompt: "於方格圖中只可上下左右移動（不可斜走），由起點 S 出發至終點 E，繞開「#」格並恰好經過其餘每格各一次。將 S 記為第 1 步、E 記為第 22 步，依序讀出第 5、11、16、20 步所在格的字母，組成 4 字母英文單詞作為答案。",
    answerPlaceholder: "輸入 4 字母通關密碼",
    acceptedAnswers: ["COAL"],
    durationSec: 300,
    hint: "沿唯一合法潛行路線由 S 至 E，依序讀出第 5、11、16、20 步所在格的字母，拼出 4 字母英文單字：COAL。",
    postSolveClue: "遁逃構想・線索卡｜編號：逃 R3.2《踏雪無痕》\n\n絞盡腦汁運算後，你們終於找出溫迪哥們巡查的盲區。後來發現，這張路線圖背面散落著點點抹不去的焦痕，邊角留有一行幾乎被風雪吹淡的字跡：「別走大路，也別回頭。我已把最後的逃生提示藏在你們隨身攜帶之物裡——若想知道我當年怎麼逃出去，先記起他們都怎麼叫我吧。」\n原來真的曾有人成功逃出過極地山村！循著她留下的路線，你們更確信只要補齊餘下條件，必能殺出一條生路。\n\n{{green|【解答：山村中首個逃脱者的名號是甚麼？（答案三個字）】}}",
  },
  {
    slug: "tao-r4-1",
    code: "逃 R4.1",
    lookupCode: "T401",
    stage: "R4",
    category: "遁逃構想",
    title: "棋盤之外",
    introText: "逃生雪橇的其中一塊拼圖，就藏在工作檯旁一具沉重的木製國際象棋箱上。筆記寫明，棋盤上其中一隻棋子本身便是雪橇的引擎點火匙，但盤底設有魔法機關——唯有將整副棋局的所有棋子全數擺回正確位置，藏著鎖匙的那一格才會亮起光芒，鬆開鎖扣讓你們取走。",
    prompt: "【玩法】\n1. 局面 A 對應著聖誕密語 A：\n   2br3k/1p4p1/r7/p5N1/5R2/3B4/n1P2PPP/4R1K1\n2. 破解聖誕密語與局面之間的邏輯關係。\n3. 找出與實體題紙「局面 B」對應的聖誕密語（FEN 記譜法）。\n\n【備注】\n• P=Pawn, N=Knight, B=Bishop, R=Rook, Q=Queen, K=King\n• 聖誕密語其實是對應局面的 FEN 記譜法，用以描述當前局面棋子的擺放位置。",
    answerPlaceholder: "輸入局面 B 的 FEN 聖誕密語",
    acceptedAnswers: ["r1br2k1/ppq2ppp/5n2/6N1/1Q6/3B4/P1P2PPP/1R3RK1"],
    durationSec: 300,
    hint: "提示方向：\n1. 大小寫的分別是？（大寫為白方、小寫為黑方）\n2. “ / ” 分開了幾個部分？（由第 8 橫列到第 1 橫列、由左到右）\n3. 連續空格用數字 1–8 表示。",
    postSolveClue: "遁逃構想・線索卡｜編號：逃 R4.1《棋盤之外》\n\n隨著最後一隻棋子穩穩落定，盤底的魔法機關應聲啟動——其中一格驟然泛起溫熱微光，鎖扣「咔噠」一聲彈開。你們拿起那隻明顯沉重幾分的棋子，這才發現它本身正是雪橇引擎的啟動鑰匙！緊握著這枚得來不易的部件，你們終於能點燃雪橇引擎，離衝出極地山村只差一步之遙。",
  },
  {
    slug: "tao-r4-2",
    code: "逃 R4.2",
    lookupCode: "T402",
    stage: "R4",
    category: "遁逃構想",
    title: "雪橇點火表",
    introText: "雪橇引擎點火有個風險——燃料非常暴躁，一旦火候控制不好，隨時會把整架雪橇燒穿。\n\n為了日後能夠安全起飛，你們在舊車房翻出一張維修師留下的《雪橇點火紀錄》。原來點火時要先扭動開關度數（X），爐內的火候（Y）會跟著改變，最後轉化成雪橇動力（Z）。\n\n紀錄表上有兩格被厚霜遮住了。請從其餘 5 組紀錄找出數字的變化規律，補回失落的兩個數字，就能掌握安全點火的方法！",
    prompt: "從已提供的 5 組 (X, Y, Z) 數據中找出 X→Y 與 Y→Z 的固定運算規律（X 必為整數，可為負數），求出表中 ① 與 ② 的數值，並答出其總和。\n\n【雪橇點火紀錄表】\n開關度數 (X)：-1 ｜ 0 ｜ 2 ｜ 3 ｜ 5 ｜ -3 ｜ ②\n爐內火候 (Y)：-7 ｜ -4 ｜ 2 ｜ 5 ｜ 11 ｜ (結霜) ｜ (結霜)\n雪橇動力 (Z)：47 ｜ 14 ｜ 2 ｜ 23 ｜ 119 ｜ ① ｜ 98",
    answerPlaceholder: "輸入 ①＋② 合計數字",
    acceptedAnswers: ["165"],
    durationSec: 300,
    hint: "1. 分兩步看就容易得多——先看 X 怎麼變成 Y（乘幾倍、再加減多少），再看 Y 自己乘自己（平方）後跟 Z 差多少。\n2. 倒推 Z = 98 時，別忘了 +10 和 -10 的平方都是 100，試試哪一個才能讓開關 X 剛好是整數！\n\n【標準解答】\n• 第一步：Y = 3X - 4；第二步：Z = Y² - 2\n• ①：X = -3 → Y = -13 → Z = (-13)² - 2 = 167\n• ②：Z = 98 → Y = ±10；僅 Y = -10 得整數 X = -2（Y = +10 得 14/3，不合）\n• 通關密碼：① + ② = 167 + (-2) = 165",
    postSolveClue: "遁逃構想・線索卡｜編號：逃 R4.2《雪橇點火表》\n\n算出點火規律後，你們把安全度數牢牢記了下來——只要控制好開關讀數，就能穩穩駕馭暴躁的火精靈燃料。眼看逃生所需的條件一件件湊齊，你們離衝出這座雪村又近了一步。",
  },
  {
    slug: "yi-r1-1",
    code: "憶 R1.1",
    lookupCode: "Y101",
    stage: "R1",
    category: "憶念迴響",
    title: "雙面帳單",
    introText: "一道紅影倏然閃過轉角，你們急步追過去，巷尾卻只剩下一座空無一人的舊電話亭。電話下方的小鐵桌上，正用電話壓著一片沾霜的羽毛與一張皺巴巴的紙條，上頭草草寫著一行未竟的警告：「安全屋只是 ####」——細看這張紙的玄機，或許就能讀懂那個紅影刻意留下的提醒。",
    prompt: "觀察圖中的單據與數字，嘗試轉換閱讀視角，找出其中顯示的 4 字母英文單詞作為答案。",
    answerPlaceholder: "輸入 4 字母英文密碼",
    acceptedAnswers: ["LIES"],
    durationSec: 300,
    hint: "對照實體題紙電話亭顯示屏幕上的雙面帳單提示，解出 4 字母英文單字。",
    postSolveClue: "憶念迴響・線索卡｜編號：憶 R1.1《雙面帳單》\n\n四個字母拼出「謊言」——這張帳單以如此隱晦的形式控訴某種假象，你翻到背面，只見數行細字寫着：「煙囱屋是謊言，拍賣入住是謊言，屋主也是謊言......繼續投入薑餅幣會令枷鎖鬆脱！」\n\n紙條彷彿是某位路過者刻意留在此處、提醒你們別信屋主的無聲記號。\n\n【線索：薑餅幣會解開某種枷鎖】",
  },
  {
    slug: "yi-r1-2",
    code: "憶 R1.2",
    lookupCode: "Y102",
    stage: "R1",
    category: "憶念迴響",
    title: "夢裏桃源",
    introText: "你們推門走進積滿灰塵的村中舊書店，書架上一本泛黃的舊童書莫名勾起一陣熟悉的悸動——腦海裡隱約閃過坐在森嚴卻溫暖的課室裡、受人管教，聽老爺唸故事書的模糊時光。翻開書頁，夾縫中滑出一張抬頭字跡已遭抹去的《■■院練習題》，上頭正列著幾道待拼湊的殘缺詞彙，彷彿引導你們想起此處原本的模樣。",
    prompt: "將下方 16 個詞語分成 4 組（每組 4 個），找出每組的共通點，再將其組合成一句四字成語作為答案。\n\n生             宗元     礁           治\n信片        瘡          旦           州\n度陳倉    蝦         葉刀       甲\n下惠        旗          珠           號",
    answerPlaceholder: "輸入組合後的四字成語",
    acceptedAnswers: ["柳暗花明"],
    durationSec: 300,
    hint: "將 16 個詞語按共通首字分為四組：柳（宗元/下惠/葉刀/州）、暗（度陳倉/礁/瘡/號）、花（甲/旦/旗/生）、明（信片/治/蝦/珠），組成成語「柳暗花明」。",
    postSolveClue: "憶念迴響・線索卡｜編號：憶 R1.2《夢裏桃源》\n\n「柳暗花明」四字落筆，舊書頁間散出一陣淡淡的松木與爐火暖香。你們恍惚想起那個囉嗦又嚴厲的孤兒院老院長，唯獨總有一個脾氣火爆，滿手黑灰的學姐成日跟老爺吵架，說「再溫暖的也是牢籠」。\n\n奇怪的是，記憶如此温暖，為何山村此刻只餘下「血腥老翁」的恐怖統治？\n\n**【線索：你們與老院長、以及學姐似乎早已相識】**",
  },
  {
    slug: "yi-r2-1",
    code: "憶 R2.1",
    lookupCode: "Y201",
    stage: "R2",
    category: "憶念迴響",
    title: "荒廢大院",
    introText: "你們路過一棟眼熟的孤兒院，心底裏突然浮現一股鄉愁。你們似乎在這裏居住了很久、很久、很久。於是你們決定走近看看，只見門口貼着一張字跡斑駁歪斜的告示，墨水散發一股焦臭味，你聞着越發覺得暈眩，隱約中看見標題寫着......",
    prompt: "細看實體題紙上《極地感化院》泛黃告示的扭曲墨跡，辨認並輸入其中隱藏的四字真相。",
    answerPlaceholder: "輸入告示中的四字標題",
    acceptedAnswers: ["囚禁惡童"],
    durationSec: 300,
    hint: "留意泛黃羊皮紙告示上被扭曲墨水遮蓋的關鍵四個字。",
    postSolveClue: "憶念迴響・線索卡｜編號：憶 R2.1《荒廢大院》\n\n你仔細觀察，總算看清楚這張告示——泛黃的羊皮紙上赫然印著你們的名字，寫著：「囚禁惡童」。為何一間孤兒院，會將「修養孤兒」稱之為「囚禁惡童」？你急切尋找署名，確認作者，只見右下角印滿了黑漆漆的焦痕，下方字跡潦草地寫着——「火某人」。\n\n你們進入孤兒院內，找到一本記著異事的名冊：那位平素最忠於老院長，大鼻子被凍得紅通通的訓導主任，最後一次出現，就是五個「煙囱屋主」來到山村之時，後來主任就下落不明了。\n\n【線索：署名「火某人」】\n{{green|【解答：訓導主任是誰？】}}",
  },
  {
    slug: "yuan-r3-1",
    code: "願 R3.1",
    lookupCode: "W301",
    stage: "R3",
    category: "願力匯聚",
    title: "五陣願力簿",
    introText: "煙囪屋褪去偽裝後，地上露出五枚刻有願力數值的符號。解出各符號代表的正整數後，依「▲ ● ■ ★ ◆」順序破譯隱藏的五字密語。",
    prompt: "▲ + ● = 9\n● + ★ = 14\n▲ + ★ + ◆ = 25\n■ + ▲ = ● + ★ + ◆\n2 × ● + ◆ = ■",
    answerPlaceholder: "輸入 5 字母英文密碼",
    acceptedAnswers: ["DEVIL"],
    durationSec: 300,
    hint: "依序解出五個符號代表的正整數（▲=4、●=5、■=22、★=9、◆=12），再以 A=1 … Z=26 轉為英文字母。",
    postSolveClue: "願力匯聚・線索卡｜編號：願 R3.1《五陣願力簿》\n\n「DEVIL」五字浮現的一刻，真相再無懸念：前兩晚主導拍賣的屋主根本不是什麼村長，而是 5 名惡魔特務——牠們藉著黃昏拍賣抽取薑餅幣願力，意圖撕開冰湖封印。\n\n簿冊末頁的備忘更揭露了這批特務最忌憚的對象——曾識破牠們偽裝的馴鹿領隊。",
  },
  {
    slug: "yuan-r3-2",
    code: "願 R3.2",
    lookupCode: "W302",
    stage: "R3",
    category: "願力匯聚",
    title: "極夜凶鈴",
    introText: "寒風呼嘯，你們在村落某個房間內聽到突兀而不詳的鈴聲。推開生鏽的折疊門，你只聽到擴音器傳來一陣陣沙沙的忙音。\n機器下方壓着一張邊緣沾滿暗紅血跡、字跡凌亂的紙條——顯然是上一批試圖逃離這座詭異村落的「先行者」，在負傷倉皇間留下的最後線索。\n紙條上沒有寫下求救號碼，只有幾行被血漬暈開的數字序列，彷彿在拚命提醒後來者某件致命的事……",
    prompt: "1 - 4 - 7 / 2 - 4 - 8\n1 - 4 - 7 / 1 - 2 - 3 - 5 - 9\n1 - 4 - 7 / 1 - 2 - 5 - 8 / 4 - 5\n1 - 4 - 7 / 1 - 5 - 3 - 6 - 9\n5 - 8 - 0 / 5 - 6 - 9 - 8\n1 - 4 - 7 - 8 - 9 - 6 - 3\n3 - 2 - 1 - 4 - 5 - 6 - 9 - 8 - 7",
    answerPlaceholder: "輸入 7 字母英文名字",
    acceptedAnswers: ["Krampus", "坎卜斯"],
    durationSec: 300,
    hint: "在電話九宮格（1-9 及 0）上依序用手指描繪 7 行數字序列的筆劃軌跡，拼出 7 個英文字母（Krampus）。",
    postSolveClue: "願力匯聚・線索卡｜編號：願 R3.2《極夜凶鈴》\n\n惡魔低語使人神智昏暈，但得到祂的青睞，或許你就會成為山村現時最橫行無忌的人。",
  },
  {
    slug: "yuan-r4-1",
    code: "願 R4.1",
    lookupCode: "W401",
    stage: "R4",
    category: "願力匯聚",
    title: "遙遠呼喚",
    introText: "腳下積雪忽然傳來一陣低沉震動，彷如自極地深處傳來的遙遠呼喚，直直叩擊著你們的耳膜。一瞬間，你們的思維彷彿脫離軀殼、不斷膨脹飛昇，穿過無垠寒夜望見虛空深處——一頭被沉重鎖鏈死死纏縛的羊角巨魔正低聲嘶吼，周遭泛起層層玄奧光環。循著這股遠方呼喚破解眼前幻象，或許就能截獲當中湧動的龐大願力。",
    prompt: "觀察實體題紙上的圖像線索，破解遠方傳來的呼喚，輸入對應的 2 字中文名稱作為答案。",
    answerPlaceholder: "輸入 2 字中文答案",
    acceptedAnswers: ["火星"],
    durationSec: 300,
    hint: "留意題紙中羊角巨魔周圍鎖鏈與星體光環線索，對應太陽系行星名稱（2 字：火星）。",
    postSolveClue: "願力匯聚・線索卡｜編號：願 R4.1《遙遠呼喚》\n\n幻象散去前，你們終於看清纏死在羊角巨魔身上的並非普通鐵鏈——每一節鎖扣都灼燒著一枚溫熱的「火紋金章」。\n\n原來去年聖誕，正是那位看似平凡的老人散盡一身法力，硬生生將惡魔坎卜斯鎮壓於大冰湖底，自己才落得法力盡失、只能隱姓埋名避過追捕的下場。",
  },
  {
    slug: "yuan-r4-2",
    code: "願 R4.2",
    lookupCode: "W402",
    stage: "R4",
    category: "願力匯聚",
    title: "抽絲剝繭",
    introText: "窗外狂風怒號，捲起漫天暴風雪狠狠拍打著木窗。聽著這陣熟悉的呼嘯聲，一股強烈的既視感猛然湧上心頭——在來到這片極寒雪地之前，你們似乎也曾見識過另一場同樣鋪天蓋地、令人屏息的猛烈風暴。四個零碎的畫面隨即在腦海閃過，只要抽絲剝繭，就能喚起那股記憶深處的風暴之名。",
    prompt: "觀察四張圖片，找出它們共同指向的同一事物( 2 字)。\n\n這四張照片均指向同一事物。此物是？\n1. 獅子山\n2. 馬鞍山\n3. 山竹\n4. 快速奔跑的插圖 (樺加沙)",
    answerPlaceholder: "輸入四圖共通的事物名稱",
    acceptedAnswers: ["颱風", "風球", "TYPHOON"],
    durationSec: 300,
    hint: "留意獅子山、馬鞍山、山竹與樺加沙四組名詞的共通屬性（香港熱帶氣旋／颱風命名）。",
    postSolveClue: "願力匯聚・線索卡｜編號：願 R4.2《抽絲剝繭》\n\n「颱風」二字喚醒了被寒風冰封的真實記憶——那並非什麼魔窟刑罰，而是幾年前一場十號風球肆虐之夜，老院長撐著破傘死死頂住孤兒院大門，把整群頑皮搗蛋的孩子護在身後。\n\n原來是湖底惡魔的怨念將那場風暴扭曲成今日的極地雪災，亦將你們腦海裡最溫暖的老翁，染成了可怖的「血腥老翁」。",
  },
  {
    slug: "blk-01",
    code: "極 1",
    lookupCode: "BLK01",
    stage: "R1",
    category: "極地黑匣",
    title: "古碑謎影",
    introText: "風雪拍臉，你們在村落高處石壁旁發現厚霜半掩的黑色大理石碑。\n抹去冰霜後，一些字刻浮現——這塊紀念碑寫着幾十年前的建村初衷，落款「督憲兼本校監督」等字樣；中央並排四個醒目金字，儼然一所學校的樣子。\n盯着看，你們背脊發涼、莫名心虛不安，就像石碑本來就是為你們立的。邊緣還用利器刻了數字暗號——解開它，也許就能想起淪落至此的真正原因……",
    prompt: "【實境地點：Ulib】\n\n實地尋找刻有「督憲兼本校監督」的黑色石碑，確認圖中被遮擋的「？」字。依該字標準筆順將筆劃由 1 至 16 編號，按算式抽出對應筆劃拼出兩個中文字（①②），作答該 2 字詞語。\n\n任務目標： 尋找刻有「督憲兼本校監督」的黑色紀念碑，破譯碑文暗藏的二字詞語。\n[圖片：石牌，用色塊遮擋中央「百年樹人」四字，並在左起第二個字處(「樹」字)標着？]\n\n謎題：\n\n1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16  ➔  【？】\n\n8 9 10 , 1 3 4    ➔  ①\n8 9 7 10 , 1 2 3 4  ➔  ②\n\nANS：①②",
    answerPlaceholder: "輸入二字詞語",
    acceptedAnswers: ["因果"],
    durationSec: 300,
    hint: "將「樹」字左右兩側拆開，依數字筆劃提示重組成代表緣由與結果的二字詞語。",
    postSolveClue: "極地黑匣・線索卡｜編號：極1《古碑謎影》\n當你們將「樹」字的筆劃重新拼湊成「因果」二字的瞬間，腦海深處隱約浮現出支離破碎的畫面：玻璃碎裂聲、火光、得逞後的狂笑、遠處閃燈的紅藍色燈光……\n你們開始懷疑，自己或許不是無辜受困的，這座村落也不是什麼魔窟。\n\n{{green|【解答：你們以往做過甚麼？】}}",
  },
  {
    slug: "blk-02",
    code: "極 2",
    lookupCode: "BLK02",
    stage: "R1",
    category: "極地黑匣",
    title: "心環迷宮",
    introText: "你到達了這個地方，在向上爬了105級台階後，在你面前的是一個一環扣一環的迷宮，直覺告訴你，只要走出迷宮，你就會回憶起非常重要的記憶......",
    prompt: "【實境地點：龐萬倫】\n\n要走出迷宮，需要進行多少次90度的左轉？",
    answerPlaceholder: "輸入 90 度左轉次數",
    acceptedAnswers: ["14"],
    durationSec: 300,
    hint: "從入口順著唯一通道走完心環迷宮，逐次點算需要進行的 90 度左轉總數。",
    postSolveClue: "極地黑匣・線索卡｜編號：極2《心環迷宮》\n\n繞出環環相扣的迷宮、擺脫眼前迷離的幻覺後，一段久違的回憶片段驟然閃過——\n以前，你們曾緊緊跟隨一位名揚四海的首領四處奔走、並肩征戰。首領天生擅長運籌帷幄，其疾如風，侵略如火，正因如此，加之首領姓「◼」，所以贏得了一個與之相襯、響徹四方的響亮外號。記憶裡首領耀眼得近乎完美，卻隱約飄著一縷散不去的焦煙味。\n\n{{green|【解答：首領姓甚麼？】}}",
  },
  {
    slug: "blk-03",
    code: "極 3",
    lookupCode: "BLK03",
    stage: "R1",
    category: "極地黑匣",
    title: "異常頻率",
    introText: "你們來到山腰一處已停工的「魔法道具工房」大堂，在工作檯旁拾獲一台指針狂跳的「魔法偵測器」。儀器正捕捉到空氣中殘留的一段異常魔力頻率，而工房牆上那塊工整的樓層水牌，正是當年工匠用來校準讀數的「偵測器對數表」。要追查這段殘留魔力究竟屬於誰，必須結合水牌上的數據，破譯出偵測器螢幕真正的頻率數值。",
    prompt: "【實境地點：賤標】\n\n實地查閱何善衡樓大堂水牌，將所有設有「系務室」的樓層數字相乘；再依數碼管轉換規律（2=2、5=2、8=0、88=00），將乘積轉換為對應數字作為答案。\n\n(七段數位管顯示管風格)\n2 = 2\n5 = 2\n8 = 0\n88 = 00\n[水牌上所有「系務室」存在的樓層數字相乘] = ？？？",
    answerPlaceholder: "輸入相乘結果（3 位數）",
    acceptedAnswers: ["221"],
    durationSec: 300,
    hint: "觀察七段數位管字形中各數字的對應轉換，找出水牌上所有「系務室」所在樓層並相乘。",
    postSolveClue: "極地黑匣・線索卡｜編號：極3《異常頻率》\n\n偵測器校準後，才發現原來整座山村同時有兩段異常魔力頻率互相干預——主頻低沉陰寒，如洪水猛獸，難以辨清源頭，只見聚集於村內五間煙囪屋之下，彷彿有人在屋內暗中接引這股力量；另一段截然不同的熾熱頻率，則在山腳深處與村落人群之間反覆跳動，似乎正等待著某位有緣人將它徹底喚醒。\n\n**【線索：力量為何匯聚煙囪屋？】\n【線索：山腳深處有一股熾熱之力】**",
  },
  {
    slug: "blk-04",
    code: "極 4",
    lookupCode: "BLK04",
    stage: "R2",
    category: "極地黑匣",
    title: "八方時刻表",
    introText: "暴風雪掩埋了村口的舊候車亭。眼前這塊 2×4 路線牌原刻有 1 至 8 號山村接駁線，如今只剩 3 條路線仍清晰可辨，其餘 5 格已被霜雪蝕空。\n銘牌底下留着一行校準口訣：唯有讓失落編號全數歸位、各行重新平衡，才能解出這座站牌暗藏的最終密碼。",
    prompt: "【實境地點：YIA】\n\n前往圖片所示地點，將現場牌上僅存的數字抄入 2×4 方格的對應位置；再把 1 至 8 的其餘數字填入該 8 格，須滿足：(1) 數字不能重複 (2) 每一直行兩格之和均為 9；(3) 上排 4 格總和小於下排 4 格總和。由左至右讀出下排 4 個數字作為答案。",
    answerPlaceholder: "輸入下排 4 位數字",
    acceptedAnswers: ["6517"],
    durationSec: 300,
    hint: "依垂直平衡（每一直行和為 9，即 1-8、2-7、3-6、4-5 配對）與上排總和小於下排總和，對照實景牌面 3 格已知數字，讀出下排 4 位數密碼：6517。",
    postSolveClue: "極地黑匣・線索卡｜編號：極4《八方時刻表》\n\n最後一個缺口補齊、密碼鎖定之際，鏽跡斑斑的鐵皮班次牌發出一聲輕響，牌後竟浮出一行刻痕極深的細字。\n\n你湊近細讀，背脊頓時泛起一陣涼意——原來這座山村早無半班接駁車出入，所謂時刻表早已停擺多時。候車亭腳下傳來若有似無的冰冷震動，刻字冷冷地提醒著你們：這座荒亭從來不是起點，真正令整座山村暗流不絕、寒意湧動的源頭，仍深深蟄伏在別處。",
  },
  {
    slug: "blk-05",
    code: "極 5",
    lookupCode: "BLK05",
    stage: "R3",
    category: "極地黑匣",
    title: "凍泉四層鎖",
    introText: "你們眼前是一座層層湧動的噴水池，極寒之下，這座噴水池卻仍湧動不凍，似與村外的大冰湖暗中相通。池畔石欄上刻着一座四層塔陣，旁留一行模糊銘文：\n「此池暗通地脈，每一道出水口皆為一分活水。唯底層四格聚齊眼前此池的全部水力，方得喚醒陣眼。」\n在冰天雪地下花費大量功夫設置水陣，底下壓着的……到底是甚麼？",
    prompt: "【實境地點：烽火台】\n\n觀察附圖中的水池結構，結合「劇情導入」的銘文推斷底層四格的隱藏條件。\n底層四格（①–④）須填入 1 至 9 互不重複的整數（上層計算格不限重複），四格出水口的數量與圖中水池旁出水口的總數相同。\n分流不減量：每個上層方格等於下方相鄰兩格之和；同一來源格同時供水給左上與右上兩格，分出去的水量不會減半。\n推算出滿足頂端「28」與既有數字的唯一組合，由左至右輸入 ①②③④ 四位數作為通關密碼。",
    answerPlaceholder: "輸入 ①②③④ 四位數密碼",
    acceptedAnswers: ["3621"],
    durationSec: 300,
    hint: "依實景水池出水口數量與四層塔陣分流不減量規則（頂層 28，底層 1–9 互不重複），推算出唯一組合 ①②③④：3621。",
    postSolveClue: "極地黑匣・線索卡｜編號：極5《凍泉四層鎖》\n\n四個數字落定的一刻，池底暗流猛地一震，刺骨寒氣竟夾雜着一絲鐵鏽與焦臭味自水口湧出。你們終於明白這座噴水池為何終年不凍——它並非尋常泉水，而是與山腳「大冰湖」底層相連的泄壓水脈。\n\n湖底彷彿鎖着某股極度危險的存在，如今封印鬆動，扭曲的氣息正隨地下暗流滲透全村；唯獨在噴水池石欄最內側，你們仍能摸到一絲極微弱的餘溫——那是一道形似「火紋」的舊結界，正孤身苦撐著五條通往煙囪屋的水脈，不讓惡魔的怨氣徹底吞噬這座山村。或許你們眼前所見的血腥與破敗，從來都不是山村原本的模樣……\n\n【解答：大冰湖底封印着誰？】",
  },
  {
    slug: "blk-06",
    code: "極 6",
    lookupCode: "BLK06",
    stage: "R3",
    category: "極地黑匣",
    title: "良辰美景斷字碑",
    introText: "循著線索來到紅字石碑前，只見碑面字刻隱約流轉著微弱魔光——這是一座上古魔法碑文，唯有以手指順著刻槽勾劃出正確字符，機關方會啟動。指尖剛觸碰石面，一股刺骨寒意驟然順著手臂竄入心底，眼前更閃過駭人幻覺：幽暗冰湖的裂縫深處，沉重鎖鏈劇烈扯動，彷彿有頭被封印的遠古魔物正仰望著上方……強忍寒意，憑殘文勾劃出解鎖二字吧。",
    prompt: "【實境地點：CCCAN】\n\n前往圖片所示地點，在附近尋找刻有「一九七四年級題名」的紅字石碑，按以下描述並作答所得的 2 字中文詞語。\n\n三人矗立受刑：\n一塊巨石自天而降，正正砸落於居左者與居中者之間，將二人相鄰的半身同時壓成齏粉；\n居右者則遭腰斬，毀去上半身。\n拾起三具殘骸，重綴成代表「良辰」的二字。",
    answerPlaceholder: "輸入代表「良辰」的二字詞語",
    acceptedAnswers: ["吉日"],
    durationSec: 300,
    hint: "把三具漢字殘骸剩餘的部件重綴，拼出代表「良辰」的常見二字詞語。",
    postSolveClue: "極地黑匣・線索卡｜編號：極6《良辰美景斷字碑》\n\n三具殘骸重綴成「吉日」二字。碑側微弱的刻痕指向山腳冰封的未圓湖湖心亭（獅子亭）——據說那個「吉日」，正是老村長當年傾盡餘力、於湖心亭落成鎮魔大陣的日子；即使如此，仍有少部分的邪力飄出湖底，村長於是使用一個漆黑匣子，額外再封印了那些飄散邪力。\n\n奇怪的是，碑面上的薄霜似乎比周圍薄得多，彷彿不久前才剛有人拂去冰屑、確認過碑文。石角勾住了一絲幾乎看不見的羽毛。\n\n**【線索：破解最後的「極地黑匣」，將會獲得傳説級道具】**",
  },
  {
    slug: "blk-07",
    code: "極 7",
    lookupCode: "BLK07",
    stage: "R4",
    category: "極地黑匣",
    title: "黑匣密鑰",
    introText: "循著一路從高處古碑、迷宮、水牌、荒亭、不凍噴水池到斷字石碑的線索追查，你們終於踏上了大冰湖中央的封印秘所。\n\n刺骨寒風在湖面呼嘯，亭中靜靜伏著一座刻滿古老冰紋的漆黑匣子——「極地黑匣」。匣面既沒有鑰匙孔，也沒有文字說明，只刻著一道殘缺的長除法算式，以及兩枚需要填上正確數字才能解開的魔法印記：★ 與 ▲。\n\n冰層底下傳來低沉而急促的震動，彷彿有什麼沉睡多年的存在正試圖掙脫束縛。唯有補全這道終極算式、得出代表「商」的三位數密鑰，才能真正開啟眼前的黑匣……",
    prompt: "【實境地點：未圓湖】\n\n實地觀察目的地旁邊的建築結構，先解開以下兩個未知數：\n• ★ ＝ 立柱總數\n• ▲ ＝ 柱樑之間，中式窗花的總數\n\n將 ★ 與 ▲ 代入右側殘缺長除法算式（每個 □ 代表 0–9 的個位數字，每數最高位不可為 0），推演出唯一正確的算式。\n【最終通關密碼】：由左至右讀出頂部的三位數「商」。",
    answerPlaceholder: "輸入 3 位數「商」密鑰",
    acceptedAnswers: ["626"],
    durationSec: 300,
    hint: "【標準解答與關主驗算（唯一解）】\n實景數值：★ = 6（6 條柱）、▲ = 6（6 個窗花陣法）\n完整算式：22536 ÷ 36 = 626\n• 步 1：除數 □6 × 商十位 = 兩位數 □2 → 因 16×7=112 已爆三位，故商十位必為 2。\n• 步 2：除數 □6 × 商個位 = 三位數 2□6（末位由 ▲=6 落下）→ 商個位必為 6（1 不夠三位）。\n• 步 3：兩位數 □□ − 2×(□6) ≥ 20 → 2×(□6) ≤ 79 → 除數 ≤ 39；又 6×(□6) ≥ 200 → 除數 ≥ 34 → 除數必為 36！（P2 = 72，P3 = 216）\n• 步 4：22□ − 商百位×36 剩一位數餘數 → 商百位必為 6（6×36 = 216，225−216 = 9，93−72 = 21，216−216 = 0）。\n• 最終密碼（商）：626",
    postSolveClue: "極地黑匣・線索卡｜編號：極7《黑匣密鑰》\n\n隨著三位數密鑰「626」在匣面落定，漆黑的冰紋匣發出一聲沉悶的低鳴，寒霜四散裂開——極地黑匣終於緩緩開啟！\n\n匣中靜靜懸浮著一縷暗紅與冰藍交織、微微搏動的詭異光核——正是遠古冬日惡魔沉睡於大冰湖底所遺留的「坎卜斯的殘念」。觸碰它的瞬間，刺骨寒意直竄掌心，你彷彿聽見湖底深處傳來一聲低啞的回響。\n\n你們迅速收起這股危險而關鍵的力量，轉身奔向最後的戰場……\n\n**【確認獲得傳説級道具：坎卜斯的殘念】\n【請前往司令台領取】**",
  },
  {
    slug: "box-01",
    code: "寶 1",
    lookupCode: "BOX01",
    stage: "R2",
    category: "秘寶密令",
    title: "熱火朝天",
    introText: "你撬開牆角幾近鬆脱的磚塊，翻出一篇《容器實驗》——作者阿梅。\n\n第一頁記載：「燃料罐型號不同，加壓閾值都不同，灌錯份量會爆炸。這裏的罐子型號不明，唯有登上觀測塔，藉掉落實驗，再將衝擊力換算成罐子的承受能力......」記述至此中斷，筆記下半只餘換算公式，掉落實驗結果不見了。\n\n你跑到觀測塔上，塔上餘下2瓶燃料罐。現在你為了收集到火精靈燃料，必須用剩餘罐子，盡快試出容量閾值。",
    prompt: "觀察塔共有 100 層樓。\n手上有 2 瓶試劑（摔碎了就少一瓶，沒碎可以撿回來繼續測試）。\n\n任務目標：\n推算出在最壞情況下，需要最少幾次測試，才能保證找出試劑會被摔碎的樓層？\n請依序寫出第 1 輪、第 2 輪與倒數第 2 輪的測試樓層編號組合，即為 6 位數通關密碼。作為答案。",
    answerPlaceholder: "輸入 6 位數測試樓層組合",
    acceptedAnswers: ["142799"],
    durationSec: 300,
    hint: "1. 「千萬別從 50 樓對半試！一旦第一瓶摔碎，剩下最後一瓶就只能從 1 樓逐層往上試（最壞要試 50 次）。要讓每次實驗的『最壞總次數』保持平衡，每往上跳一次，跨越的樓層間隔都應該比上一次減少 1 層。」\n2. 【提示 2｜日記背面的殘留算式】\n「假設最壞情況下最多試 X 次，每次跨度遞減相加必須能覆蓋整座 100 層高塔：X + (X-1) + (X-2) + ... + 1 ≥ 100。算算看，當 X = 13 時只能測到 91 樓，所以最少需要 14 次（即第 1 次必須從 14 樓 丟下）。」",
    postSolveClue: "秘寶密令・線索卡｜編號：寶1《熱火朝天》\n\n順利推算出最少次數後，你們總算在溫迪哥部隊巡查前，計好燃料瓶承受力，遂前往驛站注油。燃料在瓶內如烈火般滾動，火光照亮下，日記邊角被燻黑的一行小字浮現：『測試通過。若從高空拋下，撞擊引發的能量衝擊足以撼動極地……』\n\n如果這只是山村維修師用來燒暖爐保暖的柴油，為何要特意測試它從數十層高觀測塔拋下的墜落威力？",
  },
  {
    slug: "box-02",
    code: "寶 2",
    lookupCode: "BOX02",
    stage: "R3",
    category: "秘寶密令",
    title: "大門深鎖",
    introText: "循著暗記走到寶物倉外，一道厚重結霜的鐵門死死擋住去路。門上不見半個鎖孔，只嵌著一塊佈滿刻痕的機關凹槽，裡頭散落著數塊暗藏魔力的「動能磚塊」。顯然唯有將這批動能磚塊重新拼組歸位、接通門內的能量迴路，這扇緊閉的寶物倉大門才會轟然開啟。",
    prompt: "拼砌散落的方塊，使其呈現 4 字母英文單詞，即為答案。",
    answerPlaceholder: "輸入 4 字母英文單詞",
    acceptedAnswers: ["EXIT"],
    durationSec: 300,
    hint: "將實體散落的動能磚塊拼組成代表「出口」的 4 字母英文單詞（EXIT）。",
    postSolveClue: "秘寶密令・線索卡｜編號：寶2《大門深鎖》\n\n四塊動能磚塊拼出「EXIT（出口）」，厚重結霜的鐵門隨即發出沉悶機括聲，應聲彈開。\n\n門後豁然開朗——這正是聖誕老人每逢聖誕環球送禮的秘密後盾。世人總好奇裝滿整座雪橇的禮物究竟從何而來，答案便藏在這座寶物庫深處：牆壁間至今仍流轉著古老而溫厚的秘法，無聲無息地源源化出各式禮物與物資。如今大門重啟，這批被冰封已久的珍貴補給，終於重見天日。",
  },
  {
    slug: "box-03",
    code: "寶 3",
    lookupCode: "BOX03",
    stage: "R4",
    category: "秘寶密令",
    title: "後山藏寶陣",
    introText: "循著線索摸上山村後山，你們在一處石縫裡，找到一卷邊緣燻黑的勘探羊皮紙，落款只草草寫著三個字——「火某人」。原來這名神出鬼沒的前人早就在後山積雪底下埋好了大批逃生物資與秘寶，只是為防巡邏隊搜查，他刻意混入雜物箱與炭灰誘餌罐掩人耳目。圖紙標明，真正裝著秘寶的，唯有那三個「二格秘寶匣」——唯有還原整片雪坡的埋藏佈局，才能精準挖出寶藏。",
    prompt: "【後山埋藏清單】\n• 4 格大型雜物長箱：1 個\n• 3 格炭薪補給條箱：2 個\n• 2 格秘寶雙格匣：3 個\n• 1 格炭灰誘餌罐：4 個\n\n【勘探規則】\n• 埋藏物之間不相鄰——上下、左右，甚至斜角都必須隔開至少一格未動過的積雪地。\n• 括號內數字代表該行（橫）或該列（直）地底埋藏的箱體總格數（例如 A (4) 代表 A 列共有 4 格埋藏物）。\n• 格內符號：\n  • ●：已探明位置的獨立 1 格炭灰誘餌罐（四周及斜角皆為空雪地）。\n  • ■：雪杖探出硬物、屬於某個埋藏物的其中 1 格（可能是 1–4 格任一種藏寶箱的一部分）。\n\n【通關密碼】\n還原整張後山藏寶圖後，找出全部 3 個「2 格秘寶雙格匣」，按行號由小至大（由上至下）依序寫出每個秘寶匣最上方（若橫放則最左方）那一格的座標，接連組成 6 碼密碼（例：A1B4F6）。",
    answerPlaceholder: "輸入 6 碼座標密碼（例：A1B4F6）",
    acceptedAnswers: ["C2C4H7"],
    durationSec: 300,
    hint: "依戰艦謎題規則還原 10×10 埋藏圖，找出全部 3 個 2 格秘寶雙格匣，按行號由小至大讀出最上方／最左方座標：C2、C4、H7 → C2C4H7。",
    postSolveClue: "秘寶密令・線索卡｜編號：寶3《後山藏寶陣》\n\n按著座標「C2、C4、H7」撥開後山厚雪，三隻漆黑的雙格秘寶匣應聲露出。撬開鎖扣，裡面除了沉甸甸的逃生物資，箱底還壓著一張用黑炭寫就的狂妄便條：*「能找到後山這處寶庫，算你們有點本事。別替老頭當乖孩子了——東西全歸你們。」*",
  },
  {
    slug: "jail-01",
    code: "獄 1",
    lookupCode: "JAIL01",
    stage: "R2",
    category: "監獄字謎",
    title: "監獄鋼板字謎",
    introText: "反省室鐵門旁的鋼板上刻著一塊 6×6 的舊字盤，其中有 8 個字格微微泛著鐵鏽暗紅，像曾被前人反覆摩挲過，還沾上了些許灰。旁側刻著八段殘缺釋義：「尋得八語並盡數劃去，餘下四字，便是重獲自由之路。」右下角有不起眼的刻字署名——炭。",
    prompt: "在 6×6 字盤中找出符合 8 條釋義的 8 個四字成語（橫向或直向排列）並全部劃去；將餘下未劃去的 4 個字按由上至下、由左至右順序讀出，組成四字成語作為答案。\n\n線索：\n1.    嚴守秘密，絕不向外界透露半句風聲。\n2.    許多人或飛禽走獸聚作一夥，彼此配合、一同行動。\n3.    好端端的物件忽然憑空失蹤，彷彿長出翅膀逃走。\n4.    冷哼一聲，形容對某人或某事極度輕視、不屑一顧。\n5.    在別人最困頓急難的寒冬時刻，及時送上最迫切的暖意與援助。\n6.    氣色極佳，雙頰泛著亮澤、顯得精神飽滿。\n7.    形容極地深冬萬物僵凝、冷至極點的氣候。\n8.    憑著真材硬本事與付出，贏得完全相襯的榮譽與地位。\n將剩下未劃去的 4 個字依閱讀順序（由上至下、左至右）讀出，即為越獄通關密碼。\n\n雪        迷        不        翼        而        飛\n中        紅        嗤        守        實        途\n送        光        之        口        至        成\n炭        滿        以        如        名        群\n知        面        鼻        瓶        歸        結\n天        寒        地        凍        返        隊\n\n(當中雪、寒、炭、飛、紅、鼻、歸、隊稍微以暗紅粗體顯示)",
    answerPlaceholder: "輸入餘下 4 字密碼",
    acceptedAnswers: ["迷途知返"],
    durationSec: 300,
    hint: "劃去答案：C1 雪中送炭、R1 不翼而飛、C2 紅光滿面、C3 嗤之以鼻、C4 守口如瓶、C5 實至名歸、C6 成群結隊、R6 天寒地凍。\n\n餘下 4 字：(R1,C2) 迷 → (R2,C6) 途 → (R5,C1) 知 → (R6,C5) 返。",
    postSolveClue: "監獄字謎・線索卡｜編號：獄1\n\n「迷途知返」四字浮現，刑期立減。臨走前你回頭細看鋼板上那八個泛著鐵鏽暗紅的刻字（「雪、寒、炭、飛、紅、鼻、歸、隊」）與角落的「炭」字署名——這似乎不只是前人越獄留下的記號，當中還暗藏著一句與外頭某位失憶者相關的四字軍令。\n\n【線索：記下這八個暗紅字，出獄後與外勤同伴交換情報，也許能解開「紅鼻子」的秘密！】",
  },
  {
    slug: "jail-02",
    code: "獄 2",
    lookupCode: "JAIL02",
    stage: "R3",
    category: "監獄字謎",
    title: "監獄填字謎",
    introText: "反省室鐵床底下的牆磚被人用黑色粉筆畫滿方格，角落還草草刻著一行殘缺落款：「⬛⬛鬼留」。顯然是早有高人在離開前暗中設下的機關，將開鎖口令藏進這副填字謎裡——只要解開這份「遺產」，就能順著前人的老路提早脫身。",
    prompt: "根據橫、直提示將正確詞語填入對應方格（交叉格共用同一字），填妥後依序讀出標示 ①②③④ 格內的文字，組成 4 字詞語作為答案。\n\n橫1: 舊式玻璃電子元件。半導體的前輩。\n橫4: TVB常用BBQ表示。_____結局。\n橫6: 烽火戲諸侯。\n\n直2: 西洋吹、拉、敲大型合奏隊。\n直3: 魏韓趙燕中山互稱君號。\n直4: 史匹堡經典驚悚片。\n直5: 22/7, 355/113......\n\n填完後將①②③④組合起來即為答案。\n\n1①     □        2        ■        ■        ■\n■        ■        □        ■        ■        3\n■        ■        □        ■        ■        □\n■        4③     □        5        ■        □②\n■        □④     ■        6        □        □\n■        □        ■        □        ■        ■",
    answerPlaceholder: "輸入 ①②③④ 四字答案",
    acceptedAnswers: ["真相大白"],
    durationSec: 300,
    hint: "真空管\n       絃       五\n       樂       國\n   大團圓    相\n   白    周幽王\n   鯊    率",
  },
  {
    slug: "jail-03",
    code: "獄 3",
    lookupCode: "JAIL03",
    stage: "R4",
    category: "監獄字謎",
    title: "銅鎖鍊謎",
    introText: "反省室鐵門內側掛著一組纏結的銅製鎖鍊，鍊扣上殘留著淡淡黑灰色指印，鐵環內側更刻著一個細小的名字——「阿梅」。這位曾從山村脫逃的神秘人物早已悄悄改裝過這副鎖鍊，把逃生機關藏進這組環環相扣的成語鎖裡，專留給日後不甘受困的後來者破鎖脫身。",
    prompt: "根據提示於空格填入四字成語，相鄰成語首尾共用同一字（預填字不可更改）。填滿後依序讀出標示 ①②③④ 格內的文字，組成四字成語作為答案。\n\n每四個鎖環扣成一條成語，相鄰成語的尾字便是下一條的首字。鍊上預先鑄死八個殘字，其中半數隱約泛著微光；依線索填滿空環，取出標號 ①②③④ 之字，即可解開鐵鎖。\n\n【上支】  [□]─[紅]─[□]─[□]─[子]─[□③]─┐\n                                                                                                │\n【下支】  [□]─[□]─[鼻]─[□]─[□]─[寧]─[□②]─[□]─[□]─[□★]（三鍊匯流格）\n                                                                                                │\n【副鍊】  [□]─[約]─[□]─[□]─[歸]─[□]─[□]─[□]─[□]─[□④]   │\n                                                       ↓\n【尾鍊】                                              [想]─[□]─[□①]─[□]─[□]─[隊]\n\n上支\n形容羞愧、焦急或動怒時，雙頰與兩側發燙變色。\n形容如初生嬰孩般純潔、真誠且毫無雜念的性情。\n\n下支\n處處看別人臉色、靠他人施捨維生，毫無自主權。\n採取退讓或調停方式化解衝突，圖個安穩平靜。\n外表像尋常百姓，骨子裡卻如荒原野禽般兇殘陰毒。\n\n尾鍊\n願望與盤算最終都能順利化為現實。\n聚作一夥一夥，編作整齊行列一同行動。\n\n副鍊\n事前並未互相商量或講好，舉動或說法卻完全一致。\n雙方彼此糾纏至最後，雙雙走向毀滅。\n各方面都圓滿周到，毫無半點瑕疵（某個字在此成語重複出現兩次）。",
    answerPlaceholder: "輸入標號 ①②③④ 四字答案",
    acceptedAnswers: ["成人之美"],
    durationSec: 300,
    hint: "依成語接龍線索逐支填滿上支、下支、副鍊與尾鍊的空環，取出標號 ①②③④ 之字組成四字成語。",
    postSolveClue: "銅鎖應聲解開。你低頭再看鍊上那八個預先鑄死的字，某些像是湊數的幌子，唯獨另外幾個字靜靜排成一行。似乎獄門外的看守，一直等著某個人讀懂並喊出這句命令。",
  },
];

export const FORMAL_MISSION_COUNT =
  PUZZLE_REGISTRY.length + PHYSICAL_PUZZLES.filter((p) => !p.directComplete).length;

function toHalfWidth(str: string): string {
  return str
    .replace(/\u3000/g, ' ')
    .replace(/[\uFF01-\uFF5E]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0));
}

export function normalizePhysicalAnswer(raw: string): string {
  return toHalfWidth(raw).replace(/\s+/g, '').toUpperCase();
}

export function hashPhysicalAnswer(raw: string): string {
  const norm = normalizePhysicalAnswer(raw);
  if (!norm) return '';
  return fnv1aHash(`PV_PHYS_ANS:${norm}`);
}

export function extractTaskCodeFromScan(raw: string): string {
  let s = toHalfWidth(raw).trim();
  if (!s) return '';

  const hashIdx = s.indexOf('#');
  if (hashIdx >= 0) {
    let hashPart = s.slice(hashIdx);
    const qInHash = hashPart.indexOf('?');
    if (qInHash >= 0) {
      hashPart = hashPart.slice(0, qInHash);
    }
    const routeMatch = hashPart.match(/^#?\/?(?:p|q|claim|awaken)\/([^/?#]+)/i);
    if (routeMatch?.[1]) {
      try {
        return decodeURIComponent(routeMatch[1]).trim();
      } catch {
        return routeMatch[1].trim();
      }
    }
    return hashPart.replace(/^#?\/?/, '').replace(/\/+$/, '').trim();
  }

  const queryIdx = s.indexOf('?');
  if (queryIdx >= 0) {
    try {
      const params = new URLSearchParams(s.slice(queryIdx + 1));
      const paramCode =
        params.get('code') || params.get('task') || params.get('puzzle') || params.get('id');
      if (paramCode && paramCode.trim()) {
        return paramCode.trim();
      }
    } catch {
      // fall through
    }
    s = s.slice(0, queryIdx).trim();
  }

  return s.replace(/\/+$/, '').trim();
}

function normalizeCodeStrict(raw: string): string {
  const extracted = extractTaskCodeFromScan(raw);
  return toHalfWidth(extracted)
    .replace(/^#?\/?(?:p|q|claim|awaken)\//i, '')
    .replace(/\s+/g, '')
    .toUpperCase();
}

function normalizeCodeLoose(raw: string): string {
  return normalizeCodeStrict(raw).replace(/[-._·・/#]/g, '');
}

export function isPostTwistPuzzleSlug(_slug: string): boolean {
  // Option B: 願力匯聚 (yuan-r3/r4) no longer locked by default; overrideable via requiresTwist.
  return false;
}

export function isPostTwistPuzzle(
  slug: string,
  puzzleOverrides?: Record<string, PuzzleRouteOverrideLike>,
): boolean {
  const clean = slug.trim().toLowerCase();
  const ov = puzzleOverrides?.[clean];
  if (typeof ov?.requiresTwist === 'boolean') {
    return ov.requiresTwist;
  }
  return isPostTwistPuzzleSlug(clean);
}

export function getPhysicalPuzzle(slug: string): PhysicalPuzzleDef | undefined {
  const clean = slug.trim().toLowerCase();
  return PHYSICAL_PUZZLES.find(
    (p) => p.slug === clean || p.lookupCode.toLowerCase() === clean,
  );
}

export function verifyPhysicalAnswer(puzzle: PhysicalPuzzleDef, input: string): boolean {
  const norm = normalizePhysicalAnswer(input);
  if (!norm) return false;
  return puzzle.acceptedAnswers.some((ans) => normalizePhysicalAnswer(ans) === norm);
}

export function verifyPhysicalAnswerWithHashes(
  puzzle: PhysicalPuzzleDef,
  input: string,
  overrideAnswerHashes?: string[],
): boolean {
  const norm = normalizePhysicalAnswer(input);
  if (!norm) return false;
  if (overrideAnswerHashes && overrideAnswerHashes.length > 0) {
    const h = hashPhysicalAnswer(norm);
    return overrideAnswerHashes.includes(h);
  }
  return puzzle.acceptedAnswers.some((ans) => normalizePhysicalAnswer(ans) === norm);
}

export function parseIntroBlock(
  rawIntro: string,
  fallbackHeading: string,
): { heading: string; body: string } {
  const trimmed = (rawIntro || '').trim();
  if (!trimmed) {
    return { heading: fallbackHeading, body: '' };
  }
  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length >= 2 && /^【[^】]+】$/.test(lines[0])) {
    return {
      heading: lines[0],
      body: lines.slice(1).join('\n').trim(),
    };
  }
  return { heading: fallbackHeading, body: trimmed };
}

export function parseContentBlock(
  rawContent: string,
  fallbackHeading: string,
): { heading: string; bullets: string[]; rawBody: string } {
  const trimmed = (rawContent || '').trim();
  if (!trimmed) {
    return { heading: fallbackHeading, bullets: [], rawBody: '' };
  }
  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length >= 2 && /^【[^】]+】$/.test(lines[0])) {
    const rest = lines.slice(1);
    return {
      heading: lines[0],
      bullets: rest.map((l) => l.replace(/^[•·・\-*]\s*/, '').trim()).filter(Boolean),
      rawBody: rest.join('\n').trim(),
    };
  }
  return {
    heading: fallbackHeading,
    bullets: lines.map((l) => l.replace(/^[•·・\-*]\s*/, '').trim()).filter(Boolean),
    rawBody: trimmed,
  };
}

export function buildAutoClueFromPostSolve(params: {
  slug: string;
  code: string;
  title: string;
  category: string;
  postSolveClue?: string;
}): AutoClueReward | undefined {
  const trimmed = (params.postSolveClue || '').trim();
  if (!trimmed) return undefined;
  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  let clueTitle: string;
  let clueBody: string;
  if (lines.length >= 2 && lines[0].length <= 80) {
    clueTitle = lines[0].slice(0, 80);
    clueBody = lines.slice(1).join('\n').trim().slice(0, 2000);
  } else {
    clueTitle = `${params.code}《${params.title}》・解謎線索`.slice(0, 80);
    clueBody = trimmed.slice(0, 2000);
  }
  return {
    missionId: params.slug,
    missionTitle: `${params.code}・${params.title}`.slice(0, 80),
    clueTitle,
    clueBody,
    clueTag: params.category.slice(0, 24) || '任務線索',
  };
}

export function stageToRoundNumber(stage: string, slug: string): 1 | 2 | 3 | 4 {
  const s = toHalfWidth(stage || '').trim().toUpperCase();
  if (/4|R4|四/.test(s)) return 4;
  if (/3|R3|三/.test(s)) return 3;
  if (/2|R2|二/.test(s)) return 2;
  if (/1|R1|一/.test(s)) return 1;
  const cleanSlug = (slug || '').trim().toLowerCase();
  if (cleanSlug.includes('-r4-')) return 4;
  if (cleanSlug.includes('-r3-')) return 3;
  if (cleanSlug.includes('-r2-')) return 2;
  return 1;
}

function codeMatchesCandidate(strict: string, loose: string, candidate?: string): boolean {
  if (!candidate || !candidate.trim()) return false;
  const cStrict = normalizeCodeStrict(candidate);
  const cLoose = normalizeCodeLoose(candidate);
  const cShortNoR = cLoose.replace(/R/g, '');
  return (
    strict === cStrict ||
    loose === cLoose ||
    (cShortNoR.length > 0 && loose === cShortNoR)
  );
}

const NO_PREFIX_MAP: Record<string, string> = {
  逃: 'tao',
  史: 'shi',
  失: 'shi',
  憶: 'yi',
  願: 'yuan',
};

const SPECIAL_PREFIX_MAP: Record<string, string> = {
  極: 'blk',
  寶: 'box',
  獄: 'jail',
};

export function resolvePuzzleSlugFromNo(rawNo: string): string | null {
  const clean = toHalfWidth(rawNo || '').trim();
  if (!clean) return null;
  const cleanLower = clean.toLowerCase();

  const allSlugs = new Set<string>([
    ...PUZZLE_REGISTRY.map((p) => p.slug),
    ...PHYSICAL_PUZZLES.map((p) => p.slug),
  ]);
  if (allSlugs.has(cleanLower)) return cleanLower;

  const zhMatch = clean.match(/^(逃|史|失|憶|願)\s*R?([1-4])\s*[-._·・]?\s*([1-9])$/i);
  if (zhMatch) {
    const prefix = NO_PREFIX_MAP[zhMatch[1]];
    if (prefix) {
      const candidate = `${prefix}-r${zhMatch[2]}-${zhMatch[3]}`;
      if (allSlugs.has(candidate)) return candidate;
    }
  }

  const spMatch = clean.match(/^(極|寶|獄)\s*0?([1-9])$/i);
  if (spMatch) {
    const prefix = SPECIAL_PREFIX_MAP[spMatch[1]];
    if (prefix) {
      const candidate = `${prefix}-0${spMatch[2]}`;
      if (allSlugs.has(candidate)) return candidate;
    }
  }

  const strict = normalizeCodeStrict(clean);
  const loose = normalizeCodeLoose(clean);
  if (!strict) return null;

  for (const p of PUZZLE_REGISTRY) {
    if (
      codeMatchesCandidate(strict, loose, p.code) ||
      codeMatchesCandidate(strict, loose, p.lookupCode)
    ) {
      return p.slug;
    }
  }
  for (const p of PHYSICAL_PUZZLES) {
    if (
      codeMatchesCandidate(strict, loose, p.code) ||
      codeMatchesCandidate(strict, loose, p.lookupCode)
    ) {
      return p.slug;
    }
  }
  return null;
}

export function findPuzzleRouteByCode(
  rawInput: string,
  puzzleOverrides?: Record<string, PuzzleRouteOverrideLike>,
): { route: string; label: string } | null {
  const strict = normalizeCodeStrict(rawInput);
  if (!strict) return null;
  const loose = normalizeCodeLoose(rawInput);

  for (const p of PUZZLE_REGISTRY) {
    const ov = puzzleOverrides?.[p.slug];
    if (
      codeMatchesCandidate(strict, loose, p.slug) ||
      codeMatchesCandidate(strict, loose, p.code) ||
      codeMatchesCandidate(strict, loose, p.lookupCode) ||
      codeMatchesCandidate(strict, loose, ov?.code) ||
      codeMatchesCandidate(strict, loose, ov?.lookupCode)
    ) {
      const displayCode = ov?.code || p.code;
      const displayTitle = ov?.title || p.title;
      return { route: `#/p/${p.slug}`, label: `${displayCode}・${displayTitle}` };
    }
  }

  for (const p of PHYSICAL_PUZZLES) {
    const ov = puzzleOverrides?.[p.slug];
    if (
      codeMatchesCandidate(strict, loose, p.slug) ||
      codeMatchesCandidate(strict, loose, p.lookupCode) ||
      codeMatchesCandidate(strict, loose, p.code) ||
      codeMatchesCandidate(strict, loose, ov?.lookupCode) ||
      codeMatchesCandidate(strict, loose, ov?.code)
    ) {
      const displayCode = ov?.code || p.code;
      const displayTitle = ov?.title || p.title;
      return { route: `#/q/${p.slug}`, label: `${displayCode}・${displayTitle}` };
    }
  }

  const resolvedSlug = resolvePuzzleSlugFromNo(rawInput);
  if (resolvedSlug) {
    const webMatch = PUZZLE_REGISTRY.find((p) => p.slug === resolvedSlug);
    if (webMatch) {
      const ov = puzzleOverrides?.[webMatch.slug];
      return {
        route: `#/p/${webMatch.slug}`,
        label: `${ov?.code || webMatch.code}・${ov?.title || webMatch.title}`,
      };
    }
    const physMatch = PHYSICAL_PUZZLES.find((p) => p.slug === resolvedSlug);
    if (physMatch) {
      const ov = puzzleOverrides?.[physMatch.slug];
      return {
        route: `#/q/${physMatch.slug}`,
        label: `${ov?.code || physMatch.code}・${ov?.title || physMatch.title}`,
      };
    }
  }

  return null;
}
