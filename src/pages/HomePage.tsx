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
  BookOpen,
  ChevronDown,
  ChevronUp,
  Compass,
  Gift,
  MapPin,
  ShieldAlert,
} from 'lucide-react';

interface HomePageProps {
  twistUnlocked: boolean;
  justAwakened?: boolean;
  onDismissAwakenBanner?: () => void;
  onNavigate: (hash: string) => void;
}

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

const PACK_STAT_TILES = [
  { icon: '🍪', title: '初始 2 幣', sub: '個人自由流通' },
  { icon: '🃏', title: '技能限 3', sub: '滿額抽新棄舊' },
  { icon: '🎁', title: '禮物無限', sub: '商店高階道具' },
  { icon: '🪨', title: '煤炭 −5分', sub: '強制佔 1 格' },
  { icon: '👥', title: 'R1 固定5人', sub: 'R2 起自由組隊' },
  { icon: '🔴', title: '紅字指令', sub: '具強制約束力' },
];

const SHOP_NIGHT_TILES = [
  { icon: '🛍️', title: '雪具 6 幣', sub: '龐202 日間開' },
  { icon: '🏠', title: '5屋×4席', sub: '全場 20 床位' },
  { icon: '✊', title: '同步暗拍', sub: '同價比小籌號' },
  { icon: '🏃', title: '2m 緩衝', sub: '落選散入幹道' },
  { icon: '📸', title: '1x 閃光捕', sub: '拍照＋叫名' },
  { icon: '🔓', title: '破曉 15m', sub: 'Inno330 越獄' },
];

export const HomePage: React.FC<HomePageProps> = ({
  twistUnlocked,
  justAwakened = false,
  onDismissAwakenBanner,
  onNavigate,
}) => {
  const titleTapsRef = useRef<number[]>([]);

  const [selectedRound, setSelectedRound] = useState<RoundId>('r1');
  const [selectedPhase, setSelectedPhase] = useState<PhaseKind>('day');
  const [factionView, setFactionView] = useState<PlayerFactionView>('unknown');
  const [nightStatus, setNightStatus] = useState<PlayerNightStatus>('roaming');

  // Compact inline calculators
  const [calcTeamBig, setCalcTeamBig] = useState(true);
  const [calcUpperBonus, setCalcUpperBonus] = useState(false);
  const [calcWishPuzzle, setCalcWishPuzzle] = useState(false);
  const [calcPartsOwned, setCalcPartsOwned] = useState<0 | 1 | 2>(1);

  // Collapsible quick-reference accordions
  const [openAcc, setOpenAcc] = useState<string | null>(null);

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

  // Silent 5-tap gesture on main title -> Staff dashboard
  const handleTitleTap = () => {
    const now = Date.now();
    const recent = [...titleTapsRef.current.filter((ts) => now - ts <= 3000), now];
    titleTapsRef.current = recent;
    if (recent.length >= 5) {
      titleTapsRef.current = [];
      onNavigate('#/gm');
    }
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

  const toggleAcc = (id: string) => {
    audioFX.playTick();
    setOpenAcc((prev) => (prev === id ? null : id));
  };

  const cardClass = twistUnlocked ? 'pv-twist-card' : 'pv-gold-card';

  return (
    <div className="relative z-10 max-w-lg mx-auto px-3.5 pt-4 pb-10 space-y-3.5">
      {justAwakened && twistUnlocked && (
        <div className="rounded-2xl bg-gradient-to-r from-crimson-900/95 via-[#3d1124]/95 to-navy-900/95 border border-gold-400/70 px-3.5 py-2.5 flex items-center justify-between gap-2 shadow-lg pv-pop-in">
          <div className="text-xs font-extrabold text-gold-200 leading-snug">
            ⚡ 忘憂魔法失效！立即刮開銀卡確認陣營
          </div>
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

      {/* 1. Festive Polar Village Hero */}
      <section className={`rounded-2xl ${cardClass} p-4 text-center space-y-2.5 relative overflow-hidden`}>
        <div className="inline-flex items-center gap-1.5 text-[11px] font-bold tracking-[0.2em] text-gold-300">
          <span>🎄</span>
          <span>聖誕聯歡</span>
          <span>🎄</span>
        </div>

        <h1
          onClick={handleTitleTap}
          className="text-[28px] leading-tight font-extrabold tracking-wider text-gold-200 drop-shadow select-none"
        >
          {twistUnlocked ? '聖誕極地惡童感化村' : '聖誕極地山村'}
        </h1>

        <ChristmasGarlandDivider twistUnlocked={twistUnlocked} />

        <div>
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold border ${
              twistUnlocked
                ? 'bg-crimson-900/75 border-rose-400/55 text-rose-100'
                : 'bg-pine-950/85 border-gold-500/45 text-gold-200'
            }`}
          >
            {twistUnlocked ? '🦌 感化村決戰' : '❄️ 雪夜求生'}
          </span>
        </div>

        <div className={`grid ${twistUnlocked ? 'grid-cols-2' : 'grid-cols-1'} gap-2 pt-1`}>
          <button
            type="button"
            onClick={() => onNavigate('#/puzzles')}
            className="min-h-[44px] py-2.5 px-3 rounded-xl font-extrabold text-sm text-pine-950 bg-gradient-to-b from-gold-200 via-gold-400 to-gold-500 shadow-lg active:scale-[0.98]"
          >
            🧩 網頁謎題
          </button>
          {twistUnlocked && (
            <button
              type="button"
              onClick={() => onNavigate('#/score')}
              className="min-h-[44px] py-2.5 px-3 rounded-xl font-bold text-sm text-gold-200 bg-black/35 border border-gold-500/45 active:scale-[0.98]"
            >
              🧮 積分試算
            </button>
          )}
        </div>
      </section>

      {/* 2. Interactive "當刻行動" Panel */}
      <section className={`rounded-2xl ${cardClass} p-3.5 space-y-3`}>
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-extrabold text-gold-200 flex items-center gap-1.5">
            <Compass className="w-4 h-4 text-gold-400 shrink-0" />
            <span>當刻行動</span>
          </h2>
          <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-black/40 border border-gold-500/35 text-gold-300">
            ⏱ {activeStep.meetingClock}
          </span>
        </div>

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
        {twistUnlocked && (selectedRound === 'r3' || selectedRound === 'r4') && activeStep.phaseKind !== 'night' && (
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
          className="rounded-xl bg-black/40 border border-gold-500/35 p-3 space-y-2.5 pv-pop-in"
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
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setCalcTeamBig(false)}
                  className={`px-2 py-1 rounded-lg text-[11px] font-extrabold border ${
                    !calcTeamBig ? 'bg-gold-400 text-pine-950 border-gold-200' : 'bg-black/35 text-[#b5cdc3] border-white/15'
                  }`}
                >
                  👥 1–2人
                </button>
                <button
                  type="button"
                  onClick={() => setCalcTeamBig(true)}
                  className={`px-2 py-1 rounded-lg text-[11px] font-extrabold border ${
                    calcTeamBig ? 'bg-gold-400 text-pine-950 border-gold-200' : 'bg-black/35 text-[#b5cdc3] border-white/15'
                  }`}
                >
                  👥 3–5人
                </button>
                <button
                  type="button"
                  onClick={() => setCalcUpperBonus((v) => !v)}
                  className={`px-2 py-1 rounded-lg text-[11px] font-extrabold border ${
                    calcUpperBonus ? 'bg-emerald-400 text-pine-950 border-emerald-200' : 'bg-black/35 text-[#b5cdc3] border-white/15'
                  }`}
                >
                  ⛰️ 上山+1
                </button>
                {twistUnlocked && (selectedRound === 'r3' || selectedRound === 'r4') && (
                  <button
                    type="button"
                    onClick={() => setCalcWishPuzzle((v) => !v)}
                    className={`px-2 py-1 rounded-lg text-[11px] font-extrabold border ${
                      calcWishPuzzle ? 'bg-amber-400 text-pine-950 border-amber-200' : 'bg-black/35 text-[#b5cdc3] border-white/15'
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
      </section>

      {/* 3. Story Background (Icon Rows) */}
      {!twistUnlocked ? (
        <section className="rounded-2xl pv-gold-card p-3.5 space-y-2.5">
          <h2 className="text-sm font-extrabold text-gold-300">🎄 遊戲背景</h2>
          <div className="space-y-1.5 text-xs">
            <div className="rounded-xl bg-black/30 border border-white/10 px-3 py-2 flex items-center gap-2.5">
              <span className="text-lg shrink-0">❄️</span>
              <div className="min-w-0">
                <span className="font-extrabold text-gold-200">失憶受困</span>
                <span className="text-[#cde0d7]"> — 醒來身陷隔絕雪村</span>
              </div>
            </div>
            <div className="rounded-xl bg-black/30 border border-white/10 px-3 py-2 flex items-center gap-2.5">
              <span className="text-lg shrink-0">🦌</span>
              <div className="min-w-0">
                <span className="font-extrabold text-rose-300">溫迪哥夜巡</span>
                <span className="text-[#cde0d7]"> — 血腥老翁麾下入夜捕人</span>
              </div>
            </div>
            <div className="rounded-xl bg-black/30 border border-white/10 px-3 py-2 flex items-center gap-2.5">
              <span className="text-lg shrink-0">🔥</span>
              <div className="min-w-0">
                <span className="font-extrabold text-gold-200">煙囪屋求生</span>
                <span className="text-[#cde0d7]"> — 日間解謎賺幣，入夜搶床位逃離</span>
              </div>
            </div>
          </div>
        </section>
      ) : (
        <section className="rounded-2xl pv-twist-card p-3.5 space-y-3">
          <h2 className="text-sm font-extrabold text-rose-200">🎄 遊戲背景・真相解封</h2>

          <div className="space-y-1.5 text-xs">
            <div className="rounded-xl bg-black/35 border border-white/10 px-3 py-2 flex items-center gap-2.5">
              <span className="text-lg shrink-0">🎄</span>
              <div className="min-w-0">
                <span className="font-extrabold text-gold-200">惡童感化村</span>
                <span className="text-[#f0e0ec]"> — 聖誕老人以忘憂魔法收容壞細路</span>
              </div>
            </div>
            <div className="rounded-xl bg-black/35 border border-white/10 px-3 py-2 flex items-center gap-2.5">
              <span className="text-lg shrink-0">🦌</span>
              <div className="min-w-0">
                <span className="font-extrabold text-gold-200">神聖馴鹿隊</span>
                <span className="text-[#f0e0ec]"> — 溫迪哥實為守護結界的馴鹿隊</span>
              </div>
            </div>
            <div className="rounded-xl bg-black/35 border border-white/10 px-3 py-2 flex items-center gap-2.5">
              <span className="text-lg shrink-0">⚖️</span>
              <div className="min-w-0">
                <span className="font-extrabold text-rose-200">紅20 vs 藍10</span>
                <span className="text-[#f0e0ec]"> — 結界鬆動甦醒，終局佔點對決</span>
              </div>
            </div>
          </div>

          {/* Red vs Blue Visual Cards */}
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl bg-crimson-900/80 border border-rose-500/55 p-2.5">
              <div className="text-xs font-extrabold text-rose-200">🔴 紅隊・20人</div>
              <div className="text-[11px] text-rose-100/90 mt-0.5 leading-snug">拉低結界(−)・搶雪橇逃離</div>
            </div>
            <div className="rounded-xl bg-navy-900/85 border border-sky-400/55 p-2.5">
              <div className="text-xs font-extrabold text-sky-200">🔵 藍隊・10人</div>
              <div className="text-[11px] text-sky-100/90 mt-0.5 leading-snug">加固封印(＋)・守≥3點勝</div>
            </div>
          </div>

          {/* Compact Asymmetric Control Table */}
          <div className="space-y-1">
            <div className="text-[11px] font-extrabold text-gold-300">⚖️ 暗箱佔點倍率（初值 +1｜−5 至 +5）</div>
            {ASYMMETRIC_CONTROL_TABLE.map((row) => (
              <div
                key={row.role}
                className="rounded-lg bg-black/35 border border-white/10 px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px]"
              >
                <span className="font-bold text-gold-200 truncate">{row.role}</span>
                <span className="text-[#cbb8c6] shrink-0">{row.cost}</span>
                <span className="font-mono font-extrabold text-emerald-300 shrink-0">{row.effect.split('（')[0]}</span>
              </div>
            ))}
          </div>

          {/* Compact R4 Sled Seats */}
          <div className="rounded-xl bg-black/40 border border-gold-500/35 p-2.5 space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-extrabold text-gold-300">🛷 雪橇限額</span>
              <span className="text-[#dfd0da]">2部件（缺1補8幣）</span>
            </div>
            <div className="grid grid-cols-4 gap-1 text-center font-mono text-[11px]">
              <div className="rounded bg-white/5 py-1">
                <div className="text-[#a895a3]">0點</div>
                <div className="font-extrabold text-gold-300">3席</div>
              </div>
              <div className="rounded bg-white/5 py-1">
                <div className="text-[#a895a3]">1點</div>
                <div className="font-extrabold text-gold-300">8席</div>
              </div>
              <div className="rounded bg-white/5 py-1">
                <div className="text-[#a895a3]">2點</div>
                <div className="font-extrabold text-gold-300">14席</div>
              </div>
              <div className="rounded bg-crimson-800/75 py-1">
                <div className="text-rose-200">≥3點</div>
                <div className="font-extrabold text-white">無限</div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* 4. Collapsible Icon-Stat Rules */}
      <section className={`rounded-2xl ${cardClass} p-3.5 space-y-2`}>
        <h2 className="text-sm font-extrabold text-gold-300 flex items-center gap-1.5">
          <BookOpen className="w-4 h-4" />
          <span>規則速查</span>
        </h2>

        {/* Accordion 1: Starter Equipment & Cards */}
        <div className="rounded-xl bg-black/30 border border-white/10 overflow-hidden">
          <button
            type="button"
            onClick={() => toggleAcc('pack')}
            className="w-full px-3 py-2.5 flex items-center justify-between text-xs font-extrabold text-gold-200"
          >
            <span className="flex items-center gap-2">
              <Gift className="w-4 h-4 text-gold-400" />
              起始裝備與卡牌
            </span>
            {openAcc === 'pack' ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
          {openAcc === 'pack' && (
            <div className="px-3 pb-3 pt-2 border-t border-white/10 grid grid-cols-3 gap-1.5">
              {PACK_STAT_TILES.map((t) => (
                <div
                  key={t.title}
                  className="rounded-lg bg-pine-950/80 border border-white/10 p-2 text-center space-y-0.5"
                >
                  <div className="text-base leading-none">{t.icon}</div>
                  <div className="text-[11px] font-extrabold text-gold-200 leading-tight">{t.title}</div>
                  <div className="text-[10px] text-[#9bb8ab] leading-tight">{t.sub}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Accordion 2: Shop & Night Escape */}
        <div className="rounded-xl bg-black/30 border border-white/10 overflow-hidden">
          <button
            type="button"
            onClick={() => toggleAcc('shop')}
            className="w-full px-3 py-2.5 flex items-center justify-between text-xs font-extrabold text-gold-200"
          >
            <span className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-rose-400" />
              商店與夜逃
            </span>
            {openAcc === 'shop' ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
          {openAcc === 'shop' && (
            <div className="px-3 pb-3 pt-2 border-t border-white/10 grid grid-cols-3 gap-1.5">
              {SHOP_NIGHT_TILES.map((t) => (
                <div
                  key={t.title}
                  className="rounded-lg bg-pine-950/80 border border-white/10 p-2 text-center space-y-0.5"
                >
                  <div className="text-base leading-none">{t.icon}</div>
                  <div className="text-[11px] font-extrabold text-gold-200 leading-tight">{t.title}</div>
                  <div className="text-[10px] text-[#9bb8ab] leading-tight">{t.sub}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Accordion 3: Village Map */}
        <div className="rounded-xl bg-black/30 border border-white/10 overflow-hidden">
          <button
            type="button"
            onClick={() => toggleAcc('map')}
            className="w-full px-3 py-2.5 flex items-center justify-between text-xs font-extrabold text-gold-200"
          >
            <span className="flex items-center gap-2">
              <MapPin className="w-4 h-4 text-emerald-400" />
              山村輿圖
            </span>
            {openAcc === 'map' ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
          {openAcc === 'map' && (
            <div className="px-3 pb-3 pt-2 border-t border-white/10 space-y-1.5 text-xs">
              {INITIAL_CHECKPOINTS.map((cp) => (
                <div
                  key={cp.id}
                  className="rounded-lg bg-pine-950/80 border border-pine-700/70 px-2.5 py-1.5 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-[#edf6f2] text-xs">{cp.name}</div>
                    <div className="text-[11px] text-[#9bb8ab] truncate">{cp.location}</div>
                  </div>
                  {cp.id <= 2 && (
                    <span className="px-1.5 py-0.5 rounded bg-gold-500/20 border border-gold-400/45 text-[10px] font-extrabold text-gold-300 shrink-0">
                      ⛰️ +1幣
                    </span>
                  )}
                </div>
              ))}

              <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                <div className="rounded-lg bg-pine-900/85 border border-gold-500/35 px-2.5 py-1.5">
                  <div className="text-[11px] font-extrabold text-gold-200">🛍️ 炎公雪具</div>
                  <div className="text-[10px] text-[#b5cdc3]">龐萬倫 202・日間開</div>
                </div>
                <div className="rounded-lg bg-pine-900/85 border border-gold-500/35 px-2.5 py-1.5">
                  <div className="text-[11px] font-extrabold text-gold-200">
                    {twistUnlocked ? '🚨 反省室／🛷 雪橇' : '🚨 監獄反省室'}
                  </div>
                  <div className="text-[10px] text-[#b5cdc3]">
                    {twistUnlocked ? '大學站 Inno 330' : 'Inno 330・破曉15m越獄'}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-1.5 pt-0.5 text-center">
                <div className="rounded-lg bg-rose-950/60 border border-rose-500/35 p-1.5">
                  <div className="text-[11px] font-extrabold text-rose-200">🚌 嚴禁校巴</div>
                  <div className="text-[10px] text-rose-200/75">禁躲廁所</div>
                </div>
                <div className="rounded-lg bg-emerald-950/55 border border-emerald-500/35 p-1.5">
                  <div className="text-[11px] font-extrabold text-emerald-200">🌲 日開捷徑</div>
                  <div className="text-[10px] text-emerald-200/75">小橋/電梯/梯</div>
                </div>
                <div className="rounded-lg bg-pine-950/80 border border-gold-500/30 p-1.5">
                  <div className="text-[11px] font-extrabold text-gold-200">🛣️ 1號幹道</div>
                  <div className="text-[10px] text-[#9bb8ab]">日夜可步行</div>
                </div>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
