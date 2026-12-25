import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Database,
  Lock,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Trash2,
  Unlock,
  Wrench,
} from 'lucide-react';
import { PHYSICAL_PUZZLES } from '../../data/physicalPuzzles';
import { audioFX } from '../../lib/audio';
import {
  gmClearPlayerRiddleClaimsInCloud,
  gmForceUnbindPlayerInCloud,
  gmGrantPlayerClueInCloud,
  gmReadRawPathInCloud,
  gmRemovePlayerClueInCloud,
  gmSetPlayerExposureAndJailInCloud,
  gmWriteRawPathInCloud,
  fetchPlayerDebugStateInCloud,
  setShowT000InCloud,
  type PlayerGodModeSnapshot,
} from '../../lib/gmGodMode';
import type { LiveConnectionStatus, StaffCloudRole } from '../../lib/liveSync';
import type { GmPlotMission } from '../../lib/personalPlot';
import { MAX_PLAYER_COUNT, OFFICIAL_CARD_RANGE_LABEL } from '../../lib/playerConfig';
import { JAIL_THRESHOLD } from '../../lib/snitchSystem';
import { resetPlayerSnitchInCloud } from '../../lib/snitchSystemGm';
import { PUZZLE_REGISTRY } from '../../puzzles/registry';

export interface GmDevModePanelProps {
  syncConfigured: boolean;
  liveStatus: LiveConnectionStatus;
  cloudRole: StaffCloudRole;
  cloudEmail?: string;
  serverTimeOffsetMs: number;
  showT000Entry: boolean;
  gmPlotMissions?: GmPlotMission[];
  onToast?: (msg: string) => void;
}

interface CluePresetOption {
  key: string;
  label: string;
  missionId: string;
  missionTitle: string;
  clueTitle: string;
  clueBody: string;
  clueTag: string;
}

const RAW_PATH_PRESETS = [
  'liveState',
  'gameSystem/devConfig',
  'players',
  'snitchSystem/exposures',
  'secretRiddles/gmList',
  'announcements',
] as const;

export const GmDevModePanel: React.FC<GmDevModePanelProps> = ({
  syncConfigured,
  liveStatus,
  cloudRole,
  cloudEmail = '',
  serverTimeOffsetMs,
  showT000Entry,
  gmPlotMissions = [],
  onToast,
}) => {
  const isAuthorized = !syncConfigured || cloudRole === 'command';

  const [playerInput, setPlayerInput] = useState('1');
  const [snapshot, setSnapshot] = useState<PlayerGodModeSnapshot | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const [confirmAction, setConfirmAction] = useState<string | null>(null);

  const [exposureDraft, setExposureDraft] = useState('0');
  const [clearExposedByOnSave, setClearExposedByOnSave] = useState(false);

  // Manual clue grant form
  const [selectedPresetKey, setSelectedPresetKey] = useState('custom');
  const [clueMissionId, setClueMissionId] = useState('gm_manual_clue');
  const [clueMissionTitle, setClueMissionTitle] = useState('總控手動補發');
  const [clueTitle, setClueTitle] = useState('');
  const [clueBody, setClueBody] = useState('');
  const [clueTag, setClueTag] = useState('總控補發');

  // Raw data inspector
  const [rawPath, setRawPath] = useState('gameSystem/devConfig');
  const [rawJsonText, setRawJsonText] = useState('');
  const [rawReadMeta, setRawReadMeta] = useState<string>('');
  const [rawFeedback, setRawFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  const serverTimeOffsetRef = useRef(serverTimeOffsetMs);
  serverTimeOffsetRef.current = serverTimeOffsetMs;

  useEffect(() => {
    if (!confirmAction) return;
    const id = window.setTimeout(() => setConfirmAction(null), 4500);
    return () => window.clearTimeout(id);
  }, [confirmAction]);

  const cluePresets = useMemo<CluePresetOption[]>(() => {
    const list: CluePresetOption[] = [];
    for (const p of PHYSICAL_PUZZLES) {
      if (p.autoClue) {
        list.push({
          key: `phys:${p.slug}`,
          label: `[${p.code}] ${p.title}`,
          missionId: p.autoClue.missionId,
          missionTitle: p.autoClue.missionTitle,
          clueTitle: p.autoClue.clueTitle,
          clueBody: p.autoClue.clueBody,
          clueTag: p.autoClue.clueTag,
        });
      } else {
        list.push({
          key: `phys:${p.slug}`,
          label: `[${p.code}] ${p.title}`,
          missionId: p.slug,
          missionTitle: `${p.code}・${p.title}`,
          clueTitle: `${p.code}・${p.title} 線索`,
          clueBody: p.postSolveClue || `${p.title} 完成線索（由總控手動補發）`,
          clueTag: p.category,
        });
      }
    }
    for (const w of PUZZLE_REGISTRY) {
      list.push({
        key: `web:${w.slug}`,
        label: `[網頁 ${w.code}] ${w.title}`,
        missionId: w.slug,
        missionTitle: `${w.code}・${w.title}`,
        clueTitle: `${w.code}・${w.title} 線索`,
        clueBody: w.postSolveClue || `${w.title} 完成線索（由總控手動補發）`,
        clueTag: w.category,
      });
    }
    for (const m of gmPlotMissions) {
      list.push({
        key: `plot:${m.id}`,
        label: `[劇情] ${m.title}`,
        missionId: m.id,
        missionTitle: m.title,
        clueTitle: m.clueTitle || m.title,
        clueBody: m.clueBody || '',
        clueTag: m.clueTag || '劇情線索',
      });
    }
    return list;
  }, [gmPlotMissions]);

  if (!isAuthorized) {
    return (
      <div className="rounded-2xl bg-crimson-950/80 border border-rose-400/50 p-4 text-xs text-rose-100 flex items-start gap-2.5">
        <Lock className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" aria-hidden="true" />
        <div className="space-y-1 leading-relaxed">
          <div className="font-extrabold">開發者救援模式已鎖定</div>
          <p className="text-rose-200/90">
            僅限總控帳號（<span className="font-mono">gm@polar-village.hk</span>）登入後可使用開發者模式與最高救援權限。
          </p>
        </div>
      </div>
    );
  }

  const requireTwoTap = (key: string): boolean => {
    if (confirmAction !== key) {
      audioFX.playWarningTick();
      setConfirmAction(key);
      return false;
    }
    setConfirmAction(null);
    return true;
  };

  const notify = (ok: boolean, msg: string) => {
    setFeedback({ ok, msg });
    if (ok) {
      audioFX.playVictory();
      onToast?.(msg);
    } else {
      audioFX.playError();
    }
  };

  const loadPlayerSnapshot = async (overrideSerial?: string, keepFeedback = false) => {
    const target = overrideSerial ?? playerInput;
    setBusyKey('load');
    if (!keepFeedback) setFeedback(null);
    const res = await fetchPlayerDebugStateInCloud(target);
    setBusyKey(null);
    if (!res.ok) {
      notify(false, res.error);
      return;
    }
    setSnapshot(res.snapshot);
    setPlayerInput(res.snapshot.cardSerial);
    setExposureDraft(String(res.snapshot.exposure?.exposedCount ?? 0));
    setClearExposedByOnSave(false);
    if (!keepFeedback) audioFX.playTick();
  };

  const handlePresetChange = (key: string) => {
    setSelectedPresetKey(key);
    if (key === 'custom') {
      setClueMissionId('gm_manual_clue');
      setClueMissionTitle('總控手動補發');
      setClueTitle('');
      setClueBody('');
      setClueTag('總控補發');
      return;
    }
    const found = cluePresets.find((p) => p.key === key);
    if (!found) return;
    setClueMissionId(found.missionId);
    setClueMissionTitle(found.missionTitle);
    setClueTitle(found.clueTitle);
    setClueBody(found.clueBody);
    setClueTag(found.clueTag);
  };

  const handleGrantClue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!snapshot || busyKey) return;
    setBusyKey('grant-clue');
    const res = await gmGrantPlayerClueInCloud({
      cardSerial: snapshot.cardSerial,
      missionId: clueMissionId,
      missionTitle: clueMissionTitle,
      clueTitle,
      clueBody,
      clueTag,
      nowMs: Date.now() + serverTimeOffsetRef.current,
    });
    setBusyKey(null);
    if (!res.ok) {
      notify(false, res.error);
      return;
    }
    notify(true, `已手動補發線索「${res.clue.clueTitle}」給 ${snapshot.cardSerial} 號`);
    await loadPlayerSnapshot(snapshot.cardSerial, true);
  };

  const handleRemoveClue = async (missionId: string) => {
    if (!snapshot || busyKey) return;
    if (!requireTwoTap(`rm-clue:${missionId}`)) return;
    setBusyKey(`rm-clue:${missionId}`);
    const res = await gmRemovePlayerClueInCloud(snapshot.cardSerial, missionId);
    setBusyKey(null);
    if (!res.ok) {
      notify(false, res.error);
      return;
    }
    notify(true, `已移除 ${snapshot.cardSerial} 號的線索 ${missionId}`);
    await loadPlayerSnapshot(snapshot.cardSerial, true);
  };

  const handleResetSnitch = async () => {
    if (!snapshot || busyKey) return;
    if (!requireTwoTap('reset-snitch')) return;
    setBusyKey('reset-snitch');
    const res = await resetPlayerSnitchInCloud(snapshot.cardSerial);
    setBusyKey(null);
    if (!res.ok) {
      notify(false, res.error);
      return;
    }
    notify(true, `已重設 ${snapshot.cardSerial} 號陣營指認機會為 unused`);
    await loadPlayerSnapshot(snapshot.cardSerial, true);
  };

  const handleApplyExposure = async (overrideCount?: number, overrideJailed?: boolean) => {
    if (!snapshot || busyKey) return;
    const count =
      overrideCount !== undefined
        ? overrideCount
        : Number.isFinite(Number(exposureDraft))
        ? Number(exposureDraft)
        : 0;
    const jailed =
      overrideJailed !== undefined ? overrideJailed : Boolean(snapshot.exposure?.isJailed);

    if (overrideJailed !== undefined && !requireTwoTap(overrideJailed ? 'force-jail' : 'force-release')) {
      return;
    }
    setBusyKey('exposure');
    const res = await gmSetPlayerExposureAndJailInCloud({
      cardSerial: snapshot.cardSerial,
      exposedCount: count,
      isJailed: jailed,
      clearExposedBy: overrideCount === 0 ? true : clearExposedByOnSave,
      nowMs: Date.now() + serverTimeOffsetRef.current,
    });
    setBusyKey(null);
    if (!res.ok) {
      notify(false, res.error);
      return;
    }
    notify(
      true,
      `已更新 ${snapshot.cardSerial} 號狀態：被指證 ${res.record.exposedCount}/${JAIL_THRESHOLD}｜${
        res.record.isJailed ? '坐監中' : '未坐監'
      }`,
    );
    await loadPlayerSnapshot(snapshot.cardSerial, true);
  };

  const handleClearRiddleClaims = async (riddleId?: string) => {
    if (!snapshot || busyKey) return;
    const key = riddleId ? `rm-riddle:${riddleId}` : 'rm-riddle-all';
    if (!requireTwoTap(key)) return;
    setBusyKey(key);
    const res = await gmClearPlayerRiddleClaimsInCloud(snapshot.cardSerial, riddleId);
    setBusyKey(null);
    if (!res.ok) {
      notify(false, res.error);
      return;
    }
    notify(
      true,
      riddleId
        ? `已清除 ${snapshot.cardSerial} 號的暗號紀錄 ${riddleId}`
        : `已清除 ${snapshot.cardSerial} 號全部暗號領取紀錄`,
    );
    await loadPlayerSnapshot(snapshot.cardSerial, true);
  };

  const handleForceUnbind = async () => {
    if (!snapshot || busyKey) return;
    if (!requireTwoTap('unbind')) return;
    setBusyKey('unbind');
    const res = await gmForceUnbindPlayerInCloud(snapshot.cardSerial);
    setBusyKey(null);
    if (!res.ok) {
      notify(false, res.error);
      return;
    }
    notify(true, `已強制解除 ${snapshot.cardSerial} 號的名字綁定`);
    await loadPlayerSnapshot(snapshot.cardSerial, true);
  };

  const handleToggleT000 = async () => {
    if (busyKey) return;
    setBusyKey('t000');
    const nextShow = !showT000Entry;
    const res = await setShowT000InCloud(
      nextShow,
      Date.now() + serverTimeOffsetRef.current,
      '總控開發者模式',
    );
    setBusyKey(null);
    if (!res.ok) {
      notify(false, res.error);
      return;
    }
    notify(true, nextShow ? '已顯示 T000 測試任務入口' : '已隱藏 T000 測試任務入口');
  };

  const handleRawRead = async (pathOverride?: string) => {
    const targetPath = pathOverride ?? rawPath;
    if (pathOverride !== undefined) setRawPath(pathOverride);
    setBusyKey('raw-read');
    setRawFeedback(null);
    const res = await gmReadRawPathInCloud(targetPath);
    setBusyKey(null);
    if (!res.ok) {
      setRawFeedback({ ok: false, msg: res.error });
      audioFX.playError();
      return;
    }
    setRawPath(res.path);
    setRawJsonText(JSON.stringify(res.value, null, 2));
    setRawReadMeta(res.exists ? `✓ 已讀取節點：/${res.path}` : `節點不存在（目前為 null）：/${res.path}`);
    audioFX.playTick();
  };

  const handleRawWrite = async () => {
    if (busyKey) return;
    if (!requireTwoTap('raw-write')) return;
    setBusyKey('raw-write');
    setRawFeedback(null);
    const res = await gmWriteRawPathInCloud(rawPath, rawJsonText);
    setBusyKey(null);
    if (!res.ok) {
      setRawFeedback({ ok: false, msg: res.error });
      audioFX.playError();
      return;
    }
    const okMsg = `⚡ 已強制寫入 /${res.path}`;
    setRawFeedback({ ok: true, msg: okMsg });
    setRawReadMeta(okMsg);
    audioFX.playVictory();
    onToast?.(okMsg);
  };

  const offsetLabel = `${serverTimeOffsetMs >= 0 ? '+' : ''}${Math.round(serverTimeOffsetMs)} ms`;

  return (
    <div className="space-y-3.5 text-xs">
      {/* God Mode Header Banner */}
      <div className="rounded-2xl bg-gradient-to-br from-[#2b1e0a]/95 to-[#171208]/95 border border-amber-400/60 p-3 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="font-serif text-sm font-extrabold text-amber-200 flex items-center gap-1.5">
            <ShieldAlert className="w-4 h-4 text-amber-300 shrink-0" aria-hidden="true" />
            <span>總控開發者救援模式（God Mode）</span>
          </span>
          <span className="px-2 py-0.5 rounded-full bg-amber-400/20 border border-amber-300/60 text-[10px] font-mono font-extrabold text-amber-100 shrink-0">
            GM 專用
          </span>
        </div>
        <p className="text-[11px] text-[#e7dcc4] leading-relaxed">
          僅限 <span className="font-mono text-gold-200">gm@polar-village.hk</span> 操作。提供單一玩家強制修復（補發線索、重設陣營指認、解除坐監、清除暗號、解除綁定）、任意路徑 JSON 讀寫與 T000 測試開關。
        </p>
      </div>

      {feedback && (
        <div
          role={feedback.ok ? 'status' : 'alert'}
          className={`rounded-xl px-3 py-2 text-[11px] font-bold border ${
            feedback.ok
              ? 'bg-emerald-950/85 border-emerald-400/55 text-emerald-100'
              : 'bg-crimson-950/85 border-rose-400/55 text-rose-100'
          }`}
        >
          {feedback.ok ? '✅ ' : '⚠️ '}
          {feedback.msg}
        </div>
      )}

      {/* ==================== Block 1: 單一玩家狀態強制修復 ==================== */}
      <section className="rounded-2xl pv-well border border-gold-400/35 p-3.5 space-y-3">
        <h3 className="font-extrabold text-gold-200 flex items-center gap-1.5">
          <Wrench className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
          <span>1. 單一玩家狀態強制修復</span>
        </h3>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void loadPlayerSnapshot();
          }}
          className="flex items-stretch gap-2"
        >
          <input
            type="text"
            inputMode="numeric"
            aria-label="玩家數字編號"
            value={playerInput}
            onChange={(e) => setPlayerInput(e.target.value.replace(/[^0-9]/g, '').slice(0, 2))}
            placeholder={`輸入編號（${OFFICIAL_CARD_RANGE_LABEL}）`}
            className="flex-1 min-w-0 min-h-[42px] px-3 py-2 rounded-xl bg-pine-950/90 border border-gold-500/40 font-mono text-sm font-bold text-white"
          />
          <button
            type="submit"
            disabled={busyKey === 'load'}
            className="min-h-[42px] px-4 rounded-xl pv-btn-brass text-xs font-extrabold flex items-center gap-1.5 shrink-0 disabled:opacity-50"
          >
            <Search className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{busyKey === 'load' ? '讀取中…' : '載入狀態'}</span>
          </button>
        </form>

        {snapshot && (
          <div className="space-y-3 pt-1">
            {/* Summary Grid */}
            <div className="rounded-xl bg-pine-950/85 border border-white/15 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="font-extrabold text-sm text-white">
                  #{snapshot.cardSerial} {snapshot.profile?.playerName || '（未綁定名字）'}
                </div>
                <span
                  className={`px-2 py-0.5 rounded-full border text-[10px] font-extrabold ${
                    snapshot.exposure?.isJailed
                      ? 'bg-crimson-800/90 border-rose-300 text-rose-100'
                      : 'bg-emerald-950/85 border-emerald-400/50 text-emerald-200'
                  }`}
                >
                  {snapshot.exposure?.isJailed ? '🔒 坐監中' : '✓ 自由行動'}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1.5 text-[11px] font-mono text-[#cfe3da]">
                <div>被指證：{snapshot.exposure?.exposedCount ?? 0}/{JAIL_THRESHOLD}</div>
                <div>陣營指認：{snapshot.snitchStatus}</div>
                <div>已解線索：{snapshot.clues.length} 條</div>
                <div>已領暗號：{snapshot.riddleClaims.length} 題</div>
              </div>
            </div>

            {/* State Resets & Exposure / Jail Control */}
            <div className="rounded-xl bg-pine-950/75 border border-amber-400/35 p-3 space-y-2.5">
              <div className="font-bold text-amber-200 text-[11px]">狀態一鍵重設與坐監／次數修復</div>

              {/* Exposed Count Edit */}
              <div className="flex items-center gap-1.5 flex-wrap">
                <label className="text-[11px] text-[#cfe3da] shrink-0">被陣營指認次數：</label>
                <input
                  type="number"
                  min={0}
                  max={MAX_PLAYER_COUNT}
                  aria-label="修改被陣營指認次數"
                  value={exposureDraft}
                  onChange={(e) => setExposureDraft(e.target.value)}
                  className="w-16 min-h-[36px] px-2 rounded-lg bg-black/45 border border-gold-500/40 font-mono text-xs font-bold text-white text-center"
                />
                <button
                  type="button"
                  disabled={busyKey === 'exposure'}
                  onClick={() => void handleApplyExposure()}
                  className="min-h-[36px] px-2.5 rounded-lg pv-btn-ghost border border-gold-400/40 text-[11px] font-bold text-gold-200"
                >
                  套用
                </button>
                <button
                  type="button"
                  disabled={busyKey === 'exposure'}
                  onClick={() => void handleApplyExposure(0)}
                  className="min-h-[36px] px-2.5 rounded-lg pv-btn-ghost border border-emerald-400/40 text-[11px] font-bold text-emerald-200"
                >
                  清零 (0)
                </button>
              </div>
              <label className="inline-flex items-center gap-1.5 text-[10.5px] text-[#b4ccc1] cursor-pointer">
                <input
                  type="checkbox"
                  checked={clearExposedByOnSave}
                  onChange={(e) => setClearExposedByOnSave(e.target.checked)}
                  className="w-3.5 h-3.5 accent-amber-400"
                />
                <span>套用次數時同步清空 exposedBy 去重名單</span>
              </label>

              <div className="grid grid-cols-2 gap-1.5">
                {snapshot.exposure?.isJailed ? (
                  <button
                    type="button"
                    disabled={busyKey === 'exposure'}
                    onClick={() => void handleApplyExposure(snapshot.exposure?.exposedCount ?? 0, false)}
                    className={`min-h-[40px] px-2 rounded-xl border text-[11px] font-extrabold flex items-center justify-center gap-1 ${
                      confirmAction === 'force-release'
                        ? 'bg-emerald-500 border-emerald-200 text-pine-950'
                        : 'bg-emerald-950/90 border-emerald-400/60 text-emerald-200'
                    }`}
                  >
                    <Unlock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{confirmAction === 'force-release' ? '再點確認釋放' : '強制解除坐監'}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busyKey === 'exposure'}
                    onClick={() => void handleApplyExposure(snapshot.exposure?.exposedCount ?? 0, true)}
                    className={`min-h-[40px] px-2 rounded-xl border text-[11px] font-extrabold flex items-center justify-center gap-1 ${
                      confirmAction === 'force-jail'
                        ? 'bg-crimson-700 border-amber-300 text-white'
                        : 'bg-crimson-950/85 border-rose-400/55 text-rose-100'
                    }`}
                  >
                    <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{confirmAction === 'force-jail' ? '再點確認收押' : '強制收押坐監'}</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={busyKey === 'reset-snitch'}
                  onClick={() => void handleResetSnitch()}
                  className={`min-h-[40px] px-2 rounded-xl border text-[11px] font-extrabold ${
                    confirmAction === 'reset-snitch'
                      ? 'bg-amber-400 border-amber-200 text-pine-950'
                      : 'pv-btn-ghost border-gold-400/40 text-gold-200'
                  }`}
                >
                  {confirmAction === 'reset-snitch' ? '再點確認重設' : '重設陣營指認 (unused)'}
                </button>

                <button
                  type="button"
                  disabled={busyKey === 'rm-riddle-all'}
                  onClick={() => void handleClearRiddleClaims()}
                  className={`min-h-[40px] px-2 rounded-xl border text-[11px] font-extrabold ${
                    confirmAction === 'rm-riddle-all'
                      ? 'bg-amber-400 border-amber-200 text-pine-950'
                      : 'pv-btn-ghost border-purple-400/40 text-purple-200'
                  }`}
                >
                  {confirmAction === 'rm-riddle-all' ? '再點確認清除' : '清除暗號領取紀錄'}
                </button>

                <button
                  type="button"
                  disabled={busyKey === 'unbind'}
                  onClick={() => void handleForceUnbind()}
                  className={`min-h-[40px] px-2 rounded-xl border text-[11px] font-extrabold ${
                    confirmAction === 'unbind'
                      ? 'bg-crimson-700 border-amber-300 text-white'
                      : 'pv-btn-ghost border-rose-400/45 text-rose-200'
                  }`}
                >
                  {confirmAction === 'unbind' ? '再點確認解綁' : '強制解除名字綁定'}
                </button>
              </div>
            </div>

            {/* Claimed Riddles Per-Item List */}
            {snapshot.riddleClaims.length > 0 && (
              <div className="rounded-xl bg-pine-950/75 border border-purple-400/30 p-3 space-y-1.5">
                <div className="font-bold text-purple-200 text-[11px]">
                  已領取暗號紀錄（{snapshot.riddleClaims.length}）
                </div>
                {snapshot.riddleClaims.map((c) => (
                  <div
                    key={c.riddleId}
                    className="flex items-center justify-between gap-2 text-[11px] bg-black/35 rounded-lg px-2 py-1.5"
                  >
                    <span className="truncate font-mono text-[#e4dce9]">
                      {c.riddleId} · {c.rewardTitle}
                    </span>
                    <button
                      type="button"
                      disabled={busyKey === `rm-riddle:${c.riddleId}`}
                      onClick={() => void handleClearRiddleClaims(c.riddleId)}
                      className={`px-2 py-0.5 rounded border text-[10px] font-bold shrink-0 ${
                        confirmAction === `rm-riddle:${c.riddleId}`
                          ? 'bg-crimson-700 border-amber-300 text-white'
                          : 'pv-btn-ghost text-rose-200 border-rose-400/40'
                      }`}
                    >
                      {confirmAction === `rm-riddle:${c.riddleId}` ? '確認' : '清除'}
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Manual Clue Grant Form */}
            <form
              onSubmit={(e) => void handleGrantClue(e)}
              className="rounded-xl bg-pine-950/75 border border-emerald-400/35 p-3 space-y-2"
            >
              <div className="font-bold text-emerald-200 text-[11px] flex items-center gap-1.5">
                <Plus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>手動補發線索給 #{snapshot.cardSerial}</span>
              </div>
              <select
                aria-label="選擇線索範本"
                value={selectedPresetKey}
                onChange={(e) => handlePresetChange(e.target.value)}
                className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg bg-black/45 border border-white/15 text-xs text-white"
              >
                <option value="custom">— 自訂線索內容 —</option>
                {cluePresets.map((p) => (
                  <option key={p.key} value={p.key}>
                    {p.label}
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  type="text"
                  value={clueMissionId}
                  onChange={(e) => setClueMissionId(e.target.value)}
                  placeholder="missionId (例: t000)"
                  aria-label="線索任務 ID"
                  className="min-h-[36px] px-2.5 rounded-lg bg-black/45 border border-white/15 font-mono text-[11px] text-white"
                />
                <input
                  type="text"
                  value={clueTag}
                  onChange={(e) => setClueTag(e.target.value)}
                  placeholder="線索標籤"
                  aria-label="線索標籤"
                  className="min-h-[36px] px-2.5 rounded-lg bg-black/45 border border-white/15 text-[11px] text-white"
                />
              </div>
              <input
                type="text"
                value={clueTitle}
                onChange={(e) => setClueTitle(e.target.value)}
                placeholder="線索標題（必填）"
                aria-label="線索標題"
                className="w-full min-h-[36px] px-2.5 rounded-lg bg-black/45 border border-white/15 text-xs text-white"
              />
              <textarea
                rows={2}
                value={clueBody}
                onChange={(e) => setClueBody(e.target.value)}
                placeholder="線索正文（必填）"
                aria-label="線索正文"
                className="w-full px-2.5 py-1.5 rounded-lg bg-black/45 border border-white/15 text-xs text-white"
              />
              <button
                type="submit"
                disabled={busyKey === 'grant-clue' || !clueTitle.trim() || !clueBody.trim()}
                className="w-full min-h-[40px] rounded-xl pv-btn-brass text-xs font-extrabold disabled:opacity-45"
              >
                {busyKey === 'grant-clue' ? '寫入中…' : `➕ 手動補發線索給 #${snapshot.cardSerial}`}
              </button>
            </form>

            {/* Unlocked Clues List with Remove */}
            <div className="rounded-xl bg-pine-950/75 border border-white/15 p-3 space-y-1.5">
              <div className="font-bold text-[#cfe3da] text-[11px]">
                目前持有線索（{snapshot.clues.length}）
              </div>
              {snapshot.clues.length === 0 ? (
                <div className="text-[11px] text-[#8fad9f]">尚無線索紀錄</div>
              ) : (
                <div className="space-y-1.5 max-h-48 overflow-y-auto pr-0.5">
                  {snapshot.clues.map((c) => (
                    <div
                      key={c.missionId}
                      className="flex items-start justify-between gap-2 rounded-lg bg-black/35 px-2.5 py-2 text-[11px]"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-gold-200 truncate">{c.clueTitle}</div>
                        <div className="font-mono text-[10px] text-[#9bb8ab] truncate">
                          {c.missionId} · {c.clueTag}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={busyKey === `rm-clue:${c.missionId}`}
                        onClick={() => void handleRemoveClue(c.missionId)}
                        className={`min-h-[30px] px-2 rounded border text-[10px] font-bold flex items-center gap-1 shrink-0 ${
                          confirmAction === `rm-clue:${c.missionId}`
                            ? 'bg-crimson-700 border-amber-300 text-white'
                            : 'pv-btn-ghost border-rose-400/40 text-rose-200'
                        }`}
                      >
                        <Trash2 className="w-3 h-3" aria-hidden="true" />
                        <span>{confirmAction === `rm-clue:${c.missionId}` ? '確認' : '移除'}</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* ==================== Block 2: 即時資料檢視器 & 診斷 ==================== */}
      <section className="rounded-2xl pv-well border border-sky-400/35 p-3.5 space-y-2.5">
        <h3 className="font-extrabold text-sky-200 flex items-center gap-1.5">
          <Database className="w-4 h-4 text-sky-300 shrink-0" aria-hidden="true" />
          <span>2. 即時資料檢視器（Raw Data Inspector）</span>
        </h3>

        <div className="grid grid-cols-3 gap-1.5 text-[10px] font-mono">
          <div className="rounded-lg bg-pine-950/90 border border-white/10 px-2 py-1.5 text-center truncate">
            <div className="text-[#8fad9f]">連線</div>
            <div className={liveStatus === 'connected' ? 'text-emerald-300 font-bold' : 'text-amber-300 font-bold'}>
              {syncConfigured ? liveStatus : 'local'}
            </div>
          </div>
          <div className="rounded-lg bg-pine-950/90 border border-white/10 px-2 py-1.5 text-center truncate">
            <div className="text-[#8fad9f]">時間偏移</div>
            <div className="text-gold-200 font-bold">{offsetLabel}</div>
          </div>
          <div className="rounded-lg bg-pine-950/90 border border-white/10 px-2 py-1.5 text-center truncate">
            <div className="text-[#8fad9f]">身分</div>
            <div className="text-sky-200 font-bold truncate">
              {cloudEmail ? cloudEmail.split('@')[0] : '本機 GM'}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-1">
          {RAW_PATH_PRESETS.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => void handleRawRead(p)}
              className="px-2 py-1 rounded-lg bg-pine-950/90 border border-white/15 font-mono text-[10px] text-[#cfe3da] hover:text-gold-200 hover:border-gold-400/40"
            >
              {p}
            </button>
          ))}
        </div>

        <div className="flex items-stretch gap-1.5">
          <input
            type="text"
            value={rawPath}
            onChange={(e) => setRawPath(e.target.value)}
            aria-label="資料庫節點路徑"
            placeholder="輸入路徑，如 players/player_1"
            className="flex-1 min-w-0 min-h-[40px] px-2.5 rounded-xl bg-pine-950/90 border border-sky-400/40 font-mono text-[11px] text-white"
          />
          <button
            type="button"
            disabled={busyKey === 'raw-read'}
            onClick={() => void handleRawRead()}
            className="min-h-[40px] px-3 rounded-xl pv-btn-ghost border border-sky-400/45 text-[11px] font-extrabold text-sky-200 flex items-center gap-1 shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>讀取</span>
          </button>
        </div>

        {rawReadMeta && <div className="font-mono text-[10px] text-[#a7c2b6] truncate">{rawReadMeta}</div>}

        <textarea
          rows={6}
          value={rawJsonText}
          onChange={(e) => setRawJsonText(e.target.value)}
          aria-label="節點 JSON 內容"
          placeholder="點擊「讀取」後於此編輯 JSON（填入 null 可刪除該節點）"
          className="w-full px-3 py-2 rounded-xl bg-pine-950/95 border border-white/15 font-mono text-[11px] text-[#e4f2eb] leading-relaxed"
        />

        <button
          type="button"
          disabled={busyKey === 'raw-write' || !rawJsonText.trim()}
          onClick={() => void handleRawWrite()}
          className={`w-full min-h-[42px] rounded-xl border text-xs font-extrabold disabled:opacity-45 ${
            confirmAction === 'raw-write'
              ? 'bg-crimson-700 border-amber-300 text-white shadow'
              : 'bg-sky-950/85 border-sky-400/55 text-sky-100'
          }`}
        >
          {confirmAction === 'raw-write'
            ? `⚠️ 再點一次確認強制寫入 /${rawPath.replace(/^\/+|\/+$/g, '')}`
            : '⚡ 強制寫入 JSON 至此路徑'}
        </button>

        {rawFeedback && (
          <div
            role={rawFeedback.ok ? 'status' : 'alert'}
            className={`text-[11px] font-bold ${rawFeedback.ok ? 'text-emerald-300' : 'text-rose-300'}`}
          >
            {rawFeedback.msg}
          </div>
        )}
      </section>

      {/* ==================== Block 3: 測試快捷開關 ==================== */}
      <section className="rounded-2xl pv-well border border-emerald-400/35 p-3.5 flex items-center justify-between gap-3">
        <div className="space-y-0.5 min-w-0">
          <div className="font-extrabold text-emerald-200 text-xs">
            🧪 T000 測試任務入口顯示開關
          </div>
          <div className="text-[10.5px] text-[#b4ccc1]">
            控制玩家端【1. 進行任務】是否顯示 T000（1+1）全流程測試入口（正式開局前可隱藏）。
          </div>
        </div>
        <button
          type="button"
          aria-pressed={showT000Entry}
          disabled={busyKey === 't000'}
          onClick={() => void handleToggleT000()}
          className={`min-h-[42px] px-3.5 rounded-xl border text-xs font-extrabold shrink-0 whitespace-nowrap disabled:opacity-50 ${
            showT000Entry
              ? 'bg-emerald-500 border-emerald-200 text-pine-950'
              : 'bg-pine-950/90 border-white/25 text-[#b4ccc1]'
          }`}
        >
          {showT000Entry ? '顯示中' : '已隱藏'}
        </button>
      </section>
    </div>
  );
};
