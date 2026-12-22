import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Cloud,
  Download,
  KeyRound,
  Lock,
  Pencil,
  Plus,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { audioFX } from '../../lib/audio';
import { OFFICIAL_THINK_FIRST_RIDDLES } from '../../data/officialSecretRiddles';
import { isLiveSyncConfigured } from '../../lib/firebaseConfig';
import { type GameItemRecord } from '../../lib/itemSystem';
import { subscribeAllGameItemsGm } from '../../lib/itemSystemGm';
import type { LiveConnectionStatus, StaffCloudRole } from '../../lib/liveSync';
import {
  clearAllRiddleClaimsInCloud,
  deleteGmSecretRiddleInCloud,
  parseRiddleCodesInput,
  saveGmSecretRiddleInCloud,
  subscribeGmSecretRiddles,
  syncOfficialSecretRiddlesInCloud,
  type RiddleRewardType,
  type SecretRiddleClaimRecord,
  type SecretRiddleGmRecord,
} from '../../lib/secretRiddles';

export interface GmRiddlePanelProps {
  syncConfigured?: boolean;
  liveStatus?: LiveConnectionStatus;
  cloudRole?: StaffCloudRole;
  serverTimeOffsetMs?: number;
  onOpenCloudLogin?: () => void;
  onToast?: (msg: string) => void;
}

interface RiddleDraft {
  id?: string;
  prevNormalizedCodes?: string[];
  code: string;
  title: string;
  rewardType: RiddleRewardType;
  clueTitle: string;
  clueBody: string;
  clueTag: string;
  itemSecretPin: string;
  rewardTitle: string;
  rewardMessage: string;
  active: boolean;
}

function emptyRiddleDraft(): RiddleDraft {
  return {
    code: '',
    title: '',
    rewardType: 'clue',
    clueTitle: '',
    clueBody: '',
    clueTag: '神秘暗號',
    itemSecretPin: '',
    rewardTitle: '',
    rewardMessage: '',
    active: true,
  };
}

function formatClockHMS(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '—';
  return new Date(ms).toTimeString().slice(0, 8);
}

export const GmRiddlePanel: React.FC<GmRiddlePanelProps> = ({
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
  const isCloudStaff = syncConfigured && (cloudRole === 'command' || cloudRole === 'staff');
  const isCommand = !syncConfigured || cloudRole === 'command';

  const [riddles, setRiddles] = useState<SecretRiddleGmRecord[]>([]);
  const [claims, setClaims] = useState<SecretRiddleClaimRecord[]>([]);
  const [itemsList, setItemsList] = useState<GameItemRecord[]>([]);
  const [syncError, setSyncError] = useState('');

  const [editingDraft, setEditingDraft] = useState<RiddleDraft | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmClearClaims, setConfirmClearClaims] = useState(false);
  const [expandedClaimsId, setExpandedClaimsId] = useState<string | null>(null);

  const serverTimeOffsetRef = useRef(serverTimeOffsetMs);
  serverTimeOffsetRef.current = serverTimeOffsetMs;

  useEffect(() => {
    if (syncConfigured && !isCloudStaff) {
      setRiddles([]);
      setClaims([]);
      setSyncError('');
      return;
    }
    return subscribeGmSecretRiddles({
      onRiddles: (list) => {
        setSyncError('');
        setRiddles(list);
      },
      onClaims: setClaims,
      onError: setSyncError,
    });
  }, [syncConfigured, isCloudStaff]);

  useEffect(() => {
    if (syncConfigured && !isCloudStaff) {
      setItemsList([]);
      return;
    }
    return subscribeAllGameItemsGm(
      {
        onItems: setItemsList,
        onLogs: () => {},
      },
      () => Date.now() + serverTimeOffsetRef.current,
    );
  }, [syncConfigured, isCloudStaff]);

  const claimsByRiddle = useMemo(() => {
    const map = new Map<string, SecretRiddleClaimRecord[]>();
    for (const c of claims) {
      const arr = map.get(c.riddleId) ?? [];
      arr.push(c);
      map.set(c.riddleId, arr);
    }
    return map;
  }, [claims]);

  const parsedDraftCodes = editingDraft
    ? parseRiddleCodesInput(editingDraft.code)
    : { codes: [], normalizedCodes: [], invalidCodes: [] };

  const handleSaveDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isCommand || !editingDraft || busyKey) return;
    audioFX.playTick();
    setBusyKey('save');
    setFeedback(null);

    const res = await saveGmSecretRiddleInCloud(
      {
        id: editingDraft.id,
        code: editingDraft.code,
        title: editingDraft.title,
        rewardType: editingDraft.rewardType,
        clueTitle: editingDraft.clueTitle,
        clueBody: editingDraft.clueBody,
        clueTag: editingDraft.clueTag,
        itemSecretPin: editingDraft.itemSecretPin,
        rewardTitle: editingDraft.rewardTitle,
        rewardMessage: editingDraft.rewardMessage,
        active: editingDraft.active,
        nowMs: Date.now() + serverTimeOffsetRef.current,
        updatedBy: cloudRole === 'command' ? '總控' : '本機',
      },
      editingDraft.prevNormalizedCodes,
      riddles,
    );

    setBusyKey(null);
    if (!res.ok) {
      audioFX.playError();
      setFeedback({ ok: false, msg: res.error });
      return;
    }

    audioFX.playVictory();
    setEditingDraft(null);
    const okMsg = `✅ 已儲存永久解題暗號「${res.riddle.normalizedCodes.join(' / ')}」（${res.riddle.title}）`;
    setFeedback({ ok: true, msg: okMsg });
    onToast?.(okMsg);
  };

  const handleDeleteRiddle = async (r: SecretRiddleGmRecord) => {
    if (!isCommand || busyKey) return;
    if (confirmDeleteId !== r.id) {
      audioFX.playTick();
      setConfirmDeleteId(r.id);
      return;
    }
    setBusyKey(`del:${r.id}`);
    setConfirmDeleteId(null);
    const res = await deleteGmSecretRiddleInCloud(r);
    setBusyKey(null);
    if (!res.ok) {
      audioFX.playError();
      setFeedback({ ok: false, msg: res.error });
      return;
    }
    audioFX.playTick();
    onToast?.(`已刪除暗號「${r.normalizedCodes.join(' / ')}」`);
  };

  const handleClearClaims = async () => {
    if (!isCommand || busyKey) return;
    if (!confirmClearClaims) {
      audioFX.playTick();
      setConfirmClearClaims(true);
      return;
    }
    setBusyKey('clear-claims');
    setConfirmClearClaims(false);
    const res = await clearAllRiddleClaimsInCloud();
    setBusyKey(null);
    if (!res.ok) {
      audioFX.playError();
      setFeedback({ ok: false, msg: res.error });
      return;
    }
    audioFX.playTick();
    onToast?.('🧹 已清空全部玩家暗號領取紀錄');
  };

  const handleImportOfficialRiddles = async () => {
    if (!isCommand || busyKey) return;
    audioFX.playTick();
    setBusyKey('import-official');
    setFeedback(null);
    const res = await syncOfficialSecretRiddlesInCloud(
      OFFICIAL_THINK_FIRST_RIDDLES,
      Date.now() + serverTimeOffsetRef.current,
      cloudRole === 'command' ? '總控' : '本機',
    );
    setBusyKey(null);
    if (!res.ok) {
      audioFX.playError();
      setFeedback({ ok: false, msg: res.error });
      return;
    }
    audioFX.playVictory();
    const okMsg = `✅ 已匯入「我諗諗先」官方暗號 ${res.syncedCount} 題（共 ${res.totalAnswers} 組答案索引鍵）`;
    setFeedback({ ok: true, msg: okMsg });
    onToast?.(okMsg);
  };

  return (
    <div className="space-y-3 text-xs">
      {/* Cloud Role Banner */}
      {syncConfigured && !isCloudStaff ? (
        <div className="rounded-xl bg-sky-950/75 border border-sky-400/45 px-3 py-2.5 flex items-center justify-between gap-2 text-[11px]">
          <div className="flex items-start gap-1.5 font-bold text-sky-100 leading-snug">
            <Lock className="w-3.5 h-3.5 text-sky-300 shrink-0 mt-0.5" aria-hidden="true" />
            <span>請先登入總控帳號，方可設定「永久解題」暗號題庫與發放紀錄</span>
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
      ) : (
        <div className="rounded-xl pv-twist-well border border-gold-500/30 px-3 py-2 flex items-center justify-between gap-2 text-[11px]">
          <span className="font-bold text-[#d5e5dc]">
            {syncConfigured
              ? liveStatus === 'offline'
                ? '⚠️ 離線中，恢復後自動同步暗號庫'
                : cloudRole === 'command'
                ? `☁️ 總控管理中・共 ${riddles.length} 條暗號｜${claims.length} 筆領獎`
                : `👁️ 關主唯讀檢視（共 ${riddles.length} 條暗號）`
              : `本機模式・共 ${riddles.length} 條暗號`}
          </span>
          {isCommand && (
            <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
              <button
                type="button"
                disabled={busyKey === 'import-official'}
                onClick={() => void handleImportOfficialRiddles()}
                className="min-h-[38px] px-2.5 py-1.5 rounded-xl pv-btn-ghost border border-gold-400/45 text-[11px] font-extrabold text-gold-200 flex items-center gap-1 shrink-0 disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {busyKey === 'import-official'
                    ? '匯入中…'
                    : `📥 匯入「我諗諗先」(${OFFICIAL_THINK_FIRST_RIDDLES.length}題)`}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  audioFX.playTick();
                  setFeedback(null);
                  setEditingDraft(emptyRiddleDraft());
                }}
                className="min-h-[38px] px-3 py-1.5 rounded-xl pv-btn-brass text-[11px] font-extrabold flex items-center gap-1 shrink-0"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>新增暗號</span>
              </button>
            </div>
          )}
        </div>
      )}

      {syncError && (
        <div role="alert" className="rounded-xl bg-crimson-900/80 border border-rose-400/50 px-3 py-2 text-[11px] font-bold text-rose-100">
          {syncError}
        </div>
      )}

      {feedback && (
        <div
          role="status"
          className={`rounded-xl px-3 py-2 text-[11px] font-bold ${
            feedback.ok
              ? 'bg-emerald-950/75 border border-emerald-400/50 text-emerald-200'
              : 'bg-crimson-900/80 border border-rose-400/50 text-rose-100'
          }`}
        >
          {feedback.msg}
        </div>
      )}

      {/* Editor Modal / Inline Card */}
      {isCommand && editingDraft && (
        <form
          onSubmit={(e) => void handleSaveDraft(e)}
          className="rounded-2xl pv-gold-card p-3.5 space-y-3 border border-gold-400/55"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-serif text-sm font-extrabold text-gold-200 flex items-center gap-1.5">
              <KeyRound className="w-4 h-4 text-gold-300" aria-hidden="true" />
              <span>{editingDraft.id ? '✏️ 編輯永久解題暗號' : '✨ 新增永久解題暗號'}</span>
            </span>
            <button
              type="button"
              onClick={() => setEditingDraft(null)}
              aria-label="關閉暗號編輯"
              className="w-8 h-8 rounded-lg pv-btn-ghost flex items-center justify-center text-[#c5d7cf]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="space-y-2.5">
            <div>
              <label className="block text-[10.5px] font-bold text-gold-300 mb-1">
                可接受的正確答案（逗號 , 或換行分隔多組答案，自動去空格轉大寫）
              </label>
              <textarea
                rows={2}
                value={editingDraft.code}
                onChange={(e) => setEditingDraft({ ...editingDraft, code: e.target.value })}
                placeholder="APPLE, 蘋果, RED APPLE"
                className="w-full min-h-[60px] px-3 py-2 rounded-xl pv-well border border-gold-500/35 font-mono text-xs font-bold text-white leading-relaxed"
              />
              {editingDraft.code.trim() && (
                <div className="mt-1.5 space-y-1">
                  {parsedDraftCodes.invalidCodes.length > 0 && (
                    <div className="text-[10px] font-mono text-rose-300">
                      ⚠️ 以下答案含禁用字元（. # $ [ ] /）或過長：{parsedDraftCodes.invalidCodes.join('、')}
                    </div>
                  )}
                  {parsedDraftCodes.normalizedCodes.length > 0 && (
                    <div className="space-y-1">
                      <div className="text-[10px] text-emerald-300 font-bold">
                        將寫入 {parsedDraftCodes.normalizedCodes.length} 組索引鍵（皆指向同一題 ID，防重複領獎）：
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {parsedDraftCodes.normalizedCodes.map((nc) => (
                          <span
                            key={nc}
                            className="px-2 py-0.5 rounded bg-emerald-950/80 border border-emerald-400/45 font-mono text-[10px] font-bold text-emerald-200"
                          >
                            {nc}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div>
              <label className="block text-[10.5px] font-bold text-gold-300 mb-1">
                題目備註名稱（僅後台及線索來源顯示）
              </label>
              <input
                type="text"
                value={editingDraft.title}
                onChange={(e) => setEditingDraft({ ...editingDraft, title: e.target.value })}
                placeholder="例：鐘樓暗門暗號"
                className="w-full min-h-[40px] px-3 py-1.5 rounded-xl pv-well border border-gold-500/35 text-xs font-bold text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[10.5px] font-bold text-gold-300 mb-1">獎勵發放類型</label>
              <select
                value={editingDraft.rewardType}
                onChange={(e) =>
                  setEditingDraft({ ...editingDraft, rewardType: e.target.value as RiddleRewardType })
                }
                className="w-full min-h-[40px] px-2.5 py-1.5 rounded-xl pv-well border border-gold-500/35 text-xs font-bold text-white"
              >
                <option value="clue">📜 自動寫入個人「線索冊」</option>
                <option value="item">🎒 自動綁定發放指定「道具」</option>
                <option value="message">💬 顯示專屬文字／密碼提示</option>
              </select>
            </div>
            <label className="flex items-center gap-2 rounded-xl pv-well px-3 py-2 cursor-pointer mt-5">
              <input
                type="checkbox"
                checked={editingDraft.active}
                onChange={(e) => setEditingDraft({ ...editingDraft, active: e.target.checked })}
                className="w-4 h-4 accent-amber-400"
              />
              <span className="text-[11px] font-bold text-gold-200">立即啟用可作答</span>
            </label>
          </div>

          {editingDraft.rewardType === 'clue' && (
            <div className="space-y-2 rounded-xl pv-well p-3 border border-emerald-400/30">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10.5px] font-bold text-emerald-300 mb-1">線索標題</label>
                  <input
                    type="text"
                    value={editingDraft.clueTitle}
                    onChange={(e) => setEditingDraft({ ...editingDraft, clueTitle: e.target.value })}
                    placeholder="寫入線索冊的卡片標題"
                    className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg bg-black/35 border border-white/15 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[10.5px] font-bold text-emerald-300 mb-1">線索標籤</label>
                  <input
                    type="text"
                    value={editingDraft.clueTag}
                    onChange={(e) => setEditingDraft({ ...editingDraft, clueTag: e.target.value })}
                    placeholder="例：神秘暗號"
                    className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg bg-black/35 border border-white/15 text-xs text-white"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[10.5px] font-bold text-emerald-300 mb-1">線索正文</label>
                <textarea
                  rows={3}
                  value={editingDraft.clueBody}
                  onChange={(e) => setEditingDraft({ ...editingDraft, clueBody: e.target.value })}
                  placeholder="玩家答對後即時顯示並永久收藏於線索冊…"
                  className="w-full px-2.5 py-2 rounded-lg bg-black/35 border border-white/15 text-xs text-white leading-relaxed"
                />
              </div>
            </div>
          )}

          {editingDraft.rewardType === 'item' && (
            <div className="space-y-2 rounded-xl pv-well p-3 border border-sky-400/30">
              <label className="block text-[10.5px] font-bold text-sky-300 mb-1">
                選擇或輸入欲發放私碼的道具（須為有效道具）
              </label>
              {itemsList.length > 0 && (
                <select
                  value={editingDraft.itemSecretPin}
                  onChange={(e) =>
                    setEditingDraft({ ...editingDraft, itemSecretPin: e.target.value })
                  }
                  className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg bg-black/35 border border-white/15 text-xs text-white mb-1.5"
                >
                  <option value="">— 從現有道具清單挑選 —</option>
                  {itemsList.map((it) => (
                    <option key={it.id} value={it.id}>
                      {it.id}｜{it.name}（剩餘 {Math.max(0, it.maxUses - it.usedCount)}/{it.maxUses}・{it.status}）
                    </option>
                  ))}
                </select>
              )}
              <input
                type="text"
                value={editingDraft.itemSecretPin}
                onChange={(e) =>
                  setEditingDraft({ ...editingDraft, itemSecretPin: e.target.value.toUpperCase() })
                }
                placeholder="或直接輸入道具私碼（例：ITEM-XXXXXX）"
                className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg bg-black/35 border border-white/15 font-mono text-xs text-white"
              />
            </div>
          )}

          {editingDraft.rewardType === 'message' && (
            <div className="space-y-2 rounded-xl pv-well p-3 border border-gold-400/30">
              <div>
                <label className="block text-[10.5px] font-bold text-gold-300 mb-1">獎勵標題</label>
                <input
                  type="text"
                  value={editingDraft.rewardTitle}
                  onChange={(e) => setEditingDraft({ ...editingDraft, rewardTitle: e.target.value })}
                  placeholder="答對畫面標題"
                  className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg bg-black/35 border border-white/15 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-[10.5px] font-bold text-gold-300 mb-1">獎勵內容文字</label>
                <textarea
                  rows={3}
                  value={editingDraft.rewardMessage}
                  onChange={(e) => setEditingDraft({ ...editingDraft, rewardMessage: e.target.value })}
                  placeholder="輸入玩家答對後看到的指示或秘密情報…"
                  className="w-full px-2.5 py-2 rounded-lg bg-black/35 border border-white/15 text-xs text-white leading-relaxed"
                />
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={busyKey === 'save'}
            className="w-full min-h-[42px] px-4 py-2 rounded-xl pv-btn-brass text-xs font-extrabold flex items-center justify-center gap-1.5 disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{busyKey === 'save' ? '寫入雲端中…' : '💾 儲存並發布此暗號'}</span>
          </button>
        </form>
      )}

      {/* Existing Riddles List */}
      {riddles.length === 0 ? (
        <div className="rounded-xl pv-twist-well p-4 text-center text-[11px] text-[#cbb8c6]">
          尚未建立任何永久解題暗號。總控可按上方「新增暗號」建立。
        </div>
      ) : (
        <div className="space-y-2">
          {riddles.map((r) => {
            const rClaims = claimsByRiddle.get(r.id) ?? [];
            const claimsOpen = expandedClaimsId === r.id;
            return (
              <div key={r.id} className="rounded-xl pv-twist-well border border-white/15 p-3 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {r.normalizedCodes.map((nc) => (
                        <span
                          key={nc}
                          className="px-2 py-0.5 rounded bg-gold-500/20 border border-gold-400/50 font-mono text-[11px] font-extrabold text-gold-200"
                        >
                          {nc}
                        </span>
                      ))}
                      {r.normalizedCodes.length > 1 && (
                        <span className="px-1.5 py-0.5 rounded bg-sky-950/80 border border-sky-400/45 text-[10px] font-bold text-sky-200">
                          {r.normalizedCodes.length} 組答案
                        </span>
                      )}
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                          r.active
                            ? 'bg-emerald-950/80 border-emerald-400/45 text-emerald-200'
                            : 'bg-black/40 border-white/20 text-[#9db0a7]'
                        }`}
                      >
                        {r.active ? '啟用中' : '已停用'}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-black/35 border border-white/15 text-[10px] text-[#d9c9d5]">
                        {r.rewardType === 'clue'
                          ? '📜 線索冊'
                          : r.rewardType === 'item'
                          ? `🎒 道具 ${r.itemSecretPin || ''}`
                          : '💬 訊息獎勵'}
                      </span>
                    </div>
                    <div className="font-bold text-white truncate">{r.title}</div>
                  </div>

                  {isCommand && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          audioFX.playTick();
                          setEditingDraft({
                            id: r.id,
                            prevNormalizedCodes: r.normalizedCodes,
                            code: r.codes.join(', '),
                            title: r.title,
                            rewardType: r.rewardType,
                            clueTitle: r.clueTitle ?? '',
                            clueBody: r.clueBody ?? '',
                            clueTag: r.clueTag ?? '神秘暗號',
                            itemSecretPin: r.itemSecretPin ?? '',
                            rewardTitle: r.rewardTitle ?? '',
                            rewardMessage: r.rewardMessage ?? '',
                            active: r.active,
                          });
                        }}
                        className="min-h-[34px] px-2.5 py-1 rounded-lg pv-btn-ghost text-[11px] font-bold text-gold-200 flex items-center gap-1"
                      >
                        <Pencil className="w-3 h-3" aria-hidden="true" />
                        <span>編輯</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyKey === `del:${r.id}`}
                        onClick={() => void handleDeleteRiddle(r)}
                        className={`min-h-[34px] px-2.5 py-1 rounded-lg text-[11px] font-bold border flex items-center gap-1 ${
                          confirmDeleteId === r.id
                            ? 'bg-crimson-900 border-rose-300 text-white'
                            : 'pv-btn-ghost text-rose-200'
                        }`}
                      >
                        <Trash2 className="w-3 h-3" aria-hidden="true" />
                        <span>{confirmDeleteId === r.id ? '確認刪除' : '刪除'}</span>
                      </button>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setExpandedClaimsId((curr) => (curr === r.id ? null : r.id))}
                  className="w-full min-h-[34px] px-2.5 py-1 rounded-lg bg-black/30 border border-white/10 text-[11px] text-[#cfdcd5] flex items-center justify-between gap-2"
                >
                  <span>已領取玩家（{rClaims.length} 人）</span>
                  {claimsOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </button>

                {claimsOpen && (
                  <div className="rounded-lg bg-black/35 p-2 space-y-1 text-[11px]">
                    {rClaims.length === 0 ? (
                      <div className="text-[#9eb4aa]">尚無玩家答對領取。</div>
                    ) : (
                      rClaims.map((c) => (
                        <div key={`${c.cardSerial}-${c.riddleId}`} className="flex items-center justify-between gap-2">
                          <span className="font-mono text-gold-200">
                            {c.cardSerial} {c.playerName}
                          </span>
                          <span className="text-[#9eb4aa] font-mono tabular-nums">
                            {formatClockHMS(c.claimedAtMs)}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {isCommand && claims.length > 0 && (
        <button
          type="button"
          disabled={busyKey === 'clear-claims'}
          onClick={() => void handleClearClaims()}
          className={`w-full min-h-[40px] px-3 py-2 rounded-xl text-[11px] font-extrabold border ${
            confirmClearClaims
              ? 'bg-crimson-900 border-rose-300 text-white'
              : 'pv-btn-ghost text-rose-200'
          }`}
        >
          {confirmClearClaims ? '⚠️ 再點一次確認清空所有玩家暗號領取紀錄' : '🧹 清空暗號領取紀錄（彩排重設）'}
        </button>
      )}
    </div>
  );
};
