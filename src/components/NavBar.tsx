import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Backpack,
  BookOpen,
  ChevronRight,
  Compass,
  KeyRound,
  Lock,
  MapPin,
  Megaphone,
  QrCode,
  ScrollText,
  Search,
  Shield,
  ShieldAlert,
  Sparkles,
  Trophy,
} from 'lucide-react';
import { audioFX } from '../lib/audio';
import { withRoleQuery } from '../lib/roleSession';
import type { ReportStatus } from '../lib/snitchSystem';
import { BottomSheetModal } from './ui/BottomSheetModal';

export type AppRoute =
  | { view: 'home' }
  | { view: 'puzzles' }
  | { view: 'puzzle'; slug: string }
  | { view: 'physical'; slug: string }
  | { view: 'verify' }
  | { view: 'clues'; scriptCode?: string }
  | { view: 'items'; mode?: 'status' | 'use' | 'settle'; itemId?: string; eventId?: string }
  | { view: 'snitch'; claimCard?: string; claimToken?: string }
  | { view: 'riddle' }
  | { view: 'area' }
  | { view: 'announcements' }
  | { view: 'editor' }
  | { view: 'workspace'; fileId?: string }
  | { view: 'gm'; tab?: string; sub?: string };

interface NavBarProps {
  activeView: AppRoute['view'];
  activeGmTab?: string;
  isGmMode: boolean;
  twistUnlocked: boolean;
  unreadAnnouncementsCount?: number;
  playerSnitchStatus?: ReportStatus;
  onNavigate: (hash: string) => void;
}

type SheetKind = 'info' | 'interact' | null;
type InteractLevel = 'root' | 'items';

export const NavBar: React.FC<NavBarProps> = ({
  activeView,
  activeGmTab = '',
  isGmMode,
  twistUnlocked,
  unreadAnnouncementsCount = 0,
  playerSnitchStatus = 'unused',
  onNavigate,
}) => {
  const [openSheet, setOpenSheet] = useState<SheetKind>(null);
  const [interactLevel, setInteractLevel] = useState<InteractLevel>('root');

  useEffect(() => {
    setOpenSheet(null);
    setInteractLevel('root');
  }, [activeView, activeGmTab, isGmMode]);

  const closeSheet = () => {
    setOpenSheet(null);
    setInteractLevel('root');
  };

  const navigateAndClose = (rawHash: string, preserveGmRole = true) => {
    audioFX.unlock();
    audioFX.playTick();
    closeSheet();
    onNavigate(preserveGmRole ? withRoleQuery(rawHash, isGmMode) : rawHash);
  };

  const toggleInfoSheet = () => {
    audioFX.unlock();
    audioFX.playTick();
    setInteractLevel('root');
    setOpenSheet((prev) => (prev === 'info' ? null : 'info'));
  };

  const toggleInteractSheet = () => {
    audioFX.unlock();
    audioFX.playTick();
    setInteractLevel('root');
    setOpenSheet((prev) => (prev === 'interact' ? null : 'interact'));
  };

  const isInfoActive =
    openSheet === 'info' ||
    activeView === 'home' ||
    activeView === 'clues' ||
    (activeView === 'gm' && activeGmTab === 'clues');

  const isInteractActive =
    openSheet === 'interact' ||
    activeView === 'puzzles' ||
    activeView === 'puzzle' ||
    activeView === 'physical' ||
    activeView === 'items' ||
    activeView === 'snitch' ||
    activeView === 'riddle' ||
    (activeView === 'gm' && (activeGmTab === 'handbook' || activeGmTab === 'tools' || activeGmTab === 'ops'));

  const isAreaActive =
    activeView === 'area' || (activeView === 'gm' && activeGmTab === 'area');

  const isAnnouncementsActive = activeView === 'announcements';

  const snitchRewardBadge =
    !isGmMode && playerSnitchStatus === 'won_unclaimed' ? 1 : undefined;

  const showAreaTab = isGmMode || twistUnlocked;

  const topTabs = [
    {
      id: 'info',
      label: '資訊查詢',
      icon: <BookOpen className="w-[18px] h-[18px]" strokeWidth={2.1} aria-hidden="true" />,
      isActive: isInfoActive,
      badge: undefined as number | undefined,
      onClick: toggleInfoSheet,
    },
    {
      id: 'interact',
      label: '遊戲互動',
      icon: <Compass className="w-[18px] h-[18px]" strokeWidth={2.1} aria-hidden="true" />,
      isActive: isInteractActive,
      badge: snitchRewardBadge,
      onClick: toggleInteractSheet,
    },
    ...(showAreaTab
      ? [
          {
            id: 'area',
            label: '據點現況',
            icon: <MapPin className="w-[18px] h-[18px]" strokeWidth={2.1} aria-hidden="true" />,
            isActive: isAreaActive,
            badge: undefined as number | undefined,
            onClick: () => navigateAndClose(isGmMode ? '#/gm?tab=area' : '#/area', false),
          },
        ]
      : []),
    {
      id: 'announcements',
      label: '公告欄',
      icon: <Megaphone className="w-[18px] h-[18px]" strokeWidth={2.1} aria-hidden="true" />,
      isActive: isAnnouncementsActive,
      badge: unreadAnnouncementsCount > 0 ? unreadAnnouncementsCount : undefined,
      onClick: () => navigateAndClose('#/announcements', true),
    },
  ];

  const snitchDisabled =
    !isGmMode && (playerSnitchStatus === 'won_claimed' || playerSnitchStatus === 'failed');

  const snitchOptionMeta = (() => {
    if (isGmMode) {
      return {
        title: '3. 篤灰（GM 管理與核銷）',
        desc: '設定指認人數、同步陣營保密庫與核銷獎勵',
        badge: 'GM',
        badgeClass: 'bg-gold-500/20 border-gold-400/50 text-gold-200',
      };
    }
    if (playerSnitchStatus === 'won_unclaimed') {
      return {
        title: '3. 篤灰（可兌獎 🏆）',
        desc: '你已成功命中全部陣營！點此領取傳說級道具兌獎畫面',
        badge: '可兌獎',
        badgeClass: 'bg-amber-500/25 border-amber-300 text-amber-200',
      };
    }
    if (playerSnitchStatus === 'won_claimed') {
      return {
        title: '3. 篤灰已完成兌獎',
        desc: '獎勵已核銷領取（全場僅限一次）',
        badge: '已兌獎',
        badgeClass: 'bg-emerald-950/80 border-emerald-400/50 text-emerald-200',
      };
    }
    if (playerSnitchStatus === 'failed') {
      return {
        title: '3. 篤灰已失敗（機會已用完）',
        desc: '全場僅限使用一次，已鎖定不可再填寫',
        badge: '已失效',
        badgeClass: 'bg-crimson-900/80 border-rose-400/50 text-rose-200',
      };
    }
    return {
      title: '3. 篤灰',
      desc: '全場限用 1 次，指認 5 位參加者並送出驗證',
      badge: '限 1 次',
      badgeClass: 'bg-white/10 border-white/20 text-[#d3e4dc]',
    };
  })();

  return (
    <>
      <nav
        aria-label="主導覽列"
        className={`sticky bottom-0 z-30 w-full border-t backdrop-blur-xl pb-[env(safe-area-inset-bottom)] ${
          twistUnlocked
            ? 'bg-[#100816]/95 border-rose-400/30 shadow-[0_-8px_24px_rgba(0,0,0,0.48)]'
            : 'bg-[#05110c]/95 border-gold-500/25 shadow-[0_-8px_24px_rgba(0,0,0,0.45)]'
        }`}
      >
        <div
          className={`max-w-lg mx-auto grid ${showAreaTab ? 'grid-cols-4' : 'grid-cols-3'} gap-1 px-2 py-1.5`}
        >
          {topTabs.map((t) => {
            const isActive = t.isActive;
            return (
              <button
                key={t.id}
                type="button"
                aria-current={isActive ? 'page' : undefined}
                aria-expanded={
                  t.id === 'info'
                    ? openSheet === 'info'
                    : t.id === 'interact'
                    ? openSheet === 'interact'
                    : undefined
                }
                onClick={t.onClick}
                className={`relative min-h-[50px] flex flex-col items-center justify-center gap-1 py-1.5 px-1 rounded-xl text-[10.5px] tracking-wide font-bold transition-all active:scale-[0.97] ${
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
                      aria-label={`${t.badge} 項通知`}
                      className="absolute -top-1.5 -right-3 min-w-[16px] h-[16px] px-1 rounded-full bg-rose-500 text-white font-mono tabular-nums text-[9px] font-extrabold leading-none flex items-center justify-center shadow ring-1 ring-black/40"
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

      {/* Layer-2 / Layer-3 Hierarchical Bottom Sheet Navigation */}
      <BottomSheetModal
        open={openSheet !== null}
        onClose={closeSheet}
        variant={twistUnlocked ? 'twist' : 'gold'}
        emoji={openSheet === 'info' ? '📖' : interactLevel === 'items' ? '🎒' : '🎮'}
        title={
          openSheet === 'info'
            ? '資訊查詢'
            : interactLevel === 'items'
            ? '道具系統（第三層）'
            : '遊戲互動'
        }
        subtitle={
          openSheet === 'info'
            ? isGmMode
              ? 'GM 身分保留・選擇要查閱的資料'
              : '選擇要查閱的線索或規則手冊'
            : interactLevel === 'items'
            ? '即時驗證道具狀態或消耗使用次數'
            : isGmMode
            ? 'GM 任務控場、獨立道具與篤灰管理'
            : '解謎任務、查驗道具或陣營篤灰'
        }
      >
        {openSheet === 'info' && (
          <div className="space-y-2.5 text-xs">
            <button
              type="button"
              onClick={() => navigateAndClose(isGmMode ? '#/gm?tab=clues' : '#/clues', !isGmMode)}
              className="w-full min-h-[58px] rounded-2xl pv-gold-card pv-tile px-4 py-3 flex items-center justify-between gap-3 text-left"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-10 h-10 rounded-xl bg-gold-400/15 border border-gold-400/40 flex items-center justify-center text-gold-200 shrink-0">
                  <ScrollText className="w-5 h-5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <div className="font-serif text-[15px] font-extrabold text-gold-200">
                    1. 線索冊
                  </div>
                  <div className="text-[11px] text-[#bfd7cd] truncate">
                    {isGmMode ? '查看全場個人劇情總控與解鎖進度' : '輸入驗證碼解鎖個人劇情與幕後劇本'}
                  </div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => navigateAndClose('#/', true)}
              className="w-full min-h-[58px] rounded-2xl pv-gold-card pv-tile px-4 py-3 flex items-center justify-between gap-3 text-left"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-10 h-10 rounded-xl bg-emerald-400/15 border border-emerald-400/40 flex items-center justify-center text-emerald-200 shrink-0">
                  <BookOpen className="w-5 h-5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <div className="font-serif text-[15px] font-extrabold text-gold-200 flex items-center gap-1.5">
                    <span>2. 規則手冊</span>
                    {isGmMode && (
                      <span className="px-2 py-0.5 rounded-full bg-gold-400/20 border border-gold-300/50 text-[10px] text-gold-200">
                        保留 GM 身分
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-[#bfd7cd] truncate">
                    遊戲背景、當刻行動、山村輿圖與規則速查
                  </div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-emerald-300 shrink-0" aria-hidden="true" />
            </button>

            {isGmMode && (
              <button
                type="button"
                onClick={() => navigateAndClose('#/gm', false)}
                className="w-full min-h-[46px] rounded-xl pv-btn-ghost px-3.5 py-2 flex items-center justify-between gap-2 text-xs font-extrabold text-gold-200"
              >
                <span className="flex items-center gap-2">
                  <Shield className="w-4 h-4 text-gold-300" aria-hidden="true" />
                  <span>返回 GM 控場台主頁</span>
                </span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        )}

        {openSheet === 'interact' && interactLevel === 'root' && (
          <div className="space-y-2.5 text-xs">
            <button
              type="button"
              onClick={() => navigateAndClose(isGmMode ? '#/gm?tab=handbook' : '#/puzzles', !isGmMode)}
              className="w-full min-h-[58px] rounded-2xl pv-gold-card pv-tile px-4 py-3 flex items-center justify-between gap-3 text-left"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-10 h-10 rounded-xl bg-gold-400/15 border border-gold-400/40 flex items-center justify-center text-gold-200 shrink-0">
                  <QrCode className="w-5 h-5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <div className="font-serif text-[15px] font-extrabold text-gold-200">
                    1. 進行任務
                  </div>
                  <div className="text-[11px] text-[#bfd7cd] truncate">
                    {isGmMode ? '切換工作人員任務、全場計時與兌獎核銷' : '掃碼解謎與輸入題目編號領獎'}
                  </div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => {
                audioFX.playTick();
                setInteractLevel('items');
              }}
              className="w-full min-h-[58px] rounded-2xl pv-gold-card pv-tile px-4 py-3 flex items-center justify-between gap-3 text-left"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-10 h-10 rounded-xl bg-sky-400/15 border border-sky-400/40 flex items-center justify-center text-sky-200 shrink-0">
                  <Backpack className="w-5 h-5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <div className="font-serif text-[15px] font-extrabold text-gold-200">
                    2. 道具
                  </div>
                  <div className="text-[11px] text-[#bfd7cd] truncate">
                    進入道具選單（查詢道具狀態／使用道具）
                  </div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-sky-300 shrink-0" aria-hidden="true" />
            </button>

            <button
              type="button"
              disabled={snitchDisabled}
              onClick={() => navigateAndClose('#/snitch', true)}
              className={`w-full min-h-[58px] rounded-2xl p-4 py-3 flex items-center justify-between gap-3 text-left border transition-all ${
                snitchDisabled
                  ? 'bg-white/[0.04] border-white/10 opacity-55 cursor-not-allowed'
                  : playerSnitchStatus === 'won_unclaimed' && !isGmMode
                  ? 'bg-gradient-to-r from-amber-950/90 to-[#2b1807] border-gold-300 shadow-lg active:scale-[0.98]'
                  : 'pv-gold-card pv-tile'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <span
                  className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
                    snitchDisabled
                      ? 'bg-black/30 border-white/15 text-[#8ea99d]'
                      : playerSnitchStatus === 'won_unclaimed' && !isGmMode
                      ? 'bg-gold-400/25 border-gold-300 text-gold-200'
                      : 'bg-rose-400/15 border-rose-400/40 text-rose-200'
                  }`}
                >
                  {snitchDisabled ? (
                    <Lock className="w-5 h-5" aria-hidden="true" />
                  ) : playerSnitchStatus === 'won_unclaimed' && !isGmMode ? (
                    <Trophy className="w-5 h-5" aria-hidden="true" />
                  ) : (
                    <ShieldAlert className="w-5 h-5" aria-hidden="true" />
                  )}
                </span>
                <div className="min-w-0">
                  <div className="font-serif text-[15px] font-extrabold text-gold-200 flex items-center gap-1.5 flex-wrap">
                    <span>{snitchOptionMeta.title}</span>
                    <span className={`px-2 py-0.5 rounded-full border text-[10px] font-mono ${snitchOptionMeta.badgeClass}`}>
                      {snitchOptionMeta.badge}
                    </span>
                  </div>
                  <div className="text-[11px] text-[#bfd7cd] truncate">{snitchOptionMeta.desc}</div>
                </div>
              </div>
              {!snitchDisabled && <ChevronRight className="w-4 h-4 text-rose-300 shrink-0" aria-hidden="true" />}
            </button>

            <button
              type="button"
              onClick={() =>
                navigateAndClose(isGmMode ? '#/gm?tab=ops&sub=riddles' : '#/riddle', !isGmMode)
              }
              className="w-full min-h-[58px] rounded-2xl pv-gold-card pv-tile px-4 py-3 flex items-center justify-between gap-3 text-left"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-10 h-10 rounded-xl bg-amber-400/15 border border-amber-400/40 flex items-center justify-center text-amber-200 shrink-0">
                  <KeyRound className="w-5 h-5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <div className="font-serif text-[15px] font-extrabold text-gold-200">
                    4. ◈ ─── ◈
                  </div>
                  <div className="text-[11px] text-[#bfd7cd] leading-snug">
                    {isGmMode ? '新增與管理暗號題庫與發獎紀錄' : '聆聽低語中的暗號，窺探被掩埋的真相。'}
                  </div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-amber-300 shrink-0" aria-hidden="true" />
            </button>

            {isGmMode && (
              <button
                type="button"
                onClick={() => navigateAndClose('#/gm', false)}
                className="w-full min-h-[46px] rounded-xl pv-btn-ghost px-3.5 py-2 flex items-center justify-between gap-2 text-xs font-extrabold text-gold-200"
              >
                <span className="flex items-center gap-2">
                  <Shield className="w-4 h-4 text-gold-300" aria-hidden="true" />
                  <span>返回 GM 控場台主頁</span>
                </span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        )}

        {openSheet === 'interact' && interactLevel === 'items' && (
          <div className="space-y-2.5 text-xs">
            <button
              type="button"
              onClick={() => {
                audioFX.playTick();
                setInteractLevel('root');
              }}
              className="w-full min-h-[44px] rounded-xl pv-btn-ghost px-3.5 py-2 flex items-center gap-2 text-xs font-extrabold text-gold-200"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>返回「遊戲互動」</span>
            </button>

            <button
              type="button"
              onClick={() => navigateAndClose('#/items?mode=status', true)}
              className="w-full min-h-[58px] rounded-2xl pv-gold-card pv-tile px-4 py-3 flex items-center justify-between gap-3 text-left"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-10 h-10 rounded-xl bg-sky-400/15 border border-sky-400/40 flex items-center justify-center text-sky-200 shrink-0">
                  <Search className="w-5 h-5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <div className="font-serif text-[15px] font-extrabold text-gold-200">
                    2.1 查詢道具狀態
                  </div>
                  <div className="text-[11px] text-[#bfd7cd] truncate">
                    公開輸入序號查驗道具是否可用（僅顯示可使用／已失效）
                  </div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-sky-300 shrink-0" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => navigateAndClose('#/items?mode=use', true)}
              className="w-full min-h-[58px] rounded-2xl pv-gold-card pv-tile px-4 py-3 flex items-center justify-between gap-3 text-left"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-10 h-10 rounded-xl bg-emerald-400/15 border border-emerald-400/40 flex items-center justify-center text-emerald-200 shrink-0">
                  <Sparkles className="w-5 h-5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <div className="font-serif text-[15px] font-extrabold text-gold-200">
                    2.2 使用道具
                  </div>
                  <div className="text-[11px] text-[#bfd7cd] truncate">
                    原子扣減可使用次數，用盡立即失效防連點
                  </div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-emerald-300 shrink-0" aria-hidden="true" />
            </button>
          </div>
        )}
      </BottomSheetModal>
    </>
  );
};
