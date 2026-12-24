import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Backpack,
  CheckCircle2,
  IdCard,
  KeyRound,
  RotateCcw,
  ScrollText,
  Shield,
  Sparkles,
} from 'lucide-react';
import { audioFX } from '../lib/audio';
import { RichClueText } from '../components/RichClueText';
import { isValidOfficialCardSerial } from '../data/cards';
import { isLiveSyncConfigured } from '../lib/firebaseConfig';
import { getAllOfficialCardSerials, formatCardRangeLabel, OFFICIAL_PLAYER_COUNT } from '../lib/playerConfig';
import { subscribeSnitchConfig } from '../lib/snitchSystem';
import {
  PLAYER_IDENTITY_EVENT,
  bindPlayerCardInCloud,
  isValidCardSerialFormat,
  loadPlayerIdentity,
  normalizeCardSerial,
  savePlayerIdentity,
  type PlayerIdentity,
} from '../lib/playerIdentity';
import {
  RIDDLE_COOLDOWN_MS,
  retryRiddleClueWrite,
  submitSecretRiddleAnswer,
  type SubmitRiddleResult,
} from '../lib/secretRiddles';

export interface PermanentRiddlePageProps {
  twistUnlocked: boolean;
  isGmMode?: boolean;
  isPlayerJailed?: boolean;
  serverTimeOffsetMs?: number;
  onBack: () => void;
  onNavigate?: (hash: string) => void;
}

export const PermanentRiddlePage: React.FC<PermanentRiddlePageProps> = ({
  twistUnlocked,
  isGmMode = false,
  isPlayerJailed = false,
  serverTimeOffsetMs = 0,
  onBack,
  onNavigate,
}) => {
  const syncConfigured = useMemo(() => isLiveSyncConfigured(), []);
  const [activePlayerCount, setActivePlayerCount] = useState<number>(OFFICIAL_PLAYER_COUNT);
  const cardRangeLabel = useMemo(() => formatCardRangeLabel(activePlayerCount), [activePlayerCount]);
  const officialSerials = useMemo(() => getAllOfficialCardSerials(activePlayerCount), [activePlayerCount]);

  useEffect(() => {
    return subscribeSnitchConfig({
      onConfig: (cfg) => setActivePlayerCount(cfg.playerCount),
    });
  }, []);

  const [identity, setIdentity] = useState<PlayerIdentity | null>(() => loadPlayerIdentity());
  const [draftSerial, setDraftSerial] = useState<string>(() => loadPlayerIdentity()?.cardSerial ?? '');
  const [draftName, setDraftName] = useState<string>(() => loadPlayerIdentity()?.playerName ?? '');
  const [bindBusy, setBindBusy] = useState(false);
  const [bindError, setBindError] = useState('');

  const [answerInput, setAnswerInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [cooldownEndMs, setCooldownEndMs] = useState<number>(0);
  const [cooldownSecLeft, setCooldownSecLeft] = useState<number>(0);
  const [outcome, setOutcome] = useState<SubmitRiddleResult | null>(null);
  const [clueRetryBusy, setClueRetryBusy] = useState(false);

  const serverTimeOffsetRef = useRef(serverTimeOffsetMs);
  serverTimeOffsetRef.current = serverTimeOffsetMs;
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const sync = () => {
      const latest = loadPlayerIdentity();
      setIdentity(latest);
      if (latest) {
        setDraftSerial(latest.cardSerial);
        setDraftName(latest.playerName);
      }
    };
    window.addEventListener(PLAYER_IDENTITY_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(PLAYER_IDENTITY_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  useEffect(() => {
    if (cooldownEndMs <= 0) {
      setCooldownSecLeft(0);
      return;
    }
    const update = () => {
      const rem = cooldownEndMs - Date.now();
      if (rem <= 0) {
        setCooldownSecLeft(0);
        setCooldownEndMs(0);
      } else {
        setCooldownSecLeft(Math.ceil(rem / 1000));
      }
    };
    update();
    const timer = window.setInterval(update, 150);
    return () => window.clearInterval(timer);
  }, [cooldownEndMs]);

  const cardClass = twistUnlocked ? 'pv-twist-card' : 'pv-gold-card';
  const wellClass = twistUnlocked ? 'pv-twist-well' : 'pv-well';
  const effectiveIdentity = isGmMode ? null : identity;

  const handleBindIdentity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (bindBusy || identity || loadPlayerIdentity()) return;
    audioFX.unlock();

    const normSerial = normalizeCardSerial(draftSerial);
    const cleanName = draftName.trim().slice(0, 32);
    if (!isValidCardSerialFormat(normSerial) || !isValidOfficialCardSerial(normSerial)) {
      audioFX.playError();
      setBindError(`請選擇或輸入有效臨時村民證編號（${cardRangeLabel}）。`);
      return;
    }
    if (!cleanName) {
      audioFX.playError();
      setBindError('請先輸入你的參加者姓名／暱稱。');
      return;
    }

    setBindBusy(true);
    setBindError('');
    const nowMs = Date.now() + serverTimeOffsetRef.current;

    const res = await bindPlayerCardInCloud({
      cardSerial: normSerial,
      playerName: cleanName,
      nowMs,
    });
    if (!res.ok) {
      setBindBusy(false);
      audioFX.playError();
      setBindError(res.error);
      return;
    }

    const nextId: PlayerIdentity = { cardSerial: normSerial, playerName: cleanName };
    savePlayerIdentity(nextId);
    setIdentity(nextId);
    setBindBusy(false);
    audioFX.playTick();
  };

  const handleSubmitRiddle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveIdentity || submitting || cooldownSecLeft > 0 || (isPlayerJailed && !isGmMode)) return;

    audioFX.unlock();
    const raw = answerInput;
    setAnswerInput('');
    setSubmitting(true);
    setCooldownEndMs(Date.now() + RIDDLE_COOLDOWN_MS);

    const nowMs = Date.now() + serverTimeOffsetRef.current;
    const res = await submitSecretRiddleAnswer({
      rawAnswer: raw,
      cardSerial: effectiveIdentity.cardSerial,
      playerName: effectiveIdentity.playerName,
      nowMs,
    });

    setSubmitting(false);

    if (res.status === 'miss') {
      // Strictly silent: keep previous screen clean without any error message, audio, or vibration
      setOutcome(null);
      return;
    }

    if (res.status === 'claimed') {
      audioFX.playVictory();
      setOutcome(res);
      return;
    }

    if (res.status === 'already_claimed') {
      audioFX.playTick();
      setOutcome(res);
      return;
    }

    if (res.status === 'item_already_taken' || res.status === 'item_unavailable') {
      audioFX.playTick();
      setOutcome(res);
      return;
    }

    if (res.status === 'error') {
      setOutcome(res);
    }
  };

  const handleRetryClue = async () => {
    if (!effectiveIdentity || !outcome || outcome.status !== 'claimed' || outcome.rewardType !== 'clue' || clueRetryBusy) {
      return;
    }
    setClueRetryBusy(true);
    const res = await retryRiddleClueWrite({
      answer: outcome.answer,
      cardSerial: effectiveIdentity.cardSerial,
      playerName: effectiveIdentity.playerName,
      nowMs: Date.now() + serverTimeOffsetRef.current,
    });
    setClueRetryBusy(false);
    setOutcome({
      ...outcome,
      clueSaved: res.ok,
      clueError: res.ok ? undefined : res.message,
    });
    if (res.ok) audioFX.playVictory();
  };

  return (
    <div className="max-w-lg mx-auto px-3.5 pt-4 pb-10 space-y-4">
      {/* Minimal Header */}
      <header className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => {
            audioFX.playTick();
            onBack();
          }}
          className="min-h-[44px] px-3 py-2 rounded-xl pv-btn-ghost text-xs font-extrabold flex items-center gap-1.5 shrink-0"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{isGmMode ? '返回 GM 控場台' : '返回'}</span>
        </button>

        <h1 className="font-serif text-lg font-extrabold text-gold-200 tracking-wide truncate">
          ◈ ─── ◈
        </h1>

        <span className="w-[64px] shrink-0" aria-hidden="true" />
      </header>

      {/* GM Safety Notice */}
      {isGmMode ? (
        <section className={`rounded-2xl ${cardClass} pv-hero-plaque p-5 text-center space-y-3`}>
          <div className={`w-11 h-11 mx-auto rounded-2xl ${wellClass} border border-gold-400/40 flex items-center justify-center text-gold-200`}>
            <Shield className="w-5 h-5" aria-hidden="true" />
          </div>
          <p className="text-xs text-[#d6e7df] leading-relaxed">
            目前為工作人員操作模式。請前往 GM 控場台管理「永久解題」暗號與獎勵清單。
          </p>
          {onNavigate && (
            <button
              type="button"
              onClick={() => {
                audioFX.playTick();
                onNavigate('#/gm?tab=ops&sub=riddles');
              }}
              className="w-full min-h-[46px] px-4 py-2.5 rounded-xl pv-btn-brass text-xs font-extrabold"
            >
              前往 GM 暗號管理後台
            </button>
          )}
        </section>
      ) : !effectiveIdentity ? (
        /* Step 0: Minimal Player Number + Name Binding Gate */
        <form onSubmit={(e) => void handleBindIdentity(e)} className={`rounded-2xl ${cardClass} pv-hero-plaque p-5 space-y-3.5 text-xs`}>
          <div className="flex items-center gap-2">
            <span className={`w-9 h-9 rounded-xl ${wellClass} border border-gold-400/40 flex items-center justify-center text-gold-200 shrink-0`}>
              <IdCard className="w-4 h-4" aria-hidden="true" />
            </span>
            <div>
              <div className="font-serif text-sm font-extrabold text-gold-200">
                輸入玩家數字編號與名字登入
              </div>
              <div className="text-[11px] text-[#a9c4b8]">
                換手機或清快取？輸入原本的「數字編號＋相同名字」即可無縫找回帳號與獎勵
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label htmlFor="riddle-card-select" className="block text-[11px] font-bold text-gold-300 mb-1">
                玩家數字編號（{cardRangeLabel}）
              </label>
              <select
                id="riddle-card-select"
                value={draftSerial}
                onChange={(e) => {
                  setDraftSerial(e.target.value);
                  setBindError('');
                }}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl pv-well border border-gold-500/35 font-mono text-xs font-bold text-white"
              >
                <option value="">選擇 {cardRangeLabel}</option>
                {officialSerials.map((s) => (
                  <option key={s} value={s}>
                    {s} 號
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="riddle-player-name" className="block text-[11px] font-bold text-gold-300 mb-1">
                參加者姓名／暱稱
              </label>
              <input
                id="riddle-player-name"
                type="text"
                maxLength={32}
                value={draftName}
                onChange={(e) => {
                  setDraftName(e.target.value);
                  setBindError('');
                }}
                placeholder="輸入名字"
                className="w-full min-h-[44px] px-3 py-2 rounded-xl pv-well border border-gold-500/35 text-xs text-white"
              />
            </div>
          </div>

          {bindError && (
            <div role="alert" className="rounded-xl bg-crimson-900/80 border border-rose-400/50 px-3 py-2 text-[11px] font-bold text-rose-100">
              {bindError}
            </div>
          )}

          <p className="text-[11px] font-bold text-amber-200/95 leading-snug">
            ⚠️ 綁定後無法自行更改身分，請確認號碼與姓名無誤。
          </p>

          <button
            type="submit"
            disabled={bindBusy}
            className="w-full min-h-[46px] px-4 py-2.5 rounded-xl pv-btn-brass text-xs font-extrabold disabled:opacity-50"
          >
            {bindBusy ? '綁定中…' : '確認綁定並繼續'}
          </button>
        </form>
      ) : (
        /* Main Pure Mysterious Input Box + Submit Button ONLY */
        <div className="space-y-4 pt-4">
          <form
            onSubmit={(e) => void handleSubmitRiddle(e)}
            className={`rounded-2xl ${cardClass} pv-hero-plaque p-5 space-y-3.5`}
          >
            <div className="flex justify-center">
              <span className={`w-11 h-11 rounded-2xl ${wellClass} border border-gold-400/40 flex items-center justify-center text-gold-300`}>
                <KeyRound className="w-5 h-5" aria-hidden="true" />
              </span>
            </div>

            <input
              ref={inputRef}
              type="text"
              aria-label="輸入暗號"
              value={answerInput}
              onChange={(e) => setAnswerInput(e.target.value)}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="characters"
              spellCheck={false}
              className="w-full min-h-[50px] px-4 py-3 rounded-xl pv-well border border-gold-400/45 text-center font-mono text-base font-bold tracking-wider text-white focus:outline-none focus:border-gold-300"
            />

            <button
              type="submit"
              disabled={submitting || cooldownSecLeft > 0}
              className="w-full min-h-[48px] px-4 py-3 rounded-xl pv-btn-brass text-sm font-extrabold tracking-wide disabled:opacity-50 disabled:cursor-not-allowed transition-opacity"
            >
              {submitting
                ? '驗證中…'
                : cooldownSecLeft > 0
                ? `回答（${cooldownSecLeft}s）`
                : '回答'}
            </button>
          </form>

          {/* Reward / Already Claimed / Network Output (Strictly NO output for wrong guesses) */}
          {outcome && outcome.status === 'claimed' && (
            <section
              role="status"
              className="rounded-2xl pv-gold-card border-emerald-400/70 p-4 space-y-3 text-xs pv-pop-in"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-serif text-sm font-extrabold text-emerald-200">
                  <Sparkles className="w-4 h-4 text-emerald-300 shrink-0" aria-hidden="true" />
                  <span>暗號驗證成功！已獲得獎勵</span>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-emerald-950/90 border border-emerald-400/60 text-[10px] font-mono font-bold text-emerald-200">
                  {effectiveIdentity.cardSerial}
                </span>
              </div>

              {outcome.rewardType === 'clue' && (
                <div className="space-y-2.5">
                  <div className="rounded-xl pv-well border border-emerald-400/40 p-3 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-extrabold text-gold-200 text-sm">
                        {outcome.answer.clueTitle || outcome.answer.title}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-emerald-950/85 border border-emerald-400/50 text-[10px] font-bold text-emerald-200 shrink-0">
                        {outcome.clueSaved ? '✓ 已寫入線索冊' : '⚠ 待重新寫入'}
                      </span>
                    </div>
                    {outcome.answer.clueBody && (
                      <div className="text-xs leading-relaxed text-[#e6f3ec] whitespace-pre-wrap pt-1 border-t border-white/10">
                        <RichClueText text={outcome.answer.clueBody} />
                      </div>
                    )}
                  </div>

                  {!outcome.clueSaved && (
                    <button
                      type="button"
                      disabled={clueRetryBusy}
                      onClick={() => void handleRetryClue()}
                      className="w-full min-h-[40px] px-3 py-2 rounded-xl pv-btn-ghost border border-rose-400/50 text-xs font-extrabold text-rose-200 flex items-center justify-center gap-1.5"
                    >
                      <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{clueRetryBusy ? '重試寫入中…' : '重試寫入 Firebase 線索冊'}</span>
                    </button>
                  )}

                  {onNavigate && (
                    <button
                      type="button"
                      onClick={() => {
                        audioFX.playTick();
                        onNavigate('#/clues');
                      }}
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl pv-btn-brass text-xs font-extrabold flex items-center justify-center gap-1.5"
                    >
                      <ScrollText className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>前往「線索冊」查看</span>
                    </button>
                  )}
                </div>
              )}

              {outcome.rewardType === 'item' && outcome.item && (
                <div className="space-y-2.5">
                  <div className="rounded-xl pv-well border border-sky-400/45 p-3 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-extrabold text-gold-200 text-sm">
                        {outcome.item.name}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-sky-950/85 border border-sky-400/50 text-[10px] font-bold text-sky-200 shrink-0">
                        ✓ 已解鎖道具私碼
                      </span>
                    </div>
                    {outcome.item.description && (
                      <p className="text-xs text-[#dceae3] leading-relaxed">
                        {outcome.item.description}
                      </p>
                    )}
                    <div className="text-[11px] font-mono text-gold-300 pt-1 border-t border-white/10">
                      私碼：{outcome.item.id}（剩餘 {Math.max(0, outcome.item.maxUses - outcome.item.usedCount)}/{outcome.item.maxUses} 次）
                    </div>
                  </div>
                  {onNavigate && (
                    <button
                      type="button"
                      onClick={() => {
                        audioFX.playTick();
                        onNavigate('#/items?mode=use');
                      }}
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl pv-btn-brass text-xs font-extrabold flex items-center justify-center gap-1.5"
                    >
                      <Backpack className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>前往「2.2 使用道具」查看</span>
                    </button>
                  )}
                </div>
              )}

              {outcome.rewardType === 'message' && (
                <div className="rounded-xl pv-well border border-gold-400/45 p-3 space-y-1.5">
                  <div className="font-extrabold text-gold-200 text-sm">
                    {outcome.answer.rewardTitle || outcome.answer.title}
                  </div>
                  {outcome.answer.rewardMessage && (
                    <div className="text-xs leading-relaxed text-[#e6f3ec] whitespace-pre-wrap pt-1 border-t border-white/10">
                      {outcome.answer.rewardMessage}
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          {outcome && outcome.status === 'already_claimed' && (
            <section
              role="status"
              className={`rounded-2xl ${cardClass} border-gold-400/50 p-4 space-y-2.5 text-xs pv-pop-in`}
            >
              <div className="flex items-center gap-2 font-bold text-gold-200">
                <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" aria-hidden="true" />
                <span>此謎題的獎勵已領取過（{outcome.claim.rewardTitle}）</span>
              </div>
              {outcome.claim.rewardType === 'clue' && onNavigate && (
                <button
                  type="button"
                  onClick={() => {
                    audioFX.playTick();
                    onNavigate('#/clues');
                  }}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl pv-btn-ghost text-xs font-extrabold flex items-center justify-center gap-1.5 text-gold-200"
                >
                  <ScrollText className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>前往「線索冊」重溫</span>
                </button>
              )}
              {outcome.claim.rewardType === 'item' && onNavigate && (
                <button
                  type="button"
                  onClick={() => {
                    audioFX.playTick();
                    onNavigate('#/items?mode=use');
                  }}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl pv-btn-ghost text-xs font-extrabold flex items-center justify-center gap-1.5 text-gold-200"
                >
                  <Backpack className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>前往「使用道具」</span>
                </button>
              )}
            </section>
          )}

          {outcome && (outcome.status === 'item_already_taken' || outcome.status === 'item_unavailable') && (
            <section
              role="status"
              className={`rounded-2xl ${cardClass} border-amber-400/55 p-4 text-xs font-bold text-amber-200 pv-pop-in`}
            >
              {outcome.status === 'item_already_taken'
                ? `暗號正確，但此限定道具（${outcome.item.name}）已被其他玩家領取。`
                : `暗號正確，但目前未能發放道具：${outcome.error}`}
            </section>
          )}

          {outcome && outcome.status === 'error' && (
            <section
              role="alert"
              className="rounded-2xl bg-crimson-900/80 border border-rose-400/50 p-3.5 text-xs font-bold text-rose-100 pv-pop-in"
            >
              {outcome.error}
            </section>
          )}
        </div>
      )}
    </div>
  );
};
