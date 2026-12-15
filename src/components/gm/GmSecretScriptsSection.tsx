import React, { useEffect, useMemo, useState } from 'react';
import { audioFX } from '../../lib/audio';
import type { LiveConnectionStatus, StaffCloudRole } from '../../lib/liveSync';
import { normalizeVerificationCode } from '../../lib/personalPlot';
import { renderQrDataUrl } from '../../lib/playerIdentity';
import {
  computeSecretScriptCodeHash,
  generateSecretScriptCardId,
  type SecretScriptClaim,
} from '../../lib/secretScripts';
import {
  clearAllSecretScriptClaimsInCloud,
  deleteGmSecretScriptCardInCloud,
  generateRandomScriptRedeemCode,
  resetSecretScriptClaimInCloud,
  saveGmSecretScriptCardInCloud,
  seedDemoSecretScriptsInCloud,
  subscribeGmSecretScripts,
  type GmSecretScriptCard,
} from '../../lib/secretScriptsGm';
import { BottomSheetModal } from '../ui/BottomSheetModal';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cloud,
  Copy,
  Edit3,
  Eye,
  EyeOff,
  Lock,
  Plus,
  QrCode,
  RotateCcw,
  ScrollText,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';

export interface GmSecretScriptsSectionProps {
  syncConfigured: boolean;
  liveStatus: LiveConnectionStatus;
  cloudRole: StaffCloudRole;
  roleShortTag: string;
  serverTimeOffsetMs: number;
  onOpenCloudLogin?: () => void;
  onToast?: (msg: string) => void;
}

interface ScriptCardDraftForm {
  id: string;
  isNew: boolean;
  title: string;
  subtitle: string;
  redeemCode: string;
  scriptTag: string;
  scriptTitle: string;
  scriptBody: string;
  order: number;
  active: boolean;
}

function createEmptyCardDraft(nextOrder: number): ScriptCardDraftForm {
  return {
    id: generateSecretScriptCardId('sc'),
    isNew: true,
    title: '',
    subtitle: '',
    redeemCode: generateRandomScriptRedeemCode(),
    scriptTag: '幕後劇本',
    scriptTitle: '',
    scriptBody: '',
    order: nextOrder,
    active: true,
  };
}

function draftFromCard(c: GmSecretScriptCard): ScriptCardDraftForm {
  return {
    id: c.id,
    isNew: false,
    title: c.title,
    subtitle: c.subtitle,
    redeemCode: c.redeemCode,
    scriptTag: c.scriptTag,
    scriptTitle: c.scriptTitle,
    scriptBody: c.scriptBody,
    order: c.order,
    active: c.active,
  };
}

function formatClockHMS(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '—';
  return new Date(ms).toTimeString().slice(0, 8);
}

function buildScriptShareUrl(code: string): string {
  const norm = normalizeVerificationCode(code);
  const base =
    typeof window !== 'undefined' ? `${window.location.origin}${window.location.pathname}` : '';
  return `${base}#/script/${encodeURIComponent(norm)}`;
}

export const GmSecretScriptsSection: React.FC<GmSecretScriptsSectionProps> = ({
  syncConfigured,
  liveStatus,
  cloudRole,
  roleShortTag,
  serverTimeOffsetMs,
  onOpenCloudLogin,
  onToast,
}) => {
  const [cards, setCards] = useState<GmSecretScriptCard[]>([]);
  const [claimsMap, setClaimsMap] = useState<Record<string, SecretScriptClaim>>({});
  const [syncError, setSyncError] = useState<string>('');
  const [localError, setLocalError] = useState<string>('');
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const [editingDraft, setEditingDraft] = useState<ScriptCardDraftForm | null>(null);
  const [previewCardIds, setPreviewCardIds] = useState<Record<string, boolean>>({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmResetHash, setConfirmResetHash] = useState<string | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState<boolean>(false);

  const [qrModalCard, setQrModalCard] = useState<GmSecretScriptCard | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [qrLoading, setQrLoading] = useState<boolean>(false);

  const isCommand = cloudRole === 'command';
  const isStaff = cloudRole === 'command' || cloudRole === 'staff';

  useEffect(() => {
    if (!syncConfigured || !isStaff) {
      setCards([]);
      setClaimsMap({});
      setSyncError('');
      return;
    }
    return subscribeGmSecretScripts({
      onCards: (nextCards) => {
        setSyncError('');
        setCards(nextCards);
      },
      onClaims: (nextClaims) => {
        setSyncError('');
        setClaimsMap(nextClaims);
      },
      onError: (err) => setSyncError(err),
    });
  }, [syncConfigured, isStaff]);

  useEffect(() => {
    if (!confirmDeleteId) return;
    const id = window.setTimeout(() => setConfirmDeleteId(null), 4000);
    return () => window.clearTimeout(id);
  }, [confirmDeleteId]);

  useEffect(() => {
    if (!confirmResetHash) return;
    const id = window.setTimeout(() => setConfirmResetHash(null), 4000);
    return () => window.clearTimeout(id);
  }, [confirmResetHash]);

  useEffect(() => {
    if (!confirmClearAll) return;
    const id = window.setTimeout(() => setConfirmClearAll(false), 4000);
    return () => window.clearTimeout(id);
  }, [confirmClearAll]);

  const qrModalUrl = useMemo(
    () => (qrModalCard ? buildScriptShareUrl(qrModalCard.redeemCode) : ''),
    [qrModalCard],
  );

  useEffect(() => {
    if (!qrModalCard || !qrModalUrl) {
      setQrDataUrl('');
      setQrLoading(false);
      return;
    }
    let active = true;
    setQrLoading(true);
    renderQrDataUrl(qrModalUrl, 260)
      .then((url) => {
        if (active) {
          setQrDataUrl(url);
          setQrLoading(false);
        }
      })
      .catch(() => {
        if (active) {
          setQrDataUrl('');
          setQrLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [qrModalCard, qrModalUrl]);

  const claimsCount = useMemo(() => Object.keys(claimsMap).length, [claimsMap]);

  const claimedStats = useMemo(() => {
    let claimed = 0;
    for (const c of cards) {
      const hash = computeSecretScriptCodeHash(c.redeemCode);
      if (hash && claimsMap[hash]) claimed += 1;
    }
    return { claimed, total: cards.length };
  }, [cards, claimsMap]);

  if (!syncConfigured) {
    return (
      <div className="rounded-2xl pv-twist-well border border-amber-400/45 p-4 space-y-2 text-xs text-center">
        <div className="font-serif text-sm font-extrabold text-gold-200">
          尚未設定 Firebase 雲端資料庫
        </div>
        <p className="text-[#d3c1cf] leading-relaxed">
          接駁 Firebase Realtime Database 後，即可管理實體證一次性 QR 與私有《幕後劇本》領取狀態。
        </p>
      </div>
    );
  }

  if (cloudRole === 'none') {
    return (
      <div className="rounded-2xl pv-twist-well border border-sky-400/45 p-4 space-y-3 text-xs text-center">
        <div className="w-11 h-11 mx-auto rounded-2xl bg-sky-950/80 border border-sky-400/50 flex items-center justify-center text-sky-200">
          <Lock className="w-5 h-5" aria-hidden="true" />
        </div>
        <div className="space-y-1">
          <div className="font-serif text-sm font-extrabold text-gold-200">
            須登入工作人員雲端帳號
          </div>
          <p className="text-[#d3c1cf] leading-relaxed">
            為保障《幕後劇本》與一次性 QR 兌換碼機密，僅開放已登入的總控與關主管理或檢視。
          </p>
        </div>
        {onOpenCloudLogin && (
          <button
            type="button"
            onClick={() => {
              audioFX.playTick();
              onOpenCloudLogin();
            }}
            className="w-full min-h-[48px] py-2.5 px-3 rounded-xl pv-btn-brass font-extrabold text-xs flex items-center justify-center gap-1.5"
          >
            <Cloud className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>☁️ 登入工作人員帳號管理《幕後劇本》</span>
          </button>
        )}
      </div>
    );
  }

  const copyText = async (text: string, label: string) => {
    audioFX.playTick();
    try {
      await navigator.clipboard.writeText(text);
      onToast?.(`已複製${label}`);
    } catch {
      onToast?.(`複製失敗，請手動長按複製${label}`);
    }
  };

  const handleSeedDemo = async () => {
    if (!isCommand) return;
    audioFX.playTick();
    setBusyKey('seed-demo');
    setLocalError('');
    const res = await seedDemoSecretScriptsInCloud({
      updatedAtMs: Date.now() + serverTimeOffsetMs,
      updatedBy: roleShortTag,
    });
    setBusyKey(null);
    if (res.ok) {
      audioFX.playVictory();
      onToast?.('✨ 已載入 3 張示範《幕後劇本》實體卡（可隨時編輯與印製 QR）！');
    } else {
      audioFX.playError();
      setLocalError(res.error);
      onToast?.(res.error);
    }
  };

  const handleSaveDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isCommand || !editingDraft) return;
    audioFX.unlock();
    setBusyKey('save-card');
    setLocalError('');
    const res = await saveGmSecretScriptCardInCloud({
      id: editingDraft.id,
      title: editingDraft.title,
      subtitle: editingDraft.subtitle,
      redeemCode: editingDraft.redeemCode,
      scriptTag: editingDraft.scriptTag,
      scriptTitle: editingDraft.scriptTitle,
      scriptBody: editingDraft.scriptBody,
      order: editingDraft.order,
      active: editingDraft.active,
      updatedAtMs: Date.now() + serverTimeOffsetMs,
      updatedBy: roleShortTag,
    });
    setBusyKey(null);
    if (res.ok) {
      audioFX.playVictory();
      const savedTitle = editingDraft.title.trim();
      setEditingDraft(null);
      onToast?.(`✅ 已發布《幕後劇本》實體卡「${savedTitle}」`);
    } else {
      audioFX.playError();
      setLocalError(res.error);
      onToast?.(res.error);
    }
  };

  const handleToggleActive = async (card: GmSecretScriptCard) => {
    if (!isCommand) return;
    audioFX.playTick();
    setBusyKey(`toggle:${card.id}`);
    setLocalError('');
    const res = await saveGmSecretScriptCardInCloud({
      ...card,
      active: !card.active,
      updatedAtMs: Date.now() + serverTimeOffsetMs,
      updatedBy: roleShortTag,
    });
    setBusyKey(null);
    if (res.ok) {
      onToast?.(!card.active ? `✅ 已啟用「${card.title}」` : `⏸ 已暫停「${card.title}」`);
    } else {
      audioFX.playError();
      setLocalError(res.error);
      onToast?.(res.error);
    }
  };

  const handleDeleteCard = async (card: GmSecretScriptCard) => {
    if (!isCommand) return;
    if (confirmDeleteId !== card.id) {
      audioFX.playWarningTick();
      setConfirmDeleteId(card.id);
      return;
    }
    setConfirmDeleteId(null);
    setBusyKey(`del:${card.id}`);
    setLocalError('');
    const res = await deleteGmSecretScriptCardInCloud(card.id);
    setBusyKey(null);
    if (res.ok) {
      audioFX.playTick();
      onToast?.(`已刪除《幕後劇本》卡「${card.title}」`);
    } else {
      audioFX.playError();
      setLocalError(res.error);
      onToast?.(res.error);
    }
  };

  const handleResetClaim = async (card: GmSecretScriptCard, claim: SecretScriptClaim) => {
    if (!isCommand) return;
    if (confirmResetHash !== claim.codeHash) {
      audioFX.playWarningTick();
      setConfirmResetHash(claim.codeHash);
      return;
    }
    setConfirmResetHash(null);
    setBusyKey(`reset:${claim.codeHash}`);
    setLocalError('');
    const res = await resetSecretScriptClaimInCloud({
      codeHash: claim.codeHash,
      ownerUid: claim.ownerUid,
    });
    setBusyKey(null);
    if (res.ok) {
      audioFX.playTick();
      onToast?.(`🔓 已重設「${card.title}」的一次性領取資格，現可重新掃碼兌換`);
    } else {
      audioFX.playError();
      setLocalError(res.error);
      onToast?.(res.error);
    }
  };

  const handleClearAllClaims = async () => {
    if (!isCommand) return;
    if (!confirmClearAll) {
      audioFX.playWarningTick();
      setConfirmClearAll(true);
      return;
    }
    setConfirmClearAll(false);
    setBusyKey('clear-all');
    setLocalError('');
    const res = await clearAllSecretScriptClaimsInCloud();
    setBusyKey(null);
    if (res.ok) {
      audioFX.playTick();
      onToast?.('🧹 已清空全部《幕後劇本》領取紀錄與書架');
    } else {
      audioFX.playError();
      setLocalError(res.error);
      onToast?.(res.error);
    }
  };

  return (
    <div className="space-y-3 text-xs">
      {/* Header Summary Strip */}
      <div className="rounded-2xl pv-twist-well border border-gold-400/40 p-3.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="font-serif font-extrabold text-sm text-gold-200 flex items-center gap-1.5 min-w-0">
            <ScrollText className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
            <span className="truncate">🎭 實體證一次性《幕後劇本》管理</span>
          </div>
          <span className="px-2 py-0.5 rounded-full bg-black/40 border border-gold-400/40 font-mono tabular-nums text-[10.5px] font-extrabold text-gold-200 shrink-0 whitespace-nowrap">
            已領取 {claimedStats.claimed} / {claimedStats.total}
          </span>
        </div>
        <p className="text-[11px] text-[#d5c3d1] leading-relaxed">
          每張實體證 QR（<span className="font-mono text-gold-200">#/script/代碼</span>）限第一位掃碼綁定者原子搶佔；其後其他玩家掃描或轉傳連結皆無法讀取內容，亦不會洩漏持有者身份。
        </p>
        {liveStatus === 'offline' && (
          <div className="text-[11px] font-bold text-amber-200">
            ⚠️ 雲端訊號重連中，恢復連線後將自動同步最新領取狀態。
          </div>
        )}
      </div>

      {(syncError || localError) && (
        <div
          role="alert"
          className="rounded-xl bg-crimson-900/80 border border-rose-400/50 px-3 py-2 text-[11px] font-bold text-rose-100 text-center"
        >
          {localError || syncError}
        </div>
      )}

      {/* Command Toolbar */}
      {isCommand && !editingDraft && (
        <div className="space-y-2">
          <div className="flex flex-col sm:flex-row gap-2">
            <button
              type="button"
              onClick={() => {
                audioFX.playTick();
                setLocalError('');
                const nextOrder = cards.reduce((max, c) => Math.max(max, c.order), 0) + 1;
                setEditingDraft(createEmptyCardDraft(nextOrder));
              }}
              className="flex-1 min-h-[46px] px-3.5 py-2 rounded-xl pv-btn-brass font-extrabold text-xs flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>＋ 新增《幕後劇本》實體卡</span>
            </button>
            <button
              type="button"
              disabled={busyKey === 'seed-demo'}
              onClick={() => void handleSeedDemo()}
              className="flex-1 min-h-[46px] px-3.5 py-2 rounded-xl pv-btn-ghost border-gold-400/45 text-gold-200 font-extrabold text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>
                {busyKey === 'seed-demo' ? '載入示範中…' : '✨ 載入示範《幕後劇本》卡'}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Create / Edit Inline Form (Command-only) */}
      {isCommand && editingDraft && (
        <form
          onSubmit={(e) => void handleSaveDraft(e)}
          aria-labelledby="gm-secret-script-form-title"
          className="rounded-2xl pv-twist-well border border-gold-400/60 p-3.5 space-y-3 pv-pop-in"
        >
          <div className="flex items-center justify-between gap-2">
            <h3
              id="gm-secret-script-form-title"
              className="font-serif text-sm font-extrabold text-gold-200"
            >
              {editingDraft.isNew ? '✨ 新增一次性《幕後劇本》卡' : '✏️ 編輯《幕後劇本》實體卡'}
            </h3>
            <button
              type="button"
              aria-label="關閉劇本卡編輯表單"
              onClick={() => {
                audioFX.playTick();
                setEditingDraft(null);
              }}
              className="w-11 h-11 rounded-xl pv-btn-ghost flex items-center justify-center text-[#d3c1cf]"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div className="space-y-1">
            <label htmlFor="gm-ss-title" className="block text-[11px] font-extrabold text-gold-200">
              實體卡管理名稱 *
            </label>
            <input
              id="gm-ss-title"
              name="title"
              type="text"
              required
              maxLength={80}
              value={editingDraft.title}
              onChange={(e) => setEditingDraft({ ...editingDraft, title: e.target.value })}
              placeholder="例如：實體劇本卡 A：殘破的帳房手札"
              className="w-full min-h-[46px] px-3 py-2 rounded-xl bg-black/40 border border-white/20 text-base sm:text-xs font-bold text-[#f5f3ea] focus:outline-none focus:border-gold-300"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="gm-ss-subtitle" className="block text-[11px] font-extrabold text-gold-200">
              工作人員備註／實體卡放置位置說明
            </label>
            <input
              id="gm-ss-subtitle"
              name="subtitle"
              type="text"
              maxLength={200}
              value={editingDraft.subtitle}
              onChange={(e) => setEditingDraft({ ...editingDraft, subtitle: e.target.value })}
              placeholder="例如：貼於現場郵差袋夾層，先掃先得"
              className="w-full min-h-[46px] px-3 py-2 rounded-xl bg-black/40 border border-white/20 text-base sm:text-xs text-[#f5f3ea] focus:outline-none focus:border-gold-300"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="gm-ss-code" className="block text-[11px] font-extrabold text-gold-200">
              實體卡 QR 一次性兌換碼 *（自動轉大寫）
            </label>
            <div className="flex items-center gap-1.5">
              <input
                id="gm-ss-code"
                name="redeemCode"
                type="text"
                required
                autoCorrect="off"
                autoCapitalize="characters"
                spellCheck={false}
                maxLength={64}
                value={editingDraft.redeemCode}
                onChange={(e) => setEditingDraft({ ...editingDraft, redeemCode: e.target.value })}
                placeholder="例如：SCRIPT-SNOW-741"
                className="flex-1 min-w-0 min-h-[46px] px-3 py-2 rounded-xl bg-black/40 border border-gold-500/45 font-mono text-base sm:text-xs font-bold text-gold-200 focus:outline-none focus:border-gold-300"
              />
              <button
                type="button"
                onClick={() => {
                  audioFX.playTick();
                  setEditingDraft({ ...editingDraft, redeemCode: generateRandomScriptRedeemCode() });
                }}
                className="min-h-[46px] px-3 py-2 rounded-xl pv-btn-ghost text-[11px] font-extrabold text-gold-200 shrink-0"
              >
                🎲 隨機碼
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
            <div className="space-y-1">
              <label htmlFor="gm-ss-tag" className="block text-[11px] font-extrabold text-gold-200">
                劇本標籤
              </label>
              <input
                id="gm-ss-tag"
                name="scriptTag"
                type="text"
                maxLength={24}
                value={editingDraft.scriptTag}
                onChange={(e) => setEditingDraft({ ...editingDraft, scriptTag: e.target.value })}
                placeholder="幕後劇本"
                className="w-full min-h-[46px] px-3 py-2 rounded-xl bg-black/40 border border-white/20 text-base sm:text-xs font-bold text-[#f5f3ea] focus:outline-none focus:border-gold-300"
              />
            </div>
            <div className="sm:col-span-2 space-y-1">
              <label htmlFor="gm-ss-script-title" className="block text-[11px] font-extrabold text-gold-200">
                《幕後劇本》標題 *
              </label>
              <input
                id="gm-ss-script-title"
                name="scriptTitle"
                type="text"
                required
                maxLength={80}
                value={editingDraft.scriptTitle}
                onChange={(e) => setEditingDraft({ ...editingDraft, scriptTitle: e.target.value })}
                placeholder="掃碼成功後顯示的標題"
                className="w-full min-h-[46px] px-3 py-2 rounded-xl bg-black/40 border border-white/20 text-base sm:text-xs font-bold text-[#f5f3ea] focus:outline-none focus:border-gold-300"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="gm-ss-order" className="block text-[11px] font-extrabold text-gold-200">
                排序編號
              </label>
              <input
                id="gm-ss-order"
                name="order"
                type="text"
                inputMode="numeric"
                value={String(editingDraft.order)}
                onChange={(e) => {
                  const n = Number(e.target.value.replace(/[^\d-]/g, ''));
                  setEditingDraft({ ...editingDraft, order: Number.isFinite(n) ? n : 1 });
                }}
                className="w-full min-h-[46px] px-3 py-2 rounded-xl bg-black/40 border border-white/20 font-mono text-base sm:text-xs font-bold text-[#f5f3ea] focus:outline-none focus:border-gold-300"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label htmlFor="gm-ss-body" className="block text-[11px] font-extrabold text-gold-200">
              《幕後劇本》完整正文 *（加密儲存，未領取者無法讀取）
            </label>
            <textarea
              id="gm-ss-body"
              name="scriptBody"
              required
              rows={5}
              maxLength={4000}
              value={editingDraft.scriptBody}
              onChange={(e) => setEditingDraft({ ...editingDraft, scriptBody: e.target.value })}
              placeholder="輸入第一位掃描此實體證的玩家獨享的《幕後劇本》全文…"
              className="w-full px-3 py-2.5 rounded-xl bg-black/40 border border-white/20 text-base sm:text-xs text-[#f5f3ea] leading-relaxed focus:outline-none focus:border-gold-300"
            />
          </div>

          <label className="flex items-center gap-2 min-h-[44px] rounded-xl bg-black/30 px-3 py-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={editingDraft.active}
              onChange={(e) => setEditingDraft({ ...editingDraft, active: e.target.checked })}
              className="accent-[#dfb860] w-4 h-4 shrink-0"
            />
            <span className="font-bold text-[#f5f3ea]">✅ 啟用此實體劇本卡（停用時不可掃碼領取）</span>
          </label>

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                audioFX.playTick();
                setEditingDraft(null);
              }}
              className="min-h-[48px] px-4 py-2 rounded-xl pv-btn-ghost font-extrabold text-xs"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={busyKey === 'save-card'}
              className="flex-1 min-h-[48px] px-4 py-2 rounded-xl pv-btn-brass font-extrabold text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{busyKey === 'save-card' ? '寫入雲端中…' : '💾 儲存並啟用實體劇本卡'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Card List */}
      {cards.length === 0 ? (
        <div className="rounded-2xl pv-twist-well border border-white/10 p-5 text-center space-y-1.5 text-[#cbb8c6]">
          <div className="font-bold text-gold-200">尚未建立任何《幕後劇本》實體卡</div>
          <div className="text-[11px] leading-relaxed">
            {isCommand
              ? '點擊上方「✨ 載入示範《幕後劇本》卡」即可快速建立測試卡，並可立即顯示 QR 給玩家手機實測搶佔！'
              : '請等待總控建立或載入《幕後劇本》實體卡。'}
          </div>
        </div>
      ) : (
        <div className="space-y-2.5">
          {cards.map((card) => {
            const normCode = normalizeVerificationCode(card.redeemCode);
            const codeHash = computeSecretScriptCodeHash(normCode);
            const claim = codeHash ? claimsMap[codeHash] : undefined;
            const isPreviewOpen = Boolean(previewCardIds[card.id]);

            return (
              <article
                key={card.id}
                className={`rounded-2xl pv-twist-well border p-3.5 space-y-2.5 ${
                  card.active ? 'border-gold-500/35' : 'border-white/15 opacity-75'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-1.5 flex-wrap text-[10px] font-extrabold">
                      <span className="px-2 py-0.5 rounded bg-gold-400/20 border border-gold-400/50 text-gold-200 font-mono">
                        #{card.order}
                      </span>
                      {card.scriptTag && (
                        <span className="px-2 py-0.5 rounded bg-black/35 border border-white/15 text-[#f5f3ea]">
                          {card.scriptTag}
                        </span>
                      )}
                      {!card.active && (
                        <span className="px-2 py-0.5 rounded bg-black/50 border border-white/20 text-[#9e8d9a]">
                          已停用
                        </span>
                      )}
                    </div>
                    <h4 className="font-serif text-sm font-extrabold text-gold-100 leading-snug">
                      {card.title}
                    </h4>
                    {card.subtitle && (
                      <p className="text-[11px] text-[#cbb8c6] leading-snug">{card.subtitle}</p>
                    )}
                  </div>

                  <span
                    className={`px-2 py-0.5 rounded-full border text-[10px] font-extrabold shrink-0 whitespace-nowrap ${
                      claim
                        ? 'bg-crimson-900/80 border-rose-400/55 text-rose-100'
                        : 'bg-emerald-950/80 border-emerald-400/50 text-emerald-200'
                    }`}
                  >
                    {claim ? `🔒 已由 ${claim.cardSerial || '玩家'} 領取` : '🟢 尚未被領取'}
                  </span>
                </div>

                {/* Claim details if claimed */}
                {claim && (
                  <div className="rounded-xl bg-crimson-950/55 border border-rose-400/35 px-3 py-2 flex items-center justify-between gap-2 text-[11px]">
                    <div className="min-w-0 space-y-0.5">
                      <div className="font-extrabold text-rose-100">
                        持有村民證：<span className="font-mono text-gold-200">{claim.cardSerial || '未知證號'}</span>
                      </div>
                      <div className="text-[10.5px] text-[#d5c3d1] font-mono tabular-nums">
                        領取時間：{formatClockHMS(claim.claimedAtMs)}
                      </div>
                    </div>
                    {isCommand && (
                      <button
                        type="button"
                        disabled={busyKey === `reset:${claim.codeHash}`}
                        onClick={() => void handleResetClaim(card, claim)}
                        className={`min-h-[40px] px-2.5 py-1.5 rounded-xl border text-[11px] font-extrabold flex items-center gap-1 shrink-0 disabled:opacity-50 ${
                          confirmResetHash === claim.codeHash
                            ? 'bg-amber-400 border-amber-200 text-pine-950'
                            : 'pv-btn-ghost border-sky-400/45 text-sky-200'
                        }`}
                      >
                        <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>
                          {busyKey === `reset:${claim.codeHash}`
                            ? '重設中…'
                            : confirmResetHash === claim.codeHash
                            ? '確認重設'
                            : '重設領取'}
                        </span>
                      </button>
                    )}
                  </div>
                )}

                {/* Redeem code + QR modal trigger */}
                <div className="rounded-xl bg-pine-950/85 border border-gold-500/35 px-3 py-1.5 flex items-center justify-between gap-2">
                  <div className="min-w-0 truncate">
                    <span className="text-[11px] text-[#9ec0b1]">兌換碼：</span>
                    <span className="font-mono font-extrabold text-xs text-gold-200 tracking-wider">
                      {normCode || '—'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {normCode && (
                      <>
                        <button
                          type="button"
                          onClick={() => void copyText(normCode, `代碼 ${normCode}`)}
                          className="min-h-[40px] px-2.5 py-1 rounded-lg pv-btn-ghost text-[11px] font-extrabold text-gold-200 flex items-center gap-1"
                        >
                          <Copy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>複製</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            audioFX.playTick();
                            setQrModalCard(card);
                          }}
                          className="min-h-[40px] px-2.5 py-1 rounded-lg pv-btn-brass text-[11px] font-extrabold flex items-center gap-1"
                        >
                          <QrCode className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>QR 碼</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* Script Content Preview Toggle */}
                <div className="space-y-2">
                  <button
                    type="button"
                    aria-expanded={isPreviewOpen}
                    onClick={() => {
                      audioFX.playTick();
                      setPreviewCardIds((prev) => ({ ...prev, [card.id]: !prev[card.id] }));
                    }}
                    className="w-full min-h-[44px] px-3 py-1.5 rounded-xl bg-black/30 border border-white/10 text-[11px] font-bold text-gold-200 flex items-center justify-between gap-2"
                  >
                    <span className="flex items-center gap-1.5 min-w-0">
                      {isPreviewOpen ? (
                        <EyeOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      ) : (
                        <Eye className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      )}
                      <span className="truncate">
                        {isPreviewOpen ? '收合《幕後劇本》正文預覽' : `👁️ 預覽劇本：${card.scriptTitle}`}
                      </span>
                    </span>
                    {isPreviewOpen ? (
                      <ChevronUp className="w-4 h-4 shrink-0" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="w-4 h-4 shrink-0" aria-hidden="true" />
                    )}
                  </button>

                  {isPreviewOpen && (
                    <div className="rounded-xl bg-black/40 border border-gold-500/30 p-3 space-y-1.5 pv-pop-in">
                      <div className="font-extrabold text-gold-200 text-xs">{card.scriptTitle}</div>
                      <div className="text-xs text-[#ece2e8] whitespace-pre-wrap leading-relaxed">
                        {card.scriptBody}
                      </div>
                    </div>
                  )}
                </div>

                {/* Command CRUD Row */}
                {isCommand && (
                  <div className="grid grid-cols-3 gap-1.5 pt-1 border-t border-white/10">
                    <button
                      type="button"
                      onClick={() => {
                        audioFX.playTick();
                        setLocalError('');
                        setEditingDraft(draftFromCard(card));
                      }}
                      className="min-h-[44px] px-2 py-1.5 rounded-xl pv-btn-ghost text-[11px] font-extrabold text-gold-200 flex items-center justify-center gap-1"
                    >
                      <Edit3 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>編輯</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyKey === `toggle:${card.id}`}
                      onClick={() => void handleToggleActive(card)}
                      className="min-h-[44px] px-2 py-1.5 rounded-xl pv-btn-ghost text-[11px] font-extrabold text-[#e2d3df] disabled:opacity-50"
                    >
                      {card.active ? '暫停使用' : '恢復啟用'}
                    </button>
                    <button
                      type="button"
                      disabled={busyKey === `del:${card.id}`}
                      onClick={() => void handleDeleteCard(card)}
                      className={`min-h-[44px] px-2 py-1.5 rounded-xl border text-[11px] font-extrabold flex items-center justify-center gap-1 transition-colors disabled:opacity-50 ${
                        confirmDeleteId === card.id
                          ? 'bg-crimson-700 border-amber-300 text-white shadow'
                          : 'pv-btn-ghost border-rose-500/40 text-rose-200'
                      }`}
                    >
                      <Trash2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>{confirmDeleteId === card.id ? '確認刪除' : '刪除'}</span>
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Command Rehearsal Clear All Claims */}
      {isCommand && (
        <div className="pt-2 border-t border-white/10">
          <button
            type="button"
            disabled={busyKey === 'clear-all' || claimsCount === 0}
            onClick={() => void handleClearAllClaims()}
            className={`w-full min-h-[44px] py-2 px-3 rounded-xl border text-xs font-extrabold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-45 ${
              confirmClearAll
                ? 'bg-crimson-700 border-amber-300 text-white shadow'
                : 'pv-btn-ghost border-rose-500/45 text-rose-200'
            }`}
          >
            <Trash2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>
              {busyKey === 'clear-all'
                ? '清空中…'
                : confirmClearAll
                ? '⚠️ 再點一次確認清空全部《幕後劇本》領取紀錄'
                : `🧹 清空全部《幕後劇本》領取紀錄（目前 ${claimsCount} 筆）`}
            </span>
          </button>
        </div>
      )}

      {/* QR Code Modal (BottomSheetModal) */}
      <BottomSheetModal
        open={Boolean(qrModalCard)}
        onClose={() => setQrModalCard(null)}
        emoji="🎭"
        variant="twist"
        title={qrModalCard ? qrModalCard.title : '實體劇本卡 QR'}
        subtitle="印製於實體道具卡或現場出示給第一位發現者掃描"
      >
        {qrModalCard && (
          <div className="space-y-3 text-center">
            <div className="mx-auto w-[260px] h-[260px] rounded-2xl bg-[#fff9eb] p-2.5 border-2 border-gold-400/75 flex items-center justify-center shadow-lg">
              {qrLoading ? (
                <div className="text-xs font-bold text-[#141118]">產生 QR 圖檔中…</div>
              ) : qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={`${qrModalCard.title} 一次性兌換二維碼`}
                  className="w-full h-full object-contain rounded-lg"
                />
              ) : (
                <div className="text-xs font-bold text-rose-700">QR 產生失敗，請直接複製下方連結</div>
              )}
            </div>

            <div className="rounded-xl pv-twist-well border border-gold-500/35 p-3 space-y-1.5 text-left">
              <div className="text-[11px] font-bold text-[#cbb8c6]">實體卡專屬兌換碼</div>
              <div className="font-mono text-base font-extrabold text-gold-200 tracking-wider break-all">
                {normalizeVerificationCode(qrModalCard.redeemCode)}
              </div>
              <div className="text-[11px] text-[#a795a3] break-all font-mono pt-1 border-t border-white/10">
                {qrModalUrl}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() =>
                  void copyText(normalizeVerificationCode(qrModalCard.redeemCode), '兌換碼')
                }
                className="min-h-[46px] px-3 py-2 rounded-xl pv-btn-ghost text-xs font-extrabold flex items-center justify-center gap-1.5"
              >
                <Copy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>複製兌換碼</span>
              </button>
              <button
                type="button"
                onClick={() => void copyText(qrModalUrl, '專屬 QR 連結')}
                className="min-h-[46px] px-3 py-2 rounded-xl pv-btn-brass text-xs font-extrabold flex items-center justify-center gap-1.5"
              >
                <Copy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>複製掃碼連結</span>
              </button>
            </div>
          </div>
        )}
      </BottomSheetModal>
    </div>
  );
};
