import React, { useEffect, useMemo, useRef, useState } from 'react';
import { STAFF_ROLES, type StaffRoleId } from '../../data/handbook';
import { audioFX } from '../../lib/audio';
import { getFirebaseConfig, isLiveSyncConfigured } from '../../lib/firebaseConfig';
import {
  buildLedgerClaimKey,
  canStaffConfirmPreset,
  clearAllGameLedgerInCloud,
  computePlayerLedgerPoints,
  confirmGmEventInCloud,
  DEFAULT_LEDGER_CONFIG,
  formatLedgerPointsLabel,
  getOfficialPlayerSerials,
  getStationLabel,
  LEDGER_EVENT_PRESETS,
  roleIdToDefaultStationId,
  setLedgerVisibilityConfigInCloud,
  subscribeGameLedger,
  type GmLedgerEvent,
  type LedgerClaimRecord,
  type LedgerConfig,
  type LedgerEventCategory,
} from '../../lib/gmEventLedger';
import {
  getStaffCloudRole,
  subscribeStaffCloudAuth,
  type LiveConnectionStatus,
  type StaffCloudRole,
} from '../../lib/liveSync';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Cloud,
  Eye,
  EyeOff,
  Lock,
  ShieldCheck,
  Trash2,
} from 'lucide-react';

const STAFF_ROLE_STORAGE_KEY = 'polar_staff_selected_role_v1';

export interface GmKnownPlayerHint {
  cardSerial?: string;
  playerName: string;
}

export interface GmEventConfirmPanelProps {
  syncConfigured?: boolean;
  liveStatus?: LiveConnectionStatus;
  cloudRole?: StaffCloudRole;
  roleId?: StaffRoleId;
  roleShortTag?: string;
  serverTimeOffsetMs?: number;
  knownPlayers?: GmKnownPlayerHint[];
  ledgerConfig?: LedgerConfig;
  stationEvents?: GmLedgerEvent[];
  allEvents?: GmLedgerEvent[];
  onToggleAllowPlayerLiveScore?: (allow: boolean) => Promise<void> | void;
  onOpenCloudLogin?: () => void;
  onToast?: (msg: string) => void;
}

type PresetCategoryFilter = 'all' | LedgerEventCategory;

function readSavedStaffRole(): StaffRoleId {
  try {
    const saved = localStorage.getItem(STAFF_ROLE_STORAGE_KEY) as StaffRoleId | null;
    if (saved && STAFF_ROLES.some((r) => r.id === saved)) return saved;
  } catch {
    // ignore
  }
  return 'command';
}

function formatClockHMS(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '—';
  return new Date(ms).toTimeString().slice(0, 8);
}

export const GmEventConfirmPanel: React.FC<GmEventConfirmPanelProps> = ({
  syncConfigured: syncConfiguredProp,
  liveStatus = 'connected',
  cloudRole: cloudRoleProp,
  roleId: roleIdProp,
  roleShortTag: roleShortTagProp,
  serverTimeOffsetMs = 0,
  knownPlayers = [],
  ledgerConfig: ledgerConfigProp,
  stationEvents: stationEventsProp,
  allEvents: allEventsProp,
  onToggleAllowPlayerLiveScore,
  onOpenCloudLogin,
  onToast,
}) => {
  const syncConfigured = useMemo(
    () => syncConfiguredProp ?? isLiveSyncConfigured(),
    [syncConfiguredProp],
  );
  const firebaseCfg = useMemo(() => getFirebaseConfig(), []);
  const officialSerials = useMemo(() => getOfficialPlayerSerials(), []);

  const [fallbackCloudRole, setFallbackCloudRole] = useState<StaffCloudRole>('none');
  const [fallbackRoleId] = useState<StaffRoleId>(readSavedStaffRole);

  useEffect(() => {
    if (cloudRoleProp !== undefined || !syncConfigured) return;
    return subscribeStaffCloudAuth((u) => {
      setFallbackCloudRole(getStaffCloudRole(u, firebaseCfg.defaultStaffEmail));
    });
  }, [cloudRoleProp, syncConfigured, firebaseCfg.defaultStaffEmail]);

  const cloudRole = cloudRoleProp ?? fallbackCloudRole;
  const roleId = roleIdProp ?? fallbackRoleId;
  const roleShortTag =
    roleShortTagProp ?? STAFF_ROLES.find((r) => r.id === roleId)?.shortTag ?? '工作人員';
  const isCommand = cloudRole === 'command';
  const stationId = useMemo(() => roleIdToDefaultStationId(roleId), [roleId]);

  const [internalConfig, setInternalConfig] = useState<LedgerConfig>({ ...DEFAULT_LEDGER_CONFIG });
  const [internalAllEvents, setInternalAllEvents] = useState<GmLedgerEvent[]>([]);
  const [internalStationEvents, setInternalStationEvents] = useState<GmLedgerEvent[]>([]);
  const [claimsMap, setClaimsMap] = useState<Record<string, LedgerClaimRecord>>({});
  const [syncError, setSyncError] = useState('');

  const shouldSubscribeLedger =
    syncConfigured &&
    cloudRole !== 'none' &&
    (ledgerConfigProp === undefined ||
      stationEventsProp === undefined ||
      (isCommand && allEventsProp === undefined));

  useEffect(() => {
    if (!syncConfigured || cloudRole === 'none') {
      setInternalConfig({ ...DEFAULT_LEDGER_CONFIG });
      setInternalAllEvents([]);
      setInternalStationEvents([]);
      setClaimsMap({});
      setSyncError('');
      return;
    }

    return subscribeGameLedger({
      stationId,
      isCommand,
      onConfig: (cfg) => {
        setSyncError('');
        setInternalConfig(cfg);
      },
      onEvents: (list) => {
        setSyncError('');
        setInternalAllEvents(list);
      },
      onStationEvents: (list) => {
        setSyncError('');
        setInternalStationEvents(list);
      },
      onClaims: (map) => {
        setClaimsMap(map);
      },
      onError: (err) => setSyncError(err),
    });
  }, [syncConfigured, cloudRole, isCommand, stationId, shouldSubscribeLedger]);

  const ledgerConfig = ledgerConfigProp ?? internalConfig;
  const allEvents = allEventsProp ?? internalAllEvents;
  const stationEvents = stationEventsProp ?? internalStationEvents;

  const [selectedSerial, setSelectedSerial] = useState<string>(() => officialSerials[2] ?? 'PV-03');
  const [playerNameInput, setPlayerNameInput] = useState<string>('');
  const [categoryFilter, setCategoryFilter] = useState<PresetCategoryFilter>('all');
  const [selectedPresetId, setSelectedPresetId] = useState<string>(() => {
    const firstAllowed = LEDGER_EVENT_PRESETS.find((p) =>
      roleId === 'command' ? true : p.allowedRoles.includes(roleId),
    );
    return firstAllowed?.id ?? LEDGER_EVENT_PRESETS[0].id;
  });

  const [submitBusy, setSubmitBusy] = useState(false);
  const [configBusy, setConfigBusy] = useState(false);
  const [clearBusy, setClearBusy] = useState(false);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const [showAllCommandEvents, setShowAllCommandEvents] = useState<boolean>(isCommand);

  const serverTimeOffsetRef = useRef(serverTimeOffsetMs);
  serverTimeOffsetRef.current = serverTimeOffsetMs;

  useEffect(() => {
    if (isCommand) setShowAllCommandEvents(true);
  }, [isCommand]);

  useEffect(() => {
    if (!confirmClearAll) return;
    const id = window.setTimeout(() => setConfirmClearAll(false), 4000);
    return () => window.clearTimeout(id);
  }, [confirmClearAll]);

  // Build map of known player names by cardSerial from props + existing events/claims
  const knownNameBySerial = useMemo(() => {
    const map = new Map<string, string>();
    for (const hint of knownPlayers) {
      if (hint.cardSerial && hint.playerName.trim()) {
        map.set(hint.cardSerial.toUpperCase(), hint.playerName.trim());
      }
    }
    for (const ev of allEvents.length > 0 ? allEvents : stationEvents) {
      if (ev.playerName && ev.playerName !== ev.cardSerial) {
        map.set(ev.cardSerial, ev.playerName);
      }
    }
    for (const claim of Object.values(claimsMap)) {
      if (claim.playerName && claim.playerName !== claim.cardSerial) {
        map.set(claim.cardSerial, claim.playerName);
      }
    }
    return map;
  }, [knownPlayers, allEvents, stationEvents, claimsMap]);

  // Auto-fill player name when switching cardSerial if input matches previous auto-filled value or is empty
  const lastAutoFilledRef = useRef<string>('');
  useEffect(() => {
    const known = knownNameBySerial.get(selectedSerial) ?? '';
    setPlayerNameInput((prev) => {
      if (!prev.trim() || prev === lastAutoFilledRef.current) {
        lastAutoFilledRef.current = known;
        return known;
      }
      return prev;
    });
  }, [selectedSerial, knownNameBySerial]);

  const filteredPresets = useMemo(() => {
    const list =
      categoryFilter === 'all'
        ? LEDGER_EVENT_PRESETS
        : LEDGER_EVENT_PRESETS.filter((p) => p.category === categoryFilter);
    // Sort presets matching current GM role first for fast outdoor mobile picking
    return [...list].sort((a, b) => {
      const aPerm = a.allowedRoles.includes(roleId) ? 0 : 1;
      const bPerm = b.allowedRoles.includes(roleId) ? 0 : 1;
      return aPerm - bPerm;
    });
  }, [categoryFilter, roleId]);

  const selectedPreset = useMemo(
    () =>
      filteredPresets.find((p) => p.id === selectedPresetId) ??
      LEDGER_EVENT_PRESETS.find((p) => p.id === selectedPresetId) ??
      LEDGER_EVENT_PRESETS[0],
    [filteredPresets, selectedPresetId],
  );

  const selectedPerm = useMemo(
    () =>
      canStaffConfirmPreset({
        cloudRole,
        actorRoleId: roleId,
        preset: selectedPreset,
      }),
    [cloudRole, roleId, selectedPreset],
  );

  const selectedClaimKey = useMemo(
    () => buildLedgerClaimKey(selectedPreset, selectedSerial),
    [selectedPreset, selectedSerial],
  );
  const existingClaimForSelection = claimsMap[selectedClaimKey] ?? null;

  const stationPointsSummary = useMemo(() => {
    const byPlayer = new Map<string, { serial: string; name: string; pts: number; count: number }>();
    for (const ev of stationEvents) {
      const curr = byPlayer.get(ev.cardSerial) ?? {
        serial: ev.cardSerial,
        name: ev.playerName,
        pts: 0,
        count: 0,
      };
      curr.pts += ev.pointsDelta;
      curr.count += 1;
      if (ev.playerName && ev.playerName !== ev.cardSerial) curr.name = ev.playerName;
      byPlayer.set(ev.cardSerial, curr);
    }
    return Array.from(byPlayer.values()).sort((a, b) => b.pts - a.pts || a.serial.localeCompare(b.serial));
  }, [stationEvents]);

  const allLedgerTotalByPlayer = useMemo(() => {
    const grouped = new Map<string, GmLedgerEvent[]>();
    for (const ev of allEvents) {
      const arr = grouped.get(ev.cardSerial) ?? [];
      arr.push(ev);
      grouped.set(ev.cardSerial, arr);
    }
    return Array.from(grouped.entries())
      .map(([serial, evs]) => ({
        serial,
        name: evs.find((e) => e.playerName !== serial)?.playerName ?? serial,
        pts: computePlayerLedgerPoints(evs),
        count: evs.length,
      }))
      .sort((a, b) => b.pts - a.pts || a.serial.localeCompare(b.serial));
  }, [allEvents]);

  if (!syncConfigured) {
    return (
      <div className="rounded-2xl pv-twist-well border border-amber-400/45 p-4 space-y-2 text-xs text-center">
        <div className="font-serif text-sm font-extrabold text-gold-200">
          尚未設定 Firebase 雲端資料庫
        </div>
        <p className="text-[#d3c1cf] leading-relaxed">
          接駁 Firebase Realtime Database 後，各崗位工作人員可即時確認道具交回、劇情事件及關卡互動並跨機同步全場紀錄。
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
            現場道具交回、唯一劇情事件與關卡互動確認均須核對 GM 雲端權限，請先登入關主或總控帳號。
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
            <span>☁️ 登入關主／總控帳號同步事件</span>
          </button>
        )}
      </div>
    );
  }

  const handleConfirmSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    audioFX.unlock();
    setSubmitBusy(true);
    setFeedback(null);

    const res = await confirmGmEventInCloud({
      cardSerial: selectedSerial,
      playerName: playerNameInput.trim() || knownNameBySerial.get(selectedSerial) || selectedSerial,
      presetId: selectedPreset.id,
      actorRoleId: roleId,
      actorRoleTag: roleShortTag,
      nowMs: Date.now() + serverTimeOffsetRef.current,
    });

    setSubmitBusy(false);

    if (res.ok) {
      audioFX.playVictory();
      setFeedback({ ok: true, message: res.message });
      onToast?.(res.message);
    } else {
      audioFX.playError();
      setFeedback({ ok: false, message: res.message });
      onToast?.(res.message);
    }
  };

  const handleTogglePlayerView = async () => {
    if (!isCommand || configBusy) return;
    audioFX.playTick();
    const nextAllow = !ledgerConfig.allowPlayerLiveScore;
    setConfigBusy(true);
    if (onToggleAllowPlayerLiveScore) {
      await onToggleAllowPlayerLiveScore(nextAllow);
    } else {
      const res = await setLedgerVisibilityConfigInCloud({
        allowPlayerLiveScore: nextAllow,
        allowPlayerPropView: nextAllow,
        updatedAtMs: Date.now() + serverTimeOffsetRef.current,
        updatedBy: roleShortTag,
      });
      if (!res.ok) {
        audioFX.playError();
        setFeedback({ ok: false, message: res.error });
        onToast?.(res.error);
      } else {
        onToast?.(
          nextAllow
            ? '👁️ 已公開：玩家現可於積分頁即時查看本人官方確認紀錄'
            : '🔒 已關閉公開：官方確認紀錄僅限工作人員查看',
        );
      }
    }
    setConfigBusy(false);
  };

  const handleClearAllTap = async () => {
    if (!isCommand || clearBusy) return;
    if (!confirmClearAll) {
      audioFX.playWarningTick();
      setConfirmClearAll(true);
      return;
    }
    setConfirmClearAll(false);
    setClearBusy(true);
    const res = await clearAllGameLedgerInCloud();
    setClearBusy(false);
    if (res.ok) {
      audioFX.playTick();
      setFeedback({ ok: true, message: '已清空雲端全部現場確認紀錄與唯一事件鎖定狀態。' });
      onToast?.('已清空雲端全部現場事件總帳');
    } else {
      audioFX.playError();
      setFeedback({ ok: false, message: res.error });
      onToast?.(res.error);
    }
  };

  return (
    <div className="space-y-3 text-xs">
      {/* Live Multi-GM Sync Strip */}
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
              ? '雲端訊號重連中，恢復後會自動同步'
              : `多 GM 現場確認即時同步中（${roleShortTag}｜${isCommand ? '全場總控權限' : getStationLabel(stationId)}）`}
          </span>
        </div>
        <span className="px-2 py-0.5 rounded-full bg-black/35 border border-emerald-400/40 font-mono tabular-nums font-extrabold text-emerald-100 shrink-0 whitespace-nowrap">
          {isCommand ? `全場 ${allEvents.length} 筆` : `本關 ${stationEvents.length} 筆`}
        </span>
      </div>

      {syncError && (
        <div
          role="alert"
          className="rounded-xl bg-crimson-900/80 border border-rose-400/50 px-3 py-2 text-[11px] font-bold text-rose-100 text-center"
        >
          {syncError}
        </div>
      )}

      {/* Command Visibility Toggle (opt: allowPlayerLiveScore) */}
      {isCommand && (
        <div className="rounded-2xl pv-twist-well border border-gold-500/35 p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 font-extrabold text-gold-200 min-w-0">
              {ledgerConfig.allowPlayerLiveScore ? (
                <Eye className="w-4 h-4 text-emerald-300 shrink-0" aria-hidden="true" />
              ) : (
                <EyeOff className="w-4 h-4 text-amber-300 shrink-0" aria-hidden="true" />
              )}
              <span className="truncate">玩家公開開關（官方紀錄只讀）</span>
            </div>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border whitespace-nowrap ${
                ledgerConfig.allowPlayerLiveScore
                  ? 'bg-emerald-950/85 border-emerald-400/60 text-emerald-200'
                  : 'bg-black/45 border-amber-400/45 text-amber-200'
              }`}
            >
              {ledgerConfig.allowPlayerLiveScore ? '👁️ 已公開' : '🔒 僅 GM 可見'}
            </span>
          </div>

          <label className="min-h-[48px] flex items-center justify-between gap-3 rounded-xl bg-black/35 border border-white/10 px-3 py-2 cursor-pointer focus-within:outline focus-within:outline-2 focus-within:outline-gold-300/85 focus-within:outline-offset-2">
            <input
              id="ledger-allow-player-live-score"
              type="checkbox"
              role="switch"
              aria-checked={ledgerConfig.allowPlayerLiveScore}
              disabled={configBusy}
              checked={ledgerConfig.allowPlayerLiveScore}
              onChange={() => void handleTogglePlayerView()}
              className="sr-only"
            />
            <span className="text-[11px] font-bold text-[#e6d6e3] leading-snug">
              規則容許公開：玩家即時睇官方得分與道具紀錄
            </span>
            <span
              aria-hidden="true"
              className={`w-11 h-6 rounded-full p-0.5 transition-colors shrink-0 flex items-center ${
                ledgerConfig.allowPlayerLiveScore
                  ? 'bg-emerald-500 justify-end'
                  : 'bg-white/20 justify-start'
              }`}
            >
              <span className="w-5 h-5 rounded-full bg-[#fff9eb] shadow" />
            </span>
          </label>
        </div>
      )}

      {/* Confirmation Form */}
      <form
        onSubmit={(e) => void handleConfirmSubmit(e)}
        aria-labelledby="gm-ledger-form-heading"
        className="rounded-2xl pv-twist-well border border-gold-500/35 p-3.5 space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <h3
            id="gm-ledger-form-heading"
            className="font-serif text-sm font-extrabold text-gold-200 flex items-center gap-1.5"
          >
            <ClipboardCheck className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
            <span>現場道具／劇情／關卡確認</span>
          </h3>
          <span className="px-2 py-0.5 rounded-full bg-black/40 border border-white/15 text-[10px] font-bold text-[#d3c1cf]">
            {roleShortTag}
          </span>
        </div>

        {/* Player Picker + Optional Name */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="space-y-1">
            <label htmlFor="ledger-player-serial" className="block text-[11px] font-extrabold text-gold-200">
              ① 選擇參加者村民證號 *
            </label>
            <select
              id="ledger-player-serial"
              name="cardSerial"
              value={selectedSerial}
              onChange={(e) => {
                audioFX.playTick();
                setSelectedSerial(e.target.value);
                setFeedback(null);
              }}
              className="w-full min-h-[46px] px-3 py-2 rounded-xl bg-black/45 border border-gold-500/40 font-mono text-base sm:text-xs font-bold text-[#f5f3ea] focus:outline-none focus:border-gold-300"
            >
              {officialSerials.map((serial) => {
                const knownName = knownNameBySerial.get(serial);
                return (
                  <option key={serial} value={serial}>
                    {serial}
                    {knownName ? ` — ${knownName}` : ''}
                  </option>
                );
              })}
            </select>
          </div>

          <div className="space-y-1">
            <label htmlFor="ledger-player-name" className="block text-[11px] font-extrabold text-[#e6d6e3]">
              玩家姓名／備註（自動帶入或手填）
            </label>
            <input
              id="ledger-player-name"
              name="playerName"
              type="text"
              maxLength={32}
              enterKeyHint="done"
              value={playerNameInput}
              onChange={(e) => {
                setPlayerNameInput(e.target.value);
                if (feedback) setFeedback(null);
              }}
              placeholder="選填，例如：陳小明"
              className="w-full min-h-[46px] px-3 py-2 rounded-xl bg-black/45 border border-white/15 text-base sm:text-xs font-bold text-[#f5f3ea] placeholder:text-[#867682] focus:outline-none focus:border-gold-300"
            />
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div className="space-y-1.5">
          <div className="text-[11px] font-extrabold text-gold-200">② 篩選確認類型</div>
          <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-black/35" role="group" aria-label="篩選事件類型">
            {(
              [
                { id: 'all', label: '全部' },
                { id: 'prop_return', label: '道具交回' },
                { id: 'plot_event', label: '劇情事件' },
                { id: 'checkpoint_clear', label: '關卡互動' },
              ] as const
            ).map((cat) => (
              <button
                key={cat.id}
                type="button"
                aria-pressed={categoryFilter === cat.id}
                onClick={() => {
                  audioFX.playTick();
                  setCategoryFilter(cat.id);
                }}
                className={`min-h-[44px] px-1 py-1.5 rounded-lg text-[10.5px] font-extrabold border whitespace-nowrap transition-colors ${
                  categoryFilter === cat.id
                    ? 'pv-btn-brass'
                    : 'bg-transparent border-transparent text-[#cbb8c6] hover:text-white'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>
        </div>

        {/* Preset Picker */}
        <div className="space-y-1.5">
          <label htmlFor="ledger-preset-select" className="block text-[11px] font-extrabold text-gold-200">
            ③ 選擇道具動作／劇情或關卡項目 *
          </label>
          <select
            id="ledger-preset-select"
            name="presetId"
            value={selectedPreset.id}
            onChange={(e) => {
              audioFX.playTick();
              setSelectedPresetId(e.target.value);
              setFeedback(null);
            }}
            className="w-full min-h-[46px] px-3 py-2 rounded-xl bg-black/45 border border-gold-500/40 text-base sm:text-xs font-bold text-[#f5f3ea] focus:outline-none focus:border-gold-300"
          >
            {filteredPresets.map((p) => {
              const perm = canStaffConfirmPreset({ cloudRole, actorRoleId: roleId, preset: p });
              const cKey = buildLedgerClaimKey(p, selectedSerial);
              const claimed = Boolean(claimsMap[cKey]);
              return (
                <option key={p.id} value={p.id}>
                  [{perm.allowed ? '本崗位' : '需指定崗位'}] {p.label}（{formatLedgerPointsLabel(p.pointsDelta)}
                  {claimed ? '・已處理' : ''}）
                </option>
              );
            })}
          </select>

          {/* Selected Preset Telemetry Preview Card */}
          <div
            className={`rounded-xl p-3 border space-y-1.5 ${
              existingClaimForSelection
                ? 'bg-amber-950/60 border-amber-400/50'
                : selectedPerm.allowed
                ? 'bg-black/35 border-gold-400/40'
                : 'bg-crimson-900/45 border-rose-400/50'
            }`}
          >
            <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-extrabold">
              <span
                className={`px-2 py-0.5 rounded border ${
                  selectedPerm.allowed
                    ? 'bg-emerald-950/85 border-emerald-400/55 text-emerald-200'
                    : 'bg-crimson-900/85 border-rose-400/60 text-rose-100'
                }`}
              >
                {selectedPerm.allowed ? '✅ 本崗位可確認' : `🔒 僅限 ${getStationLabel(selectedPreset.stationId)}`}
              </span>
              <span className="px-2 py-0.5 rounded bg-gold-400/20 border border-gold-400/50 text-gold-200 font-mono tabular-nums">
                {selectedPreset.badgeText}
              </span>
              {existingClaimForSelection && (
                <span className="px-2 py-0.5 rounded bg-amber-900/85 border border-amber-300/60 text-amber-100">
                  ⚠️ 已處理：{existingClaimForSelection.playerName} ({existingClaimForSelection.cardSerial})
                </span>
              )}
            </div>
            <p className="text-[11px] text-[#e2d3df] leading-relaxed">{selectedPreset.description}</p>
            {!selectedPerm.allowed && selectedPerm.reason && (
              <div className="flex items-start gap-1.5 text-[11px] font-bold text-rose-200 leading-snug pt-0.5">
                <AlertTriangle className="w-3.5 h-3.5 text-rose-300 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{selectedPerm.reason}</span>
              </div>
            )}
          </div>
        </div>

        {feedback && (
          <div
            role={feedback.ok ? 'status' : 'alert'}
            aria-live={feedback.ok ? 'polite' : 'assertive'}
            className={`rounded-xl px-3.5 py-2.5 text-xs font-extrabold leading-relaxed border pv-pop-in ${
              feedback.ok
                ? 'bg-emerald-950/85 border-emerald-400/60 text-emerald-100'
                : 'bg-crimson-900/85 border-rose-400/60 text-rose-100'
            }`}
          >
            {feedback.message}
          </div>
        )}

        <button
          type="submit"
          disabled={submitBusy}
          className="w-full min-h-[48px] py-2.5 px-3 rounded-xl pv-btn-brass font-extrabold text-xs flex items-center justify-center gap-1.5 disabled:opacity-55"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>
            {submitBusy
              ? '同步寫入全場總帳中…'
              : `確認「${selectedPreset.label}」（${formatLedgerPointsLabel(selectedPreset.pointsDelta)}）並同步全部 GM`}
          </span>
        </button>
      </form>

      {/* Station-Scoped Log Section (Visible to Station GM & Command) */}
      <div className="rounded-2xl pv-twist-well border border-white/15 p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="font-extrabold text-gold-200 flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-emerald-300 shrink-0" aria-hidden="true" />
            <span>📍 本崗位關卡同步紀錄（{getStationLabel(stationId)}）</span>
          </div>
          <span className="px-2 py-0.5 rounded-full bg-black/40 border border-white/15 font-mono tabular-nums text-[10px] font-bold text-[#d3c1cf]">
            {stationEvents.length} 筆
          </span>
        </div>

        {stationPointsSummary.length > 0 && (
          <div className="flex flex-wrap gap-1.5 text-[10.5px]">
            {stationPointsSummary.slice(0, 6).map((row) => (
              <span
                key={row.serial}
                className="px-2 py-1 rounded-lg bg-black/35 border border-emerald-400/35 text-emerald-200 font-mono tabular-nums font-bold"
              >
                {row.serial}
                {row.name !== row.serial ? ` ${row.name}` : ''}：{row.pts > 0 ? `+${row.pts}` : row.pts}分 ({row.count})
              </span>
            ))}
          </div>
        )}

        {stationEvents.length === 0 ? (
          <div className="rounded-xl bg-black/30 border border-white/10 px-3 py-3 text-center text-[11px] text-[#cbb8c6]">
            本崗位尚無現場確認紀錄
          </div>
        ) : (
          <div className="max-h-56 overflow-y-auto space-y-1.5">
            {stationEvents.map((ev) => (
              <div
                key={ev.id}
                className="rounded-xl bg-black/35 border border-white/10 px-3 py-2 flex items-center justify-between gap-2 text-[11px]"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="font-extrabold text-[#f5f3ea] truncate">
                    <span className="font-mono text-gold-300 mr-1.5">{ev.cardSerial}</span>
                    {ev.playerName !== ev.cardSerial ? `${ev.playerName} · ` : ''}
                    {ev.eventLabel}
                  </div>
                  <div className="text-[10px] text-[#a896a4] font-mono tabular-nums">
                    {formatClockHMS(ev.createdAtMs)} · 確認：{ev.actorRoleTag}
                  </div>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-md font-mono tabular-nums font-extrabold text-[10.5px] shrink-0 whitespace-nowrap border ${
                    ev.pointsDelta > 0
                      ? 'bg-emerald-950/85 border-emerald-400/55 text-emerald-200'
                      : 'bg-white/5 border-white/20 text-[#d3c1cf]'
                  }`}
                >
                  {formatLedgerPointsLabel(ev.pointsDelta)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Command-Only Full Ledger Table */}
      {isCommand && (
        <div className="rounded-2xl pv-twist-well border border-gold-500/40 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              aria-expanded={showAllCommandEvents}
              onClick={() => {
                audioFX.playTick();
                setShowAllCommandEvents((v) => !v);
              }}
              className="flex-1 min-h-[44px] text-left font-extrabold text-gold-200 flex items-center justify-between gap-2"
            >
              <span>👑 全場所有 GM 同步事件總表（總控專用）</span>
              <span className="px-2 py-0.5 rounded-full bg-gold-400/20 border border-gold-400/50 font-mono tabular-nums text-[10px] text-gold-200 shrink-0">
                {allEvents.length} 筆 {showAllCommandEvents ? '▴' : '▾'}
              </span>
            </button>
          </div>

          {showAllCommandEvents && (
            <div className="space-y-2.5 pv-pop-in">
              {allLedgerTotalByPlayer.length > 0 && (
                <div className="rounded-xl bg-black/35 border border-white/10 p-2.5 space-y-1.5">
                  <div className="text-[10.5px] font-extrabold text-gold-300">
                    各玩家現場官方確認累計積分
                  </div>
                  <div className="flex flex-wrap gap-1.5 text-[10.5px]">
                    {allLedgerTotalByPlayer.map((row) => (
                      <span
                        key={row.serial}
                        className="px-2 py-0.5 rounded-md bg-gold-400/15 border border-gold-400/40 font-mono tabular-nums font-bold text-gold-200"
                      >
                        {row.serial}
                        {row.name !== row.serial ? ` ${row.name}` : ''}：{row.pts > 0 ? `+${row.pts}` : row.pts}分 ({row.count}筆)
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {allEvents.length === 0 ? (
                <div className="rounded-xl bg-black/30 border border-white/10 px-3 py-3 text-center text-[11px] text-[#cbb8c6]">
                  全場尚無任何已同步之現場事件紀錄
                </div>
              ) : (
                <div className="max-h-64 overflow-y-auto space-y-1.5">
                  {allEvents.map((ev) => (
                    <div
                      key={ev.id}
                      className="rounded-xl bg-black/40 border border-white/10 px-3 py-2 flex items-center justify-between gap-2 text-[11px]"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="font-extrabold text-[#f5f3ea] truncate">
                          <span className="font-mono text-gold-300 mr-1.5">{ev.cardSerial}</span>
                          {ev.playerName !== ev.cardSerial ? `${ev.playerName} · ` : ''}
                          {ev.eventLabel}
                        </div>
                        <div className="text-[10px] text-[#a896a4] font-mono tabular-nums">
                          {formatClockHMS(ev.createdAtMs)} · {getStationLabel(ev.stationId)} · 確認：{ev.actorRoleTag}
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-md font-mono tabular-nums font-extrabold text-[10.5px] shrink-0 whitespace-nowrap border ${
                          ev.pointsDelta > 0
                            ? 'bg-emerald-950/85 border-emerald-400/55 text-emerald-200'
                            : 'bg-white/5 border-white/20 text-[#d3c1cf]'
                        }`}
                      >
                        {formatLedgerPointsLabel(ev.pointsDelta)}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <button
                type="button"
                disabled={clearBusy || allEvents.length === 0}
                onClick={() => void handleClearAllTap()}
                className={`w-full min-h-[44px] px-3 py-2 rounded-xl border text-xs font-extrabold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-45 ${
                  confirmClearAll
                    ? 'bg-crimson-700 border-amber-300 text-white shadow'
                    : 'pv-btn-ghost border-rose-500/45 text-rose-200'
                }`}
              >
                <Trash2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {clearBusy
                    ? '清空中…'
                    : confirmClearAll
                    ? '⚠️ 再點一次確認清空全場現場事件總帳'
                    : '🧹 清空全場現場確認總帳（彩排重設）'}
                </span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
