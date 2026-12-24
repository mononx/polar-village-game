import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Shuffle,
  Trash2,
} from 'lucide-react';
import { audioFX } from '../../lib/audio';
import type { CheckpointId } from '../../lib/areaControlSync';
import {
  MAX_COOLDOWN_MINUTES,
  MIN_COOLDOWN_MINUTES,
  clearPlayerCooldownInCloud,
  formatRemainingMMSS,
  resetBaseSystemInCloud,
  setPlayerFactionOverrideInCloud,
  settleCoinBetLog,
  updateCooldownMinutesInCloud,
  type BaseSystemConfig,
  type CoinBetLogRecord,
  type CooldownsByBase,
  type EffectiveFaction,
  type PlayerCooldownRecord,
  type PlayerFactionOverride,
} from '../../lib/baseSystem';
import {
  OFFICIAL_PLAYER_COUNT,
  formatPlayerLabel,
  getAllOfficialCardSerials,
} from '../../lib/playerConfig';
import type { StaffCloudRole } from '../../lib/liveSync';

const CHECKPOINT_IDS: readonly CheckpointId[] = [1, 2, 3, 4, 5];

export interface GmBaseSystemMonitorPanelProps {
  syncConfigured: boolean;
  cloudRole: StaffCloudRole;
  roleShortTag: string;
  serverTimeOffsetMs: number;
  totalPlayers?: number;
  config: BaseSystemConfig;
  cooldowns: CooldownsByBase;
  coinLogs: CoinBetLogRecord[];
  overridesMap: Record<string, PlayerFactionOverride>;
  gmFactionsMap: Record<string, EffectiveFaction>;
  playerNamesMap: Record<string, string>;
  checkpointNamesMap: Map<number, { name: string; location: string }>;
  onToast?: (msg: string) => void;
}

/**
 * 總控（gm@polar-village.hk）專屬：
 * 各據點冷卻監控（含救援解除）、冷卻分鐘設定、轉身份道具陣營覆寫、以及完整隱密投幣流水帳。
 */
export const GmBaseSystemMonitorPanel: React.FC<GmBaseSystemMonitorPanelProps> = ({
  syncConfigured,
  cloudRole,
  roleShortTag,
  serverTimeOffsetMs,
  totalPlayers = OFFICIAL_PLAYER_COUNT,
  config,
  cooldowns,
  coinLogs,
  overridesMap,
  gmFactionsMap,
  playerNamesMap,
  checkpointNamesMap,
  onToast,
}) => {
  const isCommand = !syncConfigured || cloudRole === 'command';
  const [serverNowMs, setServerNowMs] = useState<number>(() => Date.now() + serverTimeOffsetMs);
  const [cooldownDraft, setCooldownDraft] = useState<number>(config.cooldownMinutes);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirmResetAll, setConfirmResetAll] = useState(false);

  // Role-switch override editor state
  const [overrideSerial, setOverrideSerial] = useState('1');
  const [overrideFaction, setOverrideFaction] = useState<EffectiveFaction>('blue');
  const [overrideSource, setOverrideSource] = useState('轉身份道具');
  const [showOverrides, setShowOverrides] = useState(false);
  const [showLogs, setShowLogs] = useState(true);

  const serverTimeOffsetRef = useRef(serverTimeOffsetMs);
  serverTimeOffsetRef.current = serverTimeOffsetMs;
  const allSerials = useMemo(() => getAllOfficialCardSerials(totalPlayers), [totalPlayers]);

  useEffect(() => {
    setCooldownDraft(config.cooldownMinutes);
  }, [config.cooldownMinutes]);

  useEffect(() => {
    const tick = () => setServerNowMs(Date.now() + serverTimeOffsetRef.current);
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [serverTimeOffsetMs]);

  useEffect(() => {
    if (!confirmResetAll) return;
    const id = window.setTimeout(() => setConfirmResetAll(false), 4000);
    return () => window.clearTimeout(id);
  }, [confirmResetAll]);

  const activeCooldownsByBase = useMemo(() => {
    const grouped: Record<CheckpointId, PlayerCooldownRecord[]> = {
      1: [],
      2: [],
      3: [],
      4: [],
      5: [],
    };
    for (const baseId of CHECKPOINT_IDS) {
      const map = cooldowns[baseId] ?? {};
      for (const rec of Object.values(map)) {
        if (rec.cooldownEndAt > serverNowMs) {
          grouped[baseId].push(rec);
        }
      }
      grouped[baseId].sort((a, b) => a.cooldownEndAt - b.cooldownEndAt);
    }
    return grouped;
  }, [cooldowns, serverNowMs]);

  const totalActiveCooldowns = useMemo(
    () => CHECKPOINT_IDS.reduce((sum, id) => sum + activeCooldownsByBase[id].length, 0),
    [activeCooldownsByBase],
  );

  const pendingLogs = useMemo(
    () => coinLogs.filter((log) => log.status === 'pending'),
    [coinLogs],
  );

  const activeOverrides = useMemo(
    () =>
      Object.values(overridesMap)
        .filter((o) => o.active)
        .sort((a, b) => Number(a.cardSerial) - Number(b.cardSerial)),
    [overridesMap],
  );

  if (!isCommand) {
    return null;
  }

  const handleSaveCooldownMinutes = async () => {
    if (busyKey) return;
    audioFX.playTick();
    setBusyKey('cfg');
    setFeedback(null);
    const res = await updateCooldownMinutesInCloud({
      cooldownMinutes: cooldownDraft,
      serverNowMs: Date.now() + serverTimeOffsetRef.current,
      actorRoleTag: roleShortTag,
    });
    setBusyKey(null);
    if (!res.ok) {
      audioFX.playError();
      setFeedback({ ok: false, text: res.error });
      return;
    }
    audioFX.playTick();
    const msg = `已更新各據點獨立冷卻時間為 ${res.cooldownMinutes} 分鐘。`;
    setFeedback({ ok: true, text: msg });
    onToast?.(msg);
  };

  const handleClearCooldown = async (baseId: CheckpointId, rec: PlayerCooldownRecord) => {
    const key = `cd_${baseId}_${rec.playerId}`;
    if (busyKey) return;
    audioFX.playTick();
    setBusyKey(key);
    setFeedback(null);
    const res = await clearPlayerCooldownInCloud({ baseId, playerId: rec.playerId });
    setBusyKey(null);
    if (!res.ok) {
      audioFX.playError();
      setFeedback({ ok: false, text: res.error });
      return;
    }
    const msg = `已解除 據點${baseId}・${formatPlayerLabel(rec.cardSerial)} 的冷卻。`;
    setFeedback({ ok: true, text: msg });
    onToast?.(msg);
  };

  const handleSettlePendingNow = async (logId?: string) => {
    if (busyKey) return;
    const targets = logId ? pendingLogs.filter((l) => l.id === logId) : pendingLogs;
    if (targets.length === 0) return;
    audioFX.playTick();
    setBusyKey(logId ?? 'settle_all');
    setFeedback(null);
    let okCount = 0;
    let lastError = '';
    for (const target of targets) {
      const res = await settleCoinBetLog({
        logId: target.id,
        serverNowMs: Date.now() + serverTimeOffsetRef.current,
        actorRoleTag: roleShortTag,
        gmFactionsMap: Object.keys(gmFactionsMap).length > 0 ? gmFactionsMap : undefined,
        overridesMap,
      });
      if (res.ok) okCount += 1;
      else lastError = res.error;
    }
    setBusyKey(null);
    if (lastError) {
      audioFX.playError();
      setFeedback({ ok: false, text: `已結算 ${okCount} 筆，部分失敗：${lastError}` });
      return;
    }
    audioFX.playVictory();
    const msg = `✅ 已完成 ${okCount} 筆待結算投幣紀錄之方向判定與結界同步！`;
    setFeedback({ ok: true, text: msg });
    onToast?.(msg);
  };

  const handleSaveOverride = async () => {
    if (busyKey) return;
    audioFX.playTick();
    setBusyKey('ov_save');
    setFeedback(null);
    const res = await setPlayerFactionOverrideInCloud({
      cardSerial: overrideSerial,
      active: true,
      faction: overrideFaction,
      source: overrideSource.trim() || '轉身份道具',
      serverNowMs: Date.now() + serverTimeOffsetRef.current,
      actorRoleTag: roleShortTag,
    });
    setBusyKey(null);
    if (!res.ok) {
      audioFX.playError();
      setFeedback({ ok: false, text: res.error });
      return;
    }
    const msg = `已設定 ${overrideSerial} 號生效「轉身份效果」為${overrideFaction === 'blue' ? '藍隊' : '紅隊'}。`;
    setFeedback({ ok: true, text: msg });
    onToast?.(msg);
  };

  const handleRemoveOverride = async (cardSerial: string) => {
    if (busyKey) return;
    audioFX.playTick();
    setBusyKey(`ov_del_${cardSerial}`);
    const res = await setPlayerFactionOverrideInCloud({
      cardSerial,
      active: false,
      faction: 'red',
      serverNowMs: Date.now() + serverTimeOffsetRef.current,
      actorRoleTag: roleShortTag,
    });
    setBusyKey(null);
    if (!res.ok) {
      audioFX.playError();
      setFeedback({ ok: false, text: res.error });
      return;
    }
    onToast?.(`已移除 ${cardSerial} 號的轉身份覆寫效果`);
  };

  const handleResetAllTap = async () => {
    if (!confirmResetAll) {
      audioFX.playWarningTick();
      setConfirmResetAll(true);
      return;
    }
    audioFX.playTick();
    setConfirmResetAll(false);
    setBusyKey('reset_all');
    const res = await resetBaseSystemInCloud();
    setBusyKey(null);
    if (!res.ok) {
      audioFX.playError();
      setFeedback({ ok: false, text: res.error });
      return;
    }
    const msg = '已清空所有冷卻紀錄、轉身份覆寫與投幣流水帳。';
    setFeedback({ ok: true, text: msg });
    onToast?.(msg);
  };

  return (
    <div className="rounded-2xl pv-twist-card border-gold-400/50 p-4 space-y-3.5 text-xs">
      <div className="flex items-start justify-between gap-2">
        <div className="space-y-0.5 min-w-0">
          <h3 className="font-serif text-[15px] font-extrabold text-gold-200 flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
            <span>總控監控：冷卻名單與完整投幣流水帳</span>
          </h3>
          <p className="text-[11px] text-[#d5c3d1] leading-snug">
            僅總控帳號可見成員真實陣營、推動方向（+ / −）與解除冷卻按鈕；前線關主完全隔離。
          </p>
        </div>
        <span className="px-2 py-0.5 rounded-full bg-gold-500/20 border border-gold-400/50 font-mono text-[10px] font-extrabold text-gold-200 shrink-0">
          GM 專屬
        </span>
      </div>

      {feedback && (
        <div
          role={feedback.ok ? 'status' : 'alert'}
          className={`rounded-xl px-3 py-2 border text-[11px] font-bold flex items-center gap-1.5 ${
            feedback.ok
              ? 'bg-emerald-950/85 border-emerald-400/60 text-emerald-100'
              : 'bg-crimson-950/85 border-rose-400/60 text-rose-100'
          }`}
        >
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Pending auto-settlement banner */}
      {pendingLogs.length > 0 && (
        <div className="rounded-xl bg-amber-950/85 border border-amber-400/65 px-3 py-2.5 flex items-center justify-between gap-2">
          <span className="text-[11px] font-extrabold text-amber-100">
            ⏳ 偵測到 <span className="font-mono tabular-nums">{pendingLogs.length}</span> 筆前線關主待結算投幣
          </span>
          <button
            type="button"
            disabled={busyKey !== null}
            onClick={() => void handleSettlePendingNow()}
            className="min-h-[34px] px-2.5 py-1 rounded-lg pv-btn-brass text-[11px] font-extrabold flex items-center gap-1 shrink-0 disabled:opacity-50"
          >
            <RefreshCw className={`w-3 h-3 ${busyKey === 'settle_all' ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>立即結算</span>
          </button>
        </div>
      )}

      {/* Cooldown duration setting */}
      <div className="rounded-xl pv-well p-3 flex flex-wrap items-center justify-between gap-2">
        <label htmlFor="gm-cooldown-minutes" className="text-[11px] font-bold text-[#cfe3da]">
          預設投幣冷卻分鐘數（{MIN_COOLDOWN_MINUTES}～{MAX_COOLDOWN_MINUTES} 分）
        </label>
        <div className="flex items-center gap-1.5">
          <input
            id="gm-cooldown-minutes"
            type="number"
            min={MIN_COOLDOWN_MINUTES}
            max={MAX_COOLDOWN_MINUTES}
            value={cooldownDraft}
            onChange={(e) => setCooldownDraft(Math.max(MIN_COOLDOWN_MINUTES, Math.min(MAX_COOLDOWN_MINUTES, Number(e.target.value) || 10)))}
            className="w-16 min-h-[36px] px-2 rounded-lg bg-pine-950 border border-gold-500/35 text-center font-mono tabular-nums font-extrabold text-gold-200 focus:outline-none focus:border-gold-300"
          />
          <button
            type="button"
            disabled={busyKey !== null}
            onClick={() => void handleSaveCooldownMinutes()}
            className="min-h-[36px] px-3 rounded-lg pv-btn-brass text-[11px] font-extrabold disabled:opacity-50"
          >
            儲存
          </button>
        </div>
      </div>

      {/* Per-base active cooldown monitor */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-[11px] font-extrabold text-gold-200">
          <span className="flex items-center gap-1">
            <Clock className="w-3.5 h-3.5 text-gold-300" aria-hidden="true" />
            <span>各據點即時冷卻名單（共 {totalActiveCooldowns} 筆冷卻中）</span>
          </span>
        </div>
        {totalActiveCooldowns === 0 ? (
          <div className="rounded-xl pv-well px-3 py-2.5 text-[11px] text-[#9bb8ab] text-center">
            目前所有據點皆無冷卻中的玩家
          </div>
        ) : (
          <div className="space-y-2">
            {CHECKPOINT_IDS.map((baseId) => {
              const list = activeCooldownsByBase[baseId];
              if (list.length === 0) return null;
              const info = checkpointNamesMap.get(baseId);
              return (
                <div key={baseId} className="rounded-xl pv-well p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-extrabold text-gold-300">
                    <span>{info?.name ?? `據點 ${baseId}`}</span>
                    <span className="font-mono tabular-nums">{list.length} 人冷卻中</span>
                  </div>
                  <div className="space-y-1">
                    {list.map((rec) => {
                      const remMs = rec.cooldownEndAt - serverNowMs;
                      const name = playerNamesMap[rec.cardSerial] ?? `村民 ${rec.cardSerial}`;
                      const key = `cd_${baseId}_${rec.playerId}`;
                      return (
                        <div
                          key={rec.playerId}
                          className="flex items-center justify-between gap-2 rounded-lg bg-black/35 px-2.5 py-1.5 text-[11px]"
                        >
                          <div className="min-w-0 truncate">
                            <span className="font-mono tabular-nums font-extrabold text-white">
                              {rec.cardSerial} 號
                            </span>{' '}
                            <span className="text-[#dceae3]">{name}</span>
                            <span className="font-mono tabular-nums text-[#8ea99d] ml-1.5">
                              上次 {rec.betTimeText}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="font-mono tabular-nums font-extrabold text-amber-300">
                              {formatRemainingMMSS(remMs)}
                            </span>
                            <button
                              type="button"
                              disabled={busyKey !== null}
                              onClick={() => void handleClearCooldown(baseId, rec)}
                              className="min-h-[30px] px-2 py-0.5 rounded-lg bg-crimson-800/90 hover:bg-crimson-700 border border-rose-400/50 text-[10px] font-extrabold text-rose-100 active:scale-95 disabled:opacity-50"
                            >
                              {busyKey === key ? '…' : '解除冷卻'}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Active Role-Switch Item Overrides */}
      <div className="rounded-xl pv-well p-2.5 space-y-2">
        <button
          type="button"
          aria-expanded={showOverrides}
          onClick={() => {
            audioFX.playTick();
            setShowOverrides((v) => !v);
          }}
          className="w-full flex items-center justify-between text-[11px] font-extrabold text-sky-200"
        >
          <span className="flex items-center gap-1.5">
            <Shuffle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>轉身份道具覆寫（生效中 {activeOverrides.length} 人）</span>
          </span>
          <span>{showOverrides ? '收合 ▴' : '展開 ▾'}</span>
        </button>
        {showOverrides && (
          <div className="space-y-2.5 pt-1 border-t border-white/10">
            <p className="text-[10.5px] text-[#b4cec2] leading-relaxed">
              僅登記生效中的「轉身份道具」效果；若玩家僅持有「假身份卡」防查驗道具，請勿在此設定，系統會維持依真實底牌計算。
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
              <select
                aria-label="選擇轉身份玩家編號"
                value={overrideSerial}
                onChange={(e) => setOverrideSerial(e.target.value)}
                className="min-h-[38px] px-2 rounded-lg bg-pine-950 border border-white/20 text-white font-mono text-[11px]"
              >
                {allSerials.map((s) => (
                  <option key={s} value={s}>
                    {s} 號{playerNamesMap[s] ? ` · ${playerNamesMap[s]}` : ''}
                  </option>
                ))}
              </select>
              <select
                aria-label="選擇轉身份後有效陣營"
                value={overrideFaction}
                onChange={(e) => setOverrideFaction(e.target.value as EffectiveFaction)}
                className="min-h-[38px] px-2 rounded-lg bg-pine-950 border border-white/20 text-white text-[11px] font-bold"
              >
                <option value="blue">🔵 轉為藍隊</option>
                <option value="red">🔴 轉為紅隊</option>
              </select>
              <input
                type="text"
                value={overrideSource}
                onChange={(e) => setOverrideSource(e.target.value)}
                placeholder="備註（如：轉身份道具）"
                className="min-h-[38px] px-2 rounded-lg bg-pine-950 border border-white/20 text-white text-[11px]"
              />
            </div>
            <button
              type="button"
              disabled={busyKey !== null}
              onClick={() => void handleSaveOverride()}
              className="w-full min-h-[38px] rounded-lg pv-btn-brass text-[11px] font-extrabold disabled:opacity-50"
            >
              新增／更新轉身份效果
            </button>
            {activeOverrides.length > 0 && (
              <div className="space-y-1">
                {activeOverrides.map((ov) => (
                  <div
                    key={ov.playerId}
                    className="flex items-center justify-between gap-2 rounded-lg bg-black/35 px-2.5 py-1.5 text-[11px]"
                  >
                    <span className="truncate">
                      <span className="font-mono font-extrabold text-white">{ov.cardSerial} 號</span>{' '}
                      <span className={ov.faction === 'blue' ? 'text-sky-300 font-bold' : 'text-rose-300 font-bold'}>
                        → {ov.faction === 'blue' ? '🔵 藍隊' : '🔴 紅隊'}
                      </span>
                      {ov.source ? <span className="text-[#8ea99d] ml-1.5">({ov.source})</span> : null}
                    </span>
                    <button
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() => void handleRemoveOverride(ov.cardSerial)}
                      className="p-1 rounded text-rose-300 hover:bg-rose-500/20 disabled:opacity-50"
                      aria-label={`移除 ${ov.cardSerial} 號轉身份覆寫`}
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Complete Confidential Coin Bet Ledger */}
      <div className="rounded-xl pv-well p-2.5 space-y-2">
        <button
          type="button"
          aria-expanded={showLogs}
          onClick={() => {
            audioFX.playTick();
            setShowLogs((v) => !v);
          }}
          className="w-full flex items-center justify-between text-[11px] font-extrabold text-gold-200"
        >
          <span className="font-mono tabular-nums">
            📜 完整投幣流水帳（{coinLogs.length} 筆）
          </span>
          <span>{showLogs ? '收合 ▴' : '展開 ▾'}</span>
        </button>
        {showLogs && (
          <div className="max-h-72 overflow-y-auto space-y-1.5 pt-1 border-t border-white/10">
            {coinLogs.length === 0 ? (
              <div className="text-center text-[11px] text-[#9bb8ab] py-2">
                尚無組隊投幣紀錄
              </div>
            ) : (
              coinLogs.slice(0, 80).map((log) => {
                const isSettled = log.status === 'settled';
                const deltaText =
                  isSettled && log.delta !== undefined
                    ? `${log.delta > 0 ? `+${log.delta}` : log.delta} 格`
                    : '待結算';
                return (
                  <div
                    key={log.id}
                    className="rounded-lg bg-black/35 border border-white/10 px-2.5 py-2 space-y-1 text-[11px]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono tabular-nums text-[#b4cec2] truncate">
                        {log.betTimeText}・據點{log.baseId}・{log.coins}幣・{log.submittedByRole}
                      </span>
                      <div className="flex items-center gap-1 shrink-0 flex-wrap justify-end">
                        {log.cappedByLimit && (
                          <span className="px-1.5 py-0.5 rounded-full bg-rose-950/85 border border-rose-400/55 text-[9.5px] font-extrabold text-rose-200 whitespace-nowrap">
                            上限3格封頂
                          </span>
                        )}
                        {log.hasRedNoseCaptain && (
                          <span className="px-1.5 py-0.5 rounded-full bg-amber-950/85 border border-gold-400/60 text-[10px] font-extrabold text-gold-200 whitespace-nowrap">
                            🦌紅鼻+1
                          </span>
                        )}
                        <span
                          className={`px-2 py-0.5 rounded-full font-mono tabular-nums text-[10px] font-extrabold border shrink-0 ${
                            !isSettled
                              ? 'bg-amber-950/80 border-amber-400/60 text-amber-200'
                              : log.delta === 0
                              ? 'bg-zinc-900/90 border-zinc-500/60 text-zinc-200'
                              : log.direction === '+'
                              ? 'bg-navy-900/90 border-sky-400/60 text-sky-200'
                              : 'bg-crimson-900/90 border-rose-400/60 text-rose-200'
                          }`}
                        >
                          {deltaText}
                        </span>
                      </div>
                    </div>
                    {isSettled && (
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-[#9bb8ab] font-mono tabular-nums">
                        {log.ruleLabel && <span className="text-gold-200/90">{log.ruleLabel}</span>}
                        <span className="text-amber-200/90">
                          貼紙 {log.stickersToAward ?? (log.baseSteps ?? 0) * 2} 張
                        </span>
                        {log.remainderCoins && log.remainderCoins > 0 ? (
                          <span>餘 {log.remainderCoins} 幣</span>
                        ) : null}
                      </div>
                    )}
                    <div className="flex flex-wrap items-center gap-1">
                      {log.cardSerials.map((serial, idx) => {
                        const resolved = log.resolvedMembers?.find((m) => m.cardSerial === serial);
                        const name = log.playerNames[idx] || playerNamesMap[serial];
                        return (
                          <span
                            key={serial}
                            className={`px-1.5 py-0.5 rounded-md font-mono text-[10px] font-bold border ${
                              !resolved
                                ? 'bg-white/5 border-white/15 text-[#dceae3]'
                                : resolved.effectiveFaction === 'blue'
                                ? 'bg-navy-900/80 border-sky-400/45 text-sky-200'
                                : 'bg-crimson-900/80 border-rose-400/45 text-rose-200'
                            }`}
                          >
                            {serial}號{name && name !== `村民 ${serial}` ? `(${name})` : ''}
                            {resolved ? (resolved.effectiveFaction === 'blue' ? ' 藍' : ' 紅') : ''}
                            {resolved?.switchedByItem ? '⇄' : ''}
                          </span>
                        );
                      })}
                      {!isSettled && (
                        <button
                          type="button"
                          disabled={busyKey !== null}
                          onClick={() => void handleSettlePendingNow(log.id)}
                          className="ml-auto px-2 py-0.5 rounded bg-gold-400/20 border border-gold-300/60 text-[10px] font-extrabold text-gold-200"
                        >
                          結算
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>

      {/* Rescue Reset */}
      <button
        type="button"
        disabled={busyKey !== null}
        onClick={() => void handleResetAllTap()}
        className={`w-full min-h-[40px] rounded-xl border text-[11px] font-extrabold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50 ${
          confirmResetAll
            ? 'bg-crimson-700 border-amber-300 text-white'
            : 'pv-btn-ghost border-rose-500/40 text-rose-200'
        }`}
      >
        <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
        <span>
          {confirmResetAll ? '⚠️ 再點一次清空全部冷卻與投幣流水帳' : '清空全部冷卻／轉身份覆寫／投幣流水帳'}
        </span>
      </button>
    </div>
  );
};
