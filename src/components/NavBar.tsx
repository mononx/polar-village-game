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

export interface NavBarCustomTab {
  id: string;
  label: string;
  icon: React.ReactNode;
  active: boolean;
  badge?: number;
  onClick: () => void;
}

interface NavBarProps {
  activeView: AppRoute['view'];
  onNavigate: (hash: string) => void;
  twistUnlocked: boolean;
  hideScoreTab?: boolean;
  customThirdTab?: NavBarCustomTab;
}

export const NavBar: React.FC<NavBarProps> = ({
  activeView,
  onNavigate,
  twistUnlocked,
  hideScoreTab = false,
  customThirdTab,
}) => {
  const showDefaultScoreTab = !customThirdTab && twistUnlocked && !hideScoreTab;
  const hasThirdTab = Boolean(customThirdTab) || showDefaultScoreTab;

  const tabs: {
    id: string;
    label: string;
    icon: React.ReactNode;
    isActive: boolean;
    badge?: number;
    onClick: () => void;
  }[] = [
    {
      id: 'home',
      label: '規則手冊',
      icon: <BookOpen className="w-[18px] h-[18px]" strokeWidth={2.1} aria-hidden="true" />,
      isActive: activeView === 'home',
      onClick: () => onNavigate('#/'),
    },
    {
      id: 'puzzles',
      label: '掃碼解謎',
      icon: <QrCode className="w-[18px] h-[18px]" strokeWidth={2.1} aria-hidden="true" />,
      isActive: activeView === 'puzzles' || activeView === 'puzzle' || activeView === 'physical',
      onClick: () => onNavigate('#/puzzles'),
    },
    ...(customThirdTab
      ? [
          {
            id: customThirdTab.id,
            label: customThirdTab.label,
            icon: customThirdTab.icon,
            isActive: customThirdTab.active,
            badge: customThirdTab.badge,
            onClick: customThirdTab.onClick,
          },
        ]
      : showDefaultScoreTab
      ? [
          {
            id: 'score',
            label: '積分試算',
            icon: <Calculator className="w-[18px] h-[18px]" strokeWidth={2.1} aria-hidden="true" />,
            isActive: activeView === 'score',
            onClick: () => onNavigate('#/score'),
          },
        ]
      : []),
  ];

  return (
    <nav
      aria-label="主導覽列"
      className={`sticky bottom-0 z-30 w-full border-t backdrop-blur-xl pb-[env(safe-area-inset-bottom)] ${
        twistUnlocked
          ? 'bg-[#100816]/95 border-rose-400/30 shadow-[0_-8px_24px_rgba(0,0,0,0.48)]'
          : 'bg-[#05110c]/95 border-gold-500/25 shadow-[0_-8px_24px_rgba(0,0,0,0.45)]'
      }`}
    >
      <div className={`max-w-lg mx-auto grid ${hasThirdTab ? 'grid-cols-3' : 'grid-cols-2'} gap-1.5 px-3 py-1.5`}>
        {tabs.map((t) => {
          const isActive = t.isActive;
          return (
            <button
              key={t.id}
              type="button"
              aria-current={isActive ? 'page' : undefined}
              onClick={t.onClick}
              className={`relative min-h-[50px] flex flex-col items-center justify-center gap-1 py-1.5 px-1 rounded-xl text-[11px] font-bold tracking-wide transition-all active:scale-[0.97] ${
                isActive
                  ? twistUnlocked
                    ? 'text-gold-200 bg-rose-500/15 border border-rose-400/35 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
                    : 'text-gold-200 bg-gold-500/15 border border-gold-400/35 shadow-[inset_0_1px_0_rgba(247,229,180,0.12)]'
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
              <span className="relative inline-flex items-center justify-center">
                {t.icon}
                {typeof t.badge === 'number' && t.badge > 0 && (
                  <span
                    aria-label={`${t.badge} 人`}
                    className="absolute -top-1.5 -right-3 min-w-[16px] h-[16px] px-1 rounded-full bg-emerald-400 text-pine-950 font-mono tabular-nums text-[9px] font-extrabold leading-none flex items-center justify-center shadow ring-1 ring-black/40"
                  >
                    {t.badge > 99 ? '99+' : t.badge}
                  </span>
                )}
              </span>
              <span className="whitespace-nowrap">{t.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
