/**
 * 《聖誕極地山村》互動規則書與工作人員第一至第四回合行動手冊核心資料層
 * 整合：12/8《規則總覽（工作人員完整版）》× 9/12《會議紀錄》×《道具/物資List》
 */

export type RoundId = 'r1' | 'r2' | 'twist' | 'r3' | 'r4';
export type PhaseKind = 'day' | 'dusk1' | 'dusk2' | 'night' | 'dawn' | 'twist' | 'final1' | 'final2';
export type PlayerFactionView = 'unknown' | 'red' | 'blue';
export type PlayerNightStatus = 'housed' | 'roaming' | 'jailed';

export type StaffRoleId =
  | 'command'
  | 'shop'
  | 'cp_upper'
  | 'cp_lower'
  | 'jailer';

export interface TimelineStep {
  id: string;
  roundId: RoundId;
  roundLabel: string;
  phaseKind: PhaseKind;
  phaseLabel: string;
  meetingClock: string;
  defaultMinutes: number;
  extendedDayMinutes?: number; // 9/12 會議待議：日間增至 40 分鐘
  isTwistOrAfter: boolean;
  summary: string;
  broadcastTemplate: string;
}

export const TIMELINE_STEPS: TimelineStep[] = [
  {
    id: 'r1-day',
    roundId: 'r1',
    roundLabel: '第一回合 (Day 1)',
    phaseKind: 'day',
    phaseLabel: '日間・查山訪村',
    meetingClock: '14:00–14:30',
    defaultMinutes: 30,
    extendedDayMinutes: 40,
    isTwistOrAfter: false,
    summary: '固定 6 隊 × 5 人集體行動！跑據點 1–5 解謎賺薑餅幣／技能卡／線索，逛龐萬倫 202「炎公雪具」。',
    broadcastTemplate:
      '❄️【極地山村・第一回合 日間開始】\n暴雪暫歇，村落探索開啟（30 分鐘）！\n• 請以固定 5 人小隊集體行動，前往據點 1–5 解謎賺取薑餅幣與線索\n• 龐萬倫 202「炎公雪具」現已營業（黃昏即封館）\n• 全程嚴禁乘搭校巴，官方捷徑現已開放！',
  },
  {
    id: 'r1-dusk1',
    roundId: 'r1',
    roundLabel: '第一回合 (Day 1)',
    phaseKind: 'dusk1',
    phaseLabel: '黃昏 1・移動報到',
    meetingClock: '14:30–14:35',
    defaultMinutes: 5,
    isTwistOrAfter: false,
    summary: '天色轉暗！商店即時封館，全員趕赴 5 間煙囪屋領取「排隊籌號」（每屋僅 4 席）。',
    broadcastTemplate:
      '🌇【極地山村・黃昏 1 降臨】\n龐萬倫 202「炎公雪具」現已打烊封館！\n請所有村民立即移動至心儀之煙囪屋（據點 1–5）向關主領取「排隊籌號」。每屋僅 4 個安全床位，同價者按籌號先到先得！',
  },
  {
    id: 'r1-dusk2',
    roundId: 'r1',
    roundLabel: '第一回合 (Day 1)',
    phaseKind: 'dusk2',
    phaseLabel: '黃昏 2・暗拍與逃生緩衝',
    meetingClock: '14:35–14:40',
    defaultMinutes: 5,
    isTwistOrAfter: false,
    summary: '同步攥幣亮牌暗拍前 4 名入住！落選者不扣幣，須於最後 2 分鐘逃生緩衝撤離散入主幹道。',
    broadcastTemplate:
      '🔥【極地山村・黃昏 2 煙囪屋暗拍】\n各煙囪屋即將截止入場並進行同步亮牌暗拍！\n拍賣落選者無須扣幣，請於隨即展開之 2 分鐘逃生緩衝內迅速散入戶外主幹道，溫迪哥部隊即將出動！',
  },
  {
    id: 'r1-night',
    roundId: 'r1',
    roundLabel: '第一回合 (Day 1)',
    phaseKind: 'night',
    phaseLabel: '夜間・爐邊夜話／風雪亡命',
    meetingClock: '14:40–14:50',
    defaultMinutes: 10,
    isTwistOrAfter: false,
    summary: '大雪封山！留宿者屋內安全交換情報；遊蕩者僅可用 1 號校巴幹道避開溫迪哥 1x 閃光拍照捕獲。',
    broadcastTemplate:
      '🦌【極地山村・第一夜降臨】\n大雪封山，所有捷徑與室內區域已封鎖！溫迪哥部隊正式巡邏！\n• 留宿者：屋內安全休息、自由交易與交換情報\n• 遊蕩者：僅可於 1 號校巴幹道躲避，禁樓梯奔跑／躲廁所／入室內\n• 被捕者：請立即高舉「押送中」步行往大學站 Inno 330 報到！',
  },
  {
    id: 'r1-dawn',
    roundId: 'r1',
    roundLabel: '第一回合 (Day 1)',
    phaseKind: 'dawn',
    phaseLabel: '破曉・市場行情與噩兆',
    meetingClock: '14:50–15:00',
    defaultMinutes: 3,
    isTwistOrAfter: false,
    summary: '巡邏結束！司令台公佈 5 屋最低成交價與異星噩兆；反省室囚犯展開 15 分鐘越獄倒數。',
    broadcastTemplate:
      '🌅【極地山村・第一回合 破曉】\n晨曦初現，溫迪哥部隊已撤退！\n• 反省室囚犯現正式開始 15 分鐘解謎越獄\n• 即將公佈昨晚 5 間煙囪屋最低成交價及本輪「異星噩兆」\n• 準備迎接第二回合：自由組隊即將開放！',
  },
  {
    id: 'r2-day',
    roundId: 'r2',
    roundLabel: '第二回合 (Day 2)',
    phaseKind: 'day',
    phaseLabel: '日間・自由組隊探索',
    meetingClock: '15:00–15:30',
    defaultMinutes: 30,
    extendedDayMinutes: 40,
    isTwistOrAfter: false,
    summary: '全面開放自由組隊（1–5 人不拘）！深入探索據點謎題、交換線索並拼湊山村秘密。',
    broadcastTemplate:
      '❄️【極地山村・第二回合 日間開始】\n本回合起全面開放「自由組隊」（1–5 人不拘，可拆夥、結盟、跳槽或獨行，無須申報）！\n• 薑餅幣全歸個人，容許隨時私下交易與拆帳\n• 龐萬倫 202「炎公雪具」與官方捷徑已重新開放！',
  },
  {
    id: 'r2-dusk1',
    roundId: 'r2',
    roundLabel: '第二回合 (Day 2)',
    phaseKind: 'dusk1',
    phaseLabel: '黃昏 1・移動報到',
    meetingClock: '15:30–15:35',
    defaultMinutes: 5,
    isTwistOrAfter: false,
    summary: '參考首晚暗拍行情，自由挑選煙囪屋領取排隊籌號；商店封館。',
    broadcastTemplate:
      '🌇【極地山村・第二回合 黃昏 1】\n商店「炎公雪具」準時封館！請各村民前往煙囪屋領取第 2 晚排隊籌號。',
  },
  {
    id: 'r2-dusk2',
    roundId: 'r2',
    roundLabel: '第二回合 (Day 2)',
    phaseKind: 'dusk2',
    phaseLabel: '黃昏 2・暗拍與逃生緩衝',
    meetingClock: '15:35–15:40',
    defaultMinutes: 5,
    isTwistOrAfter: false,
    summary: '第 2 晚暗拍開標！落選者 2 分鐘逃生緩衝撤離。',
    broadcastTemplate:
      '🔥【極地山村・第二回合 黃昏 2 暗拍】\n第 2 晚同步亮牌暗拍開始！落選者請把握 2 分鐘逃生緩衝撤離至戶外主幹道。',
  },
  {
    id: 'r2-night',
    roundId: 'r2',
    roundLabel: '第二回合 (Day 2)',
    phaseKind: 'night',
    phaseLabel: '夜間・第二夜巡邏',
    meetingClock: '15:40–15:50',
    defaultMinutes: 10,
    isTwistOrAfter: false,
    summary: '第二夜降臨！留宿者交換線索；戶外遊蕩者沿主幹道躲避巡邏。',
    broadcastTemplate:
      '🦌【極地山村・第二夜降臨】\n大雪封山，溫迪哥部隊再次出動！遊蕩者僅可沿 1 號校巴幹道避戰，被捕請高舉「押送中」前往 Inno 330。',
  },
  {
    id: 'r2-dawn',
    roundId: 'r2',
    roundLabel: '第二回合 (Day 2)',
    phaseKind: 'dawn',
    phaseLabel: '破曉・第二夜行情與噩兆',
    meetingClock: '15:50–15:53',
    defaultMinutes: 3,
    isTwistOrAfter: false,
    summary: '公佈第 2 晚各煙囪屋行情與本輪異星噩兆，留意司令台最新廣播指示。',
    broadcastTemplate:
      '🌅【極地山村・第二回合 破曉】\n夜巡結束！即將公佈昨晚 5 間煙囪屋最低成交價與本輪「異星噩兆」，請全體村民留意司令台最新廣播指示！',
  },
  {
    id: 'twist',
    roundId: 'twist',
    roundLabel: '㊙️ 中場反轉',
    phaseKind: 'twist',
    phaseLabel: '真相揭曉・同步刮卡',
    meetingClock: '15:53–16:03',
    defaultMinutes: 10,
    isTwistOrAfter: true,
    summary: '揭曉「極地惡童感化村」與神聖馴鹿真相！全員同步刮開銀色身份卡（20 紅 vs 10 藍）並重組。',
    broadcastTemplate:
      '🎄⚡【緊急廣播・忘憂魔法失效！極地山村真相揭曉】\n這裡從來不是牢籠，而是聖誕老人設立的「極地惡童感化村」！\n「溫迪哥部隊」實為忠心耿耿的神聖馴鹿巡邏隊；你們日間破解機關，其實一直在破壞鎮壓惡魔的結界！\n\n🔔 請全體玩家立即刮開銀色身份卡確認真實陣營：\n• 🔴 紅隊「壞細路」（20人）：拉低據點結界（−）並搶奪 Round 4 大學站雪橇逃離！\n• 🔵 藍隊「洗心者」（10人）：加固據點封印（＋），守住 ≥3 據點全員勝利！\n\n📱 請前往網頁版手冊輸入解封暗號「AWAKEN」解鎖下半場規則！（10 分鐘重組時間開始）',
  },
  {
    id: 'r3-day',
    roundId: 'r3',
    roundLabel: '第三回合 (Day 3)',
    phaseKind: 'day',
    phaseLabel: '日間・願力匯聚＋封印拔河',
    meetingClock: '16:00–16:30',
    defaultMinutes: 30,
    extendedDayMinutes: 40,
    isTwistOrAfter: true,
    summary: '5 據點翻轉為封印魔法陣（初值 +1）；高資源「願力匯聚」解封；紅隊搜集雪橇部件，紅藍暗箱拔河！',
    broadcastTemplate:
      '✨【極地惡童感化村・第三回合 日間開始】\n• 5 個據點已翻轉為「封印魔法陣」，全部由 +1（藍隊略優）起步！\n• 高資源題「願力匯聚」取代「憶念迴響」（1–2 人每人 6 幣／3–5 人共 32 幣）\n• 據點投幣每 1 幣即獲 1 張金色榮譽貼紙（終局雙倍 +2 分）\n• 紅隊別忘了搜集 2 件「雪橇部件」備戰終局！',
  },
  {
    id: 'r3-dusk1',
    roundId: 'r3',
    roundLabel: '第三回合 (Day 3)',
    phaseKind: 'dusk1',
    phaseLabel: '黃昏 1・最後一夜報到',
    meetingClock: '16:30–16:35',
    defaultMinutes: 5,
    isTwistOrAfter: true,
    summary: '全場最後一次煙囪屋入住機會（R4 不設夜晚）！商店封館，趕赴煙囪屋領籌號。',
    broadcastTemplate:
      '🌇【第三回合・最後一晚 黃昏 1】\n本場最後一次煙囪屋入住機會（Round 4 不設黃昏與夜間）！「炎公雪具」已封館，請趕赴煙囪屋領籌號。',
  },
  {
    id: 'r3-dusk2',
    roundId: 'r3',
    roundLabel: '第三回合 (Day 3)',
    phaseKind: 'dusk2',
    phaseLabel: '黃昏 2・最後暗拍與緩衝',
    meetingClock: '16:35–16:40',
    defaultMinutes: 5,
    isTwistOrAfter: true,
    summary: '第 3 晚暗拍開標！落選者 2 分鐘逃生緩衝撤離。',
    broadcastTemplate:
      '🔥【第三回合・最後暗拍】\n最後一晚同步亮牌暗拍！落選者請於 2 分鐘逃生緩衝撤入戶外幹道。',
  },
  {
    id: 'r3-night',
    roundId: 'r3',
    roundLabel: '第三回合 (Day 3)',
    phaseKind: 'night',
    phaseLabel: '夜間・終夜神聖巡邏',
    meetingClock: '16:40–16:50',
    defaultMinutes: 10,
    isTwistOrAfter: true,
    summary: '最後一夜！紅藍最後密謀；紅鼻子隊長可亮信物行使夜行、親手逮捕或特赦！',
    broadcastTemplate:
      '🦌✨【第三回合・最後之夜降臨】\n神聖馴鹿巡邏隊展開最終夜巡！大雪封山僅開 1 號校巴幹道（註：紅隊即使刻意坐監卡位，Round 4 開局仍須親手解密碼鎖方可出獄排隊）。',
  },
  {
    id: 'r3-dawn',
    roundId: 'r3',
    roundLabel: '第三回合 (Day 3)',
    phaseKind: 'dawn',
    phaseLabel: '破曉・結界公佈與終局預告',
    meetingClock: '16:50–16:53',
    defaultMinutes: 3,
    isTwistOrAfter: true,
    summary: '公佈 5 據點即時結界值與最後噩兆！大學站極地雪橇即將解封！',
    broadcastTemplate:
      '🌅【第三回合・破曉結界播報】\n神聖馴鹿巡邏永久結束！即將公佈 5 大據點最新結界數值，大學站「極地雪橇」即將解封，準備迎接 35 分鐘終局決戰！',
  },
  {
    id: 'r4-final1',
    roundId: 'r4',
    roundLabel: '第四回合 (Day 4 終局)',
    phaseKind: 'final1',
    phaseLabel: '終局前半段 (0–15m)',
    meetingClock: '17:00–17:15',
    defaultMinutes: 15,
    isTwistOrAfter: true,
    summary: '不設黃昏與夜間！大學站極地雪橇解封驗票；山上搶點衝座位數 vs 下山排隊領順位籌！',
    broadcastTemplate:
      '🛷🔥【第四回合・終局決戰開始（總長 35 分鐘，無黃昏夜間）】\n• 大學站「極地雪橇」正式解封！出示 2 件雪橇部件（缺 1 件補 8 幣，全無 16 幣）即可向檢票員領取登車順位籌！\n• 紅隊佔點數決定總座位：0點=3席｜1點=8席｜2點=14席｜≥3點=全員無限\n• 藍隊守住 ≥3 據點即奪團隊勝利！第 15 分鐘將公佈即時結界值！',
  },
  {
    id: 'r4-final2',
    roundId: 'r4',
    roundLabel: '第四回合 (Day 4 終局)',
    phaseKind: 'final2',
    phaseLabel: '終局後半段 (15–35m)',
    meetingClock: '17:15–17:35',
    defaultMinutes: 20,
    isTwistOrAfter: true,
    summary: '最後 20 分鐘白熱化衝刺！All-in 投幣換雙倍積分貼紙，紅隊務必於 17:35 前完成大學站驗票！',
    broadcastTemplate:
      '⏳【第四回合・最後 20 分鐘總攻】\n剛剛已公佈 5 據點即時結界數值！\n• 投入據點每 1 幣可轉化為終局 +2 分榮譽貼紙\n• 尚未登車之紅隊請務必於完場鐘響前抵達大學站完成驗票！\n• 完場後請全體村民於 18:00 前返回龐萬倫 202 進行終局結算與頒獎！',
  },
];

// =============================================================================
// 1. 參加者互動引擎：「當刻我可以做什麼？」
// =============================================================================

export interface RouteStatusBadge {
  label: string;
  open: boolean;
  detail: string;
}

export interface PlayerNowGuide {
  headline: string;
  moodBadge: string;
  actions: string[];
  routeStatus: RouteStatusBadge[];
  tips: string[];
  warnings: string[];
  quickFact: string;
}

export function getPlayerNowGuide(
  step: TimelineStep,
  twistUnlocked: boolean,
  faction: PlayerFactionView,
  nightStatus: PlayerNightStatus,
): PlayerNowGuide {
  // Strict spoiler gate: never reveal twist/R3/R4 secret details before unlock
  if (step.isTwistOrAfter && !twistUnlocked) {
    return {
      headline: '🔒 後續回合機密指引尚未開放',
      moodBadge: '隨進度更新',
      actions: [
        '請先完成第一、二回合探索，並留意大會單向廣播群組。',
        '後續回合指引將隨山村進度更新並由司令台統一公佈。',
      ],
      routeStatus: [
        { label: '官方捷徑', open: true, detail: '依當前日間／夜間規則開放或封鎖' },
        { label: '校巴禁令', open: false, detail: '全程嚴禁乘搭校巴' },
      ],
      tips: ['可先切換查看「第一回合」或「第二回合」的即時行動指南。'],
      warnings: ['切勿提前刮開銀色身份卡的刮刮膜！'],
      quickFact: '後續回合指引將隨山村進度更新。',
    };
  }

  // Twist phase (unlocked)
  if (step.phaseKind === 'twist') {
    return {
      headline: '⚡ 同步刮開身份卡・10 分鐘陣營重組',
      moodBadge: '休戰轉場 10 分鐘',
      actions: [
        '立即刮開隨身身份卡的銀色刮刮膜，低調確認你是 🔴 紅隊「壞細路」還是 🔵 藍隊「洗心者」。',
        '選擇立即與原隊友分道揚鑣、各自逃散，或者不動聲色繼續潛伏於原隊伍中！',
        '閱讀下方已解封的「暗箱封印佔點」與「Round 4 極地雪橇」新規則，盤算手頭薑餅幣與道具。',
      ],
      routeStatus: [
        { label: '休戰重組期', open: true, detail: '獨立 10 分鐘，不計入日間、無追捕與暗拍' },
        { label: '5 大據點轉換', open: true, detail: '翻轉為封印魔法陣（初值 +1，範圍 -5 至 +5）' },
        { label: '校巴禁令', open: false, detail: '全程嚴禁乘搭校巴' },
      ],
      tips: [
        '紅隊（20 人）人數佔優，但終局須搶佔據點擴充雪橇座位並備齊 2 件雪橇部件登車。',
        '藍隊（10 人）人數較少，獨狼佔點享「3 幣 +2 格」加成，只需守住 ≥3 據點即全員勝利！',
      ],
      warnings: ['確認身份時請遮擋卡面，避免被身旁敵對玩家窺見！'],
      quickFact: '紅藍比例 2:1（20 紅 vs 10 藍）；「願力匯聚」將於 Round 3 取代「憶念迴響」。',
    };
  }

  // Daytime (R1, R2, R3)
  if (step.phaseKind === 'day') {
    const isR1 = step.roundId === 'r1';
    const isR2 = step.roundId === 'r2';
    const isR3 = step.roundId === 'r3';

    const actions: string[] = [];
    if (isR1) {
      actions.push('以固定 5 人小隊集體前往據點 1–5，選題類（失落村史／憶念迴響／遁逃構想）由關主盲抽，5 分鐘內解謎！');
      actions.push('3–5 人協力通關共賺 20 薑餅幣（上層據點 1、2 每人再 +1 幣）＋每人 1 張劇情線索卡＋1 張普通技能卡（3 選 1）。');
      actions.push('善用日間 30 分鐘到龐萬倫 202「炎公雪具」，回答店主 3 條二選一問題，以 6 幣選購高階禮物卡。');
    } else if (isR2) {
      actions.push('本輪起全面開放「自由組隊」（1–5 人不拘，免申報），可自由拆夥、結盟、私下交易借貸或獨行！');
      actions.push('續解三類謎題：1–2 人每人 3 幣／3–5 人共 20 幣（上層據點 1、2 每人 +1 幣），細心比對收集到的村史線索。');
      actions.push('若昨晚曾入獄，破曉已啟動 15 分鐘解謎越獄，解開 4 位數密碼鎖即可重返戰場；若持有特殊道具卡，請依卡面紅字指示操作。');
    } else if (isR3) {
      if (faction === 'red') {
        actions.push('🔴 紅隊優先：到據點 1–5 挑戰高資源題「願力匯聚」（3–5 人共 32 幣）或「遁逃構想」，同時搜集 2 件「雪橇部件」（據點各 3 件／紫袋 8 件／反省室 5 件）！');
        actions.push('🔴 暗箱解封：於關主遮擋板後投入薑餅幣（單人 2 幣 -1 格／1 分鐘內多人合投 3 幣 -2 格）或棄煤炭卡（-1 格無貼紙）；每投 1 幣換 1 張金色榮譽貼紙（+2 分）。');
        actions.push('可盤算是否於今晚留宿，或刻意於 R3 夜晚坐監搶佔大學站 Inno 330 地理先機（R4 開局仍須解鎖出獄）。');
      } else if (faction === 'blue') {
        actions.push('🔵 藍隊優先：分散游擊！挑戰「願力匯聚」（單雙人每人 6 幣）累積資金，利用「獨狼 3 幣 +2 格」優勢在暗箱鞏固 ≥3 個據點（+1 以上歸藍）！');
        actions.push('🔵 若你已覺醒為「紅鼻子隊長」，私下亮出紅鼻信物即可 2 幣推 +3 格（破單次上限），並可向司令台發動全局 1 次「隊長號令」廣播。');
        actions.push('留意蒐集組合道具前往龐萬倫 202 拆穿店主，搶奪全場唯一「聖誕之父的手令」（終局逆轉 1 個據點＋個人 +15 分）！');
      } else {
        actions.push('挑戰新解封之高資源題「願力匯聚」（1–2 人每人 6 幣／3–5 人共 32 幣＋普通技能卡）或村史／遁逃題。');
        actions.push('在據點 1–5 遮擋板後向暗箱秘密投幣推動結界（-5 至 +5），每 1 幣換 1 張統一金色榮譽貼紙（終局每張 +2 分！）。');
        actions.push('前往龐萬倫 202「炎公雪具」選購高階禮物（紫袋藏 8 件雪橇部件），並留意最後一次日間營業時段。');
      }
    }

    return {
      headline: isR1
        ? '❄️ 第一回合日間：固定 5 人隊跑點解謎＋逛商店'
        : isR2
        ? '❄️ 第二回合日間：自由組隊博弈＋收集村史線索'
        : '✨ 第三回合日間：願力匯聚搶幣＋暗箱封印拔河',
      moodBadge: isR3 ? '陣營拔河開啟' : isR2 ? '自由組隊期' : '固定 5 人小隊',
      actions,
      routeStatus: [
        { label: '官方捷徑', open: true, detail: '小橋流水、龐萬倫–蒙民偉電梯、五低–保健梯全開' },
        { label: '炎公雪具 (龐202)', open: true, detail: '日間營業中！每次限 1 隊 1.5–2 分鐘，6 幣/張' },
        { label: '1 號校巴幹道', open: true, detail: '步行暢通（全程嚴禁乘搭校巴）' },
      ],
      tips: [
        '技能卡每人上限 3 張（滿額抽新須棄舊）；禮物卡無上限；煤炭卡強制佔 1 格且完場 -5 分。',
        '卡片黑字為劇情提示，紅字 [指令：...] 具強制約束力，務必遵守！',
        ...(isR3
          ? ['※9/12 會議紀錄提示：若本場採組隊投幣制，投 Area Control 前務必先確認隊友身份（有 1 藍即全歸藍方）。']
          : []),
      ],
      warnings: [
        '開題即鎖定 5 分鐘：逾時無懲罰，但中途自願放棄離開須強制領 1 張「煤炭卡」！',
        '禁止拍攝並外傳未通關據點謎題圖片。',
      ],
      quickFact: isR3
        ? '據點投幣轉點或隔 10 分鐘冷卻；每 1 幣即獲 1 張金色貼紙（+2 分，比囤錢 +1 分高一倍）。'
        : '本部上層據點 1、2 上山耗力，通關每人額外多 +1 薑餅幣！',
    };
  }

  // Dusk 1 (Move & Queue)
  if (step.phaseKind === 'dusk1') {
    return {
      headline: '🌇 黃昏 1：商店已打烊！火速趕赴煙囪屋領籌號',
      moodBadge: '5 屋共 20 席',
      actions: [
        '立即停止跑點與交易，衝向心儀的煙囪屋（據點 1–5 同步化身煙囪屋）。',
        '抵達現場馬上向關主領取「排隊籌號」（1 號起跳）——同價暗拍時，籌號靠前者優先入住！',
        step.roundId === 'r3'
          ? '這是本場最後一次夜宿機會（Round 4 無夜晚），請衡量要留錢佔點還是買安穩開局！'
          : '每屋僅固定 4 個安全床位（全場共 20 席，預計約 10 人流落街頭），觀察現場人潮決定去留。',
      ],
      routeStatus: [
        { label: '煙囪屋 1–5', open: true, detail: '開放報到領籌號，黃昏最後 1 分鐘截止入場' },
        { label: '炎公雪具 (龐202)', open: false, detail: '已封館打烊（CLOSED），請待下輪日間' },
        { label: '官方捷徑', open: true, detail: '即將隨入夜封鎖，請盡快到位' },
      ],
      tips: ['上一晚各煙囪屋的「到場人數」與「最低成交價」是判斷冷熱門屋子的最佳參考！'],
      warnings: ['黃昏最後 1 分鐘截止入場，遲到將無法參與該屋暗拍！'],
      quickFact: '全場 30 人搶 20 個床位；提前抵達拿到小號籌碼在同價時超關鍵。',
    };
  }

  // Dusk 2 (Blind Auction & 2m Escape Buffer)
  if (step.phaseKind === 'dusk2') {
    return {
      headline: '🔥 黃昏 2：攥幣同步暗拍 → 落選者 2 分鐘逃生緩衝',
      moodBadge: '開標不改數',
      actions: [
        '將決定出價的薑餅幣緊攥於手心，隨關主倒數「3、2、1」全員同步亮牌（開標後不可更改）。',
        '出價前 4 名（同價比籌號）付幣成功留宿，留於安全屋內休息至破曉。',
        '第 5 名起拍賣失敗不扣幣，必須在隨後的「2 分鐘逃生緩衝」內立刻離開煙囪屋，散入戶外主幹道尋找掩護！',
      ],
      routeStatus: [
        { label: '2 分鐘逃生緩衝', open: true, detail: '此 2 分鐘內關主嚴禁追捕，落選者迅速撤離' },
        { label: '官方捷徑＆室內', open: false, detail: '倒數完進入夜間即全面封鎖（大雪封山）' },
        { label: '1 號校巴幹道', open: true, detail: '夜間唯一合法戶外跨區移動道路' },
      ],
      tips: ['若有「床位保底」等暖爐綠袋高階禮物卡，請留意卡面紅字觸發時機向關主出示！'],
      warnings: ['嚴禁「霸位唔住」（付錢得標卻離屋外出），違者直接判入獄！'],
      quickFact:
        step.roundId === 'r3'
          ? '2 分鐘緩衝期關主正進行匯報與神聖馴鹿變裝，聽到廣播「夜間開始」才正式追捕。'
          : '2 分鐘緩衝期關主正進行匯報與巡邏準備，聽到廣播「夜間開始」溫迪哥部隊才正式出動。',
    };
  }

  // Night
  if (step.phaseKind === 'night') {
    const isTwistNight = step.roundId === 'r3';
    const statusActions: Record<PlayerNightStatus, string[]> = {
      housed: [
        '🔥 你現正安全留宿於煙囪屋！完全免疫夜間追捕，安心休息至破曉。',
        '可於屋內與同屋玩家自由交易薑餅幣、互換技能卡與線索卡、交換情報並規劃翌輪策略。',
        isTwistNight
          ? '這是終局決戰前最後一夜，把握最後 10 分鐘敲定 Round 4 搶點或下山登車分工！'
          : '互相核對「失落村史」與「憶念迴響」線索，拼湊極地山村背後的秘密！',
      ],
      roaming: [
        '🏃 你現於戶外「風雪亡命」！僅可在戶外平路及「1 號校巴途經路段」移動躲避巡邏。',
        '留意鈴鐺聲與發光鹿角！巡邏部隊採「手機 1x 原生焦距＋閃光燈拍照＋大聲叫名」發上通報群即判定捕獲。',
        isTwistNight
          ? '若已覺醒為「紅鼻子隊長」，夜間亮出發光紅鼻即可永久免疫追捕、合法搭電梯，並可行使每晚 1 次親手捕人或 1 分鐘內特赦！'
          : '若持有「免捕護盾」等高階禮物卡，遭遇時請依紅字指令即時向巡邏員出示。',
      ],
      jailed: [
        '🚨 一旦於廣播群確認被點名捕獲，立刻取出並全程高舉「押送中」標示證！',
        isTwistNight
          ? '自行沿主路步行前往大學站 Inno 330 反省室向獄卒報到（高舉期間免受其他神聖馴鹿重複捕捉）。'
          : '自行沿主路步行前往大學站 Inno 330 反省室向獄卒報到（高舉期間免受其他巡邏員重複捕捉）。',
        '到達反省室後先待命休息，待翌晨「破曉」鐘響一刻立即開始 15 分鐘解謎越獄（逾時自動放人）。',
      ],
    };

    return {
      headline:
        nightStatus === 'housed'
          ? '🔥 夜間・爐邊夜話（安全屋內自由交易）'
          : nightStatus === 'jailed'
          ? '🚨 夜間・被捕押送中（前往 Inno 330 反省室）'
          : '🦌 夜間・風雪亡命（躲避 1x 閃光燈拍照追捕）',
      moodBadge: nightStatus === 'housed' ? '安全免捕' : nightStatus === 'jailed' ? '押送護盾中' : '高度警戒 10m',
      actions: statusActions[nightStatus],
      routeStatus: [
        { label: '1 號校巴幹道', open: true, detail: '夜間唯一開放之戶外跨區移動幹道' },
        { label: '所有山道捷徑', open: false, detail: '大雪封山！夜間全面封鎖' },
        { label: '所有室內／廁所', open: false, detail: '遊蕩者嚴禁進入任何室內或躲廁所（違者入獄）' },
      ],
      tips: [
        '安全第一：捕獲不需肢體接觸，切勿推撞或衝樓梯。',
        isTwistNight
          ? '被捕入獄絕非末日——反省室藏有重要謎題線索，甚至關鍵秘密！'
          : '被捕入獄請保持冷靜，翌晨破曉將開放 15 分鐘解謎越獄重返山村。',
      ],
      warnings: [
        '嚴禁於樓梯間奔跑、跳躍跨欄、攀爬、乘搭校巴或匿藏廁所，違者一律直接判入獄！',
        '高舉「押送中」期間嚴禁任何道具交互、與其他隊伍交談或通風報信。',
      ],
      quickFact: '5 名巡邏員僅沿所屬據點周邊戶外平路分段巡邏，不會出區。',
    };
  }

  // Dawn
  if (step.phaseKind === 'dawn') {
    const isR3Dawn = step.roundId === 'r3';
    return {
      headline: isR3Dawn ? '🌅 第三回合破曉：5 據點結界公佈・終局一觸即發' : '🌅 破曉轉場：巡邏撤退・行情與噩兆公佈',
      moodBadge: '轉場 3 分鐘',
      actions: [
        '立即查看大會廣播群：掌握昨晚 5 間煙囪屋的「到場人數／最低成交價」及本輪「異星噩兆」效果！',
        '身處 Inno 330 反省室的囚犯，破曉鐘響即刻挑戰 A3 縱橫填字解 4 位數密碼鎖越獄（解開即出獄，逾 15 分鐘自動開鎖）。',
        isR3Dawn
          ? '重點檢視司令台剛公佈的 5 據點即時結界值！Round 4 不設黃昏夜間，馬上啟動 35 分鐘終局決戰！'
          : '整頓裝備與隊伍，準備衝向下一回合日間！',
      ],
      routeStatus: [
        { label: '夜間追捕', open: true, detail: '已全面停止！巡邏員卸裝重開據點' },
        { label: '官方捷徑＆商店', open: true, detail: '隨下一回合日間開始重新全面開放' },
      ],
      tips: ['留意「異星噩兆」是否影響本輪床位數、捷徑開放、商店價格或通關獎勵！'],
      warnings: ['破曉後請緊盯大會單向廣播群組，以免錯過本輪場地效果與最新公告。'],
      quickFact: isR3Dawn
        ? '各據點即時結界數值將於破曉廣播，請迅速部署終局行動！'
        : '善用破曉轉場核對昨晚各煙囪屋最低成交價，規劃下一回合策略。',
    };
  }

  // Round 4 Final 1 & Final 2 (Unlocked)
  const isFinal2 = step.phaseKind === 'final2';
  const r4Actions =
    faction === 'red'
      ? [
          isFinal2
            ? '🔴 最後 20 分鐘！參考第 15 分鐘播報的結界值，決定要回山上 All-in 搶據點擴充座位，還是立刻飛奔大學站排隊驗票！'
            : '🔴 大學站「極地雪橇」已解封！湊齊「2 件雪橇部件」（每缺 1 件補 8 幣，全無付 16 幣）即可向檢票員驗票領「登車順位籌」！',
          '🔴 紅隊座位取決於完場紅隊佔領據點數：0 點＝3 席｜1 點＝8 席｜2 點＝14 席｜≥3 點＝全員無限！',
          '🔴 成功登車額外 +8 分，就算紅隊團隊落敗只要搶入限額座位仍享「奇蹟逃亡（100% 個人勝）」！反之若團隊勝卻未登車，個人總分扣 40%！',
        ]
      : faction === 'blue'
      ? [
          isFinal2
            ? '🔵 最後 20 分鐘死守防線！把剩餘薑餅幣投入關鍵據點（每 1 幣既守結界又換 +2 分榮譽貼紙，千萬別囤錢擺爛）！'
            : '🔵 全力解「願力匯聚」賺高幣，善用藍隊獨狼（3 幣 +2 格）與紅鼻子隊長（2 幣 +3 格）穩守至少 3 個據點！',
          '🔵 提防「聖誕之父的手令」於結算時強制逆轉 1 個據點——盡可能多保一個保險據點或拉開淨結界總和！',
          '🔵 藍隊只要取得團隊勝利（佔 ≥3 點，或平手比淨結界總和／總貼紙勝），全員藍隊即保底個人勝利，以 100% 積分參與大獎排名！',
        ]
      : [
          '🛷 大學站「極地雪橇」正式解封！不設黃昏與夜間，35 分鐘一氣呵成決戰！',
          '山上 5 據點持續開放解謎與暗箱搶點（投入每 1 幣＝1 張榮譽貼紙＝終局 +2 分）；第 15 分鐘司令台會廣播即時結界值。',
          '完場鐘響即刻停止投幣與驗票，全體村民於 18:00 前返回龐萬倫 202 進行終局結算與頒獎！',
        ];

  return {
    headline: isFinal2
      ? '⏳ Round 4 最後 20 分鐘：終局 All-in 衝刺與截票！'
      : '🛷 Round 4 終局決戰開啟：極地雪橇解封＋最後搶點！',
    moodBadge: isFinal2 ? '最後 20 分鐘衝刺' : '終局 35 分鐘・無夜晚',
    actions: r4Actions,
    routeStatus: [
      { label: '大學站極地雪橇', open: true, detail: '檢票口開放！2 部件或補 8/16 幣領登車順位籌' },
      { label: '官方捷徑＆炎公雪具', open: true, detail: '全程全面開放至完場鐘響' },
      { label: '校巴禁令', open: false, detail: '衝刺再急也嚴禁乘搭校巴！' },
    ],
    tips: [
      '個人積分＝榮譽貼紙×2 ＋ 剩餘幣×1 ＋ 劇情加分（聖誕手令+15／紅轉藍紅鼻+15／藍升紅鼻+10／≥3張不同村史每張+2）＋ 紅隊登車+8 ＋ 剩餘高階禮物×3 － 煤炭卡×5。',
      '手上未及使用的高階禮物卡仍值 +3 分/張，煤炭卡 -5 分/張（紅隊可於據點棄煤炭卡推 -1 格兼清負分！）。',
    ],
    warnings: ['17:35 完場鐘響後一切投幣與雪橇驗票一律作廢，請預留腳程！'],
    quickFact: '結算順序：①發動聖誕之父手令逆轉 1 據點 → ②統計 5 據點歸屬 → ③解鎖雪橇座位名單 → ④結算個人積分。',
  };
}

// =============================================================================
// 2. 工作人員專屬《第一至第四回合行動手冊》（完整機密版）
// =============================================================================

export interface StaffRoleMeta {
  id: StaffRoleId;
  title: string;
  count: string;
  location: string;
  shortTag: string;
  gearChecklist: string[];
  secretNotes: string[];
}

export const STAFF_ROLES: StaffRoleMeta[] = [
  {
    id: 'command',
    title: '司令台總控',
    count: '1 人',
    location: '龐萬倫學生中心 202 室',
    shortTag: '總控',
    gearChecklist: [
      '總控手機／平板（已登入關主控制台＋單向廣播群管理權）',
      '迷你手持大聲公 2 個、10000mAh 以上充電寶',
      '異星噩兆牌堆（或使用本系統內建隨機抽卡）',
      '備用薑餅幣金庫、基礎急救包',
      '終局積分計算機與《遊戲紀錄》核對表',
    ],
    secretNotes: [
      '戰局嚴重一邊倒時，可於破曉按預案抽取平衡用「異星噩兆」微調局勢。',
      '紅鼻子隊長可拍照出示身份卡私訊司令台，代發全局限 1 次之「隊長號令」全場可視廣播。',
      '遇安全事故、嚴重通訊故障或大雨，立即發佈「緊急暫停 (Freeze)」或「雨程方案（移入相鄰有蓋通道）」。',
    ],
  },
  {
    id: 'shop',
    title: '商店「炎公雪具」店主',
    count: '1 人',
    location: '龐萬倫學生中心 202 室',
    shortTag: '店主',
    gearChecklist: [
      '隱藏聖誕老人套裝（假白鬍子、聖誕帽、無鏡片圓框眼鏡、紅圍裙）',
      '紅／綠／紫三色絨布抽卡袋（紫袋務必裝入限量 8 件雪橇部件）',
      'OPEN 營業中 / CLOSED 已打烊 雙面營業牌',
      '全場唯一《聖誕之父的手令》卡（貼身收妥！）',
      '紅色「WANTED」光敏印章＋找續用薑餅幣',
    ],
    secretNotes: [
      '㊙️ 每次向玩家問完 3 條直覺二選一問題確認答案時，刻意拖長音回應「好～～」（暗喻 Ho~Ho~Ho~）。',
      '傾向對應：側重侵略→搗蛋紅袋｜側重經營→暖爐綠袋｜側重探索→記憶紫袋（均 6 幣/張，抽 3 選 1）。',
      '㊙️ 玩家帶齊指定組合道具前來拆穿你就是「聖誕老人」時：密頒唯一卡「聖誕之父的手令」（終局逆轉 1 據點歸屬）並蓋章核實劇情推手 +15 分！',
    ],
  },
  {
    id: 'cp_upper',
    title: '據點 1–2 關主兼馴鹿 (#1, #2)',
    count: '2 人',
    location: '據點 1 潤昌堂/煲底/圖書館｜據點 2 善衡–范克廉（上山 +1 幣）',
    shortTag: '上層關主',
    gearChecklist: [
      '雙面 A4 過膠謎題 Folder（4 階段隔層 × 3 色 L 袋＋回收袋）與解答速查頁',
      '薑餅幣找續袋（上層據點額外多 +1 幣/人，務必多備 1 幣零錢！）',
      '普通技能卡堆、線索卡堆、煤炭卡備用堆、雪橇啟動部件 3 件',
      '到達順位號碼牌 (1–15 號)、金色榮譽貢獻貼紙 60 枚',
      '雙槽暗箱＋三面摺疊遮擋板、雙面據點狀態牌、紙本後備紀錄表',
      '溫迪哥變裝包（發光鹿角頭箍、腳繫鈴鐺、黑色披風，切勿混入發光紅鼻！）',
    ],
    secretNotes: [
      '本部上層據點 1、2 因上山耗力，通關貨幣回報比崇基據點每人額外 +1 幣（如開場前改採留言提議上層+2/中層+1 請依司令台最終口令）。',
      '黃昏 2 分鐘逃生緩衝內「嚴禁追捕」，必須完成向司令台回報「到場人數＋最低成交價」及換裝。',
      'R3–R4 暗箱派發之金色榮譽貼紙「完全統一不辨紅藍」，防旁人看出投幣方向！',
    ],
  },
  {
    id: 'cp_lower',
    title: '據點 3–5 關主兼馴鹿 (#3–#5)',
    count: '3 人',
    location: '據點 3 伍何曼原–何草｜據點 4 眾志堂–YIA｜據點 5 利黃瑤璧–三兄弟',
    shortTag: '中下關主',
    gearChecklist: [
      '雙面 A4 過膠謎題 Folder（4 階段隔層 × 3 色 L 袋＋回收袋）與解答速查頁',
      '薑餅幣找續袋、普通技能卡堆、線索卡堆、煤炭卡備用堆、雪橇啟動部件 3 件',
      '到達順位號碼牌 (1–15 號)、金色榮譽貢獻貼紙 60 枚',
      '雙槽暗箱＋三面摺疊遮擋板、雙面據點狀態牌、紙本後備紀錄表',
      '溫迪哥變裝包（發光鹿角頭箍、腳繫鈴鐺、黑色披風）',
    ],
    secretNotes: [
      '據點 3–5 採標準解謎報酬（普通題 1–2 人每人 3 幣／3–5 人共 20 幣；願力匯聚 1–2 人每人 6 幣／3–5 人共 32 幣）。',
      '夜間嚴格於所屬據點周邊戶外平路分段巡邏（不出區），捕獲採 1x 焦距＋閃光燈拍照＋叫名上群。',
      '若夜間遇玩家亮出發光紅鼻信物（紅鼻子隊長）須立即放行；若其於捕獲 1 分鐘內喝令特赦，必須撤銷該次捕獲。',
    ],
  },
  {
    id: 'jailer',
    title: '馴鹿 #6 獄卒（R4 兼檢票員）',
    count: '1 人',
    location: '大學站廣場至 Inno 330（底層終點）',
    shortTag: '獄卒/檢票',
    gearChecklist: [
      'A3 過膠中文縱橫填字盤 3 張（10 秒抹淨輪換）＋白板筆與濕紙巾',
      '實體 4 位數密碼鎖＋透明收納盒 3 套（內裝越獄通行證＋5 件雪橇部件）',
      '㊙️ 紅鼻子隊長秘密套裝（高亮度發光紅鼻＋專屬技能卡＋印章，貼身保管防提前曝光！）',
      '綠色「NICE 已感化」光敏印章',
      'Round 4 雪橇「登車順位籌」(1–12+ 號) 與驗票登記表',
    ],
    secretNotes: [
      '㊙️ 對講機獨腳戲（於反省室外大聲演給囚犯聽）：「喂？你幾時嚟換更吖？咩話？大佬唔見咗？佢唔係啱啱重傷，昏迷緊咩？下！你冇睇住，唔見咗！？應該失埋憶？你快啲去搵啦，佢個紅鼻哥咁顯眼！係咁啦，我頂住先，你快手啦！」',
      '㊙️ 紅鼻子歸隊（唯一名額先到先得）：囚犯出獄核銷時單獨低語「紅鼻歸隊」→ 首位若為紅隊即秘密反水轉藍覺醒（+15 分），若為藍隊則直接升級（+10 分），密授【隊長套裝】；後續再有人說暗號則私派 2 枚薑餅幣。',
      'R4 即使紅隊於 R3 刻意坐監卡位，R4 開局仍須親手解開密碼鎖方可出獄排隊驗票！',
    ],
  },
];

export interface StaffNowGuide {
  focus: string;
  checklist: string[];
  scriptLabel?: string;
  scriptText?: string;
  alert?: string;
}

export function getStaffNowGuide(role: StaffRoleId, step: TimelineStep): StaffNowGuide {
  const isUpper = role === 'cp_upper';
  const bonusTag = isUpper ? '（記得每位通關者額外 +1 幣上山加成！）' : '';

  if (role === 'command') {
    if (step.phaseKind === 'day') {
      return {
        focus: `控時 ${step.roundLabel} 日間，監察現場秩序與通訊`,
        checklist: [
          `廣播宣佈 ${step.roundLabel} 日間開始並啟動全場倒數`,
          step.roundId === 'r3'
            ? '開啟「據點佔點」分頁，即時承接 5 名關主回報的暗箱結界變化'
            : '留意關主回報題庫消耗與現場異常（中暑／跌傷／規則爭議）',
          step.roundId === 'r3'
            ? '隨時待命處理紅鼻子隊長私訊出示身份卡申請之「隊長號令」全場廣播'
            : '於日間結束前 5 分鐘於群組發出黃昏預警提示',
        ],
        scriptLabel: '本段標準廣播稿',
        scriptText: step.broadcastTemplate,
      };
    }
    if (step.phaseKind === 'dusk1' || step.phaseKind === 'dusk2') {
      return {
        focus: `主持 ${step.roundLabel} 黃昏暗拍切段與收集 5 屋行情`,
        checklist: [
          '確認龐萬倫 202 店主已準時翻牌 CLOSED 封館',
          '於黃昏最後 1 分鐘廣播「煙囪屋即將截止入場」',
          '開標後啟動 2 分鐘逃生緩衝倒數，於「煙囪屋暗拍」分頁收齊 5 屋「到場人數＋最低成交價」',
        ],
        scriptLabel: '黃昏廣播稿',
        scriptText: step.broadcastTemplate,
        alert: '必須確認 5 位關主皆已收到廣播才正式宣佈「夜間開始」放人追捕！',
      };
    }
    if (step.phaseKind === 'night') {
      return {
        focus: `監控 ${step.roundLabel} 夜間捉人通報群與安全`,
        checklist: [
          '實時核對馴鹿 #1–#5 上傳之「1x 閃光相片＋叫名」捕獲通報',
          '若紅鼻子隊長發相執行「禁軍統領」親手捕人或 1 分鐘內特赦，即時於群組核實公告',
          '於夜間最後 1 分鐘預備破曉廣播與「異星噩兆」抽卡',
        ],
        scriptLabel: '夜間啟動廣播稿',
        scriptText: step.broadcastTemplate,
      };
    }
    if (step.phaseKind === 'dawn') {
      return {
        focus: `發佈 ${step.roundLabel} 破曉行情、異星噩兆${step.roundId === 'r3' ? '與 5 據點結界值' : ''}`,
        checklist: [
          '立即廣播「破曉」令 5 名馴鹿停止追捕並通知獄卒啟動 15 分鐘越獄計時',
          '從「煙囪屋暗拍」分頁一鍵複製並發佈昨晚 5 屋到場人數與最低成交價',
          '於「全場倒數」分頁抽取並廣播 1 張「異星噩兆」（戰況一邊倒時可改抽平衡用噩兆）',
          ...(step.roundId === 'r3'
            ? ['從「據點佔點」分頁一鍵複製並廣播 5 大據點即時結界數值！']
            : []),
        ],
        scriptLabel: '破曉廣播稿',
        scriptText: step.broadcastTemplate,
      };
    }
    if (step.phaseKind === 'twist') {
      return {
        focus: '主持 10 分鐘中場反轉儀式・揭曉感化村真相！',
        checklist: [
          '發佈「忘憂魔法失效」中場反轉緊急廣播（內含網頁解封暗號 AWAKEN）',
          '提醒全場同步刮開銀色身份卡並給予獨立 10 分鐘重組與閱讀下半場規則',
          '向 5 名關主確認全部據點已架好暗箱、初始結界設為 +1 並切入「願力匯聚」題庫',
        ],
        scriptLabel: '㊙️ 中場反轉緊急廣播稿',
        scriptText: step.broadcastTemplate,
        alert: '請務必於廣播中清楚說明本場採用之佔點規則（Rule Book 暗箱倍率 或 9/12 會議組隊歸藍規則）。',
      };
    }
    return {
      focus: `主導 Round 4 終局決戰（${step.phaseLabel}）與 18:00 終局結算`,
      checklist: [
        step.phaseKind === 'final1'
          ? '17:00 廣播大學站「極地雪橇」正式解封，督促關主準時於第 15 分鐘回報結界值'
          : '17:15 準時向全場廣播 5 大據點即時結界數值！',
        step.phaseKind === 'final2'
          ? '於最後 10m / 5m / 1m 進行全場倒數廣播，17:35 準時宣佈完場封箱＆大學站截票'
          : '持續追蹤是否有玩家解鎖「聖誕之父的手令」或「隊長號令」',
        '18:00 於龐萬倫 202 集合，按序結算：①手令逆轉→②5 據點歸屬→③雪橇座位名單→④個人積分計算機',
      ],
      scriptLabel: 'Round 4 終局廣播稿',
      scriptText: step.broadcastTemplate,
    };
  }

  if (role === 'shop') {
    if (step.phaseKind === 'day' || step.phaseKind === 'final1' || step.phaseKind === 'final2') {
      return {
        focus: '龐萬倫 202「炎公雪具」營業中（每次 1 隊 1.5–2 分鐘）',
        checklist: [
          '確認門外掛牌已翻至「OPEN 營業中」',
          '向進店玩家連續提出 3 條二選一直覺問題，每次回應刻意拖長音「好～～」（暗喻 Ho~Ho~Ho~）',
          '依回答傾向（侵略→紅袋／經營→綠袋／探索→紫袋）抽 3 張高階禮物供選購 1 張（定價 6 幣/張）',
          '留意帶齊指定組合道具前來拆穿你「聖誕老人」身份的玩家：密頒《聖誕之父的手令》並蓋章紀錄 +15 分！',
          ...(step.roundId === 'r3' || step.roundId === 'r4'
            ? ['妥善控管記憶紫袋剩餘之雪橇啟動部件（原配額 8 件）']
            : []),
        ],
        scriptLabel: '店主隱藏台詞提示',
        scriptText: '「好～～原來你係咁諗嘅……好～～呢三份禮物揀一份啦，盛惠 6 個薑餅幣！（笑）」',
      };
    }
    if (step.phaseKind === 'dusk1') {
      return {
        focus: '準時封館打烊！',
        checklist: [
          '聞黃昏鐘響立刻將掛牌翻至「CLOSED 已打烊」',
          '禮貌請出未完成排隊之隊伍，提醒立即趕赴煙囪屋領籌號',
        ],
        alert: '黃昏一到必須準時封館，避免延誤玩家暗拍！',
      };
    }
    return {
      focus: step.phaseKind === 'twist' ? '中場盤點紫袋部件與高階卡庫存' : '封館待機與點算薑餅幣',
      checklist: [
        '盤點紅／綠／紫三色袋剩餘禮物卡與已發出之雪橇部件數',
        '協助司令台核對紀錄或補充找續用薑餅幣',
        ...(step.phaseKind === 'dawn' ? ['做好準備於下輪日間鐘響一刻翻牌 OPEN'] : []),
      ],
    };
  }

  if (role === 'cp_upper' || role === 'cp_lower') {
    if (step.phaseKind === 'day') {
      const isR3 = step.roundId === 'r3';
      return {
        focus: `駐守據點 Hold Checkpoint${isR3 ? '＋暗箱封印記分' : '＋派獎計時'}`,
        checklist: [
          `讓到場玩家先選線索類型（${isR3 ? '失落村史／願力匯聚／遁逃構想' : '失落村史／憶念迴響／遁逃構想'}），由對應色 L 袋盲抽雙面 A4 題紙並鎖定 5 分鐘`,
          `核對解答速查頁，通關收回題紙並發獎${bonusTag}；中離領 1 張煤炭卡；逾時無懲罰`,
          ...(isR3
            ? [
                '暗箱佔點：以遮擋板掩護玩家秘密投幣與手勢（藍+／紅-），即場寫入本系統「據點佔點」並派發統一金色榮譽貼紙（1 幣＝1 張；煤炭卡無貼紙）',
                '控管本據點限量 3 件雪橇部件發放，核對轉點／10 分鐘投幣冷卻及紅鼻子信物（2 幣 +3 格）',
              ]
            : ['（如採 9/12 會議紀錄組隊投幣制）要求玩家事前申報人數，並於本系統「據點佔點 → 會議組隊版」即時入帳']),
        ],
        alert: step.roundId === 'r2' ? 'R2 起開放自由組隊，務必核對實際參與解謎人數（1–2 人每人 3 幣 vs 3–5 人共 20 幣）！' : undefined,
      };
    }
    if (step.phaseKind === 'dusk1') {
      return {
        focus: '切換為「煙囪屋」，派發排隊籌號（1 號起跳）',
        checklist: [
          '停止受理新解謎與暗箱投幣，宣佈據點轉為煙囪屋（固定 4 個床位）',
          '按玩家實際抵達順序派發到達順位號碼牌（1 號起跳）並登記人數',
          '黃昏最後 1 分鐘準時宣佈截止入場',
        ],
      };
    }
    if (step.phaseKind === 'dusk2') {
      return {
        focus: '主持同步亮牌暗拍 → 2 分鐘緩衝內匯報＋變裝！',
        checklist: [
          '令在場所有玩家將出價薑餅幣攥於手心，倒數「3、2、1」同步亮牌（開標不改數）',
          '前 4 名（同價以籌號先者勝）收幣留宿；第 5 名起不扣幣，令其於 2 分鐘緩衝內離開',
          '🚨 2 分鐘逃生緩衝內「嚴禁追捕」！立即依範本向司令台回報「到場人數」及「最低成交價」',
          '迅速穿戴溫迪哥／馴鹿變裝包（發光鹿角頭箍、腳繫鈴鐺、黑色披風），等廣播「夜間開始」方出動',
        ],
        scriptLabel: '關主 2 分鐘內匯報範本（點按複製）',
        scriptText: '【煙囪屋 #__ 暗拍匯報】到場人數：__ 人｜成功入住：__ 人｜最低成交價：__ 薑餅幣（已換裝就位）',
      };
    }
    if (step.phaseKind === 'night') {
      return {
        focus: '化身溫迪哥／神聖馴鹿・分段平路巡邏捕獲',
        checklist: [
          '僅沿所屬據點周邊戶外平路分段巡邏（不出區、不進室內／廁所）',
          '發現遊蕩者：手機 1x 原生焦距（嚴禁 Zoom）＋強制開閃光燈拍攝任何部分，同時大聲喊出其姓名／花名',
          '立即把相片發到通報群並點名（例：「[相片] 捕獲 Hugo！」），毋須肢體接觸即判成功',
          '若遇亮出發光紅鼻信物之紅鼻子隊長：立即放行！若其於通報後 1 分鐘內喝令特赦，必須撤銷捕獲',
        ],
        scriptLabel: '捕獲通報範本',
        scriptText: '🦌 捕獲【玩家姓名】！（地點：據點附近主路，請高舉「押送中」前往大學站 Inno 330）',
        alert: '切勿於樓梯間追跑！看到高舉「押送中」標示證之玩家請放行勿重複捕捉。',
      };
    }
    if (step.phaseKind === 'dawn') {
      return {
        focus: '聞破曉立即停止追捕・卸裝重置據點',
        checklist: [
          '立即停止追捕，脫下發光鹿角、鈴鐺與黑披風',
          '整理據點謎題 Folder 與找續薑餅幣，準備迎客',
          ...(step.roundId === 'r3' ? ['核對本據點最終結界值並回報司令台，永久收好變裝包（R4 無夜晚）'] : []),
        ],
      };
    }
    if (step.phaseKind === 'twist') {
      return {
        focus: '10 分鐘據點換裝：架設封印暗箱＋切換金袋題庫！',
        checklist: [
          '架設雙槽暗箱＋三面摺疊遮擋板，據點狀態牌設為「藍：封印穩固（+1）」',
          '將題庫 Folder 內的「憶念迴響」替換為高資源金袋題「願力匯聚」',
          '確認 60 枚金色榮譽貢獻貼紙與 3 件雪橇部件已放至隨手可取處',
        ],
      };
    }
    return {
      focus: `Round 4 終局決戰搶點受理（${step.phaseLabel}）`,
      checklist: [
        '高速受理 R4 謎題與暗箱投幣，逐筆登記結界值並派發金色榮譽貼紙',
        step.phaseKind === 'final1'
          ? '⏰ 第 15 分鐘（17:15）準時將本據點即時結界數值回報司令台！'
          : '⏰ 17:35 聞完場鐘響即刻封閉暗箱停止一切投幣！',
        ...(step.phaseKind === 'final2'
          ? ['與司令台核對最終結界數值後，收拾據點所有物資與剩餘籌碼返回龐萬倫 202 協助結算']
          : []),
      ],
    };
  }

  // Jailer (#6)
  if (step.phaseKind === 'night') {
    return {
      focus: '大學站 Inno 330 收押夜間被捕玩家',
      checklist: [
        '接收高舉「押送中」前來報到之被捕玩家，核對通報群名單登記入獄',
        '告知囚犯夜間暫於反省室待命，翌晨「破曉」鐘響才正式開始 15 分鐘越獄計時',
        ...(step.roundId === 'r3'
          ? ['提醒刻意坐監的紅隊玩家：Round 4 開局仍須親手解開密碼鎖方可出獄排隊登雪橇！']
          : []),
      ],
    };
  }
  if (step.phaseKind === 'dawn') {
    return {
      focus: '啟動 15 分鐘越獄計時・發放 A3 填字盤',
      checklist: [
        '破曉鐘響即刻為反省室囚犯計時（上限 15 分鐘，逾時自動開鎖放人）',
        '發放 A3 過膠中文縱橫填字盤與白板筆，讓囚犯解出 4 組數字成語開 4 位數密碼鎖',
        ...(step.roundId === 'r3'
          ? ['同步於大學站外空地佈置 Round 4「極地雪橇」檢票口並備妥登車順位籌！']
          : []),
      ],
    };
  }
  if (step.phaseKind === 'day') {
    return {
      focus: '監看越獄解謎・演繹對講機獨腳戲與紅鼻子暗號交接',
      checklist: [
        '確認越獄成功者（解開密碼鎖或滿 15 分鐘）離場，10 秒抹淨 A3 填字盤重置密碼鎖',
        '若尚有囚犯在內且紅鼻子隊長未覺醒，適時於反省室外大聲演出「對講機獨腳戲」',
        '若囚犯出獄核銷時單獨低語「紅鼻歸隊」：首位即密授【紅鼻子隊長套裝】（紅轉藍 +15／藍升級 +10 並蓋章）；後續說出暗號者私派 2 枚薑餅幣',
        ...(step.roundId === 'r3' ? ['確認密碼盒內之 5 件雪橇部件可由越獄囚犯合規領取'] : []),
      ],
      scriptLabel: '㊙️ 獄卒對講機獨腳戲台詞（點按複製）',
      scriptText:
        '「喂？你幾時嚟換更吖？咩話？大佬唔見咗？佢唔係啱啱重傷，昏迷緊咩？下！你冇睇住，唔見咗！？應該失埋憶？你快啲去搵啦，佢個紅鼻哥咁顯眼！係咁啦，我頂住先，你快手啦！」',
    };
  }
  if (step.phaseKind === 'final1' || step.phaseKind === 'final2') {
    return {
      focus: '🛷 兼任大學站「極地雪橇」檢票員（同步監督 R3 囚犯出獄）',
      checklist: [
        '核對前來排隊之紅隊登車門檻：出示 2 件「雪橇部件」（每缺 1 件收 8 枚薑餅幣折抵；全無部件收 16 幣）',
        '嚴格按驗票完成先後順序派發「登車順位籌」（1 號起跳）並登記玩家姓名／編號',
        step.phaseKind === 'final2'
          ? '⏰ 17:35 完場鐘響即刻截止驗票！封存「登車順位籌」總名單帶回龐萬倫 202 供終局判定'
          : '確保 R3 坐監者已親手解開密碼鎖才可納入雪橇驗票排隊',
      ],
      alert: '登車順位籌直接決定紅隊誰能進入 3 席／8 席／14 席限額，務必依先後次序零爭議登記！',
    };
  }
  return {
    focus: step.phaseKind === 'twist' ? '鎖妥反省室 5 件雪橇部件・備戰下半場' : '反省室待機與重置密碼鎖',
    checklist: [
      '檢查 3 套 A3 過膠填字盤與 4 位數密碼鎖密碼一致且已抹淨',
      '確認「紅鼻子隊長秘密套裝」貼身收好不外露',
      ...(step.phaseKind === 'twist' ? ['確認 5 件雪橇部件已妥善放進反省室透明密碼收納盒'] : []),
    ],
  };
}

// =============================================================================
// 3. 9/12 會議紀錄組隊 Area Control 計算器 & 煙囪屋暗拍彙總器
// =============================================================================

export interface GroupAreaControlInput {
  declaredPlayers: number; // 向關主申報以 n 人投幣
  coins: number;           // 投入總薑餅幣數
  hasAnyBlue: boolean;     // 投票者中是否有至少 1 名藍隊
}

export interface GroupAreaControlResult {
  coinsPerPoint: number;   // 3人以上 2幣:1分；2人以下 3幣:1分
  points: number;          // 向下取整得分
  remainderCoins: number;  // 餘數幣
  awardedTo: 'blue' | 'red';
  barrierDelta: number;    // 換算為結界軌增減（藍 +points，紅 -points）
}

export function calculateGroupAreaControl(input: GroupAreaControlInput): GroupAreaControlResult {
  const n = Math.max(1, Math.floor(input.declaredPlayers));
  const coins = Math.max(0, Math.floor(input.coins));
  const coinsPerPoint = n >= 3 ? 2 : 3;
  const points = Math.floor(coins / coinsPerPoint);
  const remainderCoins = coins % coinsPerPoint;
  const awardedTo: 'blue' | 'red' = input.hasAnyBlue ? 'blue' : 'red';
  const barrierDelta = awardedTo === 'blue' ? points : -points;
  return { coinsPerPoint, points, remainderCoins, awardedTo, barrierDelta };
}

export interface DuskHouseRecord {
  id: number;
  name: string;
  attendance: number;
  minBid: number;
  beds: number; // 預設 4 席（異星噩兆「結界搖動」可改 3 席）
}

export interface DuskNightSummary {
  totalAttendance: number;
  totalHoused: number;
  estimatedRoaming: number;
  avgMinBid: number;
}

export function summarizeDuskAuction(houses: DuskHouseRecord[], totalPlayers = 30): DuskNightSummary {
  const totalAttendance = houses.reduce((acc, h) => acc + Math.max(0, h.attendance), 0);
  const totalHoused = houses.reduce((acc, h) => acc + Math.min(Math.max(0, h.attendance), Math.max(0, h.beds)), 0);
  const estimatedRoaming = Math.max(0, totalPlayers - totalHoused);
  const priced = houses.filter((h) => h.minBid > 0);
  const avgMinBid =
    priced.length > 0
      ? Math.round((priced.reduce((acc, h) => acc + h.minBid, 0) / priced.length) * 10) / 10
      : 0;
  return { totalAttendance, totalHoused, estimatedRoaming, avgMinBid };
}
