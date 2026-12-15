import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Backpack,
  Camera,
  CheckCircle2,
  Clock,
  IdCard,
  Search,
  Shield,
  ShieldAlert,
  Sparkles,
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
  savePlayerIdentity,
  type PlayerIdentity,
} from '../lib/playerIdentity';
import {
  ensureTestingItemsInitializedInCloud,
  extractItemIdFromScan,
  fetchGameItemOnce,
  isValidItemId,
  normalizeItemId,
  resolveEffectiveItemStatus,
  subscribeGameItem,
  subscribePlayerBoundItems,
  useGameItemInCloud,
  type GameItemRecord,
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
  onBack: () => void;
  onGoToGmLogin?: () => void;
}

function formatClockHMS(ms: number | null): string {
  if (!ms || !Number.isFinite(ms)) return '尚未使用';
  return new Date(ms).toTimeString().slice(0, 8);
}

export const ItemsPage: React.FC<ItemsPageProps> = ({
  initialMode = 'status',
  initialItemId = '',
  isGmMode,
  twistUnlocked,
  serverTimeOffsetMs = 0,
  liveStatus = 'unconfigured',
  onBack,
  onGoToGmLogin,
}) => {
  const syncConfigured = useMemo(() => isLiveSyncConfigured(), []);
  const firebaseCfg = useMemo(() => getFirebaseConfig(), []);
  const initialIdentity = useMemo(() => loadPlayerIdentity(), []);

  const [tabMode, setTabMode] = useState<'status' | 'use' | 'manage'>(() =>
    initialMode === 'use' ? 'use' : 'status',
  );
  const [cloudRole, setCloudRole] = useState<StaffCloudRole>('none');

  const [identity, setIdentity] = useState<PlayerIdentity | null>(initialIdentity);
  const [editingIdentity, setEditingIdentity] = useState<boolean>(false);
  const [draftSerial, setDraftSerial] = useState<string>(initialIdentity?.cardSerial ?? '');
  const [draftName, setDraftName] = useState<string>(initialIdentity?.playerName ?? '');
  const [identityError, setIdentityError] = useState<string>('');
  const [identityBusy, setIdentityBusy] = useState<boolean>(false);

  const [boundItemIds, setBoundItemIds] = useState<string[]>([]);
  const [itemIdInput, setItemIdInput] = useState<string>(() =>
    initialItemId ? extractItemIdFromScan(initialItemId) : '',
  );
  const [activeItemId, setActiveItemId] = useState<string>(() =>
    initialItemId && isValidItemId(extractItemIdFromScan(initialItemId))
      ? extractItemIdFromScan(initialItemId)
      : '',
  );
  const [itemData, setItemData] = useState<GameItemRecord | null>(null);
  const [itemLoaded, setItemLoaded] = useState<boolean>(false);
  const [itemError, setItemError] = useState<string>('');
  const [scannerOpen, setScannerOpen] = useState<boolean>(false);
  const [liveVerifiedAtMs, setLiveVerifiedAtMs] = useState<number>(() => Date.now());

  const [confirmUseOpen, setConfirmUseOpen] = useState<boolean>(false);
  const [useBusy, setUseBusy] = useState<boolean>(false);
  const [actionAlert, setActionAlert] = useState<{ ok: boolean; message: string } | null>(null);

  const serverTimeOffsetRef = useRef(serverTimeOffsetMs);
  serverTimeOffsetRef.current = serverTimeOffsetMs;

  useEffect(() => {
    setTabMode((prev) => {
      if (isGmMode && prev === 'manage') return prev;
      return initialMode === 'use' ? 'use' : 'status';
    });
  }, [initialMode, isGmMode]);

  useEffect(() => {
    if (!initialItemId) return;
    const norm = extractItemIdFromScan(initialItemId);
    if (norm) {
      setItemIdInput(norm);
      if (isValidItemId(norm)) {
        setActiveItemId(norm);
      }
    }
  }, [initialItemId]);

  useEffect(() => {
    void ensureTestingItemsInitializedInCloud(Date.now() + serverTimeOffsetRef.current);
  }, []);

  useEffect(() => {
    if (!isGmMode || !syncConfigured) {
      setCloudRole('none');
      return;
    }
    return subscribeStaffCloudAuth((user) => {
      setCloudRole(getStaffCloudRole(user, firebaseCfg.defaultStaffEmail));
    });
  }, [isGmMode, syncConfigured, firebaseCfg.defaultStaffEmail]);

  useEffect(() => {
    if (!identity) {
      setBoundItemIds([]);
      return;
    }
    return subscribePlayerBoundItems(identity.cardSerial, {
      onIds: (ids) => {
        setBoundItemIds(ids);
        if (!activeItemId && ids.length > 0) {
          setItemIdInput(ids[0]);
          setActiveItemId(ids[0]);
        }
      },
      onError: () => {
        // non-fatal
      },
    });
  }, [identity, activeItemId]);

  useEffect(() => {
    if (!activeItemId) {
      setItemData(null);
      setItemLoaded(false);
      return;
    }
    setItemLoaded(false);
    setItemError('');
    return subscribeGameItem(activeItemId, {
      onItem: (next) => {
        setItemData(next);
        setItemLoaded(true);
        setLiveVerifiedAtMs(Date.now() + serverTimeOffsetRef.current);
      },
      onError: (err) => {
        setItemError(err);
        setItemLoaded(true);
      },
    });
  }, [activeItemId]);

  // Keep live anti-screenshot verification clock ticking every 1s while viewing an item
  useEffect(() => {
    if (!itemData) return;
    const id = window.setInterval(() => {
      setLiveVerifiedAtMs(Date.now() + serverTimeOffsetRef.current);
    }, 1000);
    return () => window.clearInterval(id);
  }, [itemData]);

  const cardClass = twistUnlocked ? 'pv-twist-card' : 'pv-gold-card';
  const wellClass = twistUnlocked ? 'pv-twist-well' : 'pv-well';

  const handleBindIdentity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (identityBusy) return;
    audioFX.unlock();
    const normSerial = normalizeCardSerial(draftSerial);
    const cleanName = draftName.trim().slice(0, 32);
    if (!isValidCardSerialFormat(normSerial) || !isValidOfficialCardSerial(normSerial)) {
      audioFX.playError();
      setIdentityError('請輸入有效村民證編號。');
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
    audioFX.playTick();
  };

  const handleQuerySubmit = async (e?: React.FormEvent, explicitId?: string) => {
    e?.preventDefault();
    audioFX.unlock();
    const target = normalizeItemId(explicitId ?? extractItemIdFromScan(itemIdInput));
    setActionAlert(null);
    if (!isValidItemId(target)) {
      audioFX.playError();
      setItemError('請輸入有效的道具序號（例如 TEST-ITEM-01）');
      return;
    }
    setItemError('');
    setItemIdInput(target);
    if (target === 'TEST-ITEM-01' || target === 'TEST-ITEM-02') {
      await ensureTestingItemsInitializedInCloud(Date.now() + serverTimeOffsetRef.current);
    }
    setActiveItemId(target);
    const immediate = await fetchGameItemOnce(target);
    if (!immediate.ok) {
      setItemError(immediate.error);
    } else {
      setItemData(immediate.item);
      setItemLoaded(true);
      setLiveVerifiedAtMs(Date.now() + serverTimeOffsetRef.current);
      audioFX.playTick();
    }
  };

  const effectiveStatus = itemData
    ? resolveEffectiveItemStatus(itemData, Date.now() + serverTimeOffsetRef.current)
    : null;
  const remainingUses = itemData ? Math.max(0, itemData.maxUses - itemData.usedCount) : 0;
  const canConsumeNow = Boolean(itemData && effectiveStatus === 'valid' && remainingUses > 0 && !useBusy);

  const handleAttemptUseClick = async () => {
    if (!itemData || useBusy) return;
    audioFX.unlock();
    setActionAlert(null);
    // Pre-use live verification check against Firebase
    const latestRes = await fetchGameItemOnce(itemData.id);
    if (!latestRes.ok) {
      audioFX.playError();
      setActionAlert({ ok: false, message: latestRes.error });
      return;
    }
    if (!latestRes.item) {
      audioFX.playError();
      setItemData(null);
      setActionAlert({ ok: false, message: '此道具已不存在或已被移除。' });
      return;
    }
    setItemData(latestRes.item);
    const latestEff = resolveEffectiveItemStatus(
      latestRes.item,
      Date.now() + serverTimeOffsetRef.current,
    );
    if (latestEff !== 'valid' || latestRes.item.usedCount >= latestRes.item.maxUses) {
      audioFX.playError();
      setActionAlert({ ok: false, message: '⛔ 此道具已失效或次數已用盡，無法再次使用！' });
      return;
    }
    audioFX.playTick();
    setConfirmUseOpen(true);
  };

  const handleConfirmUse = async () => {
    if (!itemData || useBusy) return;
    setConfirmUseOpen(false);
    setUseBusy(true);
    setActionAlert(null);

    const res = await useGameItemInCloud({
      itemId: itemData.id,
      actorCard: identity?.cardSerial,
      actorName: identity?.playerName || (isGmMode ? 'GM 總控' : undefined),
      isGmStaff: isGmMode && cloudRole !== 'none',
      nowMs: Date.now() + serverTimeOffsetRef.current,
    });
    setUseBusy(false);

    if (!res.ok) {
      audioFX.playError();
      if (res.latestItem) {
        setItemData(res.latestItem);
      }
      setActionAlert({ ok: false, message: res.error });
      return;
    }

    setItemData(res.item);
    const nextEff = resolveEffectiveItemStatus(res.item, Date.now() + serverTimeOffsetRef.current);
    audioFX.playVictory();
    setActionAlert({
      ok: true,
      message:
        nextEff === 'exhausted'
          ? `✅ 已成功使用「${res.item.name}」！目前使用 ${res.item.usedCount}/${res.item.maxUses} 次，此道具已用盡並立即鎖定為已失效。`
          : `✅ 已成功使用「${res.item.name}」（目前 ${res.item.usedCount}/${res.item.maxUses} 次，剩餘 ${res.item.maxUses - res.item.usedCount} 次）。`,
    });
  };

  const statusBadgeUi = (() => {
    if (!itemData || !effectiveStatus) return null;
    if (effectiveStatus === 'valid') {
      return {
        label: `✅ 可使用（已使用 ${itemData.usedCount}/${itemData.maxUses} 次）`,
        boxClass: 'bg-emerald-950/90 border-emerald-400/75 text-emerald-100',
        barClass: 'from-emerald-400 to-teal-300',
      };
    }
    if (effectiveStatus === 'expired') {
      return {
        label: `⌛ 已過期（已使用 ${itemData.usedCount}/${itemData.maxUses} 次）`,
        boxClass: 'bg-crimson-900/90 border-rose-400/75 text-rose-100',
        barClass: 'from-rose-500 to-amber-500',
      };
    }
    return {
      label: `⛔ 已失效（已使用 ${itemData.usedCount}/${itemData.maxUses} 次）`,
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
          道具狀態與使用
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
          <span>{!syncConfigured ? '本機模式' : '即時驗證'}</span>
        </span>
      </header>

      {/* Hero + Mode Switcher */}
      <section className={`rounded-2xl ${cardClass} pv-hero-plaque p-4 space-y-3 text-center`}>
        <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-black/35 border border-gold-500/30 text-[10px] font-mono font-bold tracking-[0.16em] text-gold-300">
          <Backpack className="w-3 h-3" aria-hidden="true" />
          <span>即時雲端驗證・次數核銷系統</span>
        </div>
        <h2 className="font-serif text-xl font-extrabold text-gold-200">獨立道具驗證台</h2>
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
      ) : (
        <>
          {/* Optional Player Card Identity Strip */}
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
                      {identity ? '更改目前村民證資料' : '綁定村民證（可一鍵查看自己持有之專屬道具）'}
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
                      value={draftSerial}
                      onChange={(e) => setDraftSerial(e.target.value.toUpperCase())}
                      placeholder="證件編號（如 PV-03）"
                      className={`min-h-[42px] px-3 py-1.5 rounded-xl ${wellClass} border border-gold-500/35 font-mono text-xs font-bold text-white`}
                    />
                    <input
                      type="text"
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
                  <div className="text-[11px] font-bold text-gold-300">你名下已登記的道具（點此即時載入）：</div>
                  <div className="flex flex-wrap gap-1.5">
                    {boundItemIds.map((id) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => void handleQuerySubmit(undefined, id)}
                        className={`min-h-[34px] px-2.5 py-1 rounded-lg border font-mono text-[11px] font-extrabold ${
                          activeItemId === id ? 'pv-btn-brass' : `${wellClass} border-gold-500/35 text-gold-200`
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

          {/* Item Serial Query Input */}
          <section className={`rounded-2xl ${cardClass} p-4 space-y-3 text-xs`}>
            <form onSubmit={(e) => void handleQuerySubmit(e)} className="space-y-2.5">
              <label htmlFor="item-id-query" className="block font-serif font-extrabold text-sm text-gold-200">
                輸入道具序號或掃描 QR Code
              </label>
              <div className="flex items-stretch gap-2">
                <input
                  id="item-id-query"
                  type="text"
                  value={itemIdInput}
                  onChange={(e) => setItemIdInput(normalizeItemId(e.target.value))}
                  placeholder="輸入道具序號（例如 TEST-ITEM-01、TEST-ITEM-02）"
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
                  <span>查詢</span>
                </button>
              </div>
            </form>

            {/* Quick-fill testing items */}
            <div className="space-y-1.5 pt-0.5">
              <div className="text-[11px] font-bold text-[#9cb8ab]">快速帶入測試道具：</div>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { id: 'TEST-ITEM-01', label: '🧪 TEST-ITEM-01（多次 5 次）' },
                  { id: 'TEST-ITEM-02', label: '🧪 TEST-ITEM-02（單次 1 次）' },
                ].map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => void handleQuerySubmit(undefined, preset.id)}
                    className={`min-h-[36px] px-2.5 py-1 rounded-lg border font-mono text-[11px] font-extrabold ${
                      activeItemId === preset.id ? 'pv-btn-brass' : `${wellClass} border-gold-500/35 text-gold-200`
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            {itemError && (
              <div
                role="alert"
                className="rounded-xl bg-crimson-900/80 border border-rose-400/55 px-3 py-2 text-xs font-bold text-rose-100"
              >
                {itemError}
              </div>
            )}

            {actionAlert && (
              <div
                role="status"
                className={`rounded-xl px-3.5 py-2.5 border text-xs font-extrabold ${
                  actionAlert.ok
                    ? 'bg-emerald-950/90 border-emerald-400/65 text-emerald-100'
                    : 'bg-crimson-900/90 border-rose-400/70 text-rose-100'
                }`}
              >
                {actionAlert.message}
              </div>
            )}
          </section>

          {/* Live Verified Item Detail Card */}
          {activeItemId && itemLoaded && !itemData && !itemError && (
            <div className={`rounded-2xl ${wellClass} p-5 text-center space-y-1.5 text-xs`}>
              <XCircle className="w-7 h-7 text-rose-300 mx-auto" aria-hidden="true" />
              <div className="font-bold text-rose-100">查無道具序號「{activeItemId}」</div>
              <p className="text-[#a5c1b5]">請確認序號拼寫正確，或請工作人員確認是否已在雲端道具庫建檔。</p>
            </div>
          )}

          {itemData && statusBadgeUi && (
            <section aria-label="道具即時狀態詳情" className={`rounded-2xl ${cardClass} p-4 space-y-3.5 text-xs`}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 space-y-1">
                  <div className="font-mono text-[11px] font-bold text-gold-300">{itemData.id}</div>
                  <h3 className="font-serif text-lg font-extrabold text-gold-200 leading-snug">
                    {itemData.name}
                  </h3>
                </div>
                <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-black/40 border border-white/15 font-mono tabular-nums text-[10px] font-bold text-emerald-200 shrink-0">
                  <Clock className="w-3 h-3" aria-hidden="true" />
                  <span>即時 {formatClockHMS(liveVerifiedAtMs)}</span>
                </span>
              </div>

              {itemData.description && (
                <p className={`rounded-xl ${wellClass} p-3 text-xs text-[#e8f0ec] leading-relaxed`}>
                  {itemData.description}
                </p>
              )}

              {/* Prominent Anti-Screenshot Status Badge */}
              <div className={`rounded-xl border-2 px-3.5 py-2.5 font-extrabold text-sm text-center ${statusBadgeUi.boxClass}`}>
                {statusBadgeUi.label}
              </div>

              {/* Usage Meter */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between font-mono tabular-nums text-[11px] text-[#cfe3da]">
                  <span>已消耗次數：{itemData.usedCount} / {itemData.maxUses}</span>
                  <span>剩餘：{remainingUses} 次</span>
                </div>
                <div className={`h-2.5 w-full rounded-full ${wellClass} overflow-hidden p-[2px]`}>
                  <div
                    className={`h-full rounded-full bg-gradient-to-r ${statusBadgeUi.barClass} transition-all duration-200`}
                    style={{
                      width: `${Math.min(100, Math.round((itemData.usedCount / Math.max(1, itemData.maxUses)) * 100))}%`,
                    }}
                  />
                </div>
              </div>

              {/* Ownership & Last Used Metadata */}
              <div className={`rounded-xl ${wellClass} p-3 space-y-1 text-[11px] text-[#bfd7cd] font-mono`}>
                <div className="flex items-center justify-between gap-2">
                  <span>持有人識別 (ownerId)：</span>
                  <strong className="text-gold-200">{itemData.ownerId || '不限個人（現場公開序號）'}</strong>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span>最後使用時間 (lastUsedAt)：</span>
                  <strong className="text-white">{formatClockHMS(itemData.lastUsedAt)}</strong>
                </div>
                {itemData.lastUsedBy && (
                  <div className="flex items-center justify-between gap-2">
                    <span>最後使用者：</span>
                    <strong className="text-white">{itemData.lastUsedBy}</strong>
                  </div>
                )}
              </div>

              {/* Mode Actions */}
              {tabMode === 'status' ? (
                <button
                  type="button"
                  disabled={!canConsumeNow}
                  onClick={() => {
                    audioFX.playTick();
                    setTabMode('use');
                  }}
                  className="w-full min-h-[48px] px-4 py-2.5 rounded-xl pv-btn-brass font-extrabold text-sm flex items-center justify-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>
                    {canConsumeNow ? `前往 2.2 使用此道具（餘 ${remainingUses} 次）` : '此道具已失效或次數用盡'}
                  </span>
                </button>
              ) : (
                <div className="space-y-2.5">
                  {!canConsumeNow && (
                    <div
                      role="alert"
                      className="rounded-xl bg-crimson-900/85 border border-rose-400/65 px-3 py-2 text-xs font-extrabold text-rose-100 flex items-center gap-2"
                    >
                      <ShieldAlert className="w-4 h-4 text-rose-300 shrink-0" aria-hidden="true" />
                      <span>此道具已失效或次數已用盡，按鈕已鎖定不可使用（重整亦無法復原）。</span>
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
                        ? '雲端核銷扣次中…'
                        : canConsumeNow
                        ? `立即使用道具（剩餘 ${remainingUses} 次）`
                        : effectiveStatus === 'expired'
                        ? '道具已過期（無法使用）'
                        : '次數已用盡（已失效）'}
                    </span>
                  </button>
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
        subtitle={itemData ? `${itemData.name}（${itemData.id}）` : undefined}
      >
        {itemData && (
          <div className="space-y-4 text-xs">
            <div className="rounded-xl pv-well border border-amber-400/45 p-3.5 text-[#f5f3ea] leading-relaxed">
              確認後將立即從雲端扣除 <strong className="text-gold-200">1 次使用次數</strong>
              （目前 {itemData.usedCount}/{itemData.maxUses} →{' '}
              <strong className="text-emerald-300">
                {itemData.usedCount + 1}/{itemData.maxUses}
              </strong>
              ），並寫入最後使用時間，無法撤銷。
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
                確定使用（扣 1 次）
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
        subtitle="對準道具卡上的 QR Code 即可即時驗證狀態"
        manualPlaceholder="或手動貼上道具序號（例如 ITEM-MULTI-05）…"
        onResult={(raw) => {
          setScannerOpen(false);
          const extracted = extractItemIdFromScan(raw);
          void handleQuerySubmit(undefined, extracted);
        }}
      />
    </div>
  );
};
