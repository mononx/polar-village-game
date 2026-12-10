import React, { useMemo, useState } from 'react';
import { calculatePlayerScore, type TeamFaction } from '../lib/scoring';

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
  <div className="flex items-center justify-between gap-2 py-2.5 border-b border-pine-800/80 last:border-0">
    <div className="min-w-0">
      <div className="text-xs font-extrabold text-[#eef6f2]">{label}</div>
      {hint && <div className="text-[11px] text-[#bfd4ca] mt-0.5 leading-snug">{hint}</div>}
    </div>
    <div className="flex items-center gap-1.5 shrink-0">
      <button
        type="button"
        aria-label={`減少 ${label}`}
        onClick={() => onChange(Math.max(0, value - 1))}
        className="w-11 h-11 rounded-xl bg-pine-800 border border-white/10 text-white text-lg font-bold flex items-center justify-center active:scale-95"
      >
        −
      </button>
      <span className="w-8 text-center font-mono text-base font-bold text-gold-200">{value}</span>
      <button
        type="button"
        aria-label={`增加 ${label}`}
        onClick={() => onChange(value + 1)}
        className="w-11 h-11 rounded-xl bg-pine-800 border border-white/10 text-white text-lg font-bold flex items-center justify-center active:scale-95"
      >
        +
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
      <div className="max-w-lg mx-auto px-4 pt-8 pb-10 space-y-4">
        <section className="rounded-2xl pv-gold-card p-6 text-center space-y-3.5">
          <div className="text-3xl">❄️🕯️</div>
          <h1 className="text-xl font-extrabold text-gold-200">終局結算尚未開放</h1>
          <p className="text-xs leading-relaxed text-[#dceae3]">
            請先探索山村、解謎並累積薑餅幣與線索。
          </p>
          {onNavigate && (
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => onNavigate('#/')}
                className="min-h-[44px] py-2 px-3 rounded-xl font-bold text-xs text-gold-200 bg-pine-900/90 border border-gold-500/45 active:scale-[0.98]"
              >
                📖 返回手冊
              </button>
              <button
                type="button"
                onClick={() => onNavigate('#/puzzles')}
                className="min-h-[44px] py-2 px-3 rounded-xl font-extrabold text-xs text-pine-950 bg-gradient-to-b from-gold-200 via-gold-400 to-gold-500 shadow active:scale-[0.98]"
              >
                📷 掃碼或輸編號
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
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-extrabold text-gold-200">🧮 終局積分試算</h1>
        <button
          type="button"
          onClick={handleReset}
          className="min-h-[40px] px-3 py-2 rounded-xl text-xs font-bold text-gold-200 bg-black/40 border border-gold-500/40 active:scale-95 shrink-0"
        >
          ↺ 歸零重算
        </button>
      </div>

      {/* Sticky Live Score Result Banner + Expandable Breakdown */}
      <section className="sticky top-2 z-20 backdrop-blur-md rounded-2xl pv-twist-card bg-[#1c0f22]/90 p-3.5 text-center space-y-2 border-2 border-gold-400/55 shadow-[0_8px_24px_rgba(0,0,0,0.5)]">
        <div className="font-mono text-4xl font-extrabold text-gold-200 leading-none">
          {res.finalScore} <span className="text-base text-gold-400">分</span>
        </div>
        {res.penaltyApplied && (
          <div className="text-xs font-semibold text-amber-300">原始 {res.rawScore} 分 × 60%（未登車總分扣 40%）</div>
        )}
        <div
          className={`inline-block px-3 py-1 rounded-full text-xs font-bold border ${
            res.eligibleForMainRanking
              ? 'bg-emerald-950/80 border-emerald-400/60 text-emerald-300'
              : 'bg-crimson-900/80 border-rose-400/60 text-rose-200'
          }`}
        >
          {res.personalOutcome}
        </div>

        <div className="pt-1 border-t border-white/10">
          <button
            type="button"
            aria-expanded={showBreakdown}
            onClick={() => setShowBreakdown((v) => !v)}
            className="w-full min-h-[40px] px-3 py-1.5 rounded-xl bg-black/35 hover:bg-black/45 border border-gold-500/30 text-xs font-bold text-gold-200 flex items-center justify-center gap-1.5 active:scale-[0.98]"
          >
            <span>{showBreakdown ? '📋 收合計分明細 ▴' : '📋 查看計分明細 ▾'}</span>
          </button>

          {showBreakdown && (
            <div className="mt-2 rounded-xl bg-black/45 border border-white/10 px-3 py-2.5 text-left space-y-1.5 text-xs">
              {breakdownItems.length === 0 ? (
                <div className="text-center text-[#c9b7c4] py-0.5">尚未輸入計分項目（目前 0 分）</div>
              ) : (
                breakdownItems.map((item) => (
                  <div key={item.label} className="flex items-center justify-between gap-2">
                    <span className="text-[#eef6f2] font-semibold truncate">
                      {item.label}{' '}
                      <span className="text-[11px] font-normal text-[#c2b2be]">({item.detail})</span>
                    </span>
                    <span
                      className={`font-mono font-extrabold shrink-0 ${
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
                <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-white/10 text-amber-300 font-bold">
                  <span>× 60% 未登車扣減</span>
                  <span className="font-mono shrink-0">
                    {res.rawScore} → {res.finalScore} 分
                  </span>
                </div>
              )}

              <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-gold-500/30 font-extrabold text-gold-200">
                <span>最終總分</span>
                <span className="font-mono text-sm">{res.finalScore} 分</span>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Faction & Score Inputs */}
      <section className="rounded-2xl pv-twist-card p-3.5 space-y-3">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setFaction('red')}
            className={`min-h-[44px] py-2.5 rounded-xl text-xs font-extrabold border transition-colors ${
              faction === 'red' ? 'bg-crimson-800 border-rose-400 text-white' : 'bg-pine-950 border-pine-700 text-[#b4ccc2]'
            }`}
          >
            🔴 紅隊（壞細路）
          </button>
          <button
            type="button"
            onClick={() => setFaction('blue')}
            className={`min-h-[44px] py-2.5 rounded-xl text-xs font-extrabold border transition-colors ${
              faction === 'blue' ? 'bg-navy-800 border-sky-400 text-white' : 'bg-pine-950 border-pine-700 text-[#b4ccc2]'
            }`}
          >
            🔵 藍隊（洗心者）
          </button>
        </div>

        <div className="space-y-2 text-xs">
          <label className="min-h-[48px] flex items-center gap-2.5 rounded-xl bg-pine-950/80 border border-pine-700 px-3 py-2 cursor-pointer font-bold">
            <input type="checkbox" checked={teamWon} onChange={(e) => setTeamWon(e.target.checked)} className="w-4 h-4 accent-[#dfb860] shrink-0" />
            <span className="flex flex-col leading-tight">
              <span className="text-[#eef6f2]">🏆 我方贏得團隊勝利</span>
              <span className="text-[11px] font-medium text-[#b9cfc5]">決定是否進入主排行榜</span>
            </span>
          </label>
          {faction === 'red' && (
            <label className="min-h-[48px] flex items-center gap-2.5 rounded-xl bg-pine-950/80 border border-pine-700 px-3 py-2 cursor-pointer font-bold">
              <input type="checkbox" checked={boardedSled} onChange={(e) => setBoardedSled(e.target.checked)} className="w-4 h-4 accent-[#dfb860] shrink-0" />
              <span className="flex flex-col leading-tight">
                <span className="text-[#eef6f2]">🛷 成功登上極地雪橇 (+8)</span>
                <span className={`text-[11px] font-semibold ${boardedSled ? 'text-[#c9b7c4]' : 'text-amber-300'}`}>
                  未登車總分扣 40%
                </span>
              </span>
            </label>
          )}
        </div>

        <div>
          <Stepper label="🏅 金色榮譽貼紙" hint="每張 +2 分" value={honorStickers} onChange={setHonorStickers} />
          <Stepper label="🍪 剩餘薑餅幣" hint="每枚 +1 分" value={remainingCoins} onChange={setRemainingCoins} />
          <Stepper label="🎁 高階禮物卡" hint="每張 +3 分" value={premiumGifts} onChange={setPremiumGifts} />
          <Stepper label="📜 失落村史碎片" hint={loreHint} value={lostLoreFragments} onChange={setLostLoreFragments} />
          <Stepper label="🪨 煤炭卡" hint="每張 −5 分" value={coalCards} onChange={setCoalCards} />
        </div>

        <div className="pt-2 border-t border-white/10 text-xs text-[#d8c7d4]">
          📌 其他現場蓋章項目，將於終局結算時由工作人員一併計入。
        </div>
      </section>
    </div>
  );
};
