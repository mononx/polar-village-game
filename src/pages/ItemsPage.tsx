import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  Backpack,
  CheckCircle2,
  Clock,
  Copy,
  FileCheck2,
  IdCard,
  Lock,
  Search,
  Shield,
  ShieldAlert,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';
import { isValidOfficialCardSerial } from '../data/cards';
import { audioFX } from '../lib/audio';
import { acquireBodyScrollLock } from '../lib/scrollLock';
import { getFirebaseConfig, isLiveSyncConfigured } from '../lib/firebaseConfig';
import {
  getStaffCloudRole,
  subscribeStaffCloudAuth,
  type LiveConnectionStatus,
  type StaffCloudRole,
} from '../lib/liveSync';
import {
  bindPlayerCardInCloud,
  isValidCardSerialFormat,
  loadPlayerIdentity,
  normalizeCardSerial,
  PLAYER_IDENTITY_EVENT,
  savePlayerIdentity,
  type PlayerIdentity,
} from '../lib/playerIdentity';
import { OFFICIAL_CARD_RANGE_LABEL, formatPlayerLabel } from '../lib/playerConfig';
import {
  ensureTestingItemsInitializedInCloud,
  evaluatePublicItemAvailability,
  extractItemIdFromScan,
  fetchItemEffectEventOnce,
  fetchPublicItemAvailabilityOnce,
  isValidItemId,
  loadSecretItemForActivationInCloud,
  normalizeItemId,
  normalizePublicLookupCode,
  computeWineScore,
  inferItemEffectType,
  resolveCurrentGameRound,
  resolveEffectiveItemStatus,
  settleItemEffectEventInCloud,
  subscribeGameItem,
  subscribeItemEffectEvent,
  subscribePublicItemAvailability,
  useGameItemInCloud,
  type GameItemRecord,
  type ItemEffectEventRecord,
  type PublicItemAvailability,
} from '../lib/itemSystem';
import { evaluateScheduleAt, type GameScheduleState } from '../lib/gameSchedule';
import { ChristmasGarlandDivider } from '../components/ChristmasAtmosphere';
import { LiveServerClockBanner } from '../components/LiveServerClockBanner';
import { BottomSheetModal } from '../components/ui/BottomSheetModal';
import { GmItemManagerPanel } from '../components/gm/GmItemManagerPanel';
import { EditableText } from '../components/EditableText';
import {
  autoApplyZaWarudoExtensionInCloud,
  readActivePuzzleHint,
} from '../lib/puzzleExtensions';

export interface ItemsPageProps {
  initialMode?: 'status' | 'use' | 'settle';
  initialItemId?: string;
  initialEventId?: string;
  isGmMode: boolean;
  twistUnlocked: boolean;
  isPlayerJailed?: boolean;
  serverTimeOffsetMs?: number;
  liveStatus?: LiveConnectionStatus;
  liveSyncError?: string;
  gameSchedule?: GameScheduleState | null;
  liveStepIdx?: number | null;
  onBack: () => void;
  onGoToGmLogin?: () => void;
}

type UseFlowStage = 'lookup' | 'preview' | 'presenting' | 'completed';

interface CompletedItemReceipt {
  item: GameItemRecord;
  actorLabel: string;
  confirmedAtMs: number;
  effectEvent: ItemEffectEventRecord;
  autoZaWarudo?: {
    ok: boolean;
    puzzleSlug?: string;
    puzzleLabel?: string;
    message: string;
  };
}

function formatClockHMS(ms: number | null): string {
  if (!ms || !Number.isFinite(ms)) return '尚未使用';
  return new Date(ms).toTimeString().slice(0, 8);
}

function syncItemsUrlHash(params: {
  mode: 'status' | 'use' | 'manage';
  itemId?: string;
  isGmMode: boolean;
}): void {
  if (typeof window === 'undefined') return;
  try {
    const query = new URLSearchParams();
    query.set('mode', params.mode === 'use' ? 'use' : 'status');
    if (params.mode === 'status' && params.itemId && isValidItemId(params.itemId)) {
      query.set('id', params.itemId);
    }
    if (params.isGmMode) {
      query.set('role', 'gm');
    }
    const nextHash = `#/items?${query.toString()}`;
    if (window.location.hash !== nextHash) {
      window.history.replaceState(
        null,
        '',
        `${window.location.pathname}${window.location.search}${nextHash}`,
      );
    }
  } catch {
    // ignore history errors
  }
}

export const ItemsPage: React.FC<ItemsPageProps> = ({
  initialMode = 'status',
  initialItemId = '',
  initialEventId = '',
  isGmMode,
  twistUnlocked,
  isPlayerJailed = false,
  serverTimeOffsetMs = 0,
  liveStatus = 'unconfigured',
  liveSyncError = '',
  gameSchedule = null,
  liveStepIdx = null,
  onBack,
  onGoToGmLogin,
}) => {
  const syncConfigured = useMemo(() => isLiveSyncConfigured(), []);
  const firebaseCfg = useMemo(() => getFirebaseConfig(), []);
  const getCurrentGameRound = useCallback(
    (nowMs: number): 1 | 2 | 3 | 4 => {
      if (gameSchedule && gameSchedule.phases.length > 0) {
        const evalRes = evaluateScheduleAt(gameSchedule, nowMs);
        const phase =
          evalRes.currentPhase ??
          evalRes.nextPhase ??
          (evalRes.status === 'ended'
            ? gameSchedule.phases[gameSchedule.phases.length - 1]
            : null);
        if (evalRes.status === 'ended' && !phase) {
          return 4;
        }
        return resolveCurrentGameRound({
          phaseId: phase?.phaseId,
          phaseName: phase?.phaseName,
          liveStepIdx: evalRes.status === 'ended' ? 3 : liveStepIdx,
        });
      }
      return resolveCurrentGameRound({ liveStepIdx });
    },
    [gameSchedule, liveStepIdx],
  );
  const initialIdentity = useMemo(() => loadPlayerIdentity(), []);
  const parsedInitialId = useMemo(
    () => (initialItemId ? extractItemIdFromScan(initialItemId) : ''),
    [initialItemId],
  );

  const [tabMode, setTabMode] = useState<'status' | 'use' | 'manage'>(() =>
    initialMode === 'use' || initialMode === 'settle' ? 'use' : 'status',
  );
  const [cloudRole, setCloudRole] = useState<StaffCloudRole>('none');
  const needsGmCloudLogin = isGmMode && syncConfigured && cloudRole === 'none';

  // === 2.1 Public Binary Status Check State (strictly isolated; reads ONLY publicStatus) ===
  const [statusInput, setStatusInput] = useState<string>(() =>
    initialMode === 'status' ? parsedInitialId : '',
  );
  const [statusActiveId, setStatusActiveId] = useState<string>(() =>
    initialMode === 'status' && parsedInitialId && isValidItemId(parsedInitialId) ? parsedInitialId : '',
  );
  const [statusAvailability, setStatusAvailability] = useState<PublicItemAvailability | null>(null);
  const [statusLoaded, setStatusLoaded] = useState<boolean>(false);
  const [statusError, setStatusError] = useState<string>('');
  const [statusVerifiedAtMs, setStatusVerifiedAtMs] = useState<number>(() => Date.now());

  // === 2.2 Direct Activation -> Confirm -> Atomic Deduction State ===
  const [identity, setIdentity] = useState<PlayerIdentity | null>(initialIdentity);
  const [draftSerial, setDraftSerial] = useState<string>(initialIdentity?.cardSerial ?? '');
  const [draftName, setDraftName] = useState<string>(initialIdentity?.playerName ?? '');
  const [identityError, setIdentityError] = useState<string>('');
  const [identityBusy, setIdentityBusy] = useState<boolean>(false);

  const [useInput, setUseInput] = useState<string>(() =>
    initialMode === 'use' ? parsedInitialId : '',
  );
  const [useActiveId, setUseActiveId] = useState<string>('');
  const [useItemData, setUseItemData] = useState<GameItemRecord | null>(null);
  const [useItemLoaded, setUseItemLoaded] = useState<boolean>(false);
  const [useItemError, setUseItemError] = useState<string>('');
  const [useVerifiedAtMs, setUseVerifiedAtMs] = useState<number>(() => Date.now());
  const [useStage, setUseStage] = useState<UseFlowStage>('lookup');
  const [useBusy, setUseBusy] = useState<boolean>(false);
  const [useActionAlert, setUseActionAlert] = useState<{ ok: boolean; message: string } | null>(null);

  const [confirmUseError, setConfirmUseError] = useState<string>('');
  const [completedReceipt, setCompletedReceipt] = useState<CompletedItemReceipt | null>(null);

  const [activeReceiptEventId, setActiveReceiptEventId] = useState<string>(() =>
    initialMode === 'settle' && initialEventId ? initialEventId.trim() : '',
  );
  const [lastReceiptEventId, setLastReceiptEventId] = useState<string>(() =>
    initialMode === 'settle' && initialEventId ? initialEventId.trim() : '',
  );
  const [receiptOpen, setReceiptOpen] = useState<boolean>(() =>
    Boolean(initialMode === 'settle' && initialEventId),
  );
  const [receiptEvent, setReceiptEvent] = useState<ItemEffectEventRecord | null>(null);
  const [receiptError, setReceiptError] = useState<string>('');
  const [receiptSettleBusy, setReceiptSettleBusy] = useState<boolean>(false);
  const [receiptSettleError, setReceiptSettleError] = useState<string>('');
  const [receiptCopied, setReceiptCopied] = useState<boolean>(false);

  const [publicCodeHintId, setPublicCodeHintId] = useState<string>('');

  const serverTimeOffsetRef = useRef(serverTimeOffsetMs);
  serverTimeOffsetRef.current = serverTimeOffsetMs;
  const useLockRef = useRef<boolean>(false);
  const settleLockRef = useRef<boolean>(false);
  const statusLookupSeqRef = useRef<number>(0);
  const useLookupSeqRef = useRef<number>(0);

  const effectivePlayerIdentity = isGmMode ? null : identity;

  useEffect(() => {
    setTabMode((prev) => {
      if (isGmMode && prev === 'manage') return prev;
      return initialMode === 'use' || initialMode === 'settle' ? 'use' : 'status';
    });
  }, [initialMode, isGmMode]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onIdentitySync = () => {
      const latest = loadPlayerIdentity();
      setIdentity(latest);
      if (latest) {
        setDraftSerial(latest.cardSerial);
        setDraftName(latest.playerName);
      }
    };
    window.addEventListener(PLAYER_IDENTITY_EVENT, onIdentitySync);
    window.addEventListener('storage', onIdentitySync);
    return () => {
      window.removeEventListener(PLAYER_IDENTITY_EVENT, onIdentitySync);
      window.removeEventListener('storage', onIdentitySync);
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onHashChange = () => {
      const hash = window.location.hash;
      if (!hash.startsWith('#/items')) return;
      const qIdx = hash.indexOf('?');
      const params = qIdx >= 0 ? new URLSearchParams(hash.slice(qIdx + 1)) : new URLSearchParams();
      const rawMode = params.get('mode')?.trim().toLowerCase();
      if (rawMode === 'settle') {
        const evId = params.get('event')?.trim() || '';
        setTabMode('use');
        if (evId) {
          setActiveReceiptEventId(evId);
          setLastReceiptEventId(evId);
          setReceiptError('');
          setReceiptSettleError('');
          setReceiptOpen(true);
        }
        return;
      }
      const modeParam = rawMode === 'use' ? 'use' : 'status';
      setTabMode((prev) => (isGmMode && prev === 'manage' && !rawMode ? prev : modeParam));
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [isGmMode]);

  useEffect(() => {
    if (!parsedInitialId || initialMode !== 'status') return;
    setStatusInput(parsedInitialId);
    if (isValidItemId(parsedInitialId)) {
      setStatusActiveId(parsedInitialId);
    }
  }, [initialMode, parsedInitialId]);

  useEffect(() => {
    if (initialMode !== 'settle' || !initialEventId) return;
    const cleanId = initialEventId.trim();
    if (!cleanId) return;
    setTabMode('use');
    setActiveReceiptEventId(cleanId);
    setLastReceiptEventId(cleanId);
    setReceiptError('');
    setReceiptSettleError('');
    setReceiptOpen(true);
  }, [initialMode, initialEventId]);

  useEffect(() => {
    if (tabMode === 'manage') return;
    if (tabMode === 'use' && initialMode === 'settle' && initialEventId) return;
    syncItemsUrlHash({
      mode: tabMode,
      itemId: tabMode === 'status' ? statusActiveId : undefined,
      isGmMode,
    });
  }, [tabMode, useActiveId, statusActiveId, isGmMode, initialMode, initialEventId]);

  useEffect(() => {
    if (!syncConfigured || (isGmMode && (cloudRole === 'command' || cloudRole === 'staff'))) {
      void ensureTestingItemsInitializedInCloud(Date.now() + serverTimeOffsetRef.current);
    }
  }, [syncConfigured, isGmMode, cloudRole]);

  useEffect(() => {
    if (!isGmMode || !syncConfigured) {
      setCloudRole('none');
      return;
    }
    return subscribeStaffCloudAuth((user) => {
      setCloudRole(getStaffCloudRole(user, firebaseCfg.defaultStaffEmail));
    });
  }, [isGmMode, syncConfigured, firebaseCfg.defaultStaffEmail]);

  // 2.1 Live Subscription (reads ONLY publicStatus/$publicCode -> binary valid | invalid)
  useEffect(() => {
    if (!statusActiveId) {
      setStatusAvailability(null);
      setStatusLoaded(false);
      return;
    }
    setStatusLoaded(false);
    setStatusError('');
    return subscribePublicItemAvailability(
      statusActiveId,
      {
        onAvailability: (avail) => {
          setStatusAvailability(avail);
          setStatusLoaded(true);
          setStatusVerifiedAtMs(Date.now() + serverTimeOffsetRef.current);
        },
        onError: (err) => {
          setStatusError(err);
          setStatusLoaded(true);
        },
      },
      () => Date.now() + serverTimeOffsetRef.current,
    );
  }, [statusActiveId]);

  useEffect(() => {
    if (!statusActiveId || !statusLoaded) return;
    const id = window.setInterval(() => {
      setStatusVerifiedAtMs(Date.now() + serverTimeOffsetRef.current);
    }, 1000);
    return () => window.clearInterval(id);
  }, [statusActiveId, statusLoaded]);

  // 2.2 Live Subscription for active physical card item
  useEffect(() => {
    if (!useActiveId) {
      setUseItemData(null);
      setUseItemLoaded(false);
      return;
    }
    setUseItemLoaded(false);
    setUseItemError('');
    return subscribeGameItem(
      useActiveId,
      {
        onItem: (next) => {
          setUseItemData(next);
          setUseItemLoaded(true);
          setUseVerifiedAtMs(Date.now() + serverTimeOffsetRef.current);
        },
        onError: (err) => {
          setUseItemError(err);
          setUseItemLoaded(true);
        },
      },
      () => Date.now() + serverTimeOffsetRef.current,
    );
  }, [useActiveId]);

  useEffect(() => {
    if (!useItemData) return;
    const id = window.setInterval(() => {
      setUseVerifiedAtMs(Date.now() + serverTimeOffsetRef.current);
    }, 1000);
    return () => window.clearInterval(id);
  }, [useItemData]);

  useEffect(() => {
    if (typeof document === 'undefined' || useStage !== 'presenting') return;
    return acquireBodyScrollLock();
  }, [useStage]);

  // Live subscription to active settlement receipt event (syncs face-to-face / remote / GM confirmation)
  useEffect(() => {
    if (!activeReceiptEventId) {
      setReceiptEvent(null);
      setReceiptError('');
      return;
    }
    let cancelled = false;
    setReceiptError('');
    void fetchItemEffectEventOnce(activeReceiptEventId).then((res) => {
      if (cancelled) return;
      if (!res.ok) {
        setReceiptError(res.error);
      } else if (res.event) {
        setReceiptEvent((prev) => prev ?? res.event);
      }
    });
    const unsub = subscribeItemEffectEvent(activeReceiptEventId, {
      onEvent: (next) => {
        if (cancelled) return;
        if (next) {
          setReceiptError('');
          setReceiptEvent(next);
        } else {
          setReceiptError('找不到此道具結算憑證，或沒有權限檢視。');
        }
      },
      onError: (err) => {
        if (!cancelled) setReceiptError(err);
      },
    });
    return () => {
      cancelled = true;
      unsub();
    };
  }, [activeReceiptEventId]);

  const cardClass = twistUnlocked ? 'pv-twist-card' : 'pv-gold-card';
  const wellClass = twistUnlocked ? 'pv-twist-well' : 'pv-well';

  // === 2.1 Public Status Query Handler ===
  const handleStatusQuerySubmit = async (e?: React.FormEvent, explicitId?: string) => {
    e?.preventDefault();
    audioFX.unlock();
    const seq = ++statusLookupSeqRef.current;
    const target = normalizePublicLookupCode(explicitId ?? extractItemIdFromScan(statusInput));
    if (!isValidItemId(target)) {
      audioFX.playError();
      setStatusError('請輸入有效道具序號（3–32 位英數字與橫線）');
      return;
    }
    setStatusError('');
    setStatusInput(target);
    if (
      (target === 'TEST-ITEM-01' || target === 'TEST-ITEM-02') &&
      (!syncConfigured || (isGmMode && cloudRole !== 'none'))
    ) {
      await ensureTestingItemsInitializedInCloud(Date.now() + serverTimeOffsetRef.current);
      if (seq !== statusLookupSeqRef.current) return;
    }
    setStatusActiveId(target);
    const immediate = await fetchPublicItemAvailabilityOnce(
      target,
      Date.now() + serverTimeOffsetRef.current,
    );
    if (seq !== statusLookupSeqRef.current) return;
    if (!immediate.ok) {
      setStatusError(immediate.error);
    } else {
      setStatusAvailability(immediate.availability);
      setStatusLoaded(true);
      setStatusVerifiedAtMs(Date.now() + serverTimeOffsetRef.current);
      audioFX.playTick();
    }
  };

  // === 2.2 Identity Binding & Direct Activation Confirmation ===
  const handleBindIdentity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (identityBusy || identity || loadPlayerIdentity()) return;
    audioFX.unlock();
    const normSerial = normalizeCardSerial(draftSerial);
    const cleanName = draftName.trim().slice(0, 32);
    if (!isValidCardSerialFormat(normSerial) || !isValidOfficialCardSerial(normSerial)) {
      audioFX.playError();
      setIdentityError(`請輸入有效玩家數字編號（${OFFICIAL_CARD_RANGE_LABEL}，例如 5）。`);
      return;
    }
    if (!cleanName) {
      audioFX.playError();
      setIdentityError('請輸入你的姓名／稱呼。');
      return;
    }
    setIdentityError('');
    setIdentityBusy(true);
    const bindRes = await bindPlayerCardInCloud({
      cardSerial: normSerial,
      playerName: cleanName,
      nowMs: Date.now() + serverTimeOffsetRef.current,
    });
    if (!bindRes.ok) {
      setIdentityBusy(false);
      audioFX.playError();
      setIdentityError(bindRes.error);
      return;
    }
    setIdentityBusy(false);
    const saved: PlayerIdentity = { cardSerial: normSerial, playerName: cleanName };
    savePlayerIdentity(saved);
    setIdentity(saved);
    setDraftSerial(normSerial);
    setDraftName(cleanName);

    // Switching identity immediately clears any prior loaded/activated item state to prevent cross-player leaks
    useLookupSeqRef.current += 1;
    setUseStage('lookup');
    setUseActiveId('');
    setUseInput('');
    setUseItemData(null);
    setUseItemLoaded(false);
    setUseItemError('');
    setPublicCodeHintId('');
    setUseActionAlert(null);
    setConfirmUseError('');
    setCompletedReceipt(null);
    audioFX.playTick();
  };

  const handleUseLookupSubmit = async (
    e?: React.FormEvent,
    explicitId?: string,
  ) => {
    e?.preventDefault();
    audioFX.unlock();
    const seq = ++useLookupSeqRef.current;
    const target = normalizeItemId(explicitId ?? useInput);

    setUseStage('lookup');
    setUseActionAlert(null);
    setUseItemError('');
    setPublicCodeHintId('');
    setConfirmUseError('');
    setCompletedReceipt(null);
    setUseActiveId('');
    setUseItemData(null);
    setUseItemLoaded(false);

    if (needsGmCloudLogin) {
      audioFX.playError();
      setUseItemError('請先登入總控或關主雲端帳號後，再於 GM 模式載入或核銷道具。');
      return;
    }

    if (!isValidItemId(target)) {
      audioFX.playError();
      setUseItemError('請輸入有效的道具序號');
      return;
    }

    setUseInput(target);
    const now = Date.now() + serverTimeOffsetRef.current;
    if (
      (target === 'TEST-ITEM-01' || target === 'TEST-ITEM-02') &&
      (!syncConfigured || (isGmMode && cloudRole !== 'none'))
    ) {
      await ensureTestingItemsInitializedInCloud(now);
      if (seq !== useLookupSeqRef.current) return;
    }

    const itemRes = await loadSecretItemForActivationInCloud({
      secretPin: target,
      actorCard: effectivePlayerIdentity?.cardSerial,
      actorName: effectivePlayerIdentity?.playerName,
      isGmStaff: isGmMode && (!syncConfigured || cloudRole !== 'none'),
      nowMs: now,
    });
    if (seq !== useLookupSeqRef.current) return;

    if (!itemRes.ok) {
      audioFX.playError();
      setUseStage('lookup');
      setUseItemData(null);
      setUseActiveId('');
      setUseItemLoaded(false);
      if (itemRes.reason === 'not_found' && /^PUB[-_]/i.test(target)) {
        setPublicCodeHintId(target);
        setUseItemError(
          `「${target}」看起來是公開驗證碼（Public Code），請至「2.1 查詢道具狀態」驗證真偽；若要激活道具，請改輸入私密核銷碼。`,
        );
      } else {
        setUseItemError(itemRes.error);
      }
      return;
    }

    const verifiedNow = Date.now() + serverTimeOffsetRef.current;
    const effStatus = resolveEffectiveItemStatus(itemRes.item, verifiedNow);
    const canActivate = effStatus === 'valid' && itemRes.item.usedCount < itemRes.item.maxUses;
    const isWineReadOnly =
      inferItemEffectType(itemRes.item) === 'wine_aging' &&
      Boolean(itemRes.item.activatedAtMs || itemRes.item.activatedRound);

    setUseActiveId(itemRes.item.id);
    setUseItemData(itemRes.item);
    setUseItemLoaded(true);
    setUseVerifiedAtMs(verifiedNow);

    if (canActivate || isWineReadOnly) {
      // Enter Stage 1: Holder Private Preview ("持有者私密預覽") WITHOUT deducting usedCount yet!
      setUseStage('preview');
      setConfirmUseError('');
      audioFX.playTick();
    } else {
      // Expired / Exhausted: stay on lookup view showing disabled locked card
      setUseStage('lookup');
      audioFX.playError();
    }
  };

  const useEffectiveStatus = useItemData
    ? resolveEffectiveItemStatus(useItemData, useVerifiedAtMs)
    : null;
  const useRemaining = useItemData ? Math.max(0, useItemData.maxUses - useItemData.usedCount) : 0;
  const hasValidActor = Boolean((isGmMode && !needsGmCloudLogin) || effectivePlayerIdentity);
  const actorDisplayLabel = isGmMode
    ? cloudRole === 'command'
      ? 'GM 總控'
      : '現場關主'
    : `${formatPlayerLabel(effectivePlayerIdentity?.cardSerial ?? '')} · ${effectivePlayerIdentity?.playerName ?? ''}`;
  const canConfirmActivatedUse = Boolean(
    useItemData &&
      hasValidActor &&
      useEffectiveStatus === 'valid' &&
      useRemaining > 0 &&
      !useBusy,
  );

  const handleOpenTargetPresentation = () => {
    if (!canConfirmActivatedUse || useBusy) return;
    audioFX.unlock();
    audioFX.playTick();
    setConfirmUseError('');
    setUseStage('presenting');
  };

  const handleCancelActivation = (fromOverlay = false) => {
    if (useBusy) return;
    audioFX.playTick();
    useLookupSeqRef.current += 1;
    setUseStage('lookup');
    setConfirmUseError('');
    setCompletedReceipt(null);
    setUseActiveId('');
    setUseInput('');
    setUseItemData(null);
    setUseItemLoaded(false);
    setUseItemError('');
    setUseActionAlert({
      ok: true,
      message: fromOverlay
        ? '已取消展示並返回，未扣除任何道具使用次數。'
        : '已取消並返回，未扣除任何道具使用次數。',
    });
  };

  const handleFaceToFaceConfirmUse = async () => {
    if (isPlayerJailed && !isGmMode) {
      setConfirmUseError('🚨 你目前正在坐監封鎖期間，無法使用道具，請等待獄卒解除封鎖。');
      return;
    }
    if (
      needsGmCloudLogin ||
      !useItemData ||
      !hasValidActor ||
      useBusy ||
      useLockRef.current
    ) {
      return;
    }
    audioFX.unlock();

    setConfirmUseError('');
    useLockRef.current = true;
    setUseBusy(true);
    setUseActionAlert(null);

    try {
      const now = Date.now() + serverTimeOffsetRef.current;

      const res = await useGameItemInCloud({
        itemId: useItemData.id,
        activatedRound: getCurrentGameRound(now),
        actorCard: effectivePlayerIdentity?.cardSerial,
        actorName: isGmMode
          ? cloudRole === 'command'
            ? 'GM 總控'
            : cloudRole === 'jailer'
            ? '獄卒'
            : '關主'
          : effectivePlayerIdentity?.playerName,
        isGmStaff:
          isGmMode &&
          (!syncConfigured ||
            cloudRole === 'command' ||
            cloudRole === 'staff' ||
            cloudRole === 'jailer'),
        faceToFaceConfirmed: true,
        nowMs: now,
      });

      if (!res.ok) {
        audioFX.playError();
        if (res.reason === 'identity_required') {
          setUseStage('lookup');
          setUseActiveId('');
          setUseItemData(null);
          setUseItemLoaded(false);
          setUseItemError(res.error);
          return;
        }
        if (res.latestItem !== undefined) {
          setUseItemData(res.latestItem);
          setUseVerifiedAtMs(Date.now() + serverTimeOffsetRef.current);
        }
        setConfirmUseError(
          res.reason === 'exhausted' || res.reason === 'expired' || res.reason === 'not_found'
            ? '⛔ 此道具目前已失效，無法完成核銷。'
            : res.error,
        );
        return;
      }

      const afterNow = Date.now() + serverTimeOffsetRef.current;
      setUseItemData(res.item);
      setUseVerifiedAtMs(afterNow);

      let autoZaWarudo: CompletedItemReceipt['autoZaWarudo'] | undefined;
      if (inferItemEffectType(res.item) === 'extend_puzzle_3m') {
        const activeHint = readActivePuzzleHint();
        const cardSerial = loadPlayerIdentity()?.cardSerial;
        if (activeHint && cardSerial) {
          const extRes = await autoApplyZaWarudoExtensionInCloud({
            cardSerial,
            puzzleSlug: activeHint.slug,
            effectEventId: res.effectEvent.id,
            nowMs: afterNow,
          });
          const puzzleLabel = activeHint.code
            ? `${activeHint.code} ${activeHint.title}`
            : activeHint.title || activeHint.slug;
          autoZaWarudo = extRes.ok
            ? {
                ok: true,
                puzzleSlug: activeHint.slug,
                puzzleLabel,
                message: `⚡ 已自動為進行中的《${puzzleLabel}》延長 +03:00！關主只需收回實體卡，無須手動補發。`,
              }
            : {
                ok: false,
                puzzleSlug: activeHint.slug,
                puzzleLabel,
                message: `⚠️ 自動加時未完成（${extRes.error}），請出示此憑證由關主手動補發 +3 分鐘。`,
              };
        } else {
          autoZaWarudo = {
            ok: false,
            message: 'ℹ️ 未偵測到正在倒數中的網頁謎題；如需為其他裝置／實體題目加時，請出示此憑證由關主手動加時。',
          };
        }
      }

      setCompletedReceipt({
        item: res.item,
        actorLabel: actorDisplayLabel,
        confirmedAtMs: res.effectEvent.settledAtMs ?? afterNow,
        effectEvent: res.effectEvent,
        ...(autoZaWarudo ? { autoZaWarudo } : {}),
      });
      setLastReceiptEventId(res.effectEvent.id);
      setUseInput('');
      setConfirmUseError('');
      setUseStage('completed');

      audioFX.playVictory();
      navigator.vibrate?.([25, 35, 65]);
    } finally {
      setUseBusy(false);
      useLockRef.current = false;
    }
  };

  const handleResetCompletedReceipt = () => {
    audioFX.playTick();
    useLookupSeqRef.current += 1;
    setCompletedReceipt(null);
    setUseStage('lookup');
    setUseActiveId('');
    setUseInput('');
    setUseItemData(null);
    setUseItemLoaded(false);
    setUseItemError('');
    setUseActionAlert(null);
    setConfirmUseError('');
  };

  const handleSettleReceipt = async () => {
    if (!receiptEvent || receiptEvent.status === 'settled' || receiptSettleBusy || settleLockRef.current) {
      return;
    }
    settleLockRef.current = true;
    setReceiptSettleBusy(true);
    setReceiptSettleError('');
    try {
      audioFX.unlock();
    } catch {
      // ignore
    }

    try {
      const isRemoteSelfTarget = Boolean(
        !isGmMode &&
          effectivePlayerIdentity &&
          receiptEvent.targetMode === 'player' &&
          receiptEvent.targetCard === effectivePlayerIdentity.cardSerial,
      );
      const mode =
        isGmMode && !needsGmCloudLogin
          ? 'gm'
          : isRemoteSelfTarget
          ? 'target_remote'
          : 'face_to_face';
      const settlerCard =
        isGmMode && !needsGmCloudLogin
          ? 'GM'
          : isRemoteSelfTarget
          ? effectivePlayerIdentity?.cardSerial
          : receiptEvent.targetCard;
      const settlerLabel =
        mode === 'gm'
          ? cloudRole === 'command'
            ? '總控代為結算'
            : '關主代為結算'
          : mode === 'target_remote'
          ? `${formatPlayerLabel(effectivePlayerIdentity?.cardSerial ?? '')}（目標本人確認）`
          : receiptEvent.targetMode === 'player' && receiptEvent.targetCard
          ? `${formatPlayerLabel(receiptEvent.targetCard)}（當面確認結算）`
          : '現場確認結算';

      const res = await settleItemEffectEventInCloud({
        eventId: receiptEvent.id,
        mode,
        targetCard: receiptEvent.targetCard,
        settlerCard,
        settlerName: mode === 'target_remote' ? effectivePlayerIdentity?.playerName : undefined,
        settlerLabel,
        nowMs: Date.now() + serverTimeOffsetRef.current,
      });

      if (!res.ok) {
        audioFX.playError();
        setReceiptSettleError(res.error);
        return;
      }

      setReceiptEvent(res.event);
      audioFX.playVictory();
    } finally {
      setReceiptSettleBusy(false);
      settleLockRef.current = false;
    }
  };

  const handleCopySettleLink = async () => {
    if (!receiptEvent || typeof window === 'undefined') return;
    audioFX.playTick();
    const url = `${window.location.origin}${window.location.pathname}#/items?mode=settle&event=${encodeURIComponent(
      receiptEvent.id,
    )}`;
    try {
      await navigator.clipboard?.writeText(url);
      setReceiptCopied(true);
      window.setTimeout(() => setReceiptCopied(false), 3000);
    } catch {
      setReceiptSettleError(`未能自動複製，請手動分享：${url}`);
    }
  };

  const useStatusBadgeUi = (() => {
    if (!useItemData || !useEffectiveStatus) return null;
    if (useEffectiveStatus === 'valid' && useItemData.usedCount < useItemData.maxUses) {
      return {
        label: `✅ 可使用（已使用 ${useItemData.usedCount}/${useItemData.maxUses} 次）`,
        boxClass: 'bg-emerald-950/90 border-emerald-400/75 text-emerald-100',
        barClass: 'from-emerald-400 to-teal-300',
      };
    }
    if (useEffectiveStatus === 'expired') {
      return {
        label: `⌛ 已過期・已失效（已使用 ${useItemData.usedCount}/${useItemData.maxUses} 次）`,
        boxClass: 'bg-crimson-900/90 border-rose-400/80 text-rose-100',
        barClass: 'from-rose-600 to-crimson-500',
      };
    }
    return {
      label: `❌ 次數已用盡・已失效（已使用 ${useItemData.usedCount}/${useItemData.maxUses} 次）`,
      boxClass: 'bg-crimson-900/90 border-rose-400/80 text-rose-100',
      barClass: 'from-rose-600 to-crimson-500',
    };
  })();

  return (
    <div className="max-w-lg mx-auto px-3.5 pt-4 pb-8 space-y-4">
      {/* Top Bar */}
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
          {tabMode === 'status' ? '2.1 查詢道具狀態' : tabMode === 'use' ? '2.2 使用道具' : '道具後台管理'}
        </h1>

        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[10.5px] font-bold shrink-0 ${
            !syncConfigured
              ? `${wellClass} border-white/15 text-[#b8d1c6]`
              : liveStatus === 'connected'
              ? 'bg-emerald-950/80 border-emerald-400/55 text-emerald-200'
              : 'bg-amber-950/80 border-amber-400/55 text-amber-200'
          }`}
        >
          {isGmMode && <Shield className="w-3 h-3 text-gold-300" aria-hidden="true" />}
          <span>
            {!syncConfigured
              ? '本機模式'
              : liveStatus === 'connected'
              ? '即時驗證'
              : liveStatus === 'offline'
              ? '已離線'
              : '連線中'}
          </span>
        </span>
      </header>

      {/* Hero + Separate Mode Switcher */}
      <section className={`rounded-2xl ${cardClass} pv-hero-plaque p-4 space-y-3 text-center`}>
        <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-black/35 border border-gold-500/30 text-[10px] font-mono font-bold tracking-[0.16em] text-gold-300">
          <Backpack className="w-3 h-3" aria-hidden="true" />
          <span>
            {tabMode === 'status' ? '公開場上驗證・極簡二元狀態' : '獨立道具核銷・交易鎖保護'}
          </span>
        </div>
        <h2 className="font-serif text-xl font-extrabold text-gold-200">
          {tabMode === 'status' ? '查詢道具狀態' : tabMode === 'use' ? '使用道具' : '獨立道具管理'}
        </h2>
        <ChristmasGarlandDivider twistUnlocked={twistUnlocked} />

        <div className={`grid ${isGmMode ? 'grid-cols-3' : 'grid-cols-2'} gap-1 p-1 rounded-xl ${wellClass}`}>
          <button
            type="button"
            aria-pressed={tabMode === 'status'}
            onClick={() => {
              audioFX.playTick();
              setTabMode('status');
            }}
            className={`min-h-[44px] px-2 py-1.5 rounded-lg text-xs font-extrabold transition-colors ${
              tabMode === 'status' ? 'bg-gold-400 text-pine-950 shadow-sm' : 'text-[#b5cdc3] hover:text-white'
            }`}
          >
            2.1 查詢道具狀態
          </button>
          <button
            type="button"
            aria-pressed={tabMode === 'use'}
            onClick={() => {
              audioFX.playTick();
              setTabMode('use');
            }}
            className={`min-h-[44px] px-2 py-1.5 rounded-lg text-xs font-extrabold transition-colors ${
              tabMode === 'use' ? 'bg-gold-400 text-pine-950 shadow-sm' : 'text-[#b5cdc3] hover:text-white'
            }`}
          >
            2.2 使用道具
          </button>
          {isGmMode && (
            <button
              type="button"
              aria-pressed={tabMode === 'manage'}
              onClick={() => {
                audioFX.playTick();
                setTabMode('manage');
              }}
              className={`min-h-[44px] px-2 py-1.5 rounded-lg text-xs font-extrabold transition-colors ${
                tabMode === 'manage' ? 'bg-gold-400 text-pine-950 shadow-sm' : 'text-[#b5cdc3] hover:text-white'
              }`}
            >
              ⚙️ GM 管理
            </button>
          )}
        </div>
      </section>

      {liveSyncError && (
        <div
          role="alert"
          className="rounded-xl bg-amber-950/85 border border-amber-400/55 px-3 py-2 text-xs font-bold text-amber-100 text-center"
        >
          ⚠️ {liveSyncError}
        </div>
      )}

      {tabMode === 'manage' && isGmMode ? (
        <section className={`rounded-2xl ${cardClass} p-4`}>
          <GmItemManagerPanel
            syncConfigured={syncConfigured}
            liveStatus={liveStatus}
            cloudRole={cloudRole}
            serverTimeOffsetMs={serverTimeOffsetMs}
            onOpenCloudLogin={onGoToGmLogin}
          />
        </section>
      ) : tabMode === 'status' ? (
        /* ==================== 2.1 公開場上查詢（嚴格極簡二元狀態） ==================== */
        <>
          <section className={`rounded-2xl ${cardClass} p-4 space-y-3 text-xs`}>
            <form onSubmit={(e) => void handleStatusQuerySubmit(e)} className="space-y-2.5">
              <label htmlFor="item-status-query" className="block font-serif font-extrabold text-sm text-gold-200">
                輸入卡面「公開驗證碼」驗證場上狀態
              </label>
              <p className="text-[11px] text-[#b4cec2] leading-relaxed">
                不限持有人，任何玩家皆可輸入卡面公開驗證碼（Public Code）查驗道具目前是否有效；如為雙碼實體卡，私密核銷碼請於「2.2 使用道具」輸入。為保護情報，此頁僅顯示可使用或已失效。
              </p>
              <div className="flex items-stretch gap-2">
                <input
                  id="item-status-query"
                  type="text"
                  value={statusInput}
                  onChange={(e) => setStatusInput(normalizeItemId(e.target.value))}
                  placeholder="輸入公開驗證碼"
                  autoComplete="off"
                  spellCheck={false}
                  className={`flex-1 min-w-0 min-h-[48px] px-3 py-2 rounded-xl ${wellClass} border border-gold-500/40 font-mono text-sm font-bold text-white focus:outline-none focus:border-gold-300`}
                />
                <button
                  type="submit"
                  className="min-h-[48px] px-4 rounded-xl pv-btn-brass font-extrabold flex items-center gap-1 shrink-0"
                >
                  <Search className="w-4 h-4" aria-hidden="true" />
                  <span>查詢狀態</span>
                </button>
              </div>
            </form>

            {/* Quick preset serials ONLY (no names, no counts) */}
            <div className="space-y-1.5 pt-0.5">
              <div className="text-[11px] font-bold text-[#9cb8ab]">快速查詢測試序號：</div>
              <div className="flex flex-wrap gap-1.5">
                {['TEST-ITEM-01', 'TEST-ITEM-02'].map((presetId) => (
                  <button
                    key={presetId}
                    type="button"
                    onClick={() => void handleStatusQuerySubmit(undefined, presetId)}
                    className={`min-h-[36px] px-2.5 py-1 rounded-lg border font-mono text-[11px] font-extrabold ${
                      statusActiveId === presetId ? 'pv-btn-brass' : `${wellClass} border-gold-500/35 text-gold-200`
                    }`}
                  >
                    🧪 {presetId}
                  </button>
                ))}
              </div>
            </div>

            {statusError && (
              <div
                role="alert"
                className="rounded-xl bg-crimson-900/80 border border-rose-400/55 px-3 py-2 text-xs font-bold text-rose-100"
              >
                {statusError}
              </div>
            )}
          </section>

          {/* Strictly Binary Status Result Card: ONLY Serial, Timestamp & ✅ 可使用 / ❌ 已失效 */}
          {statusActiveId && statusLoaded && statusAvailability && !statusError && (
            <section
              aria-label="公開道具二元狀態結果"
              className={`rounded-2xl ${cardClass} p-4 space-y-3.5 text-xs`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-sm font-extrabold text-gold-200">{statusActiveId}</span>
                <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-black/40 border border-white/15 font-mono tabular-nums text-[10px] font-bold text-emerald-200 shrink-0">
                  <Clock className="w-3 h-3" aria-hidden="true" />
                  <span>即時 {formatClockHMS(statusVerifiedAtMs)}</span>
                </span>
              </div>

              <div
                role="status"
                className={`rounded-2xl border-2 px-4 py-6 text-center font-serif text-2xl font-extrabold tracking-wide shadow-inner ${
                  statusAvailability === 'valid'
                    ? 'bg-emerald-950/90 border-emerald-400/80 text-emerald-100'
                    : 'bg-crimson-900/90 border-rose-400/85 text-rose-100'
                }`}
              >
                {statusAvailability === 'valid' ? '✅ 可使用' : '❌ 已失效'}
              </div>
            </section>
          )}
        </>
      ) : (
        /* ==================== 2.2 使用道具（實體卡私碼激活＋直接確認扣次） ==================== */
        <>
          {needsGmCloudLogin && (
            <section className="rounded-2xl bg-sky-950/75 border border-sky-400/45 p-3.5 text-xs flex items-center justify-between gap-2.5">
              <div className="space-y-0.5 text-sky-100 leading-snug">
                <div className="font-extrabold text-sky-200">🔒 尚未登入工作人員雲端帳號</div>
                <p className="text-[11px] text-sky-100/90">
                  目前僅通過本機 PIN 進入 GM 模式，請先登入雲端帳號才可讀取或核銷場上道具。
                </p>
              </div>
              {onGoToGmLogin && (
                <button
                  type="button"
                  onClick={() => {
                    audioFX.playTick();
                    onGoToGmLogin();
                  }}
                  className="min-h-[42px] px-3 py-1.5 rounded-xl pv-btn-brass text-xs font-extrabold shrink-0"
                >
                  前往登入
                </button>
              )}
            </section>
          )}

          {/* Player Card Identity Strip (required in 2.2 Use tab) */}
          {!isGmMode && (
            <section className={`rounded-2xl ${cardClass} p-3.5 text-xs space-y-2.5`}>
              {identity ? (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <IdCard className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
                      <span className="font-mono font-extrabold text-gold-200">
                        {formatPlayerLabel(identity.cardSerial)}
                      </span>
                      <span className="truncate font-bold text-[#e7f1ec]">{identity.playerName}</span>
                    </div>
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-950/80 border border-emerald-400/50 text-[10.5px] font-extrabold text-emerald-200 shrink-0 whitespace-nowrap">
                      <Lock className="w-3 h-3" aria-hidden="true" />
                      <span>🔒 已鎖定</span>
                    </span>
                  </div>
                  <p className="text-[10.5px] text-[#9bb8ab] leading-snug">
                    身分綁定後不可自行切換；如誤填請聯絡工作人員／總控協助重設。
                  </p>
                </div>
              ) : (
                <form onSubmit={handleBindIdentity} className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-gold-200">
                      輸入玩家數字編號與名字登入（必填）
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      inputMode="numeric"
                      aria-label={`玩家數字編號（${OFFICIAL_CARD_RANGE_LABEL}）`}
                      value={draftSerial}
                      onChange={(e) => setDraftSerial(e.target.value)}
                      placeholder="數字編號（1–40，例如 5）"
                      className={`min-h-[42px] px-3 py-1.5 rounded-xl ${wellClass} border border-gold-500/35 font-mono text-xs font-bold text-white`}
                    />
                    <input
                      type="text"
                      aria-label="玩家姓名"
                      value={draftName}
                      onChange={(e) => setDraftName(e.target.value)}
                      placeholder="玩家姓名"
                      className={`min-h-[42px] px-3 py-1.5 rounded-xl ${wellClass} border border-gold-500/35 text-xs font-bold text-white`}
                    />
                  </div>
                  <p className="text-[10.5px] text-amber-200/95 font-bold leading-snug">
                    ⚠️ 確認登入後將鎖定身分，無法自行切換。換手機或清快取？輸入原本的「數字編號＋相同名字」即可找回。
                  </p>
                  {identityError && <div className="text-[11px] font-bold text-rose-300">{identityError}</div>}
                  <button
                    type="submit"
                    disabled={identityBusy}
                    className="w-full min-h-[40px] rounded-xl pv-btn-brass text-xs font-extrabold"
                  >
                    {identityBusy ? '驗證登入中…' : '確認登入'}
                  </button>
                </form>
              )}
            </section>
          )}

          {/* STAGE 3: 道具核銷完成憑證（隱藏進度與私碼，確保目標玩家不見情報） */}
          {useStage === 'completed' && completedReceipt ? (
            <section
              aria-label="道具核銷完成憑證"
              className={`rounded-2xl ${cardClass} border-2 border-emerald-400/75 p-4 space-y-3.5 text-xs pv-pop-in`}
            >
              <LiveServerClockBanner
                serverTimeOffsetMs={serverTimeOffsetMs}
                variant="completed"
                label="LIVE · 核銷完成即時伺服器時鐘（防截圖憑證）"
              />

              <div className="rounded-xl bg-emerald-950/95 border-2 border-emerald-400/80 px-3.5 py-3 text-center space-y-1 text-emerald-100">
                <div className="text-base font-extrabold flex items-center justify-center gap-1.5">
                  <CheckCircle2 className="w-5 h-5 text-emerald-300 shrink-0" aria-hidden="true" />
                  <span>✅ 道具核銷完成</span>
                </div>
                <div className="text-[11px] font-mono text-emerald-200">
                  確認時間：{formatClockHMS(completedReceipt.confirmedAtMs)} · 現場已完成確認
                </div>
              </div>

              <div className={`rounded-2xl ${wellClass} border border-gold-400/45 p-3.5 space-y-2.5`}>
                <h3 className="font-serif text-xl font-extrabold text-gold-200 leading-snug">
                  {completedReceipt.item.name}
                </h3>

                {completedReceipt.item.description && (
                  <p className="rounded-xl bg-black/35 border border-white/10 p-3 text-xs text-[#f2f6f4] leading-relaxed">
                    {completedReceipt.item.description}
                  </p>
                )}

                {completedReceipt.autoZaWarudo && (
                  <div
                    role="status"
                    className={`rounded-xl border px-3 py-2.5 text-xs space-y-2 ${
                      completedReceipt.autoZaWarudo.ok
                        ? 'bg-emerald-950/90 border-emerald-400/70 text-emerald-100'
                        : 'bg-amber-950/85 border-amber-400/55 text-amber-100'
                    }`}
                  >
                    <div className="font-extrabold leading-relaxed">
                      {completedReceipt.autoZaWarudo.message}
                    </div>
                    {completedReceipt.autoZaWarudo.ok && completedReceipt.autoZaWarudo.puzzleSlug && (
                      <a
                        href={`#/p/${completedReceipt.autoZaWarudo.puzzleSlug}`}
                        className="w-full min-h-[40px] px-3 py-2 rounded-lg pv-btn-brass font-extrabold text-xs flex items-center justify-center gap-1.5"
                      >
                        <span>⏩ 立即返回《{completedReceipt.autoZaWarudo.puzzleLabel || '進行中謎題'}》繼續作答</span>
                      </a>
                    )}
                  </div>
                )}

                <div className="pt-1.5 border-t border-white/10 space-y-1 text-[11px] text-[#bfd7cd] font-mono">
                  <div className="flex items-center justify-between gap-2">
                    <span>使用道具玩家：</span>
                    <strong className="text-white">{completedReceipt.actorLabel}</strong>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span>核銷時間：</span>
                    <strong className="text-white">{formatClockHMS(completedReceipt.confirmedAtMs)}</strong>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={handleResetCompletedReceipt}
                className="w-full min-h-[48px] px-4 py-2.5 rounded-xl pv-btn-brass text-sm font-extrabold"
              >
                返回並繼續使用其他道具
              </button>
            </section>
          ) : useStage === 'preview' && useItemData && hasValidActor ? (
            /* STAGE 1: 持有者私密預覽（顯示剩餘次數，僅供持有者自己確認，尚未扣次） */
            <section
              aria-label="持有者私密預覽畫面"
              className={`rounded-2xl ${cardClass} border-2 border-amber-400/75 p-4 space-y-3.5 text-xs pv-pop-in`}
            >
              <div className="rounded-xl bg-amber-950/90 border-2 border-amber-400/80 px-3.5 py-2.5 text-center space-y-1 text-amber-100">
                <div className="text-sm sm:text-base font-extrabold flex items-center justify-center gap-1.5">
                  <Lock className="w-4 h-4 text-amber-300 shrink-0" aria-hidden="true" />
                  <span>持有者私密預覽（僅供自己確認・尚未扣次）</span>
                </div>
                <div className="text-[11px] text-amber-200 font-bold leading-snug">
                  確認剩餘次數無誤後，按下「確定使用（展示給目標）」開啟隱藏次數的全螢幕彈窗展示給對方。
                </div>
              </div>

              {useActionAlert && (
                <div
                  role="status"
                  className={`rounded-xl px-3.5 py-2 border text-xs font-extrabold ${
                    useActionAlert.ok
                      ? 'bg-emerald-950/90 border-emerald-400/65 text-emerald-100'
                      : 'bg-crimson-900/90 border-rose-400/70 text-rose-100'
                  }`}
                >
                  {useActionAlert.message}
                </div>
              )}

              <div className={`rounded-2xl ${wellClass} border border-gold-400/45 p-3.5 space-y-3`}>
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="font-mono text-[11px] font-bold text-gold-300">{useItemData.publicCode}</span>
                  <span className="px-2.5 py-1 rounded-full bg-gold-500/20 border border-gold-400/60 font-mono text-[11px] font-extrabold text-gold-100">
                    已使用 {useItemData.usedCount}/{useItemData.maxUses} 次，剩餘 {useRemaining} 次
                  </span>
                </div>

                <div className="space-y-1">
                  <div className="h-2 w-full rounded-full bg-black/50 border border-white/10 overflow-hidden p-[1px]">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-teal-300 transition-all duration-200"
                      style={{
                        width: `${Math.min(100, Math.round((useItemData.usedCount / Math.max(1, useItemData.maxUses)) * 100))}%`,
                      }}
                    />
                  </div>
                </div>

                <h3 className="font-serif text-xl sm:text-2xl font-extrabold text-gold-200 leading-snug">
                  {useItemData.name}
                </h3>

                <div className="rounded-xl bg-black/40 border border-white/15 p-3 space-y-1">
                  <div className="text-[10.5px] font-bold text-gold-300">道具功能說明與詳細描述</div>
                  <p className="text-xs sm:text-sm text-[#f4f8f6] leading-relaxed font-medium">
                    {useItemData.description || '請依現場實體道具卡說明為準。'}
                  </p>
                </div>

                {inferItemEffectType(useItemData) === 'extend_puzzle_3m' && (
                  <div className="rounded-xl bg-amber-950/55 border border-gold-400/45 px-3 py-2 text-[11px] text-amber-100 leading-relaxed font-semibold">
                    ⏱️ 如需延長作答時間，請於解題時向現場關主／GM 出示此卡，由關主在後台即時為你的該題延長 3 分鐘（每題限用 1 次）。
                  </div>
                )}

                {inferItemEffectType(useItemData) === 'wine_aging' && (() => {
                  const curRound = getCurrentGameRound(useVerifiedAtMs);
                  const isActivated = Boolean(useItemData.activatedRound || useItemData.activatedAtMs);
                  const startRound = useItemData.activatedRound ?? curRound;
                  const wine = computeWineScore(isActivated ? startRound : null, curRound);
                  return (
                    <div className="rounded-xl bg-gradient-to-br from-[#3b0f1e]/90 to-[#1f0811]/90 border border-rose-400/55 p-3 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-extrabold text-rose-200">
                          🍷 葡萄酒陳年計分狀態
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-gold-500/20 border border-gold-400/55 font-mono text-xs font-extrabold text-gold-200">
                          目前 {wine.totalScore} 分
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-1.5 text-center font-mono text-[10.5px]">
                        <div className="rounded-lg bg-black/40 border border-white/10 py-1.5 px-1">
                          <div className="text-rose-200/80">起始回合</div>
                          <div className="font-extrabold text-white mt-0.5">
                            {isActivated ? `第 ${startRound} 回` : '待啟用'}
                          </div>
                        </div>
                        <div className="rounded-lg bg-black/40 border border-white/10 py-1.5 px-1">
                          <div className="text-rose-200/80">當前回合</div>
                          <div className="font-extrabold text-white mt-0.5">第 {curRound} 回</div>
                        </div>
                        <div className="rounded-lg bg-black/40 border border-white/10 py-1.5 px-1">
                          <div className="text-rose-200/80">陳年加成</div>
                          <div className="font-extrabold text-emerald-300 mt-0.5">+{wine.heldRounds} 分</div>
                        </div>
                      </div>
                      <div className="text-[10.5px] text-rose-100/90 leading-snug">
                        {isActivated
                          ? `✅ 已於第 ${startRound} 回合啟用陳年（基礎 1 分，每經過 1 回合 +1 分；中場休整不計入回合）。`
                          : `立即使用一次即登記於「第 ${curRound} 回合」開始陳年（基礎 1 分，之後每回合 +1 分；中場休整不計入回合）。`}
                      </div>
                    </div>
                  );
                })()}

                <div className="pt-1.5 border-t border-white/10 space-y-1 text-[11.5px] text-[#cfe3da] font-mono">
                  <div className="flex items-center justify-between gap-2">
                    <span>使用道具玩家：</span>
                    <strong className="text-white text-sm font-sans font-extrabold">
                      {actorDisplayLabel}
                    </strong>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span>本次確認核銷後將變為：</span>
                    <strong className="text-emerald-300">
                      {Math.min(useItemData.maxUses, useItemData.usedCount + 1)} / {useItemData.maxUses} 次
                    </strong>
                  </div>
                </div>
              </div>

              {inferItemEffectType(useItemData) === 'wine_aging' &&
              Boolean(useItemData.activatedRound || useItemData.activatedAtMs) &&
              !canConfirmActivatedUse ? (
                <button
                  type="button"
                  onClick={() => handleCancelActivation(false)}
                  className="w-full min-h-[48px] rounded-xl pv-btn-ghost font-extrabold text-xs text-gold-200 border border-gold-400/35"
                >
                  已了解目前分值・返回查詢
                </button>
              ) : !canConfirmActivatedUse && !useBusy ? (
                <div className="space-y-2.5">
                  <div
                    role="alert"
                    className="rounded-xl bg-crimson-900/90 border border-rose-400/75 px-3 py-2.5 text-xs font-extrabold text-rose-100 flex items-center gap-2"
                  >
                    <ShieldAlert className="w-4 h-4 text-rose-300 shrink-0" aria-hidden="true" />
                    <span>
                      {useEffectiveStatus === 'expired'
                        ? '此道具剛剛已過期失效，無法再確認扣次。'
                        : '此道具已無剩餘次數或狀態已變更，無法確認扣次。'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCancelActivation(false)}
                    className="w-full min-h-[46px] rounded-xl pv-btn-ghost font-extrabold text-xs text-gold-200"
                  >
                    取消激活並返回
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <button
                    type="button"
                    onClick={handleOpenTargetPresentation}
                    className="w-full min-h-[58px] px-5 py-3.5 rounded-2xl pv-btn-brass font-black text-base tracking-wide flex items-center justify-center gap-2 shadow-xl active:scale-[0.985]"
                  >
                    <Sparkles className="w-5 h-5 shrink-0" aria-hidden="true" />
                    <span>確定使用（展示給目標）</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleCancelActivation(false)}
                    className="w-full min-h-[46px] px-4 py-2.5 rounded-xl pv-btn-ghost font-extrabold text-xs text-[#d6e7df] border border-white/15"
                  >
                    取消
                  </button>
                </div>
              )}
            </section>
          ) : useStage === 'presenting' && useItemData && hasValidActor ? (
            /* STAGE 2: 目標玩家全螢幕展示彈窗（完全不透明遮罩，嚴格隱藏使用額度與私碼） */
            (() => {
              const overlay = (
                <div
                  role="dialog"
                  aria-modal="true"
                  aria-label="目標玩家道具展示確認彈窗"
                  className={`fixed inset-0 z-[75] overflow-y-auto overscroll-contain ${
                    twistUnlocked ? 'bg-[#120b09]' : 'bg-[#071511]'
                  }`}
                >
                  <div className="min-h-[100dvh] max-w-lg mx-auto px-4 pt-[calc(env(safe-area-inset-top)+1rem)] pb-[calc(96px+env(safe-area-inset-bottom))] flex flex-col">
                    <div className="space-y-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-950 border border-amber-400/60 text-xs font-extrabold text-amber-200">
                          ⚡ 道具效果展示
                        </span>
                        <button
                          type="button"
                          disabled={useBusy}
                          onClick={() => handleCancelActivation(true)}
                          className="min-h-[36px] px-2.5 py-1 rounded-lg bg-black/50 border border-white/20 text-[11px] font-bold text-[#cfe3da] hover:text-white inline-flex items-center gap-1 disabled:opacity-45 shrink-0"
                        >
                          <X className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>取消返回</span>
                        </button>
                      </div>

                      <LiveServerClockBanner
                        serverTimeOffsetMs={serverTimeOffsetMs}
                        variant="activated"
                        label="LIVE · 即時系統時鐘（防截圖驗證）"
                      />

                      <div className={`rounded-2xl ${cardClass} border-2 border-gold-400/65 p-4 space-y-3.5 shadow-2xl`}>
                        <h3 className="font-serif text-2xl sm:text-3xl font-extrabold text-gold-200 leading-snug text-center">
                          {useItemData.name}
                        </h3>

                        <div className="rounded-xl bg-black/45 border border-white/15 p-3.5 space-y-1.5">
                          <div className="text-[11px] font-bold text-gold-300">道具功能說明與詳細描述</div>
                          <p className="text-sm text-[#f4f8f6] leading-relaxed font-medium">
                            {useItemData.description || '請依現場實體道具卡說明為準。'}
                          </p>
                        </div>

                        <div className="pt-2 border-t border-white/15 flex items-center justify-between gap-2 text-xs text-[#cfe3da]">
                          <span className="font-bold">使用道具玩家：</span>
                          <strong className="text-white text-sm sm:text-base font-extrabold text-right">
                            {actorDisplayLabel}
                          </strong>
                        </div>
                      </div>
                    </div>

                    <div className="mt-6 space-y-2.5">
                      {!canConfirmActivatedUse && !useBusy ? (
                        <div className="space-y-2.5">
                          <div
                            role="alert"
                            className="rounded-xl bg-crimson-900 border border-rose-400/75 px-3.5 py-3 text-xs font-extrabold text-rose-100 flex items-center gap-2"
                          >
                            <ShieldAlert className="w-4 h-4 text-rose-300 shrink-0" aria-hidden="true" />
                            <span>此道具目前已失效，無法完成核銷。</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleCancelActivation(true)}
                            className="w-full min-h-[48px] rounded-xl pv-btn-ghost font-extrabold text-xs text-gold-200 border border-white/20"
                          >
                            取消返回
                          </button>
                        </div>
                      ) : (
                        <div className={`rounded-2xl ${wellClass} border-2 border-emerald-400/65 p-4 space-y-3`}>
                          <p className="text-xs font-extrabold text-emerald-200 leading-snug text-center">
                            🤝 請目標玩家／關主確認效果後按下
                          </p>

                          {confirmUseError && (
                            <div
                              role="alert"
                              className="rounded-xl bg-crimson-900 border border-rose-400/70 px-3 py-2 text-xs font-bold text-rose-100"
                            >
                              {confirmUseError}
                            </div>
                          )}

                          <button
                            type="button"
                            disabled={useBusy}
                            onClick={() => void handleFaceToFaceConfirmUse()}
                            className="w-full min-h-[66px] px-5 py-4 rounded-2xl pv-btn-brass font-black text-lg tracking-wider flex items-center justify-center gap-2.5 shadow-xl active:scale-[0.985] disabled:opacity-55"
                          >
                            <CheckCircle2 className="w-6 h-6 shrink-0" aria-hidden="true" />
                            <span>{useBusy ? '正在確認核銷…' : '已確定'}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
              return typeof document !== 'undefined' ? createPortal(overlay, document.body) : overlay;
            })()
          ) : (
            /* STAGE A: Lookup & Activate Item PIN */
            <>
              <section className={`rounded-2xl ${cardClass} p-4 space-y-3 text-xs`}>
                <form onSubmit={(e) => void handleUseLookupSubmit(e)} className="space-y-2.5">
                  <label htmlFor="item-use-query" className="block font-serif font-extrabold text-sm text-gold-200">
                    輸入實體道具卡「私密核銷碼」激活道具
                  </label>
                  <p className="text-[11px] text-[#b4cec2] leading-relaxed">
                    不限持有者，任何已登入玩家只要輸入卡片上的私密核銷碼即可進入「持有者私密預覽」確認剩餘次數，按下「確定使用（展示給目標）」開啟隱藏次數的全螢幕彈窗給目標玩家／關主點擊「已確定」即正式扣次。
                  </p>
                  <div className="flex items-stretch gap-2">
                    <input
                      id="item-use-query"
                      type="text"
                      value={useInput}
                      onChange={(e) => setUseInput(normalizeItemId(e.target.value))}
                      placeholder="輸入私密核銷碼"
                      autoComplete="off"
                      spellCheck={false}
                      className={`flex-1 min-w-0 min-h-[48px] px-3 py-2 rounded-xl ${wellClass} border border-gold-500/40 font-mono text-sm font-bold text-white focus:outline-none focus:border-gold-300`}
                    />
                    <button
                      type="submit"
                      className="min-h-[48px] px-4 rounded-xl pv-btn-brass font-extrabold flex items-center gap-1 shrink-0"
                    >
                      <Sparkles className="w-4 h-4" aria-hidden="true" />
                      <span>激活道具</span>
                    </button>
                  </div>
                </form>

                {/* Quick-fill testing items in 2.2 */}
                <div className="space-y-1.5 pt-0.5">
                  <div className="text-[11px] font-bold text-[#9cb8ab]">快速選擇測試道具：</div>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { id: 'TEST-ITEM-01', label: '🧪 TEST-ITEM-01（多次 5 次）' },
                      { id: 'TEST-ITEM-02', label: '🧪 TEST-ITEM-02（單次 1 次）' },
                    ].map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => void handleUseLookupSubmit(undefined, preset.id)}
                        className={`min-h-[36px] px-2.5 py-1 rounded-lg border font-mono text-[11px] font-extrabold ${
                          useActiveId === preset.id ? 'pv-btn-brass' : `${wellClass} border-gold-500/35 text-gold-200`
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>

                {useItemError && (
                  <div
                    role="alert"
                    className="rounded-xl bg-crimson-900/80 border border-rose-400/55 px-3 py-2 text-xs font-bold text-rose-100 space-y-2"
                  >
                    <div>{useItemError}</div>
                    {publicCodeHintId && (
                      <button
                        type="button"
                        onClick={() => {
                          const hintCode = publicCodeHintId;
                          setPublicCodeHintId('');
                          setUseItemError('');
                          setTabMode('status');
                          void handleStatusQuerySubmit(undefined, hintCode);
                        }}
                        className="min-h-[38px] px-3 py-1 rounded-lg pv-btn-brass text-[11px] font-extrabold inline-flex items-center gap-1.5"
                      >
                        <Search className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>切換至 2.1 查詢公開碼 {publicCodeHintId}</span>
                      </button>
                    )}
                  </div>
                )}

                {useActionAlert && (
                  <div
                    role="status"
                    className={`rounded-xl px-3.5 py-2.5 border text-xs font-extrabold ${
                      useActionAlert.ok
                        ? 'bg-emerald-950/90 border-emerald-400/65 text-emerald-100'
                        : 'bg-crimson-900/90 border-rose-400/70 text-rose-100'
                    }`}
                  >
                    {useActionAlert.message}
                  </div>
                )}

                {lastReceiptEventId && !receiptOpen && (
                  <button
                    type="button"
                    onClick={() => {
                      audioFX.playTick();
                      setActiveReceiptEventId(lastReceiptEventId);
                      setReceiptError('');
                      setReceiptSettleError('');
                      setReceiptOpen(true);
                    }}
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl pv-btn-ghost border border-gold-400/45 text-gold-200 font-extrabold text-xs flex items-center justify-center gap-1.5"
                  >
                    <FileCheck2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>📄 查看最近一次核銷憑證</span>
                  </button>
                )}
              </section>

              {useActiveId && useItemLoaded && !useItemData && !useItemError && (
                <div className="rounded-2xl bg-crimson-900/80 border border-rose-400/60 p-5 text-center space-y-2 text-xs">
                  <XCircle className="w-7 h-7 text-rose-300 mx-auto" aria-hidden="true" />
                  <div className="font-bold text-rose-100">⛔ 此道具已失效或不存在（{useActiveId}）</div>
                  <p className="text-rose-200/85">無法對未建立或無效的序號進行激活或核銷。</p>
                </div>
              )}

              {/* Read-only Invalid/Exhausted/Expired Status Card if looked up in Stage A */}
              {useItemData && useStatusBadgeUi && hasValidActor && (
                <section aria-label="已失效道具狀態" className={`rounded-2xl ${cardClass} p-4 space-y-3.5 text-xs`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <span className="font-mono text-[11px] font-bold text-gold-300">{useItemData.publicCode}</span>
                      <h3 className="font-serif text-lg font-extrabold text-gold-200 leading-snug">
                        {useItemData.name}
                      </h3>
                    </div>
                    <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-black/40 border border-white/15 font-mono tabular-nums text-[10px] font-bold text-emerald-200 shrink-0">
                      <Clock className="w-3 h-3" aria-hidden="true" />
                      <span>即時 {formatClockHMS(useVerifiedAtMs)}</span>
                    </span>
                  </div>

                  {useItemData.description && (
                    <p className={`rounded-xl ${wellClass} p-3 text-xs text-[#e8f0ec] leading-relaxed`}>
                      {useItemData.description}
                    </p>
                  )}

                  <div className={`rounded-xl border-2 px-3.5 py-2.5 font-extrabold text-sm text-center ${useStatusBadgeUi.boxClass}`}>
                    {useStatusBadgeUi.label}
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between font-mono tabular-nums text-[11px] text-[#cfe3da]">
                      <span>已使用次數：{useItemData.usedCount} / {useItemData.maxUses}</span>
                      <span>剩餘：{useRemaining} 次</span>
                    </div>
                    <div className={`h-2.5 w-full rounded-full ${wellClass} overflow-hidden p-[2px]`}>
                      <div
                        className={`h-full rounded-full bg-gradient-to-r ${useStatusBadgeUi.barClass} transition-all duration-200`}
                        style={{
                          width: `${Math.min(100, Math.round((useItemData.usedCount / Math.max(1, useItemData.maxUses)) * 100))}%`,
                        }}
                      />
                    </div>
                  </div>

                  <div
                    role="alert"
                    className="rounded-xl bg-crimson-900/85 border border-rose-400/65 px-3 py-2 text-xs font-extrabold text-rose-100 flex items-center gap-2"
                  >
                    <ShieldAlert className="w-4 h-4 text-rose-300 shrink-0" aria-hidden="true" />
                    <span>
                      {useEffectiveStatus === 'expired'
                        ? '此道具已過期並失效，無法激活或使用（重整網頁亦無法再使用）。'
                        : '此道具已失效（次數已用盡），無法激活或使用（重整網頁亦無法再使用）。'}
                    </span>
                  </div>

                  <button
                    type="button"
                    disabled
                    className="w-full min-h-[50px] px-4 py-3 rounded-xl font-extrabold text-sm flex items-center justify-center gap-2 bg-white/10 border border-white/15 text-[#8ea99d] cursor-not-allowed opacity-60"
                  >
                    <span>
                      {useEffectiveStatus === 'expired'
                        ? '❌ 已失效（已過期，無法使用）'
                        : '❌ 已失效（次數已用盡）'}
                    </span>
                  </button>
                </section>
              )}
            </>
          )}
        </>
      )}

      {/* Deep-link Settlement Receipt Modal (supports #/items?mode=settle&event=... or review) */}
      <BottomSheetModal
        open={receiptOpen}
        onClose={() => setReceiptOpen(false)}
        variant={twistUnlocked ? 'twist' : 'gold'}
        emoji={receiptEvent?.status === 'settled' ? '✅' : '⚡'}
        title={receiptEvent?.status === 'settled' ? '已完成道具核銷' : '已使用道具・即時結算憑證'}
        subtitle={receiptEvent ? receiptEvent.itemName : undefined}
      >
        {receiptError && !receiptEvent ? (
          <div className="space-y-3 text-xs">
            <div
              role="alert"
              className="rounded-xl bg-crimson-900/85 border border-rose-400/60 p-3.5 font-bold text-rose-100"
            >
              {receiptError}
            </div>
            <button
              type="button"
              onClick={() => setReceiptOpen(false)}
              className="w-full min-h-[44px] rounded-xl pv-btn-ghost font-extrabold"
            >
              關閉
            </button>
          </div>
        ) : !receiptEvent ? (
          <div className="py-8 text-center text-xs font-bold text-gold-200">
            ⏳ 正在載入雲端即時結算憑證…
          </div>
        ) : (
          <div className="space-y-3.5 text-xs">
            <LiveServerClockBanner
              serverTimeOffsetMs={serverTimeOffsetMs}
              variant={receiptEvent.status === 'settled' ? 'completed' : 'activated'}
            />

            {receiptEvent.status === 'settled' ? (
              <div className="rounded-xl bg-emerald-950/90 border-2 border-emerald-400/80 px-3.5 py-2.5 text-emerald-100 space-y-1 text-center">
                <div className="font-extrabold text-sm">✅ 已完成核銷結算</div>
                <div className="text-[11px] font-mono text-emerald-200">
                  結算時間：{formatClockHMS(receiptEvent.settledAtMs ?? null)}
                  {receiptEvent.settledByLabel ? ` · ${receiptEvent.settledByLabel}` : ''}
                </div>
              </div>
            ) : (
              <div className="rounded-xl bg-amber-950/85 border-2 border-amber-400/75 px-3.5 py-2.5 text-amber-100 space-y-1 text-center">
                <div className="font-extrabold text-sm animate-pulse">⏳ 等待目標玩家確認結算</div>
                <div className="text-[11px] text-amber-200/95 leading-snug">
                  面對面使用時請將此畫面直接出示給目標玩家點擊確認。
                </div>
              </div>
            )}

            <div className={`rounded-2xl ${wellClass} border border-gold-400/45 p-3.5 space-y-2.5`}>
              <div className="flex items-center justify-between gap-2">
                <span className="px-2.5 py-0.5 rounded-full bg-gold-500/20 border border-gold-400/50 font-mono text-[10.5px] font-extrabold text-gold-200">
                  第 {receiptEvent.usedCountAfter}/{receiptEvent.maxUses} 次使用
                </span>
              </div>

              <h3 className="font-serif text-xl font-extrabold text-gold-200 leading-snug">
                {receiptEvent.itemName}
              </h3>

              {receiptEvent.itemDescription && (
                <p className="rounded-xl bg-black/35 border border-white/10 p-3 text-xs text-[#f2f6f4] leading-relaxed">
                  {receiptEvent.itemDescription}
                </p>
              )}

              <div className="pt-1.5 border-t border-white/10 space-y-1 text-[11px] text-[#bfd7cd] font-mono">
                <div className="flex items-center justify-between gap-2">
                  <span>發動玩家：</span>
                  <strong className="text-white">
                    {receiptEvent.anonymousActor || !receiptEvent.actorCard
                      ? '匿名玩家'
                      : receiptEvent.actorName}
                  </strong>
                </div>
                {receiptEvent.targetMode === 'player' && receiptEvent.targetCard && (
                  <div className="flex items-center justify-between gap-2">
                    <span>目標對象：</span>
                    <strong className="text-gold-200">
                      {formatPlayerLabel(receiptEvent.targetCard)}
                    </strong>
                  </div>
                )}
                <div className="flex items-center justify-between gap-2">
                  <span>使用時間：</span>
                  <strong className="text-white">{formatClockHMS(receiptEvent.createdAtMs)}</strong>
                </div>
              </div>
            </div>

            {receiptSettleError && (
              <div
                role="alert"
                className="rounded-xl bg-crimson-900/85 border border-rose-400/60 px-3 py-2 text-xs font-bold text-rose-100"
              >
                {receiptSettleError}
              </div>
            )}

            {receiptEvent.status === 'pending' ? (
              <div className="space-y-2">
                <button
                  type="button"
                  disabled={receiptSettleBusy}
                  onClick={() => void handleSettleReceipt()}
                  className="w-full min-h-[52px] px-4 py-3 rounded-xl pv-btn-brass font-extrabold text-sm flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{receiptSettleBusy ? '雲端確認結算中…' : '✅ 目標玩家確認結算'}</span>
                </button>

                {receiptEvent.targetMode === 'player' && receiptEvent.targetCard && (
                  <button
                    type="button"
                    onClick={() => void handleCopySettleLink()}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl pv-btn-ghost font-bold text-xs text-gold-200 flex items-center justify-center gap-1.5"
                  >
                    <Copy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      {receiptCopied
                        ? '✅ 已複製備用結算連結！可貼給目標玩家點擊確認'
                        : '📋 複製備用結算連結（WhatsApp 遠端確認用）'}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setReceiptOpen(false)}
                  className="w-full min-h-[40px] rounded-xl pv-btn-ghost font-bold text-xs text-[#9cb8ab]"
                >
                  暫時收合（稍後可隨時再開啟）
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setReceiptOpen(false)}
                className="w-full min-h-[46px] rounded-xl pv-btn-brass font-extrabold"
              >
                完成並關閉
              </button>
            )}
          </div>
        )}
      </BottomSheetModal>
    </div>
  );
};
