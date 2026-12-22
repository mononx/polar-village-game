import fs from 'node:fs';
import path from 'node:path';
import QRCode from 'qrcode';

const BASE_URL = (process.env.BASE_URL || 'https://mononx.github.io/polar-village-game/').replace(/\/?$/, '/');
const OUT_DIR = path.resolve(process.cwd(), 'public', 'qr');

const ROUTES = [
  // === Player-safe entry ===
  {
    slug: 'home',
    code: '主站',
    category: '玩家入口',
    title: '極地山村・玩家主站',
    subtitle: '規則總覽・行程・據點地圖・題目入口',
    hash: '#/',
    staffOnly: false,
  },

  // === 9 Web Interactive Puzzles (#/p/<slug>) ===
  {
    slug: 'tao-r1-1',
    code: '逃 R1.1',
    category: '遁逃構想',
    title: '塵封倉庫',
    subtitle: '網頁互動・4×5 滑塊華容道・5 分鐘限時',
    hash: '#/p/tao-r1-1',
    staffOnly: false,
  },
  {
    slug: 'tao-r1-2',
    code: '逃 R1.2',
    category: '遁逃構想',
    title: '結霜油泵',
    subtitle: '網頁互動・盲測機械磅燃料控制台',
    hash: '#/p/tao-r1-2',
    staffOnly: false,
  },
  {
    slug: 'yuan-r3-1',
    code: '願 R3.1',
    category: '願力匯聚',
    title: '星願圖靈機',
    subtitle: '網頁互動・4 位題號唯一解推理算機',
    hash: '#/p/yuan-r3-1',
    staffOnly: false,
  },
  {
    slug: 'yuan-r3-2',
    code: '願 R3.2',
    category: '願力匯聚',
    title: '星環雙願陣',
    subtitle: '網頁互動・無邊界紅藍盲測星環',
    hash: '#/p/yuan-r3-2',
    staffOnly: false,
  },
  {
    slug: 'yuan-r3-3',
    code: '願 R3.3',
    category: '願力匯聚',
    title: '願力彩繪窗',
    subtitle: '網頁互動・4×4 彩繪玻璃骰子陣',
    hash: '#/p/yuan-r3-3',
    staffOnly: false,
  },
  {
    slug: 'yuan-r4-1',
    code: '願 R4.1',
    category: '願力匯聚',
    title: '冰盤孤騎',
    subtitle: '網頁互動・西洋棋 5×5 連鎖清盤',
    hash: '#/p/yuan-r4-1',
    staffOnly: false,
  },
  {
    slug: 'shi-r1-1',
    code: '失 R1.1',
    category: '失落村史',
    title: '千里奔襲',
    subtitle: '網頁互動・中國象棋《雙馬飲泉》3 步殺',
    hash: '#/p/shi-r1-1',
    staffOnly: false,
  },
  {
    slug: 'yi-r2-2',
    code: '憶 R2.2',
    category: '憶念迴響',
    title: '偷窺魔窟',
    subtitle: '網頁互動・閣樓望遠鏡寢室異物鎖定',
    hash: '#/p/yi-r2-2',
    staffOnly: false,
  },
  {
    slug: 'shi-r4-1',
    code: '失 R4.1',
    category: '失落村史',
    title: '爐端殘局',
    subtitle: '網頁互動・四輪木製暗鎖名次推理',
    hash: '#/p/shi-r4-1',
    staffOnly: false,
  },

  // === 31 Physical & Field Puzzles (#/q/<slug>) ===
  {
    slug: 'shi-r1-2',
    code: '失 R1.2',
    category: '失落村史',
    title: '密函求援',
    subtitle: '實體題紙・題碼 S102・5 分鐘核銷',
    hash: '#/q/shi-r1-2',
    staffOnly: false,
  },
  {
    slug: 'shi-r2-1',
    code: '失 R2.1',
    category: '失落村史',
    title: '失蹤搜查',
    subtitle: '實體題紙・題碼 S201・5 分鐘核銷',
    hash: '#/q/shi-r2-1',
    staffOnly: false,
  },
  {
    slug: 'shi-r2-2',
    code: '失 R2.2',
    category: '失落村史',
    title: '蒙塵之戒',
    subtitle: '實體題紙・題碼 S202・5 分鐘核銷',
    hash: '#/q/shi-r2-2',
    staffOnly: false,
  },
  {
    slug: 'shi-r3-1',
    code: '失 R3.1',
    category: '失落村史',
    title: '數迷大陣',
    subtitle: '實體題紙・題碼 S301・5 分鐘核銷',
    hash: '#/q/shi-r3-1',
    staffOnly: false,
  },
  {
    slug: 'shi-r3-2',
    code: '失 R3.2',
    category: '失落村史',
    title: '軍中暗號',
    subtitle: '實體題紙・題碼 S302・5 分鐘核銷',
    hash: '#/q/shi-r3-2',
    staffOnly: false,
  },
  {
    slug: 'shi-r4-2',
    code: '失 R4.2',
    category: '失落村史',
    title: '待填任務 S402',
    subtitle: '實體題紙・題碼 S402・5 分鐘核銷',
    hash: '#/q/shi-r4-2',
    staffOnly: false,
  },
  {
    slug: 'tao-r2-1',
    code: '逃 R2.1',
    category: '遁逃構想',
    title: '清理積雪',
    subtitle: '實體題紙・題碼 T201・5 分鐘核銷',
    hash: '#/q/tao-r2-1',
    staffOnly: false,
  },
  {
    slug: 'tao-r2-2',
    code: '逃 R2.2',
    category: '遁逃構想',
    title: '風雪間隙',
    subtitle: '實體題紙・題碼 T202・5 分鐘核銷',
    hash: '#/q/tao-r2-2',
    staffOnly: false,
  },
  {
    slug: 'tao-r3-1',
    code: '逃 R3.1',
    category: '遁逃構想',
    title: '斷電越獄',
    subtitle: '實體題紙・題碼 T301・5 分鐘核銷',
    hash: '#/q/tao-r3-1',
    staffOnly: false,
  },
  {
    slug: 'tao-r3-2',
    code: '逃 R3.2',
    category: '遁逃構想',
    title: '踏雪無痕',
    subtitle: '實體題紙・題碼 T302・5 分鐘核銷',
    hash: '#/q/tao-r3-2',
    staffOnly: false,
  },
  {
    slug: 'tao-r4-1',
    code: '逃 R4.1',
    category: '遁逃構想',
    title: '棋盤之外',
    subtitle: '實體題紙・題碼 T401・5 分鐘核銷',
    hash: '#/q/tao-r4-1',
    staffOnly: false,
  },
  {
    slug: 'tao-r4-2',
    code: '逃 R4.2',
    category: '遁逃構想',
    title: '雪橇點火表',
    subtitle: '實體題紙・題碼 T402・5 分鐘核銷',
    hash: '#/q/tao-r4-2',
    staffOnly: false,
  },
  {
    slug: 'yi-r1-1',
    code: '憶 R1.1',
    category: '憶念迴響',
    title: '雙面帳單',
    subtitle: '實體題紙・題碼 Y101・5 分鐘核銷',
    hash: '#/q/yi-r1-1',
    staffOnly: false,
  },
  {
    slug: 'yi-r1-2',
    code: '憶 R1.2',
    category: '憶念迴響',
    title: '桃花源？',
    subtitle: '實體題紙・題碼 Y102・5 分鐘核銷',
    hash: '#/q/yi-r1-2',
    staffOnly: false,
  },
  {
    slug: 'yi-r2-1',
    code: '憶 R2.1',
    category: '憶念迴響',
    title: '極地感化院',
    subtitle: '實體題紙・題碼 Y201・5 分鐘核銷',
    hash: '#/q/yi-r2-1',
    staffOnly: false,
  },
  {
    slug: 'yuan-r3-4',
    code: '願 R3.4',
    category: '願力匯聚',
    title: '五陣願力簿',
    subtitle: '實體題紙・題碼 W304・高額題 5 分鐘核銷',
    hash: '#/q/yuan-r3-4',
    staffOnly: false,
  },
  {
    slug: 'yuan-r3-5',
    code: '願 R3.5',
    category: '願力匯聚',
    title: '血染電話亭',
    subtitle: '實體題紙・題碼 W305・高額題 5 分鐘核銷',
    hash: '#/q/yuan-r3-5',
    staffOnly: false,
  },
  {
    slug: 'yuan-r4-2',
    code: '願 R4.2',
    category: '願力匯聚',
    title: '四圖指一物',
    subtitle: '實體題紙・題碼 W402・高額題 5 分鐘核銷',
    hash: '#/q/yuan-r4-2',
    staffOnly: false,
  },
  {
    slug: 'blk-01',
    code: '極 1',
    category: '極地黑匣',
    title: '古碑謎影',
    subtitle: '實境題（Ulib）・題碼 BLK01・5 分鐘核銷',
    hash: '#/q/blk-01',
    staffOnly: false,
  },
  {
    slug: 'blk-02',
    code: '極 2',
    category: '極地黑匣',
    title: '心環迷宮',
    subtitle: '實境題（龐萬倫）・題碼 BLK02・5 分鐘核銷',
    hash: '#/q/blk-02',
    staffOnly: false,
  },
  {
    slug: 'blk-03',
    code: '極 3',
    category: '極地黑匣',
    title: '何善衡樓水牌',
    subtitle: '實境題（賤標）・題碼 BLK03・5 分鐘核銷',
    hash: '#/q/blk-03',
    staffOnly: false,
  },
  {
    slug: 'blk-04',
    code: '極 4',
    category: '極地黑匣',
    title: '八方時刻表',
    subtitle: '實境題（YIA）・題碼 BLK04・5 分鐘核銷',
    hash: '#/q/blk-04',
    staffOnly: false,
  },
  {
    slug: 'blk-05',
    code: '極 5',
    category: '極地黑匣',
    title: '凍泉四層鎖',
    subtitle: '實境題（烽火台）・題碼 BLK05・5 分鐘核銷',
    hash: '#/q/blk-05',
    staffOnly: false,
  },
  {
    slug: 'blk-06',
    code: '極 6',
    category: '極地黑匣',
    title: '良辰美景斷字碑',
    subtitle: '實境題（CCCAN）・題碼 BLK06・5 分鐘核銷',
    hash: '#/q/blk-06',
    staffOnly: false,
  },
  {
    slug: 'blk-07',
    code: '極 7',
    category: '極地黑匣',
    title: '黑匣密鑰',
    subtitle: '實境題（未圓湖）・題碼 BLK07・5 分鐘核銷',
    hash: '#/q/blk-07',
    staffOnly: false,
  },
  {
    slug: 'box-01',
    code: '寶 1',
    category: '秘寶密令',
    title: '燃料容器實驗',
    subtitle: '秘寶難題・題碼 BOX01・5 分鐘核銷',
    hash: '#/q/box-01',
    staffOnly: false,
  },
  {
    slug: 'box-02',
    code: '寶 2',
    category: '秘寶密令',
    title: '大門深鎖（待填）',
    subtitle: '秘寶難題・題碼 BOX02・5 分鐘核銷',
    hash: '#/q/box-02',
    staffOnly: false,
  },
  {
    slug: 'box-03',
    code: '寶 3',
    category: '秘寶密令',
    title: '待填任務 BOX03',
    subtitle: '秘寶難題・題碼 BOX03・5 分鐘核銷',
    hash: '#/q/box-03',
    staffOnly: false,
  },
  {
    slug: 'jail-01',
    code: '獄 1',
    category: '監獄字謎',
    title: '監獄鋼板字謎',
    subtitle: '監獄字謎・題碼 JAIL01・5 分鐘核銷',
    hash: '#/q/jail-01',
    staffOnly: false,
  },
  {
    slug: 'jail-02',
    code: '獄 2',
    category: '監獄字謎',
    title: '監獄填字謎',
    subtitle: '監獄字謎・題碼 JAIL02・5 分鐘核銷',
    hash: '#/q/jail-02',
    staffOnly: false,
  },
  {
    slug: 'jail-03',
    code: '獄 3',
    category: '監獄字謎',
    title: '銅鎖鍊謎',
    subtitle: '監獄字謎・題碼 JAIL03・5 分鐘核銷',
    hash: '#/q/jail-03',
    staffOnly: false,
  },

  // === Staff-Only Routes (NEVER printed on player-safe print-sheet.html) ===
  {
    slug: 'awaken',
    code: '中場反轉',
    category: '工作人員專用',
    title: '第三回合真相自動解鎖',
    subtitle: '中場反轉免密碼解封連結（上半場嚴禁外洩）',
    hash: '#/awaken/NORTHSTAR-9206',
    staffOnly: true,
  },
  {
    slug: 'verifier',
    code: '防偽檢測',
    category: '工作人員專用',
    title: '證件防偽檢測器',
    subtitle: '身份真偽查驗・技能卡授權查陣營',
    hash: '#/verify',
    staffOnly: true,
  },
  {
    slug: 'gm',
    code: 'GM 專用',
    category: '工作人員專用',
    title: '工作人員控場台',
    subtitle: '5 據點結界調控・題號正解速查（嚴禁派給玩家）',
    hash: '#/gm',
    staffOnly: true,
  },
];

function escapeHtml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderSheetHtml({ pageTitle, heading, description, items, isStaffSheet }) {
  const cardsHtml = items
    .map(
      (item) => `
      <article class="qr-card ${item.staffOnly ? 'staff' : ''}">
        <div class="card-head">
          <span class="badge">${escapeHtml(item.code)}</span>
          <span class="cat">${escapeHtml(item.category)}</span>
        </div>
        <div class="qr-frame">
          <img src="./${encodeURIComponent(item.svg)}" alt="${escapeHtml(item.title)} QR Code" />
        </div>
        <div class="card-meta">
          <h2>${escapeHtml(item.title)}</h2>
          <p class="sub">${escapeHtml(item.subtitle)}</p>
          <p class="url">${escapeHtml(item.url)}</p>
          <p class="spec">實寸 38×38mm｜EC-Q｜SVG（另附 600px PNG）</p>
        </div>
      </article>`,
    )
    .join('\n');

  const staffBannerHtml = isStaffSheet
    ? `<div class="staff-warn">⚠️ 此為工作人員專用完整總表（含控場台、防偽器與中場反轉解鎖碼），切勿整份派發給玩家！玩家題紙請改用 <a href="./print-sheet.html">玩家安全版總表</a>。</div>`
    : '';

  return `<!doctype html>
<html lang="zh-HK">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(pageTitle)}</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 10mm;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 16px;
      font-family: "Noto Sans TC", "PingFang HK", "Microsoft JhengHei", sans-serif;
      background: #081913;
      color: #f4eedc;
    }
    header {
      max-width: 210mm;
      margin: 0 auto 14px;
      padding: 14px 18px;
      border: 1px solid rgba(223, 184, 96, 0.45);
      border-radius: 12px;
      background: #0d261d;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    header h1 {
      margin: 0 0 4px;
      font-size: 18px;
      color: #dfb860;
    }
    header p {
      margin: 0;
      font-size: 12px;
      color: #c8d7ce;
    }
    .staff-warn {
      max-width: 210mm;
      margin: 0 auto 14px;
      padding: 10px 14px;
      border: 1px solid #f43f5e;
      border-radius: 10px;
      background: #4c0d1b;
      color: #ffe4e6;
      font-size: 12px;
      font-weight: 700;
      line-height: 1.5;
    }
    .staff-warn a {
      color: #fde68a;
    }
    .actions {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
    }
    .btn {
      appearance: none;
      border: 1px solid #dfb860;
      background: #dfb860;
      color: #081913;
      font-weight: 700;
      font-size: 13px;
      padding: 8px 14px;
      border-radius: 8px;
      cursor: pointer;
      text-decoration: none;
    }
    .btn.secondary {
      background: transparent;
      color: #dfb860;
    }
    .sheet {
      max-width: 190mm;
      margin: 0 auto;
      background: #ffffff;
      color: #081913;
      padding: 8mm;
      border-radius: 8px;
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 5mm;
    }
    @media screen and (max-width: 720px) {
      body { padding: 12px; }
      .sheet {
        padding: 12px;
        grid-template-columns: repeat(auto-fit, minmax(175px, 1fr));
        gap: 12px;
      }
    }
    .qr-card {
      border: 0.4mm dashed #8c9d93;
      border-radius: 3mm;
      padding: 3.5mm;
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      break-inside: avoid;
      background: #fff;
      min-width: 0;
    }
    .qr-card.staff {
      border-color: #9e1b32;
      background: #fff7f8;
    }
    .card-head {
      width: 100%;
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 2mm;
      font-size: 8.5pt;
    }
    .badge {
      background: #081913;
      color: #dfb860;
      font-weight: 700;
      padding: 1px 6px;
      border-radius: 999px;
      font-size: 8pt;
    }
    .qr-card.staff .badge {
      background: #6d1020;
      color: #fff;
    }
    .cat {
      color: #355245;
      font-weight: 600;
      font-size: 7.5pt;
    }
    .qr-frame {
      box-sizing: content-box;
      width: 38mm;
      height: 38mm;
      border: 0.5mm solid #081913;
      padding: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      background: #ffffff;
      overflow: hidden;
    }
    .qr-frame img {
      width: 100%;
      height: 100%;
      display: block;
    }
    .card-meta {
      margin-top: 2mm;
      width: 100%;
    }
    .card-meta h2 {
      margin: 0 0 1mm;
      font-size: 10pt;
      color: #081913;
    }
    .card-meta .sub {
      margin: 0 0 1mm;
      font-size: 7pt;
      color: #3a4f44;
      line-height: 1.3;
    }
    .card-meta .url {
      margin: 0;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 5.5pt;
      color: #556b60;
      word-break: break-all;
    }
    .card-meta .spec {
      margin: 1mm 0 0;
      font-size: 6pt;
      color: #7c8d84;
    }
    @media print {
      body { background: #ffffff; padding: 0; }
      header, .staff-warn { display: none; }
      .sheet {
        max-width: none;
        padding: 0;
        border-radius: 0;
        grid-template-columns: repeat(3, 1fr);
        gap: 5mm;
      }
    }
  </style>
</head>
<body>
  <header>
    <div>
      <h1>${escapeHtml(heading)}</h1>
      <p>${escapeHtml(description)}</p>
    </div>
    <div class="actions">
      <button class="btn" onclick="window.print()">列印 A4（100% 實寸）</button>
      <a class="btn secondary" href="../#/">返回遊戲主站</a>
    </div>
  </header>
  ${staffBannerHtml}
  <main class="sheet">
    ${cardsHtml}
  </main>
</body>
</html>
`;
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  // Clean up obsolete spoiler QR files from earlier builds (e.g. score)
  for (const stale of ['score.svg', 'score-38mm-300dpi.png']) {
    const stalePath = path.join(OUT_DIR, stale);
    if (fs.existsSync(stalePath)) {
      fs.unlinkSync(stalePath);
    }
  }

  const allItems = [];

  for (const item of ROUTES) {
    const fullUrl = `${BASE_URL}${item.hash}`;
    const svgPath = path.join(OUT_DIR, `${item.slug}.svg`);
    const pngPath = path.join(OUT_DIR, `${item.slug}-38mm-300dpi.png`);

    const svg = await QRCode.toString(fullUrl, {
      type: 'svg',
      errorCorrectionLevel: 'Q',
      margin: 4,
      color: {
        dark: '#081913',
        light: '#ffffff',
      },
    });
    fs.writeFileSync(svgPath, svg, 'utf8');

    await QRCode.toFile(pngPath, fullUrl, {
      type: 'png',
      errorCorrectionLevel: 'Q',
      margin: 4,
      width: 600,
      color: {
        dark: '#081913',
        light: '#ffffff',
      },
    });

    allItems.push({
      ...item,
      url: fullUrl,
      svg: `${item.slug}.svg`,
      png: `${item.slug}-38mm-300dpi.png`,
      printSizeMm: 38,
    });
  }

  const playerItems = allItems.filter((item) => !item.staffOnly);
  const staffOrderedItems = [
    ...allItems.filter((item) => item.staffOnly),
    ...playerItems,
  ];

  // Keep public manifest.json strictly player-safe (no staff-only URLs)
  fs.writeFileSync(
    path.join(OUT_DIR, 'manifest.json'),
    JSON.stringify(
      {
        baseUrl: BASE_URL,
        generatedAt: new Date().toISOString(),
        items: playerItems,
      },
      null,
      2,
    ),
    'utf8',
  );

  // 1. Player-safe A4 sheet: Home + 7 web puzzles + 29 physical puzzles ONLY (36 formal missions)
  const playerHtml = renderSheetHtml({
    pageTitle: '《聖誕極地山村》38×38mm A4 玩家題紙貼紙 QR 總表',
    heading: '《聖誕極地山村》38×38mm A4 玩家題紙 QR 總表',
    description: `目標網址：${BASE_URL}｜共 ${playerItems.length} 組（主站＋7 網頁題＋29 實體題，正式任務 36 題｜容錯等級 Q，列印請選「實際大小 100%」）`,
    items: playerItems,
    isStaffSheet: false,
  });
  fs.writeFileSync(path.join(OUT_DIR, 'print-sheet.html'), playerHtml, 'utf8');

  // 2. Staff-only complete A4 sheet: Staff controls + Home + all 36 formal puzzles
  const staffHtml = renderSheetHtml({
    pageTitle: '《聖誕極地山村》工作人員專用 38×38mm A4 完整 QR 總表',
    heading: '《聖誕極地山村》工作人員專用 38×38mm 完整 QR 總表',
    description: `目標網址：${BASE_URL}｜共 ${staffOrderedItems.length} 組（含控場台、防偽器、中場反轉解鎖碼與全部 36 題｜列印請選「實際大小 100%」）`,
    items: staffOrderedItems,
    isStaffSheet: true,
  });
  fs.writeFileSync(path.join(OUT_DIR, 'staff-print-sheet.html'), staffHtml, 'utf8');

  console.log(
    `Generated ${allItems.length} QR codes (SVG + 600px PNG), player print-sheet.html (${playerItems.length} cards), and staff-print-sheet.html (${staffOrderedItems.length} cards) in ${OUT_DIR}`,
  );
  console.log(`Base URL: ${BASE_URL}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
