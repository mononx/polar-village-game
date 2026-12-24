import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  getPlayerNowGuide,
  type PhaseKind,
  type PlayerFactionView,
  type RoundId,
} from '../data/handbook';
import { audioFX } from '../lib/audio';
import { computeRemainingSec, type LiveClockState } from '../lib/gameClock';
import { CHECKPOINT_MAX_BARRIER } from '../lib/scoring';
import { formatMMSS } from '../lib/storage';
import type { LiveConnectionStatus } from '../lib/liveSync';
import { useSiteCopy } from '../context/SiteCopyContext';
import { EditableText } from '../components/EditableText';
import {
  resolveAsymmetricControlTable,
  resolveCheckpoints,
  resolveTimelineSteps,
} from '../lib/siteCopy';
import {
  AlertTriangle,
  ArrowLeft,
  Backpack,
  BookOpen,
  ChevronDown,
  Clock,
  Compass,
  Gift,
  MapPin,
  Shield,
  X,
} from 'lucide-react';

interface HomePageProps {
  twistUnlocked: boolean;
  justAwakened?: boolean;
  onDismissAwakenBanner?: () => void;
  onNavigate: (hash: string) => void;
  liveClock?: LiveClockState | null;
  liveStatus?: LiveConnectionStatus;
  liveSyncError?: string;
  serverTimeOffsetMs?: number;
  isGmMode?: boolean;
  onBackToGm?: () => void;
}

type HomeModalId = 'story' | 'map' | 'rules' | null;
type RulesAccordionId = 'control' | 'sled' | 'shop' | 'dusk' | 'night' | 'team';
type StoryAccordionId =
  | 'pre_summary'
  | 'pre_ch1'
  | 'pre_ch2'
  | 'pre_ch3'
  | 'pre_ch4'
  | 'post_summary'
  | 'post_ch1'
  | 'post_ch2'
  | 'post_factions'
  | 'post_rules';

const PREVIEW_STORAGE_KEY = 'polar_player_preview_v1';

const VALID_ROUNDS: RoundId[] = ['r1', 'r2', 'twist', 'r3', 'r4'];
const VALID_PHASES: PhaseKind[] = ['day', 'dusk', 'night', 'twist', 'final1', 'final2'];
const VALID_FACTIONS: PlayerFactionView[] = ['unknown', 'red', 'blue'];

interface StoredPreviewState {
  selectedRound: RoundId;
  selectedPhase: PhaseKind;
  factionView: PlayerFactionView;
}

function loadStoredPreview(twistUnlocked: boolean): StoredPreviewState {
  const fallback: StoredPreviewState = {
    selectedRound: 'r1',
    selectedPhase: 'day',
    factionView: 'unknown',
  };
  try {
    const raw = localStorage.getItem(PREVIEW_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Omit<Partial<StoredPreviewState>, 'selectedPhase'> & {
      selectedPhase?: string;
    };
    const round: RoundId =
      parsed.selectedRound && VALID_ROUNDS.includes(parsed.selectedRound) ? parsed.selectedRound : 'r1';
    const rawPhase =
      parsed.selectedPhase === 'dusk1' || parsed.selectedPhase === 'dusk2'
        ? 'dusk'
        : parsed.selectedPhase;
    const phase: PhaseKind =
      rawPhase && VALID_PHASES.includes(rawPhase as PhaseKind) ? (rawPhase as PhaseKind) : 'day';
    const faction: PlayerFactionView =
      parsed.factionView && VALID_FACTIONS.includes(parsed.factionView) ? parsed.factionView : 'unknown';

    if (!twistUnlocked && (round === 'twist' || round === 'r3' || round === 'r4')) {
      return fallback;
    }
    return {
      selectedRound: round,
      selectedPhase: !twistUnlocked && (phase === 'twist' || phase === 'final1' || phase === 'final2') ? 'day' : phase,
      factionView: twistUnlocked ? faction : 'unknown',
    };
  } catch {
    return fallback;
  }
}

function getDefaultRulesSection(
  selectedRound: RoundId,
  selectedPhase: PhaseKind,
  twistUnlocked: boolean,
): RulesAccordionId {
  if (twistUnlocked && selectedRound === 'r4') return 'sled';
  if (
    twistUnlocked &&
    ((selectedRound === 'r3' && selectedPhase === 'day') ||
      (selectedRound === 'twist' && (selectedPhase === 'day' || selectedPhase === 'twist')))
  ) {
    return 'control';
  }
  if (selectedPhase === 'dusk') return 'dusk';
  if (selectedPhase === 'night') return 'night';
  return 'shop';
}

const ROUND_OPTIONS: { id: RoundId; short: string; lockedBeforeTwist: boolean }[] = [
  { id: 'r1', short: '第1回', lockedBeforeTwist: false },
  { id: 'r2', short: '第2回', lockedBeforeTwist: false },
  { id: 'twist', short: '真相', lockedBeforeTwist: true },
  { id: 'r3', short: '第3回', lockedBeforeTwist: true },
  { id: 'r4', short: '第4回', lockedBeforeTwist: true },
];

const STANDARD_PHASES: { kind: PhaseKind; label: string; emoji: string; durationHint: string }[] = [
  { kind: 'day', label: '日間', emoji: '☀️', durationHint: '40m' },
  { kind: 'dusk', label: '黃昏', emoji: '🌇', durationHint: '8m' },
  { kind: 'night', label: '夜晚', emoji: '🦌', durationHint: '12m' },
];

const RULES_STAT_TILES = [
  { icon: '🍪', title: '初始 2 幣', sub: '個人自由流通' },
  { icon: '🃏', title: '道具無限', sub: '網頁序號核銷' },
  { icon: '🎁', title: '四級稀有度', sub: '商店公開 5 件' },
  { icon: '🪨', title: '煤炭 −5分', sub: '依卡面紅字執行' },
  { icon: '🏠', title: '5屋×3床位', sub: '全場 15 床位' },
  { icon: '🚌', title: '嚴禁校巴', sub: '全程徒步禁躲廁' },
];

interface StoryAccordionItemProps {
  isOpen: boolean;
  onToggle: () => void;
  title: React.ReactNode;
  titleClassName?: string;
  badge?: string;
  badgeClassName?: string;
  containerClassName: string;
  bodyBorderClassName?: string;
  chevronClassName?: string;
  children: React.ReactNode;
}

const StoryAccordionItem: React.FC<StoryAccordionItemProps> = ({
  isOpen,
  onToggle,
  title,
  titleClassName = 'text-gold-200',
  badge,
  badgeClassName = '',
  containerClassName,
  bodyBorderClassName = 'border-white/10',
  chevronClassName = 'text-gold-300',
  children,
}) => (
  <article className={`rounded-2xl overflow-hidden transition-colors ${containerClassName}`}>
    <button
      type="button"
      aria-expanded={isOpen}
      onClick={onToggle}
      className="w-full min-h-[48px] px-3.5 py-2.5 flex items-center justify-between gap-2 text-left active:bg-white/5"
    >
      <span className={`font-serif text-[13.5px] font-extrabold tracking-wide leading-snug ${titleClassName}`}>
        {title}
      </span>
      <span className="inline-flex items-center gap-1.5 shrink-0">
        {badge && (
          <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-mono font-bold tabular-nums ${badgeClassName}`}>
            {badge}
          </span>
        )}
        <ChevronDown
          aria-hidden="true"
          className={`w-4 h-4 transition-transform duration-200 ${chevronClassName} ${isOpen ? 'rotate-180' : ''}`}
        />
      </span>
    </button>
    {isOpen && (
      <div className={`px-3.5 pb-3.5 pt-2.5 border-t ${bodyBorderClassName} pv-pop-in`}>
        {children}
      </div>
    )}
  </article>
);

export const HomePage: React.FC<HomePageProps> = ({
  twistUnlocked,
  justAwakened = false,
  onDismissAwakenBanner,
  onNavigate,
  liveClock = null,
  liveStatus = 'unconfigured',
  liveSyncError = '',
  serverTimeOffsetMs = 0,
  isGmMode = false,
  onBackToGm,
}) => {
  const titleTapsRef = useRef<number[]>([]);
  const didAutoOpenStoryRef = useRef<boolean>(false);
  const modalPanelRef = useRef<HTMLDivElement | null>(null);
  const modalBodyRef = useRef<HTMLDivElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const prevActiveModalRef = useRef<HomeModalId>(null);

  const initialPreview = useMemo(() => loadStoredPreview(twistUnlocked), [twistUnlocked]);

  const [activeModal, setActiveModal] = useState<HomeModalId>(null);
  const [selectedRound, setSelectedRound] = useState<RoundId>(() => initialPreview.selectedRound);
  const [selectedPhase, setSelectedPhase] = useState<PhaseKind>(() => initialPreview.selectedPhase);
  const [followLivePhase, setFollowLivePhase] = useState<boolean>(true);
  const [factionView, setFactionView] = useState<PlayerFactionView>(() => initialPreview.factionView);
  const [openRuleSection, setOpenRuleSection] = useState<RulesAccordionId | null>(() =>
    getDefaultRulesSection(initialPreview.selectedRound, initialPreview.selectedPhase, twistUnlocked),
  );
  const [openStorySection, setOpenStorySection] = useState<StoryAccordionId | null>(null);
  const [openCoreDrawer, setOpenCoreDrawer] = useState<'rewards' | 'warnings' | null>(null);

  useEffect(() => {
    setOpenCoreDrawer(null);
  }, [selectedRound, selectedPhase, twistUnlocked]);

  const { publicState } = useSiteCopy();
  const timelineSteps = useMemo(() => resolveTimelineSteps(publicState), [publicState]);
  const checkpointsCopy = useMemo(() => resolveCheckpoints(publicState), [publicState]);
  const controlTableRows = useMemo(() => resolveAsymmetricControlTable(publicState), [publicState]);

  const syncedLiveStep = useMemo(() => {
    if (!liveClock) return null;
    const step = timelineSteps[liveClock.stepIdx];
    if (!step) return null;
    if (!twistUnlocked && step.isTwistOrAfter) return null;
    return step;
  }, [liveClock, twistUnlocked, timelineSteps]);

  const [liveRemSec, setLiveRemSec] = useState<number>(() =>
    liveClock ? computeRemainingSec(liveClock, Date.now() + serverTimeOffsetMs) : 0,
  );

  useEffect(() => {
    if (!liveClock || !syncedLiveStep) {
      setLiveRemSec(0);
      return;
    }
    const update = () => {
      setLiveRemSec(computeRemainingSec(liveClock, Date.now() + serverTimeOffsetMs));
    };
    update();
    if (!liveClock.running) return;
    const id = window.setInterval(update, 1000);
    return () => window.clearInterval(id);
  }, [liveClock, syncedLiveStep, serverTimeOffsetMs]);

  useEffect(() => {
    if (!twistUnlocked && (selectedRound === 'twist' || selectedRound === 'r3' || selectedRound === 'r4')) {
      setSelectedRound('r1');
      setSelectedPhase('day');
      setFactionView('unknown');
    }
    if (!twistUnlocked && (openRuleSection === 'control' || openRuleSection === 'sled')) {
      setOpenRuleSection('shop');
    }
  }, [twistUnlocked, selectedRound, openRuleSection]);

  useEffect(() => {
    setOpenStorySection(null);
  }, [twistUnlocked]);

  useEffect(() => {
    try {
      const payload: StoredPreviewState = {
        selectedRound: !twistUnlocked && (selectedRound === 'twist' || selectedRound === 'r3' || selectedRound === 'r4') ? 'r1' : selectedRound,
        selectedPhase: !twistUnlocked && (selectedPhase === 'twist' || selectedPhase === 'final1' || selectedPhase === 'final2') ? 'day' : selectedPhase,
        factionView: twistUnlocked ? factionView : 'unknown',
      };
      localStorage.setItem(PREVIEW_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore storage quota / private mode
    }
  }, [selectedRound, selectedPhase, factionView, twistUnlocked]);

  useEffect(() => {
    if (justAwakened && twistUnlocked) {
      setSelectedRound('twist');
      setSelectedPhase('twist');
      if (syncedLiveStep && !syncedLiveStep.isTwistOrAfter) {
        setFollowLivePhase(false);
      } else {
        setFollowLivePhase(true);
      }
      if (!didAutoOpenStoryRef.current) {
        didAutoOpenStoryRef.current = true;
        setOpenStorySection(null);
        setActiveModal('story');
      }
    } else if (!justAwakened) {
      didAutoOpenStoryRef.current = false;
    }
  }, [justAwakened, twistUnlocked, syncedLiveStep]);

  // Auto-follow live phase when following
  useEffect(() => {
    if (!syncedLiveStep || !followLivePhase) return;
    setSelectedRound(syncedLiveStep.roundId);
    setSelectedPhase(syncedLiveStep.phaseKind);
  }, [syncedLiveStep, followLivePhase]);

  // ESC to close modal + lock background scroll while popup is open
  useEffect(() => {
    if (!activeModal) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveModal(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [activeModal]);

  // Move focus into dialog on open, reset scroll when switching modals, restore focus on close
  useEffect(() => {
    if (activeModal) {
      modalBodyRef.current?.scrollTo({ top: 0 });
      modalPanelRef.current?.focus();
    } else if (prevActiveModalRef.current && previousFocusRef.current) {
      previousFocusRef.current.focus();
      previousFocusRef.current = null;
    }
    prevActiveModalRef.current = activeModal;
  }, [activeModal]);

  // Silent 5-tap within 3s gesture on main title -> Staff dashboard
  const handleTitleTap = () => {
    const now = Date.now();
    const recent = [...titleTapsRef.current.filter((ts) => now - ts <= 3000), now];
    titleTapsRef.current = recent;
    if (recent.length >= 5) {
      titleTapsRef.current = [];
      onNavigate('#/gm');
    }
  };

  const openModal = (id: Exclude<HomeModalId, null>) => {
    audioFX.unlock();
    audioFX.playTick();
    if (!activeModal && document.activeElement instanceof HTMLElement) {
      previousFocusRef.current = document.activeElement;
    }
    if (id === 'story') {
      setOpenStorySection(null);
    }
    if (id === 'rules') {
      setOpenRuleSection(getDefaultRulesSection(selectedRound, selectedPhase, twistUnlocked));
    }
    setActiveModal(id);
  };

  const closeModal = () => {
    audioFX.playTick();
    setActiveModal(null);
  };

  const toggleRuleSection = (id: RulesAccordionId) => {
    audioFX.unlock();
    audioFX.playTick();
    setOpenRuleSection((prev) => (prev === id ? null : id));
  };

  const toggleStorySection = (id: StoryAccordionId) => {
    audioFX.unlock();
    audioFX.playTick();
    setOpenStorySection((prev) => (prev === id ? null : id));
  };

  const activeStep = useMemo(() => {
    const match = timelineSteps.find(
      (s) => s.roundId === selectedRound && s.phaseKind === selectedPhase,
    );
    if (match) return match;
    return timelineSteps.find((s) => s.roundId === selectedRound) ?? timelineSteps[0];
  }, [timelineSteps, selectedRound, selectedPhase]);

  const nowGuide = useMemo(
    () => getPlayerNowGuide(activeStep, twistUnlocked, factionView, 'overview'),
    [activeStep, twistUnlocked, factionView],
  );

  const visibleRoundOptions = useMemo(
    () => (twistUnlocked ? ROUND_OPTIONS : ROUND_OPTIONS.filter((opt) => !opt.lockedBeforeTwist)),
    [twistUnlocked],
  );

  const syncFollowStateForSelection = (nextRound: RoundId, nextPhase: PhaseKind) => {
    if (!syncedLiveStep) return;
    setFollowLivePhase(syncedLiveStep.roundId === nextRound && syncedLiveStep.phaseKind === nextPhase);
  };

  const handleSelectRound = (r: RoundId) => {
    audioFX.unlock();
    audioFX.playTick();
    let nextPhase = selectedPhase;
    if (r === 'twist') {
      nextPhase = 'twist';
    } else if (r === 'r4') {
      nextPhase = 'final1';
    } else if (selectedPhase === 'twist' || selectedPhase === 'final1' || selectedPhase === 'final2') {
      nextPhase = 'day';
    }
    setSelectedRound(r);
    setSelectedPhase(nextPhase);
    syncFollowStateForSelection(r, nextPhase);
  };

  const handleSelectPhase = (phase: PhaseKind) => {
    audioFX.playTick();
    setSelectedPhase(phase);
    syncFollowStateForSelection(selectedRound, phase);
  };

  const cardClass = twistUnlocked ? 'pv-twist-card' : 'pv-gold-card';
  const wellClass = twistUnlocked ? 'pv-twist-well' : 'pv-well';
  const activeStepMinutes =
    liveClock?.extendedDay40 && activeStep.extendedDayMinutes
      ? activeStep.extendedDayMinutes
      : activeStep.defaultMinutes;

  const modalMeta: Record<Exclude<HomeModalId, null>, { emoji: string; title: string; subtitle: string }> = {
    story: {
      emoji: '📖',
      title: twistUnlocked ? '遊戲背景・真相揭曉' : '遊戲背景',
      subtitle: twistUnlocked ? '極地感化村・陣營終局' : '暴雪封山・極地山村傳說',
    },
    map: {
      emoji: '🗺️',
      title: '山村輿圖',
      subtitle: '中大五處據點與官方路線',
    },
    rules: {
      emoji: '🎒',
      title: '規則速查',
      subtitle: twistUnlocked ? '佔點效率・雪橇座位・商店與暗拍' : '裝備上限・商店・煙囪暗拍與夜逃',
    },
  };

  return (
    <div className="relative z-10 max-w-lg mx-auto px-3.5 pt-3.5 pb-5 space-y-3">
      {isGmMode && (
        <div
          role="region"
          aria-label="GM 身分狀態"
          className="sticky top-[calc(env(safe-area-inset-top)+0.4rem)] z-20 rounded-2xl bg-gradient-to-r from-[#1e1230]/95 via-[#181f38]/95 to-[#10261d]/95 border border-gold-400/65 px-3 py-2 flex items-center justify-between gap-2 shadow-xl backdrop-blur-md"
        >
          <div className="flex items-center gap-1.5 text-xs font-extrabold text-gold-200 min-w-0">
            <Shield className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
            <span className="truncate">GM 身分保留中・規則手冊</span>
          </div>
          <button
            type="button"
            onClick={() => {
              audioFX.playTick();
              if (onBackToGm) {
                onBackToGm();
              } else {
                onNavigate('#/gm');
              }
            }}
            className="min-h-[40px] px-3 py-1.5 rounded-xl pv-btn-brass text-xs font-extrabold flex items-center gap-1 shrink-0 whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>返回 GM 控場台</span>
          </button>
        </div>
      )}

      {justAwakened && twistUnlocked && (
        <div
          role="alert"
          className="rounded-2xl bg-gradient-to-r from-crimson-900/95 via-[#3d1124]/95 to-navy-900/95 border border-gold-400/70 px-3.5 py-2.5 flex items-center justify-between gap-2 shadow-lg pv-pop-in"
        >
          <button
            type="button"
            onClick={() => openModal('story')}
            className="min-h-[44px] py-1.5 text-left text-xs font-extrabold text-gold-200 leading-snug flex-1"
          >
            ⚡ 忘憂魔法失效！立即刮開銀卡確認陣營（點擊查看真相）
          </button>
          {onDismissAwakenBanner && (
            <button
              type="button"
              onClick={onDismissAwakenBanner}
              aria-label="關閉提示"
              className="w-11 h-11 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 flex items-center justify-center text-sm font-bold text-gold-200 shrink-0 active:scale-95"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>
      )}

      {/* 1. Compact Single-Line Top Bar: 極地行動 Title + Live Countdown Capsule */}
      <header
        className={`rounded-2xl ${cardClass} px-3.5 py-2.5 flex items-center justify-between gap-2 shadow-md`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 ${
              twistUnlocked
                ? 'bg-rose-500/15 border-rose-400/45 text-rose-200'
                : 'bg-emerald-400/15 border-emerald-400/40 text-emerald-200'
            }`}
          >
            <Compass className="w-4 h-4" strokeWidth={2.2} aria-hidden="true" />
          </span>
          <h1
            onClick={handleTitleTap}
            className="font-serif text-[17px] sm:text-[18px] leading-tight font-extrabold tracking-wide text-gold-200 truncate select-none cursor-pointer"
          >
            {twistUnlocked ? (
              <EditableText copyKey="home__hero_title_post" fallback="聖誕極地惡童感化村" />
            ) : (
              <EditableText copyKey="home__hero_title_pre" fallback="聖誕極地山村" />
            )}
          </h1>
        </div>

        {syncedLiveStep && liveClock ? (
          <span
            aria-label={`現場剩餘時間 ${formatMMSS(liveRemSec * 1000)}`}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono tabular-nums font-extrabold border whitespace-nowrap shrink-0 ${
              liveClock.running
                ? 'bg-emerald-950/85 border-emerald-400/60 text-emerald-200'
                : 'bg-black/45 border-gold-400/45 text-gold-200'
            }`}
          >
            <span
              aria-hidden="true"
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                liveStatus === 'offline'
                  ? 'bg-amber-400'
                  : liveClock.running
                  ? 'bg-emerald-400 pv-live-dot'
                  : 'bg-gold-300'
              }`}
            />
            <span>{formatMMSS(liveRemSec * 1000)}</span>
          </span>
        ) : (
          <span
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10.5px] font-extrabold border whitespace-nowrap shrink-0 ${
              twistUnlocked
                ? 'bg-crimson-900/75 border-rose-400/55 text-rose-100'
                : 'bg-pine-950/85 border-gold-500/45 text-gold-200'
            }`}
          >
            {twistUnlocked ? (
              <EditableText copyKey="home__hero_badge_post" fallback="🦌 感化村決戰" />
            ) : (
              <EditableText copyKey="home__hero_badge_pre" fallback="❄️ 雪夜求生" />
            )}
          </span>
        )}
      </header>

      {liveSyncError && (
        <div
          role="alert"
          className="rounded-2xl bg-amber-950/85 border border-amber-400/55 px-3.5 py-2 text-xs font-bold text-amber-100 flex items-start gap-2"
        >
          <span aria-hidden="true" className="shrink-0">⚠️</span>
          <span className="leading-relaxed">{liveSyncError}</span>
        </div>
      )}

      {/* 2. Round Switcher Row (Spoiler-Gated: 2 tabs pre-twist, 5 tabs post-twist) */}
      <div
        className={`grid ${twistUnlocked ? 'grid-cols-5' : 'grid-cols-2'} gap-1.5`}
        role="group"
        aria-label="選擇回合"
      >
        {visibleRoundOptions.map((opt) => {
          const active = selectedRound === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              aria-pressed={active}
              onClick={() => handleSelectRound(opt.id)}
              className={`min-h-[38px] py-1.5 px-1 rounded-xl text-[11.5px] sm:text-xs font-extrabold border whitespace-nowrap transition-all active:scale-[0.97] ${
                active
                  ? twistUnlocked && opt.lockedBeforeTwist
                    ? 'bg-gradient-to-b from-rose-500 to-crimson-700 text-white border-rose-300 shadow'
                    : 'bg-gold-400 text-pine-950 border-gold-200 shadow'
                  : 'bg-white/[0.05] hover:bg-white/[0.09] text-[#d7e8e0] border-white/10'
              }`}
            >
              {opt.short}
            </button>
          );
        })}
      </div>

      {/* 3 & 4. Status Bar + Core 3-Item Action Card */}
      <section
        aria-label="當刻行動"
        className={`rounded-2xl ${cardClass} pv-tile overflow-hidden`}
      >
        {/* 3. Status Bar: Left (Round · Phase + Clock) | Right (Phase Light Toggle) */}
        <div className="px-3.5 py-2.5 border-b border-white/10 bg-black/20 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="font-serif text-[14.5px] sm:text-[15.5px] font-extrabold text-gold-100 leading-tight truncate">
                {activeStep.roundLabel} · {activeStep.phaseLabel}
              </div>
              <div className="mt-0.5 flex items-center gap-1.5 text-[10.5px] font-mono tabular-nums text-[#bfd8ce]">
                <Clock className="w-3 h-3 text-gold-300/85 shrink-0" aria-hidden="true" />
                <span>{activeStep.meetingClock}</span>
                <span className="text-white/30">·</span>
                <span>{activeStepMinutes} 分鐘</span>
              </div>
            </div>

            {/* Right Phase Light / Segmented Switcher */}
            {selectedRound === 'twist' ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-500/20 border border-rose-400/55 text-[11px] font-extrabold text-rose-100 shrink-0">
                <span className="w-2 h-2 rounded-full bg-rose-400 pv-live-dot" aria-hidden="true" />
                <span>真相</span>
              </span>
            ) : selectedRound === 'r4' ? (
              <div
                className="inline-flex items-center gap-1 p-0.5 rounded-xl bg-black/40 border border-white/10 shrink-0"
                role="group"
                aria-label="快速切換終局時段"
              >
                {[
                  { kind: 'final1' as PhaseKind, label: '日間', dot: 'bg-amber-300' },
                  { kind: 'final2' as PhaseKind, label: '決戰', dot: 'bg-rose-400' },
                ].map((p) => {
                  const active = selectedPhase === p.kind;
                  return (
                    <button
                      key={p.kind}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        audioFX.unlock();
                        handleSelectPhase(p.kind);
                      }}
                      className={`min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-extrabold flex items-center gap-1 whitespace-nowrap transition-all ${
                        active
                          ? 'bg-gold-400 text-pine-950 shadow'
                          : 'text-[#cfe3da] hover:text-white'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`w-1.5 h-1.5 rounded-full ${active ? 'bg-pine-950' : p.dot}`}
                      />
                      <span>{p.label}</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div
                className="inline-flex items-center gap-0.5 p-0.5 rounded-xl bg-black/40 border border-white/10 shrink-0"
                role="group"
                aria-label="快速切換時段"
              >
                {STANDARD_PHASES.map((p) => {
                  const active = selectedPhase === p.kind;
                  const dotColor =
                    p.kind === 'day'
                      ? 'bg-emerald-400'
                      : p.kind === 'dusk'
                      ? 'bg-amber-400'
                      : 'bg-rose-400';
                  return (
                    <button
                      key={p.kind}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        audioFX.unlock();
                        handleSelectPhase(p.kind);
                      }}
                      className={`min-h-[32px] px-2 py-1 rounded-lg text-[11px] font-extrabold flex items-center gap-1 whitespace-nowrap transition-all ${
                        active
                          ? 'bg-gold-400 text-pine-950 shadow'
                          : 'text-[#cfe3da] hover:text-white'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`w-1.5 h-1.5 rounded-full ${active ? 'bg-pine-950' : dotColor}`}
                      />
                      <span>{p.label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Post-Twist Faction View Switcher (only R3/R4 non-night) */}
          {twistUnlocked &&
            (selectedRound === 'r3' || selectedRound === 'r4') &&
            activeStep.phaseKind !== 'night' && (
              <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="選擇陣營視角">
                {[
                  { id: 'unknown' as const, label: '✨ 通用', cls: 'bg-gold-400 text-pine-950 border-gold-200 shadow' },
                  { id: 'red' as const, label: '🔴 紅隊', cls: 'bg-crimson-700 text-white border-rose-300 shadow' },
                  { id: 'blue' as const, label: '🔵 藍隊', cls: 'bg-navy-700 text-white border-sky-300 shadow' },
                ].map((f) => {
                  const active = factionView === f.id;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        audioFX.playTick();
                        setFactionView(f.id);
                      }}
                      className={`min-h-[34px] py-1 px-1.5 rounded-xl text-[11.5px] font-extrabold border transition-all active:scale-[0.97] ${
                        active
                          ? f.cls
                          : 'bg-white/[0.05] hover:bg-white/[0.09] text-[#d7e8e0] border-white/10'
                      }`}
                    >
                      {f.label}
                    </button>
                  );
                })}
              </div>
            )}
        </div>

        {/* 4. Core Action Area: Only the 3 Compact Tasks + Collapsible Buttons */}
        <div
          key={`${activeStep.id}-${factionView}-${twistUnlocked}`}
          className="px-3.5 py-3 space-y-2.5 pv-pop-in"
        >
          <ol className="space-y-1.5">
            {nowGuide.compactTasks.map((task, idx) => (
              <li
                key={idx}
                className={`rounded-xl ${wellClass} px-3 py-2.5 flex items-start gap-2.5`}
              >
                <span className="w-5 h-5 rounded-full bg-gold-400/20 border border-gold-400/50 text-gold-200 font-mono text-[10.5px] font-extrabold flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                  {idx + 1}
                </span>
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-extrabold text-[#f5faf7] leading-snug">
                      {task.title}
                    </span>
                    <span className="shrink-0 px-2 py-0.5 rounded-full bg-gold-500/20 border border-gold-400/45 text-[10px] font-mono font-extrabold text-gold-200 whitespace-nowrap">
                      {task.badge}
                    </span>
                  </div>
                  {task.detail && (
                    <div className="text-[11px] text-[#bfd8ce] leading-snug">{task.detail}</div>
                  )}
                </div>
              </li>
            ))}
          </ol>

          {/* Side-by-side Collapsible Buttons: [展開獎勵表] / [注意事項] */}
          <div
            className={`grid ${
              nowGuide.showRewardTable && nowGuide.warnings.length > 0 ? 'grid-cols-2' : 'grid-cols-1'
            } gap-1.5 pt-0.5`}
          >
            {nowGuide.showRewardTable && (
              <button
                type="button"
                aria-expanded={openCoreDrawer === 'rewards'}
                onClick={() => {
                  audioFX.playTick();
                  setOpenCoreDrawer((prev) => (prev === 'rewards' ? null : 'rewards'));
                }}
                className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-extrabold border flex items-center justify-between gap-1.5 transition-all active:scale-[0.98] ${
                  openCoreDrawer === 'rewards'
                    ? 'bg-gold-500/20 border-gold-400/65 text-gold-100'
                    : 'bg-white/[0.05] hover:bg-white/[0.09] border-white/15 text-[#dcece5]'
                }`}
              >
                <span className="inline-flex items-center gap-1.5 truncate">
                  <Gift className="w-3.5 h-3.5 text-gold-300 shrink-0" aria-hidden="true" />
                  <span>{openCoreDrawer === 'rewards' ? '收合獎勵表' : '展開獎勵表'}</span>
                </span>
                <ChevronDown
                  aria-hidden="true"
                  className={`w-3.5 h-3.5 shrink-0 transition-transform ${
                    openCoreDrawer === 'rewards' ? 'rotate-180 text-gold-200' : 'text-[#9cb8ab]'
                  }`}
                />
              </button>
            )}

            {nowGuide.warnings.length > 0 && (
              <button
                type="button"
                aria-expanded={openCoreDrawer === 'warnings'}
                onClick={() => {
                  audioFX.playTick();
                  setOpenCoreDrawer((prev) => (prev === 'warnings' ? null : 'warnings'));
                }}
                className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-extrabold border flex items-center justify-between gap-1.5 transition-all active:scale-[0.98] ${
                  openCoreDrawer === 'warnings'
                    ? 'bg-rose-950/70 border-rose-400/65 text-rose-100'
                    : 'bg-white/[0.05] hover:bg-white/[0.09] border-white/15 text-[#dcece5]'
                }`}
              >
                <span className="inline-flex items-center gap-1.5 truncate">
                  <AlertTriangle className="w-3.5 h-3.5 text-rose-300 shrink-0" aria-hidden="true" />
                  <span>注意事項（{nowGuide.warnings.length}）</span>
                </span>
                <ChevronDown
                  aria-hidden="true"
                  className={`w-3.5 h-3.5 shrink-0 transition-transform ${
                    openCoreDrawer === 'warnings' ? 'rotate-180 text-rose-200' : 'text-[#9cb8ab]'
                  }`}
                />
              </button>
            )}
          </div>

          {/* Expanded Reward Table Drawer */}
          {openCoreDrawer === 'rewards' && nowGuide.showRewardTable && (
            <div className="rounded-xl bg-gold-500/10 border border-gold-400/40 p-3 space-y-2 pv-pop-in">
              <div className="text-[11px] font-extrabold text-gold-200">
                🍪 5 處據點劃一解題獎勵（依答題人數）
              </div>
              <div className="grid grid-cols-5 gap-1 text-center font-mono text-[10.5px]">
                {[
                  { n: '1人', r: '$6' },
                  { n: '2人', r: '$8+1卡' },
                  { n: '3人', r: '$30+1卡' },
                  { n: '4人', r: '$32+2卡' },
                  { n: '5人', r: '$30+2卡' },
                ].map((row) => (
                  <div
                    key={row.n}
                    className="rounded-lg bg-black/40 border border-gold-400/25 py-1.5 px-1"
                  >
                    <div className="text-[10px] text-[#bfd8ce] font-bold">{row.n}</div>
                    <div className="font-extrabold text-gold-200 mt-0.5 leading-tight">{row.r}</div>
                  </div>
                ))}
              </div>
              {twistUnlocked && (selectedRound === 'r3' || selectedRound === 'r4') && (
                <div className="text-[11px] text-[#e7f3ed] border-t border-gold-400/25 pt-2 leading-snug">
                  ⚖️ 投幣拔河：1–2 人 $3/格｜3–5 人 $2/格｜藍隊單人 $2/格（上限 3 格，每付費 1 格派 2 張金色貼紙）
                </div>
              )}
            </div>
          )}

          {/* Expanded Warnings Drawer */}
          {openCoreDrawer === 'warnings' && nowGuide.warnings.length > 0 && (
            <div className="rounded-xl bg-rose-950/55 border border-rose-500/40 border-l-2 border-l-rose-400 px-3 py-2.5 space-y-1.5 pv-pop-in">
              {nowGuide.warnings.map((w, i) => (
                <div key={i} className="flex items-start gap-2 text-[11.5px] text-rose-100 leading-snug">
                  <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{w}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Compact Single-Row Reference Toolbar (Preserves Story / Map / Rules Modals) */}
      <section className="grid grid-cols-3 gap-2" aria-label="延伸查閱">
        <button
          type="button"
          onClick={() => openModal('story')}
          className={`rounded-2xl ${cardClass} pv-tile px-2 py-2.5 flex flex-col items-center justify-center gap-1 text-center min-h-[64px] active:scale-[0.97] transition-transform`}
        >
          <BookOpen className="w-4 h-4 text-gold-300" strokeWidth={2.1} aria-hidden="true" />
          <span className="font-serif text-xs font-extrabold text-gold-200">遊戲背景</span>
        </button>

        <button
          type="button"
          onClick={() => openModal('map')}
          className={`rounded-2xl ${cardClass} pv-tile px-2 py-2.5 flex flex-col items-center justify-center gap-1 text-center min-h-[64px] active:scale-[0.97] transition-transform`}
        >
          <MapPin className="w-4 h-4 text-sky-300" strokeWidth={2.1} aria-hidden="true" />
          <span className="font-serif text-xs font-extrabold text-gold-200">山村輿圖</span>
        </button>

        <button
          type="button"
          onClick={() => openModal('rules')}
          className={`rounded-2xl ${cardClass} pv-tile px-2 py-2.5 flex flex-col items-center justify-center gap-1 text-center min-h-[64px] active:scale-[0.97] transition-transform`}
        >
          <Backpack className="w-4 h-4 text-rose-300" strokeWidth={2.1} aria-hidden="true" />
          <span className="font-serif text-xs font-extrabold text-gold-200">規則速查</span>
        </button>
      </section>

      {/* 5. Portal Bottom-Sheet / Centered Pop-Up Modal (z-50 above NavBar z-30) */}
      {activeModal &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="home-modal-title"
            onClick={closeModal}
            className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          >
            <div
              ref={modalPanelRef}
              tabIndex={-1}
              onClick={(e) => e.stopPropagation()}
              className={`w-full max-w-lg max-h-[89dvh] rounded-t-[26px] sm:rounded-3xl overflow-hidden flex flex-col shadow-[0_24px_64px_rgba(0,0,0,0.65)] pv-sheet-in outline-none ${
                twistUnlocked
                  ? 'bg-gradient-to-b from-[#1e1024] to-[#100916] border-t sm:border border-rose-400/45'
                  : 'bg-gradient-to-b from-[#112c22] to-[#071711] border-t sm:border border-gold-400/45'
              }`}
            >
              {/* Mobile grab-handle indicator */}
              <div className="sm:hidden flex justify-center pt-2 pb-0.5 bg-black/25 shrink-0" aria-hidden="true">
                <div className="w-10 h-1 rounded-full bg-gold-300/30" />
              </div>

              {/* Sticky Modal Header */}
              <div className="sticky top-0 z-10 px-4 py-3 border-b border-white/10 flex items-center justify-between gap-2.5 bg-black/25 backdrop-blur-md shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    aria-hidden="true"
                    className="w-9 h-9 rounded-xl bg-white/[0.06] border border-gold-400/25 flex items-center justify-center text-lg leading-none shrink-0"
                  >
                    {modalMeta[activeModal].emoji}
                  </span>
                  <div className="min-w-0">
                    <h2
                      id="home-modal-title"
                      className="font-serif text-[17px] font-extrabold text-gold-200 tracking-wide truncate"
                    >
                      {modalMeta[activeModal].title}
                    </h2>
                    <div className="text-[11px] text-[#bfd7cd] truncate mt-0.5">{modalMeta[activeModal].subtitle}</div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={closeModal}
                  aria-label="關閉視窗"
                  className="w-11 h-11 rounded-full bg-white/[0.07] hover:bg-white/[0.13] border border-white/15 flex items-center justify-center text-gold-200 shrink-0 active:scale-95 transition-transform"
                >
                  <X className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>

              {/* Scrollable Modal Body */}
              <div
                ref={modalBodyRef}
                className="overflow-y-auto overscroll-contain px-4 py-3.5 pb-5 space-y-3.5 flex-1"
              >
                {/* MODAL 1: 遊戲背景 (Collapsible Accordion) */}
                {activeModal === 'story' && !twistUnlocked && (
                  <div className="space-y-2.5">
                    <p className="text-[11px] text-[#bfd7cd] px-1">
                      點選以下項目展開閱讀
                    </p>

                    <StoryAccordionItem
                      isOpen={openStorySection === 'pre_summary'}
                      onToggle={() => toggleStorySection('pre_summary')}
                      title="⚡ 30 秒速覽"
                      badge="3 步重點"
                      badgeClassName="bg-gold-400/15 border border-gold-400/35 text-gold-200"
                      containerClassName={
                        openStorySection === 'pre_summary'
                          ? 'bg-gold-500/15 border border-gold-400/50'
                          : 'bg-gold-500/10 border border-gold-400/35'
                      }
                      bodyBorderClassName="border-gold-400/20"
                    >
                      <ol className="space-y-2 text-[13px] text-[#f1f8f4] leading-relaxed">
                        {[
                          '日間 40 分鐘探索 5 處據點解題賺「薑餅幣」、實體道具卡與自動入冊的電子線索（第 1 回合固定 5 人組隊，第 2 回合起 1–5 人自由組隊），並到龐萬倫 202「炎公雪具」選購道具。',
                          '黃昏（5 分鐘入住＋3 分鐘緩衝）趕往 5 間「煙囪屋」領籌暗拍安全床位，每屋僅 3 床（全場 15 床）；落選者享 3 分鐘逃生緩衝撤往主幹道。',
                          '入夜（10 分鐘追逐＋2 分鐘轉場）沿 1 號校巴主幹道避開「溫迪哥部隊」夜巡；被捕須高舉「押送中」證，並於下輪日間赴大學站 Inno 330 反省室報到服刑（解填字可減刑）。',
                        ].map((summary, idx) => (
                          <li key={idx} className="flex items-start gap-2.5">
                            <span className="w-5 h-5 rounded-full bg-gold-400/20 border border-gold-400/55 text-gold-200 font-mono text-[11px] font-extrabold flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                              {idx + 1}
                            </span>
                            <span>
                              <EditableText copyKey={`home__story_pre_summary_${idx + 1}`} fallback={summary} />
                            </span>
                          </li>
                        ))}
                      </ol>
                    </StoryAccordionItem>

                    <div className="flex items-center gap-2 pt-0.5 px-1">
                      <span className="text-[11px] font-mono font-bold tracking-[0.14em] text-gold-300/85 uppercase">
                        完整山村故事
                      </span>
                      <span className="flex-1 pv-gold-divider" aria-hidden="true" />
                    </div>

                    <StoryAccordionItem
                      isOpen={openStorySection === 'pre_ch1'}
                      onToggle={() => toggleStorySection('pre_ch1')}
                      title={<EditableText copyKey="home__story_pre_ch1_title" fallback="❄️ 序章・暴雪孤村與失去的記憶" />}
                      titleClassName="text-gold-300"
                      containerClassName={`${openStorySection === 'pre_ch1' ? cardClass : wellClass} border-l-2 border-l-gold-400`}
                    >
                      <p className="text-[13.5px] leading-[1.75] text-[#eef6f2]">
                        <EditableText
                          copyKey="home__story_pre_ch1_body"
                          fallback="刺骨寒風拍打著結霜的木窗，你與眾人一覺醒來全數失憶，發現自己被困於大雪封山、與世隔絕的「極地山村」。腦海一片空白，無人記得自己為何流落此地，只知道眼前白茫茫的山嶺與殘舊木屋之間，暗藏著令人不安的異象……"
                        />
                      </p>
                    </StoryAccordionItem>

                    <StoryAccordionItem
                      isOpen={openStorySection === 'pre_ch2'}
                      onToggle={() => toggleStorySection('pre_ch2')}
                      title={<EditableText copyKey="home__story_pre_ch2_title" fallback="🦌 陰影・血腥老翁與溫迪哥夜巡" />}
                      titleClassName="text-rose-300"
                      chevronClassName="text-rose-300"
                      containerClassName={`${openStorySection === 'pre_ch2' ? cardClass : wellClass} border-l-2 border-l-rose-400`}
                    >
                      <p className="text-[13.5px] leading-[1.75] text-[#f6e8eb]">
                        <EditableText
                          copyKey="home__story_pre_ch2_body"
                          fallback="山村傳說這片極寒之地由冷酷無情的「血腥老翁」暗中統治。每逢入夜、四條山道大雪封山，長有發光鹿角的恐怖「溫迪哥部隊」便會傾巢而出，沿主幹道分段巡邏捕獵！凡流落街頭被捕之人須全程高舉「押送中」標示證，並於下一輪日間尚餘足夠刑期前赴大學站 Inno 330「反省室（監獄）」報到（保底 10 分鐘＋$5，破解縱橫填字可即減 10 分鐘刑期）。"
                        />
                      </p>
                    </StoryAccordionItem>

                    <StoryAccordionItem
                      isOpen={openStorySection === 'pre_ch3'}
                      onToggle={() => toggleStorySection('pre_ch3')}
                      title={<EditableText copyKey="home__story_pre_ch3_title" fallback="🔥 生路・日間解謎與煙囪屋求生" />}
                      titleClassName="text-gold-300"
                      containerClassName={`${openStorySection === 'pre_ch3' ? cardClass : wellClass} border-l-2 border-l-amber-400`}
                    >
                      <p className="text-[13.5px] leading-[1.75] text-[#eef6f2]">
                        <EditableText
                          copyKey="home__story_pre_ch3_body"
                          fallback="白晝 40 分鐘是探索與求生的唯一時段（第 1 回合固定 5 人同行，第 2 回合起可 1–5 人自由拆夥結盟）：走訪五處據點限時 5 分鐘解題（每點每輪限訪 1 次），賺取「薑餅幣」、實體道具卡與自動保存的網上電子線索，並前往龐萬倫 202「炎公雪具」（公開貨架 7 件）添置道具。每逢黃昏，五處據點同步化身為「煙囪屋」，每屋僅設 3 個床位（全場共 15 床）——首 5 分鐘領籌暗拍留宿，落選者須把握 3 分鐘逃生緩衝撤入主幹道熬過寒夜！"
                        />
                      </p>
                    </StoryAccordionItem>

                    <StoryAccordionItem
                      isOpen={openStorySection === 'pre_ch4'}
                      onToggle={() => toggleStorySection('pre_ch4')}
                      title={<EditableText copyKey="home__story_pre_ch4_title" fallback="🧭 懸念・拼湊記憶，找出逃離之路" />}
                      titleClassName="text-emerald-300"
                      chevronClassName="text-emerald-300"
                      containerClassName={`${openStorySection === 'pre_ch4' ? cardClass : wellClass} border-l-2 border-l-emerald-400`}
                    >
                      <p className="text-[13.5px] leading-[1.75] text-[#e7f5ee]">
                        <EditableText
                          copyKey="home__story_pre_ch4_body"
                          fallback="散落在山村各處的電子線索、神秘暗語與零碎傳聞，正悄悄勾勒出一個被掩蓋已久的秘密。活過寒夜、善用每一次合作與交易，逐步尋回失去的記憶，找出逃離極地山村的方法！"
                        />
                      </p>
                    </StoryAccordionItem>
                  </div>
                )}

                {activeModal === 'story' && twistUnlocked && (
                  <div className="space-y-2.5">
                    <p className="text-[11px] text-[#d3c1cf] px-1">
                      點選以下項目展開閱讀
                    </p>

                    <StoryAccordionItem
                      isOpen={openStorySection === 'post_summary'}
                      onToggle={() => toggleStorySection('post_summary')}
                      title="⚡ 30 秒速覽"
                      badge="3 步重點"
                      badgeClassName="bg-gold-400/15 border border-gold-400/35 text-gold-200"
                      containerClassName={
                        openStorySection === 'post_summary'
                          ? 'bg-gold-500/15 border border-gold-400/50'
                          : 'bg-gold-500/10 border border-gold-400/35'
                      }
                      bodyBorderClassName="border-gold-400/20"
                    >
                      <ol className="space-y-2 text-[13px] text-[#f7eef5] leading-relaxed">
                        {[
                          '記憶迷霧散去！這裡實為聖誕老人設立的「極地感化村」——立即刮開身份卡，確認自己屬於紅隊「壞小孩」或藍隊「乖孩子」（紅藍比例約 2:1）。',
                          '5 處據點翻轉為「封印魔法陣」（0 分中立起步，範圍 −10 至 +10），採組隊申報＋「混藍全劫」投幣拔河（單次上限 3 格）；戰況每 10 分鐘自動於網頁更新。',
                          '每推動 1 格即獲 2 張金色榮譽貼紙（每張 +1 分）；第 4 回合不設黃昏與夜間，終局佔領 3 個或以上據點一方奪得團隊勝利——而暗藏山村各處的秘密線索，或許還指向意想不到的逆轉與退路……',
                        ].map((summary, idx) => (
                          <li key={idx} className="flex items-start gap-2.5">
                            <span className="w-5 h-5 rounded-full bg-gold-400/20 border border-gold-400/55 text-gold-200 font-mono text-[11px] font-extrabold flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                              {idx + 1}
                            </span>
                            <span>
                              <EditableText copyKey={`home__story_post_summary_${idx + 1}`} fallback={summary} />
                            </span>
                          </li>
                        ))}
                      </ol>
                    </StoryAccordionItem>

                    <div className="flex items-center gap-2 pt-0.5 px-1">
                      <span className="text-[11px] font-mono font-bold tracking-[0.14em] text-gold-300/85 uppercase">
                        完整真相揭曉
                      </span>
                      <span className="flex-1 pv-gold-divider" aria-hidden="true" />
                    </div>

                    <StoryAccordionItem
                      isOpen={openStorySection === 'post_ch1'}
                      onToggle={() => toggleStorySection('post_ch1')}
                      title={<EditableText copyKey="home__story_post_ch1_title" fallback="🎄 真相揭曉・極地感化村與現實污染" />}
                      titleClassName="text-gold-300"
                      containerClassName={`${openStorySection === 'post_ch1' ? cardClass : wellClass} border-l-2 border-l-gold-400`}
                    >
                      <p className="text-[13.5px] leading-[1.75] text-[#f5edf3]">
                        <EditableText
                          copyKey="home__story_post_ch1_body"
                          fallback="記憶迷霧徹底散去！「極地山村」從來不是「血腥老翁」的牢籠，而是慈悲的聖誕老人親手設立的「極地感化村」，專門收容史上最頑劣的「壞小孩」（聖誕惡魔爪牙）。上個聖誕，聖誕老人擊敗突襲村落的聖誕惡魔「坎卜斯」並將其封印於大冰湖底，卻因此重傷力衰。"
                        />
                      </p>
                    </StoryAccordionItem>

                    <StoryAccordionItem
                      isOpen={openStorySection === 'post_ch2'}
                      onToggle={() => toggleStorySection('post_ch2')}
                      title={<EditableText copyKey="home__story_post_ch2_title" fallback="🦌 封印鬆動・神聖馴鹿巡邏隊" />}
                      titleClassName="text-rose-300"
                      chevronClassName="text-rose-300"
                      containerClassName={`${openStorySection === 'post_ch2' ? cardClass : wellClass} border-l-2 border-l-rose-400`}
                    >
                      <p className="text-[13.5px] leading-[1.75] text-[#f5edf3]">
                        <EditableText
                          copyKey="home__story_post_ch2_body"
                          fallback="今年惡魔勢力暗中偷襲令湖底封印鬆動，湧出的魔力造成「現實污染」，使溫馨山村在眾人眼中扭曲成血腥孤村——聖誕老人被誤認為「血腥老翁」，忠心守護山村的「神聖馴鹿巡邏隊」則被誤認為「溫迪哥部隊」。忘憂魔法與現實污染對撞的迷霧如今散去，眾人終於記起真正本心，正式分裂為兩大陣營："
                        />
                      </p>
                    </StoryAccordionItem>

                    <StoryAccordionItem
                      isOpen={openStorySection === 'post_factions'}
                      onToggle={() => toggleStorySection('post_factions')}
                      title="⚔️ 兩大陣營對決（紅隊 vs 藍隊）"
                      titleClassName="text-gold-200"
                      badge="紅藍 2:1"
                      badgeClassName="bg-white/[0.06] border border-white/10 text-[#e6d8e2]"
                      containerClassName={`${openStorySection === 'post_factions' ? cardClass : wellClass} border-l-2 border-l-sky-400`}
                    >
                      <div className="grid grid-cols-2 gap-2.5">
                        <div className="rounded-2xl bg-crimson-900/80 border border-rose-400/55 p-3.5 space-y-1.5">
                          <div className="font-serif text-[13px] font-extrabold text-rose-200">
                            <EditableText copyKey="home__faction_red_title" fallback="🔴 紅隊「壞小孩」" />
                          </div>
                          <div className="inline-block px-2 py-0.5 rounded-full bg-black/30 border border-rose-400/35 text-[11px] font-mono font-bold text-gold-200 tabular-nums">
                            <EditableText copyKey="home__faction_red_count" fallback="多數陣營（比例 2:1）" />
                          </div>
                          <p className="text-xs text-rose-100/95 leading-relaxed">
                            <EditableText
                              copyKey="home__faction_red_body"
                              fallback="本性難移！協力拉低據點封印結界（−），終局佔領 3 個或以上據點（< 0）衝破感化村枷鎖；同時留意散落各處的隱秘線索，為自己謀求脫身之計！"
                            />
                          </p>
                        </div>
                        <div className="rounded-2xl bg-navy-900/85 border border-sky-400/55 p-3.5 space-y-1.5">
                          <div className="font-serif text-[13px] font-extrabold text-sky-200">
                            <EditableText copyKey="home__faction_blue_title" fallback="🔵 藍隊「乖孩子」" />
                          </div>
                          <div className="inline-block px-2 py-0.5 rounded-full bg-black/30 border border-sky-400/35 text-[11px] font-mono font-bold text-gold-200 tabular-nums">
                            <EditableText copyKey="home__faction_blue_count" fallback="少數陣營（比例 1:2）" />
                          </div>
                          <p className="text-xs text-sky-100/95 leading-relaxed">
                            <EditableText
                              copyKey="home__faction_blue_body"
                              fallback="真心悔改覺醒！善用單人投幣與「混藍全劫」機制加固封印（＋），終局守住 3 個或以上據點（> 0）即奪得團隊與個人勝利！"
                            />
                          </p>
                        </div>
                      </div>
                    </StoryAccordionItem>

                    <StoryAccordionItem
                      isOpen={openStorySection === 'post_rules'}
                      onToggle={() => toggleStorySection('post_rules')}
                      title="⚖️ 下半場新規速覽"
                      titleClassName="text-gold-300"
                      badge="投幣拔河"
                      badgeClassName="bg-white/[0.06] border border-white/10 text-[#e6d8e2]"
                      containerClassName={`${openStorySection === 'post_rules' ? cardClass : wellClass} border-l-2 border-l-gold-400`}
                    >
                      <div className="space-y-2.5">
                        <p className="text-[13px] text-[#eadde7] leading-relaxed">
                          <EditableText
                            copyKey="home__story_post_rules_body"
                            fallback="5 處據點翻轉為「封印魔法陣」（0 分中立起步，範圍 −10 至 +10），採組隊申報＋「混藍全劫」投幣拔河（3–5 人每 2 幣推 1 格、1–2 人每 3 幣推 1 格、藍隊單人每 2 幣推 1 格；只要隊伍含藍隊即全轉為藍方 +1 格，單次上限 3 格）。每推動 1 格獲發 2 張金色榮譽貼紙（每張 +1 分），戰況每 10 分鐘整點於網頁刷新；第 4 回合不設黃昏與夜間，展開終局總決戰！"
                          />
                        </p>
                        <button
                          type="button"
                          onClick={() => openModal('rules')}
                          className="w-full min-h-[44px] py-2.5 px-3 rounded-xl pv-btn-ghost font-extrabold text-xs flex items-center justify-center gap-1.5"
                        >
                          🎒 查看據點投幣效率表與下半場規則
                        </button>
                      </div>
                    </StoryAccordionItem>
                  </div>
                )}

                {/* MODAL 3: 山村輿圖 (Full CUHK 5 Checkpoints + Special Locations + Shortcuts/Bus Ban) */}
                {activeModal === 'map' && (
                  <div className="space-y-4">
                    {/* Group A: 本部上層據點 */}
                    <section className="space-y-2">
                      <div className="flex items-center justify-between gap-2 px-0.5">
                        <h3 className="font-serif text-[13.5px] font-extrabold text-gold-200">
                          ⛰️ 本部上層據點
                        </h3>
                        <span className="px-2 py-0.5 rounded-full bg-gold-400/15 border border-gold-400/40 text-[10px] font-mono font-bold text-gold-200 tabular-nums shrink-0">
                          CP 01–02
                        </span>
                      </div>
                      <div className="space-y-1.5">
                        {checkpointsCopy.filter((cp) => cp.id <= 2).map((cp) => (
                          <div
                            key={cp.id}
                            className={`rounded-xl ${wellClass} border-l-2 border-l-gold-400 px-3 py-2.5 flex items-center gap-3`}
                          >
                            <span className="w-8 h-8 rounded-lg bg-gold-400/20 border border-gold-400/45 text-gold-200 font-mono text-xs font-extrabold flex items-center justify-center shrink-0 tabular-nums">
                              0{cp.id}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="font-extrabold text-[#f5f3ea] text-[13px] leading-snug">
                                <EditableText copyKey={`lore__cp_${cp.id}_name`} fallback={cp.name} />
                              </div>
                              <div className="text-xs text-[#c5dcd2] mt-0.5 leading-snug">
                                <EditableText copyKey={`lore__cp_${cp.id}_location`} fallback={cp.location} />
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </section>

                    {/* Group B: 山村中下層據點 */}
                    <section className="space-y-2">
                      <div className="flex items-center justify-between gap-2 px-0.5">
                        <h3 className="font-serif text-[13.5px] font-extrabold text-[#e8f4ee]">
                          📍 山村中下層據點
                        </h3>
                        <span className="px-2 py-0.5 rounded-full bg-white/[0.06] border border-white/15 text-[10px] font-mono font-bold text-[#cfe3da] tabular-nums shrink-0">
                          CP 03–05
                        </span>
                      </div>
                      <div className="space-y-1.5">
                        {checkpointsCopy.filter((cp) => cp.id >= 3).map((cp) => (
                          <div
                            key={cp.id}
                            className={`rounded-xl ${wellClass} px-3 py-2.5 flex items-center gap-3`}
                          >
                            <span className="w-8 h-8 rounded-lg bg-white/[0.06] border border-white/15 text-gold-200 font-mono text-xs font-extrabold flex items-center justify-center shrink-0 tabular-nums">
                              0{cp.id}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="font-extrabold text-[#f5f3ea] text-[13px] leading-snug">
                                <EditableText copyKey={`lore__cp_${cp.id}_name`} fallback={cp.name} />
                              </div>
                              <div className="text-xs text-[#c5dcd2] mt-0.5 leading-snug">
                                <EditableText copyKey={`lore__cp_${cp.id}_location`} fallback={cp.location} />
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </section>

                    {/* Special Facilities */}
                    <section className="space-y-2">
                      <h3 className="font-serif text-[13.5px] font-extrabold text-gold-300 px-0.5">
                        🏛️ 特殊地標
                      </h3>
                      <div className="space-y-2">
                        <div className={`rounded-xl ${wellClass} border-l-2 border-l-gold-400 p-3.5 space-y-1.5`}>
                          <div className="flex items-center justify-between gap-2">
                            <div className="text-[13px] font-extrabold text-gold-200 leading-snug">
                              <EditableText
                                copyKey="home__map_shop_title"
                                fallback="🛍️ 商店「炎公雪具」・龐萬倫學生中心 202 室"
                              />
                            </div>
                            <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-[10px] font-extrabold text-emerald-200 shrink-0">
                              日間營業
                            </span>
                          </div>
                          <p className="text-xs text-[#d6e8e0] leading-relaxed">
                            <EditableText
                              copyKey="home__map_shop_desc"
                              fallback="位於崇基湖畔；僅於日間營業，黃昏一到即封館。發售紅、綠、紫三色高階禮物袋（每袋 6 幣）。"
                            />
                          </p>
                        </div>

                        <div className={`rounded-xl ${wellClass} border-l-2 border-l-rose-400 p-3.5 space-y-1.5`}>
                          <div className="flex items-center justify-between gap-2">
                            <div className="text-[13px] font-extrabold text-gold-200 leading-snug">
                              {twistUnlocked
                                ? '🚨 反省室 ／ 🛷 極地雪橇終點・大學站 Inno 330'
                                : '🚨 監獄反省室・大學站廣場至 Inno 330'}
                            </div>
                            <span className="px-2 py-0.5 rounded-full bg-rose-500/20 border border-rose-400/40 text-[10px] font-extrabold text-rose-200 shrink-0">
                              {twistUnlocked ? '越獄／雪橇' : '15分鐘越獄'}
                            </span>
                          </div>
                          <p className="text-xs text-[#d6e8e0] leading-relaxed">
                            {twistUnlocked ? (
                              <EditableText
                                copyKey="home__map_jail_desc_post"
                                fallback="夜晚被捕將押送至此，下輪日間開局首 15 分鐘開放越獄；第 4 回合終局決戰於此驗票登乘極地雪橇！"
                              />
                            ) : (
                              <EditableText
                                copyKey="home__map_jail_desc_pre"
                                fallback="夜晚流落街頭被捕者將被押送至此看管；下輪日間開局首 15 分鐘為越獄空窗期，可解題自救或待同伴營救。"
                              />
                            )}
                          </p>
                        </div>
                      </div>
                    </section>

                    {/* Color-Coded Official Shortcuts & Traffic Rules */}
                    <section className="space-y-2">
                      <h3 className="font-serif text-[13.5px] font-extrabold text-gold-300 px-0.5">
                        🧭 官方捷徑與交通禁令
                      </h3>
                      <div className="grid grid-cols-1 gap-2 text-xs">
                        <div className="rounded-xl bg-emerald-950/55 border border-emerald-500/35 border-l-2 border-l-emerald-400 px-3.5 py-3 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-400/20 border border-emerald-400/40 text-[10.5px] font-extrabold text-emerald-200">
                              <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                              綠：日間捷徑
                            </span>
                            <span className="font-extrabold text-emerald-100">🌲 日間開放・入夜封鎖</span>
                          </div>
                          <p className="text-xs text-emerald-100/90 leading-relaxed">
                            <EditableText
                              copyKey="home__map_green_desc"
                              fallback="小橋流水、善衡／范克廉電梯與指定連接階梯僅供日間使用，黃昏暗拍後全面禁止通行。"
                            />
                          </p>
                        </div>

                        <div className={`rounded-xl ${wellClass} border-l-2 border-l-gold-400 px-3.5 py-3 space-y-1`}>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-gold-400/20 border border-gold-400/40 text-[10.5px] font-extrabold text-gold-200">
                              <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-gold-400" />
                              金：1 號主幹道
                            </span>
                            <span className="font-extrabold text-gold-200">🛣️ 日夜全天候開放</span>
                          </div>
                          <p className="text-xs text-[#d6e8e0] leading-relaxed">
                            <EditableText
                              copyKey="home__map_gold_desc"
                              fallback="全場日夜皆可合法步行通行；夜晚躲避追捕時請留意路面安全。"
                            />
                          </p>
                        </div>

                        <div className="rounded-xl bg-rose-950/60 border border-rose-500/40 border-l-2 border-l-rose-400 px-3.5 py-3 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-400/20 border border-rose-400/40 text-[10.5px] font-extrabold text-rose-200">
                              <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-rose-400" />
                              紅：嚴禁校巴與違規躲藏
                            </span>
                            <span className="font-extrabold text-rose-100">🚌 全場禁令</span>
                          </div>
                          <p className="text-xs text-rose-100/90 leading-relaxed">
                            <EditableText
                              copyKey="home__map_red_desc"
                              fallback="活動全程嚴禁乘搭中大校巴或任何交通工具；夜晚嚴禁躲進洗手間或未開放建築物內。"
                            />
                          </p>
                        </div>
                      </div>
                    </section>
                  </div>
                )}

                {/* MODAL 4: 規則速查 (Always-Visible Top 3x2 Stat Grid + Phase-Aware Single-Open Accordion) */}
                {activeModal === 'rules' && (
                  <div className="space-y-3.5">
                    {/* Layer 1: Always-visible 3x2 Icon Stat Tiles (safety & core numbers) */}
                    <div className="grid grid-cols-3 gap-2">
                      {RULES_STAT_TILES.map((t) => (
                        <div
                          key={t.title}
                          className={`rounded-xl ${wellClass} p-2.5 text-center space-y-1`}
                        >
                          <div className="text-lg leading-none" aria-hidden="true">
                            {t.icon}
                          </div>
                          <div className="text-xs font-extrabold text-gold-200 leading-tight tabular-nums">
                            {t.title}
                          </div>
                          <div className="text-[11px] text-[#cfe3da] leading-tight">{t.sub}</div>
                        </div>
                      ))}
                    </div>

                    {/* Layer 2: Single-Open Phase-Aware Accordion */}
                    <div className="space-y-2">
                      {twistUnlocked && (
                        <>
                          {/* control: ⚖️ 暗箱佔點效率表 */}
                          <div
                            className={`rounded-2xl overflow-hidden transition-colors ${
                              openRuleSection === 'control' ? cardClass : wellClass
                            }`}
                          >
                            <button
                              type="button"
                              aria-expanded={openRuleSection === 'control'}
                              onClick={() => toggleRuleSection('control')}
                              className="w-full min-h-[48px] px-3.5 py-2.5 flex items-center justify-between gap-2 text-left active:bg-white/5"
                            >
                              <span className="font-serif text-[13.5px] font-extrabold text-gold-200">
                                ⚖️ 暗箱佔點效率表
                              </span>
                              <span className="inline-flex items-center gap-1.5 shrink-0">
                                <span className="px-2 py-0.5 rounded-full bg-white/[0.06] border border-white/10 text-[11px] text-[#dfceda] font-mono tabular-nums">
                                  初值 0
                                </span>
                                <ChevronDown
                                  aria-hidden="true"
                                  className={`w-4 h-4 text-gold-300 transition-transform ${
                                    openRuleSection === 'control' ? 'rotate-180' : ''
                                  }`}
                                />
                              </span>
                            </button>
                            {openRuleSection === 'control' && (
                              <div className="px-3.5 pb-3.5 pt-2.5 border-t border-white/10 space-y-2">
                                <div className="text-xs font-semibold text-[#e2d4df] font-mono tabular-nums">
                                  各據點初值 0｜結界範圍 −{CHECKPOINT_MAX_BARRIER} 至 +{CHECKPOINT_MAX_BARRIER}
                                </div>
                                {controlTableRows.map((row, idx) => {
                                  const effectColorClass = row.effect.startsWith('-')
                                    ? 'text-rose-300'
                                    : row.effect.includes('+3')
                                      ? 'text-gold-300'
                                      : 'text-sky-300';
                                  return (
                                    <div
                                      key={row.role}
                                      className="rounded-xl pv-twist-well px-3 py-2.5 space-y-1 text-xs"
                                    >
                                      <div className="flex items-center justify-between gap-2">
                                        <span className="font-extrabold text-gold-200">
                                          <EditableText copyKey={`lore__ctrl_${idx}_role`} fallback={row.role} />
                                        </span>
                                        <span className={`font-mono font-extrabold tabular-nums shrink-0 ${effectColorClass}`}>
                                          <EditableText copyKey={`lore__ctrl_${idx}_effect`} fallback={row.effect} />
                                        </span>
                                      </div>
                                      <div className="text-xs text-[#f0e4ed] font-medium">
                                        代價：<EditableText copyKey={`lore__ctrl_${idx}_cost`} fallback={row.cost} />
                                      </div>
                                      <div className="text-[11px] text-[#d3c1cf] leading-relaxed">
                                        <EditableText copyKey={`lore__ctrl_${idx}_note`} fallback={row.note} />
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>

                          {/* sled: 🛷 Round 4 雪橇座位 */}
                          <div
                            className={`rounded-2xl overflow-hidden transition-colors ${
                              openRuleSection === 'sled' ? cardClass : wellClass
                            }`}
                          >
                            <button
                              type="button"
                              aria-expanded={openRuleSection === 'sled'}
                              onClick={() => toggleRuleSection('sled')}
                              className="w-full min-h-[48px] px-3.5 py-2.5 flex items-center justify-between gap-2 text-left active:bg-white/5"
                            >
                              <span className="font-serif text-[13.5px] font-extrabold text-gold-200">
                                🛷 Round 4 雪橇座位
                              </span>
                              <span className="inline-flex items-center gap-1.5 shrink-0">
                                <span className="px-2 py-0.5 rounded-full bg-white/[0.06] border border-white/10 text-[11px] text-[#e6d8e2] font-mono tabular-nums">
                                  2 部件／補 8 幣
                                </span>
                                <ChevronDown
                                  aria-hidden="true"
                                  className={`w-4 h-4 text-gold-300 transition-transform ${
                                    openRuleSection === 'sled' ? 'rotate-180' : ''
                                  }`}
                                />
                              </span>
                            </button>
                            {openRuleSection === 'sled' && (
                              <div className="px-3.5 pb-3.5 pt-2.5 border-t border-white/10 space-y-2.5">
                                <div className="text-[13px] text-[#f0e4ed] leading-relaxed">
                                  驗票需 2 件雪橇部件（每缺 1 件補繳 8 枚薑餅幣）：
                                </div>
                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center font-mono text-xs tabular-nums">
                                  <div className="rounded-xl pv-twist-well py-2 px-2">
                                    <div className="text-[11px] text-[#d3c1cf]">紅佔 0 點</div>
                                    <div className="font-extrabold text-gold-300 text-sm mt-0.5">3 席</div>
                                  </div>
                                  <div className="rounded-xl pv-twist-well py-2 px-2">
                                    <div className="text-[11px] text-[#d3c1cf]">紅佔 1 點</div>
                                    <div className="font-extrabold text-gold-300 text-sm mt-0.5">8 席</div>
                                  </div>
                                  <div className="rounded-xl pv-twist-well py-2 px-2">
                                    <div className="text-[11px] text-[#d3c1cf]">紅佔 2 點</div>
                                    <div className="font-extrabold text-gold-300 text-sm mt-0.5">14 席</div>
                                  </div>
                                  <div className="rounded-xl bg-crimson-800/80 py-2 px-2 border border-rose-400/50">
                                    <div className="text-[11px] text-rose-100">紅佔 ≥3 點</div>
                                    <div className="font-extrabold text-white text-sm mt-0.5">無限席</div>
                                  </div>
                                </div>
                              </div>
                            )}
                          </div>
                        </>
                      )}

                      {/* shop: 🛍️ 商店「炎公雪具」 */}
                      <div
                        className={`rounded-2xl overflow-hidden transition-colors ${
                          openRuleSection === 'shop' ? cardClass : wellClass
                        }`}
                      >
                        <button
                          type="button"
                          aria-expanded={openRuleSection === 'shop'}
                          onClick={() => toggleRuleSection('shop')}
                          className="w-full min-h-[48px] px-3.5 py-2.5 flex items-center justify-between gap-2 text-left active:bg-white/5"
                        >
                          <span className="font-serif text-[13.5px] font-extrabold text-gold-200">
                            🛍️ 商店「炎公雪具」
                          </span>
                          <span className="inline-flex items-center gap-1.5 shrink-0">
                            <span className="px-2 py-0.5 rounded-full bg-gold-400/15 border border-gold-400/35 font-mono text-[11px] text-gold-200 tabular-nums">
                              6 幣／袋
                            </span>
                            <ChevronDown
                              aria-hidden="true"
                              className={`w-4 h-4 text-gold-300 transition-transform ${
                                openRuleSection === 'shop' ? 'rotate-180' : ''
                              }`}
                            />
                          </span>
                        </button>
                        {openRuleSection === 'shop' && (
                          <div className="px-3.5 pb-3.5 pt-2.5 border-t border-white/10 space-y-2.5">
                            <p className="text-[13px] text-[#e5f2ec] leading-relaxed">
                              龐萬倫 202 室・僅於日間營業、黃昏準時封館。高階禮物卡不佔手牌上限：
                            </p>
                            <div className="grid grid-cols-3 gap-1.5 text-center">
                              <div className="rounded-xl bg-rose-950/60 border border-rose-500/40 py-2.5 px-1 text-rose-200 flex flex-col items-center justify-center gap-0.5 leading-tight">
                                <span className="text-xs font-extrabold">🔴 紅袋</span>
                                <span className="text-[11px] font-semibold text-rose-100/95">進攻干擾</span>
                              </div>
                              <div className="rounded-xl bg-emerald-950/60 border border-emerald-500/40 py-2.5 px-1 text-emerald-200 flex flex-col items-center justify-center gap-0.5 leading-tight">
                                <span className="text-xs font-extrabold">🟢 綠袋</span>
                                <span className="text-[11px] font-semibold text-emerald-100/95">防禦保命</span>
                              </div>
                              <div className="rounded-xl bg-purple-950/60 border border-purple-400/40 py-2.5 px-1 text-purple-200 flex flex-col items-center justify-center gap-0.5 leading-tight">
                                <span className="text-xs font-extrabold">🟣 紫袋</span>
                                <span className="text-[11px] font-semibold text-purple-100/95">情報特殊</span>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>

                      {/* dusk: 🏠 煙囪屋暗拍 */}
                      <div
                        className={`rounded-2xl overflow-hidden transition-colors ${
                          openRuleSection === 'dusk' ? cardClass : wellClass
                        }`}
                      >
                        <button
                          type="button"
                          aria-expanded={openRuleSection === 'dusk'}
                          onClick={() => toggleRuleSection('dusk')}
                          className="w-full min-h-[48px] px-3.5 py-2.5 flex items-center justify-between gap-2 text-left active:bg-white/5"
                        >
                          <span className="font-serif text-[13.5px] font-extrabold text-gold-200">
                            🏠 煙囪屋暗拍
                          </span>
                          <span className="inline-flex items-center gap-1.5 shrink-0">
                            <span className="px-2 py-0.5 rounded-full bg-white/[0.06] border border-white/10 text-[11px] text-[#cfe3da] font-mono tabular-nums">
                              5 分＋3 分緩衝
                            </span>
                            <ChevronDown
                              aria-hidden="true"
                              className={`w-4 h-4 text-gold-300 transition-transform ${
                                openRuleSection === 'dusk' ? 'rotate-180' : ''
                              }`}
                            />
                          </span>
                        </button>
                        {openRuleSection === 'dusk' && (
                          <div className="px-3.5 pb-3.5 pt-2.5 border-t border-white/10">
                            <ul className="text-[13px] text-[#e5f2ec] leading-relaxed space-y-1.5 list-disc pl-4">
                              <li>全村 5 間煙囪屋、每屋固定 3 個安全床位（共 15 床位），第 5 分鐘準時截龍開標。</li>
                              <li>同步握幣亮牌暗拍，價高者得；若同價則比較排隊籌號先後（小號優先）。</li>
                              <li>落選者擁有 3 分鐘逃生緩衝期，須迅速散入 1 號主幹道躲避。</li>
                            </ul>
                          </div>
                        )}
                      </div>

                      {/* night: 🦌 夜間追捕與監獄越獄 */}
                      <div
                        className={`rounded-2xl overflow-hidden transition-colors border-l-2 border-l-rose-400 ${
                          openRuleSection === 'night'
                            ? 'bg-rose-950/60 border border-rose-500/45'
                            : 'bg-rose-950/40 border border-rose-500/35'
                        }`}
                      >
                        <button
                          type="button"
                          aria-expanded={openRuleSection === 'night'}
                          onClick={() => toggleRuleSection('night')}
                          className="w-full min-h-[48px] px-3.5 py-2.5 flex items-center justify-between gap-2 text-left active:bg-white/5"
                        >
                          <span className="font-serif text-[13.5px] font-extrabold text-rose-200">
                            🦌 夜間追捕與監獄越獄
                          </span>
                          <span className="inline-flex items-center gap-1.5 shrink-0">
                            <span className="px-2 py-0.5 rounded-full bg-rose-400/15 border border-rose-400/35 text-[11px] text-rose-200">
                              拍照＋叫名
                            </span>
                            <ChevronDown
                              aria-hidden="true"
                              className={`w-4 h-4 text-rose-300 transition-transform ${
                                openRuleSection === 'night' ? 'rotate-180' : ''
                              }`}
                            />
                          </span>
                        </button>
                        {openRuleSection === 'night' && (
                          <div className="px-3.5 pb-3.5 pt-2.5 border-t border-rose-500/25">
                            <ul className="text-[13px] text-[#f6e6ea] leading-relaxed space-y-1.5 list-disc pl-4">
                              <li>夜晚巡邏 10 分鐘：以 1x 焦距閃光燈「拍照＋叫名」即算捕獲，不可奔跑推撞。</li>
                              <li>被捕者須立即步行前往大學站 Inno 330 反省室報到。</li>
                              <li>下輪日間開局首 15 分鐘為越獄空窗期，可於反省室解題自救或等待同伴前來營救！</li>
                            </ul>
                          </div>
                        )}
                      </div>

                      {/* team: 👥 組隊與紅黑字規則 */}
                      <div
                        className={`rounded-2xl overflow-hidden transition-colors ${
                          openRuleSection === 'team' ? cardClass : wellClass
                        }`}
                      >
                        <button
                          type="button"
                          aria-expanded={openRuleSection === 'team'}
                          onClick={() => toggleRuleSection('team')}
                          className="w-full min-h-[48px] px-3.5 py-2.5 flex items-center justify-between gap-2 text-left active:bg-white/5"
                        >
                          <span className="font-serif text-[13.5px] font-extrabold text-gold-200">
                            👥 組隊與紅黑字規則
                          </span>
                          <span className="inline-flex items-center gap-1.5 shrink-0">
                            <span className="px-2 py-0.5 rounded-full bg-white/[0.06] border border-white/10 text-[11px] text-[#cfe3da]">
                              第 2 回合起自由
                            </span>
                            <ChevronDown
                              aria-hidden="true"
                              className={`w-4 h-4 text-gold-300 transition-transform ${
                                openRuleSection === 'team' ? 'rotate-180' : ''
                              }`}
                            />
                          </span>
                        </button>
                        {openRuleSection === 'team' && (
                          <div className="px-3.5 pb-3.5 pt-2.5 border-t border-white/10">
                            <p className="text-[13px] text-[#e5f2ec] leading-relaxed">
                              <EditableText
                                copyKey="home__rules_team_body"
                                fallback="第 1 回合固定 5 人一隊探索；第 2 回合起全面開放自由組隊、拆夥與私下交易薑餅幣／道具。凡道具卡上印有「紅字指令」者均具強制約束力，黑字敘述則可依現場協議運用。"
                              />
                            </p>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Sticky One-Thumb Bottom Close Footer */}
              <div className="shrink-0 border-t border-white/10 bg-black/30 backdrop-blur-md px-4 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
                <button
                  type="button"
                  onClick={closeModal}
                  className="min-h-[46px] w-full rounded-xl pv-btn-ghost text-sm font-extrabold"
                >
                  關閉
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
};
