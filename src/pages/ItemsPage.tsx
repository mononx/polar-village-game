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
  Send,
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
import { OFFICIAL_CARD_RANGE_LABEL } from '../lib/playerConfig';
import {
  ensureTestingItemsInitializedInCloud,
  evaluatePublicItemAvailability,
  extractItemIdFromScan,
  fetchGameItemOnce,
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
  type ItemEffectTargetMode,
  type PublicItemAvailability,
} from '../lib/itemSystem';
import { ChristmasGarlandDivider } from '../components/ChristmasAtmosphere';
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

  // === 2.2 Independent Physical-Card Claim / Consumption / Live Settlement State ===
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
  const [confirmUseOpen, setConfirmUseOpen] = useState<boolean>(false);
  const [usePreCheckBusy, setUsePreCheckBusy] = useState<boolean>(false);
  const [useBusy, setUseBusy] = useState<boolean>(false);
  const [useActionAlert, setUseActionAlert] = useState<{ ok: boolean; message: string } | null>(null);

  const [useTargetMode, setUseTargetMode] = useState<ItemEffectTargetMode>('player');
  const [useTargetCard, setUseTargetCard] = useState<string>('');
  const [useAnonymousActor, setUseAnonymousActor] = useState<boolean>(false);
  const [useConfirmError, setUseConfirmError] = useState<string>('');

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
  const [receiptClockMs, setReceiptClockMs] = useState<number>(() => Date.now() + serverTimeOffsetMs);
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

  useEffect(() => {
    if (!receiptOpen) return;
    setReceiptClockMs(Date.now() + serverTimeOffsetRef.current);
    const id = window.setInterval(() => {
      setReceiptClockMs(Date.now() + serverTimeOffsetRef.current);
    }, 1000);
    return () => window.clearInterval(id);
  }, [receiptOpen]);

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

  // === 2.2 Identity Binding & Item Load/Claim / Pre-Check / Atomic Use / Ownership Transfer ===
  const handleBindIdentity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (identityBusy) return;
    audioFX.unlock();
    const normSerial = normalizeCardSerial(draftSerial);
    const cleanName = draftName.trim().slice(0, 32);
    if (!isValidCardSerialFormat(normSerial) || !isValidOfficialCardSerial(normSerial)) {
      audioFX.playError();
      setIdentityError(`請輸入有效村民證編號（${OFFICIAL_CARD_RANGE_LABEL}）。`);
      return;
    }
    if (!cleanName) {
      audioFX.playError();
      setIdentityError('請輸入你的姓名／稱呼。');
      return;
    }
    setIdentityError('');
    setIdentityBusy(true);
    if (syncConfigured) {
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
    }
    setIdentityBusy(false);
    const saved: PlayerIdentity = { cardSerial: normSerial, playerName: cleanName };
    savePlayerIdentity(saved);
    setIdentity(saved);
    setEditingIdentity(false);

    // Switching identity immediately clears any prior loaded item details to prevent cross-player leaks
    useLookupSeqRef.current += 1;
    setUseActiveId('');
    setUseInput('');
    setUseItemData(null);
    setUseItemLoaded(false);
    setUseItemError('');
    setPublicCodeHintId('');
    setUseActionAlert(null);
    setConfirmUseOpen(false);
    setUseConfirmError('');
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

    setUseActionAlert(null);
    setUseItemError('');
    setPublicCodeHintId('');
    setConfirmUseOpen(false);
    setUseConfirmError('');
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
      setUseItemData(null);
      setUseActiveId('');
      setUseItemLoaded(false);
      if (
        claimRes.reason === 'not_found' &&
        (options?.fromPublicHint || /^PUB[-_]/i.test(target))
      ) {
        setPublicCodeHintId(target);
        setUseItemError(
          `「${target}」看起來是公開驗證碼（Public Code），請至「2.1 查詢道具狀態」驗證真偽；若要使用或認領，請改輸入私密核銷碼。`,
        );
      } else {
        setUseItemError(claimRes.error);
      }
      if (claimRes.reason === 'identity_required') {
        setEditingIdentity(true);
      }
      return;
    }

    setUseActiveId(claimRes.item.id);
    setUseItemData(claimRes.item);
    setUseItemLoaded(true);
    setUseVerifiedAtMs(Date.now() + serverTimeOffsetRef.current);

    if (
      !isGmMode &&
      (boundItemsSubErrorRef.current ||
        claimRes.justClaimed ||
        !boundItemIds.includes(claimRes.item.id))
    ) {
      boundItemsSubErrorRef.current = false;
      setBoundItemsRefreshTick((n) => n + 1);
    }

    if (claimRes.justClaimed) {
      audioFX.playVictory();
      setUseActionAlert({
        ok: true,
        message: `🎉 首次認領成功！此實體卡已登記為 ${claimRes.item.ownerId}（若交予其他玩家，對方亦可直接憑私碼載入使用）。`,
      });
    } else {
      audioFX.playTick();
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
    useItemData && ((isGmMode && !needsGmCloudLogin) || Boolean(effectivePlayerIdentity)),
  );
  const canConsumeNow = Boolean(
    useItemData &&
      isVerifiedOwner &&
      useEffectiveStatus === 'valid' &&
      useRemaining > 0 &&
      !useBusy &&
      !usePreCheckBusy,
  );

  const handleAttemptUseClick = async () => {
    if (
      needsGmCloudLogin ||
      !useItemData ||
      !isVerifiedOwner ||
      useBusy ||
      usePreCheckBusy ||
      useLockRef.current
    ) {
      return;
    }
    audioFX.unlock();
    setUseActionAlert(null);
    setUseConfirmError('');
    setUsePreCheckBusy(true);
    try {
      const now = Date.now() + serverTimeOffsetRef.current;
      // Pre-use live verification against Firebase
      const latestRes = await fetchGameItemOnce(useItemData.id, now);
      if (!latestRes.ok) {
        audioFX.playError();
        setUseActionAlert({ ok: false, message: latestRes.error });
        return;
      }
      const checkNow = Date.now() + serverTimeOffsetRef.current;
      if (!latestRes.item || evaluatePublicItemAvailability(latestRes.item, checkNow) !== 'valid') {
        setUseItemData(latestRes.item);
        setUseVerifiedAtMs(checkNow);
        audioFX.playError();
        setUseActionAlert({ ok: false, message: '⛔ 此道具已失效！無法使用。' });
        return;
      }
      setUseItemData(latestRes.item);
      setUseVerifiedAtMs(checkNow);
      setUseConfirmError('');
      audioFX.playTick();
      setConfirmUseOpen(true);
    } finally {
      setUsePreCheckBusy(false);
    }
  };

  const handleConfirmUse = async () => {
    if (needsGmCloudLogin || !useItemData || !isVerifiedOwner || useBusy || useLockRef.current) {
      return;
    }

    const normTarget = normalizeCardSerial(useTargetCard);
    if (useTargetMode === 'player') {
      if (!isValidCardSerialFormat(normTarget) || !isValidOfficialCardSerial(normTarget)) {
        audioFX.playError();
        setUseConfirmError(`請輸入有效的目標玩家編號（${OFFICIAL_CARD_RANGE_LABEL}），或切換為「對自己／場地」。`);
        return;
      }
    }

    setUseConfirmError('');
    useLockRef.current = true;
    setConfirmUseOpen(false);
    setUseBusy(true);
    setUseActionAlert(null);

    try {
      const now = Date.now() + serverTimeOffsetRef.current;
      const res = await useGameItemInCloud({
        itemId: useItemData.id,
        actorCard: effectivePlayerIdentity?.cardSerial,
        actorName: isGmMode
          ? cloudRole === 'command'
            ? 'GM 總控'
            : '關主'
          : effectivePlayerIdentity?.playerName,
        isGmStaff: isGmMode && (!syncConfigured || cloudRole !== 'none'),
        targetMode: useTargetMode,
        targetCard: useTargetMode === 'player' ? normTarget : undefined,
        anonymousActor: useAnonymousActor,
        nowMs: now,
      });

      if (!res.ok) {
        audioFX.playError();
        if (res.reason === 'owner_mismatch') {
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
        setUseActionAlert({
          ok: false,
          message:
            res.reason === 'exhausted' || res.reason === 'expired' || res.reason === 'not_found'
              ? '⛔ 此道具已失效（已達使用上限或過期），無法使用。'
              : res.error,
        });
        return;
      }

      setUseItemData(res.item);
      const afterNow = Date.now() + serverTimeOffsetRef.current;
      setUseVerifiedAtMs(afterNow);
      const nextAvailability = evaluatePublicItemAvailability(res.item, afterNow);
      if (!isGmMode && !boundItemIds.includes(res.item.id)) {
        setBoundItemsRefreshTick((n) => n + 1);
      }

      setReceiptEvent(res.effectEvent);
      setActiveReceiptEventId(res.effectEvent.id);
      setLastReceiptEventId(res.effectEvent.id);
      setReceiptError('');
      setReceiptSettleError('');
      setReceiptCopied(false);
      setReceiptClockMs(afterNow);
      setReceiptOpen(true);
      setUseTargetCard('');
      setUseAnonymousActor(false);

      audioFX.playVictory();
      setUseActionAlert({
        ok: true,
        message:
          nextAvailability === 'invalid'
            ? `✅ 道具使用成功！已達使用上限（${res.item.usedCount}/${res.item.maxUses}），此道具已立即失效並鎖定按鈕。`
            : `✅ 道具使用成功（目前 ${res.item.usedCount}/${res.item.maxUses} 次，剩餘 ${res.item.maxUses - res.item.usedCount} 次）。`,
      });
    } finally {
      setUseBusy(false);
      useLockRef.current = false;
    }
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
          ? `${effectivePlayerIdentity?.cardSerial}（目標本人確認）`
          : receiptEvent.targetMode === 'player' && receiptEvent.targetCard
          ? `${receiptEvent.targetCard}（當面確認結算）`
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
                    <span className="font-mono font-extrabold text-gold-200">{identity.cardSerial}</span>
                    <span className="truncate font-bold text-[#e7f1ec]">{identity.playerName}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingIdentity(true)}
                    className="min-h-[36px] px-2.5 py-1 rounded-lg pv-btn-ghost text-[11px] font-bold shrink-0"
                  >
                    更改資料
                  </button>
                </div>
              ) : (
                <form onSubmit={handleBindIdentity} className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-gold-200">
                      {identity ? '更改目前村民證資料' : '綁定村民證以使用或結算道具（必填）'}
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
                      aria-label="村民證編號"
                      value={draftSerial}
                      onChange={(e) => setDraftSerial(e.target.value.toUpperCase())}
                      placeholder="證件編號（如 PV-03）"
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
                  {identityError && <div className="text-[11px] font-bold text-rose-300">{identityError}</div>}
                  <button
                    type="submit"
                    disabled={identityBusy}
                    className="w-full min-h-[40px] rounded-xl pv-btn-brass text-xs font-extrabold"
                  >
                    {identityBusy ? '綁定中…' : '確認綁定'}
                  </button>
                </form>
              )}

              {boundItemIds.length > 0 && (
                <div className="pt-2 border-t border-white/10 space-y-1.5">
                  <div className="text-[11px] font-bold text-gold-300">你曾認領／使用過的道具（點此快速載入）：</div>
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

          {/* Item Selection Form for 2.2 Consumption */}
          <section className={`rounded-2xl ${cardClass} p-4 space-y-3 text-xs`}>
            <form onSubmit={(e) => void handleUseLookupSubmit(e)} className="space-y-2.5">
              <label htmlFor="item-use-query" className="block font-serif font-extrabold text-sm text-gold-200">
                輸入或掃描實體道具卡「私密核銷碼」
              </label>
              <p className="text-[11px] text-[#b4cec2] leading-relaxed">
                首次認領尚未發放（UNCLAIMED）道具時將自動登記；玩家之間請直接以實體卡交易道具，取得實體卡私碼後即可於此載入使用，並即時向目標玩家（面對面／遠端）出示結算畫面。
              </p>
              <div className="flex items-stretch gap-2">
                <input
                  id="item-use-query"
                  type="text"
                  value={useInput}
                  onChange={(e) => setUseInput(normalizeItemId(e.target.value))}
                  placeholder="輸入私密道具序號（例如 TEST-ITEM-01、TEST-ITEM-02）"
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
                  <span>載入</span>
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
                <span>📄 查看剛才的已使用結算畫面</span>
              </button>
            )}
          </section>

          {useActiveId && useItemLoaded && !useItemData && !useItemError && (
            <div className="rounded-2xl bg-crimson-900/80 border border-rose-400/60 p-5 text-center space-y-2 text-xs">
              <XCircle className="w-7 h-7 text-rose-300 mx-auto" aria-hidden="true" />
              <div className="font-bold text-rose-100">⛔ 此道具已失效或不存在（{useActiveId}）</div>
              <p className="text-rose-200/85">無法對未建立或無效的序號進行核銷使用。</p>
            </div>
          )}

          {useItemData && useStatusBadgeUi && isVerifiedOwner && (
            <section aria-label="使用道具操作區" className={`rounded-2xl ${cardClass} p-4 space-y-3.5 text-xs`}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-mono text-[11px] font-bold text-gold-300">{useItemData.id}</span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-gold-500/15 border border-gold-400/45 font-mono text-[10px] font-extrabold text-gold-200">
                      <UserCheck className="w-3 h-3" aria-hidden="true" />
                      <span>
                        {useItemData.ownerId === UNCLAIMED_OWNER_ID
                          ? '待認領'
                          : `最近持卡 ${useItemData.ownerId}`}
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

              <div className={`rounded-xl ${wellClass} p-3 space-y-1 text-[11px] text-[#bfd7cd] font-mono`}>
                <div className="flex items-center justify-between gap-2">
                  <span>最後使用時間 (lastUsedAt)：</span>
                  <strong className="text-white">{formatClockHMS(useItemData.lastUsedAt)}</strong>
                </div>
                {useItemData.lastUsedBy && (
                  <div className="flex items-center justify-between gap-2">
                    <span>最後使用者：</span>
                    <strong className="text-white">{useItemData.lastUsedBy}</strong>
                  </div>
                )}
              </div>

              {!canConsumeNow && !useBusy && !usePreCheckBusy && (
                <div
                  role="alert"
                  className="rounded-xl bg-crimson-900/85 border border-rose-400/65 px-3 py-2 text-xs font-extrabold text-rose-100 flex items-center gap-2"
                >
                  <ShieldAlert className="w-4 h-4 text-rose-300 shrink-0" aria-hidden="true" />
                  <span>
                    {useEffectiveStatus === 'expired'
                      ? '此道具已過期並失效，按鈕已永久鎖定（重整網頁亦無法再使用）。'
                      : '此道具已失效（次數已用盡），按鈕已永久鎖定（重整網頁亦無法再使用）。'}
                  </span>
                </div>
              )}

              <button
                type="button"
                disabled={!canConsumeNow}
                onClick={() => void handleAttemptUseClick()}
                className={`w-full min-h-[52px] px-4 py-3 rounded-xl font-extrabold text-sm flex items-center justify-center gap-2 transition-all ${
                  canConsumeNow
                    ? 'pv-btn-brass active:scale-[0.98]'
                    : 'bg-white/10 border border-white/15 text-[#8ea99d] cursor-not-allowed opacity-60'
                }`}
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  {useBusy
                    ? '雲端交易扣次中…'
                    : usePreCheckBusy
                    ? '驗證道具狀態中…'
                    : canConsumeNow
                    ? `使用道具（剩餘 ${useRemaining} 次）`
                    : useEffectiveStatus === 'expired'
                    ? '❌ 已失效（已過期，無法使用）'
                    : '❌ 已失效（次數已用盡）'}
                </span>
              </button>
            </section>
          )}
        </>
      )}

      {/* Confirmation Modal Before Consuming 1 Use (with Target Selection) */}
      <BottomSheetModal
        open={confirmUseOpen}
        onClose={() => setConfirmUseOpen(false)}
        variant={twistUnlocked ? 'twist' : 'gold'}
        emoji="🎒"
        title="確認使用道具"
        subtitle={useItemData ? `${useItemData.name}（${useItemData.id}）` : undefined}
      >
        {useItemData && (
          <div className="space-y-3.5 text-xs">
            <div className="rounded-xl pv-well border border-amber-400/45 p-3 text-[#f5f3ea] leading-relaxed">
              確認後將透過雲端 Transaction 扣除 <strong className="text-gold-200">1 次使用次數</strong>
              （目前 {useItemData.usedCount}/{useItemData.maxUses} →{' '}
              <strong className="text-emerald-300">
                {useItemData.usedCount + 1}/{useItemData.maxUses}
              </strong>
              ），並立即產生「已使用結算憑證」，無法撤銷。
            </div>

            <div className="space-y-2">
              <div className="text-[11px] font-bold text-gold-300">選擇道具使用對象（支援面對面與遠端結算）：</div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    audioFX.playTick();
                    setUseConfirmError('');
                    setUseTargetMode('player');
                  }}
                  className={`min-h-[42px] px-2.5 py-2 rounded-xl border text-[11px] font-extrabold transition-colors ${
                    useTargetMode === 'player'
                      ? 'pv-btn-brass'
                      : `${wellClass} border-white/15 text-[#cfe3da]`
                  }`}
                >
                  🎯 指定目標玩家
                </button>
                <button
                  type="button"
                  onClick={() => {
                    audioFX.playTick();
                    setUseConfirmError('');
                    setUseTargetMode('self_or_field');
                  }}
                  className={`min-h-[42px] px-2.5 py-2 rounded-xl border text-[11px] font-extrabold transition-colors ${
                    useTargetMode === 'self_or_field'
                      ? 'pv-btn-brass'
                      : `${wellClass} border-white/15 text-[#cfe3da]`
                  }`}
                >
                  ✨ 自用／場地效果
                </button>
              </div>
            </div>

            {useTargetMode === 'player' && (
              <div className={`rounded-xl ${wellClass} border border-gold-500/35 p-3 space-y-2.5`}>
                <div>
                  <label htmlFor="item-use-target" className="block text-[11px] font-bold text-gold-300 mb-1">
                    目標玩家編號（{OFFICIAL_CARD_RANGE_LABEL}）
                  </label>
                  <input
                    id="item-use-target"
                    type="text"
                    value={useTargetCard}
                    onChange={(e) => {
                      setUseConfirmError('');
                      setUseTargetCard(normalizeCardSerial(e.target.value));
                    }}
                    placeholder="例如 PV-05（當面出示或遠端推播通知）"
                    autoComplete="off"
                    spellCheck={false}
                    className="w-full min-h-[44px] px-3 py-1.5 rounded-xl bg-black/45 border border-gold-500/40 font-mono text-xs font-bold text-white focus:outline-none focus:border-gold-300"
                  />
                  <p className="text-[10.5px] text-[#b4cec2] mt-1 leading-snug">
                    按下確定後，除了會在本機顯示實時結算畫面給你當面出示，目標玩家手機亦會即時收到通知並可遠端按「確認結算」。
                  </p>
                </div>

                {!isGmMode && (
                  <label className="flex items-center gap-2 text-[11px] text-[#e6f0ec] cursor-pointer select-none pt-1">
                    <input
                      type="checkbox"
                      checked={useAnonymousActor}
                      onChange={(e) => setUseAnonymousActor(e.target.checked)}
                      className="w-4 h-4 accent-[#dfb860] rounded"
                    />
                    <span>匿名發動（對目標玩家隱藏我的編號與姓名）</span>
                  </label>
                )}
              </div>
            )}

            {useConfirmError && (
              <div
                role="alert"
                className="rounded-xl bg-crimson-900/85 border border-rose-400/60 px-3 py-2 text-xs font-bold text-rose-100"
              >
                {useConfirmError}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setConfirmUseOpen(false)}
                className="min-h-[46px] rounded-xl pv-btn-ghost font-extrabold"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmUse()}
                className="min-h-[46px] rounded-xl pv-btn-brass font-extrabold flex items-center justify-center gap-1.5"
              >
                <Send className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>確定使用道具</span>
              </button>
            </div>
          </div>
        )}
      </BottomSheetModal>

      {/* Live Settlement Receipt Modal (Real-time sync for 2a Face-to-Face & 2b Remote) */}
      <BottomSheetModal
        open={receiptOpen}
        onClose={() => setReceiptOpen(false)}
        variant={twistUnlocked ? 'twist' : 'gold'}
        emoji={receiptEvent?.status === 'settled' ? '✅' : '⚡'}
        title={receiptEvent?.status === 'settled' ? '已完成道具結算' : '已使用道具・即時結算憑證'}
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
            {receiptEvent.status === 'settled' ? (
              <div className="rounded-xl bg-emerald-950/90 border-2 border-emerald-400/80 px-3.5 py-2.5 text-emerald-100 space-y-1 text-center">
                <div className="font-extrabold text-sm">✅ 已完成結算</div>
                <div className="text-[11px] font-mono text-emerald-200">
                  結算時間：{formatClockHMS(receiptEvent.settledAtMs ?? null)}
                  {receiptEvent.settledByLabel ? ` · ${receiptEvent.settledByLabel}` : ''}
                </div>
              </div>
            ) : (
              <div className="rounded-xl bg-amber-950/85 border-2 border-amber-400/75 px-3.5 py-2.5 text-amber-100 space-y-1 text-center">
                <div className="font-extrabold text-sm animate-pulse">⏳ 等待目標玩家確認結算</div>
                <div className="text-[11px] text-amber-200/95 leading-snug">
                  面對面使用時請將此畫面直接出示給目標玩家點擊確認；遠端使用時對方手機亦已即時同步收到通知。
                </div>
              </div>
            )}

            <div className={`rounded-2xl ${wellClass} border border-gold-400/45 p-3.5 space-y-2.5`}>
              <div className="flex items-center justify-between gap-2">
                <span className="px-2.5 py-0.5 rounded-full bg-gold-500/20 border border-gold-400/50 font-mono text-[10.5px] font-extrabold text-gold-200">
                  第 {receiptEvent.usedCountAfter}/{receiptEvent.maxUses} 次使用
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-black/45 border border-white/15 font-mono tabular-nums text-[10px] font-bold text-emerald-200 shrink-0">
                  <Clock className="w-3 h-3" aria-hidden="true" />
                  <span>即時 {formatClockHMS(receiptClockMs)}</span>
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
                      ? receiptEvent.targetCard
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
