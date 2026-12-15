import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  History,
  Lock,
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
  type GameItemRecord,
  type ItemUsageLogRecord,
} from '../../lib/itemSystem';
import {
  deleteGameItemInCloud,
  generateItemId,
  resetGameItemUsesInCloud,
  saveGameItemInCloud,
  seedDemoGameItemsInCloud,
  setGameItemStatusInCloud,
  subscribeAllGameItemsGm,
} from '../../lib/itemSystemGm';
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
  const [syncError, setSyncError] = useState('');

  const [itemId, setItemId] = useState(() => generateItemId('ITEM'));
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [maxUses, setMaxUses] = useState<number>(1);
  const [ownerId, setOwnerId] = useState<string>('');
  const [lockToOwner, setLockToOwner] = useState<boolean>(false);
  const [editingPrevOwner, setEditingPrevOwner] = useState<string>('');

  const [busy, setBusy] = useState(false);
  const [seedBusy, setSeedBusy] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const [logsExpanded, setLogsExpanded] = useState(false);
  const [qrTarget, setQrTarget] = useState<{ item: GameItemRecord; dataUrl: string; url: string } | null>(null);

  const serverTimeOffsetRef = useRef(serverTimeOffsetMs);
  serverTimeOffsetRef.current = serverTimeOffsetMs;

  useEffect(() => {
    if (syncConfigured && cloudRole === 'none') {
      setItems([]);
      setLogs([]);
      return;
    }
    if (canEdit) {
      void ensureTestingItemsInitializedInCloud(Date.now() + serverTimeOffsetRef.current);
    }
    return subscribeAllGameItemsGm({
      onItems: (next) => {
        setSyncError('');
        setItems(next);
      },
      onLogs: (nextLogs) => setLogs(nextLogs),
      onError: (err) => setSyncError(err),
    });
  }, [syncConfigured, cloudRole, canEdit]);

  useEffect(() => {
    if (!confirmDeleteId) return;
    const id = window.setTimeout(() => setConfirmDeleteId(null), 4000);
    return () => window.clearTimeout(id);
  }, [confirmDeleteId]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit || busy) return;
    audioFX.playTick();
    setFeedback(null);
    setBusy(true);
    const nowMs = Date.now() + serverTimeOffsetRef.current;
    const res = await saveGameItemInCloud({
      item: {
        id: itemId,
        name,
        description,
        status: 'valid',
        usedCount: 0,
        maxUses,
        ownerId,
        lockToOwner,
        lastUsedAt: null,
        updatedAtMs: nowMs,
      },
      previousOwnerId: editingPrevOwner,
    });
    setBusy(false);
    if (!res.ok) {
      audioFX.playError();
      setFeedback({ ok: false, message: res.error });
      return;
    }
    audioFX.playVictory();
    setFeedback({ ok: true, message: `已儲存道具「${res.item.name}」（${res.item.id}）` });
    onToast?.(`已儲存道具 ${res.item.id}`);
    setItemId(generateItemId('ITEM'));
    setName('');
    setDescription('');
    setMaxUses(1);
    setOwnerId('');
    setLockToOwner(false);
    setEditingPrevOwner('');
  };

  const handleSeedDemo = async () => {
    if (!canEdit || seedBusy) return;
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
    setFeedback({ ok: true, message: `已載入 ${res.count} 個示範道具（含單次、5 次與已失效範例）！` });
    onToast?.('已載入示範道具');
  };

  const handleShowQr = async (item: GameItemRecord) => {
    audioFX.playTick();
    const base =
      typeof window !== 'undefined' ? `${window.location.origin}${window.location.pathname}` : '';
    const url = `${base}#/items?mode=status&id=${encodeURIComponent(item.id)}`;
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
    const eff = resolveEffectiveItemStatus(item);
    const nextStatus = eff === 'expired' ? (item.usedCount >= item.maxUses ? 'exhausted' : 'valid') : 'expired';
    const res = await setGameItemStatusInCloud(
      item.id,
      nextStatus,
      Date.now() + serverTimeOffsetRef.current,
    );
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
    const res = await deleteGameItemInCloud(item.id, item.ownerId);
    if (!res.ok) {
      audioFX.playError();
      setFeedback({ ok: false, message: res.error });
    } else {
      onToast?.(`已刪除道具 ${item.id}`);
    }
  };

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

      {/* Quick Seed Demo Button */}
      <div className="flex items-center justify-between gap-2 rounded-xl pv-twist-well px-3 py-2">
        <span className="text-[11px] text-[#d5c3d1] font-semibold">
          即時連線：{syncConfigured ? liveStatus : '本機示範模式'} · 共 {items.length} 件道具
        </span>
        <button
          type="button"
          disabled={!canEdit || seedBusy}
          onClick={() => void handleSeedDemo()}
          className="min-h-[38px] px-3 py-1 rounded-xl pv-btn-brass text-[11px] font-extrabold flex items-center gap-1 shrink-0 disabled:opacity-45"
        >
          <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{seedBusy ? '載入中…' : '載入示範道具'}</span>
        </button>
      </div>

      {/* Create / Edit Item Form */}
      {isCommand && (
        <form onSubmit={handleSave} className="rounded-2xl pv-gold-card p-3.5 space-y-2.5">
          <div className="font-serif font-extrabold text-sm text-gold-200 flex items-center gap-1.5">
            <Plus className="w-4 h-4 text-gold-300" aria-hidden="true" />
            <span>建立／更新獨立防作弊道具</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <label htmlFor="gm-item-id" className="block text-[11px] font-bold text-gold-300 mb-1">
                唯一道具序號 (Unique ID)
              </label>
              <input
                id="gm-item-id"
                type="text"
                value={itemId}
                onChange={(e) => setItemId(normalizeItemId(e.target.value))}
                placeholder="例如：ITEM-SHIELD-01"
                className="w-full min-h-[42px] px-3 py-1.5 rounded-xl pv-well border border-gold-500/35 font-mono text-xs font-bold text-white"
              />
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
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

            <div className="space-y-1">
              <label htmlFor="gm-item-owner" className="block text-[11px] font-bold text-gold-300">
                初始持有者 / 綁定（選填，如村民證編號）
              </label>
              <input
                id="gm-item-owner"
                type="text"
                maxLength={32}
                value={ownerId}
                onChange={(e) => setOwnerId(e.target.value.toUpperCase())}
                placeholder="留空則不綁定個人"
                className="w-full min-h-[38px] px-3 py-1 rounded-lg pv-well border border-gold-500/35 font-mono text-xs font-bold text-white"
              />
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            <label className="inline-flex items-center gap-2 text-[11px] text-[#cfe3da] font-bold cursor-pointer">
              <input
                type="checkbox"
                checked={lockToOwner}
                onChange={(e) => setLockToOwner(e.target.checked)}
                className="rounded border-gold-400/50 bg-black/40 text-gold-400"
              />
              <span>嚴格限定只准綁定持有者本人使用</span>
            </label>

            <button
              type="submit"
              disabled={busy || !itemId.trim() || !name.trim()}
              className="min-h-[42px] px-4 py-1.5 rounded-xl pv-btn-brass text-xs font-extrabold disabled:opacity-45"
            >
              {busy ? '儲存中…' : '儲存道具'}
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
            暫未建立獨立道具。可按上方「載入示範道具」快速測試單次與多次使用效果。
          </div>
        ) : (
          items.map((item) => {
            const eff = resolveEffectiveItemStatus(item);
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
                      <span className="font-serif font-extrabold text-sm text-[#f5f3ea]">{item.name}</span>
                    </div>
                    {item.description && (
                      <p className="text-[11px] text-[#cbb8c6] leading-snug mt-0.5">{item.description}</p>
                    )}
                    <div className="text-[10.5px] text-[#9bb8ab] mt-1 font-mono">
                      持有人：{item.ownerId || '未指定'} · 最後使用：{formatClockHMS(item.lastUsedAt)}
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
                    <span>QR</span>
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
              <span>即時使用紀錄（{logs.length} 筆）</span>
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
                    {log.itemName} · {log.actorName}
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
        title={qrTarget?.item.name || '道具 QR Code'}
        subtitle={qrTarget?.item.id}
      >
        {qrTarget && (
          <div className="text-center space-y-3">
            <img
              src={qrTarget.dataUrl}
              alt={`${qrTarget.item.id} QR`}
              className="w-52 h-52 mx-auto rounded-2xl border-4 border-white shadow-xl"
            />
            <div className="rounded-xl pv-well p-2.5 text-[11px] font-mono break-all text-gold-200">
              {qrTarget.item.id}
            </div>
            <div className="inline-flex items-center gap-1 text-[11px] text-emerald-300 font-bold">
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>玩家掃碼可直接進入「2.1 查詢道具狀態」即時核對效期與次數</span>
            </div>
          </div>
        )}
      </BottomSheetModal>
    </div>
  );
};
