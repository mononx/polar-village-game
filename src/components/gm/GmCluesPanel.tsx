import React, { useEffect, useMemo, useState } from 'react';
import { audioFX } from '../../lib/audio';
import type { LiveClockState } from '../../lib/gameClock';
import type { LiveConnectionStatus, StaffCloudRole } from '../../lib/liveSync';
import {
  TEST_TASK_T000_ID,
  generateMissionId,
  normalizeVerificationCode,
  parseAllowedCardsCsv,
  resolveEffectiveGameRound,
  type GmPlotMission,
  type PlayerPlotRecord,
  type PlotConfig,
  type PlotTargetScope,
} from '../../lib/personalPlot';
import {
  clearAllPlotUnlocksInCloud,
  deleteGmPlotMissionInCloud,
  saveGmPlotMissionInCloud,
  seedDemoPlotMissionsInCloud,
  setFinalClueOpenInCloud,
  setPlotRoundOverrideInCloud,
} from '../../lib/personalPlotGm';
import { resetPlayerCardBindingInCloud } from '../../lib/playerIdentity';
import { GmSecretScriptsSection } from './GmSecretScriptsSection';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cloud,
  Copy,
  Edit3,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';

export interface GmCluesPanelProps {
  syncConfigured: boolean;
  liveStatus: LiveConnectionStatus;
  cloudRole: StaffCloudRole;
  roleShortTag: string;
  serverTimeOffsetMs: number;
  twistUnlocked: boolean;
  clock: LiveClockState;
  config: PlotConfig;
  gmMissions: GmPlotMission[];
  playerRecords: PlayerPlotRecord[];
  syncError: string;
  onOpenCloudLogin: () => void;
  onToast?: (msg: string) => void;
}

interface MissionDraftForm {
  id: string;
  isNew: boolean;
  title: string;
  subtitle: string;
  minRound: 1 | 2 | 3 | 4;
  targetScope: PlotTargetScope;
  allowedCardsCsv: string;
  verificationCode: string;
  requiresFinalOpen: boolean;
  requiresTwist: boolean;
  clueTag: string;
  clueTitle: string;
  clueBody: string;
  order: number;
  active: boolean;
}

function createEmptyDraft(nextOrder: number): MissionDraftForm {
  return {
    id: generateMissionId('m'),
    isNew: true,
    title: '',
    subtitle: '',
    minRound: 1,
    targetScope: 'all',
    allowedCardsCsv: '',
    verificationCode: '',
    requiresFinalOpen: false,
    requiresTwist: false,
    clueTag: '個人線索',
    clueTitle: '',
    clueBody: '',
    order: nextOrder,
    active: true,
  };
}

function draftFromMission(m: GmPlotMission): MissionDraftForm {
  return {
    id: m.id,
    isNew: false,
    title: m.title,
    subtitle: m.subtitle,
    minRound: m.minRound,
    targetScope: m.targetScope,
    allowedCardsCsv: m.allowedCardsCsv,
    verificationCode: m.verificationCode,
    requiresFinalOpen: m.requiresFinalOpen,
    requiresTwist: m.targetScope === 'red' || m.targetScope === 'blue' ? true : m.requiresTwist,
    clueTag: m.clueTag,
    clueTitle: m.clueTitle,
    clueBody: m.clueBody,
    order: m.order,
    active: m.active,
  };
}

function formatClockHMS(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '—';
  return new Date(ms).toTimeString().slice(0, 8);
}

function formatScopeLabel(m: GmPlotMission): string {
  if (m.targetScope === 'all') return '全體村民';
  if (m.targetScope === 'red') return '🔴 紅隊專屬';
  if (m.targetScope === 'blue') return '🔵 藍隊專屬';
  const count = parseAllowedCardsCsv(m.allowedCardsCsv).length;
  return `指定 ${count} 人`;
}

export const GmCluesPanel: React.FC<GmCluesPanelProps> = ({
  syncConfigured,
  liveStatus,
  cloudRole,
  roleShortTag,
  serverTimeOffsetMs,
  twistUnlocked,
  clock,
  config,
  gmMissions,
  playerRecords,
  syncError,
  onOpenCloudLogin,
  onToast,
}) => {
  const [subTab, setSubTab] = useState<'missions' | 'unlocks' | 'scripts'>('missions');
  const [editingDraft, setEditingDraft] = useState<MissionDraftForm | null>(null);
  const [previewClueIds, setPreviewClueIds] = useState<Record<string, boolean>>({});
  const [expandedCardSerial, setExpandedCardSerial] = useState<string | null>(null);
  const [missionFilterId, setMissionFilterId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string>('');
  const [confirmFinalToggle, setConfirmFinalToggle] = useState<boolean>(false);
  const [confirmDeleteMissionId, setConfirmDeleteMissionId] = useState<string | null>(null);
  const [confirmClearUnlocks, setConfirmClearUnlocks] = useState<boolean>(false);

  const isCommand = cloudRole === 'command';

  useEffect(() => {
    if (!confirmFinalToggle) return;
    const id = window.setTimeout(() => setConfirmFinalToggle(false), 4000);
    return () => window.clearTimeout(id);
  }, [confirmFinalToggle]);

  useEffect(() => {
    if (!confirmDeleteMissionId) return;
    const id = window.setTimeout(() => setConfirmDeleteMissionId(null), 4000);
    return () => window.clearTimeout(id);
  }, [confirmDeleteMissionId]);

  useEffect(() => {
    if (!confirmClearUnlocks) return;
    const id = window.setTimeout(() => setConfirmClearUnlocks(false), 4000);
    return () => window.clearTimeout(id);
  }, [confirmClearUnlocks]);

  const clockRound = useMemo(
    () => resolveEffectiveGameRound(clock, twistUnlocked, 0),
    [clock, twistUnlocked],
  );
  const effectiveRound = useMemo(
    () => resolveEffectiveGameRound(clock, twistUnlocked, config.currentRoundOverride),
    [clock, twistUnlocked, config.currentRoundOverride],
  );

  const missionUnlockCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of playerRecords) {
      for (const c of r.clues) {
        map.set(c.missionId, (map.get(c.missionId) ?? 0) + 1);
      }
    }
    return map;
  }, [playerRecords]);

  const unlockStats = useMemo(() => {
    let totalClues = 0;
    let unlockedPlayers = 0;
    for (const r of playerRecords) {
      if (r.clues.length > 0) {
        unlockedPlayers += 1;
        totalClues += r.clues.length;
      }
    }
    return { unlockedPlayers, totalClues };
  }, [playerRecords]);

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return playerRecords.filter((r) => {
      if (missionFilterId !== 'all' && !r.clues.some((c) => c.missionId === missionFilterId)) {
        return false;
      }
      if (q) {
        const hay = `${r.cardSerial} ${r.playerName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [playerRecords, missionFilterId, searchQuery]);

  if (!syncConfigured) {
    return (
      <div className="rounded-2xl pv-twist-well border border-amber-400/45 p-4 space-y-2 text-xs text-center">
        <div className="font-serif text-sm font-extrabold text-gold-200">
          尚未設定 Firebase 雲端資料庫
        </div>
        <p className="text-[#d3c1cf] leading-relaxed">
          接駁 Firebase Realtime Database 後，即可從總控台即時管理個人任務驗證碼、開放最終線索兌換與查看玩家解鎖進度。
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
            為保障劇本內容與線索驗證碼機密，個人劇情管理及玩家解鎖紀錄僅開放予已登入的總控或關主查看。
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            audioFX.playTick();
            onOpenCloudLogin();
          }}
          className="w-full min-h-[48px] py-2.5 px-3 rounded-xl pv-btn-brass font-extrabold text-xs flex items-center justify-center gap-1.5"
        >
          <Cloud className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>☁️ 登入關主／總控帳號查看個人劇情</span>
        </button>
      </div>
    );
  }

  const handleToggleFinalClue = async () => {
    if (!isCommand) return;
    if (!confirmFinalToggle) {
      audioFX.playWarningTick();
      setConfirmFinalToggle(true);
      return;
    }
    setConfirmFinalToggle(false);
    const nextOpen = !config.finalClueOpen;
    setBusyKey('final-toggle');
    setLocalError('');
    const res = await setFinalClueOpenInCloud({
      open: nextOpen,
      updatedAtMs: Date.now() + serverTimeOffsetMs,
      updatedBy: roleShortTag,
    });
    setBusyKey(null);
    if (res.ok) {
      if (nextOpen) {
        audioFX.playVictory();
        onToast?.('✅ 確認已開放最終線索兌換，不會自動派發給玩家！');
      } else {
        audioFX.playTick();
        onToast?.('🔒 已關閉最終線索兌換');
      }
    } else {
      audioFX.playError();
      setLocalError(res.error);
      onToast?.(res.error);
    }
  };

  const handleRoundOverride = async (val: 0 | 1 | 2 | 3 | 4) => {
    if (!isCommand || config.currentRoundOverride === val) return;
    audioFX.playTick();
    setBusyKey(`round:${val}`);
    setLocalError('');
    const res = await setPlotRoundOverrideInCloud({
      roundOverride: val,
      updatedAtMs: Date.now() + serverTimeOffsetMs,
      updatedBy: roleShortTag,
    });
    setBusyKey(null);
    if (res.ok) {
      onToast?.(val === 0 ? '⏱️ 線索回合已改回跟隨全場計時' : `✅ 已手動放行至第 ${val} 回合線索`);
    } else {
      audioFX.playError();
      setLocalError(res.error);
      onToast?.(res.error);
    }
  };

  const handleSeedDemo = async () => {
    if (!isCommand) return;
    audioFX.playTick();
    setBusyKey('seed-demo');
    setLocalError('');
    const res = await seedDemoPlotMissionsInCloud({
      updatedAtMs: Date.now() + serverTimeOffsetMs,
      updatedBy: roleShortTag,
    });
    setBusyKey(null);
    if (res.ok) {
      audioFX.playVictory();
      onToast?.('✨ 已載入 4 個 R1–R4 示範任務範本（可隨時編輯內容）！');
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
    setBusyKey('save-mission');
    setLocalError('');
    const res = await saveGmPlotMissionInCloud({
      id: editingDraft.id,
      title: editingDraft.title,
      subtitle: editingDraft.subtitle,
      minRound: editingDraft.minRound,
      targetScope: editingDraft.targetScope,
      allowedCardsCsv: editingDraft.allowedCardsCsv,
      verificationCode: editingDraft.verificationCode,
      requiresFinalOpen: editingDraft.requiresFinalOpen,
      requiresTwist: editingDraft.requiresTwist,
      clueTag: editingDraft.clueTag,
      clueTitle: editingDraft.clueTitle,
      clueBody: editingDraft.clueBody,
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
      onToast?.(`✅ 已發布任務「${savedTitle}」（已建立 ${res.vaultEntryCount} 筆加密資格碼）`);
    } else {
      audioFX.playError();
      setLocalError(res.error);
      onToast?.(res.error);
    }
  };

  const handleToggleMissionActive = async (m: GmPlotMission) => {
    if (!isCommand) return;
    audioFX.playTick();
    setBusyKey(`toggle:${m.id}`);
    setLocalError('');
    const res = await saveGmPlotMissionInCloud({
      ...m,
      active: !m.active,
      updatedAtMs: Date.now() + serverTimeOffsetMs,
      updatedBy: roleShortTag,
    });
    setBusyKey(null);
    if (res.ok) {
      onToast?.(!m.active ? `✅ 已啟用任務「${m.title}」` : `⏸ 已暫停任務「${m.title}」`);
    } else {
      audioFX.playError();
      setLocalError(res.error);
      onToast?.(res.error);
    }
  };

  const handleDeleteMission = async (m: GmPlotMission) => {
    if (!isCommand) return;
    if (confirmDeleteMissionId !== m.id) {
      audioFX.playWarningTick();
      setConfirmDeleteMissionId(m.id);
      return;
    }
    setConfirmDeleteMissionId(null);
    setBusyKey(`del:${m.id}`);
    setLocalError('');
    const res = await deleteGmPlotMissionInCloud(m.id);
    setBusyKey(null);
    if (res.ok) {
      audioFX.playTick();
      onToast?.(`已刪除任務「${m.title}」`);
    } else {
      audioFX.playError();
      setLocalError(res.error);
      onToast?.(res.error);
    }
  };

  const handleClearUnlocksTap = async () => {
    if (!isCommand) return;
    if (!confirmClearUnlocks) {
      audioFX.playWarningTick();
      setConfirmClearUnlocks(true);
      return;
    }
    setConfirmClearUnlocks(false);
    setBusyKey('clear-unlocks');
    setLocalError('');
    const res = await clearAllPlotUnlocksInCloud();
    setBusyKey(null);
    if (res.ok) {
      audioFX.playTick();
      setExpandedCardSerial(null);
      onToast?.('已清空雲端全部玩家線索解鎖紀錄');
    } else {
      audioFX.playError();
      setLocalError(res.error);
      onToast?.(res.error);
    }
  };

  const handleResetDeviceBinding = async (cardSerial: string) => {
    if (!isCommand) return;
    audioFX.playTick();
    setBusyKey(`unbind:${cardSerial}`);
    setLocalError('');
    const res = await resetPlayerCardBindingInCloud(cardSerial);
    setBusyKey(null);
    if (res.ok) {
      onToast?.(`🔓 已解除 ${cardSerial} 的原有裝置綁定，該玩家現可重新綁定手機`);
    } else {
      audioFX.playError();
      setLocalError(res.error);
      onToast?.(res.error);
    }
  };

  const copyCode = async (code: string) => {
    audioFX.playTick();
    try {
      await navigator.clipboard.writeText(code);
      onToast?.(`已複製驗證碼 ${code}`);
    } catch {
      onToast?.('複製失敗，請長按驗證碼手動複製');
    }
  };

  return (
    <div className="space-y-3 text-xs">
      {/* Live Cloud Sync Strip */}
      <div className="rounded-xl bg-emerald-950/70 border border-emerald-400/45 px-3 py-2 flex items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-1.5 font-bold text-emerald-200 min-w-0">
          <span
            aria-hidden="true"
            className={`w-2 h-2 rounded-full shrink-0 ${
              liveStatus === 'offline' ? 'bg-amber-400' : 'bg-emerald-400 pv-live-dot'
            }`}
          />
          <span className="truncate">
            {liveStatus === 'offline'
              ? '雲端訊號重連中，恢復後自動同步'
              : isCommand
              ? '總控管理模式（加密線索庫即時同步）'
              : '關主檢視模式（可查看驗證碼與解鎖進度）'}
          </span>
        </div>
        <span className="px-2 py-0.5 rounded-full bg-black/35 border border-emerald-400/40 font-mono tabular-nums font-extrabold text-emerald-100 shrink-0 whitespace-nowrap">
          目前 R{effectiveRound}
        </span>
      </div>

      {(syncError || localError) && (
        <div
          role="alert"
          className="rounded-xl bg-crimson-900/80 border border-rose-400/50 px-3 py-2 text-[11px] font-bold text-rose-100 text-center"
        >
          {localError || syncError}
        </div>
      )}

      {/* Hero Card: Final Clue Redemption Switch + Round Gate Control */}
      <div className="rounded-2xl pv-twist-well border border-gold-400/45 p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="font-extrabold text-gold-200 flex items-center gap-1.5">
            <KeyRound className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
            <span>🗝️ 最終線索兌換開關</span>
          </div>
          <span
            className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border whitespace-nowrap ${
              config.finalClueOpen
                ? 'bg-emerald-950/85 border-emerald-400/60 text-emerald-200'
                : 'bg-black/45 border-amber-400/45 text-amber-200'
            }`}
          >
            {config.finalClueOpen ? '🔓 已開放兌換（不會自動派發）' : '🔒 尚未開放兌換'}
          </span>
        </div>

        <p className="text-[11px] text-[#d5c3d1] leading-relaxed">
          開放後僅允許已到達最終回合且持有正確驗證碼的玩家主動兌換，系統絕不會自動派發給玩家。
        </p>

        {isCommand ? (
          <button
            type="button"
            disabled={busyKey === 'final-toggle'}
            onClick={() => void handleToggleFinalClue()}
            className={`w-full min-h-[48px] px-3 py-2.5 rounded-xl font-extrabold text-xs border flex items-center justify-center gap-1.5 transition-colors active:scale-[0.98] disabled:opacity-50 ${
              confirmFinalToggle
                ? 'bg-amber-400 border-amber-200 text-pine-950 shadow-lg'
                : config.finalClueOpen
                ? 'pv-btn-ghost border-rose-400/55 text-rose-200'
                : 'pv-btn-brass'
            }`}
          >
            {config.finalClueOpen ? (
              <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
            ) : (
              <Unlock className="w-4 h-4 shrink-0" aria-hidden="true" />
            )}
            <span>
              {busyKey === 'final-toggle'
                ? '正在更新雲端狀態…'
                : confirmFinalToggle
                ? config.finalClueOpen
                  ? '⚠️ 再點一次確認關閉最終線索兌換'
                  : '⚠️ 再點一次確認開放最終線索兌換（不自動派發）'
                : config.finalClueOpen
                ? '🔒 關閉最終線索兌換'
                : '🔓 開放最終線索兌換'}
            </span>
          </button>
        ) : (
          <div className="rounded-xl bg-black/35 border border-white/10 px-3 py-2 text-[11px] font-bold text-sky-200 text-center">
            🔒 最終線索兌換開關由總控統一控制
          </div>
        )}

        {/* Command-only Round Override Controls */}
        {isCommand && (
          <div className="pt-1.5 border-t border-white/10 space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-bold text-[#d5c3d1]">
              <span>線索回合放行門檻</span>
              <span className="font-mono text-gold-300">目前有效：第 {effectiveRound} 回合</span>
            </div>
            <div className="grid grid-cols-5 gap-1 p-1 rounded-xl bg-black/35" role="group" aria-label="線索回合放行">
              {(
                [
                  { id: 0, label: `跟隨(R${clockRound})` },
                  { id: 1, label: 'R1' },
                  { id: 2, label: 'R2' },
                  { id: 3, label: 'R3' },
                  { id: 4, label: 'R4' },
                ] as const
              ).map((opt) => {
                const active = config.currentRoundOverride === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={busyKey?.startsWith('round:')}
                    aria-pressed={active}
                    onClick={() => void handleRoundOverride(opt.id)}
                    className={`min-h-[44px] px-1 py-1.5 rounded-lg text-[10.5px] font-extrabold border whitespace-nowrap transition-colors ${
                      active
                        ? 'pv-btn-brass'
                        : 'bg-transparent border-transparent text-[#cbb8c6] hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* 3-Tab Switcher: Mission Manager vs Player Unlock Log vs Tool-H Secret Scripts */}
      <div className="grid grid-cols-3 gap-1 p-1 rounded-xl pv-twist-well" role="tablist" aria-label="個人劇情功能切換">
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'missions'}
          onClick={() => {
            audioFX.playTick();
            setSubTab('missions');
          }}
          className={`min-h-[44px] py-2 px-1 rounded-lg text-[11px] font-extrabold border whitespace-nowrap transition-colors ${
            subTab === 'missions'
              ? 'pv-btn-brass'
              : 'bg-transparent border-transparent text-[#d3c1cf] hover:text-white'
          }`}
        >
          📋 任務 ({gmMissions.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'unlocks'}
          onClick={() => {
            audioFX.playTick();
            setSubTab('unlocks');
          }}
          className={`min-h-[44px] py-2 px-1 rounded-lg text-[11px] font-extrabold border whitespace-nowrap transition-colors ${
            subTab === 'unlocks'
              ? 'pv-btn-brass'
              : 'bg-transparent border-transparent text-[#d3c1cf] hover:text-white'
          }`}
        >
          📊 紀錄 ({unlockStats.totalClues})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'scripts'}
          onClick={() => {
            audioFX.playTick();
            setSubTab('scripts');
          }}
          className={`min-h-[44px] py-2 px-1 rounded-lg text-[11px] font-extrabold border whitespace-nowrap transition-colors ${
            subTab === 'scripts'
              ? 'pv-btn-brass'
              : 'bg-transparent border-transparent text-[#d3c1cf] hover:text-white'
          }`}
        >
          🔐 幕後劇本
        </button>
      </div>

      {/* TAB 1: Mission & Encrypted Clue Manager */}
      {subTab === 'missions' && (
        <div className="space-y-3">
          {isCommand && !editingDraft && (
            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                onClick={() => {
                  audioFX.playTick();
                  setLocalError('');
                  const nextOrder =
                    gmMissions.reduce((max, m) => Math.max(max, m.order), 0) + 1;
                  setEditingDraft(createEmptyDraft(nextOrder));
                }}
                className="flex-1 min-h-[46px] px-3.5 py-2 rounded-xl pv-btn-brass font-extrabold text-xs flex items-center justify-center gap-1.5"
              >
                <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>＋ 新增任務與線索</span>
              </button>
              {gmMissions.length === 0 && (
                <button
                  type="button"
                  disabled={busyKey === 'seed-demo'}
                  onClick={() => void handleSeedDemo()}
                  className="flex-1 min-h-[46px] px-3.5 py-2 rounded-xl pv-btn-ghost border-gold-400/45 text-gold-200 font-extrabold text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>
                    {busyKey === 'seed-demo'
                      ? '正在載入範本…'
                      : '✨ 一鍵載入示範任務範本（含 R1–R4 及最終反轉線索）'}
                  </span>
                </button>
              )}
            </div>
          )}

          {/* Inline Create / Edit Form (Command-only) */}
          {isCommand && editingDraft && (
            <form
              onSubmit={(e) => void handleSaveDraft(e)}
              aria-labelledby="gm-mission-form-title"
              className="rounded-2xl pv-twist-well border border-gold-400/60 p-3.5 space-y-3 pv-pop-in"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 id="gm-mission-form-title" className="font-serif text-sm font-extrabold text-gold-200">
                  {editingDraft.isNew ? '✨ 新增個人劇情任務' : '✏️ 編輯任務與線索'}
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    audioFX.playTick();
                    setEditingDraft(null);
                  }}
                  aria-label="關閉編輯視窗"
                  className="w-11 h-11 rounded-xl pv-btn-ghost flex items-center justify-center text-[#d3c1cf]"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              <div className="space-y-1">
                <label htmlFor="gm-plot-title" className="block text-[11px] font-extrabold text-gold-200">
                  任務名稱 *
                </label>
                <input
                  id="gm-plot-title"
                  type="text"
                  required
                  maxLength={80}
                  value={editingDraft.title}
                  onChange={(e) => setEditingDraft({ ...editingDraft, title: e.target.value })}
                  placeholder="例如：第二回合・指定村民秘密委託"
                  className="w-full min-h-[46px] px-3 py-2 rounded-xl bg-black/40 border border-white/20 text-base sm:text-xs font-bold text-[#f5f3ea] focus:outline-none focus:border-gold-300"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="gm-plot-subtitle" className="block text-[11px] font-extrabold text-gold-200">
                  玩家端任務簡介（只顯示指示，不含線索內容）
                </label>
                <input
                  id="gm-plot-subtitle"
                  type="text"
                  maxLength={200}
                  value={editingDraft.subtitle}
                  onChange={(e) => setEditingDraft({ ...editingDraft, subtitle: e.target.value })}
                  placeholder="例如：完成現場關主核對後領取驗證碼"
                  className="w-full min-h-[46px] px-3 py-2 rounded-xl bg-black/40 border border-white/20 text-base sm:text-xs text-[#f5f3ea] focus:outline-none focus:border-gold-300"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="gm-plot-code" className="block text-[11px] font-extrabold text-gold-200">
                  現場任務驗證碼 *（自動轉大寫及去空白）
                </label>
                <input
                  id="gm-plot-code"
                  type="text"
                  required
                  autoCorrect="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  maxLength={64}
                  value={editingDraft.verificationCode}
                  onChange={(e) =>
                    setEditingDraft({ ...editingDraft, verificationCode: e.target.value })
                  }
                  placeholder="例如 SNOW-101"
                  className="w-full min-h-[46px] px-3 py-2 rounded-xl bg-black/40 border border-gold-500/45 font-mono text-base sm:text-xs font-bold text-gold-200 focus:outline-none focus:border-gold-300"
                />
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] font-extrabold text-gold-200">最快可領取回合 *</div>
                <div className="grid grid-cols-4 gap-1.5">
                  {([1, 2, 3, 4] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      aria-pressed={editingDraft.minRound === r}
                      onClick={() => {
                        audioFX.playTick();
                        setEditingDraft({ ...editingDraft, minRound: r });
                      }}
                      className={`min-h-[44px] rounded-xl border text-xs font-extrabold ${
                        editingDraft.minRound === r
                          ? 'pv-btn-brass'
                          : 'pv-btn-ghost text-[#d3c1cf]'
                      }`}
                    >
                      R{r}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] font-extrabold text-gold-200">適用對象資格 *</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { id: 'all', label: '全體村民' },
                      { id: 'cards', label: '指定村民證號' },
                      { id: 'red', label: '🔴 紅隊專屬' },
                      { id: 'blue', label: '🔵 藍隊專屬' },
                    ] as const
                  ).map((sc) => (
                    <button
                      key={sc.id}
                      type="button"
                      aria-pressed={editingDraft.targetScope === sc.id}
                      onClick={() => {
                        audioFX.playTick();
                        setEditingDraft({
                          ...editingDraft,
                          targetScope: sc.id,
                          requiresTwist:
                            sc.id === 'red' || sc.id === 'blue' ? true : editingDraft.requiresTwist,
                        });
                      }}
                      className={`min-h-[44px] px-2 py-1.5 rounded-xl border text-xs font-extrabold ${
                        editingDraft.targetScope === sc.id
                          ? 'pv-btn-brass'
                          : 'pv-btn-ghost text-[#d3c1cf]'
                      }`}
                    >
                      {sc.label}
                    </button>
                  ))}
                </div>
              </div>

              {editingDraft.targetScope === 'cards' && (
                <div className="space-y-1">
                  <label htmlFor="gm-plot-cards" className="block text-[11px] font-extrabold text-gold-200">
                    允許領取之村民證編號 *（逗號分隔）
                  </label>
                  <input
                    id="gm-plot-cards"
                    type="text"
                    required
                    autoCorrect="off"
                    autoCapitalize="characters"
                    spellCheck={false}
                    value={editingDraft.allowedCardsCsv}
                    onChange={(e) =>
                      setEditingDraft({ ...editingDraft, allowedCardsCsv: e.target.value })
                    }
                    placeholder="例如：PV-03, PV-07"
                    className="w-full min-h-[46px] px-3 py-2 rounded-xl bg-black/40 border border-gold-500/45 font-mono text-base sm:text-xs font-bold text-gold-200 focus:outline-none focus:border-gold-300"
                  />
                  <div className="text-[11px] text-emerald-300 font-bold">
                    已識別有效證號：{parseAllowedCardsCsv(editingDraft.allowedCardsCsv).join('、') || '尚無'}
                  </div>
                </div>
              )}

              <div className="space-y-1.5 pt-1">
                <label className="flex items-center gap-2 min-h-[44px] rounded-xl bg-black/30 px-3 py-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editingDraft.requiresFinalOpen}
                    onChange={(e) =>
                      setEditingDraft({ ...editingDraft, requiresFinalOpen: e.target.checked })
                    }
                    className="accent-[#dfb860] w-4 h-4 shrink-0"
                  />
                  <span className="font-bold text-[#f5f3ea]">🗝️ 須 GM 開啟「最終線索兌換」後才可領取</span>
                </label>

                <label className="flex items-center gap-2 min-h-[44px] rounded-xl bg-black/30 px-3 py-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={editingDraft.targetScope === 'red' || editingDraft.targetScope === 'blue'}
                    checked={
                      editingDraft.targetScope === 'red' || editingDraft.targetScope === 'blue'
                        ? true
                        : editingDraft.requiresTwist
                    }
                    onChange={(e) =>
                      setEditingDraft({ ...editingDraft, requiresTwist: e.target.checked })
                    }
                    className="accent-[#dfb860] w-4 h-4 shrink-0 disabled:opacity-60"
                  />
                  <span className="font-bold text-[#f5f3ea]">
                    ⚡ 僅於第三回合真相揭曉後顯示（防劇透保護）
                  </span>
                </label>

                <label className="flex items-center gap-2 min-h-[44px] rounded-xl bg-black/30 px-3 py-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editingDraft.active}
                    onChange={(e) => setEditingDraft({ ...editingDraft, active: e.target.checked })}
                    className="accent-[#dfb860] w-4 h-4 shrink-0"
                  />
                  <span className="font-bold text-[#f5f3ea]">✅ 啟用此任務（停用時不可驗證領取）</span>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div className="space-y-1">
                  <label htmlFor="gm-plot-tag" className="block text-[11px] font-extrabold text-gold-200">
                    線索卡標籤
                  </label>
                  <input
                    id="gm-plot-tag"
                    type="text"
                    maxLength={24}
                    value={editingDraft.clueTag}
                    onChange={(e) => setEditingDraft({ ...editingDraft, clueTag: e.target.value })}
                    placeholder="例如：專屬密訊"
                    className="w-full min-h-[46px] px-3 py-2 rounded-xl bg-black/40 border border-white/20 text-base sm:text-xs font-bold text-[#f5f3ea] focus:outline-none focus:border-gold-300"
                  />
                </div>
                <div className="sm:col-span-2 space-y-1">
                  <label htmlFor="gm-plot-clue-title" className="block text-[11px] font-extrabold text-gold-200">
                    線索卡標題 *
                  </label>
                  <input
                    id="gm-plot-clue-title"
                    type="text"
                    required
                    maxLength={80}
                    value={editingDraft.clueTitle}
                    onChange={(e) =>
                      setEditingDraft({ ...editingDraft, clueTitle: e.target.value })
                    }
                    placeholder="驗證成功後顯示的線索標題"
                    className="w-full min-h-[46px] px-3 py-2 rounded-xl bg-black/40 border border-white/20 text-base sm:text-xs font-bold text-[#f5f3ea] focus:outline-none focus:border-gold-300"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label htmlFor="gm-plot-clue-body" className="block text-[11px] font-extrabold text-gold-200">
                  線索卡正文 *（只放加密 Vault，未驗證前玩家端讀不到）
                </label>
                <textarea
                  id="gm-plot-clue-body"
                  required
                  rows={4}
                  maxLength={2000}
                  value={editingDraft.clueBody}
                  onChange={(e) => setEditingDraft({ ...editingDraft, clueBody: e.target.value })}
                  placeholder="輸入玩家解鎖後可見的詳細劇情線索內容…"
                  className="w-full px-3 py-2.5 rounded-xl bg-black/40 border border-white/20 text-base sm:text-xs text-[#f5f3ea] leading-relaxed focus:outline-none focus:border-gold-300"
                />
              </div>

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
                  disabled={busyKey === 'save-mission'}
                  className="flex-1 min-h-[48px] px-4 py-2 rounded-xl pv-btn-brass font-extrabold text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{busyKey === 'save-mission' ? '加密寫入雲端中…' : '💾 儲存並發布至雲端'}</span>
                </button>
              </div>
            </form>
          )}

          {/* Mission List */}
          {gmMissions.length === 0 ? (
            <div className="rounded-2xl pv-twist-well border border-white/10 p-5 text-center space-y-1.5 text-[#cbb8c6]">
              <div className="font-bold text-gold-200">尚未建立任何個人劇情任務</div>
              <div className="text-[11px] leading-relaxed">
                {isCommand
                  ? '可點擊上方「✨ 一鍵載入示範任務範本」先測試 R1–R4 全流程，再隨時修改成正式劇情！'
                  : '請等待總控建立或載入個人劇情任務。'}
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              {gmMissions.map((m) => {
                const unlockedCount = missionUnlockCounts.get(m.id) ?? 0;
                const isPreviewOpen = Boolean(previewClueIds[m.id]);
                const normalizedCode = normalizeVerificationCode(m.verificationCode);

                return (
                  <div
                    key={m.id}
                    className={`rounded-2xl pv-twist-well border p-3.5 space-y-2.5 ${
                      m.active ? 'border-gold-500/35' : 'border-white/15 opacity-75'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-1 flex-wrap text-[10px] font-extrabold">
                          <span className="px-2 py-0.5 rounded bg-gold-400/20 border border-gold-400/50 text-gold-200 font-mono">
                            R{m.minRound}+
                          </span>
                          <span className="px-2 py-0.5 rounded bg-black/35 border border-white/15 text-[#f5f3ea]">
                            {formatScopeLabel(m)}
                          </span>
                          {m.requiresFinalOpen && (
                            <span className="px-2 py-0.5 rounded bg-amber-950/80 border border-amber-400/50 text-amber-200">
                              🗝️ 需開放最終兌換
                            </span>
                          )}
                          {m.requiresTwist && (
                            <span className="px-2 py-0.5 rounded bg-crimson-900/80 border border-rose-400/45 text-rose-100">
                              ⚡ 下半場
                            </span>
                          )}
                          {!m.active && (
                            <span className="px-2 py-0.5 rounded bg-black/50 border border-white/20 text-[#9e8d9a]">
                              已停用
                            </span>
                          )}
                        </div>
                        <div className="font-serif text-sm font-extrabold text-gold-100 leading-snug">
                          {m.title}
                        </div>
                        {m.subtitle && (
                          <div className="text-[11px] text-[#cbb8c6] leading-snug">{m.subtitle}</div>
                        )}
                      </div>
                      <span className="px-2 py-0.5 rounded-full bg-emerald-950/80 border border-emerald-400/50 font-mono tabular-nums text-[10px] font-extrabold text-emerald-200 shrink-0 whitespace-nowrap">
                        已解鎖 {unlockedCount} 人
                      </span>
                    </div>

                    {m.targetScope === 'cards' && m.allowedCardsCsv && (
                      <div className="rounded-xl bg-black/30 border border-white/10 px-2.5 py-1.5 text-[11px] text-gold-200 font-mono">
                        限定證號：{m.allowedCardsCsv}
                      </div>
                    )}

                    {/* Verification Code Strip + Copy */}
                    <div className="rounded-xl bg-pine-950/85 border border-gold-500/35 px-3 py-1.5 flex items-center justify-between gap-2">
                      <div className="min-w-0 truncate">
                        <span className="text-[11px] text-[#9ec0b1]">驗證碼：</span>
                        <span className="font-mono font-extrabold text-xs text-gold-200 tracking-wider">
                          {normalizedCode || '—'}
                        </span>
                      </div>
                      {normalizedCode && (
                        <button
                          type="button"
                          onClick={() => void copyCode(normalizedCode)}
                          className="min-h-[44px] px-3 py-1 rounded-lg pv-btn-ghost text-[11px] font-extrabold text-gold-200 flex items-center gap-1 shrink-0"
                        >
                          <Copy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>複製</span>
                        </button>
                      )}
                    </div>

                    {/* Collapsible Clue Content Preview */}
                    <div className="space-y-2">
                      <button
                        type="button"
                        aria-expanded={isPreviewOpen}
                        onClick={() => {
                          audioFX.playTick();
                          setPreviewClueIds((prev) => ({ ...prev, [m.id]: !prev[m.id] }));
                        }}
                        className="w-full min-h-[44px] px-3 py-1.5 rounded-xl bg-black/30 border border-white/10 text-[11px] font-bold text-gold-200 flex items-center justify-between gap-2"
                      >
                        <span className="flex items-center gap-1.5">
                          {isPreviewOpen ? (
                            <EyeOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          ) : (
                            <Eye className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          )}
                          <span>{isPreviewOpen ? '收合線索內容預覽' : `👁️ 預覽線索：${m.clueTitle}`}</span>
                        </span>
                        {isPreviewOpen ? (
                          <ChevronUp className="w-4 h-4 shrink-0" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="w-4 h-4 shrink-0" aria-hidden="true" />
                        )}
                      </button>

                      {isPreviewOpen && (
                        <div className="rounded-xl bg-black/40 border border-gold-500/30 p-3 space-y-1.5 pv-pop-in">
                          <div className="flex items-center gap-1.5 text-[11px] font-extrabold text-gold-200">
                            {m.clueTag && (
                              <span className="px-1.5 py-0.5 rounded bg-gold-400/20 border border-gold-400/45">
                                {m.clueTag}
                              </span>
                            )}
                            <span>{m.clueTitle}</span>
                          </div>
                          <div className="text-xs text-[#ece2e8] whitespace-pre-wrap leading-relaxed">
                            {m.clueBody}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Command CRUD Actions */}
                    {isCommand && (
                      <div className="grid grid-cols-3 gap-1.5 pt-1 border-t border-white/10">
                        <button
                          type="button"
                          onClick={() => {
                            audioFX.playTick();
                            setLocalError('');
                            setEditingDraft(draftFromMission(m));
                          }}
                          className="min-h-[44px] px-2 py-1.5 rounded-xl pv-btn-ghost text-[11px] font-extrabold text-gold-200 flex items-center justify-center gap-1"
                        >
                          <Edit3 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>編輯</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyKey === `toggle:${m.id}`}
                          onClick={() => void handleToggleMissionActive(m)}
                          className="min-h-[44px] px-2 py-1.5 rounded-xl pv-btn-ghost text-[11px] font-extrabold text-[#e2d3df] disabled:opacity-50"
                        >
                          {m.active ? '暫停顯示' : '恢復啟用'}
                        </button>
                        <button
                          type="button"
                          disabled={busyKey === `del:${m.id}`}
                          onClick={() => void handleDeleteMission(m)}
                          className={`min-h-[44px] px-2 py-1.5 rounded-xl border text-[11px] font-extrabold flex items-center justify-center gap-1 transition-colors disabled:opacity-50 ${
                            confirmDeleteMissionId === m.id
                              ? 'bg-crimson-700 border-amber-300 text-white shadow'
                              : 'pv-btn-ghost border-rose-500/40 text-rose-200'
                          }`}
                        >
                          <Trash2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>{confirmDeleteMissionId === m.id ? '確認刪除' : '刪除'}</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: Player Clue Unlock Logs */}
      {subTab === 'unlocks' && (
        <div className="space-y-3">
          {/* 2-col KPI */}
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl pv-twist-well border-gold-500/35 p-2.5 text-center">
              <div className="text-[11px] font-bold text-[#d3c1cf]">
                已解鎖玩家（已綁定 {playerRecords.length}）
              </div>
              <div className="font-mono tabular-nums text-lg font-extrabold text-gold-200 mt-0.5">
                {unlockStats.unlockedPlayers}
                <span className="text-xs text-[#9e8d9a] font-bold"> / 30</span>
              </div>
            </div>
            <div className="rounded-xl pv-twist-well border-emerald-400/35 p-2.5 text-center">
              <div className="text-[11px] font-bold text-emerald-200">全場累計解鎖線索</div>
              <div className="font-mono tabular-nums text-lg font-extrabold text-emerald-100 mt-0.5">
                {unlockStats.totalClues} <span className="text-xs font-sans font-bold">張</span>
              </div>
            </div>
          </div>

          <search className="space-y-2">
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="按任務篩選解鎖紀錄">
              <button
                type="button"
                aria-pressed={missionFilterId === 'all'}
                onClick={() => {
                  audioFX.playTick();
                  setMissionFilterId('all');
                }}
                className={`min-h-[44px] px-3 py-1.5 rounded-xl text-[11px] font-extrabold border whitespace-nowrap ${
                  missionFilterId === 'all' ? 'pv-btn-brass' : 'pv-btn-ghost text-[#d3c1cf]'
                }`}
              >
                全部 ({playerRecords.length})
              </button>
              {gmMissions.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={missionFilterId === m.id}
                  onClick={() => {
                    audioFX.playTick();
                    setMissionFilterId(m.id);
                  }}
                  className={`min-h-[44px] px-3 py-1.5 rounded-xl text-[11px] font-extrabold border whitespace-nowrap ${
                    missionFilterId === m.id ? 'pv-btn-brass' : 'pv-btn-ghost text-[#d3c1cf]'
                  }`}
                >
                  R{m.minRound}·{m.title.slice(0, 8)} ({missionUnlockCounts.get(m.id) ?? 0})
                </button>
              ))}
              {missionUnlockCounts.has(TEST_TASK_T000_ID) &&
                !gmMissions.some((m) => m.id === TEST_TASK_T000_ID) && (
                  <button
                    type="button"
                    aria-pressed={missionFilterId === TEST_TASK_T000_ID}
                    onClick={() => {
                      audioFX.playTick();
                      setMissionFilterId(TEST_TASK_T000_ID);
                    }}
                    className={`min-h-[44px] px-3 py-1.5 rounded-xl text-[11px] font-extrabold border whitespace-nowrap ${
                      missionFilterId === TEST_TASK_T000_ID
                        ? 'pv-btn-brass'
                        : 'pv-btn-ghost text-[#d3c1cf]'
                    }`}
                  >
                    🧪 T000 測試任務 ({missionUnlockCounts.get(TEST_TASK_T000_ID) ?? 0})
                  </button>
                )}
            </div>

            <div className="space-y-1">
              <label htmlFor="gm-clue-player-search" className="block text-[11px] font-bold text-[#cbb8c6]">
                搜尋村民證編號或玩家姓名
              </label>
              <div className="relative flex items-center gap-1.5">
                <div className="relative flex-1 min-w-0">
                  <Search
                    className="w-4 h-4 text-[#9e8d9a] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="gm-clue-player-search"
                    type="search"
                    enterKeyHint="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="輸入證號或姓名篩選…"
                    className="w-full min-h-[44px] pl-9 pr-3 py-2 rounded-xl pv-twist-well border border-white/15 text-base sm:text-xs font-bold text-[#f5f3ea] placeholder:text-[#867682] focus:outline-none focus:border-gold-300"
                  />
                </div>
                {searchQuery && (
                  <button
                    type="button"
                    aria-label="清除搜尋"
                    onClick={() => setSearchQuery('')}
                    className="w-11 h-11 shrink-0 rounded-xl pv-btn-ghost flex items-center justify-center text-[#d3c1cf]"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
          </search>

          {filteredRecords.length === 0 ? (
            <div className="rounded-2xl pv-twist-well border border-white/10 p-5 text-center text-[#cbb8c6] space-y-1">
              <div className="font-bold text-gold-200">
                {playerRecords.length === 0 ? '尚無玩家綁定或解鎖線索' : '找不到符合條件的玩家紀錄'}
              </div>
              <div className="text-[11px]">
                玩家於「📖 線索簿（#/clues）」完成綁定及驗證後，解鎖紀錄便會即時顯示於此。
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              {filteredRecords.map((rec) => {
                const isOpen = expandedCardSerial === rec.cardSerial;
                return (
                  <div
                    key={rec.cardSerial}
                    className="rounded-2xl pv-twist-well border border-gold-500/30 overflow-hidden"
                  >
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => {
                        audioFX.playTick();
                        setExpandedCardSerial((curr) => (curr === rec.cardSerial ? null : rec.cardSerial));
                      }}
                      className="w-full min-h-[54px] p-3 text-left flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0 flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded-md bg-gold-400/20 border border-gold-400/50 font-mono text-[11px] font-extrabold text-gold-200 shrink-0">
                          {rec.cardSerial}
                        </span>
                        <span className="font-extrabold text-[13px] text-[#f5f3ea] truncate">
                          {rec.playerName}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="px-2 py-0.5 rounded-full bg-emerald-950/80 border border-emerald-400/45 font-mono tabular-nums text-[10px] font-extrabold text-emerald-200 whitespace-nowrap">
                          {rec.clues.length} 張線索
                        </span>
                        {isOpen ? (
                          <ChevronUp className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-[#cbb8c6] shrink-0" aria-hidden="true" />
                        )}
                      </div>
                    </button>

                    {isOpen && (
                      <div className="px-3 pb-3 pt-2 border-t border-white/10 space-y-2 pv-pop-in">
                        {rec.clues.length === 0 ? (
                          <div className="text-[11px] text-[#a896a4]">已綁定身分，尚未解鎖任何線索。</div>
                        ) : (
                          rec.clues.map((c) => (
                            <div
                              key={c.missionId}
                              className="rounded-xl bg-black/35 border border-white/10 p-2.5 space-y-1 text-[11px]"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-extrabold text-gold-200 truncate">{c.clueTitle}</span>
                                <span className="font-mono tabular-nums text-[10px] text-[#a896a4] shrink-0">
                                  R{c.unlockedRound} · {formatClockHMS(c.unlockedAtMs)}
                                </span>
                              </div>
                              <div className="text-[#cbb8c6]">來源任務：{c.missionTitle || c.missionId}</div>
                            </div>
                          ))
                        )}
                        {isCommand && (
                          <button
                            type="button"
                            disabled={busyKey === `unbind:${rec.cardSerial}`}
                            onClick={() => void handleResetDeviceBinding(rec.cardSerial)}
                            className="w-full min-h-[40px] py-1.5 px-3 rounded-xl pv-btn-ghost border border-sky-400/40 text-[11px] font-extrabold text-sky-200 flex items-center justify-center gap-1.5 disabled:opacity-50"
                          >
                            <Unlock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>
                              {busyKey === `unbind:${rec.cardSerial}`
                                ? '解除綁定中…'
                                : '🔓 解除此卡裝置綁定（方便更換手機）'}
                            </span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {isCommand && (
            <div className="pt-2 border-t border-white/10">
              <button
                type="button"
                disabled={busyKey === 'clear-unlocks' || playerRecords.length === 0}
                onClick={() => void handleClearUnlocksTap()}
                className={`w-full min-h-[44px] py-2 px-3 rounded-xl border text-xs font-extrabold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-45 ${
                  confirmClearUnlocks
                    ? 'bg-crimson-700 border-amber-300 text-white shadow'
                    : 'pv-btn-ghost border-rose-500/45 text-rose-200'
                }`}
              >
                <Trash2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {busyKey === 'clear-unlocks'
                    ? '清空中…'
                    : confirmClearUnlocks
                    ? '⚠️ 再點一次確認清空全部解鎖紀錄'
                    : '🧹 清空全部解鎖紀錄（彩排重設）'}
                </span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: Tool-H Secret Script Cards Manager */}
      {subTab === 'scripts' && (
        <GmSecretScriptsSection
          syncConfigured={syncConfigured}
          liveStatus={liveStatus}
          cloudRole={cloudRole}
          roleShortTag={roleShortTag}
          serverTimeOffsetMs={serverTimeOffsetMs}
          onOpenCloudLogin={onOpenCloudLogin}
          onToast={onToast}
        />
      )}
    </div>
  );
};
