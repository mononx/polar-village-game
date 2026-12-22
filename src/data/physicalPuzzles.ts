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

function makePlaceholderSlot(params: {
  slug: string;
  code: string;
  lookupCode: string;
  stage: PhysicalPuzzleDef['stage'];
  category: PhysicalPuzzleDef['category'];
}): PhysicalPuzzleDef {
  return {
    slug: params.slug,
    code: params.code,
    lookupCode: params.lookupCode,
    stage: params.stage,
    category: params.category,
    title: `待填任務・${params.lookupCode}（${params.code}）`,
    introText: '【任務導入待填】此任務槽位已建立，請於「文案與編輯器」或貼上 Excel 填入【導入】故事。',
    prompt:
      '【待填題目內容】此任務槽位已建立，請由團隊於「文案與編輯器」或匯入 Excel 填入正式題幹、答案與提示。',
    answerPlaceholder: '輸入本題答案',
    acceptedAnswers: [params.lookupCode],
    durationSec: 300,
    hint: `【待填提示】目前預設測試答案為題碼 ${params.lookupCode}，請於「文案與編輯器」補上正式答案與提示。`,
    postSolveClue: '',
    isPlaceholder: true,
  };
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
    postSolveClue: "失落村史・線索卡｜編號：失 R1.2《密函求援》\n\n隨著最後一個字母落筆，被血跡浸透的密函終於顯露全貌：上一個聖誕，聖誕老人在環球派發禮物的途中突遭血腥老翁襲擊，重傷失蹤並躲藏在村落一角；村莊自此落入血腥老翁之手，溫迪哥部隊亦四處搜捕祂的下落。\n為了隱藏行蹤，聖誕老人將最後剩餘的魔法悉數封印，並留下暗號「RESCUE」，靜待部下前來營救祂、取走這股力量以對抗血腥老翁。\n\n【線索：村長聖誕老人藏身村落某處】",
  },
  {
    slug: "shi-r2-1",
    code: "失 R2.1",
    lookupCode: "S201",
    stage: "R2",
    category: "失落村史",
    title: "失蹤搜查",
    introText: "你們潛入村落邊緣一間哨站裡，翻出一整疊厚厚的急件檔案，封面全部蓋著鮮紅印章——《行動報告：尋找猩紅鼻》。\n\n翻開一看，原來在溫迪哥部隊隊長「猩紅鼻」失蹤了！\n\n牠的屬下日以繼夜、分秒必爭地展開地毯式搜查，幾乎每隔一段時間就寫下一份新的行動報告。你們一路翻到最底、最後更新的那一頁，卻發現關鍵字句被墨漬與黑框遮去了一大半；但順著報告裡的前後文理，似乎仍能推測出缺失的字母，還原這份最終報告的結論……",
    prompt: "找出◼對應的字母，將5個◼重組成一隻英文字",
    answerPlaceholder: "輸入 5 字母英文指令",
    acceptedAnswers: ["COUNT"],
    durationSec: 300,
    hint: "1. x60 適用於第一行和第二行，以及第二行和第三行之間\n\n【標準解答】\n• 三行分別為時間單位：SECOND（秒）、MINUTE（分）、HOUR（時）\n• 5 個黑格 ■ 對應字母為 C、O、N、T、U，重組即為 COUNT",
    postSolveClue: "失落村史・線索卡｜編號：失 R2.1《失蹤搜查》\n\n五個被塗黑的字母重新拼湊出最後一道指令——「COUNT（清點)」。\n\n隨著缺失的字跡補全，這份最後更新的《行動報告》揭曉驚人的結論：搜尋隊分秒必爭地翻遍整座山嶺，卻始終找不到半點逃離的痕跡，只剩下唯一一種可能——「猩紅鼻」根本沒有離開，而是失去了記憶，悄悄混入了村落的人群之中！\n\n報告最末行用急促的筆跡劃下紅線：「即刻重新好好點算（COUNT）村落中所有人的數量——若發現比原本『多出了一個人』，那個人，極有可能就是失憶的紅鼻子隊長！」\n\n讀完這行字，你們忍不住互相打量起來：那位令全村忌憚的隊長，此刻難道就站在我們之中？\n\n【線索：領隊「猩紅鼻」失憶並混入人群之中，誰是那位「多出來」的人？】",
  },
  {
    slug: "shi-r2-2",
    code: "失 R2.2",
    lookupCode: "S202",
    stage: "R2",
    category: "失落村史",
    title: "蒙塵之戒",
    introText: "你們在山村街巷間遊蕩查探，經過村中心的告示板時，忽然留意到板上方掛著一塊被塵埃與寒霜徹底矇蔽的舊牌匾。\n你們墊起腳尖，伸手把牌匾表面的積灰逐層掃去——木面下漸漸露出十三枚錯落散落的刻字部件，似乎原本刻著一句説話，角落裡還多出了一組意味不明的餘留筆劃。將它們重新拼湊還原，或許就能看清這座村莊最初的秘密……",
    prompt: "將 13 個漢字部件重新組合成一個有意思的四字詞語，再把剩餘未用到的部件拼成 1 個中文字，該獨立字即為通關密碼。\n\n將以下部件組合成有意思的詞語後，剩餘的部件可組成一個字，該字就是答案。\n丶 丷 人 十 亠 乂 勹 寸 礻 糹 曲 豆 甫",
    answerPlaceholder: "輸入剩餘部件組成的 1 個中文字",
    acceptedAnswers: ["火"],
    durationSec: 300,
    hint: "1. 先找出構成中大校訓「博文約禮」的四個字所對應之偏旁部首。\n\n【拆解驗算】\n• 博 ＝ 十 ＋ 甫 ＋ 寸\n• 文 ＝ 亠 ＋ 乂\n• 約 ＝ 糹 ＋ 勹 ＋ 丶\n• 禮 ＝ 礻 ＋ 曲 ＋ 豆\n• 剩餘部件：丷 ＋ 人 ＝「火」（對應炎公的火紋印記）",
    postSolveClue: "失落村史・線索卡｜編號：失 R2.2《蒙塵之戒》\n塵埃落定，牌匾上竟浮現出四個工整溫厚的金字——「博文約禮」，旁邊一枚溫熱的火紋金章。你不禁愣住：這座血腥恐怖的山村，為何會在村落公告板上釘上勸人守禮向善的格言？\n\n一股古怪的念頭忽然在腦海中翻湧——難道他們本就是同一個人？ 再細想下去，你頓時頭痛欲裂，只得甩甩頭強行壓下疑問。\n\n取下牌匾細看，用手觸碰火紋印記的一瞬間，腦海中響起了一股慈祥、耳熟的聲音：我將最後的力量，藏在一份手令內，手令足以扭轉一道封印，決定成敗。找到我，我會給予你手令。\n\n冷靜下來，你心裡只剩下一個念頭：不論祂究竟是誰，先找出祂、奪得那道力量，才是勝出的關鍵。\n\n【解答：印記是誰的？】",
  },
  {
    slug: "shi-r3-1",
    code: "失 R3.1",
    lookupCode: "S301",
    stage: "R3",
    category: "失落村史",
    title: "數迷大陣",
    introText: "記憶甦醒後，你們終於明白那些令人聞風喪膽的「溫迪哥」，原來一直是守護山村的「馴鹿護衛隊」——而他們苦苦搜尋、卻早已失憶混入人群的，正是護衛隊的領隊。\n你們在村口哨所的石牆上，發現一幅由紅白雙色數字排成的密陣，旁邊留著一段古奧的口訣。據說唯有依口訣刪去無關的數字、讓正確的格子獨留原處，才能浮現出失蹤隊長的真實代號……",
    prompt: "細讀口訣，判斷陣中哪些數字應該刪去、哪些應該保留。將最後留下的紅色數字所拼出的英文字母連同其顏色，組合成通關密碼。\n\n孤立難分者皆屏除，唯聚而可析者，始得獨留；此輩非止元一與自身可分，別有他數能除也。",
    answerPlaceholder: "輸入顏色＋英文字母代號",
    acceptedAnswers: ["RED NOSE", "REDNOSE"],
    durationSec: 300,
    hint: "紅色字組成英文單詞NOSE，紅色的NOSE，答案為NOSE",
    postSolveClue: "失落村史・線索卡｜編號：失 R3.1《數迷大陣》\n\n將所有質數與 1 悉數刪去、只留下可再分解的「合數」後，盤面上殘留的紅色數字赫然拼出了一個英文單字，連同其耀眼的赤紅色，就是隊長的真實代號。\n\n你們猛然想起早前的行動報告：隊長失憶、混跡於人群之中，只要能喚醒他的記憶，他便能成為左右戰局的關鍵人物。只是，如何能夠喚醒隊長呢？\n\n【解答：「猩紅鼻」的真實代號是甚麼？】",
  },
  {
    slug: "shi-r3-2",
    code: "失 R3.2",
    lookupCode: "S302",
    stage: "R3",
    category: "失落村史",
    title: "軍中暗號",
    introText: "你前往村長辦公室搜查，只見枱面死死釘着一個夾萬，夾萬並非用密碼鎖或鎖頭鎖著，而是有一道火柴謎題。那些火柴應是被施加了魔法，不能被拿開太遠，也不能被截斷。夾萬壓着一張紙條寫：「以馴鹿護衞軍密碼加密」。",
    prompt: "觀察附圖中由火柴組成的數字「508」，只移動 2 支火柴（不可截斷、不可拿走不用、亦不可倒轉題目），顯示出數值最大的數字，該 5 位數即為夾萬通關密碼。",
    answerPlaceholder: "輸入最大 5 位數字",
    acceptedAnswers: ["51181"],
    durationSec: 300,
    hint: "1. 別只局限於在原本 3 位數裡改大數字——試試用移動的 2 支火柴「增加位數」！\n2. 把中間數字「0」最上方與最下方的 2 支橫放火柴抽走（原本的「0」會變成「11」），再把這 2 支火柴直放拼到最右邊組成一個新的「1」，即可由 3 位數變成最大 5 位數：51181。",
    postSolveClue: "拆解開密碼鎖之後，你從夾萬取出了一張圖畫，上面是聖誕老人面朝讀者，和藹温柔的笑容。你靜心觀察，漸漸地，某些線條聚合，向你傳遞了祂的真身......\n\n「竟然是他！」\n\n【解答：他是誰？】",
  },
  makePlaceholderSlot({ slug: 'shi-r4-2', code: '失 R4.2', lookupCode: 'S402', stage: 'R4', category: '失落村史' }),
  {
    slug: "tao-r2-1",
    code: "逃 R2.1",
    lookupCode: "T201",
    stage: "R2",
    category: "遁逃構想",
    title: "清理積雪",
    introText: "村口的主幹道有大量積雪囤積。\n\n逃走需要空間助跑，必須清理積雪。唯一方法是利用一部老舊剷雪車，但它年事已高，耗油且漏油，必須不斷沿途補給。\n\n你們設法拿到了剷雪車，但引擎老舊，不知道要如何規劃路線？",
    prompt: "村口主幹道沿線按順序擺放着 1 號至 7 號 共 7 個柴油補給站（1 號為村口起點，7 號為村外出口），每次啟動推進都會損耗零件，你們必須規劃好接下來的停靠補給路線，用最少的停靠次數一路剷雪衝出主幹道！\n\n【主幹道補給站分佈】\n補給站沿道路排成一條直線：[1號起點] ➔ [2號] ➔ [3號] ➔ [4號] ➔ [5號] ➔ [6號] ➔ [7號出口]\n（括號內的數字代表在該站加滿油後，剷雪車最多能連續向前推進的站點數）\n\n• 1 號站（起點）： 最多向前推進 2 站（可抵達 2 號或 3 號站）\n• 2 號站： 最多向前推進 3 站\n• 3 號站： 最多向前推進 1 站\n• 4 號站： 最多向前推進 2 站\n• 5 號站： 最多向前推進 2 站\n• 6 號站： 最多向前推進 1 站\n• 7 號站（出口）： 抵達村外主幹道，任務完成！\n\n【操作與規則】\n1. 剷雪車從 1 號站出發，每抵達一個補給站加油後，可選擇在該站的最大推進範圍內，直接開往前方任一補給站（中途經過的站點不停靠）。\n2. 為避免引擎過熱報廢，你們必須找出「停靠站點數量最少」的推進路線，從 1 號站一路剷雪抵達 7 號站。\n\n【系統輸入任務】\n請將你們停靠過的所有補給站編號（包含起點 1 與終點 7），依序輸入車載導航終端機（4 位數密碼）：\n• 密碼輸入： [ _ ][ _ ][ _ ][ _ ]",
    answerPlaceholder: "輸入 4 位停靠站點編號",
    acceptedAnswers: ["1257"],
    durationSec: 300,
    hint: "1. 「建議從 7 號出口 往回推算：哪些站點能一步直達 7 號？再看看哪個站點能一步跨到那裡。」",
    postSolveClue: "遁逃構想・線索卡｜編號：逃 R2.1《清理積雪》\n\n引擎發出轟鳴，剷雪車成功啟動！你們沿著這條精心計算的路線順暢穿梭於各個補給點之間，將大門附近的積雪鏟光光。眼見面前通往村外的康莊大道，你腦海中逐漸凝聚了一條路線......\n\n【線索：需要找到指定逃生出口，在R4時集齊部件到達，才能逃走】",
  },
  {
    slug: "tao-r2-2",
    code: "逃 R2.2",
    lookupCode: "T202",
    stage: "R2",
    category: "遁逃構想",
    title: "風雪間隙",
    introText: "即使集齊所有逃生工具，要衝出山村仍有個大難題——山谷周圍長年被一陣接一陣的暴風雪封鎖。盲目硬闖，只會葬身雪暴。\n\n你們在村落觀天站翻出一本舊的《天文筆記》，原來以前曾有人試過記錄這股暴風雪的規律：每陣暴風雪都會以固定速度、每隔一段固定時間籠罩山谷。\n\n筆記記下了一次實測：兩名記錄員同時從村口出發，順著風向沿山道往山谷外前進，想試探暴風雪多久才會吹來一陣。只要根據兩人的紀錄算出真正的「風雪間隔」，日後就能看準兩陣暴風雪之間的平靜空檔，一口氣衝出山村！",
    prompt: "請根據探路實測紀錄，計算出如果一個人站在村口原地不動，每隔幾分鐘就會遇上一陣暴風雪？（請直接輸入數字作為通關密碼）\n\n【探路實測紀錄】\n• 暴風雪每陣速度相同，每隔固定時間從村口吹向山谷。\n• 甲（徒步慢走）沿山道順風前行，發現每隔 18 分鐘，就有一陣暴風雪從身後追上並吹過他。\n• 乙（踩雪板滑行）沿同一山道順風前行，速度剛好是甲的 3 倍，發現每隔 30 分鐘，才有一陣暴風雪從身後追上並吹過他。\n• （兩人各自保持等速前進，且暴風雪比兩人都快。）\n\n【任務目標】\n請問這股暴風雪實際上是每隔幾分鐘吹出一陣？",
    answerPlaceholder: "輸入分鐘數字",
    acceptedAnswers: ["15", "15分鐘"],
    durationSec: 300,
    hint: "1. 可以試著看「同一段時間內」（例如 90 分鐘），甲和乙分別會被幾陣暴風雪追上？\n2. 90 分鐘內，甲（1 倍速）遇上 5 陣，乙（3 倍速）遇上 3 陣——速度差 2 份就少遇 2 陣，那「完全不動（0 倍速）」在 90 分鐘內會遇上幾陣呢？\n\n【標準解答】\n• 解法一（代數）：設風速 a、甲速 b、乙速 3b，間隔 T = 18 - 18b/a = 30 - 90b/a ⇒ 72b/a = 12 ⇒ b/a = 1/6 ⇒ T = 18 - 3 = 15 分鐘。\n• 解法二（90 分鐘直覺）：甲遇 5 陣、乙遇 3 陣，每加 1 份速度少遇 1 陣；原地不動（0 速）遇 5 + 1 = 6 陣 ⇒ 90 ÷ 6 = 15 分鐘。",
    postSolveClue: "遁逃構想・線索卡｜編號：逃 R2.2《風雪間隙》\n\n原來這股看似無休無止的暴風雪，其實每隔 15 分鐘才會吹襲一次！換言之，每一陣狂風過後都有一段短暫而寶貴的平靜空檔。只要算準這個時間差、再配齊逃生工具，你們就真的有機會穿過山道，離開這座極地山村。",
  },
  {
    slug: "tao-r3-1",
    code: "逃 R3.1",
    lookupCode: "T301",
    stage: "R3",
    category: "遁逃構想",
    title: "斷電越獄",
    introText: "飄浮的魔法電網包圍着村莊上方，只要電網未關閉，絕對無法衝過。\n\n你們前往村莊發電站嘗試關掉電網。在配電箱夾層裡，有一本沾滿烏黑炭灰指印的舊筆記——《斷電秘訣》。\n\n翻開一看，原來一年前曾有人成功切斷高壓電網，當時門鎖由 5 組不同顏色的供電裝置互相牽制，只要剪錯順序便會觸發警報。為了讓後來者也能循線找出逃生線索，她留下了當年的斷電紀錄。試著還原她唯一的「安全剪線順序」……",
    prompt: "根據電力維修紀錄的 4 條規矩，推演出 5 組裝置唯一安全的剪線順序，並將最後 3 組裝置的頻率讀數相加，得出 3 位數密碼。\n\n【破壞電網紀錄】\n依序剪斷以下 5 組供電裝置（括號為頻率讀數）：\n• 【紅燈】西翼配電箱（50）\n• 【藍燈】中央監視塔（120）\n• 【黃燈】地牢備用電源（90）\n• 【綠燈】鐵閘總掣（80）\n• 【紫燈】反省室大門鎖（130）\n\n拆除規矩：\n1. 剪【藍燈】前，必須先剪【紅燈】。\n2. 剪【綠燈】前，必須先剪【黃燈】。\n3. 剪【紫燈】前，必須先剪【藍燈】與【綠燈】。\n4. 優先規矩：同時有多組可安全剪斷時，必須優先剪頻率讀數較細的一組。\n\n【逃生任務】\n推演出唯一安全的剪線順序，將最後 3 組裝置的頻率相加，即為電網關機密鑰：\n• 順序：[  ] ➔ [  ] ➔ [  ] ➔ [  ] ➔ [  ]\n• 代碼（最後 3 格相加）：[     ]",
    answerPlaceholder: "輸入 3 位數頻率總和",
    acceptedAnswers: ["330"],
    durationSec: 300,
    hint: "1. 優先剪頻率讀數較細的一組\n2. [      ] [      ] [ 綠燈 ] [      ] [      ]\n\n【標準解答】\n安全剪線順序：紅燈(50) ➔ 黃燈(90) ➔ 綠燈(80) ➔ 藍燈(120) ➔ 紫燈(130)\n最後 3 組相加：80 + 120 + 130 = 330",
    postSolveClue: "遁逃構想・線索卡｜編號：逃 R3.1《斷電越獄》\n\n推理完剪電線的順序之後，你們順利關上了電網。筆記最後一頁，寫著一行字跡潦草的留言：\n「一年前，我就是這樣關上電網，逃出極地山村。我知道之後一定還有人想離開，所以我留下了很多暗號，其中一個就留在了你們隨身攜帶的物品上。若想知道怎麼看懂我的秘密，先想想——這座山村裡，大家都怎麼稱呼我？」\n\n【解答：誰是山村中第一個逃出的人？】",
  },
  {
    slug: "tao-r3-2",
    code: "逃 R3.2",
    lookupCode: "T302",
    stage: "R3",
    category: "遁逃構想",
    title: "踏雪無痕",
    introText: "要逃生，眼下仍有一個棘手難題：起飛需要足夠距離助跑，但四處皆是溫迪哥巡邏和防盜結界魔法，要如何避開這些障礙？\n\n就在你們一籌莫展之際，你們從驛站夾層中翻出一張殘舊路線圖——竟然有先行者規劃過一條的秘密潛行路徑。試著依圖還原這條唯一合法路線，或許能解決難題……",
    prompt: "規則說明：\n• 只能沿「上、下、左、右」四個方向移動，不可斜走。\n• 必須從起點 S 出發，最後抵達終點 E。\n• 繞開三處塌陷封鎖區 #，恰好踏遍其餘所有安全格「各一次」，絕不可重複經過。\n\n【任務目標】\n將起點 S 計為第 1 步、終點 E 計為第 22 步，依序讀出第 5、11、16、20 步踩過的英文字母，組成 4 字母通關密碼。",
    answerPlaceholder: "輸入 4 字母通關密碼",
    acceptedAnswers: ["T302"],
    durationSec: 300,
    hint: "【答案待補】試算表尚未填入 4 字母圖表答案，目前暫以題碼 T302 作為測試密碼，可於文案編輯器補填正式答案。",
    postSolveClue: "遁逃構想・線索卡｜編號：逃 R3.2《雪域踏痕》\n\n絞盡腦汁運算後，你們終於找出溫迪哥們巡查的盲區。後來發現，這張路線圖背面散落著點點抹不去的焦痕，邊角留有一行幾乎被風雪吹淡的字跡：「別走大路，也別回頭。我已把最後的逃生提示藏在你們隨身攜帶之物裡——若想知道我當年怎麼逃出去，先記起他們都怎麼叫我吧。」\n原來真的曾有人成功逃出過極地山村！循著她留下的路線，你們更確信只要補齊餘下條件，必能殺出一條生路。\n\n【解答：誰是山村中第一個逃出的人？】",
  },
  {
    slug: "tao-r4-1",
    code: "逃 R4.1",
    lookupCode: "T401",
    stage: "R4",
    category: "遁逃構想",
    title: "棋盤之外",
    prompt: "【玩法】\n1. 局面 A 對應著聖誕密語 A：\n   2br3k/1p4p1/r7/p5N1/5R2/3B4/n1P2PPP/4R1K1\n2. 破解聖誕密語與局面之間的邏輯關係。\n3. 找出與實體題紙「局面 B」對應的聖誕密語（FEN 記譜法）。\n\n【備注】\n• P=Pawn, N=Knight, B=Bishop, R=Rook, Q=Queen, K=King\n• 聖誕密語其實是對應局面的 FEN 記譜法，用以描述當前局面棋子的擺放位置。",
    answerPlaceholder: "輸入局面 B 的 FEN 聖誕密語",
    acceptedAnswers: ["r1br2k1/ppq2ppp/5n2/6N1/1Q6/3B4/P1P2PPP/1R3RK1"],
    durationSec: 300,
    hint: "提示方向：\n1. 大小寫的分別是？（大寫為白方、小寫為黑方）\n2. “ / ” 分開了幾個部分？（由第 8 橫列到第 1 橫列、由左到右）\n3. 連續空格用數字 1–8 表示。",
    postSolveClue: "擺在某格的某隻棋子就是啟動鑰匙，你們拿走了它，終於能點燃雪橇的引擎了！",
  },
  {
    slug: "tao-r4-2",
    code: "逃 R4.2",
    lookupCode: "T402",
    stage: "R4",
    category: "遁逃構想",
    title: "雪橇點火表",
    introText: "雪橇引擎點火有個風險——燃料非常暴躁，一旦火候控制不好，隨時會把整架雪橇燒穿。\n\n為了日後能夠安全起飛，你們在舊車房翻出一張維修師留下的《雪橇點火紀錄》。原來點火時要先扭動開關度數（X），爐內的火候（Y）會跟著改變，最後轉化成雪橇動力（Z）。\n\n紀錄表上有兩格被厚霜遮住了。請從其餘 5 組紀錄找出數字的變化規律，補回失落的兩個數字，就能掌握安全點火的方法！",
    prompt: "【規則與任務】\n1. 數字會按固定規律分兩步變化：先由 X 變成 Y，再由 Y 變成 Z。\n2. 開關只能一格一格扭動，所以 X 一定是整數（可以是負數）。\n3. 請算出：\n   • ①：當開關扭到 X = -3 時，雪橇動力 Z 是多少？\n   • ②：如果想得到 Z = 98 的雪橇動力，開關 X 應該扭到哪個整數？\n4. 通關密碼：將 ① ＋ ② 相加，得出的數字就是答案。\n\n【雪橇點火紀錄表】\n開關度數 (X)：-1 ｜ 0 ｜ 2 ｜ 3 ｜ 5 ｜ -3 ｜ ②\n爐內火候 (Y)：-7 ｜ -4 ｜ 2 ｜ 5 ｜ 11 ｜ (結霜) ｜ (結霜)\n雪橇動力 (Z)：47 ｜ 14 ｜ 2 ｜ 23 ｜ 119 ｜ ① ｜ 98",
    answerPlaceholder: "輸入 ①＋② 合計數字",
    acceptedAnswers: ["165"],
    durationSec: 300,
    hint: "1. 分兩步看就容易得多——先看 X 怎麼變成 Y（乘幾倍、再加減多少），再看 Y 自己乘自己（平方）後跟 Z 差多少。\n2. 倒推 Z = 98 時，別忘了 +10 和 -10 的平方都是 100，試試哪一個才能讓開關 X 剛好是整數！\n\n【標準解答】\n• 第一步：Y = 3X - 4；第二步：Z = Y² - 2\n• ①：X = -3 → Y = -13 → Z = (-13)² - 2 = 167\n• ②：Z = 98 → Y = ±10；僅 Y = -10 得整數 X = -2（Y = +10 得 14/3，不合）\n• 通關密碼：① + ② = 167 + (-2) = 165",
    postSolveClue: "遁逃構想・線索卡｜編號：逃 R4.2《雪橇點火表》\n算出點火規律後，你們把安全度數牢牢記了下來——只要控制好開關讀數，就能穩穩駕馭暴躁的火精靈燃料。眼看逃生所需的條件一件件湊齊，你們離衝出這座雪村又近了一步。",
  },
  {
    slug: "yi-r1-1",
    code: "憶 R1.1",
    lookupCode: "Y101",
    stage: "R1",
    category: "憶念迴響",
    title: "雙面帳單",
    introText: "黑影閃過轉角位，一轉過去只有一個電話亭，小小顯示屏幕上",
    prompt: "對照實體題紙上的電話亭顯示屏幕線索，解出 4 字母英文通關密碼。",
    answerPlaceholder: "輸入 4 字母英文密碼",
    acceptedAnswers: ["LIES"],
    durationSec: 300,
    hint: "對照實體題紙電話亭顯示屏幕上的雙面帳單提示，解出 4 字母英文單字。",
  },
  {
    slug: "yi-r1-2",
    code: "憶 R1.2",
    lookupCode: "Y102",
    stage: "R1",
    category: "憶念迴響",
    title: "桃花源？",
    introText: "走入書店\n\n童書，打開......",
    prompt: "將以下部件組合成有意思的詞語，便是答案。\n日 月 木 日 亻 卯 匕 日 立 艹",
    answerPlaceholder: "輸入組合後的四字成語",
    acceptedAnswers: ["柳暗花明"],
    durationSec: 300,
    hint: "將 10 個漢字部件（日 月 木 日 亻 卯 匕 日 立 艹）重新組合成一句與桃花源／轉機相關的四字詞語。",
  },
  {
    slug: "yi-r2-1",
    code: "憶 R2.1",
    lookupCode: "Y201",
    stage: "R2",
    category: "憶念迴響",
    title: "極地感化院",
    introText: "你們路過一棟眼熟的孤兒院，心底裏突然浮現一股鄉愁。你們似乎在這裏居住了很久、很久、很久。於是你們決定走近看看，只見門口貼着一張字跡斑駁、字體歪斜的告示，扭曲的墨水令你眩目，你隱約看見標題寫着......",
    prompt: "細看實體題紙上《極地感化院》泛黃告示的扭曲墨跡，辨認並輸入其中隱藏的四字真相。",
    answerPlaceholder: "輸入告示中的四字標題",
    acceptedAnswers: ["囚禁惡童"],
    durationSec: 300,
    hint: "留意泛黃羊皮紙告示上被扭曲墨水遮蓋的關鍵四個字。",
    postSolveClue: "你仔細觀察，總算看清楚這張告示——《極地感化院》——泛黃的羊皮紙上赫然印著你們的名字，寫著：「囚禁惡童」。為何一間孤兒院，會將「修養孤兒」稱之為「囚禁惡童」？你急切尋找署名，確認作者，只見右下角印滿了黑漆漆的焦痕，下方字跡潦草地寫着——「煤炭鬼」。\n\n【解答：你們為甚麼來到極地山村？】",
  },
  {
    slug: "yuan-r3-1",
    code: "願 R3.1",
    lookupCode: "W301",
    stage: "R3",
    category: "願力匯聚",
    title: "五陣願力簿",
    introText: "煙囪屋褪去偽裝後，地上露出五枚刻有願力數值的符號，對應 A=1 … Z=26。解出各符號代表的正整數後，依序 ▲ ● ■ ★ ◆ 轉為英文字母。",
    prompt: "▲ + ● = 9\n● + ★ = 14\n▲ + ★ + ◆ = 25\n■ + ▲ = ● + ★ + ◆\n2 × ● + ◆ = ■",
    answerPlaceholder: "輸入 5 字母英文密碼",
    acceptedAnswers: ["DEVIL"],
    durationSec: 300,
    hint: "依序解出五個符號代表的正整數（▲=4、●=5、■=22、★=9、◆=12），再以 A=1 … Z=26 轉為英文字母。",
    postSolveClue: "前兩晚主導拍賣的屋主根本不是什麼村長，而是 5 名惡魔特務——牠們藉著黃昏拍賣抽取薑餅幣願力，意圖撕開冰湖封印。",
  },
  {
    slug: "yuan-r3-2",
    code: "願 R3.2",
    lookupCode: "W302",
    stage: "R3",
    category: "願力匯聚",
    title: "血染電話亭",
    introText: "寒風呼嘯，你們在村落邊緣發現一座玻璃結滿白霜的舊式電話亭。推開生鏽的折疊門，話筒早已垂落晃蕩，聽筒裡只傳來一陣陣沙沙的忙音。\n就在按鍵盤下方的金屬台面上，壓着一張邊緣沾滿暗紅血跡、字跡凌亂的紙條——顯然是上一批試圖逃離這座詭異村落的「先行者」，在負傷倉皇間留下的最後線索。\n紙條上沒有寫下求救號碼，只有四行被血漬暈開的數字序列，彷彿在拚命提醒後來者某件致命的事……",
    prompt: "3 - 2 - 1 - 4 - 5 - 6 - 9 - 8 - 7\n 1 - 2 - 3 / 2 - 5 - 8\n 2 - 4 - 8 - 6 - 2\n 7 - 4 - 1 - 2 - 3 - 6 - 5 - 4",
    answerPlaceholder: "輸入 4 字母警告單字",
    acceptedAnswers: ["STOP"],
    durationSec: 300,
    hint: "在電話九宮格（1-9）上依序用手指描繪四行數字序列的筆劃軌跡，即可拼出 4 個英文字母。",
    postSolveClue: "・線索卡｜編號：失 R2.2《血染電話亭》\n四個字母拼湊成形的瞬間，你們背脊一陣發涼——先行者用盡最後力氣留下的並非求救訊號，而是一個血淋淋的警告：「STOP（停下）！」\n紙條背面還有一行幾乎被血漬浸透的細字：「千萬別在黑夜踏上連接山腰與山腳的大斜路！那裡只有一條直上直下的路，視野開闊、無處可藏，一旦在夜色中走上去，近乎不可能逃過溫迪戈部隊的追──」",
  },
  makePlaceholderSlot({ slug: 'yuan-r4-1', code: '願 R4.1', lookupCode: 'W401', stage: 'R4', category: '願力匯聚' }),
  {
    slug: "yuan-r4-2",
    code: "願 R4.2",
    lookupCode: "W402",
    stage: "R4",
    category: "願力匯聚",
    title: "四圖指一物",
    prompt: "這四張照片均指向同一事物。此物是？\n1. 獅子山\n2. 馬鞍山\n3. 山竹\n4. 快速奔跑的插圖 (樺加沙)",
    answerPlaceholder: "輸入四圖共通的事物名稱",
    acceptedAnswers: ["颱風", "風球", "TYPHOON"],
    durationSec: 300,
    hint: "留意獅子山、馬鞍山、山竹與樺加沙四組名詞的共通屬性（香港熱帶氣旋／颱風命名）。",
  },
  {
    slug: "blk-01",
    code: "極 1",
    lookupCode: "BLK01",
    stage: "R1",
    category: "極地黑匣",
    title: "古碑謎影",
    introText: "風雪拍臉，你們在村落高處石壁旁發現厚霜半掩的黑色大理石碑。\n抹去冰霜後，一些字刻浮現——這塊紀念碑寫着幾十年前的建村初衷，落款「督憲兼本校監督」等字樣；中央並排四個醒目金字，儼然一所學校的喲嗯之。\n盯着看，你們背脊發涼、莫名心虛不安，就像石碑本來就是為你們立的。邊緣還用利器刻了數字暗號——解開它，也許就能想起淪落至此的真正原因……",
    prompt: "【實境地點：Ulib】\n\n任務目標： 尋找刻有「督憲兼本校監督」的黑色紀念碑，破譯碑文暗藏的二字詞語。\n[圖片：石牌，用色塊遮擋中央「百年樹人」四字，並在左起第二個字處(「樹」字)標着？]\n\n謎題：\n\n1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16  ➔  【？】\n\n8 9 10 , 1 3 4    ➔  ①\n8 9 7 10 , 1 2 3 4  ➔  ②\n\nANS：①②",
    answerPlaceholder: "輸入二字詞語",
    acceptedAnswers: ["因果"],
    durationSec: 300,
    hint: "將「樹」字左右兩側拆開，依數字筆劃提示重組成代表緣由與結果的二字詞語。",
    postSolveClue: "極地黑匣・線索卡｜編號：極1《古碑謎影》\n當你們將「樹」字的筆劃重新拼湊成「因果」二字的瞬間，腦海深處隱約浮現出支離破碎的畫面：玻璃碎裂聲、火光、惡作劇得逞後的狂笑、遠處閃燈的紅藍色燈光……\n你們開始懷疑，自己或許不是無辜受困的，這座村落也不是什麼魔窟。\n\n【解答：你們以往做過甚麼？】",
  },
  {
    slug: "blk-02",
    code: "極 2",
    lookupCode: "BLK02",
    stage: "R1",
    category: "極地黑匣",
    title: "心環迷宮",
    introText: "你到達了這個地方(embed玻璃房旁樓梯圖片)，在向上爬了105級台階後，在你面前的是一個一環扣一環的迷宮，直覺告訴你，只要走出迷宮，你就會回憶起非常重要的記憶......",
    prompt: "【實境地點：龐萬倫】\n\n要走出迷宮，需要進行多少次90度的左轉？",
    answerPlaceholder: "輸入 90 度左轉次數",
    acceptedAnswers: ["14"],
    durationSec: 300,
    hint: "從入口順著唯一通道走完心環迷宮，逐次點算需要進行的 90 度左轉總數。",
    postSolveClue: "閃過回憶片段：以前你有個女強人上司，帶領你們四處征戰，她姓「◼」，因為擅長某件事而聞名，得到與之相襯的響亮外號。（romanticized memory）\n\n【解答：她姓甚麼？】",
  },
  {
    slug: "blk-03",
    code: "極 3",
    lookupCode: "BLK03",
    stage: "R1",
    category: "極地黑匣",
    title: "何善衡樓水牌",
    introText: "何善衡樓水牌",
    prompt: "【實境地點：賤標】\n\n(七段數位管顯示管風格)\n2 = 2\n5 = 2\n8 = 0\n88 = 00\n[水牌上所有「系務室」存在的樓層數字相乘] = ？？？",
    answerPlaceholder: "輸入相乘結果（3 位數）",
    acceptedAnswers: ["221"],
    durationSec: 300,
    hint: "觀察七段數位管字形中各數字的對應轉換，找出水牌上所有「系務室」所在樓層並相乘。",
  },
  {
    slug: "blk-04",
    code: "極 4",
    lookupCode: "BLK04",
    stage: "R2",
    category: "極地黑匣",
    title: "八方時刻表",
    introText: "暴風雪掩埋了村口的舊候車亭。眼前這塊 2×4 路線牌原刻有 1 至 8 號山村接駁線，如今只剩 3 條路線仍清晰可辨，其餘 5 格已被霜雪蝕空。\n銘牌底下留着一行校準口訣：唯有讓失落編號全數歸位、各行重新平衡，才能解出這座站牌暗藏的最終密碼。",
    prompt: "【實境地點：YIA】\n\n前往圖片所示位置，將路線牌上僅存的 3、4、8 照實抄入上方 2×4 格網的對應位置。\n將 1 至 8 不重複地填入全部 8 格，並同時滿足以下條件：\n1. 垂直平衡：每一直行之和皆等於 9。\n2. 上下分流：上排 4 格總和小於下排 4 格總和。\n通關密碼：（由左至右讀出下排數字）",
    answerPlaceholder: "輸入下排 4 位數字",
    acceptedAnswers: ["BLK04"],
    durationSec: 300,
    hint: "【答案待補】試算表未填下排 4 位數字密碼，暫以 BLK04 測試，可於文案編輯器補填正式答案。",
    postSolveClue: "五個數字落定，鐵皮候車亭的班次牌後方露出一行細小刻字：山村早無接駁車出入，真正維持整座村落暗流不絕的源頭，並非這座荒亭。",
  },
  {
    slug: "blk-05",
    code: "極 5",
    lookupCode: "BLK05",
    stage: "R3",
    category: "極地黑匣",
    title: "凍泉四層鎖",
    introText: "你們眼前是一座層層湧動的噴水池，極寒之下，這座噴水池卻仍湧動不凍，似與村外的大冰湖暗中相通。池畔石欄上刻着一座四層塔陣，旁留一行模糊銘文：\n「此池暗通地脈，每一道出水口皆為一分活水。唯底層四格聚齊眼前此池的全部水力，方得喚醒陣眼。」\n在冰天雪地下花費大量功夫設置水陣，底下壓着的……到底是甚麼？",
    prompt: "【實境地點：烽火台】\n\n觀察附圖中的水池結構，結合「劇情導入」的銘文推斷底層四格的隱藏條件。\n底層四格（①–④）須填入 1 至 9 互不重複的整數（上層計算格不限重複）。\n分流不減量：每個上層方格等於下方相鄰兩格之和；同一來源格同時供水給左上與右上兩格，分出去的水量不會減半。\n推算出滿足頂端「28」與既有數字的唯一組合，由左至右輸入 ①②③④ 四位數作為通關密碼。",
    answerPlaceholder: "輸入 ①②③④ 四位數密碼",
    acceptedAnswers: ["BLK05"],
    durationSec: 300,
    hint: "【答案待補】試算表未填 ①②③④ 四位數密碼，暫以 BLK05 測試，可於文案編輯器補填正式答案。",
    postSolveClue: "四個數字落定的一刻，池底暗流猛地一震，刺骨寒氣竟夾雜着一絲鐵鏽與焦臭味自水口湧出。你們終於明白這座噴水池為何終年不凍——它並非尋常泉水，而是與村外「大冰湖」底層相連的泄壓水脈。\n\n湖底彷彿鎖着某股極度危險的存在，如今封印鬆動，扭曲的氣息正隨地下暗流滲透全村。或許你們眼前所見的血腥與破敗，從來都不是這座村落原本的模樣……\n\n【線索：大冰湖底的封印已經鬆動，異常能量正沿水脈污染整座山村；循着源頭追查，也許能找到封印之所。】\n【水脈異象：泄壓暗流分作五道支脈，隱約流向村內五間煙囪屋地底——或許能解開開局手冊上關於煙囪屋的疑問！】\n【前往「我諗諗先」作答：滲透全村的扭曲寒氣與水脈，源自村中哪一處水域？】",
  },
  {
    slug: "blk-06",
    code: "極 6",
    lookupCode: "BLK06",
    stage: "R3",
    category: "極地黑匣",
    title: "良辰美景斷字碑",
    prompt: "【實境地點：CCCAN】\n\n請來到圖片所示處。\n在附近尋找刻有『一九七四年級題名』的紅字石碑，並依指示作答。\n\n三人矗立受刑：\n一塊巨石自天而降，正正砸落於居左者與居中者之間，將二人相鄰的半身同時壓成齏粉；\n居右者則遭腰斬，毀去上半身。\n拾起三具殘骸，重綴成代表「良辰」的二字。",
    answerPlaceholder: "輸入代表「良辰」的二字詞語",
    acceptedAnswers: ["吉日"],
    durationSec: 300,
    hint: "把三具漢字殘骸剩餘的部件重綴，拼出代表「良辰」的常見二字詞語。",
    postSolveClue: "極地黑匣・線索卡｜編號：極6《良辰美景斷字碑》\n\n三具殘骸重綴成「吉日」二字。碑側微弱的刻痕指向山腳冰封的未圓湖湖心亭（獅子亭）——據說湖心亭的古老碑文上正記著某個關鍵「吉日」，而沉睡在亭中的漆黑匣子，唯有讀懂亭中結構與算式之人方能開啟。\n\n【線索：前往未圓湖湖心亭（獅子亭），破解最後的「極地黑匣」（極7《黑匣密鑰》）！】",
  },
  {
    slug: "blk-07",
    code: "極 7",
    lookupCode: "BLK07",
    stage: "R4",
    category: "極地黑匣",
    title: "黑匣密鑰",
    introText: "循著一路從高處古碑、迷宮、水牌、荒亭、不凍噴水池到斷字石碑的線索追查，你們終於踏上了大冰湖中央的封印秘所。\n\n刺骨寒風在湖面呼嘯，亭中靜靜伏著一座刻滿古老冰紋的漆黑匣子——「極地黑匣」。匣面既沒有鑰匙孔，也沒有文字說明，只刻著一道殘缺的長除法算式，以及兩枚需要填上正確數字才能解開的魔法印記：★ 與 ▲。\n\n冰層底下傳來低沉而急促的震動，彷彿有什麼沉睡多年的存在正試圖掙脫束縛。唯有補全這道終極算式、得出代表「商」的三位數密鑰，才能真正開啟眼前的黑匣……",
    prompt: "【實境地點：未圓湖】\n\n實地觀察湖心亭（獅子亭）的建築結構，先解開以下兩個未知數：\n• ★ ＝ 湖心亭的立柱總數\n• ▲ ＝ 柱樑之間，中式窗花的總數\n\n將 ★ 與 ▲ 代入右側殘缺長除法算式（每個 □ 代表 0–9 的個位數字，每數最高位不可為 0），推演出唯一正確的算式。\n【最終通關密碼】：由左至右讀出頂部的三位數「商」。",
    answerPlaceholder: "輸入 3 位數「商」密鑰",
    acceptedAnswers: ["626"],
    durationSec: 300,
    hint: "【標準解答與關主驗算（唯一解）】\n實景數值：★ = 6（6 條柱）、▲ = 6（6 個窗花陣法）\n完整算式：22536 ÷ 36 = 626\n• 步 1：除數 □6 × 商十位 = 兩位數 □2 → 因 16×7=112 已爆三位，故商十位必為 2。\n• 步 2：除數 □6 × 商個位 = 三位數 2□6（末位由 ▲=6 落下）→ 商個位必為 6（1 不夠三位）。\n• 步 3：兩位數 □□ − 2×(□6) ≥ 20 → 2×(□6) ≤ 79 → 除數 ≤ 39；又 6×(□6) ≥ 200 → 除數 ≥ 34 → 除數必為 36！（P2 = 72，P3 = 216）\n• 步 4：22□ − 商百位×36 剩一位數餘數 → 商百位必為 6（6×36 = 216，225−216 = 9，93−72 = 21，216−216 = 0）。\n• 最終密碼（商）：626",
    postSolveClue: "極地黑匣・終局線索卡｜編號：極7《黑匣密鑰》\n\n隨著三位數密鑰「626」在匣面落定，漆黑的冰紋匣發出一聲沉悶的低鳴，寒霜四散裂開——極地黑匣終於緩緩開啟！\n\n匣中靜靜懸浮著一縷暗紅與冰藍交織、微微搏動的詭異光核——正是遠古冬日惡魔沉睡於大冰湖底所遺留的「坎卜斯的殘念」。觸碰它的瞬間，刺骨寒意直竄掌心，你彷彿聽見湖底深處傳來一聲低啞的回響。\n\n你們迅速收起這股危險而關鍵的力量，轉身奔向最後的戰場……\n\n【獲得終局關鍵遺物：坎卜斯的殘念（終局結算時，所有 ±0 中立據點皆歸持有方陣營所有！）】\n【前往「我諗諗先」輸入三位數密鑰（商），完成通關紀錄並領取「坎卜斯的殘念」！】",
  },
  {
    slug: "box-01",
    code: "寶 1",
    lookupCode: "BOX01",
    stage: "R2",
    category: "秘寶密令",
    title: "燃料容器實驗",
    introText: "你撬開牆角幾近鬆脱的磚塊，翻出一篇《燃料容器實驗》——作者阿梅。\n\n第一頁記載：「該死的......寒流越趨猛烈，逃生要保暖，燃料多當然好，但燃料罐型號不同，加壓閾值都不同，灌錯份量會爆炸。這裏的罐子型號不明，唯有登上觀測塔，藉掉落實驗，再將衝擊力換算成罐子的承受能力......」記述至此中斷，筆記下半只餘換算公式，掉落實驗結果不見了。\n\n你跑到觀測塔上，塔上餘下2瓶燃料罐。現在你為了收集到火精靈燃料，必須用剩餘罐子，盡快試出容量閾值。",
    prompt: "推算出在最壞情況下，需要最少幾次測試，才能找出試劑會被摔碎的樓層？\n\n觀察塔共有 100 層樓。\n手上有 2 瓶試劑（摔碎了就少一瓶，沒碎可以撿回來繼續測試）。\n\n任務目標：\n推算出在最壞情況下，需要最少幾次測試，才能找出試劑會被摔碎的樓層？\n請依序寫出第 1 輪、第 2 輪與倒數第 2 輪的測試樓層編號組合，即為 6 位數通關密碼。",
    answerPlaceholder: "輸入 6 位數測試樓層組合",
    acceptedAnswers: ["142799"],
    durationSec: 300,
    hint: "1. 「千萬別從 50 樓對半試！一旦第一瓶摔碎，剩下最後一瓶就只能從 1 樓逐層往上試（最壞要試 50 次）。要讓每次實驗的『最壞總次數』保持平衡，每往上跳一次，跨越的樓層間隔都應該比上一次減少 1 層。」\n2. 【提示 2｜日記背面的殘留算式】\n「假設最壞情況下最多試 X 次，每次跨度遞減相加必須能覆蓋整座 100 層高塔：X + (X-1) + (X-2) + ... + 1 ≥ 100。算算看，當 X = 13 時只能測到 91 樓，所以最少需要 14 次（即第 1 次必須從 14 樓丟下）。」",
    postSolveClue: "順利推算出最少次數後，你們總算在溫迪哥部隊巡查前，計好燃料瓶承受力，遂前往驛站注油。燃料在瓶內如烈火般滾動，火光照亮下，日記邊角被燻黑的一行小字浮現：『測試通過。若從高空拋下，撞擊引發的能量衝擊足以撼動極地……』\n\n如果這只是山村維修師用來燒暖爐保暖的柴油，為何要特意測試它從數十層高觀測塔拋下的墜落威力？",
  },
  {
    slug: "box-02",
    code: "寶 2",
    lookupCode: "BOX02",
    stage: "R3",
    category: "秘寶密令",
    title: "大門深鎖（待填）",
    introText: "【任務導入待填】此任務槽位已建立，請於「文案與編輯器」或貼上 Excel 填入【導入】故事。",
    prompt: "【待填題目內容】此任務槽位已建立，請由團隊於「文案與編輯器」或匯入 Excel 填入正式題幹、答案與提示。",
    answerPlaceholder: "輸入本題答案",
    acceptedAnswers: ["BOX02"],
    durationSec: 300,
    hint: "【待填提示】目前預設測試答案為題碼 BOX02，請於「文案與編輯器」補上正式答案與提示。",
    isPlaceholder: true,
  },
  makePlaceholderSlot({ slug: 'box-03', code: '寶 3', lookupCode: 'BOX03', stage: 'R4', category: '秘寶密令' }),
  {
    slug: "jail-01",
    code: "獄 1",
    lookupCode: "JAIL01",
    stage: "R2",
    category: "監獄字謎",
    title: "監獄鋼板字謎",
    introText: "反省室鐵門旁的鋼板上刻著一塊 6×6 的舊字盤，其中有 8 個字格微微泛著鐵鏽暗紅，像曾被前人反覆摩挲過，還沾上了些許灰。旁側刻著八段殘缺釋義：「尋得八語並盡數劃去，餘下四字，便是重獲自由之路。」右下角有不起眼的刻字署名——炭",
    prompt: "線索：\n1.    嚴守秘密，絕不向外界透露半句風聲。\n2.    許多人或飛禽走獸聚作一夥，彼此配合、一同行動。\n3.    好端端的物件忽然憑空失蹤，彷彿長出翅膀逃走。\n4.    冷哼一聲，形容對某人或某事極度輕視、不屑一顧。\n5.    在別人最困頓急難的寒冬時刻，及時送上最迫切的暖意與援助。\n6.    氣色極佳，雙頰泛著亮澤、顯得精神飽滿。\n7.    形容極地深冬萬物僵凝、冷至極點的氣候。\n8.    憑著真材硬本事與付出，贏得完全相襯的榮譽與地位。\n將剩下未劃去的 4 個字依閱讀順序（由上至下、左至右）讀出，即為越獄通關密碼。\n\n雪\t迷\t不\t翼\t而\t飛\n中\t紅\t嗤\t守\t實\t途\n送\t光\t之\t口\t至\t成\n炭\t滿\t以\t如\t名\t群\n知\t面\t鼻\t瓶\t歸\t結\n天\t寒\t地\t凍\t返\t隊\n\n(當中雪、寒、炭、飛、紅、鼻、歸、隊稍微以暗紅粗體顯示)",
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
    introText: "填字遊戲謎",
    prompt: "橫1: 舊式玻璃電子元件。半導體的前輩。\n橫4: TVB常用BBQ表示。_____結局。\n橫6: 烽火戲諸侯。\n\n直2: 西洋吹、拉、敲大型合奏隊。\n直3: 魏韓趙燕中山互稱君號。\n直4: 史匹堡經典驚悚片。\n直5: 22/7, 355/113......\n\n填完後將①②③④組合起來即為答案。\n\n1①     □        2        ■        ■        ■\n■        ■        □        ■        ■        3\n■        ■        □        ■        ■        □\n■        4③     □        5        ■        □②\n■        □④     ■        6        □        □\n■        □        ■        □        ■        ■",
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
    prompt: "鐵門後掛著一組纏結的銅製鎖鍊，每四個鎖環扣成一條成語，相鄰成語的尾字便是下一條的首字。鍊上預先鑄死八個殘字，其中半數隱約泛著微光；依線索填滿空環，取出標號 ①②③④ 之字，即可解開鐵鎖。\n\n【上支】  [□]─[紅]─[□]─[□]─[子]─[□③]─┐\n                                                                                                │\n【下支】  [□]─[□]─[鼻]─[□]─[□]─[寧]─[□②]─[□]─[□]─[□★]（三鍊匯流格）\n                                                                                                │\n【副鍊】  [□]─[約]─[□]─[□]─[歸]─[□]─[□]─[□]─[□]─[□④]   │\n                                                       ↓\n【尾鍊】                                              [想]─[□]─[□①]─[□]─[□]─[隊]\n\n上支\n形容羞愧、焦急或動怒時，雙頰與兩側發燙變色。\n形容如初生嬰孩般純潔、真誠且毫無雜念的性情。\n\n下支\n處處看別人臉色、靠他人施捨維生，毫無自主權。\n採取退讓或調停方式化解衝突，圖個安穩平靜。\n外表像尋常百姓，骨子裡卻如荒原野禽般兇殘陰毒。\n\n尾鍊\n願望與盤算最終都能順利化為現實。\n聚作一夥一夥，編作整齊行列一同行動。\n\n副鍊\n事前並未互相商量或講好，舉動或說法卻完全一致。\n雙方彼此糾纏至最後，雙雙走向毀滅。\n各方面都圓滿周到，毫無半點瑕疵（某個字在此成語重複出現兩次）。",
    answerPlaceholder: "輸入標號 ①②③④ 四字答案",
    acceptedAnswers: ["成人之美"],
    durationSec: 300,
    hint: "依成語接龍線索逐支填滿上支、下支、副鍊與尾鍊的空環，取出標號 ①②③④ 之字組成四字成語。",
    postSolveClue: "銅鎖應聲解開。你低頭再看鍊上那八個預先鑄死的字——「子、寧、約、想」像是湊數的幌子，唯獨另外四字靜靜排成一行。似乎獄門外的看守，一直等著某個人讀懂並喊出這句命令。\n\n【前往「我諗諗先」作答：反省室鋼板、銅鎖鍊與填字盤上反覆隱藏、用以喚醒「紅鼻子隊長」的四字軍令是甚麼？】",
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

export function isPostTwistPuzzleSlug(slug: string): boolean {
  return /^yuan-r[34]-/i.test(slug.trim());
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
