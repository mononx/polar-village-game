import React from 'react';
import { BookOpen, Calculator, ShieldCheck, SlidersHorizontal, Sparkles } from 'lucide-react';

export type AppRoute =
  | { view: 'home' }
  | { view: 'puzzles' }
  | { view: 'puzzle'; slug: string }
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
    { id: 'home', hash: '#/', label: '規則手冊', icon: <BookOpen className="w-4 h-4" /> },
    { id: 'puzzles', hash: '#/puzzles', label: '網頁謎題', icon: <Sparkles className="w-4 h-4" /> },
    { id: 'verify', hash: '#/verify', label: '防偽檢測', icon: <ShieldCheck className="w-4 h-4" /> },
    { id: 'score', hash: '#/score', label: '積分試算', icon: <Calculator className="w-4 h-4" /> },
    { id: 'gm', hash: '#/gm', label: '關主台', icon: <SlidersHorizontal className="w-4 h-4" /> },
  ];

  return (
    <nav
      className={`sticky bottom-0 z-30 w-full border-t backdrop-blur-md ${
        twistUnlocked
          ? 'bg-[#120916]/95 border-rose-500/40'
          : 'bg-pine-950/95 border-gold-500/35'
      }`}
    >
      <div className="max-w-lg mx-auto grid grid-cols-5 px-1 py-1.5">
        {tabs.map((t) => {
          const isActive = activeView === t.id || (t.id === 'puzzles' && activeView === 'puzzle');
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => onNavigate(t.hash)}
              className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl text-[11px] font-bold transition-colors ${
                isActive
                  ? twistUnlocked
                    ? 'text-gold-200 bg-rose-500/20 border border-rose-400/35'
                    : 'text-gold-200 bg-gold-500/18 border border-gold-400/30'
                  : 'text-[#89a99b] hover:text-[#d7e8e0]'
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
