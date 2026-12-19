import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  getPlayerNowGuide,
  type PhaseKind,
  type PlayerFactionView,
  type PlayerNightStatus,
  type RoundId,
} from '../data/handbook';
import { audioFX } from '../lib/audio';
import { computeRemainingSec, type LiveClockState } from '../lib/gameClock';
import { CHECKPOINT_MAX_BARRIER } from '../lib/scoring';
import { formatMMSS } from '../lib/storage';
import type { LiveConnectionStatus } from '../lib/liveSync';
import { ChristmasGarlandDivider } from '../components/ChristmasAtmosphere';
import { useSiteCopy } from '../context/SiteCopyContext';
import { EditableText } from '../components/EditableText';
import {
  OFFICIAL_BLUE_COUNT,
  OFFICIAL_PLAYER_COUNT,
  OFFICIAL_RED_COUNT,
} from '../lib/playerConfig';
import {
  resolveAsymmetricControlTable,
  resolveCheckpoints,
  resolveTimelineSteps,
} from '../lib/siteCopy';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Backpack,
  BookOpen,
  ChevronDown,
  ChevronRight,
  Compass,
  MapPin,
  QrCode,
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

type HomeModalId = 'story' | 'now' | 'map' | 'rules' | null;
type RulesAccordionId = 'control' | 'sled' | 'shop' | 'dusk' | 'night' | 'team';

const PREVIEW_STORAGE_KEY = 'polar_player_preview_v1';

const VALID_ROUNDS: RoundId[] = ['r1', 'r2', 'twist', 'r3', 'r4'];
const VALID_PHASES: PhaseKind[] = ['day', 'dusk1', 'dusk2', 'night', 'twist', 'final1', 'final2'];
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
    const parsed = JSON.parse(raw) as Partial<StoredPreviewState>;
    const round: RoundId =
      parsed.selectedRound && VALID_ROUNDS.includes(parsed.selectedRound) ? parsed.selectedRound : 'r1';
    const phase: PhaseKind =
      parsed.selectedPhase && VALID_PHASES.includes(parsed.selectedPhase) ? parsed.selectedPhase : 'day';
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
  if (selectedPhase === 'dusk1' || selectedPhase === 'dusk2') return 'dusk';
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

const STANDARD_PHASES: { kind: PhaseKind; label: string; emoji: string }[] = [
  { kind: 'day', label: '日間', emoji: '☀️' },
  { kind: 'dusk1', label: '報到', emoji: '🌇' },
  { kind: 'dusk2', label: '暗拍', emoji: '🔥' },
  { kind: 'night', label: '夜晚', emoji: '🦌' },
];

const QUICK_FLOW_PRE: { step: string; stage: string; action: string }[] = [
  { step: '①', stage: '日間', action: '解謎賺幣' },
  { step: '②', stage: '黃昏', action: '搶安全床位' },
  { step: '③', stage: '入夜', action: '避開溫迪哥' },
];

const QUICK_FLOW_POST: { step: string; stage: string; action: string }[] = [
  { step: '①', stage: '刮卡', action: '確認陣營' },
  { step: '②', stage: '暗箱', action: '投幣搶據點' },
  { step: '③', stage: '第4回', action: '雪橇決戰' },
];

const RULES_STAT_TILES = [
  { icon: '🍪', title: '初始 2 幣', sub: '個人自由流通' },
  { icon: '🃏', title: '技能限 3', sub: '滿額抽新棄舊' },
  { icon: '🎁', title: '禮物無限', sub: '商店高階道具' },
  { icon: '🪨', title: '煤炭 −5分', sub: '強制佔 1 格' },
  { icon: '🏠', title: '5屋×4床位', sub: '全場 20 床位' },
  { icon: '🚌', title: '嚴禁校巴', sub: '全程徒步禁躲廁' },
];

function getRouteStatusWord(open: boolean): string {
  return open ? '開放' : '禁行';
}

function formatLivePhaseBadge(round: RoundId, phase: PhaseKind): string {
  const roundShort = ROUND_OPTIONS.find((r) => r.id === round)?.short ?? '第1回';
  if (round === 'twist' || phase === 'twist') return '真相・⚡ 魔法失效';
  if (phase === 'final1') return '第4回・🛷 前15分鐘';
  if (phase === 'final2') return '第4回・⏳ 最後20分鐘';
  const phaseLabelMap: Record<string, string> = {
    day: '☀️ 日間',
    dusk1: '🌇 報到',
    dusk2: '🔥 暗拍',
    night: '🦌 夜晚',
  };
  return `${roundShort}・${phaseLabelMap[phase] ?? '☀️ 日間'}`;
}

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
  const [nightStatus, setNightStatus] = useState<PlayerNightStatus>('roaming');
  const [openRuleSection, setOpenRuleSection] = useState<RulesAccordionId | null>(() =>
    getDefaultRulesSection(initialPreview.selectedRound, initialPreview.selectedPhase, twistUnlocked),
  );
  const [showInlineCalc, setShowInlineCalc] = useState(false);
  const [showAdvancedTips, setShowAdvancedTips] = useState(false);

  // Compact inline calculators inside "當刻行動" modal
  const [calcTeamBig, setCalcTeamBig] = useState(true);
  const [calcUpperBonus, setCalcUpperBonus] = useState(false);
  const [calcWishPuzzle, setCalcWishPuzzle] = useState(false);
  const [calcPartsOwned, setCalcPartsOwned] = useState<0 | 1 | 2>(1);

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
      setCalcWishPuzzle(false);
    }
    if (!twistUnlocked && (openRuleSection === 'control' || openRuleSection === 'sled')) {
      setOpenRuleSection('shop');
    }
  }, [twistUnlocked, selectedRound, openRuleSection]);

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
    if (syncedLiveStep.roundId !== 'r3' && syncedLiveStep.roundId !== 'r4') {
      setCalcWishPuzzle(false);
    }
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
    if (id === 'rules') {
      setOpenRuleSection(getDefaultRulesSection(selectedRound, selectedPhase, twistUnlocked));
    } else if (id === 'now') {
      setShowInlineCalc(false);
      setShowAdvancedTips(false);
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

  const activeStep = useMemo(() => {
    const match = timelineSteps.find(
      (s) => s.roundId === selectedRound && s.phaseKind === selectedPhase,
    );
    if (match) return match;
    return timelineSteps.find((s) => s.roundId === selectedRound) ?? timelineSteps[0];
  }, [timelineSteps, selectedRound, selectedPhase]);

  const nowGuide = useMemo(
    () => getPlayerNowGuide(activeStep, twistUnlocked, factionView, nightStatus),
    [activeStep, twistUnlocked, factionView, nightStatus],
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
    if (r !== 'r3' && r !== 'r4') {
      setCalcWishPuzzle(false);
    }
    syncFollowStateForSelection(r, nextPhase);
  };

  const handleSelectPhase = (phase: PhaseKind) => {
    audioFX.playTick();
    setSelectedPhase(phase);
    syncFollowStateForSelection(selectedRound, phase);
  };

  const snapToLivePhase = () => {
    if (!syncedLiveStep) return;
    audioFX.unlock();
    audioFX.playTick();
    setFollowLivePhase(true);
    setSelectedRound(syncedLiveStep.roundId);
    setSelectedPhase(syncedLiveStep.phaseKind);
    if (syncedLiveStep.roundId !== 'r3' && syncedLiveStep.roundId !== 'r4') {
      setCalcWishPuzzle(false);
    }
  };

  // Compact icon-chip reward output
  const rewardChips = useMemo(() => {
    const isWish = calcWishPuzzle && twistUnlocked && (selectedRound === 'r3' || selectedRound === 'r4');
    const bonus = calcUpperBonus ? 1 : 0;
    const chips: string[] = [];
    if (isWish) {
      chips.push(calcTeamBig ? '🍪 全隊 32幣' : `🍪 每人 ${6 + bonus}幣`);
      if (calcTeamBig && bonus) chips.push('⛰️ 每人+1幣');
      chips.push('🃏 技能×1');
    } else {
      chips.push(calcTeamBig ? '🍪 全隊 20幣' : `🍪 每人 ${3 + bonus}幣`);
      if (calcTeamBig && bonus) chips.push('⛰️ 每人+1幣');
      chips.push('📜 線索×1');
      chips.push('🃏 技能×1');
    }
    return chips;
  }, [calcTeamBig, calcUpperBonus, calcWishPuzzle, twistUnlocked, selectedRound]);

  const sledCostCoins = (2 - calcPartsOwned) * 8;
  const cardClass = twistUnlocked ? 'pv-twist-card' : 'pv-gold-card';
  const wellClass = twistUnlocked ? 'pv-twist-well' : 'pv-well';
  const quickFlowSteps = twistUnlocked ? QUICK_FLOW_POST : QUICK_FLOW_PRE;
  const livePhaseLabel = formatLivePhaseBadge(selectedRound, selectedPhase);

  const modalMeta: Record<Exclude<HomeModalId, null>, { emoji: string; title: string; subtitle: string }> = {
    story: {
      emoji: '📖',
      title: twistUnlocked ? '遊戲背景・真相揭曉' : '遊戲背景',
      subtitle: twistUnlocked ? '極地惡童感化村・陣營終局' : '暴雪封山・極地山村傳說',
    },
    now: {
      emoji: '🧭',
      title: '當刻行動',
      subtitle: `⏱ ${activeStep.meetingClock}`,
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

      {/* 1. Engraved Polar Village Field Almanac Hero Plaque + 3-Step Flow Strip */}
      <section
        className={`rounded-2xl ${cardClass} pv-hero-plaque px-4 py-4 text-center space-y-2 relative overflow-hidden`}
      >
        <div className="inline-flex items-center gap-2 text-[10px] font-mono font-bold tracking-[0.24em] text-gold-300/90 uppercase">
          <span className="w-4 h-px bg-gold-400/45" aria-hidden="true" />
          <span>
            <EditableText copyKey="home__hero_eyebrow" fallback="中大棋會・聖誕聯歡" />
          </span>
          <span className="w-4 h-px bg-gold-400/45" aria-hidden="true" />
        </div>

        <h1
          onClick={handleTitleTap}
          className="font-serif text-[27px] leading-tight font-extrabold tracking-[0.08em] text-gold-200 drop-shadow-sm select-none"
        >
          {twistUnlocked ? (
            <EditableText copyKey="home__hero_title_post" fallback="聖誕極地惡童感化村" />
          ) : (
            <EditableText copyKey="home__hero_title_pre" fallback="聖誕極地山村" />
          )}
        </h1>

        <ChristmasGarlandDivider twistUnlocked={twistUnlocked} />

        <div className="pt-0.5">
          <span
            className={`inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full text-xs font-extrabold border ${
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
        </div>

        {/* 3-Step Instant Gameplay Flow Strip ("3 秒看懂怎麼玩") */}
        <div className={`mt-2.5 rounded-xl ${wellClass} px-2.5 py-2 text-left`}>
          <div className="flex items-center justify-between gap-2 mb-1.5 px-0.5">
            <span className="text-[10px] font-mono font-bold tracking-[0.14em] text-gold-300 uppercase">
              3 秒看懂怎麼玩
            </span>
            <span className={`text-[10px] font-semibold ${twistUnlocked ? 'text-[#d3c1cf]' : 'text-[#b4cec2]'}`}>
              {twistUnlocked ? '下半場終局節奏' : '每回合循環節奏'}
            </span>
          </div>
          <ol className="grid grid-cols-[1fr_auto_1fr_auto_1fr] items-center gap-1 text-center">
            {quickFlowSteps.map((item, idx) => (
              <React.Fragment key={item.step}>
                <li className="rounded-lg bg-white/[0.04] border border-white/10 px-1 py-1.5 flex flex-col items-center justify-center gap-0.5 min-w-0">
                  <span className="text-[10.5px] font-extrabold text-gold-300 leading-none whitespace-nowrap">
                    {item.step} {item.stage}
                  </span>
                  <span className="text-[11px] font-bold text-[#f5f3ea] leading-tight whitespace-nowrap">
                    <EditableText
                      copyKey={`home__flow_${twistUnlocked ? 'post' : 'pre'}_${idx + 1}_action`}
                      fallback={item.action}
                    />
                  </span>
                </li>
                {idx < quickFlowSteps.length - 1 && (
                  <li aria-hidden="true" className="flex items-center justify-center text-gold-400/70">
                    <ArrowRight className="w-3 h-3 shrink-0" strokeWidth={2.5} />
                  </li>
                )}
              </React.Fragment>
            ))}
          </ol>
        </div>
      </section>

      {liveSyncError && (
        <div
          role="alert"
          className="rounded-2xl bg-amber-950/85 border border-amber-400/55 px-3.5 py-2.5 text-xs font-bold text-amber-100 flex items-start gap-2"
        >
          <span aria-hidden="true" className="shrink-0">⚠️</span>
          <span className="leading-relaxed">{liveSyncError}</span>
        </div>
      )}

      {/* 2. Expedition Telemetry Strip (Tap -> Opens Full "當刻行動" Popup) */}
      <div className={`rounded-2xl ${cardClass} pv-tile overflow-hidden`}>
        <button
          type="button"
          onClick={() => openModal('now')}
          className="w-full text-left px-3.5 py-3 space-y-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <span className="text-[11px] font-bold text-gold-300 tracking-wide">
              📍 查看各時段玩法（點此切換）
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              {syncedLiveStep && liveClock && (
                <span
                  aria-label={`現場剩餘時間 ${formatMMSS(liveRemSec * 1000)}`}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono tabular-nums font-extrabold border whitespace-nowrap ${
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
                  <span>現場 {formatMMSS(liveRemSec * 1000)}</span>
                </span>
              )}
              <span className="inline-flex items-center gap-0.5 px-2.5 py-0.5 rounded-full bg-gold-400/15 border border-gold-400/35 text-[11px] font-bold text-gold-200 shrink-0">
                <span>切換</span>
                <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 min-w-0">
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-gold-400/20 border border-gold-400/45 text-xs font-extrabold text-gold-200 shrink-0">
              {livePhaseLabel}
            </span>
            <span className="text-xs text-[#f5f3ea] truncate font-semibold">{nowGuide.headline}</span>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            {nowGuide.routeStatus.map((rt) => {
              const statusWord = getRouteStatusWord(rt.open);
              return (
                <div
                  key={rt.label}
                  className={`rounded-xl px-1.5 py-1.5 text-center border flex flex-col items-center justify-center gap-1 min-w-0 ${
                    rt.open
                      ? 'bg-emerald-950/55 border-emerald-500/35 text-emerald-100'
                      : 'bg-rose-950/60 border-rose-500/40 text-rose-100'
                  }`}
                >
                  <div className="flex items-center justify-center gap-1 text-[11px] font-extrabold leading-tight max-w-full">
                    <span
                      aria-hidden="true"
                      className={`w-2 h-2 rounded-full shrink-0 ${rt.open ? 'bg-emerald-400' : 'bg-rose-400'}`}
                    />
                    <span className="truncate">{rt.label}</span>
                  </div>
                  <div className="inline-flex items-center justify-center gap-1 max-w-full">
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-extrabold leading-none shrink-0 ${
                        rt.open
                          ? 'bg-emerald-400/20 text-emerald-200 border border-emerald-400/35'
                          : 'bg-rose-400/20 text-rose-200 border border-rose-400/35'
                      }`}
                    >
                      {statusWord}
                    </span>
                    <span className="text-[10px] font-semibold opacity-90 truncate">{rt.detail}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </button>
        {syncedLiveStep && !followLivePhase && (
          <div className="px-3.5 pb-3 pt-0.5">
            <button
              type="button"
              onClick={snapToLivePhase}
              className="w-full min-h-[44px] px-3 py-1.5 rounded-xl bg-emerald-950/75 hover:bg-emerald-900/80 border border-emerald-400/50 text-[11px] font-extrabold text-emerald-200 flex items-center justify-center gap-1.5 active:scale-[0.98]"
            >
              <span aria-hidden="true" className="w-2 h-2 rounded-full bg-emerald-400 pv-live-dot shrink-0" />
              <span>● 回到現場進度（{formatLivePhaseBadge(syncedLiveStep.roundId, syncedLiveStep.phaseKind)}）</span>
            </button>
          </div>
        )}
      </div>

      {/* 3. 2x2 Tactile Almanac Feature Grid */}
      <section className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => openModal('story')}
          className={`rounded-2xl ${cardClass} pv-tile p-3.5 text-left flex flex-col justify-between min-h-[132px] relative overflow-hidden`}
        >
          <div className="flex items-start justify-between gap-1.5">
            <span className="w-10 h-10 rounded-xl bg-gold-400/15 border border-gold-400/40 flex items-center justify-center text-gold-200 shadow-inner">
              <BookOpen className="w-5 h-5" strokeWidth={2} aria-hidden="true" />
            </span>
            <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-black/40 border border-gold-500/30 text-gold-300">
              {twistUnlocked ? '01 真相解封' : '01 必讀故事'}
            </span>
          </div>
          <div className="space-y-1 pt-2.5">
            <div className="font-serif text-[15px] font-extrabold text-gold-200 flex items-center justify-between">
              <span>遊戲背景</span>
              <ChevronRight className="w-3.5 h-3.5 text-gold-400/75" aria-hidden="true" />
            </div>
            <div className="text-xs text-[#cfe3da] leading-snug">
              {twistUnlocked ? '感化村真相・紅藍勝利條件' : '為何被困？如何活過雪夜'}
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => openModal('now')}
          className={`rounded-2xl ${cardClass} pv-tile p-3.5 text-left flex flex-col justify-between min-h-[132px] relative overflow-hidden`}
        >
          <div className="flex items-start justify-between gap-1.5">
            <span className="w-10 h-10 rounded-xl bg-emerald-400/15 border border-emerald-400/40 flex items-center justify-center text-emerald-200 shadow-inner">
              <Compass className="w-5 h-5" strokeWidth={2} aria-hidden="true" />
            </span>
            <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-black/40 border border-emerald-400/35 text-emerald-200">
              02 {ROUND_OPTIONS.find((r) => r.id === selectedRound)?.short ?? '第1回'}
            </span>
          </div>
          <div className="space-y-1 pt-2.5">
            <div className="font-serif text-[15px] font-extrabold text-gold-200 flex items-center justify-between">
              <span>當刻行動</span>
              <ChevronRight className="w-3.5 h-3.5 text-emerald-300/80" aria-hidden="true" />
            </div>
            <div className="text-xs text-[#cfe3da] leading-snug">
              現在要做什麼？附獎賞試算
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => openModal('map')}
          className={`rounded-2xl ${cardClass} pv-tile p-3.5 text-left flex flex-col justify-between min-h-[132px] relative overflow-hidden`}
        >
          <div className="flex items-start justify-between gap-1.5">
            <span className="w-10 h-10 rounded-xl bg-sky-400/15 border border-sky-400/40 flex items-center justify-center text-sky-200 shadow-inner">
              <MapPin className="w-5 h-5" strokeWidth={2} aria-hidden="true" />
            </span>
            <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-black/40 border border-sky-400/30 text-sky-200">
              03 5處據點
            </span>
          </div>
          <div className="space-y-1 pt-2.5">
            <div className="font-serif text-[15px] font-extrabold text-gold-200 flex items-center justify-between">
              <span>山村輿圖</span>
              <ChevronRight className="w-3.5 h-3.5 text-sky-300/80" aria-hidden="true" />
            </div>
            <div className="text-xs text-[#cfe3da] leading-snug">
              哪裡解謎？捷徑與上山+1幣
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => openModal('rules')}
          className={`rounded-2xl ${cardClass} pv-tile p-3.5 text-left flex flex-col justify-between min-h-[132px] relative overflow-hidden`}
        >
          <div className="flex items-start justify-between gap-1.5">
            <span className="w-10 h-10 rounded-xl bg-rose-400/15 border border-rose-400/40 flex items-center justify-center text-rose-200 shadow-inner">
              <Backpack className="w-5 h-5" strokeWidth={2} aria-hidden="true" />
            </span>
            <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-black/40 border border-rose-400/35 text-rose-200">
              04 重點表
            </span>
          </div>
          <div className="space-y-1 pt-2.5">
            <div className="font-serif text-[15px] font-extrabold text-gold-200 flex items-center justify-between">
              <span>規則速查</span>
              <ChevronRight className="w-3.5 h-3.5 text-rose-300/80" aria-hidden="true" />
            </div>
            <div className="text-xs text-[#cfe3da] leading-snug">
              {twistUnlocked ? '佔點倍率、雪橇座位與商店' : '裝備、雪具店、暗拍與越獄'}
            </div>
          </div>
        </button>
      </section>

      {/* 4. Tactile Bottom Quick-Action Row */}
      <div className="grid grid-cols-1 gap-2.5">
        <button
          type="button"
          onClick={() => onNavigate('#/puzzles')}
          className="min-h-[52px] py-3 px-4 rounded-2xl pv-btn-brass font-extrabold text-sm flex items-center justify-center gap-2"
        >
          <QrCode className="w-4 h-4 shrink-0" strokeWidth={2.3} aria-hidden="true" />
          <span>{twistUnlocked ? '掃碼／輸編號' : '掃碼或輸入題目編號'}</span>
        </button>
      </div>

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
                {/* MODAL 1: 遊戲背景 (Detailed Immersive Story) */}
                {activeModal === 'story' && !twistUnlocked && (
                  <div className="space-y-3">
                    <div className="rounded-2xl bg-gold-500/15 border border-gold-400/45 p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="font-serif text-[13.5px] font-extrabold text-gold-200 tracking-wide">
                          ⚡ 30 秒速覽
                        </h3>
                        <span className="text-[10px] font-mono font-bold text-gold-300/90 uppercase tracking-wider">
                          3 步重點
                        </span>
                      </div>
                      <ol className="space-y-2 text-[13px] text-[#f1f8f4] leading-relaxed">
                        {[
                          '日間探索 5 處據點解謎賺薑餅幣、技能卡與線索，到炎公雪具補裝備。',
                          '黃昏趕往 5 間煙囪屋暗拍 20 張安全床位，落選者享 2 分鐘逃生緩衝。',
                          '入夜避開溫迪哥夜巡；被捕押送大學站反省室，下輪日間首 15 分鐘可越獄。',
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
                    </div>

                    <div className="flex items-center gap-2 pt-0.5 px-1">
                      <span className="text-[11px] font-mono font-bold tracking-[0.14em] text-gold-300/85 uppercase">
                        完整山村故事
                      </span>
                      <span className="flex-1 pv-gold-divider" aria-hidden="true" />
                    </div>

                    <article className="rounded-2xl pv-well border-l-2 border-l-gold-400 p-4 space-y-2">
                      <h3 className="font-serif text-[13.5px] font-extrabold text-gold-300 tracking-wide">
                        <EditableText copyKey="home__story_pre_ch1_title" fallback="❄️ 序章・暴雪孤村與失去的記憶" />
                      </h3>
                      <p className="text-[13.5px] leading-[1.75] text-[#eef6f2]">
                        <EditableText
                          copyKey="home__story_pre_ch1_body"
                          fallback="刺骨寒風拍打著結霜的木窗，你在昏黃燭火與漫天暴雪中緩緩甦醒——腦海一片空白，既記不起自己的過去，也不知道為何會與這群陌生人一同流落於這座極寒暴雪籠罩的「極地山村」。四周大雪封山、通訊斷絕、與世隔絕，放眼望去盡是白茫茫的荒嶺與殘舊木屋，彷彿整座村落早已被世界徹底遺忘……"
                        />
                      </p>
                    </article>

                    <article className="rounded-2xl pv-well border-l-2 border-l-rose-400 p-4 space-y-2">
                      <h3 className="font-serif text-[13.5px] font-extrabold text-rose-300 tracking-wide">
                        <EditableText copyKey="home__story_pre_ch2_title" fallback="🦌 陰影・血腥老翁與溫迪哥夜巡" />
                      </h3>
                      <p className="text-[13.5px] leading-[1.75] text-[#f6e8eb]">
                        <EditableText
                          copyKey="home__story_pre_ch2_body"
                          fallback="山村之間流傳著令人不寒而慄的傳說：這片極寒之地由冷酷無情的「血腥老翁」暗中統治。每當夜幕降臨、寒風裡響起清脆而詭異的鈴鐺聲，長著發光鹿角的恐怖「溫迪哥部隊」便會傾巢而出，在漆黑的山道與巷弄間巡邏捕獵！凡是入夜後流落街頭、未能躲進安全屋簷下的人，一經溫迪哥發現即會當場被捕，押送往大學站旁的「監獄反省室」嚴加看管。"
                        />
                      </p>
                    </article>

                    <article className="rounded-2xl pv-well border-l-2 border-l-amber-400 p-4 space-y-2">
                      <h3 className="font-serif text-[13.5px] font-extrabold text-gold-300 tracking-wide">
                        <EditableText copyKey="home__story_pre_ch3_title" fallback="🔥 生路・日間解謎與煙囪屋求生" />
                      </h3>
                      <p className="text-[13.5px] leading-[1.75] text-[#eef6f2]">
                        <EditableText
                          copyKey="home__story_pre_ch3_body"
                          fallback="黑夜來臨前，白晝是你們唯一的喘息與生機。你們必須於日間冒險探索山村五處據點，聯手破解前人遺留的機關與謎題，賺取「薑餅幣」、神秘技能卡與失落線索，並前往「炎公雪具」添置保命道具。每逢黃昏，全村唯有五間「煙囪屋」會點燃溫暖爐火，每屋卻僅有四個床位——唯有及早趕往競投僅有的溫暖席位，方能在漫漫寒夜中存活下來！"
                        />
                      </p>
                    </article>

                    <article className="rounded-2xl pv-well border-l-2 border-l-emerald-400 p-4 space-y-2">
                      <h3 className="font-serif text-[13.5px] font-extrabold text-emerald-300 tracking-wide">
                        <EditableText copyKey="home__story_pre_ch4_title" fallback="🧭 懸念・拼湊真相，逃離極地山村" />
                      </h3>
                      <p className="text-[13.5px] leading-[1.75] text-[#e7f5ee]">
                        <EditableText
                          copyKey="home__story_pre_ch4_body"
                          fallback="散落在山村各處的殘破報紙與零散線索，正悄悄勾勒出一個被掩蓋已久的秘密。活過寒夜、善用每一次合作與交易，在真假難辨的傳聞裡逐步拼湊失去的記憶，找出逃離極地山村的方法！"
                        />
                      </p>
                    </article>

                    <button
                      type="button"
                      onClick={() => openModal('now')}
                      className="w-full min-h-[48px] py-3 px-4 rounded-xl pv-btn-brass font-extrabold text-sm flex items-center justify-center gap-1.5"
                    >
                      🧭 立即查看「當刻行動」指引
                    </button>
                  </div>
                )}

                {activeModal === 'story' && twistUnlocked && (
                  <div className="space-y-3">
                    <div className="rounded-2xl bg-gold-500/15 border border-gold-400/50 p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="font-serif text-[13.5px] font-extrabold text-gold-200 tracking-wide">
                          ⚡ 30 秒速覽
                        </h3>
                        <span className="text-[10px] font-mono font-bold text-gold-300/90 uppercase tracking-wider">
                          3 步重點
                        </span>
                      </div>
                      <ol className="space-y-2 text-[13px] text-[#f7eef5] leading-relaxed">
                        {[
                          '忘憂魔法失效：這裡是聖誕老人的「極地惡童感化村」，立即刮卡確認紅／藍陣營。',
                          '5 處據點由 0 分中立起步：紅隊拉低結界（−）擴充座位，藍隊單人高倍加固（＋）守 ≥3 點即勝。',
                          '第 4 回合決戰大學站 Inno 330，紅隊憑 2 件部件（缺 1 補 8 幣）搶奪限額雪橇逃離！',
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
                    </div>

                    <div className="flex items-center gap-2 pt-0.5 px-1">
                      <span className="text-[11px] font-mono font-bold tracking-[0.14em] text-gold-300/85 uppercase">
                        完整真相揭曉
                      </span>
                      <span className="flex-1 pv-gold-divider" aria-hidden="true" />
                    </div>

                    <article className="rounded-2xl pv-twist-well border-l-2 border-l-gold-400 p-4 space-y-2">
                      <h3 className="font-serif text-[13.5px] font-extrabold text-gold-300 tracking-wide">
                        <EditableText copyKey="home__story_post_ch1_title" fallback="🎄 真相揭曉・極地惡童感化村" />
                      </h3>
                      <p className="text-[13.5px] leading-[1.75] text-[#f5edf3]">
                        <EditableText
                          copyKey="home__story_post_ch1_body"
                          fallback="忘憂魔法徹底失效！這裡從來不是「血腥老翁」的牢籠，而是慈悲的聖誕老人親手建立的「極地惡童感化村」，專門收容史上最頑劣的壞細路。聖誕老人不忍懲罰，便施展溫柔的「忘憂魔法」抹去眾人的惡行記憶，希望讓大家在雪村互助求生之中重新學懂善良與合作。"
                        />
                      </p>
                    </article>

                    <article className="rounded-2xl pv-twist-well border-l-2 border-l-rose-400 p-4 space-y-2">
                      <h3 className="font-serif text-[13.5px] font-extrabold text-rose-300 tracking-wide">
                        <EditableText copyKey="home__story_post_ch2_title" fallback="🦌 結界鬆動・神聖馴鹿巡邏隊" />
                      </h3>
                      <p className="text-[13.5px] leading-[1.75] text-[#f5edf3]">
                        <EditableText
                          copyKey="home__story_post_ch2_body"
                          fallback={`然而今年魔力減弱、封印結界日漸鬆動！你們聞風喪膽的「溫迪哥部隊」，實為對聖誕老人忠心耿耿的「神聖馴鹿巡邏隊」；而你們日間在五處據點破解的謎題，竟一直在悄悄削弱並破壞鎮壓感化村的守護結界！隨著記憶湧回，全村 ${OFFICIAL_PLAYER_COUNT} 人正式分裂為兩大陣營：`}
                        />
                      </p>
                    </article>

                    {/* Red vs Blue Faction Cards */}
                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="rounded-2xl bg-crimson-900/80 border border-rose-400/55 p-3.5 space-y-1.5">
                        <div className="font-serif text-[13px] font-extrabold text-rose-200">
                          <EditableText copyKey="home__faction_red_title" fallback="🔴 紅隊「壞細路」" />
                        </div>
                        <div className="inline-block px-2 py-0.5 rounded-full bg-black/30 border border-rose-400/35 text-[11px] font-mono font-bold text-gold-200 tabular-nums">
                          <EditableText copyKey="home__faction_red_count" fallback={`${OFFICIAL_RED_COUNT} 名玩家`} />
                        </div>
                        <p className="text-xs text-rose-100/95 leading-relaxed">
                          <EditableText
                            copyKey="home__faction_red_body"
                            fallback="拉低據點結界（−）擴充雪橇座位，第 4 回合湊齊 2 件雪橇部件逃離感化村！"
                          />
                        </p>
                      </div>
                      <div className="rounded-2xl bg-navy-900/85 border border-sky-400/55 p-3.5 space-y-1.5">
                        <div className="font-serif text-[13px] font-extrabold text-sky-200">
                          <EditableText copyKey="home__faction_blue_title" fallback="🔵 藍隊「洗心者」" />
                        </div>
                        <div className="inline-block px-2 py-0.5 rounded-full bg-black/30 border border-sky-400/35 text-[11px] font-mono font-bold text-gold-200 tabular-nums">
                          <EditableText copyKey="home__faction_blue_count" fallback={`${OFFICIAL_BLUE_COUNT} 名玩家`} />
                        </div>
                        <p className="text-xs text-sky-100/95 leading-relaxed">
                          <EditableText
                            copyKey="home__faction_blue_body"
                            fallback="各自單獨投幣享高倍率加固封印（＋），終局守住 3 個以上據點（>0）即全員勝利！"
                          />
                        </p>
                      </div>
                    </div>

                    {/* Concise Summary Link to Rules Modal */}
                    <div className="rounded-2xl pv-twist-well border-l-2 border-l-gold-400 p-3.5 space-y-2.5">
                      <h3 className="font-serif text-[13.5px] font-extrabold text-gold-300">
                        ⚖️ 下半場新規速覽
                      </h3>
                      <p className="text-[13px] text-[#eadde7] leading-relaxed">
                        <EditableText
                          copyKey="home__story_post_rules_body"
                          fallback="5 處據點由 0 分中立起步，紅藍暗箱投幣拔河並即時領取金色榮譽貼紙（+2 分）；第 4 回合依紅隊佔點數決定大學站雪橇座位（3／8／14／無限席）。"
                        />
                      </p>
                      <button
                        type="button"
                        onClick={() => openModal('rules')}
                        className="w-full min-h-[44px] py-2.5 px-3 rounded-xl pv-btn-ghost font-extrabold text-xs flex items-center justify-center gap-1.5"
                      >
                        🎒 查看暗箱佔點效率表與雪橇座位
                      </button>
                    </div>
                  </div>
                )}

                {/* MODAL 2: 當刻行動 (Full Interactive Phase Guide + Mini-Calculators) */}
                {activeModal === 'now' && (
                  <div className="space-y-3">
                    {syncedLiveStep && liveClock && (
                      followLivePhase ? (
                        <div className="rounded-xl bg-emerald-950/65 border border-emerald-400/45 px-3 py-2 flex items-center justify-between gap-2 text-[11px]">
                          <span className="inline-flex items-center gap-1.5 font-extrabold text-emerald-200">
                            <span
                              aria-hidden="true"
                              className={`w-2 h-2 rounded-full shrink-0 ${
                                liveStatus === 'offline'
                                  ? 'bg-amber-400'
                                  : liveClock.running
                                  ? 'bg-emerald-400 pv-live-dot'
                                  : 'bg-gold-300'
                              }`}
                            />
                            <span>目前自動跟隨現場進度</span>
                          </span>
                          <span className="font-mono tabular-nums font-extrabold text-gold-200 shrink-0">
                            剩餘 {formatMMSS(liveRemSec * 1000)}
                          </span>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={snapToLivePhase}
                          className="w-full min-h-[44px] rounded-xl bg-emerald-950/80 hover:bg-emerald-900/80 border border-emerald-400/55 px-3 py-2 flex items-center justify-between gap-2 text-xs font-extrabold text-emerald-200 active:scale-[0.98]"
                        >
                          <span className="inline-flex items-center gap-1.5 min-w-0">
                            <span
                              aria-hidden="true"
                              className="w-2 h-2 rounded-full bg-emerald-400 pv-live-dot shrink-0"
                            />
                            <span className="truncate">
                              ● 回到現場進度（{formatLivePhaseBadge(syncedLiveStep.roundId, syncedLiveStep.phaseKind)}）
                            </span>
                          </span>
                          <span className="font-mono tabular-nums text-gold-200 shrink-0">
                            {formatMMSS(liveRemSec * 1000)}
                          </span>
                        </button>
                      )
                    )}

                    {/* Step 1 & Step 2 Recessed Picker Tracks */}
                    <div className="space-y-2">
                      <div className={`rounded-2xl ${wellClass} p-2 space-y-1.5`}>
                        <div className="flex items-center justify-between gap-2 px-1">
                          <span className="text-[11px] font-bold text-gold-300/90">
                            步驟 1：選擇目前回合
                          </span>
                          <span className="text-[11px] font-mono font-bold text-[#bfd8ce] tabular-nums">
                            ⏱ {activeStep.meetingClock}
                          </span>
                        </div>
                        <div className={`grid ${twistUnlocked ? 'grid-cols-5' : 'grid-cols-2'} gap-1.5`}>
                          {visibleRoundOptions.map((opt) => {
                            const active = selectedRound === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                aria-pressed={active}
                                onClick={() => handleSelectRound(opt.id)}
                                className={`min-h-[44px] py-2 px-1 rounded-xl text-[11px] sm:text-xs font-extrabold border whitespace-nowrap transition-all active:scale-[0.97] ${
                                  active
                                    ? twistUnlocked && opt.lockedBeforeTwist
                                      ? 'bg-gradient-to-b from-rose-500 to-crimson-700 text-white border-rose-300 shadow'
                                      : 'bg-gold-400 text-pine-950 border-gold-200 shadow'
                                    : 'bg-white/[0.04] hover:bg-white/[0.08] text-[#d7e8e0] border-white/10'
                                }`}
                              >
                                {opt.short}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {selectedRound !== 'twist' && (
                        <div className={`rounded-2xl ${wellClass} p-2 space-y-1.5`}>
                          <div className="px-1 text-[11px] font-bold text-gold-300/90">
                            步驟 2：選擇現在時段
                          </div>
                          {selectedRound === 'r4' ? (
                            <div className="grid grid-cols-2 gap-1.5">
                              {[
                                { kind: 'final1' as PhaseKind, label: '🛷 前 15 分鐘（解封）' },
                                { kind: 'final2' as PhaseKind, label: '⏳ 最後 20 分鐘（衝刺）' },
                              ].map((p) => {
                                const active = selectedPhase === p.kind;
                                return (
                                  <button
                                    key={p.kind}
                                    type="button"
                                    aria-pressed={active}
                                    onClick={() => handleSelectPhase(p.kind)}
                                    className={`min-h-[44px] py-2 px-2 rounded-xl text-xs font-extrabold border transition-all active:scale-[0.97] ${
                                      active
                                        ? 'bg-gold-400 text-pine-950 border-gold-200 shadow'
                                        : 'bg-white/[0.04] hover:bg-white/[0.08] text-[#d7e8e0] border-white/10'
                                    }`}
                                  >
                                    {p.label}
                                  </button>
                                );
                              })}
                            </div>
                          ) : (
                            <div className="space-y-1.5">
                              <div className="grid grid-cols-4 gap-1">
                                {STANDARD_PHASES.map((p) => {
                                  const active = selectedPhase === p.kind;
                                  return (
                                    <button
                                      key={p.kind}
                                      type="button"
                                      aria-pressed={active}
                                      onClick={() => handleSelectPhase(p.kind)}
                                      className={`min-h-[46px] py-1.5 px-0.5 rounded-xl text-[11px] sm:text-xs font-extrabold border flex flex-col items-center justify-center leading-tight whitespace-nowrap transition-all active:scale-[0.97] ${
                                        active
                                          ? 'bg-gold-400 text-pine-950 border-gold-200 shadow'
                                          : 'bg-white/[0.04] hover:bg-white/[0.08] text-[#d4e6de] border-white/10'
                                      }`}
                                    >
                                      <span className="text-sm leading-none" aria-hidden="true">
                                        {p.emoji}
                                      </span>
                                      <span className="mt-0.5">{p.label}</span>
                                    </button>
                                  );
                                })}
                              </div>
                              <p className="text-[11px] text-[#bfd8ce] text-center leading-snug px-1 pt-0.5">
                                黃昏分兩段：先到煙囪屋領籌號（報到），再出價搶床位（暗拍）
                              </p>
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Contextual Sub-Selector: Night Status */}
                    {activeStep.phaseKind === 'night' && (!activeStep.isTwistOrAfter || twistUnlocked) && (
                      <div className={`rounded-2xl ${wellClass} p-2 space-y-1.5`}>
                        <div className="px-1 text-[11px] font-bold text-rose-200/90">
                          選擇你的夜間狀態
                        </div>
                        <div className="grid grid-cols-3 gap-1.5">
                          {[
                            { id: 'housed' as const, label: '🔥 屋內留宿' },
                            { id: 'roaming' as const, label: '🏃 戶外躲避' },
                            { id: 'jailed' as const, label: '🚨 押送中' },
                          ].map((st) => {
                            const active = nightStatus === st.id;
                            return (
                              <button
                                key={st.id}
                                type="button"
                                aria-pressed={active}
                                onClick={() => {
                                  audioFX.playTick();
                                  setNightStatus(st.id);
                                }}
                                className={`min-h-[44px] py-2 px-1.5 rounded-xl text-xs font-extrabold border whitespace-nowrap transition-all active:scale-[0.97] ${
                                  active
                                    ? 'bg-crimson-700 text-white border-rose-300 shadow'
                                    : 'bg-white/[0.04] hover:bg-white/[0.08] text-[#d7e8e0] border-white/10'
                                }`}
                              >
                                {st.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Contextual Sub-Selector: Post-Twist Faction */}
                    {twistUnlocked &&
                      (selectedRound === 'r3' || selectedRound === 'r4') &&
                      activeStep.phaseKind !== 'night' && (
                        <div className={`rounded-2xl ${wellClass} p-2 space-y-1.5`}>
                          <div className="px-1 text-[11px] font-bold text-gold-300/90">
                            選擇陣營視角
                          </div>
                          <div className="grid grid-cols-3 gap-1.5">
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
                                  className={`min-h-[44px] py-2 px-1.5 rounded-xl text-xs font-extrabold border transition-all active:scale-[0.97] ${
                                    active
                                      ? f.cls
                                      : 'bg-white/[0.04] hover:bg-white/[0.08] text-[#d7e8e0] border-white/10'
                                  }`}
                                >
                                  {f.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                    {/* Dynamic Action Card Output */}
                    <div
                      className={`rounded-2xl ${cardClass} p-3.5 space-y-3 pv-pop-in`}
                      key={`${activeStep.id}-${factionView}-${nightStatus}-${twistUnlocked}`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="font-serif text-[15px] font-extrabold text-gold-200 leading-snug">
                          {nowGuide.headline}
                        </h3>
                        <span className="shrink-0 px-2.5 py-0.5 rounded-full bg-gold-500/20 border border-gold-400/40 text-[11px] font-bold text-gold-200">
                          {nowGuide.moodBadge}
                        </span>
                      </div>

                      {/* 3-Column Route / Facility Status Badge Grid (Crisp Vector Dots) */}
                      <div className="grid grid-cols-3 gap-1.5">
                        {nowGuide.routeStatus.map((rt) => {
                          const statusWord = getRouteStatusWord(rt.open);
                          return (
                            <div
                              key={rt.label}
                              className={`rounded-xl px-1.5 py-2 text-center border flex flex-col items-center justify-center gap-1 min-w-0 ${
                                rt.open
                                  ? 'bg-emerald-950/55 border-emerald-500/35 text-emerald-100'
                                  : 'bg-rose-950/60 border-rose-500/40 text-rose-100'
                              }`}
                            >
                              <div className="text-[11px] font-extrabold leading-tight flex items-center justify-center gap-1 max-w-full">
                                <span
                                  aria-hidden="true"
                                  className={`w-2 h-2 rounded-full shrink-0 ${
                                    rt.open ? 'bg-emerald-400' : 'bg-rose-400'
                                  }`}
                                />
                                <span className="truncate">{rt.label}</span>
                              </div>
                              <div className="inline-flex items-center justify-center gap-1 max-w-full">
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-extrabold leading-none shrink-0 ${
                                    rt.open
                                      ? 'bg-emerald-400/20 text-emerald-200 border border-emerald-400/35'
                                      : 'bg-rose-400/20 text-rose-200 border border-rose-400/35'
                                  }`}
                                >
                                  {statusWord}
                                </span>
                                <span className="text-[10.5px] opacity-90 leading-none truncate">{rt.detail}</span>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {/* Numbered Key Actions Checklist */}
                      <div className="space-y-1.5">
                        <div className="text-[11px] font-mono font-bold tracking-[0.12em] text-gold-300/85 uppercase px-0.5">
                          本段行動清單
                        </div>
                        <ol className="space-y-2">
                          {nowGuide.actions.map((act, idx) => (
                            <li
                              key={idx}
                              className={`rounded-xl ${wellClass} px-3 py-2.5 flex items-start gap-2.5`}
                            >
                              <span className="w-5 h-5 rounded-full bg-gold-400/20 border border-gold-400/50 text-gold-200 font-mono text-[11px] font-extrabold flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                                {idx + 1}
                              </span>
                              <span className="text-[13px] leading-relaxed text-[#f2f8f5] font-medium">
                                {act}
                              </span>
                            </li>
                          ))}
                        </ol>
                      </div>

                      {/* Warnings (Always visible on first screen) */}
                      {nowGuide.warnings.length > 0 && (
                        <div className="rounded-xl bg-rose-950/60 border border-rose-500/40 border-l-2 border-l-rose-400 px-3 py-2.5 space-y-1.5">
                          {nowGuide.warnings.map((w, i) => (
                            <div key={i} className="flex items-start gap-2 text-xs text-rose-100 leading-relaxed">
                              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
                              <span>{w}</span>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Collapsible Daytime Reward Calc */}
                      {activeStep.phaseKind === 'day' && (!activeStep.isTwistOrAfter || twistUnlocked) && (
                        <div className="space-y-2">
                          <button
                            type="button"
                            aria-expanded={showInlineCalc}
                            onClick={() => {
                              audioFX.unlock();
                              audioFX.playTick();
                              setShowInlineCalc((v) => !v);
                            }}
                            className="w-full min-h-[44px] px-3 py-2 rounded-xl pv-btn-ghost text-xs font-extrabold flex items-center justify-center gap-1.5"
                          >
                            <span>{showInlineCalc ? '🧮 收合獎勵試算 ▴' : '🧮 展開獎勵試算 ▾'}</span>
                          </button>

                          {showInlineCalc && (
                            <div className={`rounded-xl ${wellClass} p-3 space-y-2.5`}>
                              <div className="text-xs font-bold text-gold-300">🪙 解謎通關獎賞試算</div>
                              <div className="flex flex-wrap gap-1.5">
                                <button
                                  type="button"
                                  aria-pressed={!calcTeamBig}
                                  onClick={() => setCalcTeamBig(false)}
                                  className={`min-h-[44px] py-2 px-3 rounded-xl text-xs font-extrabold border active:scale-95 ${
                                    !calcTeamBig
                                      ? 'bg-gold-400 text-pine-950 border-gold-200'
                                      : 'bg-white/[0.04] text-[#cde2d9] border-white/15'
                                  }`}
                                >
                                  👥 1–2人
                                </button>
                                <button
                                  type="button"
                                  aria-pressed={calcTeamBig}
                                  onClick={() => setCalcTeamBig(true)}
                                  className={`min-h-[44px] py-2 px-3 rounded-xl text-xs font-extrabold border active:scale-95 ${
                                    calcTeamBig
                                      ? 'bg-gold-400 text-pine-950 border-gold-200'
                                      : 'bg-white/[0.04] text-[#cde2d9] border-white/15'
                                  }`}
                                >
                                  👥 3–5人
                                </button>
                                <button
                                  type="button"
                                  aria-pressed={calcUpperBonus}
                                  onClick={() => setCalcUpperBonus((v) => !v)}
                                  className={`min-h-[44px] py-2 px-3 rounded-xl text-xs font-extrabold border active:scale-95 ${
                                    calcUpperBonus
                                      ? 'bg-emerald-400 text-pine-950 border-emerald-200'
                                      : 'bg-white/[0.04] text-[#cde2d9] border-white/15'
                                  }`}
                                >
                                  ⛰️ 本部上層 (+1幣)
                                </button>
                                {twistUnlocked && (selectedRound === 'r3' || selectedRound === 'r4') && (
                                  <button
                                    type="button"
                                    aria-pressed={calcWishPuzzle}
                                    onClick={() => setCalcWishPuzzle((v) => !v)}
                                    className={`min-h-[44px] py-2 px-3 rounded-xl text-xs font-extrabold border active:scale-95 ${
                                      calcWishPuzzle
                                        ? 'bg-amber-400 text-pine-950 border-amber-200'
                                        : 'bg-white/[0.04] text-[#cde2d9] border-white/15'
                                    }`}
                                  >
                                    ✨ 高額題（願力匯聚）
                                  </button>
                                )}
                              </div>
                              <div className="flex flex-wrap gap-1.5 pt-0.5">
                                {rewardChips.map((chip) => (
                                  <span
                                    key={chip}
                                    className="px-2.5 py-1.5 rounded-lg bg-gold-400/15 border border-gold-400/35 text-xs font-mono font-extrabold text-gold-200 tabular-nums"
                                  >
                                    {chip}
                                  </span>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Collapsible R4 Sled Boarding Cost Calc */}
                      {(activeStep.phaseKind === 'final1' || activeStep.phaseKind === 'final2') && twistUnlocked && (
                        <div className="space-y-2">
                          <button
                            type="button"
                            aria-expanded={showInlineCalc}
                            onClick={() => {
                              audioFX.unlock();
                              audioFX.playTick();
                              setShowInlineCalc((v) => !v);
                            }}
                            className="w-full min-h-[44px] px-3 py-2 rounded-xl pv-btn-ghost border-rose-400/45 text-xs font-extrabold text-rose-200 flex items-center justify-center gap-1.5"
                          >
                            <span>{showInlineCalc ? '🧮 收合雪橇補幣試算 ▴' : '🧮 展開雪橇補幣試算 ▾'}</span>
                          </button>

                          {showInlineCalc && (
                            <div className="rounded-xl pv-twist-well border-rose-400/40 p-3 space-y-2.5">
                              <div className="text-xs font-bold text-rose-200">🛷 雪橇登車補幣試算</div>
                              <div className="grid grid-cols-3 gap-1.5">
                                {([0, 1, 2] as const).map((cnt) => (
                                  <button
                                    key={cnt}
                                    type="button"
                                    aria-pressed={calcPartsOwned === cnt}
                                    onClick={() => setCalcPartsOwned(cnt)}
                                    className={`min-h-[44px] py-2 px-2 rounded-xl text-xs font-extrabold border active:scale-95 ${
                                      calcPartsOwned === cnt
                                        ? 'bg-crimson-700 text-white border-rose-300'
                                        : 'bg-white/[0.04] text-[#e0d2dc] border-white/15'
                                    }`}
                                  >
                                    🛷 {cnt} 件部件
                                  </button>
                                ))}
                              </div>
                              <div className="text-xs font-mono font-extrabold text-gold-200 bg-black/40 border border-gold-400/25 rounded-lg px-2.5 py-2 text-center tabular-nums">
                                {sledCostCoins === 0 ? '✅ 免費驗票領登車順位籌' : `🍪 補繳 ${sledCostCoins} 枚薑餅幣即可驗票登車`}
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Collapsible Tips & Quick Fact */}
                      <div className="pt-1 border-t border-white/10 space-y-2">
                        <button
                          type="button"
                          aria-expanded={showAdvancedTips}
                          onClick={() => {
                            audioFX.unlock();
                            audioFX.playTick();
                            setShowAdvancedTips((v) => !v);
                          }}
                          className="w-full min-h-[44px] px-3 py-2 rounded-xl pv-btn-ghost border-white/15 text-xs font-bold text-[#e2f0e9] flex items-center justify-center gap-1.5"
                        >
                          <span>{showAdvancedTips ? '💡 收合進階策略 ▴' : '💡 展開進階策略 ▾'}</span>
                        </button>

                        {showAdvancedTips && (
                          <div className={`rounded-xl ${wellClass} px-3.5 py-3 text-xs text-[#d6e8e0] space-y-2`}>
                            {nowGuide.tips.map((t, i) => (
                              <div key={i} className="leading-relaxed">
                                {t}
                              </div>
                            ))}
                            <div className="pt-1.5 border-t border-white/10 text-gold-300 font-bold leading-relaxed">
                              {nowGuide.quickFact}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* MODAL 3: 山村輿圖 (Full CUHK 5 Checkpoints + Special Locations + Shortcuts/Bus Ban) */}
                {activeModal === 'map' && (
                  <div className="space-y-4">
                    {/* Group A: 本部上層（解謎每人多 +1 幣） */}
                    <section className="space-y-2">
                      <div className="flex items-center justify-between gap-2 px-0.5">
                        <h3 className="font-serif text-[13.5px] font-extrabold text-gold-200">
                          ⛰️ 本部上層（解謎每人多 +1 幣）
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
                            <span className="px-2 py-1 rounded-lg bg-gold-500/20 border border-gold-400/50 text-[11px] font-mono font-extrabold text-gold-200 shrink-0 tabular-nums">
                              +1 幣
                            </span>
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
                              8 分＋2 分逃生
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
                              <li>全村 5 間煙囪屋、每屋僅 4 個安全床位（共 20 床位），最後 1 分鐘截止入場。</li>
                              <li>同步握幣亮牌暗拍，價高者得；若同價則比較排隊籌號先後（小號優先）。</li>
                              <li>落選者擁有 2 分鐘逃生緩衝期，須迅速散入 1 號主幹道躲避。</li>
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
