import React, { useEffect, useMemo, useRef, useState } from 'react';
import { INITIAL_CHECKPOINTS } from '../../data/lore';
import { calculateGroupAreaControl, STAFF_ROLES, type StaffRoleId } from '../../data/handbook';
import {
  CHECKPOINT_MAX_BARRIER,
  clampBarrier,
  evaluateMapControl,
  getBarrierProgressPercent,
  type CheckpointState,
} from '../../lib/scoring';
import { audioFX } from '../../lib/audio';
import { getFirebaseConfig, isLiveSyncConfigured } from '../../lib/firebaseConfig';
import {
  getStaffCloudRole,
  subscribeStaffCloudAuth,
  type LiveConnectionStatus,
  type StaffCloudRole,
} from '../../lib/liveSync';
import {
  createDefaultAreaControlState,
  createDefaultStickers,
  fetchAreaControlOnceForGm,
  generateAreaLogId,
  publishAreaBarrierActionInCloud,
  publishAreaSettingsInCloud,
  resetCloudAreaControl,
  subscribeAreaControl,
  undoAreaActionInCloud,
  type AreaActionLog,
  type AreaMode,
  type CheckpointId,
  type CloudAreaControlState,
  type DecreeTargetTeam,
} from '../../lib/areaControlSync';
import { GmEventConfirmPanel } from './GmEventConfirmPanel';
import { TeamCoinBetPanel } from './TeamCoinBetPanel';
import { GmBaseSystemMonitorPanel } from './GmBaseSystemMonitorPanel';
import {
  DEFAULT_BASE_SYSTEM_CONFIG,
  createEmptyCooldownsByBase,
  subscribeBaseSystemForGm,
  subscribeBaseSystemForStaff,
  type BaseSystemConfig,
  type CoinBetLogRecord,
  type CooldownsByBase,
  type EffectiveFaction,
  type PlayerFactionOverride,
  type PlayerJailStatus,
} from '../../lib/baseSystem';
import { BottomSheetModal } from '../ui/BottomSheetModal';
import {
  AlertTriangle,
  ChevronRight,
  ClipboardCheck,
  Cloud,
  Copy,
  Lock,
  RefreshCw,
  RotateCcw,
  Undo2,
} from 'lucide-react';
import { useSiteCopy } from '../../context/SiteCopyContext';
import { resolveCheckpoints } from '../../lib/siteCopy';

const GM_CP_STORAGE = 'polar_gm_checkpoints_v1';
const GM_LOG_STORAGE = 'polar_gm_area_log_v1';
const GM_TOTAL_STICKERS_STORAGE = 'polar_gm_total_stickers_v1';
const GM_CP_STICKERS_STORAGE = 'polar_gm_cp_stickers_v1';
const GM_AREA_MODE_STORAGE = 'polar_gm_area_mode_v1';
const GM_AREA_DECREE_STORAGE = 'polar_gm_area_decree_v1';
const GM_AREA_DECREE_TARGET_STORAGE = 'polar_gm_area_decree_target_v1';
const GM_AREA_FILTER_STORAGE = 'polar_gm_area_filter_v1';
const STAFF_ROLE_STORAGE_KEY = 'polar_staff_selected_role_v1';
const MAX_LOG_RETENTION = 200;

type CheckpointFilter = 'all' | 1 | 2 | 3 | 4 | 5;

export interface AreaControlPanelProps {
  syncConfigured?: boolean;
  liveStatus?: LiveConnectionStatus;
  cloudRole?: StaffCloudRole;
  roleId?: StaffRoleId;
  roleShortTag?: string;
  actorEmail?: string;
  totalPlayers?: number;
  serverTimeOffsetMs?: number;
  /** Frontline staff safe mode: shows live barrier bars & +/- adjustment while hiding reset, decree flip, and confidential logs. */
  frontlineSafeMode?: boolean;
  onOpenCloudLogin?: () => void;
  onToast?: (msg: string) => void;
}

function readSavedStaffRole(): StaffRoleId {
  try {
    const saved = localStorage.getItem(STAFF_ROLE_STORAGE_KEY) as StaffRoleId | null;
    if (saved && STAFF_ROLES.some((r) => r.id === saved)) return saved;
  } catch {
    // ignore
  }
  return 'command';
}

function loadAreaMode(): AreaMode {
  try {
    const saved = localStorage.getItem(GM_AREA_MODE_STORAGE);
    if (saved === 'rulebook' || saved === 'meeting') return saved;
  } catch {
    // ignore
  }
  return 'rulebook';
}

function loadDecreeFlipId(): number | null {
  try {
    const saved = localStorage.getItem(GM_AREA_DECREE_STORAGE);
    if (saved) {
      const n = Number(saved);
      if (n >= 1 && n <= 5) return n;
    }
  } catch {
    // ignore
  }
  return null;
}

function loadDecreeTargetTeam(): DecreeTargetTeam {
  try {
    const saved = localStorage.getItem(GM_AREA_DECREE_TARGET_STORAGE);
    if (saved === 'blue' || saved === 'red') return saved;
  } catch {
    // ignore
  }
  return 'blue';
}

function loadCpFilter(): CheckpointFilter {
  try {
    const saved = localStorage.getItem(GM_AREA_FILTER_STORAGE);
    if (saved === 'all') return 'all';
    const n = Number(saved);
    if (n === 1 || n === 2 || n === 3 || n === 4 || n === 5) return n;
  } catch {
    // ignore
  }
  return 'all';
}

function loadCpStickers(): Record<CheckpointId, number> {
  try {
    const raw = localStorage.getItem(GM_CP_STICKERS_STORAGE);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      const next = createDefaultStickers();
      for (const id of [1, 2, 3, 4, 5] as const) {
        const val = Number(parsed[String(id)]);
        next[id] = Number.isFinite(val) && val >= 0 ? Math.floor(val) : 0;
      }
      return next;
    }
  } catch {
    // ignore
  }
  return createDefaultStickers();
}

export const AreaControlPanel: React.FC<AreaControlPanelProps> = ({
  syncConfigured: syncConfiguredProp,
  liveStatus = 'connected',
  cloudRole: cloudRoleProp,
  roleId: roleIdProp,
  roleShortTag: roleShortTagProp,
  actorEmail,
  totalPlayers,
  serverTimeOffsetMs = 0,
  frontlineSafeMode = false,
  onOpenCloudLogin,
  onToast,
}) => {
  const syncConfigured = useMemo(
    () => syncConfiguredProp ?? isLiveSyncConfigured(),
    [syncConfiguredProp],
  );
  const firebaseCfg = useMemo(() => getFirebaseConfig(), []);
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
    roleShortTagProp ?? STAFF_ROLES.find((r) => r.id === roleId)?.shortTag ?? '總控';
  const isCloudStaff = syncConfigured && cloudRole !== 'none';
  const isCommand = !syncConfigured || cloudRole === 'command';
  // 前線關主（staff）保密模式：預設不可見即時結界分數；若啟用 frontlineSafeMode 僅開放結界檢視與微調，隱藏重設／手令與機密流水帳
  const isStaffConfidential = !frontlineSafeMode && syncConfigured && cloudRole === 'staff';

  const [baseConfig, setBaseConfig] = useState<BaseSystemConfig>({ ...DEFAULT_BASE_SYSTEM_CONFIG });
  const [baseCooldowns, setBaseCooldowns] = useState<CooldownsByBase>(createEmptyCooldownsByBase);
  const [jailStatusMap, setJailStatusMap] = useState<Record<string, PlayerJailStatus>>({});
  const [playerNamesMap, setPlayerNamesMap] = useState<Record<string, string>>({});
  const [coinLogs, setCoinLogs] = useState<CoinBetLogRecord[]>([]);
  const [overridesMap, setOverridesMap] = useState<Record<string, PlayerFactionOverride>>({});
  const [gmFactionsMap, setGmFactionsMap] = useState<Record<string, EffectiveFaction>>({});

  const [mode, setMode] = useState<AreaMode>(loadAreaMode);
  const [cpFilter, setCpFilter] = useState<CheckpointFilter>(loadCpFilter);

  const [checkpoints, setCheckpoints] = useState<CheckpointState[]>(() => {
    try {
      const raw = localStorage.getItem(GM_CP_STORAGE);
      if (raw) return JSON.parse(raw) as CheckpointState[];
    } catch {
      // ignore
    }
    return INITIAL_CHECKPOINTS.map((c) => ({ ...c }));
  });

  const [logs, setLogs] = useState<AreaActionLog[]>(() => {
    try {
      const raw = localStorage.getItem(GM_LOG_STORAGE);
      if (raw) return (JSON.parse(raw) as AreaActionLog[]).slice(0, MAX_LOG_RETENTION);
    } catch {
      // ignore
    }
    return [];
  });

  const [cpStickers, setCpStickers] = useState<Record<CheckpointId, number>>(loadCpStickers);

  const [totalStickers, setTotalStickers] = useState<number>(() => {
    try {
      const saved = localStorage.getItem(GM_TOTAL_STICKERS_STORAGE);
      if (saved !== null) {
        const parsed = Number(saved);
        if (Number.isFinite(parsed) && parsed >= 0) {
          return Math.floor(parsed);
        }
      }
      const rawLogs = localStorage.getItem(GM_LOG_STORAGE);
      if (rawLogs) {
        const parsedLogs = JSON.parse(rawLogs) as AreaActionLog[];
        return parsedLogs.reduce((acc, item) => acc + (item.stickersAdded || 0), 0);
      }
    } catch {
      // ignore
    }
    return 0;
  });

  const [decreeFlipId, setDecreeFlipId] = useState<number | null>(loadDecreeFlipId);
  const [decreeTargetTeam, setDecreeTargetTeam] = useState<DecreeTargetTeam>(loadDecreeTargetTeam);
  const [copiedMsg, setCopiedMsg] = useState('');
  const [clampNotice, setClampNotice] = useState('');
  const [cloudError, setCloudError] = useState('');
  const [cloudMeta, setCloudMeta] = useState<{ updatedAtMs: number; updatedBy?: string }>({
    updatedAtMs: 0,
  });
  const [modeSwitchWarning, setModeSwitchWarning] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [logsExpanded, setLogsExpanded] = useState(false);
  const [ledgerExpanded, setLedgerExpanded] = useState(false);
  const [manualRefreshBusy, setManualRefreshBusy] = useState(false);

  // Group mode Area Control calculator inputs
  const [meetingCpId, setMeetingCpId] = useState<number>(() => (cpFilter === 'all' ? 1 : cpFilter));
  const [declaredPlayers, setDeclaredPlayers] = useState<number>(3);
  const [groupCoins, setGroupCoins] = useState<number>(6);
  const [hasAnyBlue, setHasAnyBlue] = useState<boolean>(false);

  const serverTimeOffsetRef = useRef(serverTimeOffsetMs);
  serverTimeOffsetRef.current = serverTimeOffsetMs;
  const roleShortTagRef = useRef(roleShortTag);
  roleShortTagRef.current = roleShortTag;

  const applyCloudState = (remote: CloudAreaControlState) => {
    setMode(remote.mode);
    setCheckpoints(
      INITIAL_CHECKPOINTS.map((cp) => ({
        ...cp,
        barrier: clampBarrier(remote.barriers[cp.id as CheckpointId] ?? cp.barrier),
      })),
    );
    setCpStickers(remote.cpStickers);
    setTotalStickers(remote.totalStickers);
    setDecreeFlipId(remote.decreeFlipId);
    setDecreeTargetTeam(remote.decreeTargetTeam);
    setLogs(remote.logs.slice(0, MAX_LOG_RETENTION));
    setCloudMeta({
      updatedAtMs: remote.updatedAtMs,
      updatedBy: remote.updatedBy,
    });
  };

  const handleManualRefresh = async () => {
    if (!isCloudStaff || manualRefreshBusy) return;
    audioFX.playTick();
    setManualRefreshBusy(true);
    const res = await fetchAreaControlOnceForGm();
    setManualRefreshBusy(false);
    if (!res.ok) {
      audioFX.playError();
      setCloudError(res.error);
      return;
    }
    setCloudError('');
    if (res.state) {
      applyCloudState(res.state);
    }
    onToast?.('🔄 已即時手動刷新最新據點分數！');
  };

  useEffect(() => {
    if (!isCloudStaff) {
      setCloudError('');
      return;
    }
    return subscribeAreaControl({
      onData: (remote) => {
        setCloudError('');
        if (!remote) return;
        applyCloudState(remote);
      },
      onError: (err) => setCloudError(err),
    });
  }, [isCloudStaff]);

  useEffect(() => {
    if (syncConfigured && cloudRole === 'none') {
      setBaseConfig({ ...DEFAULT_BASE_SYSTEM_CONFIG });
      setBaseCooldowns(createEmptyCooldownsByBase());
      setJailStatusMap({});
      setPlayerNamesMap({});
      return;
    }
    return subscribeBaseSystemForStaff({
      onConfig: setBaseConfig,
      onCooldowns: setBaseCooldowns,
      onJailStatus: setJailStatusMap,
      onPlayerNames: setPlayerNamesMap,
      onError: (err) => setCloudError(err),
    });
  }, [syncConfigured, cloudRole]);

  useEffect(() => {
    if (!isCommand) {
      setCoinLogs([]);
      setOverridesMap({});
      setGmFactionsMap({});
      return;
    }
    return subscribeBaseSystemForGm({
      onCoinLogs: setCoinLogs,
      onFactionOverrides: setOverridesMap,
      onGmFactions: setGmFactionsMap,
      onError: (err) => setCloudError(err),
    });
  }, [isCommand]);

  useEffect(() => {
    try {
      localStorage.setItem(GM_AREA_MODE_STORAGE, mode);
    } catch {
      // ignore
    }
  }, [mode]);

  useEffect(() => {
    try {
      localStorage.setItem(GM_AREA_FILTER_STORAGE, String(cpFilter));
    } catch {
      // ignore
    }
  }, [cpFilter]);

  useEffect(() => {
    try {
      if (decreeFlipId === null) {
        localStorage.removeItem(GM_AREA_DECREE_STORAGE);
      } else {
        localStorage.setItem(GM_AREA_DECREE_STORAGE, String(decreeFlipId));
      }
    } catch {
      // ignore
    }
  }, [decreeFlipId]);

  useEffect(() => {
    try {
      localStorage.setItem(GM_AREA_DECREE_TARGET_STORAGE, decreeTargetTeam);
    } catch {
      // ignore
    }
  }, [decreeTargetTeam]);

  useEffect(() => {
    try {
      localStorage.setItem(GM_CP_STORAGE, JSON.stringify(checkpoints));
    } catch {
      // ignore
    }
  }, [checkpoints]);

  useEffect(() => {
    try {
      localStorage.setItem(GM_LOG_STORAGE, JSON.stringify(logs.slice(0, MAX_LOG_RETENTION)));
    } catch {
      // ignore
    }
    if (logs.length === 0) {
      setModeSwitchWarning(false);
    }
  }, [logs]);

  useEffect(() => {
    try {
      localStorage.setItem(GM_CP_STICKERS_STORAGE, JSON.stringify(cpStickers));
    } catch {
      // ignore
    }
  }, [cpStickers]);

  useEffect(() => {
    try {
      localStorage.setItem(GM_TOTAL_STICKERS_STORAGE, String(totalStickers));
    } catch {
      // ignore
    }
  }, [totalStickers]);

  useEffect(() => {
    if (!confirmReset) return;
    const id = window.setTimeout(() => setConfirmReset(false), 4000);
    return () => window.clearTimeout(id);
  }, [confirmReset]);

  useEffect(() => {
    if (!clampNotice) return;
    const id = window.setTimeout(() => setClampNotice(''), 3000);
    return () => window.clearTimeout(id);
  }, [clampNotice]);

  const { publicState } = useSiteCopy();
  const checkpointCopyMap = useMemo(() => {
    const map = new Map<number, { name: string; location: string }>();
    for (const cp of resolveCheckpoints(publicState)) {
      map.set(cp.id, { name: cp.name, location: cp.location });
    }
    return map;
  }, [publicState]);

  const mapEval = useMemo(
    () => evaluateMapControl(checkpoints, decreeFlipId, decreeTargetTeam),
    [checkpoints, decreeFlipId, decreeTargetTeam],
  );

  const resolveDecreeOwner = (barrier: number): 'blue' | 'red' =>
    barrier < 0 ? 'blue' : barrier > 0 ? 'red' : decreeTargetTeam;

  const selectedDecreeCp = useMemo(() => {
    if (decreeFlipId === null) return null;
    const raw = checkpoints.find((c) => c.id === decreeFlipId);
    if (!raw) return null;
    const copy = checkpointCopyMap.get(raw.id);
    return copy ? { ...raw, name: copy.name, location: copy.location } : raw;
  }, [checkpoints, decreeFlipId, checkpointCopyMap]);

  const meetingPreview = useMemo(
    () => calculateGroupAreaControl({ declaredPlayers, coins: groupCoins, hasAnyBlue }),
    [declaredPlayers, groupCoins, hasAnyBlue],
  );

  const visibleCheckpoints = useMemo(() => {
    const base = cpFilter === 'all' ? checkpoints : checkpoints.filter((cp) => cp.id === cpFilter);
    return base.map((cp) => {
      const copy = checkpointCopyMap.get(cp.id);
      return copy ? { ...cp, name: copy.name, location: copy.location } : cp;
    });
  }, [checkpoints, cpFilter, checkpointCopyMap]);

  const buildLocalCloudSnapshot = (): CloudAreaControlState => {
    const barriers = createDefaultAreaControlState().barriers;
    for (const cp of checkpoints) {
      const id = cp.id as CheckpointId;
      if (id >= 1 && id <= 5) barriers[id] = clampBarrier(cp.barrier);
    }
    return {
      mode,
      barriers,
      cpStickers,
      totalStickers,
      decreeFlipId,
      decreeTargetTeam,
      logs,
      updatedAtMs: Date.now() + serverTimeOffsetRef.current,
      updatedBy: roleShortTagRef.current,
    };
  };

  const syncSettingsToCloud = (
    nextMode: AreaMode,
    nextDecreeFlipId: number | null,
    nextDecreeTargetTeam: DecreeTargetTeam,
  ) => {
    if (!isCloudStaff) return;
    const nowMs = Date.now() + serverTimeOffsetRef.current;
    void publishAreaSettingsInCloud({
      mode: nextMode,
      decreeFlipId: nextDecreeFlipId,
      decreeTargetTeam: nextDecreeTargetTeam,
      updatedAtMs: nowMs,
      updatedBy: roleShortTagRef.current,
    }).then((res) => {
      if (!res.ok) {
        setCloudError(res.error);
        onToast?.(res.error);
      } else {
        setCloudError('');
      }
    });
  };

  const handleModeSwitch = (nextMode: AreaMode) => {
    if (nextMode === mode) return;
    audioFX.playTick();
    if (logs.length > 0) {
      setModeSwitchWarning(true);
    }
    setMode(nextMode);
    syncSettingsToCloud(nextMode, decreeFlipId, decreeTargetTeam);
  };

  const applyBarrierAction = (cpId: number, delta: number, stickersAdded: number, label: string) => {
    audioFX.playTick();
    const target = checkpoints.find((c) => c.id === cpId);
    if (!target) return;
    const snapshotBefore = buildLocalCloudSnapshot();
    const prevBarrier = target.barrier;
    const rawNext = prevBarrier + delta;
    const nextBarrier = clampBarrier(rawNext);
    if (rawNext !== nextBarrier) {
      setClampNotice(
        `⚠️ 據點 ${cpId} 結界已達${
          nextBarrier >= CHECKPOINT_MAX_BARRIER
            ? `上限 +${CHECKPOINT_MAX_BARRIER}`
            : `下限 −${CHECKPOINT_MAX_BARRIER}`
        }，超出格數自動封頂（貼紙照常記入）`,
      );
    }
    setCheckpoints((prev) =>
      prev.map((cp) => (cp.id === cpId ? { ...cp, barrier: nextBarrier } : cp)),
    );
    const cid = cpId as CheckpointId;
    setCpStickers((prev) => ({
      ...prev,
      [cid]: (prev[cid] ?? 0) + stickersAdded,
    }));
    setTotalStickers((prev) => prev + stickersAdded);
    const nowMs = Date.now() + serverTimeOffsetRef.current;
    const now = new Date();
    const ts = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
    const newLog: AreaActionLog = {
      id: generateAreaLogId(nowMs),
      ts,
      cpId,
      label,
      delta,
      stickersAdded,
      prevBarrier,
      actorRoleTag: roleShortTagRef.current,
      createdAtMs: nowMs,
    };
    setLogs((prev) => [newLog, ...prev.slice(0, MAX_LOG_RETENTION - 1)]);

    if (isCloudStaff) {
      void publishAreaBarrierActionInCloud({
        cpId: cid,
        delta,
        stickersAdded,
        label,
        ts,
        createdAtMs: nowMs,
        actorRoleTag: roleShortTagRef.current,
        fallbackLocalState: snapshotBefore,
      }).then((res) => {
        if (!res.ok) {
          setCloudError(res.error);
          onToast?.(res.error);
        } else {
          setCloudError('');
          applyCloudState(res.state);
        }
      });
    }
  };

  const undoLastAction = () => {
    if (logs.length === 0) return;
    audioFX.playTick();
    const [last, ...rest] = logs;
    setCheckpoints((prev) =>
      prev.map((cp) => (cp.id === last.cpId ? { ...cp, barrier: last.prevBarrier } : cp)),
    );
    const cid = last.cpId as CheckpointId;
    setCpStickers((prev) => ({
      ...prev,
      [cid]: Math.max(0, (prev[cid] ?? 0) - last.stickersAdded),
    }));
    setTotalStickers((prev) => Math.max(0, prev - last.stickersAdded));
    setLogs(rest);

    if (isCloudStaff) {
      void undoAreaActionInCloud({
        targetLogId: last.id,
        updatedAtMs: Date.now() + serverTimeOffsetRef.current,
        updatedBy: roleShortTagRef.current,
      }).then((res) => {
        if (!res.ok) {
          setCloudError(res.error);
          onToast?.(res.error);
        } else {
          setCloudError('');
          applyCloudState(res.state);
        }
      });
    }
  };

  const applyMeetingCommit = () => {
    if (meetingPreview.points <= 0) {
      audioFX.playError();
      return;
    }
    const label = `組隊${declaredPlayers}人投${groupCoins}幣(${hasAnyBlue ? '含藍→全歸藍' : '全紅'})`;
    applyBarrierAction(meetingCpId, meetingPreview.barrierDelta, groupCoins, label);
  };

  const handleResetTap = () => {
    if (!confirmReset) {
      audioFX.playWarningTick();
      setConfirmReset(true);
      return;
    }
    audioFX.playTick();
    setConfirmReset(false);
    setModeSwitchWarning(false);
    setClampNotice('');
    setCheckpoints(INITIAL_CHECKPOINTS.map((c) => ({ ...c })));
    setDecreeFlipId(null);
    setDecreeTargetTeam('blue');
    setCpStickers(createDefaultStickers());
    setTotalStickers(0);
    setLogs([]);

    if (isCloudStaff) {
      void resetCloudAreaControl({
        updatedAtMs: Date.now() + serverTimeOffsetRef.current,
        updatedBy: roleShortTagRef.current,
      }).then((res) => {
        if (!res.ok) {
          setCloudError(res.error);
          onToast?.(res.error);
        } else {
          setCloudError('');
          onToast?.('已將全場 5 據點結界重設為初始值並同步全部 GM');
        }
      });
    }
  };

  const copyBarrierBroadcast = async () => {
    audioFX.playTick();
    const seats = mapEval.sledSeats === 'UNLIMITED' ? '全員無限' : `${mapEval.sledSeats} 席`;
    const decreeNote = decreeFlipId ? `\n📜（聖誕手令已逆轉：據點 ${decreeFlipId}）` : '';
    const text =
      '⚖️【極地惡童感化村・5 大據點即時戰況】\n' +
      checkpoints
        .map((cp) => {
          const valLabel = cp.barrier > 0 ? `+${cp.barrier}` : `${cp.barrier}`;
          const rawOwner = cp.barrier > 0 ? '🔵藍隊' : cp.barrier < 0 ? '🔴紅隊' : '中立';
          if (decreeFlipId === cp.id) {
            const flippedOwner = resolveDecreeOwner(cp.barrier) === 'blue' ? '🔵藍隊' : '🔴紅隊';
            return `• 據點 ${cp.id}：${valLabel}（原${rawOwner} ➔ 📜聖誕手令已逆轉，改歸${flippedOwner}）`;
          }
          return `• 據點 ${cp.id}：${valLabel}（${rawOwner}）`;
        })
        .join('\n') +
      decreeNote +
      `\n🏆 藍隊 ${mapEval.blueCount} 據點 vs 紅隊 ${mapEval.redCount} 據點（總和 ${mapEval.netBarrierSum > 0 ? `+${mapEval.netBarrierSum}` : mapEval.netBarrierSum}）｜🛷 雪橇座位：${seats}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMsg('已複製據點戰況廣播！');
    } catch {
      setCopiedMsg(text);
    }
    setTimeout(() => setCopiedMsg(''), 3500);
  };

  return (
    <section className="space-y-3">
      {/* Live Scoreboard Banner */}
      <div className="rounded-2xl pv-twist-card pv-hero-plaque p-4 space-y-3">
        {syncConfigured &&
          (isCloudStaff ? (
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
                    : `多 GM 據點結界即時同步中（${cloudRole === 'command' ? '總控' : '關主'}）`}
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  disabled={manualRefreshBusy}
                  onClick={() => void handleManualRefresh()}
                  className="min-h-[30px] px-2 py-1 rounded-lg bg-emerald-900/80 hover:bg-emerald-800/80 border border-emerald-400/50 text-[10.5px] font-extrabold text-emerald-100 flex items-center gap-1 shrink-0 whitespace-nowrap disabled:opacity-50 active:scale-95"
                >
                  <RefreshCw
                    className={`w-3 h-3 ${manualRefreshBusy ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  <span>立即手動刷新</span>
                </button>
                <span className="px-2 py-0.5 rounded-full bg-black/35 border border-emerald-400/40 font-mono tabular-nums font-extrabold text-emerald-100 shrink-0 whitespace-nowrap">
                  {cloudMeta.updatedBy ? `最新：${cloudMeta.updatedBy}` : `${roleShortTag} 已連線`}
                </span>
              </div>
            </div>
          ) : (
            <div className="rounded-xl bg-sky-950/75 border border-sky-400/45 px-3 py-2 flex items-center justify-between gap-2 text-[11px]">
              <div className="flex items-start gap-1.5 font-bold text-sky-100 min-w-0 leading-snug">
                <Lock className="w-3.5 h-3.5 text-sky-300 shrink-0 mt-0.5" aria-hidden="true" />
                <span>🔒 登入工作人員雲端帳號後即可跨機同步 5 據點結界與手令（未登入時僅儲於本機）</span>
              </div>
              {onOpenCloudLogin && (
                <button
                  type="button"
                  onClick={() => {
                    audioFX.playTick();
                    onOpenCloudLogin();
                  }}
                  className="min-h-[44px] px-3 py-1.5 rounded-xl pv-btn-brass text-[11px] font-extrabold shrink-0 whitespace-nowrap flex items-center gap-1"
                >
                  <Cloud className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>☁️ 登入同步</span>
                </button>
              )}
            </div>
          ))}

        {cloudError && (
          <div
            role="alert"
            className="rounded-xl bg-crimson-900/80 border border-rose-400/50 px-3 py-2 text-[11px] font-bold text-rose-100 text-center"
          >
            {cloudError}
          </div>
        )}

        {isStaffConfidential ? (
          <div className="rounded-xl bg-amber-950/75 border border-amber-400/50 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
            <div className="flex items-start gap-2 min-w-0">
              <Lock className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" aria-hidden="true" />
              <span className="font-bold text-amber-100 leading-snug">
                陣營保密模式：結界方向、藍紅據點數與投幣流水帳僅總控可見；登記後請統一派發金色貼紙。
              </span>
            </div>
            <div className="rounded-lg pv-well border-amber-400/45 px-2.5 py-1.5 text-center shrink-0">
              <div className="text-[10px] font-bold text-amber-300 whitespace-nowrap">已派貼紙</div>
              <div className="font-mono tabular-nums text-sm font-extrabold text-amber-200">
                {totalStickers}
              </div>
            </div>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-4 gap-1.5 text-center">
              <div className="rounded-xl bg-navy-900/90 border border-sky-400/50 px-1.5 py-2">
                <div className="text-[11px] font-bold text-sky-300 whitespace-nowrap">藍隊據點</div>
                <div className="font-mono tabular-nums text-lg font-extrabold text-white mt-0.5">
                  {mapEval.blueCount}
                </div>
              </div>
              <div className="rounded-xl bg-crimson-900/90 border border-rose-400/50 px-1.5 py-2">
                <div className="text-[11px] font-bold text-rose-300 whitespace-nowrap">紅隊據點</div>
                <div className="font-mono tabular-nums text-lg font-extrabold text-white mt-0.5">
                  {mapEval.redCount}
                </div>
              </div>
              <div className="rounded-xl pv-well border-gold-400/45 px-1.5 py-2">
                <div className="text-[11px] font-bold text-gold-300 whitespace-nowrap">雪橇座位</div>
                <div className="font-mono tabular-nums text-base font-extrabold text-gold-200 mt-0.5 whitespace-nowrap">
                  {mapEval.sledSeats === 'UNLIMITED' ? '無限' : `${mapEval.sledSeats}席`}
                </div>
              </div>
              <div className="rounded-xl pv-well border-amber-400/45 px-1.5 py-2">
                <div className="text-[11px] font-bold text-amber-300 whitespace-nowrap">已派貼紙</div>
                <div className="font-mono tabular-nums text-base font-extrabold text-amber-200 mt-0.5">
                  {totalStickers}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-xl pv-twist-well px-3 py-2 text-xs text-[#d3c1cf]">
              <span>
                結界總和：
                <strong className="font-mono tabular-nums text-white ml-0.5">
                  {mapEval.netBarrierSum > 0 ? `+${mapEval.netBarrierSum}` : mapEval.netBarrierSum}
                </strong>
              </span>
              <span>
                目前領先：
                <strong
                  className={
                    mapEval.winner === 'blue'
                      ? 'text-sky-300'
                      : mapEval.winner === 'red'
                      ? 'text-rose-300'
                      : 'text-gold-300'
                  }
                >
                  {mapEval.winner === 'blue'
                    ? '🔵 藍隊洗心者'
                    : mapEval.winner === 'red'
                    ? '🔴 紅隊壞細路'
                    : '⚖️ 平手比總貼紙'}
                </strong>
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void copyBarrierBroadcast()}
                className="min-h-[44px] py-2 px-2.5 rounded-xl pv-btn-brass text-xs font-extrabold flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                <Copy className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>複製戰況廣播</span>
              </button>
              <button
                type="button"
                disabled={logs.length === 0}
                onClick={undoLastAction}
                className="min-h-[44px] py-2 px-2.5 rounded-xl pv-btn-ghost text-xs font-extrabold flex items-center justify-center gap-1.5 disabled:opacity-40 whitespace-nowrap"
              >
                <Undo2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="font-mono tabular-nums">撤銷上一步 ({logs.length})</span>
              </button>
            </div>
            {copiedMsg && (
              <div role="status" aria-live="polite" className="text-xs text-emerald-300 font-bold text-center">
                {copiedMsg}
              </div>
            )}

            {/* Compact Status Button for Low-Frequency Settings (Rule Mode & Santa's Decree) */}
            {!frontlineSafeMode && (
              <div className="pt-2.5 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => {
                    audioFX.playTick();
                    setSettingsModalOpen(true);
                  }}
                  className={`w-full min-h-[44px] px-3 py-2 rounded-xl border text-xs font-extrabold flex items-center justify-between gap-2 active:scale-[0.98] transition-colors ${
                    decreeFlipId !== null
                      ? 'bg-crimson-900/75 border-gold-400/70 text-gold-200 shadow'
                      : 'pv-btn-ghost text-[#f5f3ea]'
                  }`}
                >
                  <span className="truncate">
                    ⚙️ 據點設定（{mode === 'rulebook' ? '標準版' : '組隊版'}・
                    {decreeFlipId !== null ? `手令逆轉據點 ${decreeFlipId}` : '未用手令'}）
                  </span>
                  <ChevronRight className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
                </button>
              </div>
            )}

            {modeSwitchWarning && logs.length > 0 && (
              <div
                role="alert"
                className="rounded-xl bg-amber-950/80 border border-amber-400/60 px-3 py-2.5 text-xs text-amber-100 flex items-center justify-between gap-2"
              >
                <div className="flex items-start gap-2 leading-snug min-w-0">
                  <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    已切換規則版本，但本機已有{' '}
                    <strong className="font-mono tabular-nums">{logs.length} 筆</strong>
                    舊投幣紀錄；請確認全場統一使用同一版本。
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setModeSwitchWarning(false)}
                  className="min-h-[44px] px-3 py-1.5 rounded-xl bg-amber-400/20 border border-amber-300/50 text-amber-100 font-extrabold text-xs shrink-0 whitespace-nowrap active:scale-95"
                >
                  知道了
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {/* Primary Frontline Tool: 1-5 Player Team Coin Betting Machine (Confidential!) */}
      {!frontlineSafeMode && (
        <TeamCoinBetPanel
          syncConfigured={syncConfigured}
          cloudRole={cloudRole}
          roleShortTag={roleShortTag}
          actorEmail={actorEmail}
          serverTimeOffsetMs={serverTimeOffsetMs}
          totalPlayers={totalPlayers}
          config={baseConfig}
          cooldowns={baseCooldowns}
          jailStatusMap={jailStatusMap}
          playerNamesMap={playerNamesMap}
          checkpointNamesMap={checkpointCopyMap}
          gmFactionsMap={isCommand && Object.keys(gmFactionsMap).length > 0 ? gmFactionsMap : undefined}
          overridesMap={isCommand ? overridesMap : undefined}
          onToast={onToast}
        />
      )}

      {/* GM-Only Cooldown Monitor, Role-Switch Override & Complete Coin Bet Ledger */}
      {isCommand && (
        <GmBaseSystemMonitorPanel
          syncConfigured={syncConfigured}
          cloudRole={cloudRole}
          roleShortTag={roleShortTag}
          serverTimeOffsetMs={serverTimeOffsetMs}
          totalPlayers={totalPlayers}
          config={baseConfig}
          cooldowns={baseCooldowns}
          coinLogs={coinLogs}
          overridesMap={overridesMap}
          gmFactionsMap={gmFactionsMap}
          playerNamesMap={playerNamesMap}
          checkpointNamesMap={checkpointCopyMap}
          onToast={onToast}
        />
      )}

      {/* Clear 6-pill Checkpoint Filter Bar (GM only when live sync enabled) */}
      {!isStaffConfidential && (
      <div className="rounded-2xl pv-gold-card p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="font-serif font-extrabold text-gold-200 tracking-wide">📍 只看據點</span>
          <span className="text-[11px] font-bold text-emerald-300">
            {cpFilter === 'all' ? '顯示全部 5 個據點' : `目前只看據點 ${cpFilter}`}
          </span>
        </div>
        <div className="grid grid-cols-6 gap-1 p-1 rounded-xl pv-well" role="group" aria-label="篩選顯示據點">
          {(
            [
              { id: 'all', label: '全部' },
              { id: 1, label: '1' },
              { id: 2, label: '2' },
              { id: 3, label: '3' },
              { id: 4, label: '4' },
              { id: 5, label: '5' },
            ] as const
          ).map((f) => (
            <button
              key={String(f.id)}
              type="button"
              aria-pressed={cpFilter === f.id}
              onClick={() => {
                audioFX.playTick();
                setCpFilter(f.id);
                if (f.id !== 'all') setMeetingCpId(f.id);
              }}
              className={`min-h-[44px] rounded-lg text-xs font-extrabold font-mono tabular-nums border whitespace-nowrap flex items-center justify-center transition-all active:scale-95 ${
                cpFilter === f.id
                  ? 'pv-btn-brass'
                  : 'bg-transparent text-[#c7dbd2] border-transparent hover:bg-white/[0.05] hover:text-white'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>
      )}

      {clampNotice && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-xl bg-amber-950/85 border border-amber-400/60 px-3.5 py-2.5 text-xs font-bold text-amber-100 text-center pv-pop-in"
        >
          {clampNotice}
        </div>
      )}

      {/* MODE B: Group Betting Calculator */}
      {!isStaffConfidential && !frontlineSafeMode && mode === 'meeting' && (
        <div className="rounded-2xl pv-twist-card p-4 space-y-3.5 text-xs">
          <div className="space-y-1">
            <h3 className="font-serif font-extrabold text-[15px] text-gold-200 tracking-wide">
              🧾 組隊版：組隊投幣計分器
            </h3>
            <p className="text-[11px] text-[#d3c1cf] leading-relaxed">
              3 人以上 <strong className="text-gold-200">2 幣換 1 分</strong>｜2 人以下{' '}
              <strong className="text-gold-200">3 幣換 1 分</strong>｜只要包含至少 1 位藍隊，
              <strong className="text-sky-200">全數分數歸藍方！</strong>
            </p>
          </div>

          {/* Checkpoint picker */}
          <div className="space-y-1.5">
            <div className="text-[11px] text-[#d3c1cf] font-bold">選擇據點</div>
            <div className="grid grid-cols-5 gap-1 p-1 rounded-xl pv-twist-well" role="group" aria-label="選擇組隊投幣據點">
              {[1, 2, 3, 4, 5].map((id) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={meetingCpId === id}
                  onClick={() => {
                    audioFX.playTick();
                    setMeetingCpId(id);
                  }}
                  className={`min-h-[44px] py-2 rounded-lg font-extrabold border whitespace-nowrap transition-all active:scale-95 ${
                    meetingCpId === id
                      ? 'pv-btn-brass'
                      : 'bg-transparent text-[#f5f3ea] border-transparent hover:bg-white/[0.05]'
                  }`}
                >
                  據點{id}
                </button>
              ))}
            </div>
          </div>

          {/* Steppers: single-column on narrow 360px phones, 2-col on sm+ */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {/* Declared Players */}
            <div className="rounded-xl pv-well p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-[#b4cec2] font-bold">組隊人數</span>
                <span className="text-[11px] font-mono tabular-nums text-gold-300 font-bold">
                  換算：{meetingPreview.coinsPerPoint} 幣 ＝ 1 分
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  aria-label="組隊人數減 1"
                  onClick={() => {
                    audioFX.playTick();
                    setDeclaredPlayers((v) => Math.max(1, v - 1));
                  }}
                  className="min-w-[44px] min-h-[44px] w-11 h-11 shrink-0 rounded-xl pv-btn-ghost font-mono text-lg font-extrabold flex items-center justify-center"
                >
                  −
                </button>
                <span className="font-mono tabular-nums text-lg font-extrabold text-[#f5f3ea] whitespace-nowrap">
                  {declaredPlayers} 人
                </span>
                <button
                  type="button"
                  aria-label="組隊人數加 1"
                  onClick={() => {
                    audioFX.playTick();
                    setDeclaredPlayers((v) => Math.min(8, v + 1));
                  }}
                  className="min-w-[44px] min-h-[44px] w-11 h-11 shrink-0 rounded-xl pv-btn-brass font-mono text-lg font-extrabold flex items-center justify-center"
                >
                  +
                </button>
              </div>
            </div>

            {/* Coins with direct numeric input + +5 quick pill */}
            <div className="rounded-xl pv-well p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="area-group-coins" className="text-xs text-gold-300 font-bold">
                  投入總薑餅幣
                </label>
                <span className="text-[11px] font-mono tabular-nums text-[#b4cec2]">
                  零頭不計：{meetingPreview.remainderCoins} 幣
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label="投入總薑餅幣減 1"
                  onClick={() => {
                    audioFX.playTick();
                    setGroupCoins((v) => Math.max(0, v - 1));
                  }}
                  className="min-w-[44px] min-h-[44px] w-11 h-11 shrink-0 rounded-xl pv-btn-ghost font-mono text-lg font-extrabold flex items-center justify-center"
                >
                  −
                </button>
                <input
                  id="area-group-coins"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  aria-label="投入總薑餅幣"
                  value={groupCoins}
                  onFocus={(e) => e.currentTarget.select()}
                  onChange={(e) => {
                    const parsed = e.target.value === '' ? 0 : Math.floor(Number(e.target.value));
                    setGroupCoins(Number.isFinite(parsed) ? Math.max(0, parsed) : 0);
                  }}
                  className="flex-1 min-w-0 min-h-[44px] px-2 rounded-xl bg-pine-950/95 border border-gold-500/30 text-center font-mono tabular-nums text-lg font-extrabold text-gold-200 focus:outline-none focus:border-gold-300 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                />
                <button
                  type="button"
                  aria-label="投入總薑餅幣加 1"
                  onClick={() => {
                    audioFX.playTick();
                    setGroupCoins((v) => v + 1);
                  }}
                  className="min-w-[44px] min-h-[44px] w-11 h-11 shrink-0 rounded-xl pv-btn-brass font-mono text-lg font-extrabold flex items-center justify-center"
                >
                  +
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  audioFX.playTick();
                  setGroupCoins((v) => v + 5);
                }}
                className="w-full min-h-[44px] py-2 rounded-xl pv-btn-ghost font-mono tabular-nums text-xs font-extrabold"
              >
                +5 幣
              </button>
            </div>
          </div>

          {/* Any Blue toggle */}
          <button
            type="button"
            aria-pressed={hasAnyBlue}
            onClick={() => {
              audioFX.playTick();
              setHasAnyBlue((v) => !v);
            }}
            className={`w-full min-h-[48px] py-3 px-3 rounded-xl font-extrabold text-xs border transition-colors active:scale-[0.99] ${
              hasAnyBlue
                ? 'bg-navy-700 text-sky-100 border-sky-300 shadow'
                : 'bg-crimson-800 text-rose-100 border-rose-400'
            }`}
          >
            {hasAnyBlue
              ? '🔵 這組含至少 1 位藍隊 → 全部分數歸藍方 (+)'
              : '🔴 這組全數是紅隊 → 全部分數歸紅方 (−)'}
          </button>

          <button
            type="button"
            onClick={applyMeetingCommit}
            className="w-full min-h-[48px] py-2.5 px-3 rounded-xl pv-btn-brass font-extrabold font-mono tabular-nums text-sm"
          >
            確認入帳：據點 {meetingCpId}{' '}
            {meetingPreview.barrierDelta > 0 ? `+${meetingPreview.barrierDelta}` : meetingPreview.barrierDelta} 格（派{' '}
            {groupCoins} 張貼紙）
          </button>
        </div>
      )}

      {/* Checkpoint Cards (filtered by cpFilter) */}
      {!isStaffConfidential && visibleCheckpoints.map((cp) => {
        const pct = getBarrierProgressPercent(cp.barrier);
        const flipped = decreeFlipId === cp.id;
        const flippedOwner: 'blue' | 'red' = resolveDecreeOwner(cp.barrier);
        const cpStickerCount = cpStickers[cp.id as CheckpointId] ?? 0;
        return (
          <div key={cp.id} className="rounded-2xl pv-gold-card p-3.5 space-y-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <div className="font-serif font-extrabold text-[15px] text-gold-200 truncate">{cp.name}</div>
                  <span className="px-1.5 py-0.5 rounded-md bg-amber-950/75 border border-amber-400/45 font-mono tabular-nums text-[10px] font-bold text-amber-200 shrink-0">
                    🏅 貼紙 {cpStickerCount}
                  </span>
                </div>
                <div className="text-[11px] text-[#b4cec2] truncate">{cp.location}</div>
              </div>
              <span
                className={`min-h-[44px] min-w-[48px] px-2.5 py-1 rounded-xl font-mono tabular-nums font-extrabold text-base border flex items-center justify-center shrink-0 ${
                  cp.barrier > 0
                    ? 'bg-navy-900/95 border-sky-400/70 text-sky-200'
                    : cp.barrier < 0
                    ? 'bg-crimson-900/95 border-rose-400/70 text-rose-200'
                    : 'pv-well border-gold-500/30 text-[#b4cec2]'
                }`}
              >
                {cp.barrier > 0 ? `+${cp.barrier}` : cp.barrier}
              </span>
            </div>

            {/* Clear Flipped Ownership Banner when Santa's Decree targets this checkpoint */}
            {flipped && (
              <div
                className={`rounded-xl px-3 py-2 text-xs font-extrabold border flex items-center justify-between gap-2 ${
                  flippedOwner === 'blue'
                    ? 'bg-navy-900/90 border-sky-400/70 text-sky-100'
                    : 'bg-crimson-900/90 border-rose-400/70 text-rose-100'
                }`}
              >
                <span>
                  📜 聖誕手令已逆轉 → 實際歸{flippedOwner === 'blue' ? '藍隊' : '紅隊'}
                </span>
                <span className="text-[10px] font-bold text-gold-300 shrink-0">終局計分生效</span>
              </div>
            )}

            {/* Dynamic ±CHECKPOINT_MAX_BARRIER Gauge with overflow-hidden and clamped marker dot */}
            <div className="space-y-1.5">
              <div className="rounded-full pv-well p-[3px]">
                <div className="relative h-4 w-full rounded-full overflow-hidden bg-gradient-to-r from-rose-700 via-pine-700 to-sky-600">
                  <div
                    aria-hidden="true"
                    className="absolute top-0 bottom-0 left-1/2 -translate-x-1/2 w-[2px] bg-white/45"
                  />
                  <div
                    style={{ left: `clamp(0px, calc(${pct}% - 8px), calc(100% - 16px))` }}
                    className="absolute top-0 w-4 h-4 rounded-full bg-gold-200 ring-2 ring-pine-950/85 shadow transition-[left] duration-150"
                  />
                </div>
              </div>
              <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-[#9bb8ab] px-0.5">
                <span className="text-rose-300/90">−{CHECKPOINT_MAX_BARRIER} 紅</span>
                <span>0 中立</span>
                <span className="text-sky-300/90">+{CHECKPOINT_MAX_BARRIER} 藍</span>
              </div>
            </div>

            {/* Standard Mode Asymmetric Quick Buttons */}
            {mode === 'rulebook' && (
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => applyBarrierAction(cp.id, -2, 3, '紅隊多人 3幣')}
                  className="min-h-[48px] py-1.5 px-1 rounded-xl bg-crimson-700 border border-rose-400/45 text-rose-100 font-bold text-[11px] leading-tight flex flex-col items-center justify-center active:scale-95 transition-transform"
                >
                  <span>紅隊多人</span>
                  <span className="font-mono tabular-nums"> 3幣 (−2)</span>
                </button>
                <button
                  type="button"
                  onClick={() => applyBarrierAction(cp.id, -1, 2, '紅隊單人 2幣')}
                  className="min-h-[48px] py-1.5 px-1 rounded-xl bg-crimson-900 border border-rose-500/45 text-rose-200 font-bold text-[11px] leading-tight flex flex-col items-center justify-center active:scale-95 transition-transform"
                >
                  <span>紅隊單人</span>
                  <span className="font-mono tabular-nums"> 2幣 (−1)</span>
                </button>
                <button
                  type="button"
                  onClick={() => applyBarrierAction(cp.id, -1, 0, '棄煤炭卡(無貼紙)')}
                  className="min-h-[48px] py-1.5 px-1 rounded-xl pv-well border-white/25 hover:border-gold-400/45 text-[#e6f2ec] font-bold text-[11px] leading-tight flex flex-col items-center justify-center active:scale-95 transition-all"
                >
                  <span>棄煤炭卡</span>
                  <span className="font-mono tabular-nums"> (−1)</span>
                </button>
                <button
                  type="button"
                  onClick={() => applyBarrierAction(cp.id, 1, 2, '藍隊多人 2幣')}
                  className="min-h-[48px] py-1.5 px-1 rounded-xl bg-navy-900 border border-sky-400/45 text-sky-200 font-bold text-[11px] leading-tight flex flex-col items-center justify-center active:scale-95 transition-transform"
                >
                  <span>藍隊多人</span>
                  <span className="font-mono tabular-nums"> 2幣 (+1)</span>
                </button>
                <button
                  type="button"
                  onClick={() => applyBarrierAction(cp.id, 2, 3, '藍隊獨行 3幣')}
                  className="min-h-[48px] py-1.5 px-1 rounded-xl bg-navy-700 border border-sky-300/45 text-sky-100 font-bold text-[11px] leading-tight flex flex-col items-center justify-center active:scale-95 transition-transform"
                >
                  <span>藍隊獨行</span>
                  <span className="font-mono tabular-nums"> 3幣 (+2)</span>
                </button>
                <button
                  type="button"
                  onClick={() => applyBarrierAction(cp.id, 3, 2, '紅鼻隊長 2幣')}
                  className="min-h-[48px] py-1.5 px-1 rounded-xl pv-btn-brass font-extrabold text-[11px] leading-tight flex flex-col items-center justify-center"
                >
                  <span>🦌紅鼻隊長</span>
                  <span className="font-mono tabular-nums"> 2幣 (+3)</span>
                </button>
              </div>
            )}
          </div>
        );
      })}

      {/* Collapsible Recent Audit Log (GM-only when live sync enabled) */}
      {!isStaffConfidential && !frontlineSafeMode && logs.length > 0 && (
        <div className="rounded-2xl pv-gold-card p-3 space-y-2.5">
          <button
            type="button"
            onClick={() => {
              audioFX.playTick();
              setLogsExpanded((v) => !v);
            }}
            aria-expanded={logsExpanded}
            className="w-full min-h-[44px] px-3 py-2 rounded-xl pv-btn-ghost text-xs font-extrabold flex items-center justify-between gap-2"
          >
            <span className="font-mono tabular-nums">
              📜 最近投幣紀錄（{logs.length} 筆）{logsExpanded ? '▴' : '▾'}
            </span>
            <span className="text-[11px] font-bold text-[#b4cec2] shrink-0">
              {logsExpanded ? '收合' : '展開'}
            </span>
          </button>
          {logsExpanded && (
            <div className="max-h-44 overflow-y-auto space-y-1.5 text-[11px] pv-pop-in">
              {logs.slice(0, 12).map((l) => (
                <div
                  key={l.id}
                  className="flex items-center justify-between gap-2 pv-well rounded-xl px-2.5 py-2 text-[#dceae3]"
                >
                  <span className="min-w-0 truncate">
                    <span className="font-mono tabular-nums text-[#8ea99d] mr-1.5">{l.ts}</span>
                    據點{l.cpId}・{l.label}
                    {l.cardSerials && l.cardSerials.length > 0
                      ? ` [${l.cardSerials.map((s) => `${s}號`).join(',')}]`
                      : ''}
                    {l.actorRoleTag ? ` · ${l.actorRoleTag}` : ''}
                  </span>
                  <span
                    className={`font-mono tabular-nums font-bold shrink-0 whitespace-nowrap ${
                      l.delta > 0 ? 'text-sky-300' : 'text-rose-300'
                    }`}
                  >
                    {l.delta > 0 ? `+${l.delta}` : l.delta}｜貼+{l.stickersAdded}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Collapsible Multi-GM Prop / Plot / Station Event Ledger */}
      <div className="rounded-2xl pv-twist-card p-3 space-y-2.5">
        <button
          type="button"
          onClick={() => {
            audioFX.playTick();
            setLedgerExpanded((v) => !v);
          }}
          aria-expanded={ledgerExpanded}
          className="w-full min-h-[44px] px-3 py-2 rounded-xl pv-btn-ghost text-xs font-extrabold flex items-center justify-between gap-2"
        >
          <span className="flex items-center gap-1.5 truncate">
            <ClipboardCheck className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
            <span>✅ 現場道具交回／關卡確認同步{ledgerExpanded ? '▴' : '▾'}</span>
          </span>
          <span className="text-[11px] font-bold text-[#d3c1cf] shrink-0">
            {ledgerExpanded ? '收合' : '展開'}
          </span>
        </button>
        {ledgerExpanded && (
          <div className="pt-1 pv-pop-in">
            <GmEventConfirmPanel
              syncConfigured={syncConfigured}
              liveStatus={liveStatus}
              cloudRole={cloudRole}
              roleId={roleId}
              roleShortTag={roleShortTag}
              serverTimeOffsetMs={serverTimeOffsetMs}
              onOpenCloudLogin={onOpenCloudLogin}
              onToast={onToast}
            />
          </div>
        )}
      </div>

      {!isStaffConfidential && !frontlineSafeMode && (
        <button
          type="button"
          onClick={handleResetTap}
          className={`w-full min-h-[48px] py-2.5 px-3.5 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 border transition-colors active:scale-[0.98] ${
            confirmReset
              ? 'bg-crimson-700 border-amber-300 text-white shadow'
              : 'pv-btn-ghost border-rose-500/45 text-rose-200'
          }`}
        >
          <RotateCcw className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>
            {confirmReset
              ? '⚠️ 再點一次確認清空全部據點與紀錄'
              : '重設 5 據點回初始值（全部 0 分中立）並清空紀錄'}
          </span>
        </button>
      )}

      {/* Low-Frequency High-Risk Settings Modal (Rule Version + Santa's Decree) */}
      <BottomSheetModal
        open={settingsModalOpen}
        onClose={() => setSettingsModalOpen(false)}
        variant="twist"
        emoji="⚙️"
        title="據點設定與聖誕手令"
        subtitle="規則版本切換・發動或取消聖誕之父手令"
      >
        <div className="space-y-4 text-xs">
          {/* 1. Rule Version Switcher */}
          <div className="rounded-xl pv-twist-well border-white/15 p-3.5 space-y-2.5">
            <div className="font-serif text-sm font-extrabold text-gold-200">⚖️ 規則版本切換</div>
            <p className="text-[11px] text-[#d3c1cf] leading-relaxed">
              開場前請由總控確認本場採用的投幣計分方式，並確保全場統一使用同一版本：
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                aria-pressed={mode === 'rulebook'}
                onClick={() => handleModeSwitch('rulebook')}
                className={`min-h-[44px] py-2 px-2.5 rounded-xl text-[11px] font-extrabold border leading-snug active:scale-[0.98] transition-colors ${
                  mode === 'rulebook'
                    ? 'bg-emerald-500 text-pine-950 border-emerald-300 shadow'
                    : 'pv-btn-ghost text-[#cfe3da]'
                }`}
              >
                標準版：各據點暗箱倍率
              </button>
              <button
                type="button"
                aria-pressed={mode === 'meeting'}
                onClick={() => handleModeSwitch('meeting')}
                className={`min-h-[44px] py-2 px-2.5 rounded-xl text-[11px] font-extrabold border leading-snug active:scale-[0.98] transition-colors ${
                  mode === 'meeting'
                    ? 'bg-emerald-500 text-pine-950 border-emerald-300 shadow'
                    : 'pv-btn-ghost text-[#cfe3da]'
                }`}
              >
                組隊版：含 1 藍全歸藍方
              </button>
            </div>
            {modeSwitchWarning && logs.length > 0 && (
              <div
                role="alert"
                className="rounded-xl bg-amber-950/80 border border-amber-400/55 px-3 py-2 text-[11px] text-amber-100 flex items-start gap-1.5 leading-snug"
              >
                <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  本機已有 <strong className="font-mono tabular-nums">{logs.length} 筆</strong>
                  舊投幣紀錄，切換規則後請留意核對。
                </span>
              </div>
            )}
          </div>

          {/* 2. Santa's Decree Target Selector */}
          <div className="rounded-xl pv-twist-well border-gold-500/35 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="font-serif text-sm font-extrabold text-gold-200">📜 發動聖誕之父手令</div>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold border ${
                  decreeFlipId !== null
                    ? 'bg-gold-400/20 border-gold-300 text-gold-200'
                    : 'pv-well border-white/15 text-[#b4cec2]'
                }`}
              >
                {decreeFlipId !== null ? `已逆轉據點 ${decreeFlipId}` : '未發動'}
              </span>
            </div>
            <p className="text-[11px] text-[#d3c1cf] leading-relaxed">
              僅於玩家憑唯一道具卡「聖誕之父的手令」發動時使用：擇一逆轉該據點終局歸屬（為防誤觸已集中於此設定）。
            </p>

            <div className="space-y-2">
              <button
                type="button"
                aria-pressed={decreeFlipId === null}
                onClick={() => {
                  audioFX.playTick();
                  setDecreeFlipId(null);
                  syncSettingsToCloud(mode, null, decreeTargetTeam);
                }}
                className={`w-full min-h-[44px] px-3 py-2 rounded-xl border text-xs font-extrabold flex items-center justify-between gap-2 active:scale-[0.98] transition-colors ${
                  decreeFlipId === null
                    ? 'bg-emerald-500 text-pine-950 border-emerald-300 shadow'
                    : 'pv-btn-ghost text-[#cfe3da]'
                }`}
              >
                <span>取消手令／尚未發動</span>
                <span className="text-[11px]">{decreeFlipId === null ? '✓ 使用中' : ''}</span>
              </button>

              {checkpoints.map((cp) => {
                const isSelected = decreeFlipId === cp.id;
                const flippedOwner: 'blue' | 'red' = resolveDecreeOwner(cp.barrier);
                const valLabel = cp.barrier > 0 ? `+${cp.barrier}` : `${cp.barrier}`;
                const nextDecreeId = isSelected ? null : cp.id;
                return (
                  <button
                    key={cp.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => {
                      audioFX.playTick();
                      setDecreeFlipId(nextDecreeId);
                      syncSettingsToCloud(mode, nextDecreeId, decreeTargetTeam);
                    }}
                    className={`w-full min-h-[44px] px-3 py-2 rounded-xl text-xs font-extrabold flex items-center justify-between gap-2 ${
                      isSelected ? 'pv-btn-brass' : 'pv-btn-ghost text-[#f5f3ea]'
                    }`}
                  >
                    <span className="truncate font-mono tabular-nums">
                      逆轉 {cp.name}（目前 {valLabel}）
                    </span>
                    <span className="text-[11px] shrink-0 whitespace-nowrap">
                      {isSelected
                        ? `✓ 改歸${flippedOwner === 'blue' ? '藍隊' : '紅隊'}`
                        : `→ 歸${flippedOwner === 'blue' ? '藍隊' : '紅隊'}`}
                    </span>
                  </button>
                );
              })}
            </div>

            {selectedDecreeCp && selectedDecreeCp.barrier === 0 && (
              <div className="rounded-xl pv-well border-gold-400/50 p-3 space-y-2">
                <div className="text-[11px] font-extrabold text-gold-200">
                  ⚖️ {selectedDecreeCp.name} 目前為中立（0），請指定手令歸屬方：
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    aria-pressed={decreeTargetTeam === 'blue'}
                    onClick={() => {
                      audioFX.playTick();
                      setDecreeTargetTeam('blue');
                      syncSettingsToCloud(mode, decreeFlipId, 'blue');
                    }}
                    className={`min-h-[44px] py-2 px-2.5 rounded-xl text-xs font-extrabold border active:scale-[0.98] transition-colors ${
                      decreeTargetTeam === 'blue'
                        ? 'bg-navy-700 text-sky-100 border-sky-300 shadow'
                        : 'pv-btn-ghost text-[#cfe3da]'
                    }`}
                  >
                    🔵 改歸藍隊
                  </button>
                  <button
                    type="button"
                    aria-pressed={decreeTargetTeam === 'red'}
                    onClick={() => {
                      audioFX.playTick();
                      setDecreeTargetTeam('red');
                      syncSettingsToCloud(mode, decreeFlipId, 'red');
                    }}
                    className={`min-h-[44px] py-2 px-2.5 rounded-xl text-xs font-extrabold border active:scale-[0.98] transition-colors ${
                      decreeTargetTeam === 'red'
                        ? 'bg-crimson-800 text-rose-100 border-rose-300 shadow'
                        : 'pv-btn-ghost text-[#cfe3da]'
                    }`}
                  >
                    🔴 改歸紅隊
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </BottomSheetModal>
    </section>
  );
};
