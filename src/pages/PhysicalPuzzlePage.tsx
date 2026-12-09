import React, { useEffect, useMemo, useState } from 'react';
import {
  getPhysicalPuzzle,
  verifyPhysicalAnswer,
  type PhysicalPuzzleDef,
} from '../data/physicalPuzzles';
import { PuzzleShell, type PuzzleRenderContext, type PuzzleShellMeta } from '../components/PuzzleShell';
import { audioFX } from '../lib/audio';

interface PhysicalPuzzlePageProps {
  slug: string;
  onBackHome: () => void;
}

interface PhysicalSavedState {
  attempts: number;
}

const WRONG_ANSWER_COOLDOWN_MS = 8000;

function toShellMeta(def: PhysicalPuzzleDef): PuzzleShellMeta {
  const isHighReward = def.category === '願力匯聚';
  return {
    slug: def.slug,
    code: def.code,
    category: def.category,
    stage: def.stage,
    title: def.title,
    subtitle: `實體題紙核銷・代碼 ${def.lookupCode}`,
    durationSec: def.durationSec,
    resetLabel: '清空輸入',
    seeded: false,
    rewardText: isHighReward
      ? '高資源題：1–2人 6幣/人｜3–5人 共32幣＋普通技能卡'
      : '普通線索題：1–2人 3幣/人｜3–5人 共20幣（上山據點1–2 +1幣/人）＋線索卡＋普通技能卡',
    introHeading: '【請對照現場過膠實體題紙作答】',
    introText: def.prompt,
    rulesBullets: [
      '按下開始挑戰後即啟動 5 分鐘倒數，請與隊友一同推敲實體題紙答案。',
      '於手機輸入最終答案並點「提交答案」（不區分大小寫、全半形與空格）。',
      '答錯將觸發 8 秒冷卻鎖定；通關後請保持畫面交由現場關主核銷領獎。',
    ],
    gmQuickAnswer: `接受答案：${def.acceptedAnswers.join(' / ')}（題紙代碼：${def.lookupCode}）`,
    gmHints: [{ stuck: '現場提示', tip: def.hint }],
    featured: false,
  };
}

const PhysicalPuzzleBody: React.FC<{
  def: PhysicalPuzzleDef;
  ctx: PuzzleRenderContext<PhysicalSavedState>;
}> = ({ def, ctx }) => {
  const [answerInput, setAnswerInput] = useState('');
  const [errorText, setErrorText] = useState<string | null>(null);

  const attempts = ctx.session.puzzleState?.attempts ?? 0;
  const inCooldown = ctx.cooldownRemainingMs > 0;
  const cooldownSec = Math.ceil(ctx.cooldownRemainingMs / 1000);
  const cooldownPct = Math.min(100, Math.max(0, (ctx.cooldownRemainingMs / WRONG_ANSWER_COOLDOWN_MS) * 100));

  useEffect(() => {
    setAnswerInput('');
    setErrorText(null);
  }, [ctx.resetSignal]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    audioFX.unlock();
    if (inCooldown) return;

    const trimmed = answerInput.trim();
    if (!trimmed) {
      setErrorText('請先輸入實體題紙的答案再提交。');
      audioFX.playTick();
      return;
    }

    const nextAttempts = attempts + 1;
    ctx.updatePuzzleState({ attempts: nextAttempts });

    if (verifyPhysicalAnswer(def, trimmed)) {
      setErrorText(null);
      ctx.markSolved(`實體核銷：${trimmed}`);
      return;
    }

    setErrorText('答案未吻合，請重新核對實體題紙線索！');
    audioFX.playError();
    ctx.addTrauma(0.45);
    navigator.vibrate?.([35, 30, 45]);
    ctx.triggerCooldown(WRONG_ANSWER_COOLDOWN_MS);
  };

  return (
    <div className="flex-1 flex flex-col justify-between px-3.5 py-2.5 gap-2.5 overflow-y-auto">
      <div className="space-y-2.5">
        <div className="rounded-2xl pv-gold-card p-3 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="px-2 py-0.5 rounded-md bg-pine-950 border border-gold-400/55 font-mono text-xs font-extrabold text-gold-300 whitespace-nowrap">
                {def.code}
              </span>
              <span className="px-2 py-0.5 rounded-md bg-pine-900 border border-gold-500/30 font-mono text-[11px] font-bold text-[#c9ddd4] whitespace-nowrap">
                {def.lookupCode}
              </span>
              <span className="px-2 py-0.5 rounded-md bg-pine-900/90 border border-pine-700 text-[11px] font-semibold text-gold-200 whitespace-nowrap">
                {def.category}
              </span>
            </div>
            <span className="text-[11px] font-mono text-[#9bb8ab] shrink-0">
              已嘗試 <strong className="text-gold-200">{attempts}</strong> 次
            </span>
          </div>

          <h2 className="text-lg font-extrabold text-gold-200 tracking-wide leading-snug">{def.title}</h2>
          <p className="text-xs leading-relaxed text-[#d7e6df]">{def.prompt}</p>
        </div>

        <form onSubmit={handleSubmit} className="rounded-2xl bg-pine-950/90 border border-gold-500/30 p-3 space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="physical-answer-input" className="font-bold text-gold-300">
              📝 輸入實體題紙答案
            </label>
            <span className="text-[11px] text-[#8eada0]">不區分大小寫與空格</span>
          </div>

          <div className="relative flex items-center">
            <input
              id="physical-answer-input"
              type="text"
              value={answerInput}
              onChange={(e) => {
                setAnswerInput(e.target.value);
                if (errorText) setErrorText(null);
              }}
              onFocus={(e) => e.currentTarget.scrollIntoView({ behavior: 'smooth', block: 'center' })}
              disabled={inCooldown}
              placeholder={def.answerPlaceholder}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="characters"
              spellCheck={false}
              className="w-full min-h-[50px] pl-3.5 pr-12 py-2.5 rounded-xl bg-[#04100c] border-2 border-gold-500/45 focus:border-gold-300 focus:outline-none text-lg font-extrabold tracking-wider text-white placeholder:text-[#5d7d70] placeholder:font-normal placeholder:text-sm select-text disabled:opacity-55"
            />
            {answerInput.length > 0 && !inCooldown && (
              <button
                type="button"
                aria-label="清空輸入框"
                onClick={() => {
                  setAnswerInput('');
                  setErrorText(null);
                  audioFX.playTick();
                }}
                className="absolute right-1.5 w-10 h-10 rounded-lg flex items-center justify-center text-[#9bb8ab] hover:text-white active:scale-90 transition-colors"
              >
                ✕
              </button>
            )}
          </div>

          {inCooldown && (
            <div className="rounded-xl bg-rose-950/85 border border-rose-500/60 p-2.5 space-y-1.5">
              <div className="flex items-center justify-between text-xs font-bold text-rose-200">
                <span>⏳ 驗證冷卻鎖定中</span>
                <span className="font-mono tabular-nums text-amber-300">{cooldownSec} 秒</span>
              </div>
              <div className="w-full h-2 rounded-full bg-rose-950 overflow-hidden border border-rose-500/40">
                <div
                  className="h-full bg-gradient-to-r from-amber-400 to-rose-500 transition-[width] duration-100"
                  style={{ width: `${cooldownPct}%` }}
                />
              </div>
              <p className="text-[11px] text-rose-200/90">
                答錯會觸發 8 秒防暴猜冷卻，請趁此刻與隊友核對實體題紙細節。
              </p>
            </div>
          )}

          {!inCooldown && errorText && (
            <div className="rounded-xl bg-rose-950/75 border border-rose-500/50 px-3 py-2 text-xs font-semibold text-rose-200">
              ⚠ {errorText}
            </div>
          )}

          <button
            type="submit"
            disabled={inCooldown || !answerInput.trim()}
            className="w-full min-h-[50px] py-3 px-5 rounded-xl font-extrabold text-base tracking-wide text-pine-950 bg-gradient-to-b from-emerald-300 to-emerald-500 shadow-[0_6px_20px_rgba(52,211,153,0.28)] active:scale-[0.98] disabled:opacity-60 disabled:cursor-not-allowed transition-all"
          >
            {inCooldown ? `⏳ 冷卻中（${cooldownSec}s）` : '✅ 提交答案'}
          </button>
        </form>
      </div>

      <div className="rounded-xl bg-pine-900/75 border border-gold-500/20 px-3 py-2 text-[11px] leading-relaxed text-[#9bb8ab] text-center">
        📄 請使用現場過膠題紙解謎；答對後會立即進入關主核銷領獎畫面。
      </div>
    </div>
  );
};

export const PhysicalPuzzlePage: React.FC<PhysicalPuzzlePageProps> = ({ slug, onBackHome }) => {
  const def = useMemo(() => getPhysicalPuzzle(slug), [slug]);
  const meta = useMemo(() => (def ? toShellMeta(def) : null), [def]);

  if (!def || !meta) {
    return (
      <div className="min-h-[100dvh] pv-bg-grid flex flex-col items-center justify-center p-5 text-center">
        <div className="w-full max-w-[380px] rounded-2xl pv-gold-card p-6 space-y-4">
          <div className="text-4xl">❄️</div>
          <h1 className="text-xl font-extrabold text-gold-200">找不到指定實體題紙關卡</h1>
          <p className="text-xs leading-relaxed text-[#a9c3b8]">
            無法辨識代碼「<span className="font-mono text-gold-300">{slug}</span>」，請重新掃描實體題紙上的 QR Code 或返回輸入正確代碼。
          </p>
          <button
            type="button"
            onClick={onBackHome}
            className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-gradient-to-b from-gold-300 to-gold-500 text-pine-950 font-extrabold text-sm active:scale-[0.98]"
          >
            返回題紙掃碼／輸碼入口
          </button>
        </div>
      </div>
    );
  }

  return (
    <PuzzleShell<PhysicalSavedState> meta={meta} onBackHome={onBackHome}>
      {(ctx) => <PhysicalPuzzleBody def={def} ctx={ctx} />}
    </PuzzleShell>
  );
};
