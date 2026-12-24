import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Coins,
  Lock,
  Plus,
  ShieldAlert,
  Unlock,
} from 'lucide-react';
import { audioFX } from '../../lib/audio';
import type { CheckpointId } from '../../lib/areaControlSync';
import {
  MAX_TEAM_BET_SIZE,
  STAFF_CONFIDENTIAL_BET_DONE_MSG,
  computeBetSteps,
  formatRemainingMMSS,
  parsePlayerNumberListInput,
  setPlayerJailStatusInCloud,
  submitTeamCoinBet,
  type BaseSystemConfig,
  type CooldownsByBase,
  type EffectiveFaction,
  type PlayerFactionOverride,
  type PlayerJailStatus,
} from '../../lib/baseSystem';
import {
  OFFICIAL_PLAYER_COUNT,
  getAllOfficialCardSerials,
  toPlayerProfileKey,
} from '../../lib/playerConfig';
import type { StaffCloudRole } from '../../lib/liveSync';
import { BottomSheetModal } from '../ui/BottomSheetModal';

const STAFF_ASSIGNED_BASE_KEY = 'polar_staff_selected_base_v1';
const CHECKPOINT_IDS: readonly CheckpointId[] = [1, 2, 3, 4, 5];

function loadSavedAssignedBase(): CheckpointId {
  try {
    const raw = Number(localStorage.getItem(STAFF_ASSIGNED_BASE_KEY));
    if (raw === 1 || raw === 2 || raw === 3 || raw === 4 || raw === 5) return raw;
  } catch {
    // ignore
  }
  return 1;
}

export interface TeamCoinBetPanelProps {
  syncConfigured: boolean;
  cloudRole: StaffCloudRole;
  roleShortTag: string;
  actorEmail?: string;
  serverTimeOffsetMs: number;
  totalPlayers?: number;
  config: BaseSystemConfig;
  cooldowns: CooldownsByBase;
  jailStatusMap: Record<string, PlayerJailStatus>;
  playerNamesMap: Record<string, string>;
  checkpointNamesMap: Map<number, { name: string; location: string }>;
  gmFactionsMap?: Record<string, EffectiveFaction>;
  overridesMap?: Record<string, PlayerFactionOverride>;
  onBetCommitted?: (stickersCount: number) => void;
  onToast?: (msg: string) => void;
}

/**
 * 現場關主 / 總控共用「組隊投幣機」。
 * 支援最多 5 人（可點選或直接輸入編號）、選擇是否存在「紅鼻隊長」（有則結算按規則額外 +1 格進度）。
 * 移動方向（藍 / 紅）由系統後台依投幣玩家真實有效陣營（含生效中之轉身份道具）自動判定結算，前線畫面嚴格保密。
 */
export const TeamCoinBetPanel: React.FC<TeamCoinBetPanelProps> = ({
  syncConfigured,
  cloudRole,
  roleShortTag,
  actorEmail,
  serverTimeOffsetMs,
  totalPlayers = OFFICIAL_PLAYER_COUNT,
  config,
  cooldowns,
  jailStatusMap,
  playerNamesMap,
  checkpointNamesMap,
  gmFactionsMap,
  overridesMap,
  onBetCommitted,
  onToast,
}) => {
  const [selectedBaseId, setSelectedBaseId] = useState<CheckpointId>(loadSavedAssignedBase);
  const [selectedSerials, setSelectedSerials] = useState<string[]>([]);
  const [playerInputText, setPlayerInputText] = useState('');
  const [hasRedNoseCaptain, setHasRedNoseCaptain] = useState<boolean>(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{ ok: boolean; text: string } | null>(null);
  const [jailDrawerOpen, setJailDrawerOpen] = useState(false);
  const [jailBusySerial, setJailBusySerial] = useState<string | null>(null);
  const [serverNowMs, setServerNowMs] = useState<number>(() => Date.now() + serverTimeOffsetMs);

  const serverTimeOffsetRef = useRef(serverTimeOffsetMs);
  serverTimeOffsetRef.current = serverTimeOffsetMs;

  const isCallerCommand = !syncConfigured || cloudRole === 'command';
  const canOperate = !syncConfigured || cloudRole === 'staff' || cloudRole === 'command';
  const allSerials = useMemo(() => getAllOfficialCardSerials(totalPlayers), [totalPlayers]);

  useEffect(() => {
    try {
      localStorage.setItem(STAFF_ASSIGNED_BASE_KEY, String(selectedBaseId));
    } catch {
      // ignore
    }
  }, [selectedBaseId]);

  useEffect(() => {
    const tick = () => setServerNowMs(Date.now() + serverTimeOffsetRef.current);
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [serverTimeOffsetMs]);

  // Clear selection if a selected player enters jail or cooldown externally
  useEffect(() => {
    const baseCds = cooldowns[selectedBaseId] ?? {};
    setSelectedSerials((prev) =>
      prev.filter((serial) => {
        const pid = toPlayerProfileKey(serial);
        if (jailStatusMap[pid]?.isJailed === true) return false;
        const cd = baseCds[pid];
        if (cd && cd.cooldownEndAt > serverNowMs) return false;
        return true;
      }),
    );
  }, [selectedBaseId, cooldowns, jailStatusMap, serverNowMs]);

  const baseCooldowns = cooldowns[selectedBaseId] ?? {};
  const activeBaseInfo = checkpointNamesMap.get(selectedBaseId);

  const activeCooldownCount = useMemo(
    () =>
      allSerials.filter((s) => {
        const cd = baseCooldowns[toPlayerProfileKey(s)];
        return Boolean(cd && cd.cooldownEndAt > serverNowMs);
      }).length,
    [allSerials, baseCooldowns, serverNowMs],
  );

  const jailedCount = useMemo(
    () => allSerials.filter((s) => jailStatusMap[toPlayerProfileKey(s)]?.isJailed === true).length,
    [allSerials, jailStatusMap],
  );

  const previewSteps =
    selectedSerials.length > 0 ? computeBetSteps(selectedSerials.length, hasRedNoseCaptain) : 0;

  const togglePlayer = (serial: string) => {
    if (!canOperate || submitting) return;
    const pid = toPlayerProfileKey(serial);
    if (jailStatusMap[pid]?.isJailed === true) {
      audioFX.playError();
      setStatusBanner({ ok: false, text: `編號 ${serial} 目前坐監中，無法參與組隊` });
      return;
    }
    const cd = baseCooldowns[pid];
    if (cd && cd.cooldownEndAt > serverNowMs) {
      audioFX.playError();
      const rem = formatRemainingMMSS(cd.cooldownEndAt - serverNowMs);
      setStatusBanner({ ok: false, text: `編號 ${serial} 尚在冷卻中（剩餘 ${rem}），無法參與組隊` });
      return;
    }
    audioFX.playTick();
    setStatusBanner(null);
    setSelectedSerials((prev) => {
      if (prev.includes(serial)) {
        return prev.filter((item) => item !== serial);
      }
      if (prev.length >= MAX_TEAM_BET_SIZE) {
        setStatusBanner({
          ok: false,
          text: `單次組隊投幣上限為 ${MAX_TEAM_BET_SIZE} 人，請先取消其中一位編號。`,
        });
        return prev;
      }
      return [...prev, serial].sort((a, b) => Number(a) - Number(b));
    });
  };

  const handleApplyPlayerInput = () => {
    if (!canOperate || submitting) return;
    const { valid, invalid } = parsePlayerNumberListInput(playerInputText);
    if (invalid.length > 0) {
      audioFX.playError();
      setStatusBanner({
        ok: false,
        text: `編號格式無效：${invalid.join('、')}（請輸入 1 至 ${totalPlayers} 號）`,
      });
      return;
    }
    if (valid.length === 0) {
      audioFX.playError();
      setStatusBanner({ ok: false, text: '請先輸入玩家編號，例如：1, 5, 12' });
      return;
    }

    const next = [...selectedSerials];
    const blockedMsgs: string[] = [];

    for (const serial of valid) {
      if (next.includes(serial)) continue;
      const pid = toPlayerProfileKey(serial);
      if (jailStatusMap[pid]?.isJailed === true) {
        blockedMsgs.push(`編號 ${serial} 坐監中`);
        continue;
      }
      const cd = baseCooldowns[pid];
      if (cd && cd.cooldownEndAt > serverNowMs) {
        const rem = formatRemainingMMSS(cd.cooldownEndAt - serverNowMs);
        blockedMsgs.push(`編號 ${serial} 冷卻中（${rem}）`);
        continue;
      }
      if (next.length >= MAX_TEAM_BET_SIZE) {
        blockedMsgs.push(`超過上限 ${MAX_TEAM_BET_SIZE} 人`);
        break;
      }
      next.push(serial);
    }

    next.sort((a, b) => Number(a) - Number(b));
    setSelectedSerials(next);
    setPlayerInputText('');

    if (blockedMsgs.length > 0) {
      audioFX.playError();
      setStatusBanner({ ok: false, text: `已加入可用編號，略過：${blockedMsgs.join('、')}` });
    } else {
      audioFX.playTick();
      setStatusBanner(null);
    }
  };

  const handleOpenConfirm = () => {
    if (!canOperate || submitting) return;
    if (selectedSerials.length < 1) {
      audioFX.playError();
      setStatusBanner({ ok: false, text: `請先點選或輸入 1 至 ${MAX_TEAM_BET_SIZE} 位玩家編號。` });
      return;
    }
    audioFX.playTick();
    setStatusBanner(null);
    setConfirmOpen(true);
  };

  const handleCommitBet = async () => {
    if (!canOperate || submitting || selectedSerials.length < 1) return;
    audioFX.playTick();
    setSubmitting(true);
    setStatusBanner(null);
    const betCount = selectedSerials.length;
    const redNose = hasRedNoseCaptain;

    const res = await submitTeamCoinBet({
      baseId: selectedBaseId,
      cardSerials: selectedSerials,
      playerNamesMap,
      hasRedNoseCaptain: redNose,
      serverNowMs: Date.now() + serverTimeOffsetRef.current,
      actorRoleTag: roleShortTag,
      actorEmail,
      callerIsCommand: isCallerCommand,
      gmFactionsMap: isCallerCommand ? gmFactionsMap : undefined,
      overridesMap: isCallerCommand ? overridesMap : undefined,
    });

    setSubmitting(false);
    setConfirmOpen(false);

    if (!res.ok) {
      audioFX.playError();
      setStatusBanner({ ok: false, text: res.error });
      onToast?.(res.error);
      return;
    }

    audioFX.playVictory();
    setSelectedSerials([]);
    setHasRedNoseCaptain(false);
    // 保密防洩漏：絕不顯示方向或陣營字眼，系統後台自動結算
    setStatusBanner({ ok: true, text: STAFF_CONFIDENTIAL_BET_DONE_MSG });
    onBetCommitted?.(betCount);
    onToast?.(STAFF_CONFIDENTIAL_BET_DONE_MSG);
  };

  const handleToggleJail = async (serial: string) => {
    if (!canOperate || jailBusySerial) return;
    const pid = toPlayerProfileKey(serial);
    const nextJailed = !(jailStatusMap[pid]?.isJailed === true);
    audioFX.playTick();
    setJailBusySerial(serial);
    const res = await setPlayerJailStatusInCloud({
      cardSerial: serial,
      isJailed: nextJailed,
      serverNowMs: Date.now() + serverTimeOffsetRef.current,
      actorRoleTag: roleShortTag,
    });
    setJailBusySerial(null);
    if (!res.ok) {
      audioFX.playError();
      setStatusBanner({ ok: false, text: res.error });
      return;
    }
    const msg = nextJailed
      ? `🔒 已將編號 ${serial} 標記為坐監中（暫停投幣）`
      : `🔓 已解除編號 ${serial} 坐監標記`;
    onToast?.(msg);
  };

  return (
    <div className="rounded-2xl pv-twist-card pv-hero-plaque p-3.5 space-y-3 text-xs">
      <div className="flex items-start justify-between gap-2">
        <div className="space-y-0.5 min-w-0">
          <h3 className="font-serif text-[15px] font-extrabold text-gold-200 flex items-center gap-1.5">
            <Coins className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
            <span>組隊投幣機（上限 {MAX_TEAM_BET_SIZE} 人）</span>
          </h3>
          <p className="text-[11px] text-[#d5c3d1] leading-snug">
            輸入或點選最多 {MAX_TEAM_BET_SIZE} 人 → 選紅鼻隊長（有則 +1 格）→ 系統自動結算方向
          </p>
        </div>
        <span className="px-2 py-0.5 rounded-full bg-black/35 border border-gold-400/40 font-mono tabular-nums text-[10px] font-extrabold text-gold-200 shrink-0 whitespace-nowrap">
          冷卻 {activeCooldownCount}｜坐監 {jailedCount}
        </span>
      </div>

      {/* Step 1: Assigned Checkpoint Selector (Persisted locally) */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className="font-bold text-gold-300">① 駐守據點（自動記憶）</span>
          <span className="text-[#d5c3d1] truncate">
            {activeBaseInfo?.name ?? `據點 ${selectedBaseId}`}
          </span>
        </div>
        <div
          role="group"
          aria-label="選擇駐守據點"
          className="grid grid-cols-5 gap-1 p-1 rounded-xl pv-twist-well"
        >
          {CHECKPOINT_IDS.map((id) => {
            const active = selectedBaseId === id;
            return (
              <button
                key={id}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  audioFX.playTick();
                  setSelectedBaseId(id);
                  setStatusBanner(null);
                }}
                className={`min-h-[42px] rounded-lg font-mono tabular-nums text-xs font-extrabold border transition-all active:scale-95 ${
                  active
                    ? 'pv-btn-brass'
                    : 'bg-transparent text-[#d5c3d1] border-transparent hover:bg-white/[0.06] hover:text-white'
                }`}
              >
                據點{id}
              </button>
            );
          })}
        </div>
      </div>

      {/* Step 2: Direct Player Number Input + Selected Chips */}
      <div className="space-y-2">
        <label htmlFor="team-bet-player-input" className="block text-[11px] font-bold text-gold-300">
          ② 輸入或點選投幣玩家編號（1～{MAX_TEAM_BET_SIZE} 人・每據點冷卻{' '}
          <span className="font-mono tabular-nums">{config.cooldownMinutes}</span> 分）
        </label>
        <div className="flex items-center gap-1.5">
          <input
            id="team-bet-player-input"
            type="text"
            inputMode="text"
            value={playerInputText}
            onChange={(e) => setPlayerInputText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleApplyPlayerInput();
              }
            }}
            placeholder="輸入編號，例如：1, 5, 12"
            disabled={!canOperate || submitting}
            className="flex-1 min-w-0 min-h-[42px] px-3 rounded-xl bg-pine-950/90 border border-gold-500/35 text-xs font-mono text-white placeholder:text-[#7f9c90] focus:outline-none focus:border-gold-300 disabled:opacity-50"
          />
          <button
            type="button"
            disabled={!canOperate || submitting || !playerInputText.trim()}
            onClick={handleApplyPlayerInput}
            className="min-h-[42px] px-3.5 rounded-xl pv-btn-brass text-xs font-extrabold flex items-center gap-1 shrink-0 disabled:opacity-45"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>加入</span>
          </button>
        </div>

        <div className="rounded-xl pv-well px-3 py-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 flex-wrap min-w-0">
            <span className="text-[11px] font-bold text-[#b4cec2]">已選：</span>
            {selectedSerials.length === 0 ? (
              <span className="text-[11px] text-[#8ea99d]">
                尚未選擇（上限 {MAX_TEAM_BET_SIZE} 人）
              </span>
            ) : (
              selectedSerials.map((serial) => (
                <button
                  key={serial}
                  type="button"
                  onClick={() => togglePlayer(serial)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-gold-400/20 border border-gold-300/60 font-mono tabular-nums text-[11px] font-extrabold text-gold-100 active:scale-95"
                >
                  <span>{serial} 號</span>
                  <span aria-hidden="true">×</span>
                </button>
              ))
            )}
          </div>
          {selectedSerials.length > 0 && (
            <button
              type="button"
              onClick={() => {
                audioFX.playTick();
                setSelectedSerials([]);
              }}
              className="text-[11px] font-bold text-[#c7dbd2] hover:text-white underline underline-offset-2 shrink-0"
            >
              清空
            </button>
          )}
        </div>
      </div>

      {/* Status Banner (Strictly Confidential!) */}
      {statusBanner && (
        <div
          role={statusBanner.ok ? 'status' : 'alert'}
          aria-live="polite"
          className={`rounded-xl px-3.5 py-2.5 border text-xs font-extrabold flex items-center gap-2 ${
            statusBanner.ok
              ? 'bg-emerald-950/90 border-emerald-400/70 text-emerald-100'
              : 'bg-crimson-950/90 border-rose-400/70 text-rose-100'
          }`}
        >
          {statusBanner.ok ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" aria-hidden="true" />
          ) : (
            <ShieldAlert className="w-4 h-4 text-rose-300 shrink-0" aria-hidden="true" />
          )}
          <span className="leading-snug">{statusBanner.text}</span>
        </div>
      )}

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-bold text-[#c7dbd2] px-0.5">
        <span className="inline-flex items-center gap-1">
          <span className="w-2 h-2 rounded-full bg-emerald-400" aria-hidden="true" />
          可參與
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="w-2 h-2 rounded-full bg-zinc-500" aria-hidden="true" />
          冷卻中（MM:SS）
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="w-2 h-2 rounded-full bg-rose-500" aria-hidden="true" />
          坐監中（禁用）
        </span>
      </div>

      {/* 1..40 Numeric Player Grid */}
      <div
        role="group"
        aria-label="全場玩家編號投幣選單"
        className="grid grid-cols-5 sm:grid-cols-8 gap-1.5"
      >
        {allSerials.map((serial) => {
          const pid = toPlayerProfileKey(serial);
          const isJailed = jailStatusMap[pid]?.isJailed === true;
          const cd = baseCooldowns[pid];
          const remainingMs = cd ? cd.cooldownEndAt - serverNowMs : 0;
          const isCooling = remainingMs > 0;
          const isSelected = selectedSerials.includes(serial);
          const lastTimeShort = cd?.betTimeText ? cd.betTimeText : '';
          const playerName = playerNamesMap[serial];

          return (
            <button
              key={serial}
              type="button"
              disabled={isJailed || isCooling || !canOperate}
              aria-pressed={isSelected}
              title={
                playerName
                  ? `${serial} 號 ${playerName}${lastTimeShort ? `・上次 ${lastTimeShort}` : ''}`
                  : `${serial} 號${lastTimeShort ? `・上次 ${lastTimeShort}` : ''}`
              }
              onClick={() => togglePlayer(serial)}
              className={`min-h-[54px] px-1 py-1.5 rounded-xl border flex flex-col items-center justify-center leading-tight transition-all ${
                isJailed
                  ? 'bg-crimson-950/90 border-rose-500/70 text-rose-200 cursor-not-allowed'
                  : isCooling
                  ? 'bg-zinc-900/80 border-zinc-600/50 text-zinc-400 cursor-not-allowed opacity-80'
                  : isSelected
                  ? 'bg-gold-400 text-pine-950 border-gold-200 shadow-md ring-2 ring-gold-300/60 scale-[1.02]'
                  : 'bg-emerald-950/65 border-emerald-500/45 text-emerald-100 hover:bg-emerald-900/75 active:scale-95'
              }`}
            >
              <span className="font-mono tabular-nums text-[13px] font-extrabold leading-none">
                {serial}
              </span>
              {isJailed ? (
                <span className="text-[9px] font-extrabold text-rose-300 mt-1 flex items-center gap-0.5">
                  <Lock className="w-2.5 h-2.5" aria-hidden="true" />
                  坐監
                </span>
              ) : isCooling ? (
                <>
                  <span className="font-mono tabular-nums text-[9.5px] font-extrabold text-amber-300 mt-0.5 flex items-center gap-0.5">
                    <Clock className="w-2.5 h-2.5" aria-hidden="true" />
                    {formatRemainingMMSS(remainingMs)}
                  </span>
                  {lastTimeShort && (
                    <span className="font-mono tabular-nums text-[8px] text-zinc-500 leading-none mt-0.5">
                      {lastTimeShort.slice(0, 5)}
                    </span>
                  )}
                </>
              ) : lastTimeShort ? (
                <span
                  className={`font-mono tabular-nums text-[8.5px] mt-1 leading-none ${
                    isSelected ? 'text-pine-900/80 font-bold' : 'text-emerald-300/85'
                  }`}
                >
                  {lastTimeShort.slice(0, 5)}
                </span>
              ) : (
                <span
                  className={`text-[8.5px] mt-1 leading-none ${
                    isSelected ? 'text-pine-900/80 font-bold' : 'text-emerald-400/70'
                  }`}
                >
                  可投
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Step 3: Red-Nose Captain Toggle (+1 progress step) */}
      <div className="space-y-1.5 pt-1 border-t border-white/10">
        <div className="text-[11px] font-bold text-gold-300">
          ③ 是否存在紅鼻隊長？（有則結算按規則 +1 格進度）
        </div>
        <div className="grid grid-cols-2 gap-2" role="group" aria-label="是否存在紅鼻隊長">
          <button
            type="button"
            disabled={!canOperate || submitting}
            aria-pressed={!hasRedNoseCaptain}
            onClick={() => {
              audioFX.playTick();
              setHasRedNoseCaptain(false);
            }}
            className={`min-h-[44px] rounded-xl border text-xs font-extrabold flex items-center justify-center transition-all active:scale-95 ${
              !hasRedNoseCaptain
                ? 'bg-emerald-950/90 border-emerald-400/70 text-emerald-100 shadow'
                : 'pv-well border-white/15 text-[#b4cec2] hover:text-white'
            }`}
          >
            無紅鼻隊長
          </button>
          <button
            type="button"
            disabled={!canOperate || submitting}
            aria-pressed={hasRedNoseCaptain}
            onClick={() => {
              audioFX.playTick();
              setHasRedNoseCaptain(true);
            }}
            className={`min-h-[44px] rounded-xl border text-xs font-extrabold flex items-center justify-center gap-1 transition-all active:scale-95 ${
              hasRedNoseCaptain
                ? 'bg-amber-600/90 border-gold-200 text-pine-950 shadow ring-2 ring-gold-300/60'
                : 'pv-well border-amber-400/35 text-amber-200 hover:bg-amber-950/50'
            }`}
          >
            <span>🦌 有紅鼻隊長（+1 格）</span>
          </button>
        </div>
      </div>

      {/* Primary Action Button (Confidential: zero direction/faction info!) */}
      <button
        type="button"
        disabled={!canOperate || submitting || selectedSerials.length === 0}
        onClick={handleOpenConfirm}
        className="w-full min-h-[50px] py-3 px-4 rounded-xl pv-btn-brass font-extrabold text-sm flex items-center justify-center gap-2 disabled:opacity-45"
      >
        <Coins className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span className="font-mono tabular-nums">
          確認登記投幣（{selectedSerials.length}/{MAX_TEAM_BET_SIZE} 人
          {previewSteps > 0 ? `・${previewSteps} 格` : ''}）
        </span>
      </button>

      {/* Collapsible Field Jail Toggle */}
      <div className="pt-1 border-t border-white/10">
        <button
          type="button"
          aria-expanded={jailDrawerOpen}
          onClick={() => {
            audioFX.playTick();
            setJailDrawerOpen((v) => !v);
          }}
          className="w-full min-h-[42px] px-3 py-1.5 rounded-xl pv-btn-ghost text-[11px] font-extrabold flex items-center justify-between gap-2 text-rose-200"
        >
          <span className="flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>監獄狀態標記（目前 {jailedCount} 人坐監）</span>
          </span>
          <span>{jailDrawerOpen ? '收合 ▴' : '展開 ▾'}</span>
        </button>
        {jailDrawerOpen && (
          <div className="mt-2 rounded-xl pv-well p-2.5 space-y-2 pv-pop-in">
            <p className="text-[10.5px] text-[#c7dbd2] leading-snug">
              點選編號可即時切換「坐監中／已釋放」狀態，坐監者將自動禁止參與任何據點投幣。
            </p>
            <div className="grid grid-cols-5 sm:grid-cols-8 gap-1">
              {allSerials.map((serial) => {
                const isJailed = jailStatusMap[toPlayerProfileKey(serial)]?.isJailed === true;
                const busy = jailBusySerial === serial;
                return (
                  <button
                    key={serial}
                    type="button"
                    disabled={busy || !canOperate}
                    onClick={() => void handleToggleJail(serial)}
                    className={`min-h-[38px] rounded-lg border font-mono tabular-nums text-[11px] font-extrabold flex items-center justify-center gap-0.5 transition-all active:scale-95 disabled:opacity-50 ${
                      isJailed
                        ? 'bg-crimson-800 border-rose-400 text-white'
                        : 'bg-black/30 border-white/15 text-[#c7dbd2] hover:border-white/35'
                    }`}
                  >
                    {isJailed ? (
                      <Lock className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                    ) : (
                      <Unlock className="w-2.5 h-2.5 shrink-0 opacity-60" aria-hidden="true" />
                    )}
                    <span>{serial}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Secondary Confirmation Modal (Zero faction/direction leakage!) */}
      <BottomSheetModal
        open={confirmOpen}
        onClose={() => {
          if (!submitting) setConfirmOpen(false);
        }}
        variant="twist"
        emoji="🪙"
        title="確認登記投幣"
        subtitle={`據點 ${selectedBaseId}・送出後由系統自動判定方向並保密結算`}
      >
        <div className="space-y-4 text-xs">
          <div className="rounded-xl pv-twist-well border-gold-400/40 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#d5c3d1] font-bold">駐守據點</span>
              <span className="font-serif font-extrabold text-gold-200">
                {activeBaseInfo?.name ?? `據點 ${selectedBaseId}`}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#d5c3d1] font-bold">參與人數</span>
              <span className="font-mono tabular-nums font-extrabold text-white text-sm">
                {selectedSerials.length} 人
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#d5c3d1] font-bold">紅鼻隊長</span>
              <span className="font-extrabold text-gold-200">
                {hasRedNoseCaptain ? '🦌 有（結算額外 +1 格進度）' : '無'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-white/10">
              <span className="text-[#d5c3d1] font-bold">推進格數</span>
              <span className="font-mono tabular-nums font-extrabold text-base text-gold-100">
                {selectedSerials.length}
                {hasRedNoseCaptain ? ' + 1' : ''} ＝ {previewSteps} 格（方向由系統自動結算）
              </span>
            </div>
            <div className="space-y-1.5 pt-1 border-t border-white/10">
              <div className="text-[11px] text-[#d5c3d1] font-bold">參與玩家編號</div>
              <div className="flex flex-wrap gap-1.5">
                {selectedSerials.map((s) => (
                  <span
                    key={s}
                    className="px-2.5 py-1 rounded-full bg-gold-400/20 border border-gold-300/60 font-mono tabular-nums font-extrabold text-gold-100"
                  >
                    {s} 號{playerNamesMap[s] ? ` · ${playerNamesMap[s]}` : ''}
                  </span>
                ))}
              </div>
            </div>
            <div className="rounded-lg bg-black/30 border border-white/10 px-3 py-2 text-[11px] text-[#cfe3da] leading-relaxed">
              確認後將為上述成員鎖定{' '}
              <strong className="font-mono text-gold-200">{config.cooldownMinutes} 分鐘</strong>{' '}
              本據點冷卻，請於完成後統一派發<strong>金色榮譽貼紙</strong>。
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={() => setConfirmOpen(false)}
              className="min-h-[48px] rounded-xl pv-btn-ghost font-extrabold text-xs disabled:opacity-50"
            >
              返回修改
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleCommitBet()}
              className="min-h-[48px] rounded-xl pv-btn-brass font-extrabold text-sm disabled:opacity-50"
            >
              {submitting ? '登記中…' : '確定登記'}
            </button>
          </div>
        </div>
      </BottomSheetModal>
    </div>
  );
};
