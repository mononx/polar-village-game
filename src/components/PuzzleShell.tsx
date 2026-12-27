import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PuzzleMeta } from '../puzzles/registry';
import { RichClueText } from './RichClueText';
import { stageToRoundNumber, type AutoClueReward, type PhysicalPuzzleDef } from '../data/physicalPuzzles';
import { isValidOfficialCardSerial } from '../data/cards';
import { isLiveSyncConfigured } from '../lib/firebaseConfig';
import { readLocalCachedClues, unlockTaskAutoClueInCloud } from '../lib/personalPlot';
import {
  PLAYER_IDENTITY_EVENT,
  bindPlayerCardInCloud,
  isValidCardSerialFormat,
  loadPlayerIdentity,
  normalizeCardSerial,
  savePlayerIdentity,
  type PlayerIdentity,
} from '../lib/playerIdentity';
import { OFFICIAL_CARD_RANGE_LABEL, formatPlayerLabel } from '../lib/playerConfig';
import {
  buildPrizeRecordKey,
  confirmPrizeRedemptionOnDeviceInCloud,
  ensurePrizeRedemptionRecordInCloud,
  parsePrizeRedemptionRecord,
  subscribePrizeRedemption,
  type PrizeRedemptionRecord,
} from '../lib/prizeRedemption';
import {
  clearActivePuzzleHint,
  saveActivePuzzleHint,
  subscribePuzzleExtension,
} from '../lib/puzzleExtensions';
import {
  PUZZLE_SESSION_UPDATED_EVENT,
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
import { ChristmasGarlandDivider } from './ChristmasAtmosphere';
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  Clock,
  IdCard,
  Lock,
  RotateCcw,
  ScrollText,
  ShieldCheck,
  Volume2,
  VolumeX,
} from 'lucide-react';

const GmPinModal = lazy(() =>
  import('./GmPinModal').then((m) => ({ default: m.GmPinModal })),
);

export type PuzzleShellMeta = Omit<PuzzleMeta, 'category'> & {
  category: PhysicalPuzzleDef['category'];
  lookupCode?: string;
  rulesHeading?: string;
  showContentDrawerInPlaying?: boolean;
  directComplete?: boolean;
  autoClue?: AutoClueReward;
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
  onNavigate?: (hash: string) => void;
  hideBackButton?: boolean;
  isGmMode?: boolean;
  serverTimeOffsetMs?: number;
  children: (ctx: PuzzleRenderContext<TState>) => React.ReactNode;
}

const RING_CIRC = 56.55;
const GM_HOLD_MS = 3000;
const CLAIM_HOLD_MS = 1500;
const SEEN_RULES_STORAGE_KEY = 'polar_puzzle_seen_rules_v1';
const PRIZE_CACHE_PREFIX = 'polar_prize_cache_v1_';

function hasSeenPuzzleRules(): boolean {
  try {
    return localStorage.getItem(SEEN_RULES_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function loadCachedPrizeRecord(recordKey: string): PrizeRedemptionRecord | null {
  if (!recordKey) return null;
  try {
    const raw = localStorage.getItem(`${PRIZE_CACHE_PREFIX}${recordKey}`);
    if (!raw) return null;
    return parsePrizeRedemptionRecord(recordKey, JSON.parse(raw));
  } catch {
    return null;
  }
}

function saveCachedPrizeRecord(record: PrizeRedemptionRecord): void {
  try {
    localStorage.setItem(`${PRIZE_CACHE_PREFIX}${record.recordKey}`, JSON.stringify(record));
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new Event(PUZZLE_SESSION_UPDATED_EVENT));
    }
  } catch {
    // ignore storage errors
  }
}

function clearCachedPrizeRecord(recordKey: string): void {
  if (!recordKey) return;
  try {
    localStorage.removeItem(`${PRIZE_CACHE_PREFIX}${recordKey}`);
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new Event(PUZZLE_SESSION_UPDATED_EVENT));
    }
  } catch {
    // ignore storage errors
  }
}

export function PuzzleShell<TState>({
  meta,
  onBackHome,
  onNavigate,
  hideBackButton = false,
  isGmMode = false,
  serverTimeOffsetMs = 0,
  children,
}: PuzzleShellProps<TState>) {
  const syncConfigured = useMemo(() => isLiveSyncConfigured(), []);
  const initialIdentity = useMemo(() => loadPlayerIdentity(), []);

  const [session, setSession] = useState<PuzzleSession<TState>>(() =>
    loadPuzzleSession<TState>(
      meta.slug,
      meta.durationSec,
      meta.seeded ? randomSeed4() : null,
      true,
    ),
  );
  const [nowMs, setNowMs] = useState<number>(() => Date.now() + serverTimeOffsetMs);
  const [muted, setMuted] = useState<boolean>(() => audioFX.isMuted());
  const [gmOpen, setGmOpen] = useState(false);
  const [resetSignal, setResetSignal] = useState(0);
  const [f5Alert, setF5Alert] = useState(false);
  const [isClaimHolding, setIsClaimHolding] = useState(false);
  const [confirmLeaveUnclaimed, setConfirmLeaveUnclaimed] = useState(false);
  const [rulesExpanded, setRulesExpanded] = useState<boolean>(() => !hasSeenPuzzleRules());
  const [playingMemoOpen, setPlayingMemoOpen] = useState<boolean>(false);
  const [solvedStatsExpanded, setSolvedStatsExpanded] = useState<boolean>(false);

  const [playerIdentity, setPlayerIdentity] = useState<PlayerIdentity | null>(initialIdentity);
  const [draftSerial, setDraftSerial] = useState<string>(initialIdentity?.cardSerial ?? '');
  const [draftName, setDraftName] = useState<string>(
    () => initialIdentity?.playerName ?? '',
  );
  const [bindBusy, setBindBusy] = useState(false);

  useEffect(() => {
    const syncIdentity = () => {
      const latest = loadPlayerIdentity();
      setPlayerIdentity(latest);
      setDraftSerial(latest?.cardSerial ?? '');
      setDraftName(latest?.playerName ?? '');
    };
    window.addEventListener(PLAYER_IDENTITY_EVENT, syncIdentity);
    window.addEventListener('storage', syncIdentity);
    return () => {
      window.removeEventListener(PLAYER_IDENTITY_EVENT, syncIdentity);
      window.removeEventListener('storage', syncIdentity);
    };
  }, []);
  const [bindError, setBindError] = useState('');
  const [directCompleteBusy, setDirectCompleteBusy] = useState(false);
  const [directCompleteError, setDirectCompleteError] = useState('');
  const [autoClueStatus, setAutoClueStatus] = useState<'idle' | 'writing' | 'saved' | 'error'>('idle');
  const [autoClueError, setAutoClueError] = useState('');
  const [prizeRecord, setPrizeRecord] = useState<PrizeRedemptionRecord | null>(null);
  const [prizeLoading, setPrizeLoading] = useState(false);
  const [prizeError, setPrizeError] = useState('');
  const [prizeErrorReason, setPrizeErrorReason] = useState('');
  const [prizeRetryNonce, setPrizeRetryNonce] = useState(0);
  const [claimSubmitting, setClaimSubmitting] = useState(false);
  const [claimSyncError, setClaimSyncError] = useState('');

  const { pivotRef, addTrauma } = useTraumaShake();
  const lastWarnSecRef = useRef(-1);
  const holdRafRef = useRef(0);
  const holdStartRef = useRef(0);
  const ringRef = useRef<SVGCircleElement | null>(null);
  const claimHoldRafRef = useRef(0);
  const claimHoldStartRef = useRef(0);
  const claimBarRef = useRef<HTMLDivElement | null>(null);
  const claimSubmittingRef = useRef(false);
  const completeStaffClaimRef = useRef<() => Promise<void>>(async () => {});
  const ensuredKeyRef = useRef('');
  const prevPrizeStatusRef = useRef<string | null>(null);
  const serialInputRef = useRef<HTMLInputElement | null>(null);
  const serverTimeOffsetRef = useRef<number>(serverTimeOffsetMs);
  const prevServerOffsetRef = useRef<number>(serverTimeOffsetMs);
  serverTimeOffsetRef.current = serverTimeOffsetMs;
  const sessionStatusRef = useRef(session.status);
  sessionStatusRef.current = session.status;

  const getServerNow = useCallback(() => Date.now() + serverTimeOffsetRef.current, []);

  const [zwNotice, setZwNotice] = useState('');
  const hasUsedZaWarudo = Boolean((session.extraDurationMs ?? 0) > 0 || session.zaWarudoPin);

  useEffect(() => {
    const prevOffset = prevServerOffsetRef.current;
    prevServerOffsetRef.current = serverTimeOffsetMs;
    const delta = serverTimeOffsetMs - prevOffset;
    setNowMs(Date.now() + serverTimeOffsetMs);
    // Keep elapsed time continuous if Firebase reconnects and shifts serverTimeOffsetMs mid-puzzle
    if (delta !== 0 && Math.abs(delta) >= 500) {
      setSession((prev) => {
        if (prev.status !== 'playing' || !prev.startedAtMs) return prev;
        const next: PuzzleSession<TState> = {
          ...prev,
          startedAtMs: prev.startedAtMs + delta,
          ...(prev.cooldownUntilMs ? { cooldownUntilMs: prev.cooldownUntilMs + delta } : {}),
        };
        savePuzzleSession(next);
        return next;
      });
    }
  }, [serverTimeOffsetMs]);

  useEffect(() => {
    if (session.status === 'playing' && session.durationMs > 0) {
      saveActivePuzzleHint({
        slug: meta.slug,
        code: meta.code,
        title: meta.title,
        startedAtMs: session.startedAtMs ?? Date.now(),
      });
    } else if (session.status !== 'playing') {
      clearActivePuzzleHint(meta.slug);
    }
  }, [session.status, session.startedAtMs, session.durationMs, meta.slug, meta.code, meta.title]);

  useEffect(() => {
    if (session.status !== 'playing' || hasUsedZaWarudo || !playerIdentity?.cardSerial) return;
    return subscribePuzzleExtension(playerIdentity.cardSerial, meta.slug, (rec) => {
      setSession((prev) => {
        if (prev.status !== 'playing' || (prev.extraDurationMs ?? 0) > 0 || prev.zaWarudoPin) {
          return prev;
        }
        const next: PuzzleSession<TState> = {
          ...prev,
          durationMs: prev.durationMs + rec.extraDurationMs,
          extraDurationMs: rec.extraDurationMs,
          zaWarudoPin: rec.itemPin || `GM-${rec.grantedBy}`,
        };
        savePuzzleSession(next);
        return next;
      });
      setZwNotice(
        rec.effectEventId
          ? '⚡ 已自動發動「砸瓦魯多」！本題已延長 +03:00（請把實體卡交予關主回收）。'
          : '✅ 關主已為你發動「砸瓦魯多」！本題已延長 +03:00。',
      );
      try {
        audioFX.playVictory();
      } catch {
        // ignore
      }
    });
  }, [session.status, hasUsedZaWarudo, playerIdentity?.cardSerial, meta.slug]);

  const isHighReward = meta.category === '願力匯聚';
  const isT000 = meta.slug === 't000' || meta.code.toUpperCase() === 'T000';
  const isJailPuzzle =
    meta.category === '監獄字謎' || meta.slug.startsWith('jail-') || meta.code.startsWith('獄');
  const isEscapePuzzle =
    meta.category === '遁逃構想' || meta.slug.startsWith('tao-') || meta.code.startsWith('逃');
  const gmRewardSummary =
    '成功解題｜薑餅幣：1人 $6・2人 $8・3人 $30・4人 $32・5人 $30｜道具卡：0 / 1 / 1 / 2 / 2';
  const effectiveRewardText = isT000
    ? '測試獎勵：兩枚薑餅幣＋自動寫入 T000 測試線索'
    : isJailPuzzle
    ? '越獄減刑專用：通關扣減 10 分鐘坐監刑期（不派發薑餅幣或道具卡）'
    : isEscapePuzzle
    ? '成功解題｜雪橇部件：每人 1 個相應雪橇部件（取代薑餅幣）｜道具卡：1人 0・2人 1・3人 1・4人 2・5人 2'
    : meta.directComplete
    ? meta.autoClue
      ? `${meta.autoClue.clueTitle}（測試任務獎勵，免派實體幣）`
      : meta.rewardText
    : gmRewardSummary;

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
    const latestId = loadPlayerIdentity();
    setSession(loaded);
    setRulesExpanded(!hasSeenPuzzleRules());
    setPlayingMemoOpen(false);
    setSolvedStatsExpanded(false);
    setPlayerIdentity(latestId);
    setDraftSerial(latestId?.cardSerial ?? '');
    setDraftName(latestId?.playerName ?? '');
    setBindBusy(false);
    setBindError('');
    setDirectCompleteBusy(false);
    setDirectCompleteError('');
    setAutoClueStatus('idle');
    setAutoClueError('');
    setPrizeRecord(null);
    setPrizeLoading(false);
    setPrizeError('');
    setPrizeErrorReason('');
    setClaimSubmitting(false);
    setClaimSyncError('');
    claimSubmittingRef.current = false;
    ensuredKeyRef.current = '';
    prevPrizeStatusRef.current = null;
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

  const isUnlimited = meta.durationSec <= 0;

  // Active F5 / Ctrl+R / Cmd+R intercept & beforeunload guard (disabled for unlimited puzzles so players can leave & resume anytime)
  useEffect(() => {
    if (isUnlimited) return;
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
  }, [session, addTrauma, isUnlimited]);

  // Wall-clock 100ms HUD ticker (auto-rebuilds on visibility/pageshow/focus to prevent iOS Safari suspension freeze)
  useEffect(() => {
    const tick = () => {
      const now = getServerNow();
      setNowMs(now);
      if (isUnlimited) return;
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
    };

    let id = window.setInterval(tick, 100);
    const handleWake = () => {
      if (document.visibilityState === 'hidden') return;
      window.clearInterval(id);
      tick();
      id = window.setInterval(tick, 100);
    };

    document.addEventListener('visibilitychange', handleWake);
    window.addEventListener('pageshow', handleWake);
    window.addEventListener('focus', handleWake);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', handleWake);
      window.removeEventListener('pageshow', handleWake);
      window.removeEventListener('focus', handleWake);
    };
  }, [getServerNow, isUnlimited]);

  const startChallenge = () => {
    audioFX.unlock();
    audioFX.playTick();
    try {
      localStorage.setItem(SEEN_RULES_STORAGE_KEY, '1');
    } catch {
      // ignore storage quota / private mode
    }
    const startNow = getServerNow();
    setSession((prev) => {
      const next: PuzzleSession<TState> = {
        ...prev,
        status: 'playing',
        startedAtMs: startNow,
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

  const triggerCooldown = useCallback(
    (durationMs: number) => {
      const until = getServerNow() + durationMs;
      setSession((prev) => {
        const next: PuzzleSession<TState> = {
          ...prev,
          cooldownUntilMs: until,
        };
        savePuzzleSession(next);
        return next;
      });
    },
    [getServerNow],
  );

  const markSolved = useCallback(
    (summaryNote?: string) => {
      if (sessionStatusRef.current === 'solved' || sessionStatusRef.current === 'timeout') {
        return;
      }
      const now = getServerNow();
      let transitioned = false;
      setSession((prev) => {
        if (prev.status === 'solved' || prev.status === 'timeout') {
          return prev;
        }
        transitioned = true;
        const next: PuzzleSession<TState> = {
          ...prev,
          status: 'solved',
          startedAtMs: prev.startedAtMs ?? now,
          solvedAtMs: now,
          summaryNote: summaryNote ?? prev.summaryNote,
        };
        savePuzzleSession(next);
        return next;
      });
      if (!transitioned) return;
      audioFX.playVictory();
      navigator.vibrate?.([25, 35, 70]);
      const latestId = loadPlayerIdentity();
      setPlayerIdentity(latestId);
      if (latestId) {
        setDraftSerial(latestId.cardSerial);
        setDraftName(latestId.playerName);
      }
    },
    [getServerNow],
  );

  const handleRetryAutoClue = useCallback(async () => {
    if (!meta.autoClue || !playerIdentity) return;
    const now = getServerNow();
    setAutoClueStatus('writing');
    setAutoClueError('');
    const clueRes = await unlockTaskAutoClueInCloud({
      cardSerial: playerIdentity.cardSerial,
      playerName: playerIdentity.playerName,
      missionId: meta.autoClue.missionId,
      missionTitle: meta.autoClue.missionTitle,
      clueTitle: meta.autoClue.clueTitle,
      clueBody: meta.autoClue.clueBody,
      clueTag: meta.autoClue.clueTag,
      unlockedRound: stageToRoundNumber(meta.stage, meta.slug),
      nowMs: now,
    });
    setAutoClueStatus(clueRes.ok ? 'saved' : 'error');
    setAutoClueError(clueRes.ok ? '' : clueRes.message);
  }, [meta.autoClue, meta.stage, meta.slug, playerIdentity, getServerNow]);

  useEffect(() => {
    if (session.status !== 'solved' || !meta.autoClue || !playerIdentity || autoClueStatus !== 'idle') {
      return;
    }
    const alreadyCached = readLocalCachedClues(playerIdentity.cardSerial).some(
      (c) => c.missionId === meta.autoClue!.missionId,
    );
    if (alreadyCached) {
      setAutoClueStatus('saved');
      return;
    }
    const expectedPrizeKey = buildPrizeRecordKey(playerIdentity.cardSerial, meta.slug);
    if (
      syncConfigured &&
      !meta.directComplete &&
      prizeRecord?.recordKey !== expectedPrizeKey
    ) {
      return;
    }
    void handleRetryAutoClue();
  }, [
    session.status,
    meta.autoClue,
    meta.directComplete,
    meta.slug,
    playerIdentity,
    autoClueStatus,
    syncConfigured,
    prizeRecord,
    handleRetryAutoClue,
  ]);

  const handleDirectCompleteSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (directCompleteBusy) return;
    audioFX.unlock();

    const existingLocked = playerIdentity ?? loadPlayerIdentity();
    const rawSerial = existingLocked ? existingLocked.cardSerial : draftSerial;
    const rawName = existingLocked ? existingLocked.playerName : draftName;
    const normSerial = normalizeCardSerial(rawSerial);
    const cleanName = rawName.trim().slice(0, 32);

    if (!isValidCardSerialFormat(normSerial) || !isValidOfficialCardSerial(normSerial)) {
      audioFX.playError();
      setDirectCompleteError(`請先輸入有效玩家數字編號（${OFFICIAL_CARD_RANGE_LABEL}，例如 5）。`);
      serialInputRef.current?.focus();
      return;
    }
    if (!cleanName) {
      audioFX.playError();
      setDirectCompleteError('請先輸入你的參加者姓名／暱稱，以便顯示於兌獎畫面。');
      return;
    }

    setDirectCompleteBusy(true);
    setDirectCompleteError('');

    const now = getServerNow();
    const bindRes = await bindPlayerCardInCloud({
      cardSerial: normSerial,
      playerName: cleanName,
      nowMs: now,
    });
    if (!bindRes.ok) {
      setDirectCompleteBusy(false);
      audioFX.playError();
      setDirectCompleteError(bindRes.error);
      return;
    }

    const nextId: PlayerIdentity = { cardSerial: normSerial, playerName: cleanName };
    savePlayerIdentity(nextId);
    setPlayerIdentity(nextId);
    setDraftSerial(normSerial);
    setDraftName(cleanName);

    if (meta.autoClue) {
      setAutoClueStatus('writing');
      setAutoClueError('');
      const clueRes = await unlockTaskAutoClueInCloud({
        cardSerial: normSerial,
        playerName: cleanName,
        missionId: meta.autoClue.missionId,
        missionTitle: meta.autoClue.missionTitle,
        clueTitle: meta.autoClue.clueTitle,
        clueBody: meta.autoClue.clueBody,
        clueTag: meta.autoClue.clueTag,
        unlockedRound: stageToRoundNumber(meta.stage, meta.slug),
        nowMs: now,
      });
      setAutoClueStatus(clueRes.ok ? 'saved' : 'error');
      setAutoClueError(clueRes.ok ? '' : clueRes.message);
    }

    if (syncConfigured) {
      const prizeRes = await ensurePrizeRedemptionRecordInCloud({
        cardSerial: normSerial,
        playerName: cleanName,
        puzzleSlug: meta.slug,
        puzzleTitle: `${meta.code}・${meta.title}`,
        rewardText: effectiveRewardText,
        elapsedSec: 0,
        reloadCount: session.reloadCount || 0,
        nowMs: now,
      });
      if (prizeRes.ok) {
        ensuredKeyRef.current = `${prizeRes.record.recordKey}:${prizeRetryNonce}`;
        prevPrizeStatusRef.current = prizeRes.record.status;
        setPrizeRecord(prizeRes.record);
        saveCachedPrizeRecord(prizeRes.record);
        setPrizeError('');
        setPrizeErrorReason('');
      } else {
        setPrizeError(prizeRes.error);
        setPrizeErrorReason(prizeRes.reason);
      }
    }

    setDirectCompleteBusy(false);
    markSolved(`已完成任務 ${meta.lookupCode || meta.code}`);
  };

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

  const completeStaffClaim = async () => {
    if (claimSubmittingRef.current) return;
    const stampNow = getServerNow();

    if (!syncConfigured || !playerIdentity) {
      setClaimSyncError('');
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

    claimSubmittingRef.current = true;
    setClaimSubmitting(true);
    setClaimSyncError('');

    const solvedAt = session.solvedAtMs ?? stampNow;
    const elapsedAtSolve = Math.max(
      0,
      Math.floor((solvedAt - (session.startedAtMs ?? solvedAt)) / 1000),
    );

    const res = await confirmPrizeRedemptionOnDeviceInCloud({
      cardSerial: playerIdentity.cardSerial,
      playerName: playerIdentity.playerName,
      puzzleSlug: meta.slug,
      puzzleTitle: `${meta.code}・${meta.title}`,
      rewardText: effectiveRewardText,
      elapsedSec: elapsedAtSolve,
      reloadCount: session.reloadCount || 0,
      nowMs: stampNow,
      redeemedByRole: '現場關主',
    });

    claimSubmittingRef.current = false;
    setClaimSubmitting(false);

    if (res.ok) {
      ensuredKeyRef.current = `${res.record.recordKey}:${prizeRetryNonce}`;
      prevPrizeStatusRef.current = res.record.status;
      setPrizeRecord(res.record);
      saveCachedPrizeRecord(res.record);
      setPrizeError('');
      setPrizeErrorReason('');
      setClaimSyncError('');
      audioFX.playPunch(true);
      navigator.vibrate?.([20, 30, 50]);
      setSession((prev) => {
        const next: PuzzleSession<TState> = {
          ...prev,
          claimedAtMs: prev.claimedAtMs ?? res.record.redeemedAtMs ?? stampNow,
        };
        savePuzzleSession(next);
        return next;
      });
    } else {
      audioFX.playError();
      navigator.vibrate?.([40, 30, 60]);
      setClaimSyncError(res.error);
    }
  };
  completeStaffClaimRef.current = completeStaffClaim;

  const startClaimHold = () => {
    if (
      session.status !== 'solved' ||
      session.claimedAtMs ||
      prizeRecord?.status === 'redeemed' ||
      claimSubmittingRef.current
    ) {
      return;
    }
    setClaimSyncError('');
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
        void completeStaffClaimRef.current();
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
    if (playerIdentity) {
      clearCachedPrizeRecord(buildPrizeRecordKey(playerIdentity.cardSerial, meta.slug));
    }
    const fresh = createEmptySession<TState>(
      meta.slug,
      meta.durationSec,
      meta.seeded ? randomSeed4(prevSeed) : null,
    );
    setSession(fresh);
    setDirectCompleteBusy(false);
    setDirectCompleteError('');
    setAutoClueStatus('idle');
    setAutoClueError('');
    setPrizeRecord(null);
    setPrizeLoading(false);
    setPrizeError('');
    setPrizeErrorReason('');
    setClaimSubmitting(false);
    setClaimSyncError('');
    claimSubmittingRef.current = false;
    ensuredKeyRef.current = '';
    prevPrizeStatusRef.current = null;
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

  // Ensure single cloud prize record and subscribe for real-time redemption status ONLY when solved
  useEffect(() => {
    if (!syncConfigured || session.status !== 'solved' || !playerIdentity) {
      return;
    }

    const recordKey = buildPrizeRecordKey(playerIdentity.cardSerial, meta.slug);
    if (!recordKey) return;

    let cancelled = false;
    let ensureCompleted = false;

    const cached = loadCachedPrizeRecord(recordKey);
    if (cached) {
      setPrizeRecord((prev) => (prev?.recordKey === recordKey ? prev : cached));
      prevPrizeStatusRef.current = cached.status;
    }

    const ensureToken = `${recordKey}:${prizeRetryNonce}`;
    if (ensuredKeyRef.current !== ensureToken) {
      ensuredKeyRef.current = ensureToken;
      setPrizeLoading(!cached);
      setPrizeError('');
      setPrizeErrorReason('');

      const solvedAt = session.solvedAtMs ?? getServerNow();
      const elapsedAtSolve = Math.max(
        0,
        Math.floor((solvedAt - (session.startedAtMs ?? solvedAt)) / 1000),
      );

      void ensurePrizeRedemptionRecordInCloud({
        cardSerial: playerIdentity.cardSerial,
        playerName: playerIdentity.playerName,
        puzzleSlug: meta.slug,
        puzzleTitle: `${meta.code}・${meta.title}`,
        rewardText: effectiveRewardText,
        elapsedSec: elapsedAtSolve,
        reloadCount: session.reloadCount || 0,
        nowMs: solvedAt,
      }).then((res) => {
        if (cancelled) return;
        ensureCompleted = true;
        setPrizeLoading(false);
        if (res.ok) {
          setPrizeError('');
          setPrizeErrorReason('');
          setPrizeRecord(res.record);
          saveCachedPrizeRecord(res.record);
          prevPrizeStatusRef.current = res.record.status;
        } else {
          setPrizeError(res.error);
          setPrizeErrorReason(res.reason);
        }
      });
    } else {
      ensureCompleted = true;
    }

    const unsub = subscribePrizeRedemption(recordKey, {
      onRecord: (rec) => {
        if (cancelled) return;
        if (rec) {
          if (rec.status === 'redeemed') {
            cancelClaimHold();
            setClaimSyncError('');
            setSession((prev) => {
              if (prev.status !== 'solved' || prev.claimedAtMs) return prev;
              const updated: PuzzleSession<TState> = {
                ...prev,
                claimedAtMs: rec.redeemedAtMs ?? Date.now(),
              };
              savePuzzleSession(updated);
              return updated;
            });
            if (prevPrizeStatusRef.current === 'pending') {
              audioFX.playVictory();
              navigator.vibrate?.([25, 40, 80]);
            }
          }
          prevPrizeStatusRef.current = rec.status;
          setPrizeRecord(rec);
          saveCachedPrizeRecord(rec);
          setPrizeLoading(false);
          setPrizeError('');
          setPrizeErrorReason('');
        } else if (ensureCompleted) {
          prevPrizeStatusRef.current = null;
          setPrizeRecord(null);
          clearCachedPrizeRecord(recordKey);
          setPrizeError('雲端兌獎紀錄已被總控重設，點擊下方按鈕即可重新建立兌獎紀錄。');
          setPrizeErrorReason('');
        }
      },
      onError: (err) => {
        if (cancelled) return;
        setPrizeLoading(false);
        setPrizeError((prev) => prev || err);
      },
    });

    return () => {
      cancelled = true;
      unsub();
    };
  }, [
    syncConfigured,
    session.status,
    session.startedAtMs,
    session.solvedAtMs,
    session.reloadCount,
    playerIdentity,
    meta.slug,
    meta.code,
    meta.title,
    effectiveRewardText,
    prizeRetryNonce,
    cancelClaimHold,
    getServerNow,
  ]);


  const handleInlineBindSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (bindBusy) return;
    audioFX.unlock();

    const normSerial = normalizeCardSerial(draftSerial);
    const cleanName = draftName.trim().slice(0, 32);

    const existingLocked = loadPlayerIdentity();
    if (
      existingLocked &&
      (existingLocked.cardSerial !== normSerial || existingLocked.playerName.trim() !== cleanName)
    ) {
      audioFX.playError();
      setBindError(
        `此裝置已綁定並鎖定為 ${formatPlayerLabel(existingLocked.cardSerial)}（${existingLocked.playerName}），無法自行更改身分。如誤填請聯絡工作人員／總控協助重設。`,
      );
      return;
    }

    if (!isValidCardSerialFormat(normSerial) || !isValidOfficialCardSerial(normSerial)) {
      audioFX.playError();
      setBindError(`玩家編號格式或名冊核對不正確，請輸入玩家數字編號（${OFFICIAL_CARD_RANGE_LABEL}，例如 5）。`);
      serialInputRef.current?.focus();
      return;
    }
    if (!cleanName) {
      audioFX.playError();
      setBindError('請輸入你的姓名或組內暱稱，以便現場關主核對發獎。');
      return;
    }

    setBindBusy(true);
    setBindError('');

    const solvedAt = session.solvedAtMs ?? getServerNow();
    const elapsedAtSolve = Math.max(
      0,
      Math.floor((solvedAt - (session.startedAtMs ?? solvedAt)) / 1000),
    );

    const commonParams = {
      cardSerial: normSerial,
      playerName: cleanName,
      puzzleSlug: meta.slug,
      puzzleTitle: `${meta.code}・${meta.title}`,
      rewardText: effectiveRewardText,
      elapsedSec: elapsedAtSolve,
      reloadCount: session.reloadCount || 0,
      nowMs: session.claimedAtMs ?? solvedAt,
    };

    const res = session.claimedAtMs
      ? await confirmPrizeRedemptionOnDeviceInCloud({
          ...commonParams,
          redeemedByRole: '現場關主',
        })
      : await ensurePrizeRedemptionRecordInCloud(commonParams);

    setBindBusy(false);

    if (res.ok) {
      audioFX.playTick();
      const nextId: PlayerIdentity = { cardSerial: normSerial, playerName: cleanName };
      savePlayerIdentity(nextId);
      ensuredKeyRef.current = `${res.record.recordKey}:${prizeRetryNonce}`;
      prevPrizeStatusRef.current = res.record.status;
      setPrizeRecord(res.record);
      saveCachedPrizeRecord(res.record);
      setPrizeError('');
      setPrizeErrorReason('');
      setClaimSyncError('');
      setPlayerIdentity(nextId);
      setDraftSerial(normSerial);
      setDraftName(cleanName);
    } else {
      audioFX.playError();
      setBindError(res.error);
    }
  };

  const displaySummaryNote = session.summaryNote
    ? session.summaryNote.replace(/^實體核銷：/, '已提交答案：')
    : null;

  const isCloudRedeemed = syncConfigured && prizeRecord?.status === 'redeemed';
  const isClaimedAnywhere = Boolean(session.claimedAtMs) || isCloudRedeemed;
  const isUnclaimedSolvedLock = session.status === 'solved' && !isClaimedAnywhere && !isGmMode;

  useEffect(() => {
    if (!confirmLeaveUnclaimed) return;
    if (isClaimedAnywhere || session.status !== 'solved') {
      setConfirmLeaveUnclaimed(false);
      return;
    }
    const timer = window.setTimeout(() => setConfirmLeaveUnclaimed(false), 4500);
    return () => window.clearTimeout(timer);
  }, [confirmLeaveUnclaimed, isClaimedAnywhere, session.status]);

  const showTopBackButton =
    !hideBackButton && (isUnlimited || session.status !== 'playing') && !isUnclaimedSolvedLock;
  const totalDurationMs = Math.max(1000, session.durationMs || meta.durationSec * 1000);
  const progressPct =
    session.status === 'ready'
      ? 100
      : session.status === 'timeout'
      ? 0
      : Math.min(100, Math.max(0, (remMs / totalDurationMs) * 100));

  return (
    <div className="min-h-[100dvh] w-full pv-bg-grid flex flex-col items-center justify-start sm:justify-center sm:py-4 sm:px-3">
      <div
        ref={pivotRef}
        className="w-full max-w-[440px] sm:rounded-[26px] sm:p-[1.5px] sm:bg-gradient-to-b sm:from-gold-400/65 sm:via-pine-700 sm:to-pine-900 sm:shadow-[0_24px_60px_rgba(0,0,0,0.65)]"
      >
        <div className="relative w-full min-h-[100dvh] sm:min-h-[740px] sm:rounded-[24px] bg-[#071611] flex flex-col justify-between overflow-hidden select-none pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          {/* Top Instrument HUD */}
          <header className="relative px-2.5 sm:px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2.5 border-b border-gold-500/25 bg-[#05100c]/95 backdrop-blur-md flex items-center justify-between gap-1.5 sm:gap-2 shrink-0">
            <div className="flex items-center gap-1.5 min-w-0">
              {showTopBackButton && (
                <button
                  type="button"
                  onClick={onBackHome}
                  aria-label="返回主頁"
                  className="min-w-[44px] min-h-[44px] rounded-xl pv-well border border-gold-500/30 flex items-center justify-center text-gold-200 hover:border-gold-400/55 active:scale-95 transition-transform shrink-0"
                >
                  <ChevronLeft className="w-5 h-5" strokeWidth={2.4} />
                </button>
              )}
              <button
                type="button"
                aria-label={`${meta.code} 題目代號（關主長按 3 秒開啟驗證）`}
                onPointerDown={startHold}
                onPointerUp={cancelHold}
                onPointerLeave={cancelHold}
                onPointerCancel={cancelHold}
                onContextMenu={(e) => e.preventDefault()}
                className="flex items-center gap-1.5 px-2 py-1.5 min-h-[44px] rounded-xl pv-well border border-gold-500/35 text-left active:scale-95 min-w-0 touch-none"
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
                  <span className="inline-block px-1.5 py-0.5 rounded bg-pine-900 border border-gold-500/35 text-[11px] font-extrabold text-gold-200 leading-none whitespace-nowrap">
                    {meta.code}
                  </span>
                  <div className="font-mono text-[10px] text-[#96b5a8] leading-tight whitespace-nowrap truncate max-w-[72px]">
                    {meta.seeded && session.seedNum ? `#${session.seedNum}` : meta.category}
                  </div>
                </div>
              </button>
            </div>

            <div className="flex flex-col items-center shrink-0">
              {isUnlimited ? (
                <div className="px-2.5 py-1 rounded-full bg-emerald-950/85 border border-emerald-400/50 text-xs sm:text-sm font-extrabold text-emerald-200 whitespace-nowrap">
                  ∞ 不限時
                </div>
              ) : (
                <>
                  <div className={`font-mono tabular-nums text-xl sm:text-2xl font-extrabold tracking-tight sm:tracking-wider ${timerColor}`}>
                    {formatMMSS(remMs)}
                  </div>
                  {session.reloadCount > 0 && session.status !== 'ready' && (
                    <div className="text-[10px] font-semibold text-amber-300 whitespace-nowrap">
                      曾重新整理 {session.reloadCount} 次
                    </div>
                  )}
                </>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                aria-label="切換音效"
                onClick={() => setMuted(audioFX.setMuted(!muted))}
                className="min-w-[44px] min-h-[44px] rounded-xl pv-well border border-gold-500/30 flex items-center justify-center text-gold-200 hover:border-gold-400/55 active:scale-95 transition-transform shrink-0"
              >
                {muted ? <VolumeX className="w-4 h-4 text-[#8ea99d]" /> : <Volume2 className="w-4 h-4" />}
              </button>
              {session.status === 'playing' && (
                <button
                  type="button"
                  onClick={handleBoardReset}
                  className="min-h-[44px] whitespace-nowrap px-2.5 rounded-xl pv-well border border-gold-500/30 text-xs font-bold text-[#dcebe4] flex items-center gap-1 active:scale-95 transition-transform shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-gold-300 shrink-0" />
                  <span>{meta.resetLabel}</span>
                </button>
              )}
            </div>

            {/* Live hairline countdown progress indicator */}
            {!isUnlimited && session.status === 'playing' && (
              <div aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[2px] bg-white/[0.06]">
                <div
                  className={`h-full transition-[width] duration-200 ease-linear ${
                    secLeft <= 30
                      ? 'bg-rose-400'
                      : secLeft <= 60
                      ? 'bg-amber-400'
                      : 'bg-gradient-to-r from-gold-500 via-gold-300 to-emerald-400'
                  }`}
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            )}
          </header>

          {f5Alert && (
            <div
              role="alert"
              className="px-3 py-1.5 bg-crimson-800 border-b border-rose-400/40 text-rose-100 text-center text-xs font-bold shrink-0 pv-pop-in"
            >
              ⚠ 請勿重新整理畫面，倒數計時與目前進度已自動鎖定
            </div>
          )}

          {session.status === 'playing' && (hasUsedZaWarudo || zwNotice) && (
            <div className="px-3 py-1.5 bg-black/35 border-b border-gold-500/20 shrink-0">
              <div className="flex items-center justify-center gap-1.5 text-[11px] font-extrabold text-emerald-200">
                <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{zwNotice || '已發動砸瓦魯多（本題已延長 +03:00・限用 1 次）'}</span>
              </div>
            </div>
          )}

          {/* STATE 1: READY */}
          {session.status === 'ready' && (
            <section className="flex-1 flex flex-col justify-between px-4 py-5 gap-4 overflow-y-auto">
              <div className="space-y-3.5">
                <div className="rounded-2xl pv-gold-card pv-hero-plaque p-4 space-y-2.5">
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full pv-well border border-gold-500/40 text-[11px] font-mono font-bold text-gold-300">
                    <span>✦</span>
                    <span>{meta.category}・{meta.stage}</span>
                  </div>
                  <div className="space-y-1">
                    <h1 className="font-serif text-[25px] font-extrabold tracking-wide text-gold-200 leading-tight">
                      {meta.title}
                    </h1>
                    <p className="text-xs text-[#9cb8ab]">{meta.subtitle}</p>
                  </div>
                  <ChristmasGarlandDivider />
                  <div className="rounded-xl pv-well border-l-2 border-l-gold-400 px-3.5 py-2.5 space-y-1">
                    <div className="text-xs font-extrabold text-gold-300">{meta.introHeading}</div>
                    <p className="text-xs leading-relaxed text-[#e2efe9] whitespace-pre-wrap">{meta.introText}</p>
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
                    className="w-full min-h-[44px] rounded-xl pv-well border border-gold-500/30 px-3.5 py-2 text-xs font-bold text-gold-200 flex items-center justify-center gap-1.5 active:scale-[0.98]"
                  >
                    <span>
                      {meta.rulesHeading
                        ? `ℹ️ ${meta.rulesHeading}（點擊展開）▾`
                        : 'ℹ️ 作答規則（點擊展開）▾'}
                    </span>
                  </button>
                ) : (
                  <div className="rounded-2xl pv-well border border-gold-500/30 overflow-hidden">
                    <button
                      type="button"
                      aria-expanded={true}
                      onClick={() => {
                        audioFX.unlock();
                        audioFX.playTick();
                        setRulesExpanded(false);
                      }}
                      className="w-full min-h-[44px] px-3.5 py-2 border-b border-gold-500/20 text-xs font-extrabold text-gold-200 flex items-center justify-between gap-2 active:bg-white/5"
                    >
                      <span>{meta.rulesHeading ? `ℹ️ ${meta.rulesHeading}` : 'ℹ️ 作答規則'}</span>
                      <span className="text-[11px] text-[#9ab8ab]">收合 ▴</span>
                    </button>
                    <div className="p-3.5 space-y-2 text-xs text-[#c7ddd3] leading-relaxed">
                      {meta.rulesBullets.map((b, i) => (
                        <div key={i} className="flex items-start gap-2">
                          <span className="font-mono text-gold-300 font-bold shrink-0">{i + 1}.</span>
                          <span>{b}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {meta.directComplete ? (
                <form onSubmit={(e) => void handleDirectCompleteSubmit(e)} className="space-y-3">
                  {meta.autoClue && (
                    <div className="rounded-xl bg-emerald-950/60 border border-emerald-400/45 p-3 space-y-1 text-xs">
                      <div className="font-extrabold text-emerald-200">
                        📜 完成後將自動寫入線索庫
                      </div>
                      <div className="text-[#e6f1ec] font-bold">{meta.autoClue.clueTitle}</div>
                    </div>
                  )}

                  {playerIdentity ? (
                    <div className="rounded-xl pv-well border border-emerald-400/40 px-3.5 py-2.5 space-y-1.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0 flex items-center gap-2">
                          <IdCard className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
                          <span className="px-2 py-0.5 rounded bg-gold-400/20 border border-gold-400/50 font-mono font-extrabold text-gold-200 shrink-0">
                            {formatPlayerLabel(playerIdentity.cardSerial)}
                          </span>
                          <span className="font-extrabold text-white truncate">{playerIdentity.playerName}</span>
                        </div>
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-950/80 border border-emerald-400/50 text-[10.5px] font-extrabold text-emerald-200 shrink-0 whitespace-nowrap">
                          <Lock className="w-3 h-3" aria-hidden="true" />
                          <span>已鎖定</span>
                        </span>
                      </div>
                      <p className="text-[10.5px] text-[#9bb8ab] leading-snug">
                        身分綁定後不可自行更改；如誤填請聯絡工作人員／總控協助重設。
                      </p>
                    </div>
                  ) : (
                    <div className="rounded-2xl pv-gold-card p-3.5 space-y-2.5 text-xs">
                      <div className="font-extrabold text-gold-200 flex items-center gap-1.5">
                        <IdCard className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
                        <span>輸入玩家數字編號與名字（寫入個人線索庫用）</span>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div className="space-y-1">
                          <label htmlFor="t000-serial" className="block text-[11px] font-bold text-[#c7ddd3]">
                            玩家數字編號（{OFFICIAL_CARD_RANGE_LABEL}）
                          </label>
                          <input
                            ref={serialInputRef}
                            id="t000-serial"
                            type="text"
                            inputMode="numeric"
                            required
                            autoCorrect="off"
                            spellCheck={false}
                            value={draftSerial}
                            onChange={(e) => {
                              setDraftSerial(e.target.value);
                              if (directCompleteError) setDirectCompleteError('');
                            }}
                            placeholder="例如 5（1–40）"
                            className="w-full min-h-[44px] px-3 py-2 rounded-xl pv-well border border-gold-500/45 font-mono text-sm font-bold text-white focus:outline-none focus:border-gold-300"
                          />
                        </div>
                        <div className="space-y-1">
                          <label htmlFor="t000-name" className="block text-[11px] font-bold text-[#c7ddd3]">
                            參加者名稱
                          </label>
                          <input
                            id="t000-name"
                            type="text"
                            required
                            maxLength={32}
                            value={draftName}
                            onChange={(e) => {
                              setDraftName(e.target.value);
                              if (directCompleteError) setDirectCompleteError('');
                            }}
                            placeholder="輸入你的名稱"
                            className="w-full min-h-[44px] px-3 py-2 rounded-xl pv-well border border-gold-500/45 text-sm font-bold text-white focus:outline-none focus:border-gold-300"
                          />
                        </div>
                      </div>
                      <p className="text-[11px] font-bold text-amber-200/95 leading-snug">
                        ⚠️ 確認綁定後將鎖定於此裝置，無法自行更改身分，請確認號碼與姓名無誤。
                      </p>
                    </div>
                  )}

                  {directCompleteError && (
                    <div
                      role="alert"
                      className="rounded-xl bg-crimson-900/85 border border-rose-400/60 px-3 py-2 flex items-start gap-2 text-xs font-bold text-rose-100"
                    >
                      <AlertCircle className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>{directCompleteError}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={directCompleteBusy}
                    className="w-full min-h-[54px] py-3.5 px-5 rounded-2xl font-extrabold text-base tracking-wide text-pine-950 bg-gradient-to-b from-emerald-300 via-emerald-400 to-emerald-500 border border-emerald-200/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.4),0_8px_22px_rgba(0,0,0,0.4)] flex items-center justify-center gap-2 active:scale-[0.985] disabled:opacity-55 transition-all"
                  >
                    <CheckCircle2 className="w-5 h-5 shrink-0" strokeWidth={2.4} aria-hidden="true" />
                    <span>{directCompleteBusy ? '寫入 Firebase 線索庫中…' : '✅ 完成任務'}</span>
                  </button>
                  <p className="text-center text-[11px] text-[#9cb8ab] leading-relaxed">{meta.rewardText}</p>
                </form>
              ) : (
                <div className="space-y-2.5">
                  <p className="text-center text-xs font-medium text-amber-200/90 leading-snug">
                    {isUnlimited
                      ? '本題不限時，可隨時離開並於稍後繼續作答。'
                      : '請確認已領取題紙並與隊友準備好再按，開始後無法暫停。'}
                  </p>
                  <button
                    type="button"
                    onClick={startChallenge}
                    className="w-full min-h-[54px] py-3.5 px-5 rounded-2xl pv-btn-brass font-extrabold text-base tracking-wide"
                  >
                    {isUnlimited ? (
                      '開始挑戰（不限時）'
                    ) : (
                      <>
                        開始挑戰 <span className="font-mono tabular-nums ml-1">{formatMMSS(meta.durationSec * 1000)}</span>
                      </>
                    )}
                  </button>
                  <p className="text-center text-[11px] text-[#9cb8ab] leading-relaxed">{meta.rewardText}</p>
                </div>
              )}
            </section>
          )}

          {/* STATE 2: PLAYING */}
          {session.status === 'playing' && (
            <section className="flex-1 flex flex-col min-h-0">
              {meta.showContentDrawerInPlaying && meta.rulesBullets.length > 0 && (
                <div className="px-3.5 pt-2.5 pb-1 shrink-0">
                  <div className="rounded-xl pv-well border border-gold-500/35 overflow-hidden">
                    <button
                      type="button"
                      aria-expanded={playingMemoOpen}
                      onClick={() => {
                        audioFX.unlock();
                        audioFX.playTick();
                        setPlayingMemoOpen((v) => !v);
                      }}
                      className="w-full min-h-[38px] px-3 py-1.5 text-xs font-extrabold text-gold-200 flex items-center justify-between gap-2 active:bg-white/5"
                    >
                      <span>📋 {meta.rulesHeading || '操作備忘／任務內容'}</span>
                      <span className="text-[11px] text-[#9ab8ab]">
                        {playingMemoOpen ? '收合 ▴' : '點擊展開 ▾'}
                      </span>
                    </button>
                    {playingMemoOpen && (
                      <div className="px-3 py-2.5 border-t border-gold-500/20 space-y-1.5 text-xs text-[#d6e7df] leading-relaxed max-h-40 overflow-y-auto">
                        {meta.rulesBullets.map((b, i) => (
                          <div key={i} className="flex items-start gap-2">
                            <span className="font-mono text-gold-300 font-bold shrink-0">•</span>
                            <span className="whitespace-pre-wrap">{b}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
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
            const claimedAtDisplayMs =
              prizeRecord?.status === 'redeemed'
                ? (prizeRecord.redeemedAtMs ?? session.claimedAtMs)
                : session.claimedAtMs;

            return (
            <section className="flex-1 flex flex-col justify-between px-4 py-4 gap-3 overflow-y-auto">
              <div className="pv-victory-border rounded-2xl p-[2px] shadow-[0_12px_36px_rgba(0,0,0,0.55)]">
                <div className="rounded-[14px] bg-[#06130e] p-4 text-center space-y-3">
                  <div
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-extrabold ${
                      isClaimedAnywhere
                        ? 'bg-amber-950/90 border-amber-400/70 text-amber-200'
                        : 'bg-emerald-950/90 border-emerald-400/60 text-emerald-200'
                    }`}
                  >
                    <span>✦</span>
                    <span>{isClaimedAnywhere ? '關主已完成發獎' : '答對了！請交給關主確認領獎'}</span>
                  </div>

                  <div>
                    <h2 className="font-serif text-3xl font-extrabold tracking-[0.14em] text-gold-200">
                      通關成功
                    </h2>
                    <p className="mt-1 text-sm font-semibold text-[#d2e4dc]">
                      {meta.code}・{meta.title}
                      {meta.seeded && session.seedNum ? (
                        <span className="ml-1.5 font-mono text-xs text-gold-300">#{session.seedNum}</span>
                      ) : null}
                    </p>
                    {displaySummaryNote && (
                      <div className="mt-2 inline-block px-3 py-1 rounded-lg pv-well border border-gold-500/35 font-mono text-xs text-gold-200">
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
                      className="w-full min-h-[44px] rounded-xl pv-well border border-gold-500/30 px-3 py-2 text-xs font-bold text-emerald-200 flex items-center justify-center gap-1.5 active:scale-[0.98]"
                    >
                      <span>
                        {solvedStatsExpanded
                          ? `📊 用時 ${elapsedText}・畫面正常 ✓（收合 ▴）`
                          : `📊 用時 ${elapsedText}・畫面正常 ✓（詳情 ▾）`}
                      </span>
                    </button>
                  ) : (
                    <div className="rounded-xl bg-crimson-900/85 border border-amber-400/70 px-3 py-2 text-xs font-extrabold text-amber-200">
                      ⚠️ 曾重新整理 {session.reloadCount} 次，請關主核對時間紀錄
                    </div>
                  )}

                  {showFullStats && (
                    <div
                      className={`grid grid-cols-2 gap-2 text-left pv-pop-in ${
                        hasReloadWarning ? 'rounded-xl p-1.5 bg-rose-950/35 border border-rose-500/45' : ''
                      }`}
                    >
                      <div className="rounded-xl pv-well p-2.5">
                        <div className="text-[11px] text-[#8eada0]">作答用時</div>
                        <div className="font-mono tabular-nums text-base font-bold text-white">
                          {elapsedText}
                        </div>
                      </div>
                      <div className="rounded-xl pv-well p-2.5">
                        <div className="text-[11px] text-[#8eada0]">剩餘時間</div>
                        <div className="font-mono tabular-nums text-base font-bold text-emerald-300">
                          {isUnlimited ? '∞ 不限時' : formatMMSS(remMs)}
                        </div>
                      </div>
                      <div className="rounded-xl pv-well p-2.5">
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
                            : 'pv-well'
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

                  <div className="rounded-xl pv-well px-3.5 py-2 flex items-center justify-between text-xs">
                    <span className="flex items-center gap-2 text-[#a5c1b5]">
                      <span className="w-2 h-2 rounded-full bg-emerald-400 pv-live-dot" />
                      <span>即時對時（現場確認用）</span>
                    </span>
                    <span className="font-mono tabular-nums font-bold text-sky-300">{formatClock(nowMs)}</span>
                  </div>
                </div>
              </div>

              {/* Dedicated Task Completion & Auto-Clue Redemption Card (Formal 36 Missions + T000) */}
              {meta.autoClue && (
                <div className="rounded-2xl pv-gold-card border-emerald-400/60 p-3.5 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-serif text-sm font-extrabold text-gold-200 flex items-center gap-1.5">
                      <ScrollText className="w-4 h-4 text-emerald-300 shrink-0" aria-hidden="true" />
                      <span>{meta.directComplete ? '任務完成兌獎畫面' : '📜 解謎後線索'}</span>
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border shrink-0 ${
                        !playerIdentity
                          ? 'bg-amber-950/85 border-amber-400/55 text-amber-200'
                          : autoClueStatus === 'saved'
                          ? 'bg-emerald-950/90 border-emerald-400/65 text-emerald-200'
                          : autoClueStatus === 'error'
                          ? 'bg-crimson-900/90 border-rose-400/65 text-rose-100'
                          : 'bg-amber-950/85 border-amber-400/55 text-amber-200'
                      }`}
                    >
                      {!playerIdentity
                        ? '📌 綁定村民證後自動收藏'
                        : autoClueStatus === 'saved'
                        ? '✓ 已寫入線索庫'
                        : autoClueStatus === 'error'
                        ? '⚠ 寫入待重試'
                        : '⏳ 寫入線索庫中…'}
                    </span>
                  </div>

                  <div className="rounded-xl pv-well p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#9cb8ab]">任務編號：</span>
                      <strong className="font-mono text-gold-200">{meta.code}</strong>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#9cb8ab] shrink-0">獲得線索：</span>
                      <strong className="text-emerald-200 text-right">{meta.autoClue.clueTitle}</strong>
                    </div>
                    {meta.autoClue.clueBody && (
                      <div className="rounded-lg bg-emerald-950/45 border border-emerald-400/35 px-3 py-2 text-xs leading-relaxed text-[#e3f2ec] whitespace-pre-wrap">
                        <RichClueText text={meta.autoClue.clueBody} />
                      </div>
                    )}
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#9cb8ab] shrink-0">參加者名稱：</span>
                      <strong className="text-white text-right">
                        {playerIdentity
                          ? `${playerIdentity.playerName}（${formatPlayerLabel(playerIdentity.cardSerial)}）`
                          : '尚未綁定玩家編號（於上方綁定即自動收藏）'}
                      </strong>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#9cb8ab]">核銷狀態：</span>
                      <strong className={isClaimedAnywhere ? 'text-emerald-300' : 'text-amber-300'}>
                        {isClaimedAnywhere ? '✅ 已核銷領獎' : '🟡 待 GM 核銷領獎'}
                      </strong>
                    </div>
                  </div>

                  {autoClueStatus === 'error' && autoClueError && (
                    <div className="rounded-xl bg-crimson-900/80 border border-rose-400/55 px-3 py-2 space-y-2 text-[11px] text-rose-100">
                      <div>{autoClueError}</div>
                      <button
                        type="button"
                        onClick={() => void handleRetryAutoClue()}
                        className="w-full min-h-[38px] px-3 py-1.5 rounded-lg pv-btn-brass text-xs font-extrabold"
                      >
                        🔄 重新寫入 Firebase 線索庫
                      </button>
                    </div>
                  )}

                  {onNavigate && !isUnclaimedSolvedLock && (
                    <button
                      type="button"
                      onClick={() => {
                        audioFX.playTick();
                        onNavigate('#/clues');
                      }}
                      className="w-full min-h-[44px] px-3.5 py-2 rounded-xl pv-btn-brass text-xs font-extrabold flex items-center justify-center gap-1.5"
                    >
                      <ScrollText className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>📜 立即前往「線索冊」查看新線索</span>
                    </button>
                  )}
                  {isUnclaimedSolvedLock && (
                    <div className="rounded-xl bg-amber-950/60 border border-amber-400/40 px-3 py-2 text-[11px] font-bold text-amber-200 text-center">
                      🔒 請先讓關主完成發獎，領獎後即可前往「線索冊」查看新線索
                    </div>
                  )}
                </div>
              )}

              {/* GM Reward Quick-Reference Card */}
              <div className="rounded-2xl pv-gold-card p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-extrabold text-gold-200 flex items-center gap-1.5">
                    <span>🎁 關主應發獎勵速查卡</span>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border shrink-0 ${
                      isT000
                        ? 'bg-emerald-950/90 border-emerald-400/60 text-emerald-200'
                        : isJailPuzzle
                        ? 'bg-sky-950/90 border-sky-400/60 text-sky-200'
                        : isEscapePuzzle
                        ? 'bg-amber-950/90 border-amber-400/70 text-amber-200'
                        : meta.directComplete
                        ? 'bg-emerald-950/90 border-emerald-400/60 text-emerald-200'
                        : isHighReward
                        ? 'bg-amber-950/90 border-amber-400/60 text-amber-200'
                        : 'pv-well border-gold-500/40 text-gold-300'
                    }`}
                  >
                    {isT000
                      ? '測試任務（2 枚薑餅幣）'
                      : isJailPuzzle
                      ? '越獄減刑專用（-10 分鐘）'
                      : isEscapePuzzle
                      ? '遁逃構想（改發雪橇部件）'
                      : meta.directComplete
                      ? '測試任務（免派實體幣）'
                      : isHighReward
                      ? '高額題（願力匯聚）'
                      : '一般線索題'}
                  </span>
                </div>

                {meta.directComplete || isT000 || isJailPuzzle ? (
                  <div className="rounded-xl pv-well px-3 py-2.5 text-xs font-bold leading-relaxed text-[#f5f3ea]">
                    {effectiveRewardText}
                  </div>
                ) : (
                  <div className="rounded-xl pv-well border border-gold-500/25 overflow-hidden">
                    <table className="w-full table-fixed text-center border-collapse text-[11px]">
                      <thead>
                        <tr className="bg-gold-500/15 text-gold-200 border-b border-gold-500/25">
                          <th scope="col" className="py-1.5 px-1 font-extrabold border-r border-gold-500/20 w-[26%]">
                            成功解題
                          </th>
                          <th scope="col" className="py-1.5 px-0.5 font-extrabold border-r border-gold-500/15">
                            1人
                          </th>
                          <th scope="col" className="py-1.5 px-0.5 font-extrabold border-r border-gold-500/15">
                            2人
                          </th>
                          <th scope="col" className="py-1.5 px-0.5 font-extrabold border-r border-gold-500/15">
                            3人
                          </th>
                          <th scope="col" className="py-1.5 px-0.5 font-extrabold border-r border-gold-500/15">
                            4人
                          </th>
                          <th scope="col" className="py-1.5 px-0.5 font-extrabold">
                            5人
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {isEscapePuzzle ? (
                          <tr className="border-b border-gold-500/20 bg-amber-950/35">
                            <th scope="row" className="py-2 px-1 font-extrabold text-amber-200 bg-amber-950/60 border-r border-gold-500/20 leading-tight">
                              雪橇部件
                            </th>
                            <td colSpan={5} className="py-2 px-2 text-center font-bold text-amber-100 leading-snug">
                              每人 1 個相應雪橇部件（取代薑餅幣）
                            </td>
                          </tr>
                        ) : (
                          <tr className="border-b border-gold-500/20">
                            <th scope="row" className="py-2 px-1 font-extrabold text-[#f5f3ea] bg-pine-900/50 border-r border-gold-500/20">
                              薑餅幣
                            </th>
                            <td className="py-2 px-0.5 font-mono tabular-nums font-extrabold text-gold-200 border-r border-gold-500/15">$6</td>
                            <td className="py-2 px-0.5 font-mono tabular-nums font-extrabold text-gold-200 border-r border-gold-500/15">$8</td>
                            <td className="py-2 px-0.5 font-mono tabular-nums font-extrabold text-gold-200 border-r border-gold-500/15">$30</td>
                            <td className="py-2 px-0.5 font-mono tabular-nums font-extrabold text-gold-200 border-r border-gold-500/15">$32</td>
                            <td className="py-2 px-0.5 font-mono tabular-nums font-extrabold text-gold-200">$30</td>
                          </tr>
                        )}
                        <tr className={isEscapePuzzle ? '' : 'border-b border-gold-500/20'}>
                          <th scope="row" className="py-2 px-1 font-extrabold text-[#f5f3ea] bg-pine-900/50 border-r border-gold-500/20">
                            道具卡
                          </th>
                          <td className="py-2 px-0.5 font-mono tabular-nums font-extrabold text-emerald-200 border-r border-gold-500/15">0</td>
                          <td className="py-2 px-0.5 font-mono tabular-nums font-extrabold text-emerald-200 border-r border-gold-500/15">1</td>
                          <td className="py-2 px-0.5 font-mono tabular-nums font-extrabold text-emerald-200 border-r border-gold-500/15">1</td>
                          <td className="py-2 px-0.5 font-mono tabular-nums font-extrabold text-emerald-200 border-r border-gold-500/15">2</td>
                          <td className="py-2 px-0.5 font-mono tabular-nums font-extrabold text-emerald-200">2</td>
                        </tr>
                        {!isEscapePuzzle && (
                          <tr className="bg-amber-950/35">
                            <th scope="row" className="py-2 px-1 font-extrabold text-amber-200 bg-amber-950/60 border-r border-gold-500/20 leading-tight">
                              遁逃構想
                            </th>
                            <td colSpan={5} className="py-2 px-2 text-center font-bold text-amber-100 leading-snug">
                              僅取代薑餅幣，改為每人 1 個相應雪橇部件（道具卡照常派發）
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Optional Player Identity Binding (for auto-clue & cloud redemption sync) */}
              {syncConfigured && (
                !playerIdentity ? (
                  <div className="rounded-2xl pv-gold-card border-amber-400/50 p-3.5 space-y-3">
                    <div className="space-y-1">
                      <h3
                        id="puzzle-prize-bind-heading"
                        className="font-serif text-sm font-extrabold text-gold-200 flex items-center gap-1.5"
                      >
                        <IdCard className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
                        <span>綁定玩家身分・登記任務兌獎紀錄</span>
                      </h3>
                      <p className="text-[11px] leading-relaxed text-[#b8d1c6]">
                        填寫編號後會自動登記雲端紀錄（僅用於防重複領獎與線索收集，姓名與編號不會公開）。
                      </p>
                    </div>

                    <form
                      onSubmit={(e) => void handleInlineBindSubmit(e)}
                      aria-labelledby="puzzle-prize-bind-heading"
                      className="space-y-2.5"
                    >
                      <div className="space-y-1">
                        <label
                          htmlFor="puzzle-prize-serial"
                          className="block text-xs font-extrabold text-gold-200"
                        >
                          玩家數字編號 <span aria-hidden="true" className="text-rose-300">*</span>
                        </label>
                        <input
                          ref={serialInputRef}
                          id="puzzle-prize-serial"
                          name="cardSerial"
                          type="text"
                          inputMode="numeric"
                          required
                          autoCorrect="off"
                          spellCheck={false}
                          enterKeyHint="next"
                          aria-invalid={bindError ? 'true' : undefined}
                          aria-describedby="puzzle-prize-serial-help"
                          value={draftSerial}
                          onChange={(e) => {
                            setDraftSerial(e.target.value);
                            if (bindError) setBindError('');
                          }}
                          placeholder="輸入數字編號（1–40，例如 5）"
                          className="w-full min-h-[48px] px-3 py-2 rounded-xl pv-well border border-gold-500/45 font-mono text-base sm:text-sm font-bold text-[#f5f3ea] placeholder:font-sans placeholder:font-normal placeholder:text-[#7c9b8d] focus:outline-none focus:border-gold-300 select-text"
                        />
                        <span id="puzzle-prize-serial-help" className="block text-[11px] text-[#9cb8ab]">
                          請輸入你的玩家數字編號（{OFFICIAL_CARD_RANGE_LABEL}）；換手機時輸入相同數字＋名字即可無縫找回紀錄
                        </span>
                      </div>

                      <div className="space-y-1">
                        <label
                          htmlFor="puzzle-prize-name"
                          className="block text-xs font-extrabold text-gold-200"
                        >
                          玩家姓名／暱稱 <span aria-hidden="true" className="text-rose-300">*</span>
                        </label>
                        <input
                          id="puzzle-prize-name"
                          name="playerName"
                          type="text"
                          required
                          autoComplete="name"
                          enterKeyHint="done"
                          maxLength={32}
                          value={draftName}
                          onChange={(e) => {
                            setDraftName(e.target.value);
                            if (bindError) setBindError('');
                          }}
                          placeholder="輸入你的名字或組內稱呼"
                          className="w-full min-h-[48px] px-3 py-2 rounded-xl pv-well border border-gold-500/45 text-base sm:text-sm font-bold text-[#f5f3ea] placeholder:font-normal placeholder:text-[#7c9b8d] focus:outline-none focus:border-gold-300 select-text"
                        />
                      </div>

                      <p className="text-[11px] font-bold text-amber-200/95 leading-snug">
                        ⚠️ 確認綁定後將鎖定於此裝置，無法自行更改身分，請確認號碼與姓名無誤。
                      </p>

                      {bindError && (
                        <div
                          role="alert"
                          className="rounded-xl bg-crimson-900/85 border border-rose-400/60 px-3 py-2 text-xs font-bold text-rose-100 leading-relaxed"
                        >
                          {bindError}
                        </div>
                      )}

                      <button
                        type="submit"
                        disabled={bindBusy}
                        className="w-full min-h-[48px] px-4 py-2.5 rounded-xl pv-btn-brass text-sm font-extrabold flex items-center justify-center gap-1.5 disabled:opacity-55"
                      >
                        <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>{bindBusy ? '正在登記兌獎紀錄…' : '綁定並登記兌獎紀錄'}</span>
                      </button>
                    </form>
                  </div>
                ) : (
                  <div className="rounded-xl pv-well px-3.5 py-2 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0 flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded-md bg-gold-400/20 border border-gold-400/50 font-mono font-extrabold text-gold-200 shrink-0">
                        {formatPlayerLabel(playerIdentity.cardSerial)}
                      </span>
                      <span className="font-extrabold text-[#f5f3ea] truncate">
                        {playerIdentity.playerName}
                      </span>
                    </div>
                    <span className="text-[11px] font-bold text-emerald-300 shrink-0">
                      {prizeLoading ? '⏳ 雲端同步中…' : '✓ 已綁定身分'}
                    </span>
                  </div>
                )
              )}

              {/* Direct GM Long-Press Award Operation Block */}
              <div
                className={`rounded-2xl p-3.5 space-y-2.5 border transition-colors ${
                  isClaimedAnywhere
                    ? 'bg-emerald-950/75 border-2 border-dashed border-emerald-400/80 shadow-[0_8px_24px_rgba(0,0,0,0.4)]'
                    : 'bg-[#091411]/95 border-dashed border-rose-400/45'
                }`}
              >
                <div className="text-center text-xs font-extrabold tracking-wide text-rose-300">
                  ⛔ 玩家請勿點擊，交由現場關主操作
                </div>

                {!isClaimedAnywhere ? (
                  <>
                    <button
                      type="button"
                      disabled={claimSubmitting}
                      onPointerDown={startClaimHold}
                      onPointerUp={cancelClaimHold}
                      onPointerLeave={cancelClaimHold}
                      onPointerCancel={cancelClaimHold}
                      onContextMenu={(e) => e.preventDefault()}
                      className={`relative overflow-hidden w-full min-h-[54px] px-4 py-3 rounded-xl font-extrabold text-sm tracking-wide border transition-colors touch-none select-none disabled:opacity-65 ${
                        isClaimHolding
                          ? 'bg-crimson-900/95 border-amber-300/80 text-white'
                          : 'pv-well border-rose-400/50 text-rose-100'
                      }`}
                    >
                      <div
                        ref={claimBarRef}
                        style={{ width: '0%' }}
                        className="pointer-events-none absolute inset-y-0 left-0 bg-gradient-to-r from-amber-400/80 via-amber-300/85 to-emerald-400/90"
                      />
                      <span className="relative z-10 drop-shadow-[0_1px_2px_rgba(0,0,0,0.75)]">
                        {claimSubmitting
                          ? '正在更新雲端狀態…'
                          : isClaimHolding
                          ? '按住確認中...'
                          : '關主確認發獎'}
                      </span>
                    </button>

                    {(claimSyncError || (syncConfigured && playerIdentity && prizeError)) && (
                      <div
                        role="alert"
                        className="rounded-xl bg-crimson-900/80 border border-rose-400/60 px-3 py-2.5 space-y-2 text-center"
                      >
                        <div className="text-xs font-bold text-rose-100 leading-relaxed">
                          {claimSyncError || prizeError}
                        </div>
                        {syncConfigured &&
                          playerIdentity &&
                          (prizeErrorReason === 'bound_other_device' ||
                            prizeErrorReason === 'name_mismatch' ||
                            prizeErrorReason === 'invalid_identity') && (
                            <button
                              type="button"
                              onClick={() => {
                                audioFX.playTick();
                                setPlayerIdentity(null);
                                setBindError('');
                                setPrizeError('');
                                setPrizeErrorReason('');
                                setClaimSyncError('');
                                ensuredKeyRef.current = '';
                              }}
                              className="w-full min-h-[42px] px-3 py-1.5 rounded-xl pv-btn-brass text-xs font-extrabold"
                            >
                              改填其他玩家編號
                            </button>
                          )}
                        {syncConfigured && playerIdentity && !claimSyncError && prizeError && (
                          <button
                            type="button"
                            onClick={() => {
                              audioFX.playTick();
                              setPrizeRetryNonce((n) => n + 1);
                            }}
                            className="w-full min-h-[42px] px-3 py-1.5 rounded-xl pv-btn-ghost text-xs font-extrabold text-rose-100"
                          >
                            🔄 重新同步雲端紀錄
                          </button>
                        )}
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled
                      aria-disabled="true"
                      className="w-full min-h-[54px] px-4 py-3 rounded-xl font-extrabold text-sm tracking-wide bg-emerald-900/95 border-2 border-emerald-300 text-white flex items-center justify-center gap-2 opacity-90 cursor-not-allowed shadow-inner pv-pop-in"
                    >
                      <ShieldCheck className="w-5 h-5 text-emerald-200 shrink-0" aria-hidden="true" />
                      <span>✅ 已領獎</span>
                    </button>
                    <div role="status" className="text-center space-y-1">
                      <div className="text-xs font-extrabold tracking-wide text-emerald-200">
                        關主已發獎
                        {claimedAtDisplayMs ? `（${formatClock(claimedAtDisplayMs)}）` : ''}
                        {prizeRecord?.status === 'redeemed' && prizeRecord.redeemedByRole
                          ? `・${prizeRecord.redeemedByRole}`
                          : ''}
                        {' — 不可重複領取'}
                      </div>
                      <div className="text-[11px] font-semibold text-emerald-200/80 leading-relaxed">
                        {syncConfigured && !playerIdentity
                          ? '已於本機標記已領獎；填寫上方玩家編號可同步至雲端。'
                          : '此任務獎勵已完成核銷並鎖定，重新整理亦不會清除。'}
                      </div>
                    </div>
                  </>
                )}
              </div>

              {/* Exit Navigation (locked with 2-step escape hatch before claiming, prominent once claimed) */}
              {!isUnclaimedSolvedLock ? (
                <button
                  type="button"
                  onClick={onBackHome}
                  className="w-full min-h-[50px] px-4 py-3 rounded-xl pv-btn-brass font-extrabold text-sm tracking-wide"
                >
                  🏠 完成，返回主頁
                </button>
              ) : (
                <div className="space-y-2">
                  <div
                    role="status"
                    className="rounded-xl pv-well border border-amber-400/45 px-3.5 py-2.5 text-center text-xs font-bold text-amber-200 leading-relaxed"
                  >
                    🔒 關主尚未發獎・請出示此畫面予現場關主長按「關主確認發獎」，核銷完成後即可返回主頁
                  </div>

                  {!confirmLeaveUnclaimed ? (
                    <button
                      type="button"
                      onClick={() => {
                        audioFX.playTick();
                        setConfirmLeaveUnclaimed(true);
                      }}
                      className="w-full py-2 text-[11px] font-semibold text-[#9bb8ab] hover:text-gold-200 underline underline-offset-2"
                    >
                      需要臨時查看其他頁面？暫時離開
                    </button>
                  ) : (
                    <div
                      role="alert"
                      className="rounded-xl bg-amber-950/75 border border-amber-400/55 p-3 space-y-2.5 text-center"
                    >
                      <div className="text-[11.5px] font-bold text-amber-100 leading-relaxed">
                        ⚠️ 關主尚未發獎！確定暫時離開？稍後可點頂部「待領獎」橫幅隨時回到此兌獎頁
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            audioFX.playTick();
                            setConfirmLeaveUnclaimed(false);
                          }}
                          className="min-h-[42px] px-3 py-2 rounded-xl pv-btn-brass text-xs font-extrabold"
                        >
                          留在兌獎頁
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            audioFX.playTick();
                            setConfirmLeaveUnclaimed(false);
                            onBackHome();
                          }}
                          className="min-h-[42px] px-3 py-2 rounded-xl pv-btn-ghost text-xs font-bold text-amber-100"
                        >
                          確定暫時離開
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </section>
            );
          })()}

          {/* STATE 4: TIMEOUT */}
          {session.status === 'timeout' && (
            <section className="flex-1 flex flex-col justify-between px-5 py-6 gap-5">
              <div className="my-auto rounded-2xl pv-gold-card pv-hero-plaque border-rose-500/45 p-6 text-center space-y-4">
                <div className="w-14 h-14 mx-auto rounded-2xl bg-crimson-900/75 border border-rose-400/50 flex items-center justify-center text-rose-200">
                  <Clock className="w-7 h-7" />
                </div>
                <div className="space-y-1.5">
                  <h2 className="font-serif text-2xl font-extrabold text-rose-200 tracking-wide">時間已到</h2>
                  <ChristmasGarlandDivider />
                </div>
                <p className="text-sm leading-relaxed text-[#c6dad0]">
                  這題已結束。逾時不會扣分或領取煤炭卡，請把題紙交還給據點關主，繼續探索山村吧！
                </p>
                <div className="rounded-xl pv-well p-3 text-xs text-[#9bb8ab] flex items-center justify-between">
                  <span>畫面狀態</span>
                  <span className="font-bold text-white">
                    {session.reloadCount === 0 ? '畫面正常 ✓' : `曾重新整理 ${session.reloadCount} 次`}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={onBackHome}
                className="w-full min-h-[52px] px-4 py-3 rounded-2xl pv-btn-brass font-extrabold text-sm tracking-wide"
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
