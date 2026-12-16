import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRightLeft,
  Backpack,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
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
import {
  ensureTestingItemsInitializedInCloud,
  evaluatePublicItemAvailability,
  extractItemIdFromScan,
  fetchGameItemOnce,
  fetchPublicItemAvailabilityOnce,
  isValidItemId,
  loadOrClaimSecretItemInCloud,
  normalizeItemId,
  resolveEffectiveItemStatus,
  subscribeGameItem,
  subscribePlayerBoundItems,
  subscribePublicItemAvailability,
  transferGameItemOwnershipInCloud,
  UNCLAIMED_OWNER_ID,
  useGameItemInCloud,
  type GameItemRecord,
  type PublicItemAvailability,
} from '../lib/itemSystem';
import { ChristmasGarlandDivider } from '../components/ChristmasAtmosphere';
import { QrScannerModal } from '../components/QrScannerModal';
import { BottomSheetModal } from '../components/ui/BottomSheetModal';
import { GmItemManagerPanel } from '../components/gm/GmItemManagerPanel';

export interface ItemsPageProps {
  initialMode?: 'status' | 'use';
  initialItemId?: string;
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
    initialMode === 'use' ? 'use' : 'status',
  );
  const [cloudRole, setCloudRole] = useState<StaffCloudRole>('none');
  const needsGmCloudLogin = isGmMode && syncConfigured && cloudRole === 'none';

  // === 2.1 Public Binary Status Check State (strictly isolated; reads ONLY publicStatus) ===
  const [statusInput, setStatusInput] = useState<string>(() =>
    initialMode !== 'use' ? parsedInitialId : '',
  );
  const [statusActiveId, setStatusActiveId] = useState<string>(() =>
    initialMode !== 'use' && parsedInitialId && isValidItemId(parsedInitialId) ? parsedInitialId : '',
  );
  const [statusAvailability, setStatusAvailability] = useState<PublicItemAvailability | null>(null);
  const [statusLoaded, setStatusLoaded] = useState<boolean>(false);
  const [statusError, setStatusError] = useState<string>('');
  const [statusVerifiedAtMs, setStatusVerifiedAtMs] = useState<number>(() => Date.now());

  // === 2.2 Independent Item Claim / Consumption / Transfer State (strictly owner-locked) ===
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

  const [transferOpen, setTransferOpen] = useState<boolean>(false);
  const [transferTarget, setTransferTarget] = useState<string>('');
  const [confirmTransferTarget, setConfirmTransferTarget] = useState<string | null>(null);
  const [transferBusy, setTransferBusy] = useState<boolean>(false);
  const [transferError, setTransferError] = useState<string>('');

  const [boundItemsRefreshTick, setBoundItemsRefreshTick] = useState<number>(0);
  const [publicCodeHintId, setPublicCodeHintId] = useState<string>('');
  const [scannerOpen, setScannerOpen] = useState<boolean>(false);

  const serverTimeOffsetRef = useRef(serverTimeOffsetMs);
  serverTimeOffsetRef.current = serverTimeOffsetMs;
  const useLockRef = useRef<boolean>(false);
  const transferLockRef = useRef<boolean>(false);
  const justTransferredRef = useRef<boolean>(false);
  const autoLoadedUsePinRef = useRef<string>('');
  const statusLookupSeqRef = useRef<number>(0);
  const useLookupSeqRef = useRef<number>(0);
  const boundItemsSubErrorRef = useRef<boolean>(false);

  const effectivePlayerIdentity = isGmMode ? null : identity;

  useEffect(() => {
    setTabMode((prev) => {
      if (isGmMode && prev === 'manage') return prev;
      return initialMode === 'use' ? 'use' : 'status';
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
      const modeParam = params.get('mode') === 'use' ? 'use' : 'status';
      setTabMode((prev) => (isGmMode && prev === 'manage' && !params.get('mode') ? prev : modeParam));
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [isGmMode]);

  useEffect(() => {
    if (!parsedInitialId) return;
    if (initialMode === 'use') {
      setUseInput(parsedInitialId);
    } else {
      setStatusInput(parsedInitialId);
      if (isValidItemId(parsedInitialId)) {
        setStatusActiveId(parsedInitialId);
      }
    }
  }, [initialMode, parsedInitialId]);

  useEffect(() => {
    if (tabMode === 'manage') return;
    if (tabMode === 'use' && parsedInitialId && autoLoadedUsePinRef.current !== parsedInitialId) {
      return;
    }
    syncItemsUrlHash({
      mode: tabMode,
      itemId: tabMode === 'status' ? statusActiveId : undefined,
      isGmMode,
    });
  }, [tabMode, useActiveId, statusActiveId, isGmMode, parsedInitialId]);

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

  // 2.2 Live Subscription (active only AFTER ownership claim/verification passes)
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
          if (justTransferredRef.current) return;
          setUseItemData(next);
          setUseItemLoaded(true);
          setUseVerifiedAtMs(Date.now() + serverTimeOffsetRef.current);
        },
        onAccessRevoked: () => {
          if (justTransferredRef.current) return;
          setUseActiveId('');
          setUseItemData(null);
          setUseItemLoaded(false);
          setConfirmUseOpen(false);
          setTransferOpen(false);
          setConfirmTransferTarget(null);
          setUseItemError('您並非此道具的持有者，無權查看或使用');
        },
        onError: (err) => {
          if (justTransferredRef.current) return;
          setUseItemError(err);
          setUseItemLoaded(true);
        },
      },
      effectivePlayerIdentity?.cardSerial,
      () => Date.now() + serverTimeOffsetRef.current,
    );
  }, [useActiveId, effectivePlayerIdentity?.cardSerial]);

  useEffect(() => {
    if (!useItemData) return;
    const id = window.setInterval(() => {
      setUseVerifiedAtMs(Date.now() + serverTimeOffsetRef.current);
    }, 1000);
    return () => window.clearInterval(id);
  }, [useItemData]);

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
      setIdentityError('請輸入有效村民證編號（PV-01 至 PV-30）。');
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
    justTransferredRef.current = false;
    setUseActiveId('');
    setUseInput('');
    setUseItemData(null);
    setUseItemLoaded(false);
    setUseItemError('');
    setPublicCodeHintId('');
    setUseActionAlert(null);
    setConfirmUseOpen(false);
    setTransferOpen(false);
    setTransferTarget('');
    setConfirmTransferTarget(null);
    setTransferError('');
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

    justTransferredRef.current = false;
    setUseActionAlert(null);
    setUseItemError('');
    setPublicCodeHintId('');
    setConfirmUseOpen(false);
    setTransferOpen(false);
    setTransferTarget('');
    setConfirmTransferTarget(null);
    setTransferError('');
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
        message: `🎉 首次認領成功！此道具已自動綁定為您（${claimRes.item.ownerId}）持有。`,
      });
    } else {
      audioFX.playTick();
    }
  };

  // Cold URL persistence (#/items?mode=use&id=<secretPin>) via strict owner verification, then strip PIN from hash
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
          useItemData.ownerId !== UNCLAIMED_OWNER_ID &&
          useItemData.ownerId === effectivePlayerIdentity.cardSerial)),
  );
  const canConsumeNow = Boolean(
    useItemData &&
      isVerifiedOwner &&
      useEffectiveStatus === 'valid' &&
      useRemaining > 0 &&
      !useBusy &&
      !usePreCheckBusy &&
      !transferBusy,
  );
  const canTransferNow = Boolean(
    useItemData &&
      !isGmMode &&
      effectivePlayerIdentity &&
      useItemData.ownerId === effectivePlayerIdentity.cardSerial &&
      useEffectiveStatus === 'valid' &&
      useRemaining > 0 &&
      !useBusy &&
      !transferBusy,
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
    setUsePreCheckBusy(true);
    try {
      const now = Date.now() + serverTimeOffsetRef.current;
      // Pre-use live verification against Firebase
      const latestRes = await fetchGameItemOnce(useItemData.id, now);
      if (!latestRes.ok) {
        audioFX.playError();
        if (latestRes.error.includes('持有者')) {
          setUseActiveId('');
          setUseItemData(null);
          setUseItemLoaded(false);
          setUseItemError('您並非此道具的持有者，無權查看或使用');
        } else {
          setUseActionAlert({ ok: false, message: latestRes.error });
        }
        return;
      }
      if (
        !isGmMode &&
        (!latestRes.item ||
          !effectivePlayerIdentity ||
          latestRes.item.ownerId !== effectivePlayerIdentity.cardSerial)
      ) {
        audioFX.playError();
        setUseActiveId('');
        setUseItemData(null);
        setUseItemLoaded(false);
        setUseItemError('您並非此道具的持有者，無權查看或使用');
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

  const handleRequestTransfer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!useItemData || !effectivePlayerIdentity || transferBusy || transferLockRef.current) return;
    audioFX.unlock();
    const normTo = normalizeCardSerial(transferTarget);
    if (!isValidCardSerialFormat(normTo) || !isValidOfficialCardSerial(normTo)) {
      audioFX.playError();
      setTransferError('請輸入有效的接收方玩家編號（PV-01 至 PV-30）。');
      return;
    }
    if (normTo === effectivePlayerIdentity.cardSerial) {
      audioFX.playError();
      setTransferError('接收方不可為目前持有者本人，請輸入其他玩家編號。');
      return;
    }
    setTransferError('');
    audioFX.playTick();
    setConfirmTransferTarget(normTo);
  };

  const executeConfirmedTransfer = async (targetCard: string) => {
    if (!useItemData || !effectivePlayerIdentity || transferBusy || transferLockRef.current) return;
    audioFX.unlock();
    transferLockRef.current = true;
    setConfirmTransferTarget(null);
    setTransferBusy(true);
    setTransferError('');
    setUseActionAlert(null);

    try {
      const res = await transferGameItemOwnershipInCloud({
        secretPin: useItemData.id,
        fromCard: effectivePlayerIdentity.cardSerial,
        toCard: targetCard,
        fromName: effectivePlayerIdentity.playerName,
        nowMs: Date.now() + serverTimeOffsetRef.current,
      });

      if (!res.ok) {
        audioFX.playError();
        if (res.reason === 'not_owner') {
          setUseActiveId('');
          setUseItemData(null);
          setUseItemLoaded(false);
          setTransferOpen(false);
          setUseItemError(res.error);
        } else {
          setTransferError(res.error);
        }
        return;
      }

      // Immediately close item details & revoke access for previous owner
      useLookupSeqRef.current += 1;
      justTransferredRef.current = true;
      setUseActiveId('');
      setUseInput('');
      setUseItemData(null);
      setUseItemLoaded(false);
      setUseItemError('');
      setPublicCodeHintId('');
      setConfirmUseOpen(false);
      setTransferOpen(false);
      setTransferTarget('');
      setConfirmTransferTarget(null);
      setTransferError('');
      audioFX.playVictory();
      setUseActionAlert({
        ok: true,
        message: `✅ 已成功將道具轉讓給 ${res.toCard}（未消耗使用次數）。您已喪失此道具的查看與使用權限，${res.toCard} 現可使用同一組私密序號載入。`,
      });
    } finally {
      setTransferBusy(false);
      transferLockRef.current = false;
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
        /* ==================== 2.2 使用道具（嚴格持有者驗證＋一鍵過戶＋防連點） ==================== */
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
                      {identity ? '更改目前村民證資料' : '綁定村民證以驗證持有權（必填）'}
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
                  <div className="text-[11px] font-bold text-gold-300">你名下已登記的道具（點此選擇使用或過戶）：</div>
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
                輸入或選擇要使用的私密道具序號
              </label>
              <p className="text-[11px] text-[#b4cec2] leading-relaxed">
                首次認領尚未發放（UNCLAIMED）道具時將自動綁定為你持有；已有持有者之道具僅限持有者本人查看、使用或轉讓。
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
                      <span>持有者：{useItemData.ownerId}</span>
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

              {!canConsumeNow && !useBusy && !usePreCheckBusy && !transferBusy && (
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

              {canTransferNow && (
                <div className={`rounded-xl ${wellClass} border border-gold-500/35 overflow-hidden`}>
                  <button
                    type="button"
                    aria-expanded={transferOpen}
                    onClick={() => {
                      audioFX.playTick();
                      setTransferError('');
                      setTransferOpen((v) => !v);
                    }}
                    className="w-full min-h-[46px] px-3.5 py-2 flex items-center justify-between gap-2 text-xs font-extrabold text-gold-200 hover:text-white"
                  >
                    <span className="flex items-center gap-2">
                      <ArrowRightLeft className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
                      <span>🤝 轉讓道具給其他玩家</span>
                    </span>
                    {transferOpen ? (
                      <ChevronUp className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
                    )}
                  </button>

                  {transferOpen && (
                    <form
                      onSubmit={handleRequestTransfer}
                      className="px-3.5 pb-3.5 pt-2 border-t border-white/10 space-y-2.5"
                    >
                      <label htmlFor="item-transfer-target" className="block text-[11px] font-bold text-gold-300">
                        接收方玩家編號（PV-01 至 PV-30）
                      </label>
                      <p className="text-[11px] text-[#b4cec2] leading-relaxed">
                        轉讓不會消耗使用次數。確認轉讓後，您將立即喪失此道具的查看與使用權限，新持有者可用同一組私密序號載入使用。
                      </p>
                      <div className="flex items-stretch gap-2">
                        <input
                          id="item-transfer-target"
                          type="text"
                          value={transferTarget}
                          onChange={(e) => {
                            setTransferError('');
                            setTransferTarget(normalizeCardSerial(e.target.value));
                          }}
                          placeholder="輸入接收方玩家編號（例如 PV-05）"
                          autoComplete="off"
                          spellCheck={false}
                          className="flex-1 min-w-0 min-h-[44px] px-3 py-1.5 rounded-xl bg-black/45 border border-gold-500/40 font-mono text-xs font-bold text-white focus:outline-none focus:border-gold-300"
                        />
                        <button
                          type="submit"
                          disabled={transferBusy || !transferTarget.trim()}
                          className="min-h-[44px] px-4 rounded-xl pv-btn-brass text-xs font-extrabold shrink-0 disabled:opacity-45"
                        >
                          {transferBusy ? '轉讓中…' : '確認轉讓'}
                        </button>
                      </div>
                      {transferError && (
                        <div
                          role="alert"
                          className="rounded-lg bg-crimson-900/85 border border-rose-400/60 px-2.5 py-1.5 text-[11px] font-bold text-rose-100"
                        >
                          {transferError}
                        </div>
                      )}
                    </form>
                  )}
                </div>
              )}
            </section>
          )}
        </>
      )}

      {/* Confirmation Modal Before Consuming 1 Use */}
      <BottomSheetModal
        open={confirmUseOpen}
        onClose={() => setConfirmUseOpen(false)}
        variant={twistUnlocked ? 'twist' : 'gold'}
        emoji="🎒"
        title="確認使用道具"
        subtitle={useItemData ? `${useItemData.name}（${useItemData.id}）` : undefined}
      >
        {useItemData && (
          <div className="space-y-4 text-xs">
            <div className="rounded-xl pv-well border border-amber-400/45 p-3.5 text-[#f5f3ea] leading-relaxed">
              確認後將透過雲端 Transaction 扣除 <strong className="text-gold-200">1 次使用次數</strong>
              （目前 {useItemData.usedCount}/{useItemData.maxUses} →{' '}
              <strong className="text-emerald-300">
                {useItemData.usedCount + 1}/{useItemData.maxUses}
              </strong>
              ），並更新最後使用時間，無法撤銷。
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                autoFocus
                onClick={() => setConfirmUseOpen(false)}
                className="min-h-[46px] rounded-xl pv-btn-ghost font-extrabold"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmUse()}
                className="min-h-[46px] rounded-xl pv-btn-brass font-extrabold"
              >
                確定使用道具
              </button>
            </div>
          </div>
        )}
      </BottomSheetModal>

      {/* Confirmation Modal Before Transferring Item Ownership */}
      <BottomSheetModal
        open={Boolean(confirmTransferTarget && useItemData && effectivePlayerIdentity)}
        onClose={() => setConfirmTransferTarget(null)}
        variant={twistUnlocked ? 'twist' : 'gold'}
        emoji="🤝"
        title="確認轉讓道具持有權"
        subtitle={useItemData ? `${useItemData.name}（${useItemData.id}）` : undefined}
      >
        {confirmTransferTarget && useItemData && effectivePlayerIdentity && (
          <div className="space-y-4 text-xs">
            <div className="rounded-xl pv-well border border-amber-400/45 p-3.5 text-[#f5f3ea] leading-relaxed space-y-1.5">
              <div>
                即將把此道具持有權從{' '}
                <strong className="font-mono text-gold-200">{effectivePlayerIdentity.cardSerial}</strong> 過戶給{' '}
                <strong className="font-mono text-emerald-300">{confirmTransferTarget}</strong>。
              </div>
              <div className="text-[11px] text-amber-200/95">
                轉讓不會消耗使用次數。確認後，您將立即喪失此道具的查看與使用權限，新持有者可用同一組私密核銷碼載入使用，無法自行撤回。
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                autoFocus
                onClick={() => setConfirmTransferTarget(null)}
                className="min-h-[46px] rounded-xl pv-btn-ghost font-extrabold"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => void executeConfirmedTransfer(confirmTransferTarget)}
                className="min-h-[46px] rounded-xl pv-btn-brass font-extrabold"
              >
                確定轉讓過戶
              </button>
            </div>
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
