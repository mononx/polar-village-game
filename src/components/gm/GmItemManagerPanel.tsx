import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  Download,
  History,
  Lock,
  Pencil,
  Plus,
  QrCode,
  RotateCcw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { audioFX } from '../../lib/audio';
import { isLiveSyncConfigured } from '../../lib/firebaseConfig';
import type { LiveConnectionStatus, StaffCloudRole } from '../../lib/liveSync';
import { renderQrDataUrl } from '../../lib/playerIdentity';
import {
  ensureTestingItemsInitializedInCloud,
  normalizeItemId,
  resolveEffectiveItemStatus,
  settleItemEffectEventInCloud,
  type GameItemRecord,
  type ItemEffectEventRecord,
  type ItemUsageLogRecord,
} from '../../lib/itemSystem';
import {
  cleanupOrphanPublicCodesInCloud,
  deleteGameItemInCloud,
  exportDualCodeItemsCsv,
  generateItemId,
  importPolarVillageItemListInCloud,
  resetGameItemUsesInCloud,
  saveGameItemInCloud,
  seedDemoGameItemsInCloud,
  setGameItemStatusInCloud,
  subscribeAllGameItemsGm,
} from '../../lib/itemSystemGm';
import { POLAR_VILLAGE_ITEM_LIST } from '../../data/polarVillageItemList';
import { BottomSheetModal } from '../ui/BottomSheetModal';

export interface GmItemManagerPanelProps {
  syncConfigured?: boolean;
  liveStatus?: LiveConnectionStatus;
  cloudRole?: StaffCloudRole;
  serverTimeOffsetMs?: number;
  onOpenCloudLogin?: () => void;
  onToast?: (msg: string) => void;
}

function formatClockHMS(ms: number | null): string {
  if (!ms || !Number.isFinite(ms)) return '未使用過';
  return new Date(ms).toTimeString().slice(0, 8);
}

export const GmItemManagerPanel: React.FC<GmItemManagerPanelProps> = ({
  syncConfigured: syncConfiguredProp,
  liveStatus = 'unconfigured',
  cloudRole = 'none',
  serverTimeOffsetMs = 0,
  onOpenCloudLogin,
  onToast,
}) => {
  const syncConfigured = useMemo(
    () => syncConfiguredProp ?? isLiveSyncConfigured(),
    [syncConfiguredProp],
  );
  const canEdit = !syncConfigured || cloudRole === 'command' || cloudRole === 'staff';
  const isCommand = !syncConfigured || cloudRole === 'command';

  const [items, setItems] = useState<GameItemRecord[]>([]);
  const [logs, setLogs] = useState<ItemUsageLogRecord[]>([]);
  const [effects, setEffects] = useState<ItemEffectEventRecord[]>([]);
  const [settlingEffectId, setSettlingEffectId] = useState<string | null>(null);
  const [syncError, setSyncError] = useState('');

  const [itemId, setItemId] = useState(() => generateItemId('PIN'));
  const [publicCode, setPublicCode] = useState(() => generateItemId('PUB'));
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [maxUses, setMaxUses] = useState<number>(1);
  const [editingItem, setEditingItem] = useState<GameItemRecord | null>(null);
  const [nowClockMs, setNowClockMs] = useState<number>(() => Date.now() + serverTimeOffsetMs);

  const [busy, setBusy] = useState(false);
  const [seedBusy, setSeedBusy] = useState(false);
  const [importBusy, setImportBusy] = useState(false);
  const [confirmImportList, setConfirmImportList] = useState(false);
  const [cleanupBusy, setCleanupBusy] = useState(false);
  const [confirmCleanup, setConfirmCleanup] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const [logsExpanded, setLogsExpanded] = useState(false);
  const [qrTarget, setQrTarget] = useState<{ item: GameItemRecord; dataUrl: string; url: string } | null>(null);

  const formRef = useRef<HTMLFormElement | null>(null);
  const serverTimeOffsetRef = useRef(serverTimeOffsetMs);
  serverTimeOffsetRef.current = serverTimeOffsetMs;

  useEffect(() => {
    setNowClockMs(Date.now() + serverTimeOffsetMs);
  }, [serverTimeOffsetMs]);

  useEffect(() => {
    if (!items.some((item) => Boolean(item.expiresAt))) return;
    const id = window.setInterval(() => {
      setNowClockMs(Date.now() + serverTimeOffsetRef.current);
    }, 1000);
    return () => window.clearInterval(id);
  }, [items]);

  useEffect(() => {
    if (syncConfigured && cloudRole !== 'command' && cloudRole !== 'staff') {
      setItems([]);
      setLogs([]);
      setEffects([]);
      return;
    }
    if (canEdit) {
      void ensureTestingItemsInitializedInCloud(Date.now() + serverTimeOffsetRef.current);
    }
    return subscribeAllGameItemsGm(
      {
        onItems: (next) => {
          setSyncError('');
          setItems(next);
          setNowClockMs(Date.now() + serverTimeOffsetRef.current);
        },
        onLogs: (nextLogs) => setLogs(nextLogs),
        onEffects: (nextEffects) => setEffects(nextEffects),
        onError: (err) => setSyncError(err),
      },
      () => Date.now() + serverTimeOffsetRef.current,
    );
  }, [syncConfigured, cloudRole, canEdit]);

  useEffect(() => {
    if (!confirmDeleteId) return;
    const id = window.setTimeout(() => setConfirmDeleteId(null), 4000);
    return () => window.clearTimeout(id);
  }, [confirmDeleteId]);

  useEffect(() => {
    if (!confirmImportList) return;
    const id = window.setTimeout(() => setConfirmImportList(false), 5000);
    return () => window.clearTimeout(id);
  }, [confirmImportList]);

  const resetFormFields = () => {
    setEditingItem(null);
    setItemId(generateItemId('PIN'));
    setPublicCode(generateItemId('PUB'));
    setName('');
    setDescription('');
    setMaxUses(1);
  };

  const handleStartEdit = (item: GameItemRecord) => {
    if (!isCommand) return;
    audioFX.playTick();
    setFeedback(null);
    setEditingItem(item);
    setItemId(item.id);
    setPublicCode(item.publicCode || item.id);
    setName(item.name);
    setDescription(item.description);
    setMaxUses(item.maxUses);
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isCommand || busy) return;
    audioFX.playTick();
    setFeedback(null);

    const nowMs = Date.now() + serverTimeOffsetRef.current;
    const normPin = normalizeItemId(itemId);
    const liveExisting = items.find((i) => i.id === (editingItem?.id ?? normPin)) ?? editingItem ?? null;
    const targetPub = normalizeItemId(publicCode.trim() || itemId);
    const pubCollision = items.find((i) => i.id !== normPin && i.publicCode === targetPub);
    if (pubCollision) {
      audioFX.playError();
      setFeedback({
        ok: false,
        message: `公開驗證碼「${targetPub}」已被其他道具（${pubCollision.id}）使用，請更換其他公開碼。`,
      });
      return;
    }

    setBusy(true);
    const safeMaxUses = Math.max(1, Math.min(99, Math.floor(maxUses || 1)));
    const preservedUsed = liveExisting ? Math.min(safeMaxUses, liveExisting.usedCount) : 0;
    const preservedStatus = liveExisting
      ? resolveEffectiveItemStatus(
          {
            status: liveExisting.status,
            usedCount: preservedUsed,
            maxUses: safeMaxUses,
            expiresAt: liveExisting.expiresAt,
          },
          nowMs,
        )
      : 'valid';

    const res = await saveGameItemInCloud({
      item: {
        id: itemId,
        publicCode: publicCode.trim() || itemId,
        name,
        description,
        status: preservedStatus,
        usedCount: preservedUsed,
        maxUses: safeMaxUses,
        lastUsedAt: liveExisting?.lastUsedAt ?? null,
        ...(liveExisting?.lastUsedBy ? { lastUsedBy: liveExisting.lastUsedBy } : {}),
        ...(liveExisting?.expiresAt ? { expiresAt: liveExisting.expiresAt } : {}),
        updatedAtMs: nowMs,
      },
      previousPublicCode: liveExisting?.publicCode,
      preserveLiveUsage: Boolean(liveExisting),
      nowMs,
    });
    setBusy(false);
    if (!res.ok) {
      audioFX.playError();
      setFeedback({ ok: false, message: res.error });
      return;
    }
    audioFX.playVictory();
    setFeedback({
      ok: true,
      message: `${liveExisting ? '已更新' : '已儲存'}道具「${res.item.name}」（私碼 ${res.item.id} · 公開碼 ${res.item.publicCode}）`,
    });
    onToast?.(`${liveExisting ? '已更新' : '已儲存'}道具 ${res.item.id}`);
    resetFormFields();
  };

  const handleSeedDemo = async () => {
    if (!isCommand || seedBusy) return;
    audioFX.playTick();
    setSeedBusy(true);
    const res = await seedDemoGameItemsInCloud(Date.now() + serverTimeOffsetRef.current);
    setSeedBusy(false);
    if (!res.ok) {
      audioFX.playError();
      setFeedback({ ok: false, message: res.error });
      return;
    }
    audioFX.playVictory();
    setFeedback({
      ok: true,
      message:
        res.count === 0
          ? '示範道具皆已存在（已保留現有使用次數，未覆蓋）。'
          : `已補齊 ${res.count} 個示範道具（現有道具紀錄維持不變）！`,
    });
    onToast?.(res.count === 0 ? '示範道具皆已就緒' : `已新增 ${res.count} 個示範道具`);
  };

  const handleImportItemList = async () => {
    if (!isCommand || importBusy) return;
    if (!confirmImportList) {
      audioFX.playWarningTick();
      setConfirmImportList(true);
      return;
    }
    setConfirmImportList(false);
    audioFX.playTick();
    setImportBusy(true);
    const res = await importPolarVillageItemListInCloud(Date.now() + serverTimeOffsetRef.current);
    setImportBusy(false);
    if (!res.ok) {
      audioFX.playError();
      setFeedback({ ok: false, message: res.error });
      return;
    }
    audioFX.playVictory();
    const conflictNote =
      res.conflicts.length > 0
        ? ` ⚠️ ${res.conflicts.length} 件公開碼撞碼未匯入：${res.conflicts.join('；')}`
        : '';
    setFeedback({
      ok: res.conflicts.length === 0,
      message:
        res.created === 0
          ? res.updated > 0
            ? `《極地山村》道具列表 ${res.total} 件全部已存在，本次更新 ${res.updated} 件描述為最新指令文本（現有使用次數與狀態維持不變，未覆蓋）。`
            : `《極地山村》道具列表 ${res.total} 件全部已存在，本次沒有匯入任何道具（現有使用次數與狀態維持不變，未覆蓋）。`
          : `已匯入 ${res.created} 件《極地山村》道具列表道具${res.skipped > 0 ? `、跳過 ${res.skipped} 件已存在` : ''}${res.updated > 0 ? `、更新 ${res.updated} 件描述` : ''}（玩家於 2.2 以私碼激活使用）。${conflictNote}`,
    });
    onToast?.(
      res.created === 0
        ? res.updated > 0
          ? '道具列表已就緒・描述已更新'
          : '道具列表已全部就緒'
        : `已匯入 ${res.created} 件道具列表道具${res.conflicts.length > 0 ? `（${res.conflicts.length} 件撞碼未匯入）` : ''}`,
    );
  };

  const handleCleanupOrphanCodes = async () => {
    if (!isCommand || cleanupBusy) return;
    if (!confirmCleanup) {
      audioFX.playWarningTick();
      setConfirmCleanup(true);
      return;
    }
    setConfirmCleanup(false);
    audioFX.playTick();
    setCleanupBusy(true);
    const res = await cleanupOrphanPublicCodesInCloud(Date.now() + serverTimeOffsetRef.current);
    setCleanupBusy(false);
    if (!res.ok) {
      audioFX.playError();
      setFeedback({ ok: false, message: res.error });
      return;
    }
    audioFX.playVictory();
    const preview =
      res.removedCodes.length > 0
        ? `（例如：${res.removedCodes.slice(0, 6).join('、')}${res.removedCodes.length > 6 ? '…' : ''}）`
        : '';
    const msg =
      res.migratedCount === 0 && res.removedCount === 0
        ? '目前沒有需要清理的舊公開碼，所有道具公開碼皆已對齊新版流水號。'
        : `✅ 已升級 ${res.migratedCount} 件舊道具的公開碼為新版流水號，並清除 ${res.removedCount} 個舊／孤兒公開碼${preview}！原有使用次數與紀錄維持不變。`;
    setFeedback({ ok: true, message: msg });
    onToast?.(
      res.migratedCount === 0 && res.removedCount === 0
        ? '無舊公開碼需清理'
        : `已清理 ${res.removedCount} 個舊公開碼`,
    );
  };

  const handleShowQr = async (item: GameItemRecord) => {
    audioFX.playTick();
    const base =
      typeof window !== 'undefined' ? `${window.location.origin}${window.location.pathname}` : '';
    const pub = item.publicCode || item.id;
    const url = `${base}#/items?mode=status&id=${encodeURIComponent(pub)}`;
    try {
      const dataUrl = await renderQrDataUrl(url, 240);
      setQrTarget({ item, dataUrl, url });
    } catch {
      setFeedback({ ok: false, message: '產生 QR Code 失敗' });
    }
  };

  const handleResetUses = async (item: GameItemRecord) => {
    if (!isCommand) return;
    audioFX.playTick();
    const res = await resetGameItemUsesInCloud(item.id, Date.now() + serverTimeOffsetRef.current);
    if (!res.ok) {
      audioFX.playError();
      setFeedback({ ok: false, message: res.error });
    } else {
      onToast?.(`已重設道具 ${item.id} 次數為 0/${item.maxUses}`);
    }
  };

  const handleToggleExpire = async (item: GameItemRecord) => {
    if (!canEdit) return;
    audioFX.playTick();
    const nowMs = Date.now() + serverTimeOffsetRef.current;
    const eff = resolveEffectiveItemStatus(item, nowMs);
    const nextStatus = eff === 'expired' ? (item.usedCount >= item.maxUses ? 'exhausted' : 'valid') : 'expired';
    const res = await setGameItemStatusInCloud(item.id, nextStatus, nowMs);
    if (!res.ok) {
      audioFX.playError();
      setFeedback({ ok: false, message: res.error });
    }
  };

  const handleDelete = async (item: GameItemRecord) => {
    if (!isCommand) return;
    if (confirmDeleteId !== item.id) {
      audioFX.playWarningTick();
      setConfirmDeleteId(item.id);
      return;
    }
    setConfirmDeleteId(null);
    const res = await deleteGameItemInCloud(item.id, item.publicCode);
    if (!res.ok) {
      audioFX.playError();
      setFeedback({ ok: false, message: res.error });
    } else {
      onToast?.(`已刪除道具 ${item.id}`);
    }
  };

  const handleGmSettleEffect = async (ev: ItemEffectEventRecord) => {
    if (!canEdit || settlingEffectId) return;
    audioFX.playTick();
    setSettlingEffectId(ev.id);
    const res = await settleItemEffectEventInCloud({
      eventId: ev.id,
      mode: 'gm',
      targetCard: ev.targetCard,
      settlerCard: 'GM',
      settlerLabel: isCommand ? '總控代為結算' : '關主代為結算',
      nowMs: Date.now() + serverTimeOffsetRef.current,
    });
    setSettlingEffectId(null);
    if (!res.ok) {
      audioFX.playError();
      setFeedback({ ok: false, message: res.error });
      return;
    }
    audioFX.playVictory();
    onToast?.(res.alreadySettled ? '此道具事件已完成結算' : `已代為結算「${ev.itemName}」`);
  };

  const pendingEffects = useMemo(
    () => effects.filter((ev) => ev.status === 'pending'),
    [effects],
  );

  return (
    <div className="space-y-3 text-xs">
      {/* Cloud Sync Guard */}
      {syncConfigured && cloudRole === 'none' && (
        <div className="rounded-xl bg-sky-950/75 border border-sky-400/45 px-3 py-2.5 flex items-center justify-between gap-2 text-[11px]">
          <div className="flex items-start gap-1.5 font-bold text-sky-100 leading-snug">
            <Lock className="w-3.5 h-3.5 text-sky-300 shrink-0 mt-0.5" aria-hidden="true" />
            <span>請先登入工作人員或總控雲端帳號後管理全場獨立道具庫。</span>
          </div>
          {onOpenCloudLogin && (
            <button
              type="button"
              onClick={onOpenCloudLogin}
              className="min-h-[40px] px-3 py-1.5 rounded-xl pv-btn-brass text-[11px] font-extrabold shrink-0 flex items-center gap-1"
            >
              <Cloud className="w-3.5 h-3.5" aria-hidden="true" />
              <span>登入</span>
            </button>
          )}
        </div>
      )}

      {syncError && (
        <div
          role="alert"
          className="rounded-xl bg-crimson-900/80 border border-rose-400/55 px-3 py-2 text-xs font-bold text-rose-100"
        >
          {syncError}
        </div>
      )}

      {/* Quick Seed Demo & CSV Export Bar (Command-only) */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl pv-twist-well px-3 py-2">
        <span className="text-[11px] text-[#d5c3d1] font-semibold">
          即時連線：{syncConfigured ? liveStatus : '本機示範模式'} · 共 {items.length} 件道具
        </span>
        {isCommand && (
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={items.length === 0}
              onClick={() => {
                audioFX.playTick();
                const csv = exportDualCodeItemsCsv(items);
                try {
                  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `polar-village-items-${new Date().toISOString().slice(0, 10)}.csv`;
                  a.click();
                  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
                  setFeedback({ ok: true, message: `已匯出 ${items.length} 件道具雙碼清單（CSV）！` });
                  onToast?.('已匯出雙碼清單 CSV');
                } catch {
                  void navigator.clipboard?.writeText(csv);
                  setFeedback({ ok: true, message: '已複製雙碼清單 CSV 到剪貼簿！' });
                  onToast?.('已複製雙碼清單 CSV');
                }
              }}
              className="min-h-[38px] px-2.5 py-1 rounded-xl pv-btn-ghost border border-gold-400/40 text-[11px] font-extrabold text-gold-200 flex items-center gap-1 disabled:opacity-45"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>匯出雙碼清單</span>
            </button>
            <button
              type="button"
              disabled={importBusy}
              onClick={() => void handleImportItemList()}
              className={`min-h-[38px] px-3 py-1 rounded-xl text-[11px] font-extrabold flex items-center gap-1 shrink-0 disabled:opacity-45 transition-colors ${
                confirmImportList
                  ? 'bg-crimson-700 border border-amber-300 text-white shadow'
                  : 'pv-btn-brass'
              }`}
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {importBusy
                  ? '匯入中…'
                  : confirmImportList
                  ? `⚠️ 再點一次確認匯入《極地山村》道具列表 ${POLAR_VILLAGE_ITEM_LIST.length} 件`
                  : `📥 匯入道具列表（${POLAR_VILLAGE_ITEM_LIST.length} 件）`}
              </span>
            </button>
            <button
              type="button"
              disabled={!isCommand || cleanupBusy}
              onClick={() => void handleCleanupOrphanCodes()}
              className={`min-h-[38px] px-2.5 py-1 rounded-xl text-[11px] font-extrabold flex items-center gap-1 shrink-0 disabled:opacity-45 transition-colors border ${
                confirmCleanup
                  ? 'bg-crimson-700 border-amber-300 text-white shadow'
                  : 'pv-btn-ghost border-amber-400/45 text-amber-200'
              }`}
            >
              <span>
                {cleanupBusy
                  ? '清理中…'
                  : confirmCleanup
                  ? '⚠️ 再點一次確認清理舊公開碼'
                  : '🧹 清理舊公開碼'}
              </span>
            </button>
            <button
              type="button"
              disabled={!isCommand || seedBusy}
              onClick={() => void handleSeedDemo()}
              className="min-h-[38px] px-3 py-1 rounded-xl pv-btn-brass text-[11px] font-extrabold flex items-center gap-1 shrink-0 disabled:opacity-45"
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{seedBusy ? '載入中…' : '載入示範道具'}</span>
            </button>
          </div>
        )}
      </div>

      {/* Create / Edit Item Form */}
      {isCommand && (
        <form ref={formRef} onSubmit={handleSave} className="rounded-2xl pv-gold-card p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="font-serif font-extrabold text-sm text-gold-200 flex items-center gap-1.5">
              {editingItem ? (
                <Pencil className="w-4 h-4 text-gold-300" aria-hidden="true" />
              ) : (
                <Plus className="w-4 h-4 text-gold-300" aria-hidden="true" />
              )}
              <span>{editingItem ? `編輯既有道具：${editingItem.id}` : '建立／更新獨立防作弊道具'}</span>
            </div>
            {editingItem && (
              <button
                type="button"
                onClick={() => {
                  audioFX.playTick();
                  resetFormFields();
                }}
                className="min-h-[34px] px-2.5 py-1 rounded-lg pv-btn-ghost text-[11px] font-bold"
              >
                取消編輯
              </button>
            )}
          </div>

          {editingItem && (
            <div className="rounded-xl bg-amber-950/75 border border-amber-400/50 px-3 py-2 text-[11px] text-amber-100 font-bold">
              正在編輯道具 {editingItem.id}（保留已使用 {editingItem.usedCount}/{editingItem.maxUses} 次；修改公開碼會自動清理舊索引）
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <label htmlFor="gm-item-id" className="block text-[11px] font-bold text-gold-300 mb-1">
                私密核銷碼 (Secret PIN){editingItem ? '（編輯鎖定）' : ''}
              </label>
              <input
                id="gm-item-id"
                type="text"
                readOnly={Boolean(editingItem)}
                value={itemId}
                onChange={(e) => setItemId(normalizeItemId(e.target.value))}
                placeholder="例如：PIN-SHIELD-01"
                className={`w-full min-h-[42px] px-3 py-1.5 rounded-xl pv-well border border-gold-500/35 font-mono text-xs font-bold ${
                  editingItem ? 'text-[#9bb8ab] opacity-75 cursor-not-allowed' : 'text-white'
                }`}
              />
            </div>

            <div>
              <label htmlFor="gm-item-public-code" className="block text-[11px] font-bold text-gold-300 mb-1">
                公開驗證碼 (Public Code，2.1 查真偽用)
              </label>
              <input
                id="gm-item-public-code"
                type="text"
                value={publicCode}
                onChange={(e) => setPublicCode(normalizeItemId(e.target.value))}
                placeholder="留空同私密核銷碼"
                className="w-full min-h-[42px] px-3 py-1.5 rounded-xl pv-well border border-gold-500/35 font-mono text-xs font-bold text-white"
              />
            </div>
          </div>

          <div>
            <label htmlFor="gm-item-name" className="block text-[11px] font-bold text-gold-300 mb-1">
              道具名稱
            </label>
            <input
              id="gm-item-name"
              type="text"
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="例如：雪橇防護罩"
              className="w-full min-h-[42px] px-3 py-1.5 rounded-xl pv-well border border-gold-500/35 text-xs font-bold text-white"
            />
          </div>

          <div>
            <label htmlFor="gm-item-desc" className="block text-[11px] font-bold text-gold-300 mb-1">
              道具功能說明
            </label>
            <textarea
              id="gm-item-desc"
              rows={2}
              maxLength={320}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="說明使用時機與效果…"
              className="w-full px-3 py-1.5 rounded-xl pv-well border border-gold-500/35 text-xs text-[#e8f0ec]"
            />
          </div>

          <div className="space-y-1">
            <div className="text-[11px] font-bold text-gold-300">最大可使用次數 (maxUses)</div>
            <div className="flex items-center gap-1.5">
              {[1, 3, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => {
                    audioFX.playTick();
                    setMaxUses(n);
                  }}
                  className={`min-h-[38px] px-2.5 py-1 rounded-lg border font-mono text-xs font-extrabold ${
                    maxUses === n ? 'pv-btn-brass' : 'pv-btn-ghost text-[#cfe3da]'
                  }`}
                >
                  {n} 次
                </button>
              ))}
              <input
                type="number"
                min={1}
                max={99}
                aria-label="自訂最大可使用次數"
                value={maxUses}
                onChange={(e) => setMaxUses(Math.max(1, Math.min(99, Number(e.target.value) || 1)))}
                className="w-16 min-h-[38px] px-2 rounded-lg pv-well border border-gold-500/35 text-center font-mono text-xs font-bold text-white"
              />
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            <span className="text-[10.5px] text-[#b8d3c7] font-semibold">
              已啟用「實體卡私碼核銷 · 雙人面對面確認 · 即時結算追蹤」
            </span>

            <button
              type="submit"
              disabled={busy || !itemId.trim() || !name.trim()}
              className="min-h-[42px] px-4 py-1.5 rounded-xl pv-btn-brass text-xs font-extrabold disabled:opacity-45 shrink-0"
            >
              {busy ? '儲存中…' : editingItem ? '更新道具' : '儲存道具'}
            </button>
          </div>
        </form>
      )}

      {feedback && (
        <div
          role="status"
          className={`rounded-xl px-3 py-2 text-xs font-bold border ${
            feedback.ok
              ? 'bg-emerald-950/80 border-emerald-400/55 text-emerald-200'
              : 'bg-crimson-900/80 border-rose-400/55 text-rose-100'
          }`}
        >
          {feedback.message}
        </div>
      )}

      {/* Existing Items List */}
      <div className="space-y-2">
        {items.length === 0 ? (
          <div className="rounded-xl pv-twist-well p-4 text-center text-[#c7b3c3]">
            暫未建立獨立道具。可按上方「載入示範道具」快速測試雙碼查驗與即時結算效果。
          </div>
        ) : (
          items.map((item) => {
            const eff = resolveEffectiveItemStatus(item, nowClockMs);
            const badge =
              eff === 'valid'
                ? 'bg-emerald-950/85 border-emerald-400/60 text-emerald-200'
                : 'bg-crimson-900/85 border-rose-400/60 text-rose-100';
            const statusText =
              eff === 'valid'
                ? `可使用 (${item.usedCount}/${item.maxUses})`
                : eff === 'expired'
                ? `已過期 (${item.usedCount}/${item.maxUses})`
                : `已失效 (${item.usedCount}/${item.maxUses})`;

            return (
              <div key={item.id} className="rounded-xl pv-twist-card p-3 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-mono font-extrabold text-gold-300 text-xs">{item.id}</span>
                      {item.publicCode && item.publicCode !== item.id && (
                        <span className="px-1.5 py-0.5 rounded bg-black/40 border border-white/15 font-mono text-[10px] text-[#b4cec2]">
                          公開碼 {item.publicCode}
                        </span>
                      )}
                      <span className="font-serif font-extrabold text-sm text-[#f5f3ea]">{item.name}</span>
                    </div>
                    {item.description && (
                      <p className="text-[11px] text-[#cbb8c6] leading-snug mt-0.5">{item.description}</p>
                    )}
                    <div className="text-[10.5px] text-[#9bb8ab] mt-1 font-mono">
                      最後使用：{formatClockHMS(item.lastUsedAt)}
                      {item.lastUsedBy ? `（${item.lastUsedBy}）` : ''}
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full border text-[10px] font-mono font-extrabold shrink-0 whitespace-nowrap ${badge}`}
                  >
                    {statusText}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-1.5 pt-1 border-t border-white/10">
                  <button
                    type="button"
                    onClick={() => void handleShowQr(item)}
                    className="min-h-[36px] px-2.5 py-1 rounded-lg pv-btn-ghost text-[11px] font-bold flex items-center gap-1"
                  >
                    <QrCode className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>公開碼 QR</span>
                  </button>
                  <button
                    type="button"
                    disabled={!canEdit}
                    onClick={() => void handleToggleExpire(item)}
                    className="min-h-[36px] px-2.5 py-1 rounded-lg pv-btn-ghost text-[11px] font-bold disabled:opacity-45"
                  >
                    {eff === 'expired' ? '恢復有效' : '設為過期'}
                  </button>
                  {isCommand && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleStartEdit(item)}
                        className="min-h-[36px] px-2.5 py-1 rounded-lg pv-btn-ghost text-[11px] font-bold flex items-center gap-1"
                      >
                        <Pencil className="w-3 h-3" aria-hidden="true" />
                        <span>編輯</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleResetUses(item)}
                        className="min-h-[36px] px-2.5 py-1 rounded-lg pv-btn-ghost text-[11px] font-bold flex items-center gap-1"
                      >
                        <RotateCcw className="w-3 h-3" aria-hidden="true" />
                        <span>重設次數</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(item)}
                        className={`min-h-[36px] px-2.5 py-1 rounded-lg border text-[11px] font-bold flex items-center gap-1 ${
                          confirmDeleteId === item.id
                            ? 'bg-crimson-700 border-amber-300 text-white'
                            : 'pv-btn-ghost border-rose-500/40 text-rose-200'
                        }`}
                      >
                        <Trash2 className="w-3 h-3" aria-hidden="true" />
                        <span>{confirmDeleteId === item.id ? '確認刪除' : '刪除'}</span>
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Live Item Effect Settlement Tracking */}
      {effects.length > 0 && (
        <div className="rounded-xl pv-twist-card border border-amber-400/35 p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="font-extrabold text-xs text-gold-200 flex items-center gap-1.5">
              <span>⚡ 道具結算追蹤</span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-mono border ${
                  pendingEffects.length > 0
                    ? 'bg-amber-950/90 border-amber-400/60 text-amber-200'
                    : 'bg-emerald-950/85 border-emerald-400/50 text-emerald-200'
                }`}
              >
                待結算 {pendingEffects.length} 筆 · 全部 {effects.length}
              </span>
            </div>
          </div>

          <div className="max-h-60 overflow-y-auto space-y-1.5">
            {effects.slice(0, 25).map((ev) => {
              const isPending = ev.status === 'pending';
              const targetLabel =
                ev.targetMode === 'player' && ev.targetCard
                  ? `目標 ${ev.targetCard}`
                  : ev.settledByMode === 'face_to_face'
                  ? '現場確認核銷'
                  : '自用／場地效果';
              const actorDisplay = ev.actorCard
                ? ev.actorName
                : ev.anonymousActor
                ? '匿名玩家'
                : ev.actorName;

              return (
                <div
                  key={ev.id}
                  className={`rounded-lg border px-2.5 py-2 space-y-1 text-[11px] ${
                    isPending
                      ? 'bg-amber-950/45 border-amber-400/45 text-amber-100'
                      : 'bg-black/35 border-white/10 text-[#dceae3]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-0.5">
                      <div className="font-extrabold text-gold-200 truncate">
                        {ev.itemName}{' '}
                        <span className="font-mono text-[10px] text-[#b4cec2]">
                          ({ev.usedCountAfter}/{ev.maxUses} 次)
                        </span>
                      </div>
                      <div className="text-[10.5px] text-[#cfe3da]">
                        發動者：{actorDisplay} → <strong className="text-white">{targetLabel}</strong> ·{' '}
                        <span className="font-mono">{formatClockHMS(ev.createdAtMs)}</span>
                      </div>
                      {ev.itemDescription && (
                        <div className="text-[10.5px] text-[#b4cec2] line-clamp-2">
                          {ev.itemDescription}
                        </div>
                      )}
                    </div>

                    {isPending ? (
                      <button
                        type="button"
                        disabled={!canEdit || settlingEffectId === ev.id}
                        onClick={() => void handleGmSettleEffect(ev)}
                        className="min-h-[34px] px-2.5 py-1 rounded-lg pv-btn-brass text-[10.5px] font-extrabold shrink-0 disabled:opacity-45"
                      >
                        {settlingEffectId === ev.id ? '處理中…' : 'GM 代結算'}
                      </button>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-950/85 border border-emerald-400/50 text-[10px] font-bold text-emerald-200 shrink-0 whitespace-nowrap">
                        ✅ 已結算
                      </span>
                    )}
                  </div>
                  {!isPending && ev.settledAtMs && (
                    <div className="text-[10px] font-mono text-emerald-300/90">
                      結算時間：{formatClockHMS(ev.settledAtMs)}
                      {ev.settledByLabel ? ` · ${ev.settledByLabel}` : ''}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Collapsible Usage Logs */}
      {logs.length > 0 && (
        <div className="rounded-xl pv-twist-well p-2.5 space-y-2">
          <button
            type="button"
            onClick={() => {
              audioFX.playTick();
              setLogsExpanded((v) => !v);
            }}
            className="w-full min-h-[38px] px-2 flex items-center justify-between text-[11px] font-extrabold text-gold-200"
          >
            <span className="flex items-center gap-1.5">
              <History className="w-3.5 h-3.5" aria-hidden="true" />
              <span>即時道具異動紀錄（{logs.length} 筆）</span>
            </span>
            <span>{logsExpanded ? '收合 ▴' : '展開 ▾'}</span>
          </button>
          {logsExpanded && (
            <div className="max-h-48 overflow-y-auto space-y-1">
              {logs.slice(0, 30).map((log) => (
                <div
                  key={log.id}
                  className="flex items-center justify-between gap-2 rounded-lg bg-black/35 px-2.5 py-1.5 text-[10.5px]"
                >
                  <span className="truncate text-[#e6f0ec]">
                    <span className="font-mono text-gold-300 mr-1">{log.itemId}</span>
                    {log.itemName} ·{' '}
                    {log.actorCard &&
                    /^\d+$/.test(log.actorCard) &&
                    !log.actorName.startsWith(`${log.actorCard} 號`)
                      ? `${log.actorCard} 號 ${log.actorName}`
                      : log.actorName}
                  </span>
                  <span className="font-mono tabular-nums text-emerald-300 shrink-0">
                    {log.usedCountAfter}/{log.maxUses} · {formatClockHMS(log.usedAtMs)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* QR Code Modal */}
      <BottomSheetModal
        open={Boolean(qrTarget)}
        onClose={() => setQrTarget(null)}
        emoji="🎒"
        title={qrTarget?.item.name || '道具公開狀態 QR Code'}
        subtitle={qrTarget ? `公開碼 ${qrTarget.item.publicCode || qrTarget.item.id}` : undefined}
      >
        {qrTarget && (
          <div className="text-center space-y-3">
            <img
              src={qrTarget.dataUrl}
              alt={`${qrTarget.item.publicCode || qrTarget.item.id} QR`}
              className="w-52 h-52 mx-auto rounded-2xl border-4 border-white shadow-xl"
            />
            <div className="rounded-xl pv-well p-2.5 text-[11px] font-mono break-all text-gold-200">
              公開碼：{qrTarget.item.publicCode || qrTarget.item.id}（私碼：{qrTarget.item.id}）
            </div>
            <div className="inline-flex items-center gap-1 text-[11px] text-emerald-300 font-bold">
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>玩家掃碼可直接進入「2.1 查詢道具狀態」驗證是否可使用</span>
            </div>
          </div>
        )}
      </BottomSheetModal>
    </div>
  );
};
