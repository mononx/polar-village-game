import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Backpack,
  Camera,
  CheckCircle2,
  Clock,
  Copy,
  FileCheck2,
  IdCard,
  Search,
  Shield,
  ShieldAlert,
  Sparkles,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { isValidOfficialCardSerial } from '../data/cards';
import { audioFX } from '../lib/audio';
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
  loadOrClaimSecretItemInCloud,
  normalizeItemId,
  resolveEffectiveItemStatus,
  settleItemEffectEventInCloud,
  subscribeGameItem,
  subscribeItemEffectEvent,
  subscribePlayerBoundItems,
  subscribePublicItemAvailability,
  UNCLAIMED_OWNER_ID,
  useGameItemInCloud,
  type GameItemRecord,
  type ItemEffectEventRecord,
  type PublicItemAvailability,
} from '../lib/itemSystem';
import { ChristmasGarlandDivider } from '../components/ChristmasAtmosphere';
import { LiveServerClockBanner } from '../components/LiveServerClockBanner';
import { QrScannerModal } from '../components/QrScannerModal';
import { BottomSheetModal } from '../components/ui/BottomSheetModal';
import { GmItemManagerPanel } from '../components/gm/GmItemManagerPanel';
import { EditableText } from '../components/EditableText';

export interface ItemsPageProps {
  initialMode?: 'status' | 'use' | 'settle';
  initialItemId?: string;
  initialEventId?: string;
  isGmMode: boolean;
  twistUnlocked: boolean;
  serverTimeOffsetMs?: number;
  liveStatus?: LiveConnectionStatus;
  liveSyncError?: string;
  onBack: () => void;
  onGoToGmLogin?: () => void;
}

type UseFlowStage = 'lookup' | 'activated' | 'completed';

interface CompletedItemReceipt {
  item: GameItemRecord;
  actorLabel: string;
  targetCard: string;
  confirmedAtMs: number;
  effectEvent: ItemEffectEventRecord;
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
  serverTimeOffsetMs = 0,
  liveStatus = 'unconfigured',
  liveSyncError = '',
  onBack,
  onGoToGmLogin,
}) => {
  const syncConfigured = useMemo(() => isLiveSyncConfigured(), []);
  const firebaseCfg = useMemo(() => getFirebaseConfig(), []);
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

  // === 2.2 Face-to-Face Activation -> Target Confirm -> Atomic Deduction State ===
  const [identity, setIdentity] = useState<PlayerIdentity | null>(initialIdentity);
  const [editingIdentity, setEditingIdentity] = useState<boolean>(false);
  const [draftSerial, setDraftSerial] = useState<string>(initialIdentity?.cardSerial ?? '');
  const [draftName, setDraftName] = useState<string>(initialIdentity?.playerName ?? '');
  const [identityError, setIdentityError] = useState<string>('');
  const [identityBusy, setIdentityBusy] = useState<boolean>(false);
  const [boundItemIds, setBoundItemIds] = useState<string[]>([]);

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

  const [targetConfirmCard, setTargetConfirmCard] = useState<string>('');
  const [targetConfirmError, setTargetConfirmError] = useState<string>('');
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

  const [boundItemsRefreshTick, setBoundItemsRefreshTick] = useState<number>(0);
  const [publicCodeHintId, setPublicCodeHintId] = useState<string>('');
  const [scannerOpen, setScannerOpen] = useState<boolean>(false);

  const serverTimeOffsetRef = useRef(serverTimeOffsetMs);
  serverTimeOffsetRef.current = serverTimeOffsetMs;
  const useLockRef = useRef<boolean>(false);
  const settleLockRef = useRef<boolean>(false);
  const autoLoadedUsePinRef = useRef<string>('');
  const statusLookupSeqRef = useRef<number>(0);
  const useLookupSeqRef = useRef<number>(0);
  const boundItemsSubErrorRef = useRef<boolean>(false);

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
    if (!parsedInitialId) return;
    if (initialMode === 'use') {
      setUseInput(parsedInitialId);
    } else if (initialMode === 'status') {
      setStatusInput(parsedInitialId);
      if (isValidItemId(parsedInitialId)) {
        setStatusActiveId(parsedInitialId);
      }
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
    if (tabMode === 'use' && parsedInitialId && autoLoadedUsePinRef.current !== parsedInitialId) {
      return;
    }
    syncItemsUrlHash({
      mode: tabMode,
      itemId: tabMode === 'status' ? statusActiveId : undefined,
      isGmMode,
    });
  }, [tabMode, useActiveId, statusActiveId, isGmMode, parsedInitialId, initialMode, initialEventId]);

  useEffect(() => {
    if (!syncConfigured || (isGmMode && cloudRole !== 'none')) {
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

  // 2.2 Bound item IDs helper (only used inside 2.2 Use tab for non-GM players)
  useEffect(() => {
    if (!effectivePlayerIdentity) {
      setBoundItemIds([]);
      boundItemsSubErrorRef.current = false;
      return;
    }
    boundItemsSubErrorRef.current = false;
    return subscribePlayerBoundItems(effectivePlayerIdentity.cardSerial, {
      onIds: (ids) => {
        boundItemsSubErrorRef.current = false;
        setBoundItemIds(ids);
      },
      onError: () => {
        boundItemsSubErrorRef.current = true;
      },
    });
  }, [effectivePlayerIdentity, boundItemsRefreshTick]);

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
    const target = normalizeItemId(explicitId ?? extractItemIdFromScan(statusInput));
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

  // === 2.2 Identity Binding & Face-to-Face Activation / Target Confirmation ===
  const handleBindIdentity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (identityBusy) return;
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
    setEditingIdentity(false);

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
    setTargetConfirmCard('');
    setTargetConfirmError('');
    setCompletedReceipt(null);
    audioFX.playTick();
  };

  const handleUseLookupSubmit = async (
    e?: React.FormEvent,
    explicitId?: string,
    options?: { fromPublicHint?: boolean },
  ) => {
    e?.preventDefault();
    audioFX.unlock();
    const seq = ++useLookupSeqRef.current;
    const target = normalizeItemId(explicitId ?? extractItemIdFromScan(useInput));

    setUseStage('lookup');
    setUseActionAlert(null);
    setUseItemError('');
    setPublicCodeHintId('');
    setTargetConfirmCard('');
    setTargetConfirmError('');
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
      setUseItemError('請輸入有效的道具序號（例如 TEST-ITEM-01）');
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

    const claimRes = await loadOrClaimSecretItemInCloud({
      secretPin: target,
      actorCard: effectivePlayerIdentity?.cardSerial,
      actorName: effectivePlayerIdentity?.playerName,
      isGmStaff: isGmMode && (!syncConfigured || cloudRole !== 'none'),
      nowMs: now,
    });
    if (seq !== useLookupSeqRef.current) return;

    if (!claimRes.ok) {
      audioFX.playError();
      setUseStage('lookup');
      setUseItemData(null);
      setUseActiveId('');
      setUseItemLoaded(false);
      if (
        claimRes.reason === 'not_found' &&
        (options?.fromPublicHint || /^PUB[-_]/i.test(target))
      ) {
        setPublicCodeHintId(target);
        setUseItemError(
          `「${target}」看起來是公開驗證碼（Public Code），請至「2.1 查詢道具狀態」驗證真偽；若要激活道具，請改輸入私密核銷碼。`,
        );
      } else {
        setUseItemError(claimRes.error);
      }
      if (claimRes.reason === 'identity_required') {
        setEditingIdentity(true);
      }
      return;
    }

    const verifiedNow = Date.now() + serverTimeOffsetRef.current;
    const effStatus = resolveEffectiveItemStatus(claimRes.item, verifiedNow);
    const canActivate = effStatus === 'valid' && claimRes.item.usedCount < claimRes.item.maxUses;

    setUseActiveId(claimRes.item.id);
    setUseItemData(claimRes.item);
    setUseItemLoaded(true);
    setUseVerifiedAtMs(verifiedNow);

    if (
      !isGmMode &&
      (boundItemsSubErrorRef.current ||
        claimRes.justClaimed ||
        !boundItemIds.includes(claimRes.item.id))
    ) {
      boundItemsSubErrorRef.current = false;
      setBoundItemsRefreshTick((n) => n + 1);
    }

    if (canActivate) {
      // Enter Step 2: "道具已激活（待目標確認）" WITHOUT deducting usedCount yet!
      setUseStage('activated');
      setTargetConfirmCard('');
      setTargetConfirmError('');
      if (claimRes.justClaimed) {
        audioFX.playVictory();
        setUseActionAlert({
          ok: true,
          message: `🎉 首次認領成功！此道具已綁定於 ${formatPlayerLabel(claimRes.item.ownerId)}（尚未扣次）。`,
        });
      } else {
        audioFX.playTick();
      }
    } else {
      // Expired / Exhausted: stay on lookup view showing disabled locked card
      setUseStage('lookup');
      audioFX.playError();
    }
  };

  // Cold URL persistence (#/items?mode=use&id=<secretPin>) via verified identity, then strip PIN from hash
  useEffect(() => {
    if (initialMode !== 'use' || !parsedInitialId || !isValidItemId(parsedInitialId)) return;
    if (autoLoadedUsePinRef.current === parsedInitialId) return;
    if (isGmMode) {
      if (syncConfigured && cloudRole === 'none') return;
      autoLoadedUsePinRef.current = parsedInitialId;
      syncItemsUrlHash({ mode: 'use', isGmMode });
      void handleUseLookupSubmit(undefined, parsedInitialId);
      return;
    }
    if (!effectivePlayerIdentity) return;
    autoLoadedUsePinRef.current = parsedInitialId;
    syncItemsUrlHash({ mode: 'use', isGmMode });
    void handleUseLookupSubmit(undefined, parsedInitialId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    initialMode,
    parsedInitialId,
    isGmMode,
    syncConfigured,
    cloudRole,
    effectivePlayerIdentity?.cardSerial,
  ]);

  const useEffectiveStatus = useItemData
    ? resolveEffectiveItemStatus(useItemData, useVerifiedAtMs)
    : null;
  const useRemaining = useItemData ? Math.max(0, useItemData.maxUses - useItemData.usedCount) : 0;
  const isVerifiedOwner = Boolean(
    useItemData &&
      ((isGmMode && !needsGmCloudLogin) ||
        (effectivePlayerIdentity &&
          (useItemData.ownerId === UNCLAIMED_OWNER_ID ||
            useItemData.ownerId === effectivePlayerIdentity.cardSerial))),
  );
  const canConfirmActivatedUse = Boolean(
    useItemData &&
      isVerifiedOwner &&
      useEffectiveStatus === 'valid' &&
      useRemaining > 0 &&
      !useBusy,
  );

  const handleCancelActivation = () => {
    if (useBusy) return;
    audioFX.playTick();
    useLookupSeqRef.current += 1;
    setUseStage('lookup');
    setTargetConfirmCard('');
    setTargetConfirmError('');
    setCompletedReceipt(null);
    setUseActiveId('');
    setUseItemData(null);
    setUseItemLoaded(false);
    setUseItemError('');
    setUseActionAlert({
      ok: true,
      message: '已取消激活並返回，未扣除任何道具使用次數。',
    });
  };

  const handleFaceToFaceConfirmUse = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (
      needsGmCloudLogin ||
      !useItemData ||
      !isVerifiedOwner ||
      useBusy ||
      useLockRef.current
    ) {
      return;
    }
    audioFX.unlock();

    const normTarget = normalizeCardSerial(targetConfirmCard);
    if (!isValidCardSerialFormat(normTarget) || !isValidOfficialCardSerial(normTarget)) {
      audioFX.playError();
      setTargetConfirmError(
        `請目標玩家輸入正確的玩家數字編號（${OFFICIAL_CARD_RANGE_LABEL}），才可按下確定。`,
      );
      return;
    }

    setTargetConfirmError('');
    useLockRef.current = true;
    setUseBusy(true);
    setUseActionAlert(null);

    try {
      const now = Date.now() + serverTimeOffsetRef.current;
      const actorDisplay = isGmMode
        ? cloudRole === 'command'
          ? 'GM 總控'
          : '現場關主'
        : `${formatPlayerLabel(effectivePlayerIdentity?.cardSerial ?? '')} · ${effectivePlayerIdentity?.playerName ?? ''}`;

      const res = await useGameItemInCloud({
        itemId: useItemData.id,
        actorCard: effectivePlayerIdentity?.cardSerial,
        actorName: isGmMode
          ? cloudRole === 'command'
            ? 'GM 總控'
            : '關主'
          : effectivePlayerIdentity?.playerName,
        isGmStaff: isGmMode && (!syncConfigured || cloudRole !== 'none'),
        targetMode: 'player',
        targetCard: normTarget,
        anonymousActor: false,
        faceToFaceConfirmed: true,
        nowMs: now,
      });

      if (!res.ok) {
        audioFX.playError();
        if (res.reason === 'owner_mismatch') {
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
        setTargetConfirmError(
          res.reason === 'exhausted' || res.reason === 'expired' || res.reason === 'not_found'
            ? '⛔ 此道具已失效（已達使用上限或過期），無法核銷扣次。'
            : res.error,
        );
        return;
      }

      const afterNow = Date.now() + serverTimeOffsetRef.current;
      setUseItemData(res.item);
      setUseVerifiedAtMs(afterNow);
      if (!isGmMode && !boundItemIds.includes(res.item.id)) {
        setBoundItemsRefreshTick((n) => n + 1);
      }

      setCompletedReceipt({
        item: res.item,
        actorLabel: actorDisplay,
        targetCard: normTarget,
        confirmedAtMs: res.effectEvent.settledAtMs ?? afterNow,
        effectEvent: res.effectEvent,
      });
      setLastReceiptEventId(res.effectEvent.id);
      setTargetConfirmCard('');
      setTargetConfirmError('');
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
    setTargetConfirmCard('');
    setTargetConfirmError('');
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
                  placeholder="輸入公開驗證碼（例如 PUB-ONCE-01、TEST-ITEM-01）"
                  autoComplete="off"
                  spellCheck={false}
                  className={`flex-1 min-w-0 min-h-[48px] px-3 py-2 rounded-xl ${wellClass} border border-gold-500/40 font-mono text-sm font-bold text-white focus:outline-none focus:border-gold-300`}
                />
                <button
                  type="button"
                  onClick={() => {
                    audioFX.playTick();
                    setScannerOpen(true);
                  }}
                  aria-label="相機掃描道具 QR"
                  className="min-h-[48px] px-3 rounded-xl pv-btn-ghost font-extrabold flex items-center justify-center shrink-0"
                >
                  <Camera className="w-4 h-4" aria-hidden="true" />
                </button>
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
        /* ==================== 2.2 使用道具（實體卡私碼核銷＋目標玩家即時結算） ==================== */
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
              {identity && !editingIdentity ? (
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <IdCard className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
                    <span className="font-mono font-extrabold text-gold-200">
                      {formatPlayerLabel(identity.cardSerial)}
                    </span>
                    <span className="truncate font-bold text-[#e7f1ec]">{identity.playerName}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingIdentity(true)}
                    className="min-h-[36px] px-2.5 py-1 rounded-lg pv-btn-ghost text-[11px] font-bold shrink-0"
                  >
                    切換玩家
                  </button>
                </div>
              ) : (
                <form onSubmit={handleBindIdentity} className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-gold-200">
                      {identity ? '切換／重入玩家身分' : '輸入玩家數字編號與名字登入（必填）'}
                    </span>
                    {identity && (
                      <button
                        type="button"
                        onClick={() => setEditingIdentity(false)}
                        className="text-[11px] font-bold text-[#a5c1b5]"
                      >
                        取消
                      </button>
                    )}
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
                  <p className="text-[10.5px] text-[#9bb8ab] leading-snug">
                    換手機或清快取？輸入原本的「數字編號＋相同名字」即可無縫找回名下道具與進度。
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

              {boundItemIds.length > 0 && useStage === 'lookup' && (
                <div className="pt-2 border-t border-white/10 space-y-1.5">
                  <div className="text-[11px] font-bold text-gold-300">你持有的道具（點此直接激活）：</div>
                  <div className="flex flex-wrap gap-1.5">
                    {boundItemIds.map((id) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => void handleUseLookupSubmit(undefined, id)}
                        className={`min-h-[34px] px-2.5 py-1 rounded-lg border font-mono text-[11px] font-extrabold ${
                          useActiveId === id ? 'pv-btn-brass' : `${wellClass} border-gold-500/35 text-gold-200`
                        }`}
                      >
                        {id}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}

          {/* STAGE C: 核銷完成憑證畫面（扣次成功後顯示） */}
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
                  <span>✅ 核銷完成！已正式扣除 1 次使用次數</span>
                </div>
                <div className="text-[11px] font-mono text-emerald-200">
                  確認時間：{formatClockHMS(completedReceipt.confirmedAtMs)} · 目標玩家已按下確定
                </div>
              </div>

              <div className={`rounded-2xl ${wellClass} border border-gold-400/45 p-3.5 space-y-2.5`}>
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="font-mono text-[11px] font-bold text-gold-300">
                    {completedReceipt.item.id}
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-full border font-mono text-[10.5px] font-extrabold ${
                      completedReceipt.item.usedCount >= completedReceipt.item.maxUses
                        ? 'bg-crimson-900/90 border-rose-400/75 text-rose-100'
                        : 'bg-emerald-950/90 border-emerald-400/65 text-emerald-200'
                    }`}
                  >
                    已用 {completedReceipt.item.usedCount} / {completedReceipt.item.maxUses} 次
                    {completedReceipt.item.usedCount >= completedReceipt.item.maxUses
                      ? '（已達上限・道具失效）'
                      : `（剩餘 ${Math.max(0, completedReceipt.item.maxUses - completedReceipt.item.usedCount)} 次）`}
                  </span>
                </div>

                <h3 className="font-serif text-xl font-extrabold text-gold-200 leading-snug">
                  {completedReceipt.item.name}
                </h3>

                {completedReceipt.item.description && (
                  <p className="rounded-xl bg-black/35 border border-white/10 p-3 text-xs text-[#f2f6f4] leading-relaxed">
                    {completedReceipt.item.description}
                  </p>
                )}

                <div className="pt-1.5 border-t border-white/10 space-y-1 text-[11px] text-[#bfd7cd] font-mono">
                  <div className="flex items-center justify-between gap-2">
                    <span>使用道具玩家：</span>
                    <strong className="text-white">{completedReceipt.actorLabel}</strong>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span>確認目標玩家：</span>
                    <strong className="text-gold-200">
                      {formatPlayerLabel(completedReceipt.targetCard)}（已確定）
                    </strong>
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
          ) : useStage === 'activated' && useItemData && isVerifiedOwner ? (
            /* STAGE B: 道具已激活（待目標確認）展示畫面 — 尚未扣除使用次數 */
            <section
              aria-label="道具已激活待目標確認畫面"
              className={`rounded-2xl ${cardClass} border-2 border-amber-400/75 p-4 space-y-3.5 text-xs pv-pop-in`}
            >
              <LiveServerClockBanner
                serverTimeOffsetMs={serverTimeOffsetMs}
                variant="activated"
                label="LIVE · 道具激活即時伺服器時鐘（防截圖確認）"
              />

              <div className="rounded-xl bg-amber-950/90 border-2 border-amber-400/80 px-3.5 py-2.5 text-center space-y-1 text-amber-100">
                <div className="text-sm sm:text-base font-extrabold">
                  ⚡ 道具已激活（待目標確認）
                </div>
                <div className="text-[11px] text-amber-200 font-bold">
                  目前尚未扣除使用次數（{useItemData.usedCount} / {useItemData.maxUses} 次），目標玩家當面按下「已確定」後才正式扣次。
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

              <div className={`rounded-2xl ${wellClass} border border-gold-400/45 p-3.5 space-y-2.5`}>
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="font-mono text-[11px] font-bold text-gold-300">{useItemData.id}</span>
                  <span className="px-2.5 py-0.5 rounded-full bg-gold-500/20 border border-gold-400/50 font-mono text-[10.5px] font-extrabold text-gold-200">
                    使用次數：{useItemData.usedCount} / {useItemData.maxUses}（剩餘 {useRemaining} 次）
                  </span>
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

                <div className="pt-1.5 border-t border-white/10 space-y-1 text-[11.5px] text-[#cfe3da] font-mono">
                  <div className="flex items-center justify-between gap-2">
                    <span>使用者（持有者）：</span>
                    <strong className="text-white text-sm font-sans font-extrabold">
                      {isGmMode
                        ? cloudRole === 'command'
                          ? 'GM 總控'
                          : '現場關主'
                        : `${formatPlayerLabel(effectivePlayerIdentity?.cardSerial ?? '')} · ${effectivePlayerIdentity?.playerName ?? ''}`}
                    </strong>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span>確認扣次後將變為：</span>
                    <strong className="text-emerald-300">
                      {Math.min(useItemData.maxUses, useItemData.usedCount + 1)} / {useItemData.maxUses} 次
                    </strong>
                  </div>
                </div>
              </div>

              {!canConfirmActivatedUse && !useBusy ? (
                <div className="space-y-2.5">
                  <div
                    role="alert"
                    className="rounded-xl bg-crimson-900/90 border border-rose-400/75 px-3 py-2.5 text-xs font-extrabold text-rose-100 flex items-center gap-2"
                  >
                    <ShieldAlert className="w-4 h-4 text-rose-300 shrink-0" aria-hidden="true" />
                    <span>
                      {useEffectiveStatus === 'expired'
                        ? '此道具剛剛已過期失效，無法再確認扣次。'
                        : '此道具已無剩餘次數或持有者已變更，無法確認扣次。'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleCancelActivation}
                    className="w-full min-h-[46px] rounded-xl pv-btn-ghost font-extrabold text-xs text-gold-200"
                  >
                    取消激活並返回
                  </button>
                </div>
              ) : (
                <form onSubmit={(e) => void handleFaceToFaceConfirmUse(e)} className="space-y-3">
                  <div className={`rounded-2xl ${wellClass} border-2 border-emerald-400/60 p-3.5 space-y-2.5`}>
                    <label
                      htmlFor="item-face-target-card"
                      className="block text-xs font-extrabold text-emerald-200 leading-snug"
                    >
                      🤝 請將手機展示給目標玩家當面確認；目標玩家確認無誤後，請輸入自己的玩家數字編號（{OFFICIAL_CARD_RANGE_LABEL}）：
                    </label>
                    <input
                      id="item-face-target-card"
                      type="text"
                      inputMode="numeric"
                      required
                      value={targetConfirmCard}
                      onChange={(e) => {
                        setTargetConfirmError('');
                        setTargetConfirmCard(e.target.value);
                      }}
                      placeholder="輸入目標玩家數字編號（1–40，例如 8）"
                      autoComplete="off"
                      spellCheck={false}
                      className="w-full min-h-[50px] px-3.5 py-2 rounded-xl bg-black/55 border-2 border-emerald-400/65 font-mono text-base font-extrabold text-white text-center placeholder:font-sans placeholder:text-xs placeholder:font-normal placeholder:text-[#86a498] focus:outline-none focus:border-gold-300"
                    />

                    {targetConfirmError && (
                      <div
                        role="alert"
                        className="rounded-xl bg-crimson-900/90 border border-rose-400/70 px-3 py-2 text-xs font-bold text-rose-100"
                      >
                        {targetConfirmError}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={useBusy}
                      className="w-full min-h-[60px] px-4 py-3.5 rounded-2xl pv-btn-brass font-black text-base tracking-wide flex items-center justify-center gap-2 shadow-xl active:scale-[0.985] disabled:opacity-55"
                    >
                      <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />
                      <span>
                        {useBusy ? '正在原子扣次核銷…' : '目標玩家請按此確認（已確定）'}
                      </span>
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={useBusy}
                    onClick={handleCancelActivation}
                    className="w-full min-h-[46px] px-4 py-2.5 rounded-xl pv-btn-ghost font-extrabold text-xs text-[#d6e7df] border border-white/15 disabled:opacity-45"
                  >
                    取消激活（返回・不扣次數）
                  </button>
                </form>
              )}
            </section>
          ) : (
            /* STAGE A: Lookup & Activate Item PIN */
            <>
              <section className={`rounded-2xl ${cardClass} p-4 space-y-3 text-xs`}>
                <form onSubmit={(e) => void handleUseLookupSubmit(e)} className="space-y-2.5">
                  <label htmlFor="item-use-query" className="block font-serif font-extrabold text-sm text-gold-200">
                    輸入或掃描實體道具卡「私密核銷碼」激活道具
                  </label>
                  <p className="text-[11px] text-[#b4cec2] leading-relaxed">
                    輸入自己持有道具上的私密核銷碼激活（此時尚未扣次），將手機當面展示給目標玩家輸入編號並按「已確定」後，才會正式扣除使用次數。
                  </p>
                  <div className="flex items-stretch gap-2">
                    <input
                      id="item-use-query"
                      type="text"
                      value={useInput}
                      onChange={(e) => setUseInput(normalizeItemId(e.target.value))}
                      placeholder="輸入私密核銷碼（例如 TEST-ITEM-01、TEST-ITEM-02）"
                      autoComplete="off"
                      spellCheck={false}
                      className={`flex-1 min-w-0 min-h-[48px] px-3 py-2 rounded-xl ${wellClass} border border-gold-500/40 font-mono text-sm font-bold text-white focus:outline-none focus:border-gold-300`}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        audioFX.playTick();
                        setScannerOpen(true);
                      }}
                      aria-label="相機掃描道具 QR"
                      className="min-h-[48px] px-3 rounded-xl pv-btn-ghost font-extrabold flex items-center justify-center shrink-0"
                    >
                      <Camera className="w-4 h-4" aria-hidden="true" />
                    </button>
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
              {useItemData && useStatusBadgeUi && isVerifiedOwner && (
                <section aria-label="已失效道具狀態" className={`rounded-2xl ${cardClass} p-4 space-y-3.5 text-xs`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-mono text-[11px] font-bold text-gold-300">{useItemData.id}</span>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-gold-500/15 border border-gold-400/45 font-mono text-[10px] font-extrabold text-gold-200">
                          <UserCheck className="w-3 h-3" aria-hidden="true" />
                          <span>
                            {useItemData.ownerId === UNCLAIMED_OWNER_ID
                              ? '待認領'
                              : `持有人 ${formatPlayerLabel(useItemData.ownerId)}`}
                          </span>
                        </span>
                      </div>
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
                <div className="flex items-center justify-between gap-2">
                  <span>目標對象：</span>
                  <strong className="text-gold-200">
                    {receiptEvent.targetMode === 'player' && receiptEvent.targetCard
                      ? formatPlayerLabel(receiptEvent.targetCard)
                      : '對自己／場地／無特定玩家'}
                  </strong>
                </div>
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

      {/* Camera QR Scanner Modal */}
      <QrScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        title="掃描道具 QR Code"
        subtitle={
          tabMode === 'status'
            ? '對準道具卡上的 QR Code 即可驗證場上狀態'
            : '對準道具卡上的 QR Code 即可載入並使用道具'
        }
        manualPlaceholder="或手動貼上道具序號（例如 TEST-ITEM-01）…"
        onResult={(raw) => {
          setScannerOpen(false);
          const extracted = extractItemIdFromScan(raw);
          if (tabMode === 'use') {
            const fromPublicHint = /[?&]mode=status\b/i.test(raw) || /^PUB[-_]/i.test(extracted);
            void handleUseLookupSubmit(undefined, extracted, { fromPublicHint });
          } else {
            void handleStatusQuerySubmit(undefined, extracted);
          }
        }}
      />
    </div>
  );
};
