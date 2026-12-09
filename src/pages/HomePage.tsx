import React, { useMemo, useState } from 'react';
import {
  ASYMMETRIC_CONTROL_TABLE,
  INITIAL_CHECKPOINTS,
  SPECIAL_LOCATIONS,
} from '../data/lore';
import {
  TIMELINE_STEPS,
  getPlayerNowGuide,
  type PhaseKind,
  type PlayerFactionView,
  type PlayerNightStatus,
  type RoundId,
} from '../data/handbook';
import { verifyTwistCode } from '../lib/prng';
import { audioFX } from '../lib/audio';
import { ChristmasGarlandDivider } from '../components/ChristmasAtmosphere';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Compass,
  Gift,
  Lock,
  MapPin,
  ShieldAlert,
  Sparkles,
  Unlock,
} from 'lucide-react';

interface HomePageProps {
  twistUnlocked: boolean;
  onUnlockTwist: () => void;
  onRelockTwist: () => void;
  onNavigate: (hash: string) => void;
}

const ROUND_OPTIONS: { id: RoundId; label: string; short: string; lockedBeforeTwist: boolean }[] = [
  { id: 'r1', label: '第一回合', short: 'R1', lockedBeforeTwist: false },
  { id: 'r2', label: '第二回合', short: 'R2', lockedBeforeTwist: false },
  { id: 'twist', label: '中場反轉', short: '反轉', lockedBeforeTwist: true },
  { id: 'r3', label: '第三回合', short: 'R3', lockedBeforeTwist: true },
  { id: 'r4', label: '第四回合', short: 'R4', lockedBeforeTwist: true },
];

const STANDARD_PHASES: { kind: PhaseKind; label: string; emoji: string }[] = [
  { kind: 'day', label: '日間', emoji: '☀️' },
  { kind: 'dusk1', label: '黃昏1報到', emoji: '🌇' },
  { kind: 'dusk2', label: '黃昏2暗拍', emoji: '🔥' },
  { kind: 'night', label: '夜間', emoji: '🦌' },
  { kind: 'dawn', label: '破曉', emoji: '🌅' },
];

export const HomePage: React.FC<HomePageProps> = ({
  twistUnlocked,
  onUnlockTwist,
  onRelockTwist,
  onNavigate,
}) => {
  const [codeInput, setCodeInput] = useState('');
  const [codeErr, setCodeErr] = useState(false);

  // Interactive "What can I do RIGHT NOW?" selector state
  const [selectedRound, setSelectedRound] = useState<RoundId>('r1');
  const [selectedPhase, setSelectedPhase] = useState<PhaseKind>('day');
  const [factionView, setFactionView] = useState<PlayerFactionView>('unknown');
  const [nightStatus, setNightStatus] = useState<PlayerNightStatus>('roaming');

  // Inline mini-calculators for outdoor convenience
  const [calcTeamBig, setCalcTeamBig] = useState(true); // 3-5 vs 1-2
  const [calcUpperBonus, setCalcUpperBonus] = useState(false); // 據點 1-2 +1 幣
  const [calcWishPuzzle, setCalcWishPuzzle] = useState(false); // R3-4 願力匯聚
  const [calcPartsOwned, setCalcPartsOwned] = useState<0 | 1 | 2>(1);

  // Collapsible encyclopedia sections
  const [openAcc, setOpenAcc] = useState<string | null>('map');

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

  const handleTwistSubmit = () => {
    audioFX.unlock();
    if (verifyTwistCode(codeInput)) {
      setCodeErr(false);
      setCodeInput('');
      audioFX.playTwistReveal();
      navigator.vibrate?.([30, 40, 80]);
      onUnlockTwist();
      setSelectedRound('twist');
      setSelectedPhase('twist');
    } else {
      setCodeErr(true);
      audioFX.playError();
    }
  };

  // Reward mini-calc output
  const rewardSummary = useMemo(() => {
    const isWish = calcWishPuzzle && twistUnlocked && (selectedRound === 'r3' || selectedRound === 'r4');
    const bonus = calcUpperBonus ? 1 : 0;
    if (isWish) {
      return calcTeamBig
        ? `全隊共 32 幣${bonus ? '（另每人 +1 上山幣）' : ''} ＋ 每人 1 普通技能卡（不派劇情線索）`
        : `每人 ${6 + bonus} 薑餅幣 ＋ 每人 1 普通技能卡（不派劇情線索）`;
    }
    return calcTeamBig
      ? `全隊共 20 幣${bonus ? '（另每人 +1 上山幣）' : ''} ＋ 每人 1 線索卡 ＋ 1 普通技能卡`
      : `每人 ${3 + bonus} 薑餅幣 ＋ 每人 1 線索卡 ＋ 1 普通技能卡`;
  }, [calcTeamBig, calcUpperBonus, calcWishPuzzle, twistUnlocked, selectedRound]);

  const sledCostCoins = (2 - calcPartsOwned) * 8;

  const toggleAcc = (id: string) => {
    audioFX.playTick();
    setOpenAcc((prev) => (prev === id ? null : id));
  };

  const cardClass = twistUnlocked ? 'pv-twist-card' : 'pv-gold-card';

  return (
    <div className="relative z-10 max-w-lg mx-auto px-3.5 pt-4 pb-10 space-y-4">
      {/* 1. Festive Polar Village Hero Banner */}
      <section className={`rounded-2xl ${cardClass} p-4 text-center space-y-3 relative overflow-hidden`}>
        <div className="inline-flex items-center gap-1.5 text-[11px] font-bold tracking-[0.18em] text-gold-300">
          <span>🎄</span>
          <span>中大棋會・聖誕聯歡大型實境解謎</span>
          <span>🎄</span>
        </div>

        <h1 className="text-[28px] leading-tight font-extrabold tracking-wider text-gold-200 drop-shadow">
          {twistUnlocked ? '聖誕極地惡童感化村' : '聖誕極地山村'}
        </h1>

        <ChristmasGarlandDivider twistUnlocked={twistUnlocked} />

        <div
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${
            twistUnlocked
              ? 'bg-crimson-900/75 border-rose-400/55 text-rose-100'
              : 'bg-pine-950/85 border-gold-500/45 text-gold-200'
          }`}
        >
          <span>{twistUnlocked ? '🦌✨' : '❄️🕯️'}</span>
          <span>
            {twistUnlocked
              ? '真相已解封・紅藍陣營終局對決 (R3–R4)'
              : '公開版參加者規則書・失憶探索期 (R1–R2)'}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2 pt-1">
          <button
            type="button"
            onClick={() => onNavigate('#/puzzles')}
            className="min-h-[46px] py-2.5 px-3 rounded-xl font-extrabold text-sm text-pine-950 bg-gradient-to-b from-gold-200 via-gold-400 to-gold-500 shadow-lg active:scale-[0.98]"
          >
            🧩 進入網頁謎題
          </button>
          <button
            type="button"
            onClick={() => onNavigate('#/verify')}
            className="min-h-[46px] py-2.5 px-3 rounded-xl font-bold text-sm text-gold-200 bg-pine-900/90 border border-gold-500/45 active:scale-[0.98]"
          >
            🛡️ 證件防偽檢測
          </button>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onNavigate('#/score')}
            className="min-h-[40px] py-2 px-3 rounded-xl font-bold text-xs text-[#d6ebe2] bg-black/30 border border-white/15 active:scale-[0.98]"
          >
            🧮 終局積分計算機
          </button>
          <button
            type="button"
            onClick={() => onNavigate('#/gm')}
            className="min-h-[40px] py-2 px-3 rounded-xl font-bold text-xs text-gold-300 bg-black/30 border border-gold-500/35 active:scale-[0.98]"
          >
            🎅 工作人員手冊／控場台
          </button>
        </div>
      </section>

      {/* 2. DYNAMIC INTERACTIVE GUIDE: "當刻我可以做什麼？" */}
      <section className={`rounded-2xl ${cardClass} p-4 space-y-3.5`}>
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-extrabold text-gold-200 flex items-center gap-1.5">
            <Compass className="w-4 h-4 text-gold-400 shrink-0" />
            <span>當刻我可以做什麼？</span>
          </h2>
          <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-black/40 border border-gold-500/35 text-gold-300">
            {activeStep.meetingClock}
          </span>
        </div>

        {/* Round Selector */}
        <div className="space-y-1.5">
          <div className="text-[11px] font-bold text-[#9bb8ab]">① 選擇目前回合</div>
          <div className="grid grid-cols-5 gap-1.5">
            {ROUND_OPTIONS.map((opt) => {
              const locked = opt.lockedBeforeTwist && !twistUnlocked;
              const active = selectedRound === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleSelectRound(opt.id)}
                  className={`min-h-[42px] py-1.5 px-1 rounded-xl text-xs font-extrabold border transition-all active:scale-[0.97] flex flex-col items-center justify-center ${
                    active
                      ? twistUnlocked && opt.lockedBeforeTwist
                        ? 'bg-gradient-to-b from-rose-500 to-crimson-700 text-white border-rose-300 shadow'
                        : 'bg-gold-400 text-pine-950 border-gold-200 shadow'
                      : locked
                      ? 'bg-black/35 text-[#7f8f88] border-white/10'
                      : 'bg-pine-950/75 text-[#d7e8e0] border-gold-500/25'
                  }`}
                >
                  <span>{locked ? `🔒${opt.short}` : opt.short}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Phase Selector */}
        {selectedRound !== 'twist' && (
          <div className="space-y-1.5">
            <div className="text-[11px] font-bold text-[#9bb8ab]">② 選擇當下時段</div>
            {selectedRound === 'r4' ? (
              <div className="grid grid-cols-2 gap-1.5">
                {[
                  { kind: 'final1' as PhaseKind, label: '🛷 前半段 (0–15m)' },
                  { kind: 'final2' as PhaseKind, label: '⏳ 後半段 (15–35m)' },
                ].map((p) => (
                  <button
                    key={p.kind}
                    type="button"
                    onClick={() => {
                      audioFX.playTick();
                      setSelectedPhase(p.kind);
                    }}
                    className={`min-h-[42px] py-2 px-2 rounded-xl text-xs font-bold border ${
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
                      className={`min-h-[44px] py-1.5 px-0.5 rounded-xl text-[11px] font-bold border flex flex-col items-center justify-center leading-tight ${
                        active
                          ? 'bg-gold-400 text-pine-950 border-gold-200 shadow'
                          : 'bg-pine-950/75 text-[#c7dbd2] border-gold-500/20'
                      }`}
                    >
                      <span className="text-sm">{p.emoji}</span>
                      <span>{p.label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Contextual Sub-Selector: Night Status */}
        {activeStep.phaseKind === 'night' && (!activeStep.isTwistOrAfter || twistUnlocked) && (
          <div className="space-y-1.5">
            <div className="text-[11px] font-bold text-rose-200">③ 你現在的夜間處境是？</div>
            <div className="grid grid-cols-3 gap-1.5">
              {[
                { id: 'housed' as const, label: '🔥 煙囪屋留宿' },
                { id: 'roaming' as const, label: '🏃 戶外遊蕩' },
                { id: 'jailed' as const, label: '🚨 被捕押送中' },
              ].map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => {
                    audioFX.playTick();
                    setNightStatus(st.id);
                  }}
                  className={`min-h-[40px] py-2 px-1.5 rounded-xl text-[11px] font-bold border ${
                    nightStatus === st.id
                      ? 'bg-crimson-700 text-white border-rose-300'
                      : 'bg-black/35 text-[#d7e8e0] border-white/15'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Contextual Sub-Selector: Post-Twist Faction */}
        {twistUnlocked && (selectedRound === 'r3' || selectedRound === 'r4') && activeStep.phaseKind !== 'night' && (
          <div className="space-y-1.5">
            <div className="text-[11px] font-bold text-gold-300">③ 切換我的陣營專屬指南（不外露）</div>
            <div className="grid grid-cols-3 gap-1.5">
              {[
                { id: 'unknown' as const, label: '✨ 通用規則', cls: 'bg-gold-400 text-pine-950 border-gold-200' },
                { id: 'red' as const, label: '🔴 紅隊壞細路', cls: 'bg-crimson-700 text-white border-rose-300' },
                { id: 'blue' as const, label: '🔵 藍隊洗心者', cls: 'bg-navy-700 text-white border-sky-300' },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    audioFX.playTick();
                    setFactionView(f.id);
                  }}
                  className={`min-h-[40px] py-2 px-1.5 rounded-xl text-[11px] font-extrabold border ${
                    factionView === f.id ? f.cls : 'bg-black/35 text-[#d7e8e0] border-white/15'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Dynamic Action Card Output */}
        <div className="rounded-xl bg-black/40 border border-gold-500/35 p-3.5 space-y-3 pv-pop-in" key={`${activeStep.id}-${factionView}-${nightStatus}-${twistUnlocked}`}>
          <div className="flex items-start justify-between gap-2">
            <div className="font-extrabold text-sm text-gold-200 leading-snug">{nowGuide.headline}</div>
            <span className="shrink-0 px-2 py-0.5 rounded-md bg-gold-500/20 border border-gold-400/40 text-[10px] font-bold text-gold-200">
              {nowGuide.moodBadge}
            </span>
          </div>

          {/* 3 Key Actions */}
          <div className="space-y-2">
            {nowGuide.actions.map((act, idx) => (
              <div key={idx} className="flex items-start gap-2 text-xs leading-relaxed text-[#eef6f2]">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>{act}</span>
              </div>
            ))}
          </div>

          {/* Live Route & Facility Status Lights */}
          <div className="grid grid-cols-1 gap-1.5 pt-1 border-t border-white/10">
            {nowGuide.routeStatus.map((rt) => (
              <div
                key={rt.label}
                className={`rounded-lg px-2.5 py-1.5 text-[11px] flex items-center justify-between gap-2 border ${
                  rt.open
                    ? 'bg-emerald-950/55 border-emerald-500/35 text-emerald-100'
                    : 'bg-rose-950/60 border-rose-500/40 text-rose-100'
                }`}
              >
                <span className="font-extrabold shrink-0">
                  {rt.open ? '🟢' : '🔴'} {rt.label}
                </span>
                <span className="text-right opacity-90">{rt.detail}</span>
              </div>
            ))}
          </div>

          {/* Inline Interactive Mini-Calculator: Daytime Reward */}
          {activeStep.phaseKind === 'day' && (!activeStep.isTwistOrAfter || twistUnlocked) && (
            <div className="rounded-xl bg-pine-950/90 border border-gold-500/35 p-3 space-y-2">
              <div className="text-[11px] font-extrabold text-gold-300">🍪 解謎通關獎勵即時試算</div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setCalcTeamBig(false)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border ${
                    !calcTeamBig ? 'bg-gold-400 text-pine-950 border-gold-200' : 'bg-black/30 text-[#b5cdc3] border-white/15'
                  }`}
                >
                  1–2 人解題
                </button>
                <button
                  type="button"
                  onClick={() => setCalcTeamBig(true)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border ${
                    calcTeamBig ? 'bg-gold-400 text-pine-950 border-gold-200' : 'bg-black/30 text-[#b5cdc3] border-white/15'
                  }`}
                >
                  3–5 人協力
                </button>
                <button
                  type="button"
                  onClick={() => setCalcUpperBonus((v) => !v)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border ${
                    calcUpperBonus ? 'bg-emerald-500 text-pine-950 border-emerald-300' : 'bg-black/30 text-[#b5cdc3] border-white/15'
                  }`}
                >
                  {calcUpperBonus ? '✓ 上層據點 1–2 (+1幣)' : '上層據點 1–2？'}
                </button>
                {twistUnlocked && (selectedRound === 'r3' || selectedRound === 'r4') && (
                  <button
                    type="button"
                    onClick={() => setCalcWishPuzzle((v) => !v)}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border ${
                      calcWishPuzzle ? 'bg-amber-400 text-pine-950 border-amber-200' : 'bg-black/30 text-[#b5cdc3] border-white/15'
                    }`}
                  >
                    {calcWishPuzzle ? '✓ 願力匯聚金袋題' : '願力匯聚？'}
                  </button>
                )}
              </div>
              <div className="text-xs font-bold text-gold-200 bg-black/40 rounded-lg px-2.5 py-2">
                🎁 通關可得：{rewardSummary}
              </div>
            </div>
          )}

          {/* Inline Interactive Mini-Calculator: Round 4 Sled Boarding */}
          {(activeStep.phaseKind === 'final1' || activeStep.phaseKind === 'final2') && twistUnlocked && (
            <div className="rounded-xl bg-black/50 border border-rose-400/45 p-3 space-y-2">
              <div className="text-[11px] font-extrabold text-gold-300">🛷 大學站極地雪橇・補票即時試算</div>
              <div className="grid grid-cols-3 gap-1.5">
                {([0, 1, 2] as const).map((cnt) => (
                  <button
                    key={cnt}
                    type="button"
                    onClick={() => setCalcPartsOwned(cnt)}
                    className={`py-2 rounded-lg text-xs font-bold border ${
                      calcPartsOwned === cnt
                        ? 'bg-crimson-700 text-white border-rose-300'
                        : 'bg-black/40 text-[#d6c5d2] border-white/15'
                    }`}
                  >
                    我有 {cnt} 件部件
                  </button>
                ))}
              </div>
              <div className="text-xs font-bold text-gold-200 bg-black/40 rounded-lg px-2.5 py-2">
                {sledCostCoins === 0
                  ? '✅ 部件齊全！直接出示 2 件雪橇部件免費驗票領順位籌（無需補幣）'
                  : `💰 尚缺 ${2 - calcPartsOwned} 件部件 → 現場補繳 ${sledCostCoins} 枚薑餅幣即可驗票登車！`}
              </div>
            </div>
          )}

          {/* Warnings */}
          {nowGuide.warnings.length > 0 && (
            <div className="rounded-lg bg-rose-950/60 border border-rose-500/40 p-2.5 space-y-1">
              {nowGuide.warnings.map((w, i) => (
                <div key={i} className="flex items-start gap-1.5 text-[11px] text-rose-200 leading-relaxed">
                  <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
                  <span>{w}</span>
                </div>
              ))}
            </div>
          )}

          {/* Tips & Quick Fact */}
          <div className="text-[11px] text-[#b4ccc2] space-y-1 pt-1 border-t border-white/10">
            {nowGuide.tips.map((t, i) => (
              <div key={i}>💡 {t}</div>
            ))}
            <div className="text-gold-300/90 font-semibold pt-0.5">📌 {nowGuide.quickFact}</div>
          </div>
        </div>
      </section>

      {/* 3. Story Background & Midgame Twist Unlocker (Exact Official Worldview Copy) */}
      {!twistUnlocked ? (
        <section className="rounded-2xl pv-gold-card p-4 space-y-3">
          <h2 className="text-base font-extrabold text-gold-300 flex items-center gap-2">
            <Sparkles className="w-4 h-4" />
            <span>🎄 一、遊戲背景（公開版）</span>
          </h2>
          <div className="space-y-2 text-xs leading-relaxed text-[#dceae3]">
            <p>
              玩家一覺醒來全數失憶，發現自己被困於與世隔絕的<strong className="text-gold-200">「極地山村」</strong>。
            </p>
            <p>
              傳說山村由冷酷的<strong className="text-rose-300">「血腥老翁」</strong>統治，每逢入夜，旗下極為恐怖、長有鹿角的<strong className="text-rose-300">「溫迪哥部隊」</strong>便會傾巢而出巡邏村落，捕殺流落街頭之人。
            </p>
            <p className="text-[#bdd4ca]">
              玩家必須在白天探索山村、破解遺留謎題、賺取貨幣並尋找<strong className="text-gold-200">「煙囪屋」</strong>過夜，設法尋回失去的記憶並找出逃離山村的方法。
            </p>
          </div>

          <div className="rounded-xl bg-pine-950/90 border border-gold-500/40 p-3.5 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-bold text-gold-300">
              <Lock className="w-3.5 h-3.5 shrink-0" />
              <span>中場反轉解封暗號（Round 2 完結後由司令台廣播）</span>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleTwistSubmit()}
                placeholder="輸入司令台廣播暗號（如 AWAKEN）"
                className="flex-1 min-w-0 px-3 py-2.5 rounded-xl bg-pine-900 border border-gold-500/40 font-mono text-xs text-white focus:outline-none focus:border-gold-300"
              />
              <button
                type="button"
                onClick={handleTwistSubmit}
                className="px-4 py-2.5 rounded-xl bg-gold-400 text-pine-950 text-xs font-extrabold shrink-0"
              >
                解封
              </button>
            </div>
            {codeErr && (
              <div className="text-xs text-rose-400 font-semibold">
                暗號不符，請留意司令台單向廣播群組通知！
              </div>
            )}
          </div>
        </section>
      ) : (
        <section className="rounded-2xl pv-twist-card p-4 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-extrabold text-rose-200 flex items-center gap-2 min-w-0">
              <Unlock className="w-4 h-4 shrink-0 text-gold-300" />
              <span>㊙️ 隱藏真相・極地惡童感化村</span>
            </h2>
            <button
              type="button"
              onClick={() => {
                onRelockTwist();
                setSelectedRound('r1');
                setSelectedPhase('day');
              }}
              className="text-[11px] px-2.5 py-1.5 rounded-lg bg-white/10 text-[#d8c4d4] whitespace-nowrap shrink-0"
            >
              切回公開版
            </button>
          </div>

          <div className="space-y-2 text-xs leading-relaxed text-[#f0e0ec]">
            <p>
              「極地山村」實為聖誕老人設立的<strong className="text-gold-300">「極地惡童感化村」</strong>，專門收容史上最頑劣的「壞細路（聖誕惡魔爪牙）」。
            </p>
            <p>
              聖誕老人不忍傷害細路，遂施展<strong className="text-sky-200">「忘憂魔法」</strong>抹去其記憶以圖感化；今年聖誕老人年老力衰、魔力減弱，鎮壓結界鬆動，眾人遂陸續甦醒。
            </p>
            <p>
              「溫迪哥部隊」實為忠心耿耿的<strong className="text-gold-200">神聖馴鹿巡邏隊</strong>；玩家日間以為自己正在破解逃生機關，其實一直在破壞鎮壓惡魔的結界。反轉後，大部分玩家本性難移，僅少數人真心悔改覺醒。
            </p>
            <div className="grid grid-cols-2 gap-2 pt-1">
              <div className="rounded-xl bg-crimson-900/80 border border-rose-500/60 p-2.5">
                <div className="font-extrabold text-rose-200">🔴 紅隊・壞細路（20人）</div>
                <div className="text-[11px] text-rose-100/90 mt-0.5 leading-snug">
                  拉低據點結界（−）並搶奪 Round 4 大學站「極地雪橇」座位逃離山村！
                </div>
              </div>
              <div className="rounded-xl bg-navy-900/85 border border-sky-400/60 p-2.5">
                <div className="font-extrabold text-sky-200">🔵 藍隊・洗心者（10人）</div>
                <div className="text-[11px] text-sky-100/90 mt-0.5 leading-snug">
                  少數派真心悔改者：加固據點封印（＋），守住 ≥3 據點即全員勝利！
                </div>
              </div>
            </div>
          </div>

          {/* Asymmetric Control Efficiency Table */}
          <div className="space-y-1.5">
            <div className="text-xs font-bold text-gold-300">
              ⚖️ Round 3–4 暗箱封印佔點效率表（初始 +1，範圍 −5 至 +5）
            </div>
            <div className="space-y-1">
              {ASYMMETRIC_CONTROL_TABLE.map((row) => (
                <div key={row.role} className="rounded-lg bg-black/35 border border-white/10 p-2 text-xs">
                  <div className="flex items-center justify-between font-bold">
                    <span className="text-gold-200">{row.role}</span>
                    <span className="font-mono text-emerald-300">{row.effect}</span>
                  </div>
                  <div className="text-[11px] text-[#cbb8c6] mt-0.5">
                    消耗：{row.cost}｜{row.note}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Round 4 Sled Seats */}
          <div className="rounded-xl bg-black/40 border border-gold-500/35 p-3 space-y-1.5 text-xs">
            <div className="font-bold text-gold-300">🛷 Round 4 大學站「極地雪橇」動態限額座位</div>
            <div className="text-[#dfd0da]">
              登車門檻：出示 <strong>2 件雪橇部件</strong>（每缺 1 件以 <strong>8 枚薑餅幣</strong>折抵，全無部件付 16 幣）。
            </div>
            <div className="grid grid-cols-4 gap-1 text-center font-mono text-[11px] pt-1">
              <div className="rounded bg-white/5 p-1.5"><div className="text-[#a895a3]">紅0點</div><div className="font-bold text-gold-300">3 席</div></div>
              <div className="rounded bg-white/5 p-1.5"><div className="text-[#a895a3]">紅1點</div><div className="font-bold text-gold-300">8 席</div></div>
              <div className="rounded bg-white/5 p-1.5"><div className="text-[#a895a3]">紅2點</div><div className="font-bold text-gold-300">14 席</div></div>
              <div className="rounded bg-crimson-800/75 p-1.5"><div className="text-rose-200">紅≥3點</div><div className="font-bold text-white">無限</div></div>
            </div>
          </div>
        </section>
      )}

      {/* 4. Collapsible Participant Rules Encyclopedia */}
      <section className={`rounded-2xl ${cardClass} p-4 space-y-2.5`}>
        <h2 className="text-base font-extrabold text-gold-300 flex items-center gap-2">
          <BookOpen className="w-4 h-4" />
          <span>參加者規則百科（點擊展開）</span>
        </h2>

        {/* Accordion 1: Starter Pack & Cards */}
        <div className="rounded-xl bg-black/30 border border-white/10 overflow-hidden">
          <button
            type="button"
            onClick={() => toggleAcc('pack')}
            className="w-full px-3.5 py-3 flex items-center justify-between text-xs font-extrabold text-gold-200"
          >
            <span className="flex items-center gap-2"><Gift className="w-4 h-4 text-gold-400" /> 起始資源包、組隊與卡牌上限</span>
            {openAcc === 'pack' ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
          {openAcc === 'pack' && (
            <div className="px-3.5 pb-3.5 space-y-2 text-xs text-[#cfe3da] border-t border-white/10 pt-2.5 leading-relaxed">
              <div><strong className="text-gold-200">起始資源包：</strong>銀色刮刮身份卡、頸掛證件套、初始 2 枚「薑餅幣」、1 張「押送中」標示證、地圖摺頁與束口袋。</div>
              <div><strong className="text-gold-200">組隊演變：</strong>Round 1 固定 6 隊×5 人集體行動；Round 2 起全面開放 1–5 人自由拆夥、結盟、跳槽或獨行（免申報），薑餅幣全歸個人自由流通。</div>
              <div><strong className="text-gold-200">卡牌上限：</strong>技能卡每人上限 <strong>3 張</strong>；商店高階禮物卡<strong>不設上限</strong>；煤炭卡強制佔 1 格技能槽（無法主動丟棄，完場 -5 分）。</div>
              <div><strong className="text-rose-300">紅黑字閱讀規則：</strong>黑字為劇情線索與伏筆；<strong>紅字 [指令：...]</strong> 為具約束力之正式遊戲規則，必須嚴格遵守！</div>
            </div>
          )}
        </div>

        {/* Accordion 2: Shop & Chimney & Night */}
        <div className="rounded-xl bg-black/30 border border-white/10 overflow-hidden">
          <button
            type="button"
            onClick={() => toggleAcc('shop')}
            className="w-full px-3.5 py-3 flex items-center justify-between text-xs font-extrabold text-gold-200"
          >
            <span className="flex items-center gap-2"><ShieldAlert className="w-4 h-4 text-rose-400" /> 商店「炎公雪具」、煙囪屋暗拍與夜逃</span>
            {openAcc === 'shop' ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
          {openAcc === 'shop' && (
            <div className="px-3.5 pb-3.5 space-y-2 text-xs text-[#cfe3da] border-t border-white/10 pt-2.5 leading-relaxed">
              <div><strong className="text-gold-200">炎公雪具（龐萬倫 202）：</strong>僅日間 30m 營業、黃昏即封館。每次 1 隊 1.5–2 分鐘，答店主 3 條直覺二選一問題，依傾向從<strong>搗蛋紅袋</strong>（攻擊干擾）／<strong>暖爐綠袋</strong>（防禦經濟）／<strong>記憶紫袋</strong>（情報探索）抽 3 選 1（6 幣/張）。</div>
              <div><strong className="text-gold-200">煙囪屋暗拍：</strong>5 屋各 4 床位（全場 20 席），抵步先領排隊籌號，黃昏最後 1 分鐘截止入場，攥幣「3、2、1」同步亮牌；前 4 名付幣留宿（同價比籌號），第 5 名起不扣幣並於 2m 逃生緩衝散入戶外。</div>
              <div><strong className="text-rose-300">夜間捕獲與監獄：</strong>巡邏採手機 1x 焦距＋閃光燈「拍照＋叫名」上群即判捕獲。被捕即高舉「押送中」步行往大學站 Inno 330 反省室，翌晨破曉起計時 15 分鐘解謎越獄（逾時自動開鎖）。</div>
            </div>
          )}
        </div>

        {/* Accordion 3: CUHK Map & Shortcuts */}
        <div className="rounded-xl bg-black/30 border border-white/10 overflow-hidden">
          <button
            type="button"
            onClick={() => toggleAcc('map')}
            className="w-full px-3.5 py-3 flex items-center justify-between text-xs font-extrabold text-gold-200"
          >
            <span className="flex items-center gap-2"><MapPin className="w-4 h-4 text-emerald-400" /> 極地山村輿圖（中大 5 據點與路線守則）</span>
            {openAcc === 'map' ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
          {openAcc === 'map' && (
            <div className="px-3.5 pb-3.5 space-y-2 text-xs border-t border-white/10 pt-2.5">
              {INITIAL_CHECKPOINTS.map((cp) => (
                <div key={cp.id} className="rounded-xl bg-pine-950/80 border border-pine-700/80 px-3 py-2 flex items-start justify-between gap-2">
                  <div>
                    <div className="font-bold text-[#edf6f2]">{cp.name}</div>
                    <div className="text-[#9bb8ab] mt-0.5">{cp.location}</div>
                  </div>
                  {cp.id <= 2 && (
                    <span className="px-2 py-0.5 rounded bg-gold-500/20 border border-gold-400/50 text-[10px] font-bold text-gold-300 shrink-0">
                      上山 +1 幣
                    </span>
                  )}
                </div>
              ))}
              {SPECIAL_LOCATIONS.map((loc) => (
                <div key={loc.name} className="rounded-xl bg-pine-900/90 border border-gold-500/35 px-3 py-2">
                  <div className="font-bold text-gold-200">{loc.name}</div>
                  <div className="text-[#b5cdc3]">{loc.location}</div>
                  <div className="text-[11px] text-[#8ea99d] mt-0.5">{loc.note}</div>
                </div>
              ))}
              <div className="rounded-xl bg-pine-950/80 border border-pine-800 p-2.5 text-[11px] text-[#b5cdc3] space-y-1">
                <div><strong className="text-rose-300">嚴禁乘搭校巴</strong>、嚴禁進入非指定課室／圖書館／宿舍、嚴禁樓梯奔跑或躲廁所。</div>
                <div><strong className="text-gold-300">官方捷徑：</strong>小橋流水、龐萬倫–蒙民偉電梯線、五低–保健梯（日間全開，夜間大雪封山）。</div>
                <div><strong className="text-emerald-300">主幹道：</strong>1 號校巴途經路段日夜皆可步行使用。</div>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
