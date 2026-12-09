import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ASYMMETRIC_CONTROL_TABLE, INITIAL_CHECKPOINTS } from '../data/lore';
import {
  TIMELINE_STEPS,
  getPlayerNowGuide,
  type PhaseKind,
  type PlayerFactionView,
  type PlayerNightStatus,
  type RoundId,
} from '../data/handbook';
import { audioFX } from '../lib/audio';
import { ChristmasGarlandDivider } from '../components/ChristmasAtmosphere';
import {
  AlertTriangle,
  Backpack,
  BookOpen,
  ChevronRight,
  Compass,
  MapPin,
  X,
} from 'lucide-react';

interface HomePageProps {
  twistUnlocked: boolean;
  justAwakened?: boolean;
  onDismissAwakenBanner?: () => void;
  onNavigate: (hash: string) => void;
}

type HomeModalId = 'story' | 'now' | 'map' | 'rules' | null;

const ROUND_OPTIONS: { id: RoundId; short: string; lockedBeforeTwist: boolean }[] = [
  { id: 'r1', short: 'R1', lockedBeforeTwist: false },
  { id: 'r2', short: 'R2', lockedBeforeTwist: false },
  { id: 'twist', short: '真相', lockedBeforeTwist: true },
  { id: 'r3', short: 'R3', lockedBeforeTwist: true },
  { id: 'r4', short: 'R4', lockedBeforeTwist: true },
];

const STANDARD_PHASES: { kind: PhaseKind; label: string; emoji: string }[] = [
  { kind: 'day', label: '日', emoji: '☀️' },
  { kind: 'dusk1', label: '昏1', emoji: '🌇' },
  { kind: 'dusk2', label: '昏2', emoji: '🔥' },
  { kind: 'night', label: '夜', emoji: '🦌' },
  { kind: 'dawn', label: '曉', emoji: '🌅' },
];

const RULES_STAT_TILES = [
  { icon: '🍪', title: '初始 2 幣', sub: '個人自由流通' },
  { icon: '🃏', title: '技能限 3', sub: '滿額抽新棄舊' },
  { icon: '🎁', title: '禮物無限', sub: '商店高階道具' },
  { icon: '🪨', title: '煤炭 −5分', sub: '強制佔 1 格' },
  { icon: '🏠', title: '5屋×4席', sub: '全場 20 床位' },
  { icon: '🚌', title: '嚴禁校巴', sub: '全程徒步禁躲廁' },
];

function formatLivePhaseBadge(round: RoundId, phase: PhaseKind): string {
  const roundShort = ROUND_OPTIONS.find((r) => r.id === round)?.short ?? 'R1';
  if (round === 'twist' || phase === 'twist') return '真相・⚡ 魔法失效';
  if (phase === 'final1') return 'R4・🛷 0–15m';
  if (phase === 'final2') return 'R4・⏳ 15–35m';
  const phaseLabelMap: Record<string, string> = {
    day: '☀️ 日間',
    dusk1: '🌇 黃昏 1',
    dusk2: '🔥 黃昏 2',
    night: '🦌 夜間',
    dawn: '🌅 破曉',
  };
  return `${roundShort}・${phaseLabelMap[phase] ?? '☀️ 日間'}`;
}

export const HomePage: React.FC<HomePageProps> = ({
  twistUnlocked,
  justAwakened = false,
  onDismissAwakenBanner,
  onNavigate,
}) => {
  const titleTapsRef = useRef<number[]>([]);

  const [activeModal, setActiveModal] = useState<HomeModalId>(null);
  const [selectedRound, setSelectedRound] = useState<RoundId>('r1');
  const [selectedPhase, setSelectedPhase] = useState<PhaseKind>('day');
  const [factionView, setFactionView] = useState<PlayerFactionView>('unknown');
  const [nightStatus, setNightStatus] = useState<PlayerNightStatus>('roaming');

  // Compact inline calculators inside "當刻行動" modal
  const [calcTeamBig, setCalcTeamBig] = useState(true);
  const [calcUpperBonus, setCalcUpperBonus] = useState(false);
  const [calcWishPuzzle, setCalcWishPuzzle] = useState(false);
  const [calcPartsOwned, setCalcPartsOwned] = useState<0 | 1 | 2>(1);

  useEffect(() => {
    if (!twistUnlocked && (selectedRound === 'twist' || selectedRound === 'r3' || selectedRound === 'r4')) {
      setSelectedRound('r1');
      setSelectedPhase('day');
      setFactionView('unknown');
      setCalcWishPuzzle(false);
    }
  }, [twistUnlocked, selectedRound]);

  useEffect(() => {
    if (justAwakened && twistUnlocked) {
      setSelectedRound('twist');
      setSelectedPhase('twist');
    }
  }, [justAwakened, twistUnlocked]);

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
    setActiveModal(id);
  };

  const closeModal = () => {
    audioFX.playTick();
    setActiveModal(null);
  };

  const activeStep = useMemo(() => {
    const match = TIMELINE_STEPS.find(
      (s) => s.roundId === selectedRound && s.phaseKind === selectedPhase,
    );
    if (match) return match;
    return TIMELINE_STEPS.find((s) => s.roundId === selectedRound) ?? TIMELINE_STEPS[0];
  }, [selectedRound, selectedPhase]);

  const nowGuide = useMemo(
    () => getPlayerNowGuide(activeStep, twistUnlocked, factionView, nightStatus),
    [activeStep, twistUnlocked, factionView, nightStatus],
  );

  const visibleRoundOptions = useMemo(
    () => (twistUnlocked ? ROUND_OPTIONS : ROUND_OPTIONS.filter((opt) => !opt.lockedBeforeTwist)),
    [twistUnlocked],
  );

  const handleSelectRound = (r: RoundId) => {
    audioFX.unlock();
    audioFX.playTick();
    setSelectedRound(r);
    if (r === 'twist') {
      setSelectedPhase('twist');
    } else if (r === 'r4') {
      setSelectedPhase('final1');
    } else if (selectedPhase === 'twist' || selectedPhase === 'final1' || selectedPhase === 'final2') {
      setSelectedPhase('day');
    }
    if (r !== 'r3' && r !== 'r4') {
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
      subtitle: '裝備上限・商店・煙囪暗拍與夜逃',
    },
  };

  return (
    <div className="relative z-10 max-w-lg mx-auto px-3.5 pt-3 pb-4 space-y-2.5">
      {justAwakened && twistUnlocked && (
        <div className="rounded-2xl bg-gradient-to-r from-crimson-900/95 via-[#3d1124]/95 to-navy-900/95 border border-gold-400/70 px-3.5 py-2 flex items-center justify-between gap-2 shadow-lg pv-pop-in">
          <button
            type="button"
            onClick={() => openModal('story')}
            className="text-left text-xs font-extrabold text-gold-200 leading-snug"
          >
            ⚡ 忘憂魔法失效！立即刮開銀卡確認陣營（點擊查看真相）
          </button>
          {onDismissAwakenBanner && (
            <button
              type="button"
              onClick={onDismissAwakenBanner}
              aria-label="關閉提示"
              className="px-2 py-1 rounded-lg bg-white/10 text-xs font-bold text-gold-200 shrink-0"
            >
              ✕
            </button>
          )}
        </div>
      )}

      {/* 1. Compact Festive Polar Village Hero */}
      <section className={`rounded-2xl ${cardClass} px-4 py-3.5 text-center space-y-2 relative overflow-hidden`}>
        <div className="inline-flex items-center gap-1.5 text-[11px] font-bold tracking-[0.22em] text-gold-300">
          <span>🎄</span>
          <span>聖誕聯歡</span>
          <span>🎄</span>
        </div>

        <h1
          onClick={handleTitleTap}
          className="text-[26px] leading-tight font-extrabold tracking-wider text-gold-200 drop-shadow select-none"
        >
          {twistUnlocked ? '聖誕極地惡童感化村' : '聖誕極地山村'}
        </h1>

        <ChristmasGarlandDivider twistUnlocked={twistUnlocked} />

        <div>
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full text-xs font-extrabold border ${
              twistUnlocked
                ? 'bg-crimson-900/75 border-rose-400/55 text-rose-100'
                : 'bg-pine-950/85 border-gold-500/45 text-gold-200'
            }`}
          >
            {twistUnlocked ? '🦌 感化村決戰' : '❄️ 雪夜求生'}
          </span>
        </div>
      </section>

      {/* 2. Compact Live Phase Preview Strip (Tap -> Opens Full "當刻行動" Popup) */}
      <button
        type="button"
        onClick={() => openModal('now')}
        className={`w-full text-left rounded-2xl ${cardClass} px-3.5 py-2.5 space-y-2 active:scale-[0.985] transition-transform`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-gold-400/20 border border-gold-400/50 text-[11px] font-extrabold text-gold-200 shrink-0">
              {livePhaseLabel}
            </span>
            <span className="text-[11px] text-[#b8cfc5] truncate">{nowGuide.headline}</span>
          </div>
          <span className="inline-flex items-center gap-0.5 text-[11px] font-bold text-gold-300 shrink-0">
            <span>切換</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </span>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          {nowGuide.routeStatus.map((rt) => (
            <div
              key={rt.label}
              className={`rounded-lg px-1.5 py-1 text-center border flex items-center justify-center gap-1 text-[11px] font-extrabold ${
                rt.open
                  ? 'bg-emerald-950/55 border-emerald-500/35 text-emerald-100'
                  : 'bg-rose-950/60 border-rose-500/40 text-rose-100'
              }`}
            >
              <span className="truncate">{rt.label}</span>
              <span className="shrink-0">{rt.open ? '🟢' : '🔴'}</span>
            </div>
          ))}
        </div>
      </button>

      {/* 3. 2x2 Big Tactile Pop-Up Grid */}
      <section className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => openModal('story')}
          className={`rounded-2xl ${cardClass} p-3.5 text-left flex flex-col justify-between min-h-[126px] active:scale-[0.97] transition-transform relative overflow-hidden`}
        >
          <div className="flex items-start justify-between gap-1">
            <span className="w-10 h-10 rounded-xl bg-gold-400/15 border border-gold-400/40 flex items-center justify-center text-xl shadow-inner">
              📖
            </span>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-black/35 border border-gold-500/30 text-gold-300">
              {twistUnlocked ? '真相解封' : '必讀故事'}
            </span>
          </div>
          <div className="space-y-0.5 pt-2">
            <div className="text-sm font-extrabold text-gold-200 flex items-center justify-between">
              <span>遊戲背景</span>
              <BookOpen className="w-3.5 h-3.5 text-gold-400/80" />
            </div>
            <div className="text-[11px] text-[#a9c4b8] leading-snug">
              {twistUnlocked ? '感化村真相・紅藍目標' : '暴雪孤村・溫迪哥傳說'}
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => openModal('now')}
          className={`rounded-2xl ${cardClass} p-3.5 text-left flex flex-col justify-between min-h-[126px] active:scale-[0.97] transition-transform relative overflow-hidden`}
        >
          <div className="flex items-start justify-between gap-1">
            <span className="w-10 h-10 rounded-xl bg-emerald-400/15 border border-emerald-400/40 flex items-center justify-center text-xl shadow-inner">
              🧭
            </span>
            <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-black/35 border border-emerald-400/35 text-emerald-200">
              {ROUND_OPTIONS.find((r) => r.id === selectedRound)?.short ?? 'R1'}
            </span>
          </div>
          <div className="space-y-0.5 pt-2">
            <div className="text-sm font-extrabold text-gold-200 flex items-center justify-between">
              <span>當刻行動</span>
              <Compass className="w-3.5 h-3.5 text-emerald-300/85" />
            </div>
            <div className="text-[11px] text-[#a9c4b8] leading-snug">
              即時指引・解謎獎賞試算
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => openModal('map')}
          className={`rounded-2xl ${cardClass} p-3.5 text-left flex flex-col justify-between min-h-[126px] active:scale-[0.97] transition-transform relative overflow-hidden`}
        >
          <div className="flex items-start justify-between gap-1">
            <span className="w-10 h-10 rounded-xl bg-sky-400/15 border border-sky-400/40 flex items-center justify-center text-xl shadow-inner">
              🗺️
            </span>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-black/35 border border-sky-400/30 text-sky-200">
              5 處據點
            </span>
          </div>
          <div className="space-y-0.5 pt-2">
            <div className="text-sm font-extrabold text-gold-200 flex items-center justify-between">
              <span>山村輿圖</span>
              <MapPin className="w-3.5 h-3.5 text-sky-300/85" />
            </div>
            <div className="text-[11px] text-[#a9c4b8] leading-snug">
              上山+1幣・捷徑與禁區
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => openModal('rules')}
          className={`rounded-2xl ${cardClass} p-3.5 text-left flex flex-col justify-between min-h-[126px] active:scale-[0.97] transition-transform relative overflow-hidden`}
        >
          <div className="flex items-start justify-between gap-1">
            <span className="w-10 h-10 rounded-xl bg-rose-400/15 border border-rose-400/40 flex items-center justify-center text-xl shadow-inner">
              🎒
            </span>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-black/35 border border-rose-400/35 text-rose-200">
              重點速覽
            </span>
          </div>
          <div className="space-y-0.5 pt-2">
            <div className="text-sm font-extrabold text-gold-200 flex items-center justify-between">
              <span>規則速查</span>
              <Backpack className="w-3.5 h-3.5 text-rose-300/85" />
            </div>
            <div className="text-[11px] text-[#a9c4b8] leading-snug">
              裝備・雪具店・暗拍越獄
            </div>
          </div>
        </button>
      </section>

      {/* 4. Compact Bottom Quick-Action Row */}
      <div className={`grid ${twistUnlocked ? 'grid-cols-2' : 'grid-cols-1'} gap-2`}>
        <button
          type="button"
          onClick={() => onNavigate('#/puzzles')}
          className="min-h-[48px] py-2.5 px-3 rounded-2xl font-extrabold text-sm text-pine-950 bg-gradient-to-b from-gold-200 via-gold-400 to-gold-500 shadow-lg active:scale-[0.98] transition-transform"
        >
          📷 掃碼／輸入題碼
        </button>
        {twistUnlocked && (
          <button
            type="button"
            onClick={() => onNavigate('#/score')}
            className="min-h-[48px] py-2.5 px-3 rounded-2xl font-bold text-sm text-gold-200 bg-black/40 border border-gold-500/50 active:scale-[0.98] transition-transform"
          >
            🧮 積分試算
          </button>
        )}
      </div>

      {/* 5. Smooth Bottom-Sheet / Centered Pop-Up Modal */}
      {activeModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={modalMeta[activeModal].title}
          onClick={closeModal}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`w-full max-w-lg max-h-[86dvh] rounded-t-3xl sm:rounded-3xl overflow-hidden flex flex-col shadow-2xl pv-pop-in ${
              twistUnlocked
                ? 'bg-gradient-to-b from-[#1e1022] to-[#110a18] border-t sm:border border-rose-400/50'
                : 'bg-gradient-to-b from-[#102b21] to-[#081913] border-t sm:border border-gold-400/50'
            }`}
          >
            {/* Mobile drag handle indicator */}
            <div className="pt-2.5 pb-1 flex justify-center sm:hidden shrink-0">
              <div className="w-10 h-1 rounded-full bg-gold-400/40" />
            </div>

            {/* Sticky Modal Header */}
            <div className="sticky top-0 z-10 px-4 py-3 border-b border-white/10 flex items-center justify-between gap-2 bg-black/25 backdrop-blur-md shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="text-xl leading-none shrink-0">{modalMeta[activeModal].emoji}</span>
                <div className="min-w-0">
                  <h2 className="text-base font-extrabold text-gold-200 truncate">
                    {modalMeta[activeModal].title}
                  </h2>
                  <div className="text-[11px] text-[#9fbab0] truncate">{modalMeta[activeModal].subtitle}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={closeModal}
                aria-label="關閉視窗"
                className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 flex items-center justify-center text-gold-200 shrink-0 active:scale-95"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Scrollable Modal Body */}
            <div className="overflow-y-auto overscroll-contain px-4 py-3.5 pb-6 space-y-3.5 flex-1">
              {/* MODAL 1: 遊戲背景 (Detailed Immersive Story) */}
              {activeModal === 'story' && !twistUnlocked && (
                <div className="space-y-3">
                  <div className="rounded-2xl bg-black/35 border border-gold-500/35 p-3.5 space-y-2">
                    <div className="text-xs font-extrabold text-gold-300 tracking-wide">
                      ❄️ 序章・暴雪孤村與失去的記憶
                    </div>
                    <p className="text-[13px] leading-relaxed text-[#e6f2ec]">
                      刺骨寒風拍打著結霜的木窗，你在昏黃燭火與漫天暴雪中緩緩甦醒——腦海一片空白，既記不起自己的過去，也不知道為何會與這群陌生人一同流落於這座極寒暴雪籠罩的「極地山村」。四周大雪封山、通訊斷絕、與世隔絕，放眼望去盡是白茫茫的荒嶺與殘舊木屋，彷彿整座村落早已被世界徹底遺忘……
                    </p>
                  </div>

                  <div className="rounded-2xl bg-rose-950/45 border border-rose-500/35 p-3.5 space-y-2">
                    <div className="text-xs font-extrabold text-rose-300 tracking-wide">
                      🦌 陰影・血腥老翁與溫迪哥夜巡
                    </div>
                    <p className="text-[13px] leading-relaxed text-[#f3e3e6]">
                      山村之間流傳著令人不寒而慄的傳說：這片極寒之地由冷酷無情的「血腥老翁」暗中統治。每當夜幕降臨、寒風裡響起清脆而詭異的鈴鐺聲，長著發光鹿角的恐怖「溫迪哥部隊」便會傾巢而出，在漆黑的山道與巷弄間巡邏捕獵！凡是入夜後流落街頭、未能躲進安全屋簷下的人，一經溫迪哥發現即會當場被捕，押送往大學站旁的「監獄反省室」嚴加看管。
                    </p>
                  </div>

                  <div className="rounded-2xl bg-black/35 border border-gold-500/35 p-3.5 space-y-2">
                    <div className="text-xs font-extrabold text-gold-300 tracking-wide">
                      🔥 生路・日間解謎與煙囪屋求生
                    </div>
                    <p className="text-[13px] leading-relaxed text-[#e6f2ec]">
                      黑夜來臨前，白晝是你們唯一的喘息與生機。你們必須於日間冒險探索山村五處據點，聯手破解前人遺留的機關與謎題，賺取「薑餅幣」、神秘技能卡與失落線索，並前往「炎公雪具」添置保命道具。每逢黃昏，全村唯有五間「煙囪屋」會點燃溫暖爐火，每屋卻僅有四個床位——唯有及早趕往競投僅有的溫暖席位，方能在漫漫寒夜中存活下來！
                    </p>
                  </div>

                  <div className="rounded-2xl bg-emerald-950/40 border border-emerald-500/35 p-3.5 space-y-2">
                    <div className="text-xs font-extrabold text-emerald-300 tracking-wide">
                      🧭 懸念・拼湊真相，逃離極地山村
                    </div>
                    <p className="text-[13px] leading-relaxed text-[#e2f2ea]">
                      散落在山村各處的殘破報紙與零散線索，正悄悄勾勒出一個被掩蓋已久的秘密。活過寒夜、善用每一次合作與交易，在真假難辨的傳聞裡逐步拼湊失去的記憶，找出逃離極地山村的方法！
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => openModal('now')}
                    className="w-full py-2.5 rounded-xl bg-gold-400 text-pine-950 font-extrabold text-xs shadow active:scale-[0.98]"
                  >
                    🧭 立即查看「當刻行動」指引
                  </button>
                </div>
              )}

              {activeModal === 'story' && twistUnlocked && (
                <div className="space-y-3">
                  <div className="rounded-2xl bg-black/40 border border-gold-400/45 p-3.5 space-y-2">
                    <div className="text-xs font-extrabold text-gold-300 tracking-wide">
                      🎄 真相揭曉・極地惡童感化村
                    </div>
                    <p className="text-[13px] leading-relaxed text-[#f2e8f0]">
                      忘憂魔法徹底失效！這裡從來不是「血腥老翁」的牢籠，而是慈悲的聖誕老人親手建立的「極地惡童感化村」，專門收容史上最頑劣的壞細路。聖誕老人不忍懲罰，便施展溫柔的「忘憂魔法」抹去眾人的惡行記憶，希望讓大家在雪村互助求生之中重新學懂善良與合作。
                    </p>
                  </div>

                  <div className="rounded-2xl bg-black/40 border border-rose-400/40 p-3.5 space-y-2">
                    <div className="text-xs font-extrabold text-rose-300 tracking-wide">
                      🦌 結界鬆動・神聖馴鹿巡邏隊
                    </div>
                    <p className="text-[13px] leading-relaxed text-[#f2e8f0]">
                      然而今年魔力減弱、封印結界日漸鬆動！你們聞風喪膽的「溫迪哥部隊」，實為對聖誕老人忠心耿耿的「神聖馴鹿巡邏隊」；而你們日間在五處據點破解的謎題，竟一直在悄悄削弱並破壞鎮壓感化村的守護結界！隨著記憶湧回，全村 30 人正式分裂為兩大陣營：
                    </p>
                  </div>

                  {/* Red vs Blue Faction Cards */}
                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-2xl bg-crimson-900/80 border border-rose-400/60 p-3 space-y-1">
                      <div className="text-xs font-extrabold text-rose-200">🔴 紅隊「壞細路」</div>
                      <div className="text-[11px] font-bold text-gold-200">20 名玩家</div>
                      <p className="text-[11px] text-rose-100/90 leading-relaxed">
                        拒絕感化！拉低各據點結界（−）以破壞封印、擴充雪橇席位，並於 Round 4 湊齊 2 部件逃離感化村！
                      </p>
                    </div>
                    <div className="rounded-2xl bg-navy-900/85 border border-sky-400/60 p-3 space-y-1">
                      <div className="text-xs font-extrabold text-sky-200">🔵 藍隊「洗心者」</div>
                      <div className="text-[11px] font-bold text-gold-200">10 名玩家</div>
                      <p className="text-[11px] text-sky-100/90 leading-relaxed">
                        決心改過！憑獨狼高倍率加成游擊加固封印（＋），終局守住 ≥3 個據點（&gt;0）即全員勝利！
                      </p>
                    </div>
                  </div>

                  {/* Asymmetric Area Control Table */}
                  <div className="rounded-2xl bg-black/40 border border-gold-500/35 p-3 space-y-2">
                    <div className="text-xs font-extrabold text-gold-300">
                      ⚖️ 暗箱佔點效率表（各點初值 +1｜範圍 −5 至 +5）
                    </div>
                    <div className="space-y-1.5">
                      {ASYMMETRIC_CONTROL_TABLE.map((row) => (
                        <div
                          key={row.role}
                          className="rounded-xl bg-white/[0.04] border border-white/10 px-2.5 py-2 space-y-0.5 text-[11px]"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-extrabold text-gold-200">{row.role}</span>
                            <span className="font-mono font-extrabold text-emerald-300 shrink-0">{row.effect}</span>
                          </div>
                          <div className="flex items-center justify-between gap-2 text-[#cbb8c6]">
                            <span>代價：{row.cost}</span>
                          </div>
                          <div className="text-[10px] text-[#a594a3]">{row.note}</div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Round 4 Sled Dynamic Seats */}
                  <div className="rounded-2xl bg-black/45 border border-gold-400/40 p-3 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-extrabold text-gold-300">🛷 Round 4 極地雪橇動態座位</span>
                      <span className="text-[11px] text-[#dfd0da]">2 部件（缺 1 補 8 幣）</span>
                    </div>
                    <div className="grid grid-cols-4 gap-1.5 text-center font-mono text-[11px]">
                      <div className="rounded-lg bg-white/5 py-1.5 border border-white/10">
                        <div className="text-[#a895a3]">紅佔 0 點</div>
                        <div className="font-extrabold text-gold-300">3 席</div>
                      </div>
                      <div className="rounded-lg bg-white/5 py-1.5 border border-white/10">
                        <div className="text-[#a895a3]">紅佔 1 點</div>
                        <div className="font-extrabold text-gold-300">8 席</div>
                      </div>
                      <div className="rounded-lg bg-white/5 py-1.5 border border-white/10">
                        <div className="text-[#a895a3]">紅佔 2 點</div>
                        <div className="font-extrabold text-gold-300">14 席</div>
                      </div>
                      <div className="rounded-lg bg-crimson-800/80 py-1.5 border border-rose-400/50">
                        <div className="text-rose-200">紅佔 ≥3 點</div>
                        <div className="font-extrabold text-white">無限席</div>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setActiveModal(null);
                      onNavigate('#/score');
                    }}
                    className="w-full py-2.5 rounded-xl bg-gold-400 text-pine-950 font-extrabold text-xs shadow active:scale-[0.98]"
                  >
                    🧮 前往「終局積分試算」
                  </button>
                </div>
              )}

              {/* MODAL 2: 當刻行動 (Full Interactive Phase Guide + Mini-Calculators) */}
              {activeModal === 'now' && (
                <div className="space-y-3">
                  {/* Compact 2-Row Selector: Rounds + Phases */}
                  <div className="space-y-1.5">
                    <div className={`grid ${twistUnlocked ? 'grid-cols-5' : 'grid-cols-2'} gap-1.5`}>
                      {visibleRoundOptions.map((opt) => {
                        const active = selectedRound === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => handleSelectRound(opt.id)}
                            className={`min-h-[38px] py-1.5 px-2 rounded-xl text-xs font-extrabold border transition-all active:scale-[0.97] ${
                              active
                                ? twistUnlocked && opt.lockedBeforeTwist
                                  ? 'bg-gradient-to-b from-rose-500 to-crimson-700 text-white border-rose-300 shadow'
                                  : 'bg-gold-400 text-pine-950 border-gold-200 shadow'
                                : 'bg-pine-950/75 text-[#d7e8e0] border-gold-500/25'
                            }`}
                          >
                            {opt.short}
                          </button>
                        );
                      })}
                    </div>

                    {selectedRound !== 'twist' &&
                      (selectedRound === 'r4' ? (
                        <div className="grid grid-cols-2 gap-1.5">
                          {[
                            { kind: 'final1' as PhaseKind, label: '🛷 0–15m' },
                            { kind: 'final2' as PhaseKind, label: '⏳ 15–35m' },
                          ].map((p) => (
                            <button
                              key={p.kind}
                              type="button"
                              onClick={() => {
                                audioFX.playTick();
                                setSelectedPhase(p.kind);
                              }}
                              className={`min-h-[38px] py-1.5 px-2 rounded-xl text-xs font-extrabold border ${
                                selectedPhase === p.kind
                                  ? 'bg-gold-400 text-pine-950 border-gold-200'
                                  : 'bg-black/35 text-[#d7e8e0] border-white/15'
                              }`}
                            >
                              {p.label}
                            </button>
                          ))}
                        </div>
                      ) : (
                        <div className="grid grid-cols-5 gap-1">
                          {STANDARD_PHASES.map((p) => {
                            const active = selectedPhase === p.kind;
                            return (
                              <button
                                key={p.kind}
                                type="button"
                                onClick={() => {
                                  audioFX.playTick();
                                  setSelectedPhase(p.kind);
                                }}
                                className={`min-h-[42px] py-1 px-0.5 rounded-xl text-[11px] font-extrabold border flex flex-col items-center justify-center leading-tight ${
                                  active
                                    ? 'bg-gold-400 text-pine-950 border-gold-200 shadow'
                                    : 'bg-pine-950/75 text-[#c7dbd2] border-gold-500/20'
                                }`}
                              >
                                <span className="text-sm leading-none">{p.emoji}</span>
                                <span className="mt-0.5">{p.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      ))}
                  </div>

                  {/* Contextual Sub-Selector: Night Status */}
                  {activeStep.phaseKind === 'night' && (!activeStep.isTwistOrAfter || twistUnlocked) && (
                    <div className="grid grid-cols-3 gap-1.5">
                      {[
                        { id: 'housed' as const, label: '🔥 留宿' },
                        { id: 'roaming' as const, label: '🏃 遊蕩' },
                        { id: 'jailed' as const, label: '🚨 押送中' },
                      ].map((st) => (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => {
                            audioFX.playTick();
                            setNightStatus(st.id);
                          }}
                          className={`min-h-[36px] py-1.5 px-1.5 rounded-xl text-xs font-extrabold border ${
                            nightStatus === st.id
                              ? 'bg-crimson-700 text-white border-rose-300'
                              : 'bg-black/35 text-[#d7e8e0] border-white/15'
                          }`}
                        >
                          {st.label}
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Contextual Sub-Selector: Post-Twist Faction */}
                  {twistUnlocked &&
                    (selectedRound === 'r3' || selectedRound === 'r4') &&
                    activeStep.phaseKind !== 'night' && (
                      <div className="grid grid-cols-3 gap-1.5">
                        {[
                          { id: 'unknown' as const, label: '✨ 通用', cls: 'bg-gold-400 text-pine-950 border-gold-200' },
                          { id: 'red' as const, label: '🔴 紅隊', cls: 'bg-crimson-700 text-white border-rose-300' },
                          { id: 'blue' as const, label: '🔵 藍隊', cls: 'bg-navy-700 text-white border-sky-300' },
                        ].map((f) => (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => {
                              audioFX.playTick();
                              setFactionView(f.id);
                            }}
                            className={`min-h-[36px] py-1.5 px-1.5 rounded-xl text-xs font-extrabold border ${
                              factionView === f.id ? f.cls : 'bg-black/35 text-[#d7e8e0] border-white/15'
                            }`}
                          >
                            {f.label}
                          </button>
                        ))}
                      </div>
                    )}

                  {/* Dynamic Action Card Output */}
                  <div
                    className="rounded-2xl bg-black/40 border border-gold-500/35 p-3 space-y-2.5 pv-pop-in"
                    key={`${activeStep.id}-${factionView}-${nightStatus}-${twistUnlocked}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-extrabold text-sm text-gold-200 leading-snug">{nowGuide.headline}</div>
                      <span className="shrink-0 px-2 py-0.5 rounded-md bg-gold-500/20 border border-gold-400/40 text-[10px] font-bold text-gold-200">
                        {nowGuide.moodBadge}
                      </span>
                    </div>

                    {/* 3-Column Route / Facility Status Badge Grid */}
                    <div className="grid grid-cols-3 gap-1.5">
                      {nowGuide.routeStatus.map((rt) => (
                        <div
                          key={rt.label}
                          className={`rounded-lg px-1.5 py-1.5 text-center border flex flex-col items-center justify-center gap-0.5 ${
                            rt.open
                              ? 'bg-emerald-950/55 border-emerald-500/35 text-emerald-100'
                              : 'bg-rose-950/60 border-rose-500/40 text-rose-100'
                          }`}
                        >
                          <div className="text-[11px] font-extrabold leading-tight flex items-center gap-1">
                            <span>{rt.label}</span>
                            <span>{rt.open ? '🟢' : '🔴'}</span>
                          </div>
                          <div className="text-[10px] opacity-80 leading-none">{rt.detail}</div>
                        </div>
                      ))}
                    </div>

                    {/* Key Actions */}
                    <div className="space-y-1.5">
                      {nowGuide.actions.map((act, idx) => (
                        <div
                          key={idx}
                          className="rounded-lg bg-white/[0.04] px-2.5 py-1.5 text-xs leading-snug text-[#eef6f2] font-medium"
                        >
                          {act}
                        </div>
                      ))}
                    </div>

                    {/* Compact Daytime Reward Calc */}
                    {activeStep.phaseKind === 'day' && (!activeStep.isTwistOrAfter || twistUnlocked) && (
                      <div className="rounded-xl bg-pine-950/90 border border-gold-500/30 p-2.5 space-y-2">
                        <div className="text-[11px] font-bold text-gold-300">🪙 解謎通關獎賞試算</div>
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => setCalcTeamBig(false)}
                            className={`px-2 py-1 rounded-lg text-[11px] font-extrabold border ${
                              !calcTeamBig
                                ? 'bg-gold-400 text-pine-950 border-gold-200'
                                : 'bg-black/35 text-[#b5cdc3] border-white/15'
                            }`}
                          >
                            👥 1–2人
                          </button>
                          <button
                            type="button"
                            onClick={() => setCalcTeamBig(true)}
                            className={`px-2 py-1 rounded-lg text-[11px] font-extrabold border ${
                              calcTeamBig
                                ? 'bg-gold-400 text-pine-950 border-gold-200'
                                : 'bg-black/35 text-[#b5cdc3] border-white/15'
                            }`}
                          >
                            👥 3–5人
                          </button>
                          <button
                            type="button"
                            onClick={() => setCalcUpperBonus((v) => !v)}
                            className={`px-2 py-1 rounded-lg text-[11px] font-extrabold border ${
                              calcUpperBonus
                                ? 'bg-emerald-400 text-pine-950 border-emerald-200'
                                : 'bg-black/35 text-[#b5cdc3] border-white/15'
                            }`}
                          >
                            ⛰️ 上山+1
                          </button>
                          {twistUnlocked && (selectedRound === 'r3' || selectedRound === 'r4') && (
                            <button
                              type="button"
                              onClick={() => setCalcWishPuzzle((v) => !v)}
                              className={`px-2 py-1 rounded-lg text-[11px] font-extrabold border ${
                                calcWishPuzzle
                                  ? 'bg-amber-400 text-pine-950 border-amber-200'
                                  : 'bg-black/35 text-[#b5cdc3] border-white/15'
                              }`}
                            >
                              💰 願力題
                            </button>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {rewardChips.map((chip) => (
                            <span
                              key={chip}
                              className="px-2 py-1 rounded-md bg-black/45 border border-gold-500/30 text-[11px] font-extrabold text-gold-200"
                            >
                              {chip}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Compact R4 Sled Boarding Cost Calc */}
                    {(activeStep.phaseKind === 'final1' || activeStep.phaseKind === 'final2') && twistUnlocked && (
                      <div className="rounded-xl bg-black/50 border border-rose-400/40 p-2.5 space-y-2">
                        <div className="text-[11px] font-bold text-rose-200">🛷 雪橇登車補幣計算</div>
                        <div className="grid grid-cols-3 gap-1.5">
                          {([0, 1, 2] as const).map((cnt) => (
                            <button
                              key={cnt}
                              type="button"
                              onClick={() => setCalcPartsOwned(cnt)}
                              className={`py-1.5 rounded-lg text-xs font-extrabold border ${
                                calcPartsOwned === cnt
                                  ? 'bg-crimson-700 text-white border-rose-300'
                                  : 'bg-black/40 text-[#d6c5d2] border-white/15'
                              }`}
                            >
                              🛷 {cnt} 部件
                            </button>
                          ))}
                        </div>
                        <div className="text-xs font-extrabold text-gold-200 bg-black/40 rounded-lg px-2.5 py-1.5 text-center">
                          {sledCostCoins === 0 ? '✅ 免費驗票領順位籌' : `🍪 補繳 ${sledCostCoins} 幣即可驗票登車`}
                        </div>
                      </div>
                    )}

                    {/* Warnings */}
                    {nowGuide.warnings.length > 0 && (
                      <div className="rounded-lg bg-rose-950/60 border border-rose-500/35 px-2.5 py-2 space-y-1">
                        {nowGuide.warnings.map((w, i) => (
                          <div key={i} className="flex items-start gap-1.5 text-[11px] text-rose-200 leading-snug">
                            <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
                            <span>{w}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Tips & Quick Fact */}
                    <div className="text-[11px] text-[#b4ccc2] space-y-1 pt-1 border-t border-white/10">
                      {nowGuide.tips.map((t, i) => (
                        <div key={i}>{t}</div>
                      ))}
                      <div className="text-gold-300/95 font-bold">{nowGuide.quickFact}</div>
                    </div>
                  </div>
                </div>
              )}

              {/* MODAL 3: 山村輿圖 (Full CUHK 5 Checkpoints + Special Locations + Shortcuts/Bus Ban) */}
              {activeModal === 'map' && (
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <div className="text-xs font-extrabold text-gold-300">
                      📍 五處據點（日間解謎・黃昏煙囪屋暗拍）
                    </div>
                    {INITIAL_CHECKPOINTS.map((cp) => (
                      <div
                        key={cp.id}
                        className="rounded-xl bg-black/35 border border-gold-500/25 px-3 py-2.5 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="font-extrabold text-[#edf6f2] text-xs">{cp.name}</div>
                          <div className="text-[11px] text-[#a5c0b4] mt-0.5 leading-snug">{cp.location}</div>
                        </div>
                        {cp.id <= 2 && (
                          <span className="px-2 py-1 rounded-lg bg-gold-500/20 border border-gold-400/50 text-[10px] font-extrabold text-gold-200 shrink-0">
                            ⛰️ 上山 +1 幣
                          </span>
                        )}
                      </div>
                    ))}
                  </div>

                  {/* Special Facilities */}
                  <div className="space-y-1.5">
                    <div className="text-xs font-extrabold text-gold-300">🏛️ 特殊地標</div>
                    <div className="rounded-xl bg-pine-900/75 border border-gold-500/35 p-3 space-y-1">
                      <div className="text-xs font-extrabold text-gold-200">
                        🛍️ 商店「炎公雪具」・龐萬倫學生中心 202 室
                      </div>
                      <div className="text-[11px] text-[#c2d8ce] leading-relaxed">
                        位於崇基湖畔；僅於日間營業，黃昏一到即封館。發售紅、綠、紫三色高階禮物袋（每袋 6 幣）。
                      </div>
                    </div>

                    <div className="rounded-xl bg-pine-900/75 border border-gold-500/35 p-3 space-y-1">
                      <div className="text-xs font-extrabold text-gold-200">
                        {twistUnlocked
                          ? '🚨 反省室 ／ 🛷 極地雪橇終點・大學站 Inno 330'
                          : '🚨 監獄反省室・大學站廣場至 Inno 330'}
                      </div>
                      <div className="text-[11px] text-[#c2d8ce] leading-relaxed">
                        {twistUnlocked
                          ? '夜間被捕押送至此，破曉首 15 分鐘開放越獄；Round 4 終局決戰於此驗票登乘極地雪橇！'
                          : '夜間流落街頭被捕者將被押送至此看管；破曉起首 15 分鐘為越獄空窗期，可解題自救或待同伴營救。'}
                      </div>
                    </div>
                  </div>

                  {/* Official Shortcuts & Bus Ban */}
                  <div className="space-y-1.5">
                    <div className="text-xs font-extrabold text-gold-300">🧭 官方捷徑與交通禁令</div>
                    <div className="grid grid-cols-1 gap-1.5 text-xs">
                      <div className="rounded-xl bg-emerald-950/55 border border-emerald-500/35 px-3 py-2">
                        <div className="font-extrabold text-emerald-200">🌲 官方日間捷徑（日間開放・入夜封鎖）</div>
                        <div className="text-[11px] text-emerald-100/85 mt-0.5 leading-snug">
                          小橋流水、善衡／范克廉電梯與指定連接階梯僅供日間使用，黃昏暗拍後全面禁止通行。
                        </div>
                      </div>
                      <div className="rounded-xl bg-black/35 border border-gold-500/30 px-3 py-2">
                        <div className="font-extrabold text-gold-200">🛣️ 1 號主幹道（日夜全天候開放）</div>
                        <div className="text-[11px] text-[#b8cfc5] mt-0.5 leading-snug">
                          全場日夜皆可合法步行通行；夜間躲避追捕時請留意路面安全。
                        </div>
                      </div>
                      <div className="rounded-xl bg-rose-950/60 border border-rose-500/40 px-3 py-2">
                        <div className="font-extrabold text-rose-200">🚌 嚴禁乘搭校巴與違規躲藏</div>
                        <div className="text-[11px] text-rose-100/85 mt-0.5 leading-snug">
                          活動全程嚴禁乘搭中大校巴或任何交通工具；夜間嚴禁躲進洗手間或未開放建築物內。
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* MODAL 4: 規則速查 (3x2 Icon Stat Tiles + Shop / Auction / Night & Jailbreak Cards) */}
              {activeModal === 'rules' && (
                <div className="space-y-3">
                  {/* 3x2 Icon Stat Tiles */}
                  <div className="grid grid-cols-3 gap-1.5">
                    {RULES_STAT_TILES.map((t) => (
                      <div
                        key={t.title}
                        className="rounded-xl bg-black/40 border border-gold-500/30 p-2.5 text-center space-y-1"
                      >
                        <div className="text-lg leading-none">{t.icon}</div>
                        <div className="text-[11px] font-extrabold text-gold-200 leading-tight">{t.title}</div>
                        <div className="text-[10px] text-[#9fbab0] leading-tight">{t.sub}</div>
                      </div>
                    ))}
                  </div>

                  {/* Shop: 炎公雪具 三色袋 */}
                  <div className="rounded-2xl bg-black/35 border border-gold-500/35 p-3 space-y-1.5">
                    <div className="text-xs font-extrabold text-gold-200 flex items-center justify-between">
                      <span>🛍️ 龐萬倫 202「炎公雪具」三色禮物袋</span>
                      <span className="font-mono text-[11px] text-gold-300">6 幣／袋</span>
                    </div>
                    <p className="text-[11px] text-[#cfe2d9] leading-relaxed">
                      僅於日間營業、黃昏準時封館。高階禮物卡不佔手牌上限：
                    </p>
                    <div className="grid grid-cols-3 gap-1.5 text-center text-[11px] font-bold">
                      <div className="rounded-lg bg-rose-950/60 border border-rose-500/40 py-1.5 text-rose-200">
                        🔴 紅袋・進攻干擾
                      </div>
                      <div className="rounded-lg bg-emerald-950/60 border border-emerald-500/40 py-1.5 text-emerald-200">
                        🟢 綠袋・防禦保命
                      </div>
                      <div className="rounded-lg bg-purple-950/60 border border-purple-400/40 py-1.5 text-purple-200">
                        🟣 紫袋・情報特殊
                      </div>
                    </div>
                  </div>

                  {/* Chimney House Dusk Auction */}
                  <div className="rounded-2xl bg-black/35 border border-gold-500/35 p-3 space-y-1.5">
                    <div className="text-xs font-extrabold text-gold-200">🔥 煙囪屋黃昏暗拍（8m＋2m 緩衝）</div>
                    <ul className="text-[11px] text-[#cfe2d9] leading-relaxed space-y-1 list-disc pl-4">
                      <li>全村 5 間煙囪屋、每屋僅 4 個安全床位（共 20 席），最後 1 分鐘截止入場。</li>
                      <li>採用同步出價暗拍，價高者得；若同價則比較入場先後（小籌號優先）。</li>
                      <li>落選者擁有 2 分鐘逃生緩衝期，須迅速散入 1 號主幹道躲避。</li>
                    </ul>
                  </div>

                  {/* Night Capture & Jailbreak */}
                  <div className="rounded-2xl bg-rose-950/45 border border-rose-500/35 p-3 space-y-1.5">
                    <div className="text-xs font-extrabold text-rose-200">🦌 夜間「拍照＋叫名」與監獄越獄</div>
                    <ul className="text-[11px] text-[#f0dde2] leading-relaxed space-y-1 list-disc pl-4">
                      <li>夜間巡邏 10 分鐘：以 1x 焦距閃光燈「拍照＋叫名」即算捕獲，不可奔跑推撞。</li>
                      <li>被捕者須立即步行前往大學站 Inno 330 反省室報到。</li>
                      <li>破曉起首 15 分鐘為越獄空窗期，可於反省室解題自救或等待同伴前來營救！</li>
                    </ul>
                  </div>

                  {/* Teaming & Red Text Rules */}
                  <div className="rounded-2xl bg-black/35 border border-white/15 p-3 space-y-1">
                    <div className="text-xs font-extrabold text-gold-200">👥 組隊規則與紅字指令</div>
                    <p className="text-[11px] text-[#c7dcd2] leading-relaxed">
                      Round 1 固定 5 人一隊探索；Round 2 起全面開放自由組隊、拆夥與私下交易薑餅幣／道具。凡道具卡上印有「紅字指令」者均具強制約束力。
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
