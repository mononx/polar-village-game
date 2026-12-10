import React, { useMemo, useState } from 'react';
import { calculatePlayerScore, type TeamFaction } from '../lib/scoring';
import { BookOpen, QrCode, Lock, Check, Minus, Plus } from 'lucide-react';
import { ChristmasGarlandDivider } from '../components/ChristmasAtmosphere';

interface ScoreCalcPageProps {
  twistUnlocked: boolean;
  onNavigate?: (hash: string) => void;
}

interface StepperProps {
  label: string;
  hint?: React.ReactNode;
  value: number;
  onChange: (v: number) => void;
}

const Stepper: React.FC<StepperProps> = ({ label, hint, value, onChange }) => (
  <div className="flex items-center justify-between gap-2.5 py-3 border-b border-white/[0.08] last:border-0">
    <div className="min-w-0">
      <div className="text-[13px] font-extrabold text-[#f5f3ea] leading-snug">{label}</div>
      {hint && <div className="text-[11px] text-[#cbb8c6] mt-0.5 leading-snug">{hint}</div>}
    </div>
    <div className="flex items-center gap-1.5 shrink-0">
      <button
        type="button"
        aria-label={`減少 ${label}`}
        onClick={() => onChange(Math.max(0, value - 1))}
        disabled={value === 0}
        className="w-11 h-11 rounded-xl bg-white/[0.06] hover:bg-white/[0.11] disabled:opacity-35 border border-white/15 text-white flex items-center justify-center active:scale-95 transition-transform"
      >
        <Minus className="w-4 h-4" strokeWidth={2.5} />
      </button>
      <span className="w-9 text-center font-mono tabular-nums text-base font-extrabold text-gold-200">
        {value}
      </span>
      <button
        type="button"
        aria-label={`增加 ${label}`}
        onClick={() => onChange(value + 1)}
        className="w-11 h-11 rounded-xl bg-gold-400/20 hover:bg-gold-400/30 border border-gold-400/40 text-gold-200 flex items-center justify-center active:scale-95 transition-transform"
      >
        <Plus className="w-4 h-4" strokeWidth={2.5} />
      </button>
    </div>
  </div>
);

export const ScoreCalcPage: React.FC<ScoreCalcPageProps> = ({ twistUnlocked, onNavigate }) => {
  const [faction, setFaction] = useState<TeamFaction>('red');
  const [teamWon, setTeamWon] = useState(true);
  const [honorStickers, setHonorStickers] = useState(0);
  const [remainingCoins, setRemainingCoins] = useState(0);
  const [lostLoreFragments, setLostLoreFragments] = useState(0);
  const [premiumGifts, setPremiumGifts] = useState(0);
  const [coalCards, setCoalCards] = useState(0);
  const [boardedSled, setBoardedSled] = useState(false);
  const [showBreakdown, setShowBreakdown] = useState(false);

  const handleReset = () => {
    setHonorStickers(0);
    setRemainingCoins(0);
    setLostLoreFragments(0);
    setPremiumGifts(0);
    setCoalCards(0);
    setTeamWon(true);
    setBoardedSled(false);
  };

  const res = useMemo(
    () =>
      calculatePlayerScore({
        faction,
        teamWon,
        honorStickers,
        remainingCoins,
        lostLoreFragments,
        premiumGifts,
        coalCards,
        wokeSanta: false,
        redNoseFromRed: false,
        redNoseFromBlue: false,
        boardedSled,
      }),
    [
      faction,
      teamWon,
      honorStickers,
      remainingCoins,
      lostLoreFragments,
      premiumGifts,
      coalCards,
      boardedSled,
    ],
  );

  const breakdownItems = useMemo(() => {
    const items: { label: string; detail: string; deltaText: string; tone: 'pos' | 'neg' | 'muted' }[] = [];
    if (honorStickers > 0) {
      items.push({
        label: '🏅 榮譽貼紙',
        detail: `${honorStickers} 張 × 2`,
        deltaText: `+${honorStickers * 2} 分`,
        tone: 'pos',
      });
    }
    if (remainingCoins > 0) {
      items.push({
        label: '🍪 剩餘薑餅幣',
        detail: `${remainingCoins} 枚 × 1`,
        deltaText: `+${remainingCoins} 分`,
        tone: 'pos',
      });
    }
    if (premiumGifts > 0) {
      items.push({
        label: '🎁 高階禮物卡',
        detail: `${premiumGifts} 張 × 3`,
        deltaText: `+${premiumGifts * 3} 分`,
        tone: 'pos',
      });
    }
    if (lostLoreFragments > 0) {
      const lorePts = lostLoreFragments >= 3 ? lostLoreFragments * 2 : 0;
      items.push({
        label: '📜 失落村史',
        detail: lostLoreFragments >= 3 ? `${lostLoreFragments} 張 × 2` : `${lostLoreFragments} 張（未滿 3 張）`,
        deltaText: `+${lorePts} 分`,
        tone: lorePts > 0 ? 'pos' : 'muted',
      });
    }
    if (faction === 'red' && boardedSled) {
      items.push({
        label: '🛷 登上雪橇',
        detail: '紅隊登車加成',
        deltaText: '+8 分',
        tone: 'pos',
      });
    }
    if (coalCards > 0) {
      items.push({
        label: '🪨 煤炭卡',
        detail: `${coalCards} 張 × −5`,
        deltaText: `−${coalCards * 5} 分`,
        tone: 'neg',
      });
    }
    return items;
  }, [faction, honorStickers, remainingCoins, premiumGifts, lostLoreFragments, boardedSled, coalCards]);

  if (!twistUnlocked) {
    return (
      <div className="max-w-lg mx-auto px-4 pt-10 pb-10 space-y-4">
        <section className="rounded-2xl pv-gold-card pv-hero-plaque p-6 text-center space-y-4">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-pine-950/90 border border-gold-400/45 flex items-center justify-center text-gold-300 shadow-inner">
            <Lock className="w-5 h-5" />
          </div>
          <div className="space-y-1.5">
            <h1 className="font-serif text-xl font-extrabold text-gold-200 tracking-wide">
              終局結算尚未開放
            </h1>
            <ChristmasGarlandDivider />
            <p className="text-xs leading-relaxed text-[#cce0d7]">
              請先探索山村、解謎並累積薑餅幣與線索。
            </p>
          </div>
          {onNavigate && (
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => onNavigate('#/')}
                className="min-h-[46px] py-2.5 px-3 rounded-xl pv-btn-ghost font-bold text-xs flex items-center justify-center gap-1.5"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>返回手冊</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('#/puzzles')}
                className="min-h-[46px] py-2.5 px-3 rounded-xl pv-btn-brass font-extrabold text-xs flex items-center justify-center gap-1.5"
              >
                <QrCode className="w-3.5 h-3.5" />
                <span>掃碼或輸編號</span>
              </button>
            </div>
          )}
        </section>
      </div>
    );
  }

  const loreHint =
    lostLoreFragments === 0 ? (
      <span>集齊 3 張起每張 +2 分</span>
    ) : lostLoreFragments < 3 ? (
      <span className="text-amber-300 font-semibold">集齊 3 張起每張 +2 分（未滿 3 張：+0 分）</span>
    ) : (
      <span className="text-emerald-300 font-semibold">{`集齊 3 張起每張 +2 分（已達標：+${lostLoreFragments * 2} 分）`}</span>
    );

  return (
    <div className="max-w-lg mx-auto px-3.5 pt-4 pb-8 space-y-3.5">
      <header className="flex items-center justify-between gap-2 px-0.5">
        <div>
          <div className="text-[11px] font-bold tracking-[0.16em] text-rose-300/90">
            終局個人計分器
          </div>
          <h1 className="font-serif text-[23px] font-extrabold text-gold-200 tracking-wide leading-tight">
            終局積分試算
          </h1>
        </div>
        <button
          type="button"
          onClick={handleReset}
          className="min-h-[44px] px-3.5 py-2 rounded-xl pv-btn-ghost text-xs font-extrabold shrink-0"
        >
          ↺ 歸零重算
        </button>
      </header>

      {/* Sticky Live Score Result Banner + Expandable Breakdown */}
      <section className="sticky top-2 z-20 backdrop-blur-md rounded-2xl pv-twist-card pv-hero-plaque bg-[#1b0e23]/95 p-4 text-center space-y-2.5 border border-gold-400/50 shadow-[0_12px_32px_rgba(0,0,0,0.58)]">
        <div className="flex items-baseline justify-center gap-1.5">
          <span className="font-mono tabular-nums text-[44px] font-extrabold text-gold-200 leading-none tracking-tight">
            {res.finalScore}
          </span>
          <span className="font-serif text-base font-bold text-gold-400">分</span>
        </div>

        {res.penaltyApplied && (
          <div className="text-xs font-semibold text-amber-300">
            原始 {res.rawScore} 分 × 60%（未登車總分扣 40%）
          </div>
        )}

        <div>
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${
              res.eligibleForMainRanking
                ? 'bg-emerald-950/85 border-emerald-400/55 text-emerald-200'
                : 'bg-crimson-900/85 border-rose-400/55 text-rose-200'
            }`}
          >
            <span
              aria-hidden="true"
              className={`w-1.5 h-1.5 rounded-full ${
                res.eligibleForMainRanking ? 'bg-emerald-400' : 'bg-rose-400'
              }`}
            />
            {res.personalOutcome}
          </span>
        </div>

        <div className="pt-1.5 border-t border-white/10">
          <button
            type="button"
            aria-expanded={showBreakdown}
            onClick={() => setShowBreakdown((v) => !v)}
            className="w-full min-h-[44px] px-3 py-1.5 rounded-xl bg-black/35 hover:bg-black/50 border border-gold-500/30 text-xs font-bold text-gold-200 flex items-center justify-center gap-1.5 active:scale-[0.98] transition-colors"
          >
            <span>{showBreakdown ? '📋 收合計分明細 ▴' : '📋 查看計分明細 ▾'}</span>
          </button>

          {showBreakdown && (
            <div className="mt-2.5 pv-pop-in rounded-xl pv-twist-well px-3.5 py-3 text-left space-y-2 text-xs max-h-[40dvh] overflow-y-auto">
              {breakdownItems.length === 0 ? (
                <div className="text-center text-[#c9b7c4] py-1">尚未輸入計分項目（目前 0 分）</div>
              ) : (
                breakdownItems.map((item) => (
                  <div key={item.label} className="flex items-center justify-between gap-2">
                    <span className="text-[#f5f3ea] font-semibold truncate">
                      {item.label}{' '}
                      <span className="text-[11px] font-normal text-[#c2b2be]">({item.detail})</span>
                    </span>
                    <span
                      className={`font-mono tabular-nums font-extrabold shrink-0 ${
                        item.tone === 'pos'
                          ? 'text-emerald-300'
                          : item.tone === 'neg'
                            ? 'text-rose-300'
                            : 'text-amber-300'
                      }`}
                    >
                      {item.deltaText}
                    </span>
                  </div>
                ))
              )}

              {res.penaltyApplied && (
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10 text-amber-300 font-bold">
                  <span>× 60% 未登車扣減</span>
                  <span className="font-mono tabular-nums shrink-0">
                    {res.rawScore} → {res.finalScore} 分
                  </span>
                </div>
              )}

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-gold-500/30 font-extrabold text-gold-200">
                <span>最終總分</span>
                <span className="font-mono tabular-nums text-sm">{res.finalScore} 分</span>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Faction & Score Inputs */}
      <section className="rounded-2xl pv-twist-card p-4 space-y-3.5">
        {/* Segmented Faction Switcher */}
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl pv-twist-well">
          <button
            type="button"
            aria-pressed={faction === 'red'}
            onClick={() => setFaction('red')}
            className={`min-h-[44px] py-2 rounded-lg text-xs font-extrabold border transition-all active:scale-[0.98] ${
              faction === 'red'
                ? 'bg-crimson-800 border-rose-400/75 text-white shadow'
                : 'border-transparent text-[#bfaebb] hover:text-white'
            }`}
          >
            🔴 紅隊（壞細路）
          </button>
          <button
            type="button"
            aria-pressed={faction === 'blue'}
            onClick={() => setFaction('blue')}
            className={`min-h-[44px] py-2 rounded-lg text-xs font-extrabold border transition-all active:scale-[0.98] ${
              faction === 'blue'
                ? 'bg-navy-800 border-sky-400/75 text-white shadow'
                : 'border-transparent text-[#bfaebb] hover:text-white'
            }`}
          >
            🔵 藍隊（洗心者）
          </button>
        </div>

        {/* Custom Tactile Check Rows */}
        <div className="space-y-2 text-xs">
          <label
            className={`min-h-[52px] flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 cursor-pointer border transition-colors focus-within:outline focus-within:outline-2 focus-within:outline-gold-300/85 focus-within:outline-offset-2 ${
              teamWon
                ? 'bg-gold-500/15 border-gold-400/45'
                : 'pv-twist-well border-white/10'
            }`}
          >
            <input
              type="checkbox"
              checked={teamWon}
              onChange={(e) => setTeamWon(e.target.checked)}
              className="sr-only"
            />
            <span className="flex flex-col leading-tight">
              <span className="text-[13px] font-extrabold text-[#f5f3ea]">🏆 我方贏得團隊勝利</span>
              <span className="text-[11px] font-medium text-[#c5b3c1] mt-0.5">決定是否進入主排行榜</span>
            </span>
            <span
              aria-hidden="true"
              className={`w-6 h-6 rounded-lg border flex items-center justify-center shrink-0 transition-colors ${
                teamWon
                  ? 'bg-gold-400 border-gold-200 text-pine-950'
                  : 'bg-black/40 border-white/25 text-transparent'
              }`}
            >
              <Check className="w-4 h-4" strokeWidth={3} />
            </span>
          </label>

          {faction === 'red' && (
            <label
              className={`min-h-[52px] flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 cursor-pointer border transition-colors focus-within:outline focus-within:outline-2 focus-within:outline-gold-300/85 focus-within:outline-offset-2 ${
                boardedSled
                  ? 'bg-emerald-500/15 border-emerald-400/45'
                  : 'bg-amber-950/35 border-amber-400/35'
              }`}
            >
              <input
                type="checkbox"
                checked={boardedSled}
                onChange={(e) => setBoardedSled(e.target.checked)}
                className="sr-only"
              />
              <span className="flex flex-col leading-tight">
                <span className="text-[13px] font-extrabold text-[#f5f3ea]">🛷 成功登上極地雪橇 (+8)</span>
                <span
                  className={`text-[11px] font-semibold mt-0.5 ${
                    boardedSled ? 'text-emerald-300' : 'text-amber-300'
                  }`}
                >
                  {boardedSled ? '已免除未登車扣分並獲 +8 加成' : '未登車總分扣 40%'}
                </span>
              </span>
              <span
                aria-hidden="true"
                className={`w-6 h-6 rounded-lg border flex items-center justify-center shrink-0 transition-colors ${
                  boardedSled
                    ? 'bg-emerald-400 border-emerald-200 text-pine-950'
                    : 'bg-black/40 border-amber-300/45 text-transparent'
                }`}
              >
                <Check className="w-4 h-4" strokeWidth={3} />
              </span>
            </label>
          )}
        </div>

        {/* Hairline-divided Steppers */}
        <div className="pt-1">
          <Stepper label="🏅 金色榮譽貼紙" hint="每張 +2 分" value={honorStickers} onChange={setHonorStickers} />
          <Stepper label="🍪 剩餘薑餅幣" hint="每枚 +1 分" value={remainingCoins} onChange={setRemainingCoins} />
          <Stepper label="🎁 高階禮物卡" hint="每張 +3 分" value={premiumGifts} onChange={setPremiumGifts} />
          <Stepper label="📜 失落村史碎片" hint={loreHint} value={lostLoreFragments} onChange={setLostLoreFragments} />
          <Stepper label="🪨 煤炭卡" hint="每張 −5 分" value={coalCards} onChange={setCoalCards} />
        </div>

        <div className="pt-2.5 border-t border-white/10 text-xs text-[#cbb8c6] leading-relaxed">
          其他現場蓋章項目，將於終局結算時由工作人員一併計入。
        </div>
      </section>
    </div>
  );
};
