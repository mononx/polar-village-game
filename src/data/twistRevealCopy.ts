export interface TwistRevealChapter {
  id: 'ch1' | 'ch2' | 'ch3';
  title: string;
  accentBorderClass: string;
  titleClass: string;
  paragraphs: string[];
  climaxQuote?: string;
  afterClimaxParagraphs?: string[];
}

export interface TwistRevealFactionCard {
  id: 'red' | 'blue';
  emoji: string;
  title: string;
  body: string;
}

export interface TwistRevealBullet {
  label: string;
  body: string;
}

export interface TwistRevealRule {
  number: 1 | 2 | 3 | 4;
  title: string;
  lead?: string;
  paragraphs?: string[];
  bullets?: TwistRevealBullet[];
  warningHighlight?: string;
  showFactions?: boolean;
}

export interface TwistScrollMetrics {
  scrollTop: number;
  clientHeight: number;
  scrollHeight: number;
}

export const TWIST_ACK_STORAGE_KEY = 'polar_village_twist_ack_v1';

export const TWIST_REVEAL_CLIMAX_QUOTE =
  '這兩晚，其實是你們親手幫惡魔，鬆開了牠身上的鎖鏈。';

export const TWIST_REVEAL_CHAPTERS: readonly TwistRevealChapter[] = [
  {
    id: 'ch1',
    title: '記憶碎裂・你們到底是誰',
    accentBorderClass: 'border-l-gold-400',
    titleClass: 'text-gold-300',
    paragraphs: [
      '各位，兩輪的黃昏拍賣剛剛結束了。',
      '隨著你們把越來越多的薑餅幣投進五間煙囪屋，埋在雪地底下的古老封印，終於撐不住，又往外鬆動了一大截。',
      '一股冰冷的魔力就這樣從裂縫裡慢慢滲了出來。它貼著地面散開，也「啪」的一聲，打碎了籠罩在你們頭上最後一絲忘憂魔法。',
      '短暫的暈眩過後，記憶終於回來了。你們想起來了——自己到底是誰。',
      '你們從來都不是什麼無辜受困的旅人。你們其實是臭名昭著的「極地惡童」，之所以會來到這座極地山村，是因為你們闖了大禍，被送來這裡接受管教、學習改過自新的。你們被村長聖誕老人施加了忘憂魔法，忘掉以往為非作歹的過去。',
    ],
  },
  {
    id: 'ch2',
    title: '馴鹿護衛隊的真相',
    accentBorderClass: 'border-l-rose-400',
    titleClass: 'text-rose-300',
    paragraphs: [
      '只是，這座村莊的好日子並沒有撐多久。',
      '今年，一直守護山村的村長力量日漸衰弱。惡魔派來的特務看準了這個破綻，決定乘虛而入。牠們動作很快，先偷偷處理掉了最難應付的護衛隊長，接著趁虛而入，一舉擊傷了村長。',
      '說到這裡，你們前兩晚最怕、在街上到處追人的「溫迪哥部隊」，其實根本不是什麼怪物——他們原本是守護山村的「馴鹿護衛隊」，只是在惡魔魔力的影響下，大家把他們看成了駭人的模樣。',
      '更慘的是，自從失去了隊長，其餘隊員徹底群龍無首，腦裡只記得最死板的規矩：天一黑就機械式出來巡邏戒嚴，街上見人就捉。而且，沒有村長和隊長的許可，他們根本不敢踏進封印遺跡半步——結果，這幾處本來最神聖的禁地，反而變成了惡魔手下最安全的藏身之處。',
    ],
  },
  {
    id: 'ch3',
    title: '五間煙囪屋的騙局',
    accentBorderClass: 'border-l-amber-400',
    titleClass: 'text-amber-200',
    paragraphs: [
      '村長重傷倒下，護衛隊又不敢入內，村裡就只剩下剛好失去記憶的你們了。',
      '於是，那批惡魔手下換上一副好心人的嘴臉，開始哄騙你們這群失憶的孩子。牠們跟你們說，外頭有多危險，只有五間煙囪屋才是安全屋；又騙你們說，村裡的其他人早就討厭你們，根本不歡迎你們。',
      '你們相信了。為了搶一個過夜的床位，這兩晚，你們透過一場又一場拍賣，爭先恐後地掏出薑餅幣，把裡面藏著的願力，一點一點送進了屋主手裡。',
      '現在，總算看清實情了。',
      '那五間煙囪屋，的確因為法力而有保護效果，但其實從來都不是什麼安全屋，而是用來封印村莊大惡魔的五座「封印陣」。這兩晚跟你們交易的五名屋主，全都是惡魔的手下。至於你們一直見不到的其他村民——他們早就為了避開這場災難，全部疏散離開了。',
    ],
    climaxQuote: TWIST_REVEAL_CLIMAX_QUOTE,
    afterClimaxParagraphs: [
      '現在，因為五名特務弄出的動靜過大，他們暫且撤離。此地獨留無人鎮守的封印，一切如常，你們仍然要注入薑餅幣換取封印力量的保護，但或者你們還能對封印做些甚麼......',
    ],
  },
];

export const TWIST_REVEAL_RULES_INTRO =
  '記憶回來了，真相也擺在眼前。接下來來到下半場，遊戲的玩法會有大轉變，先跟大家講一遍新規則的大概，具體數值和詳細判定大家稍後看規則文件就好。';

export const TWIST_REVEAL_FACTIONS: readonly TwistRevealFactionCard[] = [
  {
    id: 'red',
    emoji: '🔴',
    title: '紅隊・壞小孩（28人）',
    body: '本性難移、決定繼續作惡的一派，目標是打破村莊的封印。',
  },
  {
    id: 'blue',
    emoji: '🔵',
    title: '藍隊・乖孩子（14人）',
    body: '在山村接受管教後真心醒悟的一派，決定站出來幫村長守住封印。',
  },
];

export const TWIST_REVEAL_RULES: readonly TwistRevealRule[] = [
  {
    number: 1,
    title: '陣營分化：紅隊（壞小孩）vs 藍隊（乖孩子）',
    lead: '記憶恢復後，大家要確認自己的真實陣營（記得保密，不要隨便亮卡，仍有指認機制）：',
    showFactions: true,
  },
  {
    number: 2,
    title: '團隊勝利條件與「結界佔點」',
    paragraphs: [
      '從下半場開始，五個據點會同步成為「結界」，雙方要透過「結界佔點」來爭奪控制權。到了遊戲結束，佔領據點數量較多的一方，就會贏得團隊勝利。',
    ],
  },
  {
    number: 3,
    title: '「結界佔點」的關鍵：組隊與滲透',
    lead: '大家將會帶著薑餅幣到據點，投幣推動結界的歸屬。這裡有兩個核心重點：',
    bullets: [
      {
        label: '組隊合作',
        body: '結伴一起去佔點，效率會比單打獨鬥高得多，所以多數人會選擇找隊友抱團行動。',
      },
      {
        label: '暗中滲透',
        body: '人數較少的藍隊（乖孩子）雖然人少，卻能混進大隊伍裡暗中反制——只要一支組隊裡面混入了藍隊成員，這一次投幣的效果就會反轉，變相幫藍隊推進結界。跟誰結盟、能不能信身邊的人，將會是下半場最大的博弈。',
      },
    ],
  },
  {
    number: 4,
    title: '紅隊必修任務：雪橇逃脫',
    paragraphs: [
      '最後，紅隊（壞小孩）除了要搶據點之外，還有一件必須完成的事——搭上極地雪橇逃離山村。',
    ],
    warningHighlight:
      '記住，雪橇逃脫並不是「一搭上就直接贏」的捷徑，而是紅隊無論如何都要做到的保底條件。就算紅隊在結界佔點贏得了團隊勝利，個人如果沒有成功搭雪橇逃走，完場結算時一樣會被扣分。所以紅隊既要顧著搶點，也要抓緊時間準備逃生。',
  },
];

export const TWIST_REVEAL_CLOSING =
  '故事講完了，下半場的大方向也在這裡。具體的佔點規則、分數與逃生細節，請大家參考接下來派發的新規則說明——準備好的話，請你撕開身份卡上面的貼紙，確認自己的身份。';

interface StoredTwistAck {
  acked: true;
  cloudTwistUpdatedAtMs: number;
}

export function hasAcknowledgedTwist(cloudTwistUpdatedAtMs = 0): boolean {
  try {
    const raw = localStorage.getItem(TWIST_ACK_STORAGE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as Partial<StoredTwistAck>;
    if (!parsed || parsed.acked !== true) return false;
    const storedTs =
      typeof parsed.cloudTwistUpdatedAtMs === 'number' && Number.isFinite(parsed.cloudTwistUpdatedAtMs)
        ? Math.max(0, Math.floor(parsed.cloudTwistUpdatedAtMs))
        : 0;
    const cloudTs =
      Number.isFinite(cloudTwistUpdatedAtMs) && cloudTwistUpdatedAtMs > 0
        ? Math.floor(cloudTwistUpdatedAtMs)
        : 0;
    if (cloudTs > 0 && storedTs > 0 && cloudTs > storedTs) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function markTwistAcknowledged(cloudTwistUpdatedAtMs = 0): void {
  try {
    const safeTs =
      Number.isFinite(cloudTwistUpdatedAtMs) && cloudTwistUpdatedAtMs > 0
        ? Math.floor(cloudTwistUpdatedAtMs)
        : 0;
    const payload: StoredTwistAck = {
      acked: true,
      cloudTwistUpdatedAtMs: safeTs,
    };
    localStorage.setItem(TWIST_ACK_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // ignore storage quota / private mode
  }
}

export function clearTwistAcknowledged(): void {
  try {
    localStorage.removeItem(TWIST_ACK_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

export function computeTwistScrollProgress(metrics: TwistScrollMetrics): {
  pct: number;
  reachedBottom: boolean;
} {
  const scrollable = Math.max(0, metrics.scrollHeight - metrics.clientHeight);
  if (scrollable <= 24) {
    return { pct: 100, reachedBottom: true };
  }
  const clampedTop = Math.max(0, metrics.scrollTop);
  const reachedBottom = clampedTop + metrics.clientHeight >= metrics.scrollHeight - 28;
  const pct = reachedBottom
    ? 100
    : Math.min(99, Math.max(0, Math.round((clampedTop / scrollable) * 100)));
  return { pct, reachedBottom };
}

export type TwistSectionId = 'ch1' | 'ch2' | 'ch3' | 'rule1' | 'rule2' | 'rule3' | 'rule4';

export const TWIST_SECTION_IDS: readonly TwistSectionId[] = [
  'ch1',
  'ch2',
  'ch3',
  'rule1',
  'rule2',
  'rule3',
  'rule4',
];

export interface TwistReadProgressInput {
  readCount: number;
  totalSections: number;
  scrollPct: number;
  reachedBottom: boolean;
}

export function computeTwistMandatoryProgress(input: TwistReadProgressInput): {
  pct: number;
  allSectionsRead: boolean;
  canConfirm: boolean;
} {
  const total = Math.max(1, Math.floor(input.totalSections));
  const read = Math.min(total, Math.max(0, Math.floor(input.readCount)));
  const allSectionsRead = read >= total;
  if (!allSectionsRead) {
    return {
      pct: Math.min(85, Math.round((read / total) * 85)),
      allSectionsRead: false,
      canConfirm: false,
    };
  }
  if (input.reachedBottom) {
    return {
      pct: 100,
      allSectionsRead: true,
      canConfirm: true,
    };
  }
  const scrollPart = Math.round((Math.min(99, Math.max(0, input.scrollPct)) / 100) * 14);
  return {
    pct: Math.min(99, 85 + scrollPart),
    allSectionsRead: true,
    canConfirm: false,
  };
}

