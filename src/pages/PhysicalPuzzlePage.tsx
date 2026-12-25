import React, { useEffect, useMemo, useState } from 'react';
import {
  getPhysicalPuzzle,
  isPostTwistPuzzle,
  verifyPhysicalAnswer,
  verifyPhysicalAnswerWithHashes,
} from '../data/physicalPuzzles';
import { PuzzleShell, type PuzzleRenderContext, type PuzzleShellMeta } from '../components/PuzzleShell';
import { audioFX } from '../lib/audio';
import { ensureTestTaskT000InCloud } from '../lib/personalPlot';
import { useSiteCopy } from '../context/SiteCopyContext';
import { resolvePhysicalPuzzle, type ResolvedPhysicalPuzzle } from '../lib/siteCopy';
import { AlertCircle, CheckCircle2, FileText, Pencil, Snowflake, X } from 'lucide-react';

interface PhysicalPuzzlePageProps {
  slug: string;
  onBackHome: () => void;
  onNavigate?: (hash: string) => void;
  twistUnlocked?: boolean;
  isGmMode?: boolean;
  serverTimeOffsetMs?: number;
}

interface PhysicalSavedState {
  attempts: number;
}

const WRONG_ANSWER_COOLDOWN_MS = 8000;

function toShellMeta(def: ResolvedPhysicalPuzzle): PuzzleShellMeta {
  const isT000 = def.slug === 't000' || def.code.toUpperCase() === 'T000';
  const isJailPuzzle =
    def.category === '監獄字謎' || def.slug.startsWith('jail-') || def.code.startsWith('獄');
  const isEscapePuzzle =
    def.category === '遁逃構想' || def.slug.startsWith('tao-') || def.code.startsWith('逃');
  return {
    slug: def.slug,
    code: def.code,
    lookupCode: def.lookupCode,
    category: def.category,
    stage: def.stage,
    title: def.title,
    subtitle: def.subtitle,
    durationSec: def.durationSec,
    resetLabel: '清空輸入',
    seeded: false,
    directComplete: def.directComplete,
    autoClue: def.resolvedAutoClue,
    showContentDrawerInPlaying: false,
    rewardText: def.customRewardText
      ? def.customRewardText
      : isT000
      ? '測試獎勵：兩枚薑餅幣＋自動寫入 T000 測試線索'
      : isJailPuzzle
      ? '越獄減刑專用：通關扣減 10 分鐘坐監刑期（不派發薑餅幣或道具卡）'
      : isEscapePuzzle
      ? '成功解題｜雪橇部件：每人 1 個相應雪橇部件（取代薑餅幣）｜道具卡：1人 0・2人 1・3人 1・4人 2・5人 2'
      : def.directComplete
      ? '測試獎勵：自動寫入 T000 測試線索並進入任務完成兌獎畫面'
      : '成功解題｜薑餅幣：1人 $6・2人 $8・3人 $30・4人 $32・5人 $30｜道具卡：0 / 1 / 1 / 2 / 2',
    introHeading: def.introHeading,
    introText: def.introText,
    rulesBullets: def.directComplete
      ? [
          '此為系統全流程驗證任務 T000，不須現場實體題紙或解謎操作。',
          '輸入或確認臨時村民證編號與名稱後，點選「完成任務」即可。',
          '系統會即時將測試線索寫入 Firebase 線索庫，並自動跳轉至「任務完成兌獎畫面」。',
        ]
      : [
          '按下「開始挑戰」後即顯示本題內容並啟動倒數，請與隊友一同對照現場線索解謎。',
          def.caseSensitive
            ? '解出答案後在手機輸入並按「提交答案」（本題區分大小寫，全半形與空格不影響）。'
            : '解出答案後在手機輸入並按「提交答案」（大小寫、全半形與空格均不影響）。',
          '若答錯須稍等 8 秒後再試；答對後畫面會顯示「解謎後線索」並自動收藏至線索冊，請找關主核銷領獎。',
        ],
    gmQuickAnswer: `正確答案：${def.acceptedAnswers.join(' / ')}（編號：${def.code}／識別碼：${def.lookupCode}）`,
    gmHints: [{ stuck: '現場提示', tip: def.hint }],
    featured: false,
  };
}

const PhysicalPuzzleBody: React.FC<{
  def: ResolvedPhysicalPuzzle;
  ctx: PuzzleRenderContext<PhysicalSavedState>;
}> = ({ def, ctx }) => {
  const { canEdit, editMode, openStudio } = useSiteCopy();
  const [answerInput, setAnswerInput] = useState('');
  const [errorText, setErrorText] = useState<string | null>(null);
  const [showIntroDrawer, setShowIntroDrawer] = useState(false);

  const attempts = ctx.session.puzzleState?.attempts ?? 0;
  const inCooldown = ctx.cooldownRemainingMs > 0;
  const cooldownSec = Math.ceil(ctx.cooldownRemainingMs / 1000);
  const cooldownPct = Math.min(100, Math.max(0, (ctx.cooldownRemainingMs / WRONG_ANSWER_COOLDOWN_MS) * 100));

  useEffect(() => {
    setAnswerInput('');
    setErrorText(null);
    setShowIntroDrawer(false);
  }, [ctx.resetSignal]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    audioFX.unlock();
    if (inCooldown) return;

    const trimmed = answerInput.trim();
    if (!trimmed) {
      setErrorText('請先輸入答案再按提交。');
      audioFX.playTick();
      return;
    }

    const nextAttempts = attempts + 1;
    ctx.updatePuzzleState({ attempts: nextAttempts });

    const isCorrect =
      def.answerHashes && def.answerHashes.length > 0
        ? verifyPhysicalAnswerWithHashes(def, trimmed, def.answerHashes)
        : verifyPhysicalAnswer(def, trimmed);

    if (isCorrect) {
      setErrorText(null);
      ctx.markSolved(`已提交答案：${trimmed}`);
      return;
    }

    setErrorText('答錯了，請再仔細核對實體題紙的線索！');
    audioFX.playError();
    ctx.addTrauma(0.45);
    navigator.vibrate?.([35, 30, 45]);
    ctx.triggerCooldown(WRONG_ANSWER_COOLDOWN_MS);
  };

  const hasIntroDrawer = !def.directComplete && Boolean(def.rawIntro.trim());

  return (
    <div className="flex-1 flex flex-col justify-between px-3.5 py-3 gap-3 overflow-y-auto">
      <div className="space-y-3">
        <div className="rounded-2xl pv-gold-card pv-hero-plaque p-3.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="px-2 py-0.5 rounded-md pv-well border border-gold-400/50 font-mono text-xs font-extrabold text-gold-300 whitespace-nowrap">
                {def.code}
              </span>
              <span className="px-2 py-0.5 rounded-md bg-gold-500/15 border border-gold-500/30 text-[11px] font-semibold text-gold-200 whitespace-nowrap">
                {def.category}
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {canEdit && editMode && (
                <button
                  type="button"
                  onClick={() => openStudio('missions', def.slug)}
                  className="px-2 py-1 rounded-lg bg-amber-400 text-pine-950 text-[10.5px] font-extrabold flex items-center gap-1 shadow"
                >
                  <Pencil className="w-3 h-3" aria-hidden="true" />
                  <span>編輯本題</span>
                </button>
              )}
              <span className="text-[11px] font-mono tabular-nums text-[#9bb8ab] shrink-0">
                已嘗試 <strong className="text-gold-200">{attempts}</strong> 次
              </span>
            </div>
          </div>

          <h2 className="font-serif text-lg font-extrabold text-gold-200 tracking-wide leading-snug">
            {def.title}
          </h2>
          {def.contentHeading && (
            <div className="text-xs font-extrabold text-gold-300">{def.contentHeading}</div>
          )}
          <p className="text-xs leading-relaxed text-[#d7e6df] whitespace-pre-wrap">
            {def.contentBody || def.prompt}
          </p>

          {hasIntroDrawer && (
            <div className="pt-1">
              <button
                type="button"
                aria-expanded={showIntroDrawer}
                onClick={() => {
                  audioFX.unlock();
                  audioFX.playTick();
                  setShowIntroDrawer((v) => !v);
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg pv-well border border-gold-500/30 text-[11px] font-bold text-gold-200 active:scale-[0.98]"
              >
                <span>📖 查看導入故事</span>
                <span className="text-[#9ab8ab]">{showIntroDrawer ? '收合 ▴' : '展開 ▾'}</span>
              </button>
              {showIntroDrawer && (
                <div className="mt-2 rounded-xl pv-well border border-gold-500/25 px-3 py-2 space-y-1 text-xs">
                  <div className="font-extrabold text-gold-300">{def.introHeading}</div>
                  <p className="leading-relaxed text-[#d2e4dc] whitespace-pre-wrap">
                    {def.introText}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>

        <form onSubmit={handleSubmit} className="rounded-2xl pv-gold-card p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap text-xs">
            <label htmlFor="physical-answer-input" className="inline-flex items-center gap-1.5 font-extrabold text-gold-200">
              <FileText className="w-3.5 h-3.5 text-gold-300 shrink-0" />
              <span>對照實體題紙輸入答案</span>
            </label>
            <span className="text-[11px] text-[#9ab7aa]">
              {def.caseSensitive ? '區分大小寫，空格不影響' : '大小寫、空格皆可'}
            </span>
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
              autoCapitalize={def.caseSensitive ? 'none' : 'characters'}
              spellCheck={false}
              className="w-full min-h-[52px] pl-3.5 pr-12 py-2.5 rounded-xl pv-well border border-gold-500/45 focus:border-gold-300 focus:outline-none font-mono text-lg font-extrabold tracking-wider text-white placeholder:font-sans placeholder:text-[#658779] placeholder:font-normal placeholder:text-sm select-text disabled:opacity-55"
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
                className="absolute right-1 w-11 h-11 rounded-lg flex items-center justify-center text-[#9bb8ab] hover:text-white active:scale-90 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {inCooldown && (
            <div className="pv-pop-in rounded-xl bg-crimson-900/80 border border-rose-400/60 p-3 space-y-2">
              <div className="flex items-center justify-between text-xs font-extrabold text-rose-100">
                <span>答錯冷卻中，請稍等再試</span>
                <span className="font-mono tabular-nums text-amber-300">{cooldownSec}s</span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-black/50 overflow-hidden border border-rose-500/35">
                <div
                  className="h-full bg-gradient-to-r from-amber-400 to-rose-400 transition-[width] duration-100 ease-linear"
                  style={{ width: `${cooldownPct}%` }}
                />
              </div>
              <p className="text-[11px] text-rose-200/90">
                趁這幾秒和隊友再核對一下題紙細節吧。
              </p>
            </div>
          )}

          {!inCooldown && errorText && (
            <div
              role="alert"
              className="pv-pop-in rounded-xl bg-crimson-900/75 border border-rose-400/55 px-3 py-2 flex items-start gap-2 text-xs font-semibold text-rose-100"
            >
              <AlertCircle className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" />
              <span>{errorText}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={inCooldown || !answerInput.trim()}
            className="w-full min-h-[52px] py-3 px-5 rounded-xl font-extrabold text-base tracking-wide text-pine-950 bg-gradient-to-b from-emerald-300 via-emerald-400 to-emerald-500 border border-emerald-200/55 shadow-[inset_0_1px_0_rgba(255,255,255,0.4),0_6px_18px_rgba(0,0,0,0.35)] flex items-center justify-center gap-2 active:scale-[0.985] disabled:opacity-50 disabled:cursor-not-allowed transition-all"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" strokeWidth={2.4} />
            <span>{inCooldown ? `請稍等 ${cooldownSec} 秒後再試` : '提交答案'}</span>
          </button>
        </form>
      </div>

      <div className="rounded-xl pv-well px-3.5 py-2.5 text-[11px] leading-relaxed text-[#a6c2b5] text-center">
        請對照現場實體題紙作答；答對後請保持畫面，交給關主確認領獎。
      </div>
    </div>
  );
};

export const PhysicalPuzzlePage: React.FC<PhysicalPuzzlePageProps> = ({
  slug,
  onBackHome,
  onNavigate,
  twistUnlocked = false,
  isGmMode = false,
  serverTimeOffsetMs = 0,
}) => {
  const { publicState, staffState } = useSiteCopy();
  const rawDef = useMemo(() => getPhysicalPuzzle(slug), [slug]);
  const def = useMemo(
    () => (rawDef ? resolvePhysicalPuzzle(rawDef, publicState, staffState) : undefined),
    [rawDef, publicState, staffState],
  );
  const meta = useMemo(() => (def ? toShellMeta(def) : null), [def]);

  useEffect(() => {
    if (def?.slug === 't000') {
      void ensureTestTaskT000InCloud();
    }
  }, [def?.slug]);

  if (!def || !meta) {
    return (
      <div className="min-h-[100dvh] pv-bg-grid flex flex-col items-center justify-center p-5 text-center">
        <div className="w-full max-w-[380px] rounded-2xl pv-gold-card pv-hero-plaque p-6 space-y-4">
          <div className="w-12 h-12 mx-auto rounded-2xl pv-well border border-gold-400/40 flex items-center justify-center text-gold-300">
            <Snowflake className="w-6 h-6" />
          </div>
          <h1 className="font-serif text-xl font-extrabold text-gold-200 tracking-wide">找不到這道題目</h1>
          <p className="text-xs leading-relaxed text-[#b4cdc2]">
            無法辨識題目編號「<span className="font-mono text-gold-300">{slug}</span>」，請重新用手機相機掃描題紙 QR Code，或返回手動輸入正確編號。
          </p>
          <button
            type="button"
            onClick={onBackHome}
            className="w-full min-h-[48px] px-5 py-3 rounded-xl pv-btn-brass font-extrabold text-sm"
          >
            返回掃碼或輸入編號
          </button>
        </div>
      </div>
    );
  }

  if (!twistUnlocked && !isGmMode && isPostTwistPuzzle(def.slug, publicState.puzzles)) {
    return (
      <div className="min-h-[100dvh] pv-bg-grid flex flex-col items-center justify-center p-5 text-center">
        <div className="w-full max-w-[380px] rounded-2xl pv-gold-card pv-hero-plaque p-6 space-y-4">
          <div className="w-12 h-12 mx-auto rounded-2xl pv-well border border-gold-400/40 flex items-center justify-center text-gold-300">
            <Snowflake className="w-6 h-6" />
          </div>
          <h1 className="font-serif text-xl font-extrabold text-gold-200 tracking-wide">⏳ 此題目尚未開放</h1>
          <p className="text-xs leading-relaxed text-[#b4cdc2]">
            此題目尚未開放，請核對目前回合的題紙編號！
          </p>
          <button
            type="button"
            onClick={onBackHome}
            className="w-full min-h-[48px] px-5 py-3 rounded-xl pv-btn-brass font-extrabold text-sm"
          >
            返回掃碼或輸入編號
          </button>
        </div>
      </div>
    );
  }

  return (
    <PuzzleShell<PhysicalSavedState>
      meta={meta}
      onBackHome={onBackHome}
      onNavigate={onNavigate}
      isGmMode={isGmMode}
      serverTimeOffsetMs={serverTimeOffsetMs}
    >
      {(ctx) => <PhysicalPuzzleBody def={def} ctx={ctx} />}
    </PuzzleShell>
  );
};
