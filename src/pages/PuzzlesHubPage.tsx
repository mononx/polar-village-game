import React from 'react';
import { PUZZLE_REGISTRY, type PuzzleMeta } from '../puzzles/registry';

interface PuzzlesHubPageProps {
  twistUnlocked: boolean;
  onNavigate: (hash: string) => void;
}

export const PuzzlesHubPage: React.FC<PuzzlesHubPageProps> = ({ twistUnlocked, onNavigate }) => {
  const groups: { title: string; badge: string; items: PuzzleMeta[] }[] = [
    {
      title: twistUnlocked ? '遁逃構想（階段一至四・雪橇與逃生機關）' : '遁逃構想（逃生機關）',
      badge: '普通線索題',
      items: PUZZLE_REGISTRY.filter((p) => p.category === '遁逃構想'),
    },
    ...(twistUnlocked
      ? [
          {
            title: '願力匯聚（階段三至四・高資源桌遊／棋藝專題）',
            badge: '高額薑餅幣・每局隨機',
            items: PUZZLE_REGISTRY.filter((p) => p.category === '願力匯聚'),
          },
        ]
      : []),
    {
      title: '憶念迴響（棋藝殘局互動版）',
      badge: '中大棋會本命',
      items: PUZZLE_REGISTRY.filter((p) => p.category === '憶念迴響'),
    },
  ];

  return (
    <div className="max-w-lg mx-auto px-4 pt-5 pb-8 space-y-5">
      <div className="space-y-1">
        <div className="text-xs font-bold text-gold-400 tracking-wider">UNLOCK! 風格手機網頁機關</div>
        <h1 className="text-2xl font-extrabold text-gold-200">全場網頁謎題大廳</h1>
        <p className="text-xs text-[#9bb8ab]">
          每關均內建四層 Cookie 防 F5 倒數計時、零流量 Web Audio 音效及關主防截圖驗收畫面；實體題紙可掃對應 38×38mm QR Code 直達各關。
        </p>
      </div>

      {groups.map((g) => (
        <section key={g.title} className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-extrabold text-gold-300">{g.title}</h2>
            <span className="px-2 py-0.5 rounded-full bg-pine-900 border border-gold-500/35 text-[10px] font-bold text-gold-200 shrink-0">
              {g.badge}
            </span>
          </div>
          <div className="space-y-2">
            {g.items.map((p) => (
              <button
                key={p.slug}
                type="button"
                onClick={() => onNavigate(`#/p/${p.slug}`)}
                className="w-full text-left rounded-2xl pv-gold-card p-3.5 flex items-center justify-between gap-3 active:scale-[0.98] transition-transform"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-md bg-pine-950 border border-gold-400/55 font-mono text-xs font-extrabold text-gold-300">
                      {p.code}
                    </span>
                    <span className="font-extrabold text-base text-[#f5f3ea] truncate">{p.title}</span>
                  </div>
                  <div className="text-xs text-[#a5c1b5] truncate">{p.subtitle}</div>
                  <div className="flex items-center gap-2 text-[11px] text-[#7f9f92]">
                    <span>限時 05:00</span>
                    <span>•</span>
                    <span>{p.seeded ? '4位種子次次隨機唯一解' : '官方固定盤面'}</span>
                  </div>
                </div>
                <span className="px-3 py-2 rounded-xl bg-gold-400/15 border border-gold-400/45 text-xs font-extrabold text-gold-200 shrink-0">
                  啟動 ›
                </span>
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
};
