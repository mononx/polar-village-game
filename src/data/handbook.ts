/**
 * 《聖誕極地山村》互動規則書與工作人員第一至第四回合行動手冊核心資料層
 * 整合：12/8《規則總覽（工作人員完整版）》× 9/12《會議紀錄》×《道具/物資List》
 */
import { OFFICIAL_PLAYER_COUNT } from '../lib/playerConfig';

export type RoundId = 'r1' | 'r2' | 'twist' | 'r3' | 'r4';
export type PhaseKind = 'day' | 'dusk' | 'night' | 'twist' | 'final1' | 'final2';
export type PlayerFactionView = 'unknown' | 'red' | 'blue';
export type PlayerNightStatus = 'overview' | 'housed' | 'roaming' | 'jailed';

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
  extendedDayMinutes?: number;
  isTwistOrAfter: boolean;
  summary: string;
  broadcastTemplate: string;
}

export const TIMELINE_STEPS: TimelineStep[] = [
  {
    id: 'r1-day',
    roundId: 'r1',
    roundLabel: '第一回合',
    phaseKind: 'day',
    phaseLabel: '日間・查山訪村',
    meetingClock: '14:00–14:40',
    defaultMinutes: 40,
    extendedDayMinutes: 40,
    isTwistOrAfter: false,
    summary: '固定 6 隊 × 5 人集體行動！前往據點 1–5 跑點解題（每點限訪 1 次，先交印花卡），賺薑餅幣、道具卡與電子線索，順道逛龐萬倫 202「炎公雪具」。',
    broadcastTemplate:
      '❄️【極地山村・第一回合 日間開始】\n暴雪暫歇，村落探索開啟（40 分鐘）！\n• 請以固定 5 人小隊集體行動，前往據點 1–5 解謎賺取薑餅幣、道具卡與電子線索\n• 龐萬倫 202「炎公雪具」現已營業（黃昏即封館）\n• 全程嚴禁乘搭校巴，4 條官方山道現已開放！',
  },
  {
    id: 'r1-dusk',
    roundId: 'r1',
    roundLabel: '第一回合',
    phaseKind: 'dusk',
    phaseLabel: '黃昏・暮雪逢魔（入住與緩衝）',
    meetingClock: '14:40–14:48',
    defaultMinutes: 8,
    isTwistOrAfter: false,
    summary: '商店準時封館！首 5 分鐘赴 5 間煙囪屋排隊領籌號並於第 5 分鐘同步亮牌暗拍（每屋 3 床位，共 15 床）；落選者不扣幣，須於後 3 分鐘逃生緩衝撤入戶外主幹道。',
    broadcastTemplate:
      '🌇【極地山村・第一回合 黃昏開始】\n龐萬倫 202「炎公雪具」現已打烊封館！\n• 首 5 分鐘：赴 5 間煙囪屋排隊領籌號，14:45 截龍同步亮牌暗拍搶 3 個床位（同價比籌號先後）\n• 後 3 分鐘：落選者無須扣幣，請於逃生緩衝內迅速散入戶外主幹道，溫迪哥部隊即將出動！',
  },
  {
    id: 'r1-night',
    roundId: 'r1',
    roundLabel: '第一回合',
    phaseKind: 'night',
    phaseLabel: '夜晚・爐邊夜話／風雪亡命',
    meetingClock: '14:48–15:00',
    defaultMinutes: 12,
    isTwistOrAfter: false,
    summary: '10 分鐘追逐＋2 分鐘轉場緩衝！留宿者屋內安全交換情報與使用「我諗諗先」；遊蕩者僅可沿 1 號校巴幹道避開溫迪哥巡邏（封 4 條山道）。',
    broadcastTemplate:
      '🦌【極地山村・第一夜降臨】\n大雪封山，4 條山道與室內區域已封鎖！溫迪哥部隊正式巡邏（10 分鐘追逐＋2 分鐘轉場緩衝）！\n• 留宿者：屋內安全休息、自由交易、查線索與使用「我諗諗先」\n• 遊蕩者：僅可於 1 號校巴幹道躲避，禁樓梯奔跑／躲廁所／入室內\n• 被捕者：請立即高舉「押送中」標示證步行往大學站 Inno 330！',
  },
  {
    id: 'r2-day',
    roundId: 'r2',
    roundLabel: '第二回合',
    phaseKind: 'day',
    phaseLabel: '日間・自由組隊探索',
    meetingClock: '15:00–15:40',
    defaultMinutes: 40,
    extendedDayMinutes: 40,
    isTwistOrAfter: false,
    summary: '全面開放 1–5 人自由組隊！解題賺幣、道具與電子線索；R1 被捕者須於尚餘足夠刑期前赴大學站 Inno 330 報到服刑／解填字越獄。',
    broadcastTemplate:
      '❄️【極地山村・第二回合 日間開始】\n本回合起全面開放「自由組隊」（1–5 人不拘，可拆夥、結盟、跳槽或獨行）！\n• 薑餅幣全歸個人，容許隨時私下交易與拆帳\n• R1 被捕者須於尚餘足夠刑期前赴大學站 Inno 330 報到服刑／解填字越獄\n• 龐萬倫 202「炎公雪具」與 4 條官方山道已重新開放！',
  },
  {
    id: 'r2-dusk',
    roundId: 'r2',
    roundLabel: '第二回合',
    phaseKind: 'dusk',
    phaseLabel: '黃昏・暮雪逢魔（入住與緩衝）',
    meetingClock: '15:40–15:48',
    defaultMinutes: 8,
    isTwistOrAfter: false,
    summary: '商店準時封館！首 5 分鐘赴煙囪屋領籌號並於 15:45 同步亮牌暗拍搶 3 床位；落選者於後 3 分鐘逃生緩衝撤入戶外主幹道。',
    broadcastTemplate:
      '🌇【極地山村・第二回合 黃昏開始】\n商店「炎公雪具」準時封館！\n• 首 5 分鐘：赴煙囪屋領取第 2 晚排隊籌號，15:45 同步亮牌暗拍搶 3 個床位\n• 後 3 分鐘：落選者請把握 3 分鐘逃生緩衝撤離至戶外主幹道！',
  },
  {
    id: 'r2-night',
    roundId: 'r2',
    roundLabel: '第二回合',
    phaseKind: 'night',
    phaseLabel: '夜晚・第二夜留宿／逃亡',
    meetingClock: '15:48–16:00',
    defaultMinutes: 12,
    isTwistOrAfter: false,
    summary: '10 分鐘追逐＋2 分鐘轉場緩衝！留宿者屋內安全交易與查線索；遊蕩者沿 1 號校巴主幹道避戰，被捕者高舉「押送中」標示證。',
    broadcastTemplate:
      '🦌【極地山村・第二夜降臨】\n大雪封山，溫迪哥部隊再次出動（10 分鐘追逐＋2 分鐘轉場緩衝）！遊蕩者僅可沿 1 號校巴幹道避戰，被捕請高舉「押送中」標示證前往 Inno 330。',
  },
  {
    id: 'twist',
    roundId: 'twist',
    roundLabel: '㊙️ 中場真相',
    phaseKind: 'twist',
    phaseLabel: '全場廣播・同步刮卡',
    meetingClock: '16:00–16:15',
    defaultMinutes: 15,
    isTwistOrAfter: true,
    summary: '獨立 15 分鐘全場暫停行動！揭曉「極地惡童感化村」與神聖馴鹿真相，全員同步刮開銀色身份卡確認紅／藍陣營，啟動據點拔河與雪橇逃亡線。',
    broadcastTemplate:
      '🎄⚡【緊急廣播・忘憂魔法失效！極地山村真相揭曉】\n這裡從來不是牢籠，而是聖誕老人設立的「極地感化村」！\n「溫迪哥部隊」實為忠心耿耿的神聖馴鹿巡邏隊；你們日間破解機關，其實一直在破壞鎮壓惡魔的結界！\n\n🔔 請全體玩家立即刮開銀色身份卡確認真實陣營：\n• 🔴 紅隊「壞小孩」（20人）：拉低據點結界（−）並搜集 3 件雪橇部件備戰終局！\n• 🔵 藍隊「乖孩子」（10人）：加固據點封印（＋），守住 3 個以上據點即全員勝利！\n\n📱 獨立 15 分鐘中場反轉與重組時間開始，請即時點擊專屬解封連結閱讀下半場規則！',
  },
  {
    id: 'r3-day',
    roundId: 'r3',
    roundLabel: '第三回合',
    phaseKind: 'day',
    phaseLabel: '日間・解題與投幣拔河',
    meetingClock: '16:15–16:55',
    defaultMinutes: 40,
    extendedDayMinutes: 40,
    isTwistOrAfter: true,
    summary: '5 處據點翻轉為封印魔法陣（-10 至 +10），開放組隊申報投幣拔河（每 10 分鐘網頁更新戰況）、推進五大暗線與搜集 3 件雪橇部件；R2 囚犯赴監獄報到服刑。',
    broadcastTemplate:
      '✨【極地感化村・第三回合 日間開始】\n• 5 個據點已翻轉為「封印魔法陣」（數值軌 -10 至 +10，每 10 分鐘於網頁更新戰況）\n• 投幣拔河：3–5 人 $2/格｜1–2 人 $3/格｜藍單人 $2/格｜紅鼻子隊長 $1/格（混藍全歸藍，單次上限 3 格）\n• 每投 1 幣即獲 1 張金色榮譽貼紙（終局 +2 分）\n• 紅隊請搜集 3 件「雪橇部件」備戰終局！',
  },
  {
    id: 'r3-dusk',
    roundId: 'r3',
    roundLabel: '第三回合',
    phaseKind: 'dusk',
    phaseLabel: '黃昏・最後一晚暗拍與緩衝',
    meetingClock: '16:55–17:03',
    defaultMinutes: 8,
    isTwistOrAfter: true,
    summary: '本場最後一次煙囪屋入住機會（第 4 回合不設黃昏與夜晚）！商店準時封館，5 分鐘領籌暗拍搶 3 床位＋3 分鐘逃生緩衝。',
    broadcastTemplate:
      '🌇【第三回合・最後一晚 黃昏開始】\n本場最後一次煙囪屋入住機會（第 4 回合不設黃昏與夜晚）！「炎公雪具」準時封館！\n• 首 5 分鐘：趕赴煙囪屋領籌號，17:00 同步亮牌暗拍搶 3 個床位\n• 後 3 分鐘：落選者把握逃生緩衝撤離至戶外主幹道！',
  },
  {
    id: 'r3-night',
    roundId: 'r3',
    roundLabel: '第三回合',
    phaseKind: 'night',
    phaseLabel: '夜晚・終夜留宿／逃亡',
    meetingClock: '17:03–17:15',
    defaultMinutes: 12,
    isTwistOrAfter: true,
    summary: '最後一夜（10 分鐘追逐＋2 分鐘轉場緩衝）！留宿者商討 R4 終局策略；紅鼻子隊長亮信物免捕並可行使執法／特赦。',
    broadcastTemplate:
      '🦌✨【第三回合・最後之夜降臨】\n神聖馴鹿巡邏隊展開最終夜巡（10 分鐘追逐＋2 分鐘轉場緩衝）！大雪封山僅開 1 號校巴幹道，紅鼻子隊長可亮信物免捕、親手執法或特赦！',
  },
  {
    id: 'r4-final1',
    roundId: 'r4',
    roundLabel: '第四回合（終局）',
    phaseKind: 'final1',
    phaseLabel: '日間・終局解題與搶點',
    meetingClock: '17:15–17:55',
    defaultMinutes: 40,
    isTwistOrAfter: true,
    summary: '不設黃昏與夜晚！最後一輪解題、拔河搶點、完成剩餘暗線（手令、殘念、指認羅賓），紅隊補齊 3 件雪橇部件並規劃下山；商店營業至 18:15。',
    broadcastTemplate:
      '🔥【第四回合・終局日間開始（不設黃昏與夜晚）】\n• 最後一輪解題與投幣拔河（每 10 分鐘網頁更新戰況，每 1 幣送 1 張 +2 分榮譽貼紙）\n• 紅隊請補齊 3 件「雪橇部件」，準備 17:55 大學站極地雪橇解封！\n• 商店營業至 18:15 完場；別忘了於 18:15 前完成網頁「紅毛羅賓」指認！',
  },
  {
    id: 'r4-final2',
    roundId: 'r4',
    roundLabel: '第四回合（終局）',
    phaseKind: 'final2',
    phaseLabel: '最後決戰（雪橇逃生開放）',
    meetingClock: '17:55–18:15',
    defaultMinutes: 20,
    isTwistOrAfter: true,
    summary: '17:55 大學站外空地「極地雪橇」正式解封！紅隊憑 3 件雪橇部件驗票領登車順位籌；藍隊全力搶守 ≥3 據點；18:15 截數截龍返 PML 202。',
    broadcastTemplate:
      '🛷⏳【第四回合・最後決戰！極地雪橇正式解封】\n• 17:55–18:15 大學站外空地檢票口開放，紅隊須親自出示 3 件「雪橇部件」驗票領登車順位籌（無現金折抵）\n• 紅隊佔點決定座位：0 點 = 3 席｜1 點 = 8 席｜2 點 = 14 席｜3 點以上 = 全員無限\n• 藍隊全力搶守 ≥3 據點爭團隊勝利！18:15 準時截數截龍，返回龐萬倫 202 結算頒獎！',
  },
];

export const ROUND2_START_STEP_IDX = TIMELINE_STEPS.findIndex((s) => s.roundId === 'r2');
export const TWIST_STEP_IDX = TIMELINE_STEPS.findIndex((s) => s.phaseKind === 'twist');
export const ROUND4_START_STEP_IDX = TIMELINE_STEPS.findIndex((s) => s.roundId === 'r4');

// =============================================================================
// 1. 參加者互動引擎：「當刻我可以做什麼？」
// =============================================================================

export interface RouteStatusBadge {
  label: string;
  open: boolean;
  detail: string;
}

export interface CompactGuideTask {
  title: string;
  badge: string;
  detail?: string;
}

export interface PlayerNowGuide {
  headline: string;
  moodBadge: string;
  actions: string[];
  compactTasks: CompactGuideTask[];
  showRewardTable?: boolean;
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
      headline: '🔒 機密進度尚未開放',
      moodBadge: '待解鎖',
      actions: [
        '🧭 先完成第 1、2 回合探索與解謎',
        '📢 留意大會廣播最新通知',
      ],
      compactTasks: [
        { title: '先完成第 1、2 回合探索與解謎', badge: '進行中' },
        { title: '留意公告欄與大會即時廣播', badge: '待通知' },
      ],
      routeStatus: [
        { label: '🌲 捷徑', open: true, detail: '依時段' },
        { label: '🛍️ 雪具店', open: true, detail: '日間營業' },
        { label: '🚌 校巴', open: false, detail: '禁乘' },
      ],
      tips: ['👆 先切換第 1／第 2 回合查看即時指引'],
      warnings: ['🪪 切勿提前刮開銀色身份卡'],
      quickFact: '❄️ 靜待山村鐘聲推進',
    };
  }

  // Twist phase (unlocked)
  if (step.phaseKind === 'twist') {
    return {
      headline: '⚡ 刮開身份卡・15 分鐘重組',
      moodBadge: '休戰 15 分鐘',
      actions: [
        '🪪 刮開銀卡確認自己是 🔴 紅隊 或 🔵 藍隊',
        '🔀 立即決定拆夥逃散、重組新隊或暗中潛伏',
        '⚖️ 細閱規則速查內的投幣拔河與雪橇終局新規',
      ],
      compactTasks: [
        { title: '刮開銀卡確認陣營', badge: '紅隊／藍隊', detail: '遮擋卡面防止曝光' },
        { title: '拆夥、重組新隊或暗中潛伏', badge: '休戰 15m' },
        { title: '查閱投幣拔河與雪橇終局規則', badge: '規則速查' },
      ],
      routeStatus: [
        { label: '⏸️ 休戰', open: true, detail: '15分鐘免捕' },
        { label: '✨ 魔法陣', open: true, detail: '-10至+10' },
        { label: '🚌 校巴', open: false, detail: '禁乘' },
      ],
      tips: [
        '🔴 紅隊 20 人：壓低據點擴充雪橇座位，並集齊 3 件雪橇部件',
        '🔵 藍隊 10 人：隊中含藍隊全組歸藍方，守住 3 個以上據點即勝',
      ],
      warnings: ['🫣 刮卡時記得遮擋卡面，提防身份曝光'],
      quickFact: '⚖️ 紅隊 20 人 vs 藍隊 10 人・拔河戰況每 10 分鐘於網頁更新',
    };
  }

  // Daytime (R1, R2, R3)
  if (step.phaseKind === 'day') {
    const isR1 = step.roundId === 'r1';
    const isR2 = step.roundId === 'r2';
    const isR3 = step.roundId === 'r3';

    const actions: string[] = [];
    if (isR1) {
      actions.push('👥 固定 5 人小隊前往據點 1–5・每點限訪 1 次、先交印花卡、限時 5 分鐘');
      actions.push('🍪 5 據點獎勵劃一：1人$6｜2人$8+1卡｜3人$30+1卡｜4人$32+2卡｜5人$30+2卡');
      actions.push('🛍️ 可到龐萬倫 202「炎公雪具」選購公開貨架 5 件貨品（每次限 1 隊）');
    } else if (isR2) {
      actions.push('🤝 開放 1–5 人自由組隊申報，可拆夥、結盟、跳槽或獨行');
      actions.push('🍪 5 據點獎勵劃一：1人$6｜2人$8+1卡｜3人$30+1卡｜4人$32+2卡｜5人$30+2卡');
      actions.push('🔓 R1 被捕者須於尚餘足夠刑期前赴大學站 Inno 330 服刑／解填字越獄');
    } else if (isR3) {
      if (faction === 'red') {
        actions.push('🔴 紅隊優先：解題賺幣並集齊 3 件雪橇部件（商店不販售雪橇部件）');
        actions.push('⚖️ 投幣拔河降結界（−）：3–5 人 $2/格｜1–2 人 $3/格（單次上限 3 格）');
        actions.push('🏅 每投 $1 送 1 張金色榮譽貼紙（+2 分），留意最後一晚暗拍入住');
      } else if (faction === 'blue') {
        actions.push('🔵 藍隊優先：組隊或單人投幣拔河（藍單人 $2/格；混藍全歸藍），守住 ≥3 據點');
        actions.push('🔴 紅鼻子隊長亮信物投幣 $1/格，並享有全場 1 次「隊長號令」');
        actions.push('📜 追查暗線拆穿龐萬倫 202 店主真身，可奪手令並加 15 分');
      } else {
        actions.push('⚖️ 5 據點開放組隊申報投幣拔河（-10 至 +10，每 10 分鐘網頁更新戰況）');
        actions.push('🏅 每投 $1 即獲 1 張金色榮譽貼紙（終局 +2 分），單次上限推動 3 格');
        actions.push('🛍️ 龐萬倫 202 營業中（黃昏即封館），善用「我諗諗先」推進五大暗線');
      }
    }

    const compactTasks: CompactGuideTask[] = isR1
      ? [
          { title: '固定 5 人小隊訪據點 1–5 解謎', badge: '每點 1 次 · 5m', detail: '先交印花卡再開題' },
          { title: '賺取薑餅幣、道具卡與電子線索', badge: '5 人 $30+2卡', detail: '點擊下方展開完整人數獎勵表' },
          { title: '龐萬倫 202「炎公雪具」選購道具', badge: '公開 5 件', detail: '每次限 1 隊入店' },
        ]
      : isR2
      ? [
          { title: '1–5 人自由組隊解謎探索', badge: '可拆夥結盟', detail: '每點限訪 1 次、限時 5 分鐘' },
          { title: '賺取薑餅幣、道具卡與電子線索', badge: '依人數發獎', detail: '點擊下方展開完整人數獎勵表' },
          { title: 'R1 被捕者赴 Inno 330 服刑／越獄', badge: '大學站 330', detail: '破縱橫填字可減刑' },
        ]
      : faction === 'red'
      ? [
          { title: '解題賺幣並集齊雪橇部件', badge: '需 3 件部件', detail: '商店不販售雪橇部件' },
          { title: '組隊投幣拔河壓低據點（−）', badge: '上限 3 格', detail: '3–5 人 $2/格｜1–2 人 $3/格' },
          { title: '每付費推 1 格領統一金色貼紙', badge: '2 張／格', detail: '同時留意最後一晚暗拍入住' },
        ]
      : faction === 'blue'
      ? [
          { title: '單人或混隊投幣守住 ≥3 據點（＋）', badge: '藍單 $2/格', detail: '隊伍含藍隊即全歸藍方' },
          { title: '紅鼻子隊長亮信物額外推進', badge: '上限外 +1 格', detail: '並享全場 1 次「隊長號令」' },
          { title: '追查暗線拆穿 PML 202 店主真身', badge: '手令 +15 分' },
        ]
      : [
          { title: '5 據點組隊投幣拔河搶點', badge: '上限 3 格', detail: '每 10 分鐘網頁更新戰況' },
          { title: '每付費推 1 格領金色榮譽貼紙', badge: '2 張／格' },
          { title: '龐萬倫 202 選購道具＆推進暗線', badge: '黃昏封館' },
        ];

    return {
      headline: isR1
        ? '☀️ 第 1 回合日間・5 人小隊解謎逛店'
        : isR2
        ? '☀️ 第 2 回合日間・自由組隊探索'
        : '✨ 第 3 回合日間・解題與投幣拔河',
      moodBadge: isR3 ? '陣營拔河' : isR2 ? '1–5 人自由' : '固定 5 人隊',
      actions,
      compactTasks,
      showRewardTable: true,
      routeStatus: [
        { label: '🌲 山道捷徑', open: true, detail: '4條全開' },
        { label: '🛍️ 雪具店', open: true, detail: '公開貨架' },
        { label: '🚌 校巴', open: false, detail: '禁乘' },
      ],
      tips: [
        '🃏 道具卡不設持有上限・所有發動均須經網頁序號核銷',
        '🔴 卡片上印有紅字 [指令] 者均具強制約束力',
        ...(isR3 ? ['👥 隊伍只要含至少 1 名藍隊，該次拔河推動效果全歸藍方（＋）'] : []),
      ],
      warnings: [
        '🎫 每個據點每輪限訪 1 次，開題即計次，答題前須先交出印花卡',
        '📵 嚴禁拍攝或外傳未通關的題紙內容',
      ],
      quickFact: isR3
        ? '🏅 投 $1 換榮譽貼紙（+2 分），比留幣在手（+1 分）高出一倍！'
        : '⏳ 每輪日間長達 40 分鐘，把握時間解題與使用「我諗諗先」',
    };
  }

  // Unified Dusk (5m check-in & auction + 3m escape buffer)
  if (step.phaseKind === 'dusk') {
    return {
      headline: '🌇 黃昏・暮雪逢魔（5 分鐘暗拍＋3 分鐘緩衝）',
      moodBadge: '5 屋 × 3 床位',
      actions: [
        '🛍️ 商店「炎公雪具」準時封館！前 5 分鐘趕赴 5 間煙囪屋排隊領籌號（1 號起，每屋僅 3 個床位）',
        '✊ 第 5 分鐘截龍同步握幣亮牌暗拍，最高出價前 3 名付幣入住（同價按籌號先後決定，開標不可改數）',
        '🏃 第 4 名起落選不扣幣，須於後 3 分鐘逃生緩衝內撤入戶外主幹道，留意司令台廣播各屋行情',
      ],
      compactTasks: [
        { title: '赴 5 間煙囪屋排隊領籌號', badge: '前 5 分鐘', detail: '商店封館｜每屋僅 3 床位' },
        { title: '截龍同步握幣亮牌暗拍入住', badge: '高價前 3 名', detail: '同價按籌號先後，開標禁改' },
        { title: '落選者免扣幣撤往主幹道', badge: '緩衝 3 分鐘', detail: '留意廣播各屋最低成交價' },
      ],
      routeStatus: [
        { label: '🏠 煙囪屋', open: true, detail: '3床暗拍' },
        { label: '🛍️ 雪具店', open: false, detail: '已封館' },
        { label: '⏱️ 逃生緩衝', open: true, detail: '3分鐘免捕' },
      ],
      tips: ['📊 司令台會於逃生緩衝期內廣播各煙囪屋當晚的到場人數與最低成交價'],
      warnings: [
        '⏰ 第 5 分鐘準時截龍開標，遲到不能參與暗拍',
        '🚫 嚴禁付幣霸位卻不留宿，違者直接判入監獄',
      ],
      quickFact:
        step.roundId === 'r3'
          ? '🌙 全場最後一晚（第 4 回合不設黃昏與夜晚），3 分鐘緩衝內嚴禁追捕'
          : '🏠 全場共 15 張安全床位，3 分鐘逃生緩衝內嚴禁追捕',
    };
  }

  // Night
  if (step.phaseKind === 'night') {
    const isTwistNight = step.roundId === 'r3';
    const statusActions: Record<PlayerNightStatus, string[]> = {
      overview: [
        '🔥 屋內留宿：於煙囪屋內安全休息、自由交易、查線索與用「我諗諗先」（禁霸位外出）',
        '🏃 戶外逃亡：4 條山道封鎖，限沿 1 號校巴主幹道移動避巡邏（禁入室內／廁所；1x 拍照＋叫名即捕）',
        '🚨 被捕押送：高舉「押送中」標示證防重複被捕，下輪日間赴大學站 Inno 330 服刑／解填字越獄',
      ],
      housed: [
        '🛡️ 留在煙囪屋內絕對安全，安心休息至下輪日間（禁霸位外出）',
        '🤝 屋內可自由交易薑餅幣、互換道具卡、查電子線索庫與用「我諗諗先」',
        isTwistNight
          ? '🗺️ 最後一夜，與同屋商議第 4 回合搶點或下山登車分工'
          : '🔍 核對手上的村史碎片與線索，拼湊山村秘密',
      ],
      roaming: [
        '🛣️ 4 條官方山道已封鎖，僅可沿 1 號校巴主幹道移動躲避巡邏',
        '📸 被 1x 原生焦距拍照＋大聲叫名＋通報群點名即算捕獲',
        isTwistNight
          ? '🔴 紅鼻子隊長亮出發光紅鼻免捕，並可親手執法或特赦各 1 次'
          : '🛡️ 嚴禁進入任何室內區域或躲進洗手間避戰',
      ],
      jailed: [
        '🪪 獲悉被捕後，全程高舉「押送中」標示證享有免重複捕捉護盾',
        '🚶 沿主路步行前往大學站 Inno 330 反省室登記',
        '⏰ 準備於下輪日間尚餘足夠刑期前報到服刑（保底 10m+$5，破填字減 10m）',
      ],
    };

    const compactNightTasks: CompactGuideTask[] = [
      { title: '屋內留宿：休息、交易、查線索', badge: '安全免捕', detail: '禁止霸位後擅自外出' },
      { title: '戶外逃亡：沿 1 號校巴主幹道避巡邏', badge: '禁室內／廁所', detail: '1x 拍照＋叫名即捕' },
      { title: '被捕押送：高舉「押送中」證', badge: 'Inno 330', detail: '下輪日間報到服刑（10m+$5）' },
    ];

    return {
      headline:
        nightStatus === 'overview'
          ? '🦌 夜晚・留宿休息／戶外逃亡'
          : nightStatus === 'housed'
          ? '🔥 夜晚・煙囪屋安全留宿'
          : nightStatus === 'jailed'
          ? '🚨 夜晚・押送中前往 Inno 330'
          : '🦌 夜晚・風雪亡命躲避巡邏',
      moodBadge:
        nightStatus === 'housed'
          ? '安全免捕'
          : nightStatus === 'jailed'
          ? '押送護盾'
          : '追逐 10m＋緩衝 2m',
      actions: statusActions[nightStatus],
      compactTasks: compactNightTasks,
      routeStatus: [
        { label: '🛣️ 主幹道', open: true, detail: '1號線步行' },
        { label: '🌲 山道捷徑', open: false, detail: '大雪封鎖' },
        { label: '🚪 室內', open: false, detail: '禁入／禁廁' },
      ],
      tips: [
        '⚠️ 全程無肢體接觸，切勿推撞或在樓梯奔跑',
        isTwistNight
          ? '🔑 反省室與填字盤藏有重要謎題與秘密'
          : '🔓 入獄別慌張，下輪日間可憑填字越獄大幅減刑重返戰局',
      ],
      warnings: [
        '🚫 嚴禁跑樓梯、攀爬、乘搭校巴或躲進洗手間',
        '🤐 押送期間禁止大部分道具交互',
      ],
      quickFact: '📍 5 名巡邏員只會在各自據點周邊戶外平路分段巡邏，不會跨區追擊',
    };
  }

  // Round 4 Final 1 (40m Day) & Final 2 (20m Final Battle / Sled Open)
  const isFinal2 = step.phaseKind === 'final2';
  const r4Actions =
    faction === 'red'
      ? [
          isFinal2
            ? '🔴 17:55 極地雪橇已解封！憑 3 件雪橇部件赴大學站驗票領登車順位籌（無現金折抵）'
            : '🔴 最後 40 分鐘日間！補齊 3 件雪橇部件並投幣壓低結界擴充座位',
          '🛷 紅隊佔點決定座位：0 點 3 席｜1 點 8 席｜2 點 14 席｜3 點以上無限席',
          '🏅 成功登車 +8 分；若團隊勝但未登車，個人最終積分須扣 40%',
        ]
      : faction === 'blue'
      ? [
          isFinal2
            ? '🔵 最後 20 分鐘死守 ≥3 據點！每投 $1 換 +2 分金色榮譽貼紙'
            : '🔵 最後 40 分鐘日間搶點與完成暗線，每 10 分鐘查閱網頁戰況',
          '⚠️ 提防「聖誕之父的手令」終局逆轉 1 個據點歸屬，盡量多守保險',
          '🏆 守住 3 個以上據點即全員個人勝，穩奪 100% 積分',
        ]
      : [
          isFinal2
            ? '🛷 17:55–18:15 大學站極地雪橇開放驗票（須出示 3 件雪橇部件）'
            : '🔥 第 4 回合不設黃昏與夜晚！最後一輪解題、拔河搶點與完成五大暗線',
          '📦 據點開放投幣拔河（$1 = +2 分貼紙）；商店營業至 18:15',
          '🏁 18:15 前完成網頁「紅毛羅賓」指認，完場返龐萬倫 202 結算頒獎',
        ];

  const compactR4Tasks: CompactGuideTask[] =
    faction === 'red'
      ? [
          {
            title: isFinal2 ? '赴大學站極地雪橇驗票領順位籌' : '補齊 3 件雪橇部件＋壓低結界',
            badge: isFinal2 ? '驗票中' : '無夜晚',
            detail: '須出示 3 件雪橇部件（無現金折抵）',
          },
          { title: '紅隊佔點決定雪橇座位數', badge: '0/1/2/3+點', detail: '3 席｜8 席｜14 席｜無限席' },
          { title: '登車 +8 分；未登車扣 40% 個人分', badge: '18:15 截龍' },
        ]
      : faction === 'blue'
      ? [
          {
            title: isFinal2 ? '最後 20 分鐘死守 ≥3 據點' : '最後日間搶點與完成暗線',
            badge: '≥3 據點勝',
            detail: '每 10 分鐘查閱網頁戰況',
          },
          { title: '提防「聖誕之父的手令」逆轉據點', badge: '多守保險' },
          { title: '守住 ≥3 點即全員穩奪 100% 積分', badge: '18:15 截數' },
        ]
      : [
          {
            title: isFinal2 ? '大學站極地雪橇開放驗票' : '最後一輪解題、拔河搶點與暗線',
            badge: isFinal2 ? '3 件部件' : '不設夜晚',
          },
          { title: '據點投幣拔河＆商店營業至完場', badge: '2 貼紙／格' },
          { title: '18:15 截數截龍返 PML 202 頒獎', badge: '準時完場' },
        ];

  return {
    headline: isFinal2
      ? '🛷 最後決戰（17:55–18:15）・極地雪橇解封'
      : '🔥 第 4 回合日間（17:15–17:55）・終局搶點',
    moodBadge: isFinal2 ? '最後 20 分鐘' : '終局無夜晚',
    actions: r4Actions,
    compactTasks: compactR4Tasks,
    showRewardTable: !isFinal2,
    routeStatus: [
      { label: '🛷 極地雪橇', open: isFinal2, detail: isFinal2 ? '驗票中' : '17:55解封' },
      { label: '🛍️ 雪具店', open: true, detail: '至18:15' },
      { label: '🚌 校巴', open: false, detail: '禁乘' },
    ],
    tips: [
      '🏅 貼紙 +2｜🍪 餘幣 +1｜🎁 有效道具依稀有度 +1/+3/+5/+8｜📜 村史 3 張起每張 +2',
      '⏳ 結算順序：①坎卜斯的殘念 → ②聖誕之父的手令 → ③5 據點歸屬 → ④平手決勝',
    ],
    warnings: ['⏰ 18:15 鐘響準時截數截龍，務必預留步行下山或返回 PML 202 時間'],
    quickFact: '🎯 紅毛羅賓保密獎池共 60 分，由成功指認者平分（上限 20 分/人）',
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
      '總控手機／平板（已開啟工作人員控場台＋單向廣播群管理權）',
      '迷你手持大聲公 2 個、10000mAh 以上充電寶',
      '異星噩兆牌堆（或直接使用本系統內建隨機抽卡）',
      '備用薑餅幣金庫、基礎急救包',
      'GM 玩家分數總覽與《遊戲紀錄》核對表',
    ],
    secretNotes: [
      '戰局嚴重一邊倒時，可於回合交接時按預案抽取平衡用「異星噩兆」微調局勢。',
      '紅鼻子隊長可拍照出示身份卡私訊司令台，代發全局限 1 次之「隊長號令」全場可視廣播。',
      '遇安全事故、嚴重通訊故障或大雨，立即發佈「緊急暫停」或「雨程方案（移入相鄰有蓋通道）」。',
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
      '「營業中／已打烊」雙面掛牌',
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
    location: '據點 1 潤昌堂/煲底/圖書館｜據點 2 善衡–范克廉',
    shortTag: '上層關主',
    gearChecklist: [
      '雙面 A4 過膠題紙資料夾（4 階段隔層 × 3 色 L 袋＋回收袋）與解答速查頁',
      '薑餅幣找續袋（多備 1 幣零錢方便派獎）',
      '普通技能卡堆、線索卡堆、煤炭卡備用堆、雪橇啟動部件 3 件',
      '到達順位號碼牌 (1–15 號)、金色榮譽貢獻貼紙 60 枚',
      '雙槽暗箱＋三面摺疊遮擋板、雙面據點狀態牌、紙本後備紀錄表',
      '溫迪哥變裝包（發光鹿角頭箍、腳繫鈴鐺、黑色披風，切勿混入發光紅鼻！）',
    ],
    secretNotes: [
      '據點 1、2 採全場統一標準解謎報酬（一般題 1–2 人每人 3 幣／3–5 人共 20 幣；高額題「願力匯聚」1–2 人每人 6 幣／3–5 人共 32 幣）。',
      '黃昏 2 分鐘逃生緩衝內「嚴禁追捕」，必須完成向司令台回報「到場人數＋最低成交價」及換裝。',
      '第 3–4 回合暗箱派發之金色榮譽貼紙「完全統一不辨紅藍」，防旁人看出投幣方向！',
    ],
  },
  {
    id: 'cp_lower',
    title: '據點 3–5 關主兼馴鹿 (#3–#5)',
    count: '3 人',
    location: '據點 3 伍何曼原–何草｜據點 4 眾志堂–YIA｜據點 5 利黃瑤璧–三兄弟',
    shortTag: '中下關主',
    gearChecklist: [
      '雙面 A4 過膠題紙資料夾（4 階段隔層 × 3 色 L 袋＋回收袋）與解答速查頁',
      '薑餅幣找續袋、普通技能卡堆、線索卡堆、煤炭卡備用堆、雪橇啟動部件 3 件',
      '到達順位號碼牌 (1–15 號)、金色榮譽貢獻貼紙 60 枚',
      '雙槽暗箱＋三面摺疊遮擋板、雙面據點狀態牌、紙本後備紀錄表',
      '溫迪哥變裝包（發光鹿角頭箍、腳繫鈴鐺、黑色披風）',
    ],
    secretNotes: [
      '據點 3–5 採標準解謎報酬（一般題 1–2 人每人 3 幣／3–5 人共 20 幣；高額題「願力匯聚」1–2 人每人 6 幣／3–5 人共 32 幣）。',
      '夜間嚴格於所屬據點周邊戶外平路分段巡邏（不出區），捕獲採 1x 原生焦距＋閃光燈拍照＋叫名上群。',
      '若夜間遇玩家亮出發光紅鼻信物（紅鼻子隊長）須立即放行；若其於捕獲 1 分鐘內喝令特赦，必須撤銷該次捕獲。',
    ],
  },
  {
    id: 'jailer',
    title: '馴鹿 #6 獄卒（第 4 回合兼檢票員）',
    count: '1 人',
    location: '大學站廣場至 Inno 330（底層終點）',
    shortTag: '獄卒/檢票',
    gearChecklist: [
      'A3 過膠中文縱橫填字盤 3 張（10 秒抹淨輪換）＋白板筆與濕紙巾',
      '實體 4 位數密碼鎖＋透明收納盒 3 套（內裝越獄通行證＋5 件雪橇部件）',
      '㊙️ 紅鼻子隊長秘密套裝（高亮度發光紅鼻＋專屬技能卡＋印章，貼身保管防提前曝光！）',
      '綠色「NICE 已感化」光敏印章',
      '第 4 回合雪橇「登車順位籌」(1–12+ 號) 與驗票登記表',
    ],
    secretNotes: [
      '㊙️ 對講機獨腳戲（於反省室外大聲演給囚犯聽）：「喂？你幾時嚟換更吖？咩話？大佬唔見咗？佢唔係啱啱重傷，昏迷緊咩？下！你冇睇住，唔見咗！？應該失埋憶？你快啲去搵啦，佢個紅鼻哥咁顯眼！係咁啦，我頂住先，你快手啦！」',
      '㊙️ 紅鼻子歸隊（唯一名額先到先得）：囚犯出獄核銷時單獨低語「紅鼻歸隊」→ 首位若為紅隊即秘密反水轉藍覺醒（+15 分），若為藍隊則直接升級（+10 分），密授【隊長套裝】；後續再有人說暗號則私派 2 枚薑餅幣。',
      '第 4 回合即使紅隊於第 3 回合刻意坐監卡位，開局仍須親手解開密碼鎖方可出獄排隊驗票！',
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

  if (role === 'command') {
    if (step.phaseKind === 'day') {
      return {
        focus: `控時 ${step.roundLabel} 日間，監察現場秩序與通訊`,
        checklist: [
          `廣播宣佈 ${step.roundLabel} 日間開始並啟動全場計時`,
          step.roundId === 'r3'
            ? '開啟「據點佔領」分頁，即時記錄 5 名關主回報的暗箱結界變化'
            : '留意關主回報題庫消耗與現場異常（中暑／跌傷／規則爭議）',
          step.roundId === 'r3'
            ? '隨時待命處理紅鼻子隊長私訊出示身份卡申請之「隊長號令」全場廣播'
            : '於日間結束前 5 分鐘於群組發出黃昏預警提示',
        ],
        scriptLabel: '本段標準廣播稿',
        scriptText: step.broadcastTemplate,
      };
    }
    if (step.phaseKind === 'dusk') {
      return {
        focus: `主持 ${step.roundLabel} 黃昏暗拍（5 分鐘入住＋3 分鐘逃生緩衝）與收集 5 屋行情`,
        checklist: [
          '確認龐萬倫 202 店主已準時翻牌「已打烊」封館',
          '第 5 分鐘準時廣播各煙囪屋截龍開標（每屋 3 床位，全場共 15 床）',
          '開標後啟動 3 分鐘逃生緩衝倒數，於「煙囪暗拍」分頁收齊 5 屋「到場人數＋最低成交價」並廣播',
        ],
        scriptLabel: '黃昏廣播稿',
        scriptText: step.broadcastTemplate,
        alert: '必須確認 5 位關主皆已收到廣播才正式宣佈「夜晚開始」放人追捕！',
      };
    }
    if (step.phaseKind === 'night') {
      return {
        focus: `監控 ${step.roundLabel} 夜晚捉人通報群與現場安全（10m 追逐＋2m 緩衝）`,
        checklist: [
          '實時核對馴鹿 #1–#5 上傳之「1x 原生焦距相片＋叫名」捕獲通報',
          '若紅鼻子隊長發相執行「禁軍統領」親手捕人或 1 分鐘內特赦，即時於群組核實公告',
          '於最後 2 分鐘轉場緩衝預備停巡廣播與下輪隨機事件（第 3 回合另備 R4 終局切換）',
        ],
        scriptLabel: '夜晚啟動廣播稿',
        scriptText: step.broadcastTemplate,
      };
    }
    if (step.phaseKind === 'twist') {
      return {
        focus: '主持 15 分鐘中場反轉儀式（16:00–16:15）・揭曉感化村秘密！',
        checklist: [
          '16:00 發佈「忘憂魔法失效」緊急廣播（內附專屬自動解封連結）',
          '提醒全場同步刮開銀色身份卡並給予獨立 15 分鐘重組與閱讀下半場規則',
          '向 5 名關主確認全部據點已翻轉為「封印魔法陣」（-10 至 +10），備妥金色榮譽貼紙',
        ],
        scriptLabel: '㊙️ 中場真相緊急廣播稿',
        scriptText: step.broadcastTemplate,
        alert: '請務必於廣播中清楚說明組隊申報投幣拔河效率表與每 10 分鐘網頁更新戰況機制。',
      };
    }
    return {
      focus: `主導第 4 回合終局決戰（${step.phaseLabel}）與 18:15 完場結算`,
      checklist: [
        step.phaseKind === 'final1'
          ? '17:15 廣播第 4 回合日間開始（不設黃昏與夜晚），監控每 10 分鐘網頁戰況與晚餐外賣'
          : '17:55 準時廣播大學站「極地雪橇」正式解封！',
        step.phaseKind === 'final2'
          ? '於最後 10 分鐘／5 分鐘／1 分鐘倒數廣播，18:15 準時宣佈完場截數與大學站截龍'
          : '持續追蹤「聖誕之父的手令」、「隊長號令」及網頁羅賓指認進度',
        '18:15 於龐萬倫 202 集合，按序結算：①坎卜斯的殘念 → ②聖誕之父的手令 → ③5 據點歸屬 → ④平手決勝',
      ],
      scriptLabel: '第 4 回合終局廣播稿',
      scriptText: step.broadcastTemplate,
    };
  }

  if (role === 'shop') {
    if (step.phaseKind === 'day' || step.phaseKind === 'final1' || step.phaseKind === 'final2') {
      return {
        focus: '龐萬倫 202「炎公雪具」營業中（公開貨架 5 件，每次 1 隊約 1.5–2 分鐘）',
        checklist: [
          '確認門外掛牌已翻至「營業中」；商店不販售雪橇部件',
          '貨架統一公開展示 5 件明碼實價貨品（普通 $5／稀有 $10／史詩 $16，每輪隨機換貨）',
          '留意帶齊指定線索前來拆穿你「聖誕老人」身份的玩家：密頒《聖誕之父的手令》並蓋章紀錄 +15 分！',
          ...(step.roundId === 'r4' ? ['第 4 回合營業至 18:15 完場方封館收檔'] : []),
        ],
        scriptLabel: '店主隱藏台詞提示',
        scriptText: '「好～～原來你係咁諗嘅……好～～睇啱邊件道具就拎啦！（笑）」',
      };
    }
    if (step.phaseKind === 'dusk') {
      return {
        focus: '準時封館打烊補貨！',
        checklist: [
          '聞黃昏鐘響立刻將掛牌翻至「已打烊」',
          '禮貌請出未完成排隊之隊伍，提醒立即趕赴煙囪屋領籌號',
          '利用黃昏與夜間盤點並更換下輪 5 件公開貨架商品',
        ],
        alert: '黃昏一到必須準時封館，避免延誤玩家暗拍！',
      };
    }
    return {
      focus: step.phaseKind === 'twist' ? '中場盤點貨架與高階卡庫存' : '封館待機與點算薑餅幣',
      checklist: [
        '盤點各稀有度實體道具卡庫存與剩餘貨架價目牌',
        '協助司令台核對紀錄表或補充找續用薑餅幣',
        ...(step.phaseKind === 'night' ? ['夜晚結束前做好準備，於下輪日間鐘響一刻翻牌「營業中」'] : []),
      ],
    };
  }

  if (role === 'cp_upper' || role === 'cp_lower') {
    if (step.phaseKind === 'day') {
      const isR3 = step.roundId === 'r3';
      return {
        focus: `駐守據點${isR3 ? '＋組隊投幣拔河記分' : '＋派獎計時'}`,
        checklist: [
          '答題前先核對「題目印花卡」（每點每輪限訪 1 次），讓玩家選題類盲抽並限時 5 分鐘（支援 QR 掃碼對答案）',
          '核對解答速查冊，通關派發該題專屬線索卡兌換序號、薑餅幣與道具卡',
          ...(isR3
            ? [
                '組隊投幣拔河（-10 至 +10）：核實申報人數與是否含藍隊（混藍全歸藍），即場錄入「據點佔領 → 組隊版」並每 $1 派 1 張金色榮譽貼紙',
                '3–5 人 $2/格｜1–2 人 $3/格｜藍單人 $2/格｜紅鼻子隊長 $1/格（單次上限 3 格）',
                '控管限量雪橇部件發放並維持 10 分鐘非實時更新節奏',
              ]
            : [
                step.roundId === 'r1'
                  ? '第 1 回合須以固定 5 人小隊集體解題；5 據點獎勵劃一（1/2/3/4/5 人：$6/$8/$30/$32/$30）'
                  : '第 2 回合開放 1–5 人自由組隊申報，核對實際人數劃一派獎',
              ]),
        ],
        alert: step.roundId === 'r2' ? '第 2 回合起開放自由組隊，務必先核對印花卡及實際參與人數再派獎！' : undefined,
      };
    }
    if (step.phaseKind === 'dusk') {
      return {
        focus: '黃昏 8 分鐘：前 5 分鐘領籌暗拍（3 床位）→ 後 3 分鐘逃生緩衝匯報＋變裝！',
        checklist: [
          '停止受理新解謎與拔河，宣佈據點轉為煙囪屋（固定 3 個床位）並派發排隊籌號（1 號起）',
          '第 5 分鐘準時截龍，倒數「3、2、1」同步亮牌暗拍（開標不改價）；前 3 名付幣入住（同價按籌號先後決定）',
          '🚨 第 4 名起不扣幣，令其於後 3 分鐘逃生緩衝撤入戶外主幹道（緩衝期內嚴禁追捕！）',
          '立即依範本向司令台回報「到場人數」及「最低成交價」，並換裝馴鹿（發光鹿角＋黑披風）待廣播入夜',
        ],
        scriptLabel: '關主 3 分鐘內匯報範本（點按複製）',
        scriptText: '【煙囪屋 #__ 暗拍匯報】到場人數：__ 人｜成功入住：__ 人｜最低成交價：__ 薑餅幣（已換裝就位）',
      };
    }
    if (step.phaseKind === 'night') {
      return {
        focus: '化身溫迪哥／神聖馴鹿・分段平路巡邏捕獲（10m 追逐＋2m 緩衝）',
        checklist: [
          '僅沿所屬據點周邊戶外平路分段巡邏（不跨區、不進室內／洗手間）',
          '發現遊蕩者：手機 1x 原生焦距（嚴禁變焦）拍攝任何身體或物品部分，同時大聲喊出姓名／花名並上傳通報群',
          '若遇亮出發光紅鼻信物之紅鼻子隊長：立即放行！若其於通報後 1 分鐘內喝令特赦，必須撤銷捕獲',
          step.roundId === 'r3'
            ? '最後 2 分鐘緩衝即刻停捕卸裝，永久收妥變裝包（第 4 回合不設黃昏與夜晚）'
            : '最後 2 分鐘緩衝即刻停捕卸裝並重開據點迎接下輪日間',
        ],
        scriptLabel: '捕獲通報範本',
        scriptText: '🦌 捕獲【玩家姓名】！（地點：據點附近主路，請高舉「押送中」前往大學站 Inno 330）',
        alert: '切勿於樓梯間追跑！看到高舉「押送中」標示證之玩家請放行勿重複捕捉。',
      };
    }
    if (step.phaseKind === 'twist') {
      return {
        focus: '15 分鐘據點換裝（16:00–16:15）：翻轉「封印魔法陣」＋切換 R3 題庫！',
        checklist: [
          '將據點翻轉為「封印魔法陣」（數值軌 -10 至 +10）',
          '備妥金色榮譽貢獻貼紙與限額雪橇部件',
          '切換至第三回合題庫（含「願力匯聚」）',
        ],
      };
    }
    return {
      focus: `第 4 回合終局搶點受理（${step.phaseLabel}）`,
      checklist: [
        '高速受理第 4 回合謎題與投幣拔河，逐筆錄入 GM 後台並派發金色榮譽貼紙',
        step.phaseKind === 'final1'
          ? '⏰ 17:55 配合司令台進入最後決戰階段（大學站雪橇解封）！'
          : '⏰ 18:15 聞完場鐘響即刻截數鎖定結界值！',
        ...(step.phaseKind === 'final2'
          ? ['與司令台核對最終結界數值後，收拾據點所有物資與剩餘籌碼返回龐萬倫 202 協助結算']
          : []),
      ],
    };
  }

  // Jailer (#6)
  if (step.phaseKind === 'night') {
    return {
      focus: '大學站 Inno 330 收押夜晚被捕玩家',
      checklist: [
        '接收高舉「押送中」前來報到之被捕玩家，核對通報群名單登記入獄',
        '告知囚犯下輪日間須於尚餘足夠刑期前報到服刑（保底 10 分鐘＋$5，每欠 $1 加 1m 上限 15m；破填字減 10m）',
      ],
    };
  }
  if (step.phaseKind === 'day') {
    return {
      focus: '監看監獄解謎・演繹對講機獨腳戲與紅鼻子暗號交接',
      checklist: [
        '依刑期規則受理入獄（保底 10m+$5，每欠 $1 多坐 1m 最高 15m），發放 A3 過膠中文縱橫填字盤與白板筆',
        '核實 4 位數開鎖密碼即可減免 10 分鐘刑期，10 秒抹淨填字盤並重置',
        '若紅鼻子隊長未覺醒，適時於反省室外大聲演出「對講機獨腳戲」',
        '若囚犯出獄時單獨低語「紅鼻歸隊」：首位即密授【隊長套裝】（紅轉藍 +15／藍升級 +10 並蓋章）；後續說出暗號者私派 2 枚薑餅幣',
      ],
      scriptLabel: '㊙️ 獄卒對講機獨腳戲台詞（點按複製）',
      scriptText:
        '「喂？你幾時嚟換更吖？咩話？大佬唔見咗？佢唔係啱啱重傷，昏迷緊咩？下！你冇睇住，唔見咗！？應該失埋憶？你快啲去搵啦，佢個紅鼻哥咁顯眼！係咁啦，我頂住先，你快手啦！」',
    };
  }
  if (step.phaseKind === 'final1' || step.phaseKind === 'final2') {
    return {
      focus: step.phaseKind === 'final2'
        ? '🛷 17:55–18:15 大學站「極地雪橇」正式解封驗票'
        : '佈置大學站「極地雪橇」檢票口（同步處理 R3 囚犯服刑／越獄）',
      checklist: [
        step.phaseKind === 'final2'
          ? '核對前來排隊之紅隊登車門檻：須親自出示 3 件「雪橇部件」（無現金折抵）'
          : '完成 R3 囚犯服刑／填字越獄，並於 17:55 前佈置大學站外空地雪橇檢票口',
        '嚴格按驗票完成先後順序派發「登車順位籌」（1 號起跳）並登記玩家姓名／編號',
        step.phaseKind === 'final2'
          ? '⏰ 18:15 完場鐘響即刻截龍！封存「登車順位籌」總名單帶回龐萬倫 202 供終局判定'
          : '17:55 準時配合司令台廣播開啟雪橇檢票口',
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
// 3. 組隊投幣佔點計算器 & 煙囪屋暗拍彙總器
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

export function summarizeDuskAuction(houses: DuskHouseRecord[], totalPlayers = OFFICIAL_PLAYER_COUNT): DuskNightSummary {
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
