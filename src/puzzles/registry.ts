export interface PuzzleMeta {
  slug: string;
  code: string;
  lookupCode?: string;
  category: '遁逃構想' | '願力匯聚' | '憶念迴響';
  stage: string;
  title: string;
  subtitle: string;
  durationSec: number;
  resetLabel: string;
  seeded: boolean;
  rewardText: string;
  introHeading: string;
  introText: string;
  rulesHeading?: string;
  rulesBullets: string[];
  postSolveClue?: string;
  gmQuickAnswer: string;
  gmHints: { stuck: string; tip: string }[];
  featured: boolean;
}

export const PUZZLE_REGISTRY: PuzzleMeta[] = [
  {
    slug: 'tao-r1-1',
    code: '逃 R1.1',
    lookupCode: '4RHF46',
    category: '遁逃構想',
    stage: '階段一',
    title: '塵封倉庫',
    subtitle: '手機觸控・滑塊華容道',
    durationSec: 300,
    resetLabel: '重置盤面',
    seeded: false,
    rewardText: '1–2人每人 3 幣｜3–5人整隊 20 幣（據點1、2每人+1）＋線索卡＋普通技能卡',
    introHeading: '【被暴風雪封鎖的山村……】',
    introText:
      '你們醒過來後，組隊探查過極地山村周遭，發現關口被溫迪哥部隊封鎖，即使想翻山，整座山村都被暴風雪籠罩，根本無法離開。「除非……有能夠破開風雪、甩開追捕的交通工具……？」想到此處，你們前往驛站尋找趁手的交通工具。一番擾攘後，你們終於打開了驛站旁的車廠倉庫門……',
    rulesHeading: '【華容道操作備忘】',
    rulesBullets: [
      '滑動方式：於手機螢幕直接拖曳方塊，移至相鄰的空白格內。',
      '物理限制：所有木箱與方塊不可旋轉、不可重疊，亦不可跨越其他障礙物。',
      '過關目標：挪開阻擋通道的雜物，將最大的目標方塊平穩推出底部出口。',
      '重置機制：若中途卡死，可點擊網頁「重置盤面」重來（倒數計時不會重置）。',
    ],
    postSolveClue:
      '遁逃構想・線索卡｜編號：逃 R1.1《塵封倉庫》\n你們艱辛地挪開旁邊雜物，把艙體推拉出來，藏在附近的灌木叢之中。但只有艙體又有何用呢？【線索：逃生需要更多部件】',
    gmQuickAnswer: '固定盤面（BFS 驗證最優 49 單位步）：先合併底部 (0,4) 與 (3,4) 兩格空位，再將長條橫木箱拉離中央通道。',
    gmHints: [
      { stuck: '兩格空位分散、大塊推唔郁', tip: '「試下將兩格空位湊埋一齊，先挪得郁大件雜物。」' },
      { stuck: '橫向長木箱堵死出口通道', tip: '「先將細方塊攝去角落，再將橫向木箱拉開。」' },
      { stuck: '越推越塞陷入死循環', tip: '「覺得越推越亂可以直接按重置盤面（倒數唔會重置）。」' },
    ],
    featured: true,
  },
  {
    slug: 'tao-r1-2',
    code: '逃 R1.2',
    category: '遁逃構想',
    stage: '階段一',
    title: '結霜油泵',
    subtitle: '盲測機械磅・火精靈燃料控制台',
    durationSec: 300,
    resetLabel: '排空油箱',
    seeded: false,
    rewardText: '1–2人每人 3 幣｜3–5人整隊 20 幣（據點1、2每人+1）＋線索卡＋普通技能卡',
    introHeading: '【你們拉開「極地維修師」舊店門……】',
    introText:
      '一個玻璃大缸映入眼簾，內頭流淌着如火焰般赤紅熾熱的「火精靈魔法燃料」。油錶早已結霜無法讀取升數，只能靠下方機械磅總重（kg）與試飛記錄推算目標注入量，並精準操控三個閥門完成點火！',
    rulesBullets: [
      '燃料換算：2 L = 3 kg（1.5 kg/L）；油箱上限 16 L；留意空罐本身重量！',
      '試飛紀錄：①空橇+暖爐開=7L｜②空橇+2貨+暖爐關=8L｜③空橇+3貨+暖爐開=13L。',
      '今次目標：【空橇＋2箱貨＋暖爐開啟】；點火失敗觸發 5 秒冷卻。',
    ],
    gmQuickAnswer: '目標 11 L（空橇4+2貨4+暖爐3）＝ 總重 20.5 kg（皮重 4.0 kg + 燃料 16.5 kg）。6 步最優解：灌 ➔ 灌 ➔ 抽 ➔ 分 ➔ 灌 ➔ 灌（4➔8➔6➔3➔7➔11 L）。',
    gmHints: [
      { stuck: '一直湊 16.5 kg 失敗', tip: '「未開閥門前，個磅係咪零？（空罐皮重 4.0 kg！）」' },
      { stuck: '疑惑分流唔係總重除二', tip: '「分流只排走一半燃料，唔會分走鐵箱皮重。」' },
      { stuck: '永遠卡喺雙數升數', tip: '「+4 同 -2 點加減都係雙數，點先可以變出單數？」' },
    ],
    featured: true,
  },
  {
    slug: 'yuan-r3-1',
    code: '願 R3.1',
    category: '願力匯聚',
    stage: '階段三（R3–4）',
    title: '星願圖靈機',
    subtitle: '致敬《Turing Machine》桌遊推理',
    durationSec: 300,
    resetLabel: '清除筆記',
    seeded: true,
    rewardText: '高資源題（不派線索卡）：1–2人每人 6 幣｜3–5人整隊 32 幣＋普通技能卡',
    introHeading: '【古舊穿孔算機發出清脆齒輪聲……】',
    introText:
      '結界中樞藏著聖誕老人昔日校驗鑄幣密鑰的古老算機，封存著由 ▲緋紅、■熾金、●蒼藍（各 1–5）構成的唯一三色密碼，並由 5 部驗證機（A–E）把關。善用每輪檢驗推演出 5 條暗藏真條件即可開啟寶庫！',
    rulesBullets: [
      '每部驗證機（A–E）列出的條件中，有且只有 1 條為真，且 5 部機缺一不可。',
      '每輪撥選一組提案（▲■●），最多問 3 部機（回傳 ✓/✗）；換下一輪須校準 5 秒。',
      '點擊條件標籤可做刪去／鎖定筆記；提交最終密碼答錯冷卻 8 秒。',
    ],
    gmQuickAnswer: '每局依 4 位數題號（#1000–#9999）確定性生成嚴格最小唯一解；請於下方輸入玩家題號即時查密碼及 5 條真條件。',
    gmHints: [
      { stuck: '唔明白驗證機 ✓/✗ 點解讀', tip: '「例如 A 機係比大小，入 ▲2 得 ✓ 就即刻證明 A 機真條件係 ▲<3！」' },
      { stuck: '問晒 5 部仲有兩個候選', tip: '「5 部機交集必定係唯一解，畫落白板筆刪去表再對一次！」' },
    ],
    featured: true,
  },
  {
    slug: 'yuan-r3-2',
    code: '願 R3.2',
    category: '願力匯聚',
    stage: '階段三（R3–4）',
    title: '星環雙願陣',
    subtitle: '極難・無邊界紅藍盲測星環',
    durationSec: 300,
    resetLabel: '重置盤面',
    seeded: true,
    rewardText: '高資源題（不派線索卡）：1–2人每人 6 幣｜3–5人整隊 32 幣＋普通技能卡',
    introHeading: '【山村地底傳來紅藍雙重嗡鳴……】',
    introText:
      '結界裂縫下的古祭壇同時吸納「惡童執念」的緋紅願爐與「洗心懺悔」的蒼藍願爐。星環邊緣刻滿空間星門（上下①–⑤相通、左右A–E相通），唯有徹底分流紅藍雙願、封死所有斷口，祭壇才會釋出海量薑餅幣！',
    rulesBullets: [
      '無牆壁星環：最頂接最底（①–⑤）、最左接最右（A–E），導管可穿邊界對接！',
      '紅爐連 3 座紅晶壇、藍爐連 3 座藍晶壇；25 格全通、0 漏口、嚴禁紅藍相接！',
      '結霜盲測：平時唔顯示光流，按「通電測試」閃光透視 2.5 秒並觸發 5 秒冷卻。',
    ],
    gmQuickAnswer: '每局依 4 位數題號確定性生成唯一解 3 紅＋3 藍星環；請於下方輸入玩家題號即時睇彩色正解圖。',
    gmHints: [
      { stuck: '以為最外圈唔可以指去邊界', tip: '「呢塊盤係冇牆壁㗎！A 列最左直通 A 列最右，① 欄最頂直通最底！」' },
      { stuck: '成日紫色混流短路', tip: '「紅晶壇一定唔可以駁去藍爐／藍壇，先畫出紅藍分界！」' },
    ],
    featured: true,
  },
  {
    slug: 'yuan-r3-3',
    code: '願 R3.3',
    category: '願力匯聚',
    stage: '階段三（R3–4）',
    title: '願力彩繪窗',
    subtitle: '致敬《Sagrada 聖家堂》彩窗骰子',
    durationSec: 300,
    resetLabel: '收回骰子',
    seeded: true,
    rewardText: '高資源題（不派線索卡）：1–2人每人 6 幣｜3–5人整隊 32 幣＋普通技能卡',
    introHeading: '【極地聖堂的彩繪玻璃窗碎裂散落……】',
    introText:
      '聖誕老人留下的願力彩窗鑲嵌著 16 枚魔力骰晶，其中 10 枚從窗框跌落。必須按聖堂古老的色彩與點數諧律將全部骰子歸位，同時令每行與每列的總願力點數精準吻合窗框刻度……',
    rulesBullets: [
      '將下方 10 枚待放骰子放入 4×4 空格（先點骰子再點空格；點已放骰子可收回）。',
      '上下左右相鄰兩格【不可同色】亦【不可同點數】，且須符合格子顏色框提示。',
      '每行右側與每列底部嘅點數總和須完全吻合目標值！',
    ],
    gmQuickAnswer: '每局依 4 位數題號生成合法 4×4 彩繪窗；於下方輸入題號即顯示全部 16 格顏色與點數正解。',
    gmHints: [
      { stuck: '顏色框同總和兼顧唔到', tip: '「先放有『指定顏色框』嘅 4 格，再睇邊一行總和最大／最小優先配 6 同 1！」' },
    ],
    featured: true,
  },
  {
    slug: 'yuan-r4-1',
    code: '願 R4.1',
    category: '願力匯聚',
    stage: '階段四（R4 決戰）',
    title: '冰盤孤騎',
    subtitle: '西洋棋 Solitaire Chess 5×5 連鎖清盤',
    durationSec: 300,
    resetLabel: '重置棋局',
    seeded: true,
    rewardText: '高資源題（不派線索卡）：1–2人每人 6 幣｜3–5人整隊 32 幣＋普通技能卡',
    introHeading: '【風雪中浮現一座 5×5 冰雕西洋棋盤……】',
    introText:
      '七枚被魔力凍結的古棋子矗立於雪地之上。只有依照正統西洋棋走法步步吞噬、將全部棋力匯聚於最後唯一生還之棋並定格於中央「聖心星格（c3）」，方能喚醒終局願力！',
    rulesBullets: [
      '全部棋子照正統西洋棋走法移動（兵只向斜上方吃子），【每一步都必須吃掉另一隻棋】。',
      '目標：連續吃子 6 步，令最後唯一生還棋子剛好停在中央金色星格「c3」！',
      '點選棋子會標示合法可吃目標；「撤銷上步」或「重置棋局」均不重設倒數。',
    ],
    gmQuickAnswer: '每局由中央 c3 反向確定性生成，100% 保證有解；於下方輸入 4 位題號即時顯示完整 6 步吃子順序！',
    gmHints: [
      { stuck: '剩返 2 隻棋互唔到或者最後停唔中 c3', tip: '「試下倒推！睇邊一隻棋可以喺最後一步食入正中間 c3 格，留低佢最後郁！」' },
    ],
    featured: true,
  },
  {
    slug: 'yi-r1-1',
    code: '憶 R1.1',
    category: '憶念迴響',
    stage: '階段一（互動練習版）',
    title: '千里奔襲',
    subtitle: '中國象棋殘局《雙馬飲泉》紅先 3 步殺',
    durationSec: 300,
    resetLabel: '重擺殘局',
    seeded: false,
    rewardText: '1–2人每人 3 幣｜3–5人整隊 20 幣（據點1、2每人+1）＋線索卡＋普通技能卡',
    introHeading: '【你們撿到一張舊報紙……】',
    introText:
      '「溫迪哥部隊是極地區臭名昭著的黑勢力……上年聖誕節，溫迪哥部隊難得傾巢盡出，只為獵殺紅毛飛鳥羅賓一人……」請以紅方先行，於《雙馬飲泉》殘局 3 步內將死深綠守方！',
    rulesBullets: [
      '紅方（玩家）先行，點擊紅子再點擊目標格行棋，深綠守方會自動應著。',
      '必須走出精準 3 步連將絕殺；行錯即提示重試（不扣時間，亦可按重擺殘局）。',
    ],
    gmQuickAnswer: '雙馬飲泉 3 步殺：① 紅炮三進六（將軍）➔ 綠象5退7吃炮；② 紅馬二進四（將軍）➔ 綠將5平4；③ 紅馬八進七（絕殺）。',
    gmHints: [
      { stuck: '直接跳馬比對方逃脫', tip: '「第一步要夠狠！試下用炮棄子引走隻象，清開條將軍路！」' },
    ],
    featured: true,
  },
];

export function getPuzzleMeta(slug: string): PuzzleMeta | undefined {
  return PUZZLE_REGISTRY.find((p) => p.slug === slug);
}
