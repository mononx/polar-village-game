import React, { useMemo, useState } from 'react';
import { calculatePlayerScore, type TeamFaction } from '../lib/scoring';

export const ScoreCalcPage: React.FC = () => {
  const [faction, setFaction] = useState<TeamFaction>('red');
  const [teamWon, setTeamWon] = useState(true);
  const [honorStickers, setHonorStickers] = useState(6);
  const [remainingCoins, setRemainingCoins] = useState(4);
  const [lostLoreFragments, setLostLoreFragments] = useState(0);
  const [premiumGifts, setPremiumGifts] = useState(0);
  const [coalCards, setCoalCards] = useState(0);
  const [wokeSanta, setWokeSanta] = useState(false);
  const [redNoseFromRed, setRedNoseFromRed] = useState(false);
  const [redNoseFromBlue, setRedNoseFromBlue] = useState(false);
  const [boardedSled, setBoardedSled] = useState(true);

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
        wokeSanta,
        redNoseFromRed,
        redNoseFromBlue,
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
      wokeSanta,
      redNoseFromRed,
      redNoseFromBlue,
      boardedSled,
    ],
  );

  const Stepper: React.FC<{ label: string; hint: string; value: number; onChange: (v: number) => void }> = ({
    label,
    hint,
    value,
    onChange,
  }) => (
    <div className="flex items-center justify-between gap-2 py-2 border-b border-pine-800 last:border-0">
      <div>
        <div className="text-xs font-bold text-[#eef6f2]">{label}</div>
        <div className="text-[11px] text-[#8ea99d]">{hint}</div>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => onChange(Math.max(0, value - 1))}
          className="w-8 h-8 rounded-lg bg-pine-800 text-white font-bold"
        >
          −
        </button>
        <span className="w-7 text-center font-mono font-bold text-gold-200">{value}</span>
        <button
          type="button"
          onClick={() => onChange(value + 1)}
          className="w-8 h-8 rounded-lg bg-pine-800 text-white font-bold"
        >
          +
        </button>
      </div>
    </div>
  );

  return (
    <div className="max-w-lg mx-auto px-4 pt-5 pb-8 space-y-4">
      <div className="space-y-1">
        <div className="text-xs font-bold text-gold-400">貢獻轉化計分法（30人版）</div>
        <h1 className="text-2xl font-extrabold text-gold-200">終局個人積分試算器</h1>
      </div>

      {/* Live Score Result Banner */}
      <section className="rounded-2xl pv-gold-card p-4 text-center space-y-2 border-2 border-gold-400/50">
        <div className="text-xs text-[#9db8ad]">最終結算個人積分</div>
        <div className="font-mono text-4xl font-extrabold text-gold-200">
          {res.finalScore} <span className="text-base text-gold-400">分</span>
        </div>
        {res.penaltyApplied && (
          <div className="text-xs font-semibold text-amber-300">原始分 {res.rawScore} × 60%（紅隊未登車扣 40%）</div>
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
      </section>

      {/* Faction & Outcome Controls */}
      <section className="rounded-2xl pv-gold-card p-4 space-y-3">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setFaction('red')}
            className={`py-2.5 rounded-xl text-xs font-extrabold border ${
              faction === 'red' ? 'bg-crimson-800 border-rose-400 text-white' : 'bg-pine-950 border-pine-700 text-[#8ea99d]'
            }`}
          >
            紅隊・壞細路
          </button>
          <button
            type="button"
            onClick={() => setFaction('blue')}
            className={`py-2.5 rounded-xl text-xs font-extrabold border ${
              faction === 'blue' ? 'bg-navy-800 border-sky-400 text-white' : 'bg-pine-950 border-pine-700 text-[#8ea99d]'
            }`}
          >
            藍隊・好細路
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2 text-xs">
          <label className="flex items-center gap-2 rounded-xl bg-pine-950/80 border border-pine-700 px-3 py-2 cursor-pointer">
            <input type="checkbox" checked={teamWon} onChange={(e) => setTeamWon(e.target.checked)} className="accent-[#dfb860]" />
            <span>所屬陣營團隊勝</span>
          </label>
          {faction === 'red' && (
            <label className="flex items-center gap-2 rounded-xl bg-pine-950/80 border border-pine-700 px-3 py-2 cursor-pointer">
              <input type="checkbox" checked={boardedSled} onChange={(e) => setBoardedSled(e.target.checked)} className="accent-[#dfb860]" />
              <span>成功登乘雪橇 (+8)</span>
            </label>
          )}
        </div>

        <div>
          <Stepper label="金色榮譽貢獻貼紙" hint="每 1 張 = +2 分（投入暗箱 1 幣派 1 張）" value={honorStickers} onChange={setHonorStickers} />
          <Stepper label="剩餘薑餅幣" hint="每 1 枚 = +1 分" value={remainingCoins} onChange={setRemainingCoins} />
          <Stepper label="商店高階禮物卡" hint="每 1 張 = +3 分" value={premiumGifts} onChange={setPremiumGifts} />
          <Stepper label="不同「失落村史」碎片" hint="集齊 ≥3 張：每張 +2 分" value={lostLoreFragments} onChange={setLostLoreFragments} />
          <Stepper label="負面「煤炭卡」" hint="每 1 張 = −5 分" value={coalCards} onChange={setCoalCards} />
        </div>

        <div className="pt-2 border-t border-pine-800 space-y-1.5 text-xs">
          <div className="font-bold text-gold-300">關鍵劇情推手加分（工作人員蓋章核實）</div>
          <label className="flex items-center gap-2 cursor-pointer text-[#d2e4dc]">
            <input type="checkbox" checked={wokeSanta} onChange={(e) => setWokeSanta(e.target.checked)} className="accent-[#dfb860]" />
            <span>喚醒聖誕老人獲「聖誕之父的手令」（+15 分）</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer text-[#d2e4dc]">
            <input
              type="checkbox"
              checked={redNoseFromRed}
              onChange={(e) => {
                setRedNoseFromRed(e.target.checked);
                if (e.target.checked) setRedNoseFromBlue(false);
              }}
              className="accent-[#dfb860]"
            />
            <span>原紅隊反水覺醒為「紅鼻子隊長」（+15 分）</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer text-[#d2e4dc]">
            <input
              type="checkbox"
              checked={redNoseFromBlue}
              onChange={(e) => {
                setRedNoseFromBlue(e.target.checked);
                if (e.target.checked) setRedNoseFromRed(false);
              }}
              className="accent-[#dfb860]"
            />
            <span>藍隊直接覺醒為「紅鼻子隊長」（+10 分）</span>
          </label>
        </div>
      </section>
    </div>
  );
};
