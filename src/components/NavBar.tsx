import React from 'react';
import { ArrowLeftRight, BookOpen, Calculator, QrCode, ScrollText } from 'lucide-react';

export type AppRoute =
  | { view: 'home' }
  | { view: 'puzzles' }
  | { view: 'puzzle'; slug: string }
  | { view: 'physical'; slug: string }
  | { view: 'verify' }
  | { view: 'clues'; scriptCode?: string }
  | { view: 'trade'; code?: string }
  | { view: 'score' }
  | { view: 'gm'; redeemKey?: string; redeemToken?: string };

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
  hideCluesTab?: boolean;
  hideTradeTab?: boolean;
  customThirdTab?: NavBarCustomTab;
  customExtraTabs?: NavBarCustomTab[];
}

export const NavBar: React.FC<NavBarProps> = ({
  activeView,
  onNavigate,
  twistUnlocked,
  hideScoreTab = false,
  hideCluesTab = false,
  hideTradeTab = false,
  customThirdTab,
  customExtraTabs,
}) => {
  const extraTabs =
    customExtraTabs && customExtraTabs.length > 0
      ? customExtraTabs
      : customThirdTab
      ? [customThirdTab]
      : [];

  const showDefaultCluesTab = extraTabs.length === 0 && !hideCluesTab;
  const showDefaultTradeTab = extraTabs.length === 0 && !hideTradeTab;
  const showDefaultScoreTab = extraTabs.length === 0 && twistUnlocked && !hideScoreTab;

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
    ...(extraTabs.length > 0
      ? extraTabs.map((t) => ({
          id: t.id,
          label: t.label,
          icon: t.icon,
          isActive: t.active,
          badge: t.badge,
          onClick: t.onClick,
        }))
      : [
          ...(showDefaultCluesTab
            ? [
                {
                  id: 'clues',
                  label: '線索簿',
                  icon: <ScrollText className="w-[18px] h-[18px]" strokeWidth={2.1} aria-hidden="true" />,
                  isActive: activeView === 'clues',
                  onClick: () => onNavigate('#/clues'),
                },
              ]
            : []),
          ...(showDefaultTradeTab
            ? [
                {
                  id: 'trade',
                  label: '秘密交易',
                  icon: <ArrowLeftRight className="w-[18px] h-[18px]" strokeWidth={2.1} aria-hidden="true" />,
                  isActive: activeView === 'trade',
                  onClick: () => onNavigate('#/trade'),
                },
              ]
            : []),
          ...(showDefaultScoreTab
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
        ]),
  ];

  const gridClass =
    tabs.length >= 5
      ? 'grid-cols-5 gap-0.5 px-1'
      : tabs.length === 4
      ? 'grid-cols-4 gap-1 px-2'
      : tabs.length === 3
      ? 'grid-cols-3 gap-1.5 px-3'
      : 'grid-cols-2 gap-1.5 px-3';

  return (
    <nav
      aria-label="主導覽列"
      className={`sticky bottom-0 z-30 w-full border-t backdrop-blur-xl pb-[env(safe-area-inset-bottom)] ${
        twistUnlocked
          ? 'bg-[#100816]/95 border-rose-400/30 shadow-[0_-8px_24px_rgba(0,0,0,0.48)]'
          : 'bg-[#05110c]/95 border-gold-500/25 shadow-[0_-8px_24px_rgba(0,0,0,0.45)]'
      }`}
    >
      <div className={`max-w-lg mx-auto grid ${gridClass} py-1.5`}>
        {tabs.map((t) => {
          const isActive = t.isActive;
          return (
            <button
              key={t.id}
              type="button"
              aria-current={isActive ? 'page' : undefined}
              onClick={t.onClick}
              className={`relative min-h-[50px] flex flex-col items-center justify-center gap-1 py-1.5 px-0.5 rounded-xl ${
                tabs.length >= 5
                  ? 'text-[9.5px] tracking-normal'
                  : tabs.length >= 4
                  ? 'text-[10.5px] tracking-wide'
                  : 'text-[11px] tracking-wide'
              } font-bold transition-all active:scale-[0.97] ${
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
                    aria-label={`${t.badge} 項`}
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
