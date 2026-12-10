import React from 'react';
import { BookOpen, Calculator, QrCode } from 'lucide-react';

export type AppRoute =
  | { view: 'home' }
  | { view: 'puzzles' }
  | { view: 'puzzle'; slug: string }
  | { view: 'physical'; slug: string }
  | { view: 'verify' }
  | { view: 'score' }
  | { view: 'gm' };

interface NavBarProps {
  activeView: AppRoute['view'];
  onNavigate: (hash: string) => void;
  twistUnlocked: boolean;
}

export const NavBar: React.FC<NavBarProps> = ({ activeView, onNavigate, twistUnlocked }) => {
  const tabs: { id: AppRoute['view']; hash: string; label: string; icon: React.ReactNode }[] = [
    { id: 'home', hash: '#/', label: '規則手冊', icon: <BookOpen className="w-[18px] h-[18px]" strokeWidth={2.1} /> },
    { id: 'puzzles', hash: '#/puzzles', label: '掃碼解謎', icon: <QrCode className="w-[18px] h-[18px]" strokeWidth={2.1} /> },
    ...(twistUnlocked
      ? [{ id: 'score' as const, hash: '#/score', label: '積分試算', icon: <Calculator className="w-[18px] h-[18px]" strokeWidth={2.1} /> }]
      : []),
  ];

  return (
    <nav
      aria-label="主導覽列"
      className={`sticky bottom-0 z-30 w-full border-t backdrop-blur-xl pb-[env(safe-area-inset-bottom)] ${
        twistUnlocked
          ? 'bg-[#100816]/92 border-rose-400/30 shadow-[0_-8px_24px_rgba(0,0,0,0.48)]'
          : 'bg-[#05110c]/92 border-gold-500/25 shadow-[0_-8px_24px_rgba(0,0,0,0.45)]'
      }`}
    >
      <div className={`max-w-lg mx-auto grid ${twistUnlocked ? 'grid-cols-3' : 'grid-cols-2'} gap-1.5 px-3 py-1.5`}>
        {tabs.map((t) => {
          const isActive =
            activeView === t.id ||
            (t.id === 'puzzles' && (activeView === 'puzzle' || activeView === 'physical'));
          return (
            <button
              key={t.id}
              type="button"
              aria-current={isActive ? 'page' : undefined}
              onClick={() => onNavigate(t.hash)}
              className={`relative min-h-[50px] flex flex-col items-center justify-center gap-1 py-1.5 rounded-xl text-[11px] font-bold tracking-wide transition-all active:scale-[0.97] ${
                isActive
                  ? twistUnlocked
                    ? 'text-gold-200 bg-rose-500/16 border border-rose-400/35 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
                    : 'text-gold-200 bg-gold-500/14 border border-gold-400/35 shadow-[inset_0_1px_0_rgba(247,229,180,0.12)]'
                  : 'text-[#87a89a] border border-transparent hover:text-[#dcebe4] hover:bg-white/[0.03]'
              }`}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className={`absolute top-0 left-1/2 -translate-x-1/2 w-8 h-[2px] rounded-full ${
                    twistUnlocked ? 'bg-gradient-to-r from-rose-400 via-gold-300 to-sky-300' : 'bg-gold-300'
                  }`}
                />
              )}
              {t.icon}
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
