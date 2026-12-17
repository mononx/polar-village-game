import { TIMELINE_STEPS } from './handbook';
import { ASYMMETRIC_CONTROL_TABLE, INITIAL_CHECKPOINTS, OMEN_CARDS } from './lore';
import { OFFICIAL_BLUE_COUNT, OFFICIAL_PLAYER_COUNT, OFFICIAL_RED_COUNT } from '../lib/playerConfig';

export type SiteCopyCategory = 'home' | 'lore' | 'timeline' | 'pages';

export interface SiteCopyCatalogItem {
  key: string;
  category: SiteCopyCategory;
  section: string;
  label: string;
  defaultValue: string;
  postTwist?: boolean;
  multiline?: boolean;
}

const STATIC_CATALOG_ITEMS: SiteCopyCatalogItem[] = [
  // ==================== 首頁與規則手冊 ====================
  {
    key: 'home__hero_eyebrow',
    category: 'home',
    section: '主頁橫幅',
    label: '副標（活動名稱）',
    defaultValue: '中大棋會・聖誕聯歡',
  },
  {
    key: 'home__hero_title_pre',
    category: 'home',
    section: '主頁橫幅',
    label: '上半場主標題',
    defaultValue: '聖誕極地山村',
  },
  {
    key: 'home__hero_title_post',
    category: 'home',
    section: '主頁橫幅',
    label: '下半場主標題',
    defaultValue: '聖誕極地惡童感化村',
    postTwist: true,
  },
  {
    key: 'home__hero_badge_pre',
    category: 'home',
    section: '主頁橫幅',
    label: '上半場狀態徽章',
    defaultValue: '❄️ 雪夜求生',
  },
  {
    key: 'home__hero_badge_post',
    category: 'home',
    section: '主頁橫幅',
    label: '下半場狀態徽章',
    defaultValue: '🦌 感化村決戰',
    postTwist: true,
  },
  {
    key: 'home__flow_pre_1_action',
    category: 'home',
    section: '3 秒看懂怎麼玩',
    label: '上半場步驟 ① 行動',
    defaultValue: '解謎賺幣',
  },
  {
    key: 'home__flow_pre_2_action',
    category: 'home',
    section: '3 秒看懂怎麼玩',
    label: '上半場步驟 ② 行動',
    defaultValue: '搶安全床位',
  },
  {
    key: 'home__flow_pre_3_action',
    category: 'home',
    section: '3 秒看懂怎麼玩',
    label: '上半場步驟 ③ 行動',
    defaultValue: '避開溫迪哥',
  },
  {
    key: 'home__flow_post_1_action',
    category: 'home',
    section: '3 秒看懂怎麼玩',
    label: '下半場步驟 ① 行動',
    defaultValue: '確認陣營',
    postTwist: true,
  },
  {
    key: 'home__flow_post_2_action',
    category: 'home',
    section: '3 秒看懂怎麼玩',
    label: '下半場步驟 ② 行動',
    defaultValue: '投幣搶據點',
    postTwist: true,
  },
  {
    key: 'home__flow_post_3_action',
    category: 'home',
    section: '3 秒看懂怎麼玩',
    label: '下半場步驟 ③ 行動',
    defaultValue: '雪橇決戰',
    postTwist: true,
  },

  // --- 遊戲背景（上半場） ---
  {
    key: 'home__story_pre_summary_1',
    category: 'home',
    section: '遊戲背景（上半場）',
    label: '30 秒速覽 ①',
    defaultValue: '日間探索 5 處據點解謎賺薑餅幣、技能卡與線索，到炎公雪具補裝備。',
    multiline: true,
  },
  {
    key: 'home__story_pre_summary_2',
    category: 'home',
    section: '遊戲背景（上半場）',
    label: '30 秒速覽 ②',
    defaultValue: '黃昏趕往 5 間煙囪屋暗拍 20 張安全床位，落選者享 2 分鐘逃生緩衝。',
    multiline: true,
  },
  {
    key: 'home__story_pre_summary_3',
    category: 'home',
    section: '遊戲背景（上半場）',
    label: '30 秒速覽 ③',
    defaultValue: '入夜避開溫迪哥夜巡；被捕押送大學站反省室，下輪日間首 15 分鐘可越獄。',
    multiline: true,
  },
  {
    key: 'home__story_pre_ch1_title',
    category: 'home',
    section: '遊戲背景（上半場）',
    label: '第一章標題',
    defaultValue: '❄️ 序章・暴雪孤村與失去的記憶',
  },
  {
    key: 'home__story_pre_ch1_body',
    category: 'home',
    section: '遊戲背景（上半場）',
    label: '第一章內文',
    defaultValue:
      '刺骨寒風拍打著結霜的木窗，你在昏黃燭火與漫天暴雪中緩緩甦醒——腦海一片空白，既記不起自己的過去，也不知道為何會與這群陌生人一同流落於這座極寒暴雪籠罩的「極地山村」。四周大雪封山、通訊斷絕、與世隔絕，放眼望去盡是白茫茫的荒嶺與殘舊木屋，彷彿整座村落早已被世界徹底遺忘……',
    multiline: true,
  },
  {
    key: 'home__story_pre_ch2_title',
    category: 'home',
    section: '遊戲背景（上半場）',
    label: '第二章標題',
    defaultValue: '🦌 陰影・血腥老翁與溫迪哥夜巡',
  },
  {
    key: 'home__story_pre_ch2_body',
    category: 'home',
    section: '遊戲背景（上半場）',
    label: '第二章內文',
    defaultValue:
      '山村之間流傳著令人不寒而慄的傳說：這片極寒之地由冷酷無情的「血腥老翁」暗中統治。每當夜幕降臨、寒風裡響起清脆而詭異的鈴鐺聲，長著發光鹿角的恐怖「溫迪哥部隊」便會傾巢而出，在漆黑的山道與巷弄間巡邏捕獵！凡是入夜後流落街頭、未能躲進安全屋簷下的人，一經溫迪哥發現即會當場被捕，押送往大學站旁的「監獄反省室」嚴加看管。',
    multiline: true,
  },
  {
    key: 'home__story_pre_ch3_title',
    category: 'home',
    section: '遊戲背景（上半場）',
    label: '第三章標題',
    defaultValue: '🔥 生路・日間解謎與煙囪屋求生',
  },
  {
    key: 'home__story_pre_ch3_body',
    category: 'home',
    section: '遊戲背景（上半場）',
    label: '第三章內文',
    defaultValue:
      '黑夜來臨前，白晝是你們唯一的喘息與生機。你們必須於日間冒險探索山村五處據點，聯手破解前人遺留的機關與謎題，賺取「薑餅幣」、神秘技能卡與失落線索，並前往「炎公雪具」添置保命道具。每逢黃昏，全村唯有五間「煙囪屋」會點燃溫暖爐火，每屋卻僅有四個床位——唯有及早趕往競投僅有的溫暖席位，方能在漫漫寒夜中存活下來！',
    multiline: true,
  },
  {
    key: 'home__story_pre_ch4_title',
    category: 'home',
    section: '遊戲背景（上半場）',
    label: '第四章標題',
    defaultValue: '🧭 懸念・拼湊真相，逃離極地山村',
  },
  {
    key: 'home__story_pre_ch4_body',
    category: 'home',
    section: '遊戲背景（上半場）',
    label: '第四章內文',
    defaultValue:
      '散落在山村各處的殘破報紙與零散線索，正悄悄勾勒出一個被掩蓋已久的秘密。活過寒夜、善用每一次合作與交易，在真假難辨的傳聞裡逐步拼湊失去的記憶，找出逃離極地山村的方法！',
    multiline: true,
  },

  // --- 遊戲背景（下半場） ---
  {
    key: 'home__story_post_summary_1',
    category: 'home',
    section: '遊戲背景（下半場真相）',
    label: '30 秒速覽 ①',
    defaultValue: '忘憂魔法失效：這裡是聖誕老人的「極地惡童感化村」，立即刮卡確認紅／藍陣營。',
    postTwist: true,
    multiline: true,
  },
  {
    key: 'home__story_post_summary_2',
    category: 'home',
    section: '遊戲背景（下半場真相）',
    label: '30 秒速覽 ②',
    defaultValue: '5 處據點由 +1 起步：紅隊拉低結界（−）擴充座位，藍隊單人高倍加固（＋）守 ≥3 點即勝。',
    postTwist: true,
    multiline: true,
  },
  {
    key: 'home__story_post_summary_3',
    category: 'home',
    section: '遊戲背景（下半場真相）',
    label: '30 秒速覽 ③',
    defaultValue: '第 4 回合決戰大學站 Inno 330，紅隊憑 2 件部件（缺 1 補 8 幣）搶奪限額雪橇逃離！',
    postTwist: true,
    multiline: true,
  },
  {
    key: 'home__story_post_ch1_title',
    category: 'home',
    section: '遊戲背景（下半場真相）',
    label: '真相第一章標題',
    defaultValue: '🎄 真相揭曉・極地惡童感化村',
    postTwist: true,
  },
  {
    key: 'home__story_post_ch1_body',
    category: 'home',
    section: '遊戲背景（下半場真相）',
    label: '真相第一章內文',
    defaultValue:
      '忘憂魔法徹底失效！這裡從來不是「血腥老翁」的牢籠，而是慈悲的聖誕老人親手建立的「極地惡童感化村」，專門收容史上最頑劣的壞細路。聖誕老人不忍懲罰，便施展溫柔的「忘憂魔法」抹去眾人的惡行記憶，希望讓大家在雪村互助求生之中重新學懂善良與合作。',
    postTwist: true,
    multiline: true,
  },
  {
    key: 'home__story_post_ch2_title',
    category: 'home',
    section: '遊戲背景（下半場真相）',
    label: '真相第二章標題',
    defaultValue: '🦌 結界鬆動・神聖馴鹿巡邏隊',
    postTwist: true,
  },
  {
    key: 'home__story_post_ch2_body',
    category: 'home',
    section: '遊戲背景（下半場真相）',
    label: '真相第二章內文',
    defaultValue: `然而今年魔力減弱、封印結界日漸鬆動！你們聞風喪膽的「溫迪哥部隊」，實為對聖誕老人忠心耿耿的「神聖馴鹿巡邏隊」；而你們日間在五處據點破解的謎題，竟一直在悄悄削弱並破壞鎮壓感化村的守護結界！隨著記憶湧回，全村 ${OFFICIAL_PLAYER_COUNT} 人正式分裂為兩大陣營：`,
    postTwist: true,
    multiline: true,
  },
  {
    key: 'home__faction_red_title',
    category: 'home',
    section: '遊戲背景（下半場陣營）',
    label: '紅隊名稱',
    defaultValue: '🔴 紅隊「壞細路」',
    postTwist: true,
  },
  {
    key: 'home__faction_red_count',
    category: 'home',
    section: '遊戲背景（下半場陣營）',
    label: '紅隊人數標籤',
    defaultValue: `${OFFICIAL_RED_COUNT} 名玩家`,
    postTwist: true,
  },
  {
    key: 'home__faction_red_body',
    category: 'home',
    section: '遊戲背景（下半場陣營）',
    label: '紅隊目標說明',
    defaultValue: '拉低據點結界（−）擴充雪橇座位，第 4 回合湊齊 2 件雪橇部件逃離感化村！',
    postTwist: true,
    multiline: true,
  },
  {
    key: 'home__faction_blue_title',
    category: 'home',
    section: '遊戲背景（下半場陣營）',
    label: '藍隊名稱',
    defaultValue: '🔵 藍隊「洗心者」',
    postTwist: true,
  },
  {
    key: 'home__faction_blue_count',
    category: 'home',
    section: '遊戲背景（下半場陣營）',
    label: '藍隊人數標籤',
    defaultValue: `${OFFICIAL_BLUE_COUNT} 名玩家`,
    postTwist: true,
  },
  {
    key: 'home__faction_blue_body',
    category: 'home',
    section: '遊戲背景（下半場陣營）',
    label: '藍隊目標說明',
    defaultValue: '各自單獨投幣享高倍率加固封印（＋），終局守住 3 個以上據點（>0）即全員勝利！',
    postTwist: true,
    multiline: true,
  },
  {
    key: 'home__story_post_rules_body',
    category: 'home',
    section: '遊戲背景（下半場真相）',
    label: '下半場新規速覽',
    defaultValue: '5 處據點由 +1 起步，紅藍暗箱投幣拔河並即時領取金色榮譽貼紙（+2 分）；第 4 回合依紅隊佔點數決定大學站雪橇座位（3／8／14／無限席）。',
    postTwist: true,
    multiline: true,
  },

  // --- 山村輿圖與規則 ---
  {
    key: 'home__map_shop_title',
    category: 'home',
    section: '山村輿圖',
    label: '商店標題',
    defaultValue: '🛍️ 商店「炎公雪具」・龐萬倫學生中心 202 室',
  },
  {
    key: 'home__map_shop_desc',
    category: 'home',
    section: '山村輿圖',
    label: '商店說明',
    defaultValue: '位於崇基湖畔；僅於日間營業，黃昏一到即封館。發售紅、綠、紫三色高階禮物袋（每袋 6 幣）。',
    multiline: true,
  },
  {
    key: 'home__map_jail_desc_pre',
    category: 'home',
    section: '山村輿圖',
    label: '反省室說明（上半場）',
    defaultValue: '夜晚流落街頭被捕者將被押送至此看管；下輪日間開局首 15 分鐘為越獄空窗期，可解題自救或待同伴營救。',
    multiline: true,
  },
  {
    key: 'home__map_jail_desc_post',
    category: 'home',
    section: '山村輿圖',
    label: '反省室／雪橇說明（下半場）',
    defaultValue: '夜晚被捕將押送至此，下輪日間開局首 15 分鐘開放越獄；第 4 回合終局決戰於此驗票登乘極地雪橇！',
    postTwist: true,
    multiline: true,
  },
  {
    key: 'home__map_green_desc',
    category: 'home',
    section: '山村輿圖',
    label: '綠線日間捷徑說明',
    defaultValue: '小橋流水、善衡／范克廉電梯與指定連接階梯僅供日間使用，黃昏暗拍後全面禁止通行。',
    multiline: true,
  },
  {
    key: 'home__map_gold_desc',
    category: 'home',
    section: '山村輿圖',
    label: '金線主幹道說明',
    defaultValue: '全場日夜皆可合法步行通行；夜晚躲避追捕時請留意路面安全。',
    multiline: true,
  },
  {
    key: 'home__map_red_desc',
    category: 'home',
    section: '山村輿圖',
    label: '紅線禁令說明',
    defaultValue: '活動全程嚴禁乘搭中大校巴或任何交通工具；夜晚嚴禁躲進洗手間或未開放建築物內。',
    multiline: true,
  },
  {
    key: 'home__rules_team_body',
    category: 'home',
    section: '規則速查',
    label: '組隊與紅黑字規則內文',
    defaultValue: '第 1 回合固定 5 人一隊探索；第 2 回合起全面開放自由組隊、拆夥與私下交易薑餅幣／道具。凡道具卡上印有「紅字指令」者均具強制約束力，黑字敘述則可依現場協議運用。',
    multiline: true,
  },

  // ==================== 各功能頁面標題與說明 ====================
  {
    key: 'page__puzzles__eyebrow',
    category: 'pages',
    section: '進行任務頁',
    label: '頁首小標',
    defaultValue: '聖誕極地山村・據點解謎入口',
  },
  {
    key: 'page__puzzles__title',
    category: 'pages',
    section: '進行任務頁',
    label: '主標題',
    defaultValue: '掃碼或輸入題目編號',
  },
  {
    key: 'page__puzzles__scan_desc',
    category: 'pages',
    section: '進行任務頁',
    label: '掃碼區說明',
    defaultValue: '對準題紙角落的 QR Code 掃描即可自動解析題號並進入限時作答畫面；通關後會顯示一次性兌獎 QR 畫面（測試任務 T000 亦會自動寫入線索）。',
    multiline: true,
  },
  {
    key: 'page__area__title',
    category: 'pages',
    section: '據點現況頁',
    label: '頁面標題',
    defaultValue: '據點現況',
  },
  {
    key: 'page__announcements__title',
    category: 'pages',
    section: '公告欄',
    label: '頁面標題',
    defaultValue: '公告欄',
  },
  {
    key: 'page__announcements__desc_player',
    category: 'pages',
    section: '公告欄',
    label: '玩家端說明文案',
    defaultValue: '所有全場廣播、事件通知與臨時安排會即時顯示於此，請定時留意置頂訊息。',
    multiline: true,
  },
  {
    key: 'page__clues__title',
    category: 'pages',
    section: '個人線索簿',
    label: '頁面標題',
    defaultValue: '📖 我的個人線索簿',
  },
  {
    key: 'page__clues__intro',
    category: 'pages',
    section: '個人線索簿',
    label: '頁面引導說明',
    defaultValue: '完成現場指定任務並取得驗證碼後，在此核對身分與輸入驗證碼即可收藏你的專屬線索卡片。',
    multiline: true,
  },
  {
    key: 'page__items__status_desc',
    category: 'pages',
    section: '獨立道具頁',
    label: '2.1 查驗狀態說明',
    defaultValue: '不限持有人，任何玩家皆可輸入卡面公開驗證碼（Public Code）查驗道具目前是否有效；如為雙碼實體卡，私密核銷碼請於「2.2 使用道具」輸入。為保護情報，此頁僅顯示可使用或已失效。',
    multiline: true,
  },
  {
    key: 'page__items__use_desc',
    category: 'pages',
    section: '獨立道具頁',
    label: '2.2 使用道具說明',
    defaultValue: '首次認領尚未發放（UNCLAIMED）道具時將自動登記；玩家之間請直接以實體卡交易道具，取得實體卡私碼後即可於此載入使用，並即時向目標玩家（面對面／遠端）出示結算畫面。',
    multiline: true,
  },
  {
    key: 'page__snitch__title',
    category: 'pages',
    section: '篤灰頁',
    label: '頁面標題',
    defaultValue: '篤灰・陣營指認',
  },
  {
    key: 'page__snitch__bind_desc',
    category: 'pages',
    section: '篤灰頁',
    label: '綁定引導說明',
    defaultValue: '篤灰機會與你的村民證綁定並受雲端鎖定，全場僅限使用一次。',
    multiline: true,
  },
];

const LORE_CATALOG_ITEMS: SiteCopyCatalogItem[] = [
  ...INITIAL_CHECKPOINTS.flatMap((cp): SiteCopyCatalogItem[] => [
    {
      key: `lore__cp_${cp.id}_name`,
      category: 'lore',
      section: `據點 0${cp.id}`,
      label: `據點 ${cp.id} 名稱`,
      defaultValue: cp.name,
    },
    {
      key: `lore__cp_${cp.id}_location`,
      category: 'lore',
      section: `據點 0${cp.id}`,
      label: `據點 ${cp.id} 地點範圍`,
      defaultValue: cp.location,
      multiline: true,
    },
  ]),
  ...OMEN_CARDS.flatMap((card): SiteCopyCatalogItem[] => [
    {
      key: `lore__omen_${card.id}_title`,
      category: 'lore',
      section: `異星噩兆事件卡（${card.id.toUpperCase()}）`,
      label: '事件卡標題',
      defaultValue: card.title,
    },
    {
      key: `lore__omen_${card.id}_effect`,
      category: 'lore',
      section: `異星噩兆事件卡（${card.id.toUpperCase()}）`,
      label: '事件卡效果內文',
      defaultValue: card.effect,
      multiline: true,
    },
  ]),
  ...ASYMMETRIC_CONTROL_TABLE.flatMap((row, idx): SiteCopyCatalogItem[] => [
    {
      key: `lore__ctrl_${idx}_role`,
      category: 'lore',
      section: `暗箱佔點效率表 #${idx + 1}`,
      label: '身份／操作方式',
      defaultValue: row.role,
      postTwist: true,
    },
    {
      key: `lore__ctrl_${idx}_cost`,
      category: 'lore',
      section: `暗箱佔點效率表 #${idx + 1}`,
      label: '所需代價',
      defaultValue: row.cost,
      postTwist: true,
    },
    {
      key: `lore__ctrl_${idx}_effect`,
      category: 'lore',
      section: `暗箱佔點效率表 #${idx + 1}`,
      label: '結界增減效果',
      defaultValue: row.effect,
      postTwist: true,
    },
    {
      key: `lore__ctrl_${idx}_note`,
      category: 'lore',
      section: `暗箱佔點效率表 #${idx + 1}`,
      label: '備註說明',
      defaultValue: row.note,
      postTwist: true,
      multiline: true,
    },
  ]),
];

const TIMELINE_CATALOG_ITEMS: SiteCopyCatalogItem[] = TIMELINE_STEPS.flatMap(
  (step): SiteCopyCatalogItem[] => [
    {
      key: `timeline__${step.id.replace(/[^a-zA-Z0-9_-]/g, '_')}__phaseLabel`,
      category: 'timeline',
      section: `${step.roundLabel}（${step.id}）`,
      label: '時段標題',
      defaultValue: step.phaseLabel,
      postTwist: step.isTwistOrAfter,
    },
    {
      key: `timeline__${step.id.replace(/[^a-zA-Z0-9_-]/g, '_')}__meetingClock`,
      category: 'timeline',
      section: `${step.roundLabel}（${step.id}）`,
      label: '官方時間表區間',
      defaultValue: step.meetingClock,
      postTwist: step.isTwistOrAfter,
    },
    {
      key: `timeline__${step.id.replace(/[^a-zA-Z0-9_-]/g, '_')}__summary`,
      category: 'timeline',
      section: `${step.roundLabel}（${step.id}）`,
      label: '回合簡述',
      defaultValue: step.summary,
      postTwist: step.isTwistOrAfter,
      multiline: true,
    },
    {
      key: `timeline__${step.id.replace(/[^a-zA-Z0-9_-]/g, '_')}__broadcast`,
      category: 'timeline',
      section: `${step.roundLabel}（${step.id}）`,
      label: 'GM 一鍵廣播範本',
      defaultValue: step.broadcastTemplate,
      postTwist: step.isTwistOrAfter,
      multiline: true,
    },
  ],
);

export const SITE_COPY_CATALOG: SiteCopyCatalogItem[] = [
  ...STATIC_CATALOG_ITEMS,
  ...LORE_CATALOG_ITEMS,
  ...TIMELINE_CATALOG_ITEMS,
];

export const SITE_COPY_MAP: Record<string, SiteCopyCatalogItem> = Object.fromEntries(
  SITE_COPY_CATALOG.map((item) => [item.key, item]),
);

export function getCatalogDefault(key: string, fallback = ''): string {
  return SITE_COPY_MAP[key]?.defaultValue ?? fallback;
}
