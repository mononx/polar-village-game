import React from 'react';
import { PUZZLE_REGISTRY, type PuzzleMeta } from '../puzzles/registry';

interface PuzzlesHubPageProps {
  twistUnlocked: boolean;
  onNavigate: (hash: string) => void;
}

export const PuzzlesHubPage: React.FC<PuzzlesHubPageProps> = ({ twistUnlocked, onNavigate }) => {
  const groups: { title: string; badge: string; items: PuzzleMeta[] }[] = [
    {
      title: twistUnlocked ? '遁逃構想（雪橇與逃生）' : '遁逃構想（逃生機關）',
      badge: '🧩 逃生',
      items: PUZZLE_REGISTRY.filter((p) => p.category === '遁逃構想'),
    },
    ...(twistUnlocked
      ? [
          {
            title: '願力匯聚',
            badge: '💰 高幣',
            items: PUZZLE_REGISTRY.filter((p) => p.category === '願力匯聚'),
          },
        ]
      : []),
    {
      title: '憶念迴響',
      badge: '♟️ 棋藝',
      items: PUZZLE_REGISTRY.filter((p) => p.category === '憶念迴響'),
    },
  ];

  const cardClass = twistUnlocked ? 'pv-twist-card' : 'pv-gold-card';

  return (
    <div className="max-w-lg mx-auto px-3.5 pt-4 pb-8 space-y-4">
      <div className="space-y-1">
        <h1 className="text-2xl font-extrabold text-gold-200">🧩 網頁謎題</h1>
        <p className="text-xs text-[#9bb8ab]">📷 掃描題紙 QR 直達對應關卡</p>
      </div>

      {groups.map((g) => (
        <section key={g.title} className="space-y-2">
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
                className={`w-full text-left rounded-2xl ${cardClass} p-3 flex items-center justify-between gap-3 active:scale-[0.98] transition-transform`}
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-md bg-pine-950 border border-gold-400/55 font-mono text-xs font-extrabold text-gold-300 shrink-0">
                      {p.code}
                    </span>
                    <span className="font-extrabold text-base text-[#f5f3ea] truncate">{p.title}</span>
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px]">
                    <span className="px-2 py-0.5 rounded-md bg-black/35 border border-white/10 text-[#c9ddd4] font-semibold">
                      ⏱ 5:00
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-black/35 border border-white/10 text-[#c9ddd4] font-semibold">
                      {p.seeded ? '🎲 隨機' : '📌 固定'}
                    </span>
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
