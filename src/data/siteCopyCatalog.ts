import { TIMELINE_STEPS } from './handbook';
import { ASYMMETRIC_CONTROL_TABLE, INITIAL_CHECKPOINTS, OMEN_CARDS } from './lore';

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

  // --- 遊戲背景（上半場） ---
  {
    key: 'home__story_pre_summary_1',
    category: 'home',
    section: '遊戲背景（上半場）',
    label: '30 秒速覽 ①',
    defaultValue:
      '日間 40 分鐘探索 5 處據點解題賺「薑餅幣」、實體道具卡與自動入冊的電子線索（第 1 回合固定 5 人組隊，第 2 回合起 1–5 人自由組隊），並到龐萬倫 202「炎公雪具」選購道具。',
    multiline: true,
  },
  {
    key: 'home__story_pre_summary_2',
    category: 'home',
    section: '遊戲背景（上半場）',
    label: '30 秒速覽 ②',
    defaultValue:
      '黃昏（5 分鐘入住＋3 分鐘緩衝）趕往 5 間「煙囪屋」領籌暗拍安全床位，每屋僅 3 床（全場 15 床）；落選者享 3 分鐘逃生緩衝撤往主幹道。',
    multiline: true,
  },
  {
    key: 'home__story_pre_summary_3',
    category: 'home',
    section: '遊戲背景（上半場）',
    label: '30 秒速覽 ③',
    defaultValue:
      '入夜（10 分鐘追逐＋2 分鐘轉場）沿 1 號校巴主幹道避開「溫迪哥部隊」夜巡；被捕須高舉「押送中」證，並於下輪日間赴大學站 Inno 330 反省室報到服刑（解填字可減刑）。',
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
      '刺骨寒風拍打著結霜的木窗，你與眾人一覺醒來全數失憶，發現自己被困於大雪封山、與世隔絕的「極地山村」。腦海一片空白，無人記得自己為何流落此地，只知道眼前白茫茫的山嶺與殘舊木屋之間，暗藏著令人不安的異象……',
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
      '山村傳說這片極寒之地由冷酷無情的「血腥老翁」暗中統治。每逢入夜、四條山道大雪封山，長有發光鹿角的恐怖「溫迪哥部隊」便會傾巢而出，沿主幹道分段巡邏捕獵！凡流落街頭被捕之人須全程高舉「押送中」標示證，並於下一輪日間尚餘足夠刑期前赴大學站 Inno 330「反省室（監獄）」報到（保底 10 分鐘＋$5，破解縱橫填字可即減 10 分鐘刑期）。',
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
      '白晝 40 分鐘是探索與求生的唯一時段（第 1 回合固定 5 人同行，第 2 回合起可 1–5 人自由拆夥結盟）：走訪五處據點限時 5 分鐘解題（每點每輪限訪 1 次），賺取「薑餅幣」、實體道具卡與自動保存的網上電子線索，並前往龐萬倫 202「炎公雪具」（公開貨架 7 件）添置道具。每逢黃昏，五處據點同步化身為「煙囪屋」，每屋僅設 3 個床位（全場共 15 床）——首 5 分鐘領籌暗拍留宿，落選者須把握 3 分鐘逃生緩衝撤入主幹道熬過寒夜！',
    multiline: true,
  },
  {
    key: 'home__story_pre_ch4_title',
    category: 'home',
    section: '遊戲背景（上半場）',
    label: '第四章標題',
    defaultValue: '🧭 懸念・拼湊記憶，找出逃離之路',
  },
  {
    key: 'home__story_pre_ch4_body',
    category: 'home',
    section: '遊戲背景（上半場）',
    label: '第四章內文',
    defaultValue:
      '散落在山村各處的電子線索、神秘暗語與零碎傳聞，正悄悄勾勒出一個被掩蓋已久的秘密。活過寒夜、善用每一次合作與交易，逐步尋回失去的記憶，找出逃離極地山村的方法！',
    multiline: true,
  },

  // --- 遊戲背景（下半場） ---
  {
    key: 'home__story_post_summary_1',
    category: 'home',
    section: '遊戲背景（下半場真相）',
    label: '30 秒速覽 ①',
    defaultValue:
      '記憶迷霧散去！這裡實為聖誕老人設立的「極地感化村」——立即刮開身份卡，確認自己屬於紅隊「壞小孩」或藍隊「乖孩子」（紅藍比例約 2:1）。',
    postTwist: true,
    multiline: true,
  },
  {
    key: 'home__story_post_summary_2',
    category: 'home',
    section: '遊戲背景（下半場真相）',
    label: '30 秒速覽 ②',
    defaultValue:
      '5 處據點翻轉為「封印魔法陣」（0 分中立起步，範圍 −10 至 +10），採組隊申報＋「混藍全劫」投幣拔河（單次上限 3 格）；戰況每 10 分鐘自動於網頁更新。',
    postTwist: true,
    multiline: true,
  },
  {
    key: 'home__story_post_summary_3',
    category: 'home',
    section: '遊戲背景（下半場真相）',
    label: '30 秒速覽 ③',
    defaultValue:
      '每推動 1 格即獲 2 張金色榮譽貼紙（每張 +1 分）；第 4 回合不設黃昏與夜間，終局佔領 3 個或以上據點一方奪得團隊勝利——而暗藏山村各處的秘密線索，或許還指向意想不到的逆轉與退路……',
    postTwist: true,
    multiline: true,
  },
  {
    key: 'home__story_post_ch1_title',
    category: 'home',
    section: '遊戲背景（下半場真相）',
    label: '真相第一章標題',
    defaultValue: '🎄 真相揭曉・極地感化村與現實污染',
    postTwist: true,
  },
  {
    key: 'home__story_post_ch1_body',
    category: 'home',
    section: '遊戲背景（下半場真相）',
    label: '真相第一章內文',
    defaultValue:
      '記憶迷霧徹底散去！「極地山村」從來不是「血腥老翁」的牢籠，而是慈悲的聖誕老人親手設立的「極地感化村」，專門收容史上最頑劣的「壞小孩」（聖誕惡魔爪牙）。上個聖誕，聖誕老人擊敗突襲村落的聖誕惡魔「坎卜斯」並將其封印於大冰湖底，卻因此重傷力衰。',
    postTwist: true,
    multiline: true,
  },
  {
    key: 'home__story_post_ch2_title',
    category: 'home',
    section: '遊戲背景（下半場真相）',
    label: '真相第二章標題',
    defaultValue: '🦌 封印鬆動・神聖馴鹿巡邏隊',
    postTwist: true,
  },
  {
    key: 'home__story_post_ch2_body',
    category: 'home',
    section: '遊戲背景（下半場真相）',
    label: '真相第二章內文',
    defaultValue:
      '今年惡魔勢力暗中偷襲令湖底封印鬆動，湧出的魔力造成「現實污染」，使溫馨山村在眾人眼中扭曲成血腥孤村——聖誕老人被誤認為「血腥老翁」，忠心守護山村的「神聖馴鹿巡邏隊」則被誤認為「溫迪哥部隊」。忘憂魔法與現實污染對撞的迷霧如今散去，眾人終於記起真正本心，正式分裂為兩大陣營：',
    postTwist: true,
    multiline: true,
  },
  {
    key: 'home__faction_red_title',
    category: 'home',
    section: '遊戲背景（下半場陣營）',
    label: '紅隊名稱',
    defaultValue: '🔴 紅隊「壞小孩」',
    postTwist: true,
  },
  {
    key: 'home__faction_red_count',
    category: 'home',
    section: '遊戲背景（下半場陣營）',
    label: '紅隊人數標籤',
    defaultValue: '多數陣營（比例 2:1）',
    postTwist: true,
  },
  {
    key: 'home__faction_red_body',
    category: 'home',
    section: '遊戲背景（下半場陣營）',
    label: '紅隊目標說明',
    defaultValue:
      '本性難移！協力拉低據點封印結界（−），終局佔領 3 個或以上據點（< 0）衝破感化村枷鎖；同時留意散落各處的隱秘線索，為自己謀求脫身之計！',
    postTwist: true,
    multiline: true,
  },
  {
    key: 'home__faction_blue_title',
    category: 'home',
    section: '遊戲背景（下半場陣營）',
    label: '藍隊名稱',
    defaultValue: '🔵 藍隊「乖孩子」',
    postTwist: true,
  },
  {
    key: 'home__faction_blue_count',
    category: 'home',
    section: '遊戲背景（下半場陣營）',
    label: '藍隊人數標籤',
    defaultValue: '少數陣營（比例 1:2）',
    postTwist: true,
  },
  {
    key: 'home__faction_blue_body',
    category: 'home',
    section: '遊戲背景（下半場陣營）',
    label: '藍隊目標說明',
    defaultValue:
      '真心悔改覺醒！善用單人投幣與「混藍全劫」機制加固封印（＋），終局守住 3 個或以上據點（> 0）即奪得團隊與個人勝利！',
    postTwist: true,
    multiline: true,
  },
  {
    key: 'home__story_post_rules_body',
    category: 'home',
    section: '遊戲背景（下半場真相）',
    label: '下半場新規速覽',
    defaultValue:
      '5 處據點翻轉為「封印魔法陣」（0 分中立起步，範圍 −10 至 +10），採組隊申報＋「混藍全劫」投幣拔河（3–5 人每 2 幣推 1 格、1–2 人每 3 幣推 1 格、藍隊單人每 2 幣推 1 格；只要隊伍含藍隊即全轉為藍方 +1 格，單次上限 3 格）。每推動 1 格獲發 2 張金色榮譽貼紙（每張 +1 分），戰況每 10 分鐘整點於網頁刷新；第 4 回合不設黃昏與夜間，展開終局總決戰！',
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
    defaultValue: '對準題紙角落的 QR Code 掃描即可自動解析題號並進入限時作答畫面；通關後會顯示任務完成兌獎畫面（測試任務 T000 亦會自動寫入線索）。',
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
    defaultValue: '無須綁定持有者，任何已登入玩家輸入卡片私密核銷碼即可於「持有者私密預覽」檢視剩餘次數，再開啟隱藏次數的全螢幕彈窗展示給目標玩家／關主按下「已確定」完成扣次。',
    multiline: true,
  },
  {
    key: 'page__snitch__title',
    category: 'pages',
    section: '陣營指認頁',
    label: '頁面標題',
    defaultValue: '陣營指認',
  },
  {
    key: 'page__snitch__bind_desc',
    category: 'pages',
    section: '陣營指認頁',
    label: '綁定引導說明',
    defaultValue: '陣營指認機會與你的村民證綁定並受雲端鎖定，全場僅限使用一次。',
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
