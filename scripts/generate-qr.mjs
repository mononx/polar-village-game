import fs from 'node:fs';
import path from 'node:path';
import QRCode from 'qrcode';

const BASE_URL = (process.env.BASE_URL || 'https://mononx.github.io/polar-village-game/').replace(/\/?$/, '/');
const OUT_DIR = path.resolve(process.cwd(), 'public', 'qr');

const ROUTES = [
  {
    slug: 'home',
    code: '主站',
    category: '玩家入口',
    title: '極地山村・玩家主站',
    subtitle: '規則總覽・行程・據點地圖・中場反轉暗號',
    hash: '#/',
    staffOnly: false,
  },
  {
    slug: 'verifier',
    code: '防偽',
    category: '特殊道具',
    title: '證件防偽檢測器',
    subtitle: '身份真偽查驗・技能授權查陣營',
    hash: '#/verify',
    staffOnly: false,
  },
  {
    slug: 'tao-r1-1',
    code: '逃 R1.1',
    category: '遁逃構想',
    title: '塵封倉庫',
    subtitle: '4×5 滑塊華容道・5 分鐘限時',
    hash: '#/p/tao-r1-1',
    staffOnly: false,
  },
  {
    slug: 'tao-r1-2',
    code: '逃 R1.2',
    category: '遁逃構想',
    title: '結霜油泵',
    subtitle: '盲測機械磅・火精靈燃料控制台',
    hash: '#/p/tao-r1-2',
    staffOnly: false,
  },
  {
    slug: 'yuan-r3-1',
    code: '願 R3.1',
    category: '願力匯聚',
    title: '星願圖靈機',
    subtitle: '致敬 Turing Machine・4 位題號唯一解',
    hash: '#/p/yuan-r3-1',
    staffOnly: false,
  },
  {
    slug: 'yuan-r3-2',
    code: '願 R3.2',
    category: '願力匯聚',
    title: '星環雙願陣',
    subtitle: '極難・無邊界紅藍盲測星環',
    hash: '#/p/yuan-r3-2',
    staffOnly: false,
  },
  {
    slug: 'yuan-r3-3',
    code: '願 R3.3',
    category: '願力匯聚',
    title: '願力彩繪窗',
    subtitle: '致敬 Sagrada・4×4 彩窗骰子陣',
    hash: '#/p/yuan-r3-3',
    staffOnly: false,
  },
  {
    slug: 'yuan-r4-1',
    code: '願 R4.1',
    category: '願力匯聚',
    title: '冰盤孤騎',
    subtitle: '西洋棋 Solitaire Chess・5×5 清盤',
    hash: '#/p/yuan-r4-1',
    staffOnly: false,
  },
  {
    slug: 'yi-r1-1',
    code: '憶 R1.1',
    category: '憶念迴響',
    title: '千里奔襲',
    subtitle: '中國象棋《雙馬飲泉》3 步殺互動版',
    hash: '#/p/yi-r1-1',
    staffOnly: false,
  },
  {
    slug: 'score',
    code: '計分',
    category: '輔助工具',
    title: '結界與雪橇計分器',
    subtitle: '5 據點推算・雪橇座位・終局結算',
    hash: '#/score',
    staffOnly: false,
  },
  {
    slug: 'gm',
    code: 'GM 專用',
    category: '工作人員',
    title: '關主 PIN 控制台',
    subtitle: '5 據點結界調控・題號正解速查（請勿派給玩家）',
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

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const manifest = [];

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

    manifest.push({
      ...item,
      url: fullUrl,
      svg: `${item.slug}.svg`,
      png: `${item.slug}-38mm-300dpi.png`,
      printSizeMm: 38,
    });
  }

  fs.writeFileSync(
    path.join(OUT_DIR, 'manifest.json'),
    JSON.stringify({ baseUrl: BASE_URL, generatedAt: new Date().toISOString(), items: manifest }, null, 2),
    'utf8'
  );

  const cardsHtml = manifest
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
      </article>`
    )
    .join('\n');

  const printHtml = `<!doctype html>
<html lang="zh-HK">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>《聖誕極地山村》38×38mm A4 題紙貼紙 QR 總表</title>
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
      width: 38mm;
      height: 38mm;
      border: 0.5mm solid #081913;
      padding: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      background: #ffffff;
    }
    .qr-frame img {
      width: 38mm;
      height: 38mm;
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
      header { display: none; }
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
      <h1>《聖誕極地山村》38×38mm A4 過膠題紙 QR 總表</h1>
      <p>目標網址：${escapeHtml(BASE_URL)}｜共 ${manifest.length} 組（容錯等級 Q，列印時請選「實際大小 100%」）</p>
    </div>
    <div class="actions">
      <button class="btn" onclick="window.print()">列印 A4（100% 實寸）</button>
      <a class="btn secondary" href="../#/">返回遊戲主站</a>
    </div>
  </header>
  <main class="sheet">
    ${cardsHtml}
  </main>
</body>
</html>
`;

  fs.writeFileSync(path.join(OUT_DIR, 'print-sheet.html'), printHtml, 'utf8');
  console.log(`Generated ${manifest.length} QR codes (SVG + 600px PNG) + print-sheet.html in ${OUT_DIR}`);
  console.log(`Base URL: ${BASE_URL}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
