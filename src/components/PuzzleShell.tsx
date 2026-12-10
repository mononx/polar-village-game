import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import type { PuzzleMeta } from '../puzzles/registry';
import {
  clearPuzzleSession,
  computeRemainingMs,
  createEmptySession,
  formatClock,
  formatMMSS,
  loadPuzzleSession,
  savePuzzleSession,
  unclaimPuzzleReward,
  type PuzzleSession,
} from '../lib/storage';
import { audioFX } from '../lib/audio';
import { randomSeed4 } from '../lib/prng';
import { useTraumaShake } from '../lib/shake';

const GmPinModal = lazy(() =>
  import('./GmPinModal').then((m) => ({ default: m.GmPinModal })),
);

export type PuzzleShellMeta = Omit<PuzzleMeta, 'category'> & {
  category: PuzzleMeta['category'] | '失落村史';
};

export interface PuzzleRenderContext<TState> {
  session: PuzzleSession<TState>;
  updatePuzzleState: (nextState: TState, summaryNote?: string) => void;
  triggerCooldown: (durationMs: number) => void;
  cooldownRemainingMs: number;
  markSolved: (summaryNote?: string) => void;
  addTrauma: (amount: number) => void;
  resetSignal: number;
}

interface PuzzleShellProps<TState> {
  meta: PuzzleShellMeta;
  onBackHome: () => void;
  hideBackButton?: boolean;
  children: (ctx: PuzzleRenderContext<TState>) => React.ReactNode;
}

const RING_CIRC = 56.55;
const GM_HOLD_MS = 3000;
const CLAIM_HOLD_MS = 1500;
const SEEN_RULES_STORAGE_KEY = 'polar_puzzle_seen_rules_v1';

function hasSeenPuzzleRules(): boolean {
  try {
    return localStorage.getItem(SEEN_RULES_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function PuzzleShell<TState>({
  meta,
  onBackHome,
  hideBackButton = false,
  children,
}: PuzzleShellProps<TState>) {
  const [session, setSession] = useState<PuzzleSession<TState>>(() =>
    loadPuzzleSession<TState>(
      meta.slug,
      meta.durationSec,
      meta.seeded ? randomSeed4() : null,
      true,
    ),
  );
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [muted, setMuted] = useState<boolean>(() => audioFX.isMuted());
  const [gmOpen, setGmOpen] = useState(false);
  const [resetSignal, setResetSignal] = useState(0);
  const [f5Alert, setF5Alert] = useState(false);
  const [isClaimHolding, setIsClaimHolding] = useState(false);
  const [rulesExpanded, setRulesExpanded] = useState<boolean>(() => !hasSeenPuzzleRules());
  const [solvedStatsExpanded, setSolvedStatsExpanded] = useState<boolean>(false);

  const { pivotRef, addTrauma } = useTraumaShake();
  const lastWarnSecRef = useRef(-1);
  const holdRafRef = useRef(0);
  const holdStartRef = useRef(0);
  const ringRef = useRef<SVGCircleElement | null>(null);
  const claimHoldRafRef = useRef(0);
  const claimHoldStartRef = useRef(0);
  const claimBarRef = useRef<HTMLDivElement | null>(null);

  const cancelClaimHold = useCallback(() => {
    if (claimHoldRafRef.current) cancelAnimationFrame(claimHoldRafRef.current);
    claimHoldRafRef.current = 0;
    claimHoldStartRef.current = 0;
    setIsClaimHolding(false);
    if (claimBarRef.current) claimBarRef.current.style.width = '0%';
  }, []);

  // Reload session cleanly if route slug changes
  useEffect(() => {
    const loaded = loadPuzzleSession<TState>(
      meta.slug,
      meta.durationSec,
      meta.seeded ? randomSeed4() : null,
      false,
    );
    setSession(loaded);
    setRulesExpanded(!hasSeenPuzzleRules());
    setSolvedStatsExpanded(false);
    cancelClaimHold();
    lastWarnSecRef.current = -1;
  }, [meta.slug, meta.durationSec, meta.seeded, cancelClaimHold]);

  // Cleanup animation frames on unmount
  useEffect(() => {
    return () => {
      if (holdRafRef.current) cancelAnimationFrame(holdRafRef.current);
      if (claimHoldRafRef.current) cancelAnimationFrame(claimHoldRafRef.current);
    };
  }, []);

  // Wake Lock during active play
  useEffect(() => {
    const req = async () => {
      try {
        if (session.status === 'playing' && 'wakeLock' in navigator && document.visibilityState === 'visible') {
          await navigator.wakeLock.request('screen');
        }
      } catch {
        // ignore unsupported browsers
      }
    };
    void req();
    const onVis = () => {
      if (document.visibilityState === 'visible') void req();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [session.status]);

  // Active F5 / Ctrl+R / Cmd+R intercept & beforeunload guard
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (session.status !== 'playing') return;
      const k = (e.key || '').toLowerCase();
      if (e.key === 'F5' || ((e.ctrlKey || e.metaKey) && k === 'r')) {
        e.preventDefault();
        addTrauma(0.35);
        audioFX.playError();
        setF5Alert(true);
        setTimeout(() => setF5Alert(false), 3000);
      }
    };
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (session.status === 'playing') {
        savePuzzleSession(session);
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, [session, addTrauma]);

  // Wall-clock 100ms HUD ticker
  useEffect(() => {
    const id = window.setInterval(() => {
      const now = Date.now();
      setNowMs(now);
      setSession((prev) => {
        if (prev.status !== 'playing') return prev;
        const rem = computeRemainingMs(prev, now);
        const secLeft = Math.ceil(rem / 1000);
        if (secLeft <= 10 && secLeft > 0 && secLeft !== lastWarnSecRef.current) {
          lastWarnSecRef.current = secLeft;
          audioFX.playWarningTick();
        }
        if (rem <= 0) {
          const next: PuzzleSession<TState> = { ...prev, status: 'timeout' };
          savePuzzleSession(next);
          audioFX.playError();
          return next;
        }
        return prev;
      });
    }, 100);
    return () => window.clearInterval(id);
  }, []);

  const startChallenge = () => {
    audioFX.unlock();
    audioFX.playTick();
    try {
      localStorage.setItem(SEEN_RULES_STORAGE_KEY, '1');
    } catch {
      // ignore storage quota / private mode
    }
    setSession((prev) => {
      const next: PuzzleSession<TState> = {
        ...prev,
        status: 'playing',
        startedAtMs: Date.now(),
        solvedAtMs: null,
        cooldownUntilMs: null,
        seedNum: meta.seeded ? prev.seedNum ?? randomSeed4() : null,
      };
      savePuzzleSession(next);
      return next;
    });
  };

  const updatePuzzleState = useCallback((nextState: TState, summaryNote?: string) => {
    setSession((prev) => {
      const next: PuzzleSession<TState> = {
        ...prev,
        puzzleState: nextState,
        summaryNote: summaryNote ?? prev.summaryNote,
      };
      savePuzzleSession(next);
      return next;
    });
  }, []);

  const triggerCooldown = useCallback((durationMs: number) => {
    setSession((prev) => {
      const next: PuzzleSession<TState> = {
        ...prev,
        cooldownUntilMs: Date.now() + durationMs,
      };
      savePuzzleSession(next);
      return next;
    });
  }, []);

  const markSolved = useCallback((summaryNote?: string) => {
    const now = Date.now();
    audioFX.playVictory();
    navigator.vibrate?.([25, 35, 70]);
    setSession((prev) => {
      const next: PuzzleSession<TState> = {
        ...prev,
        status: 'solved',
        solvedAtMs: now,
        summaryNote: summaryNote ?? prev.summaryNote,
      };
      savePuzzleSession(next);
      return next;
    });
  }, []);

  const handleBoardReset = () => {
    if (session.status !== 'playing') return;
    audioFX.playTick();
    navigator.vibrate?.(14);
    setSession((prev) => {
      const next: PuzzleSession<TState> = {
        ...prev,
        resetCount: (prev.resetCount || 0) + 1,
        puzzleState: undefined,
      };
      savePuzzleSession(next);
      return next;
    });
    setResetSignal((n) => n + 1);
  };

  const startClaimHold = () => {
    if (session.status !== 'solved' || session.claimedAtMs) return;
    audioFX.unlock();
    audioFX.playTick();
    navigator.vibrate?.(16);
    if (claimHoldRafRef.current) cancelAnimationFrame(claimHoldRafRef.current);
    setIsClaimHolding(true);
    claimHoldStartRef.current = performance.now();
    const step = (now: number) => {
      const pct = Math.min(1, (now - claimHoldStartRef.current) / CLAIM_HOLD_MS);
      if (claimBarRef.current) {
        claimBarRef.current.style.width = `${(pct * 100).toFixed(1)}%`;
      }
      if (pct >= 1) {
        cancelClaimHold();
        const stampNow = Date.now();
        audioFX.playPunch(true);
        navigator.vibrate?.([20, 30, 50]);
        setSession((prev) => {
          const next: PuzzleSession<TState> = {
            ...prev,
            claimedAtMs: prev.claimedAtMs ?? stampNow,
          };
          savePuzzleSession(next);
          return next;
        });
        return;
      }
      claimHoldRafRef.current = requestAnimationFrame(step);
    };
    claimHoldRafRef.current = requestAnimationFrame(step);
  };

  const handleGmUnclaimReward = () => {
    cancelClaimHold();
    setSession((prev) => {
      if (prev.status !== 'solved' || !prev.claimedAtMs) return prev;
      return unclaimPuzzleReward(meta.slug, prev);
    });
  };

  const handleGmHardReset = () => {
    const prevSeed = session.seedNum;
    clearPuzzleSession(meta.slug);
    const fresh = createEmptySession<TState>(
      meta.slug,
      meta.durationSec,
      meta.seeded ? randomSeed4(prevSeed) : null,
    );
    setSession(fresh);
    cancelClaimHold();
    setResetSignal((n) => n + 1);
    lastWarnSecRef.current = -1;
  };

  // GM 3-second long-press ring (silent gesture for staff)
  const cancelHold = () => {
    if (holdRafRef.current) cancelAnimationFrame(holdRafRef.current);
    holdRafRef.current = 0;
    holdStartRef.current = 0;
    if (ringRef.current) ringRef.current.style.strokeDashoffset = String(RING_CIRC);
  };

  const startHold = () => {
    holdStartRef.current = performance.now();
    const step = (now: number) => {
      const pct = Math.min(1, (now - holdStartRef.current) / GM_HOLD_MS);
      if (ringRef.current) {
        ringRef.current.style.strokeDashoffset = (RING_CIRC * (1 - pct)).toFixed(2);
      }
      if (pct >= 1) {
        cancelHold();
        navigator.vibrate?.(40);
        setGmOpen(true);
        return;
      }
      holdRafRef.current = requestAnimationFrame(step);
    };
    holdRafRef.current = requestAnimationFrame(step);
  };

  const remMs = computeRemainingMs(session, nowMs);
  const secLeft = Math.ceil(remMs / 1000);
  const cooldownRemainingMs =
    session.cooldownUntilMs && nowMs < session.cooldownUntilMs ? session.cooldownUntilMs - nowMs : 0;

  const timerColor =
    session.status === 'solved'
      ? 'text-emerald-300'
      : session.status === 'timeout'
      ? 'text-rose-400'
      : session.status === 'playing' && secLeft <= 30
      ? 'text-rose-400 pv-urgent'
      : session.status === 'playing' && secLeft <= 60
      ? 'text-amber-300'
      : 'text-[#f5f3ea]';

  const isHighReward = meta.category === '願力匯聚';
  const gmRewardSummary = isHighReward
    ? '👥 1–2人：每人 🍪6 幣｜3–5人：全隊共 🍪32 幣 ＋ 🃏普通技能卡'
    : '👥 1–2人：每人 🍪3 幣｜3–5人：全隊共 🍪20 幣（本部上層 1–2 每人 +1 幣）＋ 📜線索卡 ＋ 🃏普通技能卡';

  const displaySummaryNote = session.summaryNote
    ? session.summaryNote.replace(/^實體核銷：/, '已提交答案：')
    : null;

  const showTopBackButton = !hideBackButton && session.status !== 'playing';

  return (
    <div className="min-h-[100dvh] w-full pv-bg-grid flex flex-col items-center justify-start sm:justify-center sm:py-4 sm:px-3">
      <div
        ref={pivotRef}
        className="w-full max-w-[440px] sm:rounded-[26px] sm:p-[2px] sm:bg-gradient-to-b sm:from-gold-400/70 sm:via-pine-700 sm:to-pine-900 sm:shadow-2xl"
      >
        <div className="relative w-full min-h-[100dvh] sm:min-h-[740px] sm:rounded-[24px] bg-[#081913] flex flex-col justify-between overflow-hidden select-none pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          {/* Top Instrument HUD */}
          <header className="px-2.5 sm:px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2.5 border-b border-gold-500/25 bg-pine-950/95 flex items-center justify-between gap-1.5 sm:gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              {showTopBackButton && (
                <button
                  type="button"
                  onClick={onBackHome}
                  aria-label="返回主頁"
                  className="min-w-[44px] min-h-[44px] rounded-lg bg-pine-900 border border-gold-500/30 flex items-center justify-center text-gold-300 text-lg font-bold active:scale-95 shrink-0"
                >
                  ‹
                </button>
              )}
              <button
                type="button"
                onPointerDown={startHold}
                onPointerUp={cancelHold}
                onPointerLeave={cancelHold}
                onPointerCancel={cancelHold}
                onContextMenu={(e) => e.preventDefault()}
                className="flex items-center gap-1.5 px-2 py-1.5 min-h-[44px] rounded-lg bg-pine-900 border border-gold-500/35 text-left active:scale-95 min-w-0 touch-none"
              >
                <svg className="w-3.5 h-3.5 shrink-0 -rotate-90" viewBox="0 0 24 24" aria-hidden="true">
                  <circle cx="12" cy="12" r="9" fill="none" stroke="#1c4437" strokeWidth="2.5" />
                  <circle
                    ref={ringRef}
                    cx="12"
                    cy="12"
                    r="9"
                    fill="none"
                    stroke="#dfb860"
                    strokeWidth="2.5"
                    strokeDasharray={RING_CIRC}
                    strokeDashoffset={RING_CIRC}
                    strokeLinecap="round"
                  />
                </svg>
                <div className="flex flex-col items-start gap-0.5 min-w-0">
                  <span className="inline-block px-1.5 py-0.5 rounded bg-pine-950/90 border border-gold-500/30 text-[11px] font-extrabold text-gold-300 leading-none whitespace-nowrap">
                    {meta.code}
                  </span>
                  <div className="font-mono text-[10px] text-[#96b5a8] leading-tight whitespace-nowrap truncate max-w-[70px]">
                    {meta.seeded && session.seedNum ? `#${session.seedNum}` : meta.category}
                  </div>
                </div>
              </button>
            </div>

            <div className="flex flex-col items-center shrink-0">
              <div className={`font-mono tabular-nums text-xl sm:text-2xl font-extrabold tracking-tight sm:tracking-wider ${timerColor}`}>
                {formatMMSS(remMs)}
              </div>
              {session.reloadCount > 0 && session.status !== 'ready' && (
                <div className="text-[10px] font-semibold text-amber-300 whitespace-nowrap">
                  曾重新整理 {session.reloadCount} 次
                </div>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                aria-label="切換音效"
                onClick={() => setMuted(audioFX.setMuted(!muted))}
                className="min-w-[44px] min-h-[44px] rounded-lg bg-pine-900 border border-gold-500/30 flex items-center justify-center text-sm active:scale-95 shrink-0"
              >
                {muted ? '🔇' : '🔊'}
              </button>
              <button
                type="button"
                disabled={session.status !== 'playing'}
                onClick={handleBoardReset}
                className="min-h-[44px] whitespace-nowrap px-3 rounded-lg bg-pine-900 border border-gold-500/30 text-xs font-semibold text-[#d7e8e0] disabled:opacity-35 active:scale-95 shrink-0"
              >
                {meta.resetLabel}
              </button>
            </div>
          </header>

          {f5Alert && (
            <div className="px-3 py-1.5 bg-crimson-800 text-rose-100 text-center text-xs font-bold shrink-0">
              ⚠ 請勿重新整理畫面，倒數計時與目前進度已自動鎖定
            </div>
          )}

          {/* STATE 1: READY */}
          {session.status === 'ready' && (
            <section className="flex-1 flex flex-col justify-between px-5 py-5 gap-4 overflow-y-auto">
              <div className="space-y-3.5">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-pine-900 border border-gold-500/45 text-xs text-gold-300">
                  <span>✦</span>
                  <span>{meta.category}・{meta.stage}</span>
                </div>
                <div className="space-y-2">
                  <h1 className="text-2xl font-extrabold tracking-tight text-gold-200">{meta.title}</h1>
                  <p className="text-xs text-[#96b5a8]">{meta.subtitle}</p>
                  <div className="rounded-xl bg-pine-900/90 border-l-2 border-gold-400 px-3.5 py-2.5 space-y-1">
                    <div className="text-xs font-bold text-gold-300">{meta.introHeading}</div>
                    <p className="text-xs leading-relaxed text-[#d7e6df]">{meta.introText}</p>
                  </div>
                </div>

                {!rulesExpanded ? (
                  <button
                    type="button"
                    aria-expanded={false}
                    onClick={() => {
                      audioFX.unlock();
                      audioFX.playTick();
                      setRulesExpanded(true);
                    }}
                    className="w-full min-h-[40px] rounded-xl bg-pine-950/75 border border-gold-500/25 px-3 py-2 text-xs font-bold text-gold-200 flex items-center justify-center gap-1.5 active:scale-[0.98]"
                  >
                    <span>ℹ️ 作答規則（點擊展開）▾</span>
                  </button>
                ) : (
                  <div className="rounded-xl bg-pine-950/75 border border-gold-500/25 overflow-hidden">
                    <button
                      type="button"
                      aria-expanded={true}
                      onClick={() => {
                        audioFX.unlock();
                        audioFX.playTick();
                        setRulesExpanded(false);
                      }}
                      className="w-full min-h-[40px] px-3 py-2 border-b border-gold-500/15 text-xs font-bold text-gold-200 flex items-center justify-between gap-2 active:bg-white/5"
                    >
                      <span>ℹ️ 作答規則</span>
                      <span className="text-[11px] text-[#9ab8ab]">收合 ▴</span>
                    </button>
                    <div className="p-3 space-y-1.5 text-xs text-[#bfd6cb]">
                      {meta.rulesBullets.map((b, i) => (
                        <div key={i} className="flex items-start gap-2">
                          <span className="text-gold-400 font-bold">{i + 1}.</span>
                          <span>{b}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <p className="text-center text-xs font-medium text-amber-200/90">
                  請確認已領取題紙並與隊友準備好再按，開始後無法暫停。
                </p>
                <button
                  type="button"
                  onClick={startChallenge}
                  className="w-full py-4 px-5 rounded-xl font-extrabold text-base tracking-wide text-pine-950 bg-gradient-to-b from-gold-300 to-gold-500 shadow-[0_6px_24px_rgba(223,184,96,0.32)] active:scale-[0.98]"
                >
                  開始挑戰 {formatMMSS(meta.durationSec * 1000)}
                </button>
                <p className="text-center text-xs text-[#9cb8ab] leading-relaxed">{meta.rewardText}</p>
              </div>
            </section>
          )}

          {/* STATE 2: PLAYING */}
          {session.status === 'playing' && (
            <section className="flex-1 flex flex-col min-h-0">
              {children({
                session,
                updatePuzzleState,
                triggerCooldown,
                cooldownRemainingMs,
                markSolved,
                addTrauma,
                resetSignal,
              })}
            </section>
          )}

          {/* STATE 3: SOLVED (Unified GM Verification & Reward Redemption Screen) */}
          {session.status === 'solved' && (() => {
            const elapsedText = formatMMSS(
              Math.max(0, (session.solvedAtMs ?? nowMs) - (session.startedAtMs ?? nowMs)),
            );
            const hasReloadWarning = session.reloadCount > 0;
            const showFullStats = hasReloadWarning || solvedStatsExpanded;

            return (
            <section className="flex-1 flex flex-col justify-between px-4 py-4 gap-3 overflow-y-auto">
              <div className="pv-victory-border rounded-2xl p-[2px]">
                <div className="rounded-[14px] bg-pine-950 p-4 text-center space-y-3">
                  <div
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-bold ${
                      session.claimedAtMs
                        ? 'bg-amber-950/90 border-amber-400/70 text-amber-200'
                        : 'bg-emerald-950 border-emerald-400/60 text-emerald-300'
                    }`}
                  >
                    <span>✦</span>
                    <span>{session.claimedAtMs ? '關主已完成發獎' : '答對了！請交給關主確認領獎'}</span>
                  </div>

                  <div>
                    <h2 className="text-3xl font-extrabold tracking-wider text-gold-200">通關成功</h2>
                    <p className="mt-1 text-sm text-[#d2e4dc]">
                      {meta.code}・{meta.title}
                      {meta.seeded && session.seedNum ? (
                        <span className="ml-1.5 font-mono text-xs text-gold-300">#{session.seedNum}</span>
                      ) : null}
                    </p>
                    {displaySummaryNote && (
                      <div className="mt-1.5 inline-block px-3 py-1 rounded-lg bg-pine-900 border border-gold-500/35 font-mono text-xs text-gold-200">
                        {displaySummaryNote}
                      </div>
                    )}
                  </div>

                  {!hasReloadWarning ? (
                    <button
                      type="button"
                      aria-expanded={solvedStatsExpanded}
                      onClick={() => {
                        audioFX.unlock();
                        audioFX.playTick();
                        setSolvedStatsExpanded((v) => !v);
                      }}
                      className="w-full min-h-[40px] rounded-xl bg-pine-900/90 border border-gold-500/30 px-3 py-2 text-xs font-bold text-emerald-200 flex items-center justify-center gap-1.5 active:scale-[0.98]"
                    >
                      <span>
                        {solvedStatsExpanded
                          ? `📊 用時 ${elapsedText}・畫面正常 ✓（收合 ▴）`
                          : `📊 用時 ${elapsedText}・畫面正常 ✓（詳情 ▾）`}
                      </span>
                    </button>
                  ) : (
                    <div className="rounded-xl bg-rose-950/80 border border-amber-400/70 px-3 py-2 text-xs font-extrabold text-amber-200">
                      ⚠️ 曾重新整理 {session.reloadCount} 次，請關主核對時間紀錄
                    </div>
                  )}

                  {showFullStats && (
                    <div
                      className={`grid grid-cols-2 gap-2 text-left ${
                        hasReloadWarning ? 'rounded-xl p-1.5 bg-rose-950/35 border border-rose-500/45' : ''
                      }`}
                    >
                      <div className="rounded-xl bg-pine-900 border border-gold-500/25 p-2.5">
                        <div className="text-[11px] text-[#8eada0]">作答用時</div>
                        <div className="font-mono tabular-nums text-base font-bold text-white">
                          {elapsedText}
                        </div>
                      </div>
                      <div className="rounded-xl bg-pine-900 border border-gold-500/25 p-2.5">
                        <div className="text-[11px] text-[#8eada0]">剩餘時間</div>
                        <div className="font-mono tabular-nums text-base font-bold text-emerald-300">
                          {formatMMSS(remMs)}
                        </div>
                      </div>
                      <div className="rounded-xl bg-pine-900 border border-gold-500/25 p-2.5">
                        <div className="text-[11px] text-[#8eada0]">開始／完成時間</div>
                        <div className="font-mono tabular-nums text-xs font-semibold text-[#e6f1ec] mt-0.5">
                          {session.startedAtMs ? formatClock(session.startedAtMs) : '--:--'} /{' '}
                          {session.solvedAtMs ? formatClock(session.solvedAtMs) : '--:--'}
                        </div>
                      </div>
                      <div
                        className={`rounded-xl p-2.5 border ${
                          hasReloadWarning
                            ? 'bg-rose-950/75 border-amber-400/60'
                            : 'bg-pine-900 border-gold-500/25'
                        }`}
                      >
                        <div className="text-[11px] text-[#8eada0]">畫面狀態</div>
                        <div
                          className={`text-xs font-bold mt-0.5 ${
                            session.reloadCount === 0 ? 'text-emerald-300' : 'text-amber-300'
                          }`}
                        >
                          {session.reloadCount === 0 ? '畫面正常 ✓' : `曾重新整理 ${session.reloadCount} 次 ⚠`}
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="rounded-xl bg-[#040d0a] border border-gold-500/25 px-3 py-2 flex items-center justify-between text-xs">
                    <span className="flex items-center gap-2 text-[#9ab8ab]">
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
                      <span>即時對時（現場確認用）</span>
                    </span>
                    <span className="font-mono tabular-nums font-bold text-sky-300">{formatClock(nowMs)}</span>
                  </div>
                </div>
              </div>

              {/* GM Reward Quick-Reference Card */}
              <div className="rounded-2xl p-3.5 space-y-2 border bg-pine-900/90 border-gold-400/45 shadow-[0_6px_20px_rgba(0,0,0,0.35)]">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-extrabold text-gold-200 flex items-center gap-1.5">
                    <span>🎁 關主應發獎勵速查卡</span>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border shrink-0 ${
                      isHighReward
                        ? 'bg-amber-950/90 border-amber-400/60 text-amber-200'
                        : 'bg-pine-950 border-gold-500/40 text-gold-300'
                    }`}
                  >
                    {isHighReward ? '高額題（願力匯聚）' : '一般線索題'}
                  </span>
                </div>

                <div className="rounded-xl bg-pine-950/90 border border-gold-500/25 px-3 py-2.5 text-xs font-bold leading-relaxed text-[#f5f3ea]">
                  {gmRewardSummary}
                </div>
              </div>

              {/* Muted Staff-Only Claim Stamp Card */}
              <div
                className={`rounded-2xl p-3.5 space-y-2.5 border transition-colors ${
                  session.claimedAtMs
                    ? 'bg-emerald-950/70 border-2 border-dashed border-emerald-400/80 shadow-[0_0_24px_rgba(52,211,153,0.16)]'
                    : 'bg-[#0b1714]/90 border-dashed border-rose-400/45'
                }`}
              >
                <div className="text-center text-xs font-extrabold tracking-wide text-rose-300">
                  ⛔ 玩家請勿點擊・交由現場關主操作
                </div>

                {!session.claimedAtMs ? (
                  <button
                    type="button"
                    onPointerDown={startClaimHold}
                    onPointerUp={cancelClaimHold}
                    onPointerLeave={cancelClaimHold}
                    onPointerCancel={cancelClaimHold}
                    onContextMenu={(e) => e.preventDefault()}
                    className={`relative overflow-hidden w-full min-h-[54px] px-4 py-3 rounded-xl font-extrabold text-sm tracking-wide border transition-colors touch-none select-none ${
                      isClaimHolding
                        ? 'bg-rose-950/95 border-amber-300/80 text-white shadow-[0_0_20px_rgba(251,191,36,0.3)]'
                        : 'bg-pine-950/90 border-rose-400/50 text-rose-100'
                    }`}
                  >
                    <div
                      ref={claimBarRef}
                      style={{ width: '0%' }}
                      className="pointer-events-none absolute inset-y-0 left-0 bg-gradient-to-r from-amber-400/80 via-amber-300/85 to-emerald-400/90"
                    />
                    <span className="relative z-10 drop-shadow-[0_1px_2px_rgba(0,0,0,0.75)]">
                      {isClaimHolding ? '持續長按確認中…' : '🎅 關主確認發獎（長按 1.5 秒）'}
                    </span>
                  </button>
                ) : (
                  <div
                    role="status"
                    className="rounded-xl bg-emerald-900/95 border-2 border-emerald-300 px-3.5 py-3 text-center space-y-1 shadow-inner"
                  >
                    <div className="text-sm font-extrabold tracking-wide text-white">
                      ✅ 關主已發獎（{formatClock(session.claimedAtMs)}）— 不可重複領取
                    </div>
                    <div className="text-[11px] font-semibold text-emerald-200">
                      此題已完成發獎紀錄，重新整理亦不會清除
                    </div>
                  </div>
                )}
              </div>

              {/* Exit Navigation (prominent once claimed, subtle before claiming) */}
              <button
                type="button"
                onClick={onBackHome}
                className={
                  session.claimedAtMs
                    ? 'w-full min-h-[48px] px-4 py-3 rounded-xl bg-gradient-to-b from-gold-300 to-gold-500 text-pine-950 font-extrabold text-sm tracking-wide shadow-[0_6px_20px_rgba(223,184,96,0.28)] active:scale-[0.98]'
                    : 'w-full min-h-[48px] px-4 py-3 rounded-xl bg-pine-900/70 border border-gold-500/25 text-[#a9c3b8] hover:text-white font-bold text-sm active:scale-[0.98]'
                }
              >
                🏠 完成，返回主頁
              </button>
            </section>
            );
          })()}

          {/* STATE 4: TIMEOUT */}
          {session.status === 'timeout' && (
            <section className="flex-1 flex flex-col justify-between px-5 py-6 gap-5">
              <div className="my-auto rounded-2xl bg-pine-900 border border-rose-500/50 p-6 text-center space-y-4">
                <div className="text-4xl">❄</div>
                <h2 className="text-2xl font-extrabold text-rose-300">時間已到</h2>
                <p className="text-sm leading-relaxed text-[#c6dad0]">
                  這題已結束。逾時不會扣分或領取煤炭卡，請把題紙交還給據點關主，繼續探索山村吧！
                </p>
                <div className="rounded-xl bg-pine-950 border border-pine-700 p-3 text-xs text-[#9bb8ab] flex items-center justify-between">
                  <span>畫面狀態</span>
                  <span className="font-bold text-white">
                    {session.reloadCount === 0 ? '畫面正常 ✓' : `曾重新整理 ${session.reloadCount} 次`}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={onBackHome}
                className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-gradient-to-b from-gold-300 to-gold-500 text-pine-950 font-extrabold text-sm tracking-wide shadow-[0_6px_20px_rgba(223,184,96,0.28)] active:scale-[0.98]"
              >
                🏠 完成，返回主頁
              </button>
            </section>
          )}
        </div>
      </div>

      {gmOpen && (
        <Suspense fallback={null}>
          <GmPinModal
            open={gmOpen}
            onClose={() => setGmOpen(false)}
            puzzle={meta as PuzzleMeta}
            currentSeed={session.seedNum}
            onConfirmReset={handleGmHardReset}
            hasClaimedReward={Boolean(session.claimedAtMs)}
            onUnclaimReward={handleGmUnclaimReward}
          />
        </Suspense>
      )}
    </div>
  );
}
