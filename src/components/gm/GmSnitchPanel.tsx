import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Clock,
  Cloud,
  Lock,
  Play,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Trash2,
  Unlock,
} from 'lucide-react';
import { audioFX } from '../../lib/audio';
import { isLiveSyncConfigured } from '../../lib/firebaseConfig';
import { gmForceUnbindPlayerInCloud } from '../../lib/gmGodMode';
import type { LiveConnectionStatus, StaffCloudRole } from '../../lib/liveSync';
import type { PlayerPlotRecord } from '../../lib/personalPlot';
import {
  MAX_PLAYER_COUNT,
  MIN_PLAYER_COUNT,
  OFFICIAL_PLAYER_COUNT,
  clampPlayerCount,
  computeDynamicFactionCounts,
  formatPlayerLabel,
} from '../../lib/playerConfig';
import {
  DEFAULT_SNITCH_CONFIG,
  DEFAULT_SNITCH_TARGET_COUNT,
  JAIL_BAIL_REQUIRED_COINS,
  JAIL_BASE_MINUTES,
  JAIL_THRESHOLD,
  formatJailRemainingMMSS,
  getJailDisplayEndAtMs,
  getJailEndAtMs,
  isJailManualReleaseOnly,
  isJailRecordActive,
  isJailTimerPendingStart,
  type GmStoredFaction,
  type SnitchAttemptRecord,
  type SnitchConfig,
  type SnitchExposureRecord,
  type SnitchRosterEntry,
  type SnitchSubmissionRecord,
} from '../../lib/snitchSystem';
import {
  clearAllSnitchSubmissionsInCloud,
  forceJailPlayerInCloud,
  randomizeAndSyncFactionsToCloud,
  releaseJailedPlayerInCloud,
  resetPlayerSnitchInCloud,
  savePlayerFactionInCloud,
  startAllPendingJailTimersInCloud,
  subscribeGmSnitchOverview,
  syncBoundNamesToSnitchRosterInCloud,
  updateJailBailOrExtendInCloud,
  updatePlayerCountPreservingFactionsInCloud,
  updateSnitchRequiredCountInCloud,
  type GmFactionEntry,
  type JailTimeUpdateAction,
} from '../../lib/snitchSystemGm';
import { subscribeGmRobinCard } from '../../lib/robinCapture';

const BAIL_COIN_OPTIONS = [5, 4, 3, 2, 1, 0] as const;

export function cycleNextGmFaction(
  current?: GmStoredFaction | null,
  allowNeutral = false,
): GmStoredFaction {
  if (current === 'red') return 'blue';
  if (current === 'blue') return allowNeutral ? 'neutral' : 'red';
  return 'red';
}

export interface GmSnitchPanelProps {
  syncConfigured?: boolean;
  liveStatus?: LiveConnectionStatus;
  cloudRole?: StaffCloudRole;
  roleShortTag?: string;
  serverTimeOffsetMs?: number;
  playerPlotRecords?: PlayerPlotRecord[];
  /** Optional live Red Robin card serial synced by parent GM dashboard. */
  robinCardSerial?: string | null;
  /** Hide faction vault sync & clear-all maintenance drawer (used in GM Tab 1 overview). */
  hideMaintenanceSection?: boolean;
  onOpenCloudLogin?: () => void;
  onNavigate?: (hash: string) => void;
  onToast?: (msg: string) => void;
}

function formatClockHMS(ms?: number): string {
  if (!ms || !Number.isFinite(ms) || ms <= 0) return '—';
  return new Date(ms).toTimeString().slice(0, 8);
}

type TableFilter = 'all' | 'jailed' | 'high_risk';
type TableSort = 'exposed_desc' | 'card_asc';

/**
 * Command GM snitch & jail status overview.
 * Allows Command GM to force-jail, adjust bail/jail timer, and release jailed players.
 */
export const GmSnitchPanel: React.FC<GmSnitchPanelProps> = ({
  syncConfigured: syncConfiguredProp,
  liveStatus = 'unconfigured',
  cloudRole = 'none',
  roleShortTag = '總控',
  serverTimeOffsetMs = 0,
  playerPlotRecords = [],
  robinCardSerial: robinCardSerialProp,
  hideMaintenanceSection = true,
  onOpenCloudLogin,
  onToast,
}) => {
  const syncConfigured = useMemo(
    () => syncConfiguredProp ?? isLiveSyncConfigured(),
    [syncConfiguredProp],
  );
  const isCommand = !syncConfigured || cloudRole === 'command';
  const canViewOverview = isCommand || cloudRole === 'staff';
  const canForceJail = canViewOverview;

  const [snitchConfig, setSnitchConfig] = useState<SnitchConfig>({ ...DEFAULT_SNITCH_CONFIG });
  const [factions, setFactions] = useState<GmFactionEntry[]>([]);
  const [submissions, setSubmissions] = useState<SnitchSubmissionRecord[]>([]);
  const [attempts, setAttempts] = useState<SnitchAttemptRecord[]>([]);
  const [exposures, setExposures] = useState<Record<string, SnitchExposureRecord>>({});
  const [playerNames, setPlayerNames] = useState<Record<string, string>>({});
  const [roster, setRoster] = useState<SnitchRosterEntry[]>([]);
  const [rosterLoaded, setRosterLoaded] = useState<boolean>(false);
  const [localRobinCardSerial, setLocalRobinCardSerial] = useState<string | null>(null);
  const robinCardSerial =
    robinCardSerialProp !== undefined ? robinCardSerialProp : localRobinCardSerial;
  const [syncError, setSyncError] = useState<string>('');

  const [tableFilter, setTableFilter] = useState<TableFilter>('all');
  const [tableSort, setTableSort] = useState<TableSort>('exposed_desc');
  const [logsExpanded, setLogsExpanded] = useState<boolean>(false);
  const [settingsExpanded, setSettingsExpanded] = useState<boolean>(false);
  const [factionSetupOpen, setFactionSetupOpen] = useState<boolean>(false);
  const [draftPlayerCount, setDraftPlayerCount] = useState<number>(OFFICIAL_PLAYER_COUNT);
  const [confirmRandomize, setConfirmRandomize] = useState<boolean>(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState<boolean>(false);
  const [confirmForceJailCard, setConfirmForceJailCard] = useState<string | null>(null);
  const [confirmReleaseCard, setConfirmReleaseCard] = useState<string | null>(null);
  const [confirmBatchStart, setConfirmBatchStart] = useState<boolean>(false);
  const [confirmUnbindCard, setConfirmUnbindCard] = useState<string | null>(null);
  const [serverNowMs, setServerNowMs] = useState<number>(() => Date.now() + serverTimeOffsetMs);
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);

  const serverTimeOffsetRef = useRef(serverTimeOffsetMs);
  serverTimeOffsetRef.current = serverTimeOffsetMs;
  const autoHealedConfigRef = useRef<boolean>(false);
  const autoReleasedKeysRef = useRef<Set<string>>(new Set());
  const syncedRosterNamesRef = useRef<Map<string, string>>(new Map());

  const activePlayerCount = snitchConfig.playerCount;

  useEffect(() => {
    const tick = () => setServerNowMs(Date.now() + serverTimeOffsetRef.current);
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [serverTimeOffsetMs]);

  useEffect(() => {
    setDraftPlayerCount(activePlayerCount);
  }, [activePlayerCount]);

  useEffect(() => {
    if (syncConfigured && !canViewOverview) {
      setFactions([]);
      setSubmissions([]);
      setAttempts([]);
      setExposures({});
      setPlayerNames({});
      setRoster([]);
      setRosterLoaded(false);
      syncedRosterNamesRef.current.clear();
      return;
    }
    return subscribeGmSnitchOverview({
      includeFactions: isCommand,
      onConfig: (cfg) => {
        setSyncError('');
        setSnitchConfig(cfg);
      },
      onRawRequiredCount: (rawCount) => {
        if (
          isCommand &&
          syncConfigured &&
          !autoHealedConfigRef.current &&
          rawCount !== null &&
          rawCount !== DEFAULT_SNITCH_TARGET_COUNT
        ) {
          autoHealedConfigRef.current = true;
          void updateSnitchRequiredCountInCloud(
            DEFAULT_SNITCH_TARGET_COUNT,
            Date.now() + serverTimeOffsetRef.current,
          );
        }
      },
      onFactions: (list) => setFactions(list),
      onSubmissions: (subs) => setSubmissions(subs),
      onAttempts: isCommand ? (list) => setAttempts(list) : undefined,
      onExposures: (exp) => setExposures(exp),
      onPlayerNames: (names) => setPlayerNames(names),
      onRoster: (entries) => {
        setRoster(entries);
        setRosterLoaded(true);
      },
      onError: (err) => setSyncError(err),
    });
  }, [syncConfigured, isCommand, canViewOverview]);

  // Auto-backfill bound player names into public `snitchSystem/roster` so `#/snitch` shows real names even before player-side rule publish
  useEffect(() => {
    for (const k of Array.from(syncedRosterNamesRef.current.keys())) {
      if (!playerNames[k]?.trim()) {
        syncedRosterNamesRef.current.delete(k);
      }
    }
    if (!canViewOverview || !rosterLoaded) return;
    const rosterNameBySerial = new Map(roster.map((r) => [r.cardSerial, r.playerName]));
    const diff: Record<string, string> = {};
    for (const [serial, rawName] of Object.entries(playerNames)) {
      const boundName = rawName.trim().slice(0, 32);
      if (!boundName) continue;
      if (rosterNameBySerial.get(serial) === boundName) {
        syncedRosterNamesRef.current.set(serial, boundName);
        continue;
      }
      if (syncedRosterNamesRef.current.get(serial) === boundName) continue;
      diff[serial] = boundName;
      syncedRosterNamesRef.current.set(serial, boundName);
    }
    if (Object.keys(diff).length > 0) {
      void syncBoundNamesToSnitchRosterInCloud(diff).then((res) => {
        if (!res.ok) {
          for (const k of Object.keys(diff)) {
            syncedRosterNamesRef.current.delete(k);
          }
        }
      });
    }
  }, [canViewOverview, rosterLoaded, playerNames, roster]);

  useEffect(() => {
    if (!isCommand || robinCardSerialProp !== undefined) {
      setLocalRobinCardSerial(null);
      return;
    }
    return subscribeGmRobinCard({
      onCard: (card) => setLocalRobinCardSerial(card),
    });
  }, [isCommand, robinCardSerialProp]);

  // Auto-release jailed players in RTDB once their countdown expires (when Command GM is online)
  useEffect(() => {
    if (!isCommand) return;
    for (const rec of Object.values(exposures)) {
      if (!rec.isJailed) continue;
      const endMs = getJailEndAtMs(rec);
      if (endMs === undefined || serverNowMs < endMs) continue;
      const key = `${rec.cardSerial}:${endMs}`;
      if (autoReleasedKeysRef.current.has(key)) continue;
      autoReleasedKeysRef.current.add(key);
      void releaseJailedPlayerInCloud(rec.cardSerial, '倒數屆滿自動放監', serverNowMs).then((res) => {
        if (!res.ok) {
          autoReleasedKeysRef.current.delete(key);
        }
      });
    }
  }, [isCommand, exposures, serverNowMs]);

  useEffect(() => {
    if (!confirmClearAll) return;
    const id = window.setTimeout(() => setConfirmClearAll(false), 4000);
    return () => window.clearTimeout(id);
  }, [confirmClearAll]);

  useEffect(() => {
    if (!confirmRandomize) return;
    const id = window.setTimeout(() => setConfirmRandomize(false), 4500);
    return () => window.clearTimeout(id);
  }, [confirmRandomize]);

  useEffect(() => {
    if (!confirmForceJailCard) return;
    const id = window.setTimeout(() => setConfirmForceJailCard(null), 4000);
    return () => window.clearTimeout(id);
  }, [confirmForceJailCard]);

  useEffect(() => {
    if (!confirmReleaseCard) return;
    const id = window.setTimeout(() => setConfirmReleaseCard(null), 4000);
    return () => window.clearTimeout(id);
  }, [confirmReleaseCard]);

  useEffect(() => {
    if (!confirmBatchStart) return;
    const id = window.setTimeout(() => setConfirmBatchStart(false), 4000);
    return () => window.clearTimeout(id);
  }, [confirmBatchStart]);

  useEffect(() => {
    if (!confirmUnbindCard) return;
    const id = window.setTimeout(() => setConfirmUnbindCard(null), 4000);
    return () => window.clearTimeout(id);
  }, [confirmUnbindCard]);

  const factionMap = useMemo(() => {
    const m = new Map<string, GmFactionEntry>();
    for (const f of factions) {
      m.set(f.cardSerial, f);
    }
    return m;
  }, [factions]);

  const submissionMap = useMemo(() => {
    const m = new Map<string, SnitchSubmissionRecord>();
    for (const s of submissions) {
      m.set(s.cardSerial, s);
    }
    return m;
  }, [submissions]);

  const cluesCountMap = useMemo(() => {
    const m = new Map<string, number>();
    for (const rec of playerPlotRecords) {
      m.set(rec.cardSerial, rec.clues.length);
    }
    return m;
  }, [playerPlotRecords]);

  const plotNameMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const rec of playerPlotRecords) {
      if (rec.playerName && rec.playerName !== '（未填姓名）') {
        m.set(rec.cardSerial, rec.playerName);
      }
    }
    return m;
  }, [playerPlotRecords]);

  const resolveName = (cardSerial: string): string => {
    return (
      playerNames[cardSerial]?.trim() ||
      plotNameMap.get(cardSerial) ||
      submissionMap.get(cardSerial)?.playerName ||
      `村民 ${cardSerial}`
    );
  };

  const baseRows = useMemo(
    () =>
      Array.from({ length: activePlayerCount }, (_, idx) => {
        const cardSerial = String(idx + 1);
        const exp = exposures[cardSerial] ?? null;
        const sub = submissionMap.get(cardSerial) ?? null;
        const fac = factionMap.get(cardSerial)?.faction ?? null;
        const hasLivePlayerName = Boolean(playerNames[cardSerial]?.trim());
        const hasPlotProfileName = Boolean(plotNameMap.get(cardSerial));
        const isBound = hasLivePlayerName || hasPlotProfileName;
        return {
          cardSerial,
          playerName: resolveName(cardSerial),
          hasLivePlayerName,
          hasPlotProfileName,
          isBound,
          faction: fac,
          exposure: exp,
          exposedCount: exp?.exposedCount ?? 0,
          isJailed: isJailRecordActive(exp, serverNowMs),
          jailCount: exp?.jailCount ?? 0,
          jailedAtMs: exp?.jailedAtMs,
          jailedBy: exp?.jailedBy,
          jailEndAtMs: exp ? getJailEndAtMs(exp) : undefined,
          jailDisplayEndAtMs: exp ? getJailDisplayEndAtMs(exp) : undefined,
          isManualReleaseOnly: exp ? isJailManualReleaseOnly(exp) : false,
          isPendingTimer: isJailTimerPendingStart(exp),
          releasedAtMs: exp?.releasedAtMs,
          cluesCount: cluesCountMap.get(cardSerial) ?? 0,
          snitchStatus: sub?.reportStatus === 'used' ? ('used' as const) : ('unused' as const),
        };
      }),
    [activePlayerCount, exposures, submissionMap, factionMap, playerNames, cluesCountMap, plotNameMap, serverNowMs],
  );

  const currentVaultBlue = useMemo(() => baseRows.filter((r) => r.faction === 'blue').length, [baseRows]);
  const currentVaultRed = useMemo(() => baseRows.filter((r) => r.faction === 'red').length, [baseRows]);
  const currentVaultNeutral = useMemo(() => baseRows.filter((r) => r.faction === 'neutral').length, [baseRows]);
  const activeTarget = useMemo(() => computeDynamicFactionCounts(activePlayerCount), [activePlayerCount]);
  const draftTarget = useMemo(() => computeDynamicFactionCounts(draftPlayerCount), [draftPlayerCount]);

  const jailedCount = useMemo(() => baseRows.filter((r) => r.isJailed).length, [baseRows]);
  const pendingTimerCount = useMemo(
    () => baseRows.filter((r) => r.isJailed && r.isPendingTimer).length,
    [baseRows],
  );
  const highRiskCount = useMemo(
    () => baseRows.filter((r) => r.isJailed || r.exposedCount >= 3).length,
    [baseRows],
  );
  const warningOnlyCount = useMemo(
    () => baseRows.filter((r) => !r.isJailed && r.exposedCount >= 3).length,
    [baseRows],
  );

  const filteredRows = useMemo(() => {
    const filtered = baseRows.filter((r) => {
      if (tableFilter === 'jailed') return r.isJailed;
      if (tableFilter === 'high_risk') return r.isJailed || r.exposedCount >= 3;
      return true;
    });
    filtered.sort((a, b) => {
      if (tableSort === 'card_asc') {
        return Number(a.cardSerial) - Number(b.cardSerial);
      }
      if (a.isJailed !== b.isJailed) return a.isJailed ? -1 : 1;
      if (b.exposedCount !== a.exposedCount) return b.exposedCount - a.exposedCount;
      return Number(a.cardSerial) - Number(b.cardSerial);
    });
    return filtered;
  }, [baseRows, tableFilter, tableSort]);

  const handleForceJailPlayer = async (cardSerial: string) => {
    if (!canForceJail || busyKey) return;
    if (confirmForceJailCard !== cardSerial) {
      audioFX.playWarningTick();
      setConfirmForceJailCard(cardSerial);
      return;
    }
    setConfirmForceJailCard(null);
    setBusyKey(`jail:${cardSerial}`);
    setFeedback(null);
    const res = await forceJailPlayerInCloud(
      cardSerial,
      roleShortTag ? `${roleShortTag} 強制收押` : '總控 強制收押',
      Date.now() + serverTimeOffsetRef.current,
    );
    setBusyKey(null);
    if (!res.ok) {
      audioFX.playError();
      setFeedback({ ok: false, message: res.error });
      return;
    }
    audioFX.playWarningTick();
    setFeedback({
      ok: true,
      message: isJailManualReleaseOnly(res.record)
        ? `已強制收押 ${formatPlayerLabel(cardSerial)}（日間模式：已自動倒數 10 分鐘，倒數結束仍維持鎖定，須由總控或獄卒手動解鎖）。`
        : `已強制收押 ${formatPlayerLabel(cardSerial)}（非日間兩段式：尚未開始倒數，總控或獄卒可於翌日啟動倒數或釋放）。`,
    });
    onToast?.(`已收押 ${formatPlayerLabel(cardSerial)}`);
  };

  const handleReleasePlayer = async (cardSerial: string) => {
    if (!isCommand || busyKey) return;
    if (confirmReleaseCard !== cardSerial) {
      audioFX.playWarningTick();
      setConfirmReleaseCard(cardSerial);
      return;
    }
    setConfirmReleaseCard(null);
    setBusyKey(`release:${cardSerial}`);
    setFeedback(null);
    const res = await releaseJailedPlayerInCloud(
      cardSerial,
      roleShortTag ? `${roleShortTag} 釋放` : '總控 釋放',
      Date.now() + serverTimeOffsetRef.current,
    );
    setBusyKey(null);
    if (!res.ok) {
      audioFX.playError();
      setFeedback({ ok: false, message: res.error });
      return;
    }
    audioFX.playVictory();
    setFeedback({
      ok: true,
      message: `已釋放 ${formatPlayerLabel(cardSerial)}・${resolveName(cardSerial)}，對方手機已解除坐監封鎖！`,
    });
    onToast?.(`已釋放 ${formatPlayerLabel(cardSerial)}`);
  };

  const handleBatchStartTimers = async () => {
    if (!isCommand || busyKey || pendingTimerCount === 0) return;
    if (!confirmBatchStart) {
      audioFX.playWarningTick();
      setConfirmBatchStart(true);
      return;
    }
    setConfirmBatchStart(false);
    setBusyKey('batchStart');
    setFeedback(null);
    const res = await startAllPendingJailTimersInCloud(Date.now() + serverTimeOffsetRef.current);
    setBusyKey(null);
    if (!res.ok) {
      audioFX.playError();
      setFeedback({ ok: false, message: res.error });
      return;
    }
    audioFX.playVictory();
    const msg = `▶ 已為 ${res.startedCount} 位囚犯啟動坐監倒數！`;
    setFeedback({ ok: true, message: msg });
    onToast?.(msg);
  };

  const handleUpdateJailTime = async (cardSerial: string, action: JailTimeUpdateAction) => {
    if (!isCommand || busyKey) return;
    audioFX.playTick();
    setBusyKey(`time:${cardSerial}`);
    setFeedback(null);
    const res = await updateJailBailOrExtendInCloud(
      cardSerial,
      action,
      Date.now() + serverTimeOffsetRef.current,
    );
    setBusyKey(null);
    if (!res.ok) {
      audioFX.playError();
      setFeedback({ ok: false, message: res.error });
      return;
    }
    const label =
      action.type === 'startTimer'
        ? `▶ 已啟動 ${formatPlayerLabel(cardSerial)} 坐監倒數！`
        : action.type === 'setBail'
        ? `已結算 ${formatPlayerLabel(cardSerial)} 薑餅幣 $${action.paidCoins}/$${JAIL_BAIL_REQUIRED_COINS}（欠 $${JAIL_BAIL_REQUIRED_COINS - action.paidCoins} → +${JAIL_BAIL_REQUIRED_COINS - action.paidCoins} 分）`
        : `已調整 ${formatPlayerLabel(cardSerial)} 刑期 ${action.deltaMinutes > 0 ? `+${action.deltaMinutes}` : action.deltaMinutes} 分鐘`;
    setFeedback({ ok: true, message: label });
    onToast?.(label);
  };

  const handleUnbindPlayer = async (cardSerial: string) => {
    if (!isCommand || busyKey) return;
    if (confirmUnbindCard !== cardSerial) {
      audioFX.playWarningTick();
      setConfirmUnbindCard(cardSerial);
      return;
    }
    setConfirmUnbindCard(null);
    setBusyKey(`unbind:${cardSerial}`);
    setFeedback(null);
    const res = await gmForceUnbindPlayerInCloud(cardSerial);
    setBusyKey(null);
    if (!res.ok) {
      audioFX.playError();
      setFeedback({ ok: false, message: res.error });
      return;
    }
    audioFX.playTick();
    setFeedback({
      ok: true,
      message: `已解除 ${formatPlayerLabel(cardSerial)} 名字綁定，並清理相關名單快取。`,
    });
    onToast?.(`已解除 ${formatPlayerLabel(cardSerial)} 名字綁定`);
  };

  const buildExistingNamesMap = (): Record<string, string> => {
    const existingNames: Record<string, string> = {};
    for (let n = 1; n <= MAX_PLAYER_COUNT; n += 1) {
      const serial = String(n);
      const name = playerNames[serial]?.trim();
      if (name) existingNames[serial] = name;
    }
    return existingNames;
  };

  const handleRandomizeFactions = async () => {
    if (!isCommand || busyKey) return;
    if (!confirmRandomize) {
      audioFX.playWarningTick();
      setConfirmRandomize(true);
      return;
    }
    setConfirmRandomize(false);
    setBusyKey('sync');
    setFeedback(null);
    const res = await randomizeAndSyncFactionsToCloud({
      playerCount: draftPlayerCount,
      existingNames: buildExistingNamesMap(),
      nowMs: Date.now() + serverTimeOffsetRef.current,
    });
    setBusyKey(null);
    if (!res.ok) {
      audioFX.playError();
      setFeedback({ ok: false, message: res.error });
      return;
    }
    audioFX.playVictory();
    setFeedback({
      ok: true,
      message: `已隨機派發 ${res.count} 人陣營（🔵 藍隊 ${res.blueCount} 人 ／ 🔴 紅隊 ${res.redCount} 人）並同步至保密庫！`,
    });
    onToast?.(`已隨機派發 ${res.count} 人陣營（藍 ${res.blueCount}：紅 ${res.redCount}）`);
  };

  const handleResizePreservingFactions = async () => {
    if (!isCommand || busyKey) return;
    setConfirmRandomize(false);
    setBusyKey('resize');
    setFeedback(null);
    const res = await updatePlayerCountPreservingFactionsInCloud({
      playerCount: draftPlayerCount,
      existingFactions: factions,
      existingNames: buildExistingNamesMap(),
      nowMs: Date.now() + serverTimeOffsetRef.current,
    });
    setBusyKey(null);
    if (!res.ok) {
      audioFX.playError();
      setFeedback({ ok: false, message: res.error });
      return;
    }
    audioFX.playVictory();
    setFeedback({
      ok: true,
      message: `已調整人數為 ${res.playerCount} 人（保留既有陣營，補齊 ${res.addedCount} 人、清除 ${res.removedCount} 筆溢位）→ 藍 ${res.blueCount} ／ 紅 ${res.redCount}。`,
    });
    onToast?.(`已調整人數為 ${res.playerCount} 人`);
  };

  const handleCopyFactionRoster = async () => {
    const blues = baseRows.filter((r) => r.faction === 'blue').map((r) => r.cardSerial);
    const reds = baseRows.filter((r) => r.faction === 'red').map((r) => r.cardSerial);
    const neutrals = baseRows.filter((r) => r.faction === 'neutral').map((r) => r.cardSerial);
    const lines = baseRows.map(
      (r) =>
        `${r.cardSerial}號 ${r.playerName}：${
          r.faction === 'blue'
            ? '🔵藍'
            : r.faction === 'red'
            ? '🔴紅'
            : r.faction === 'neutral'
            ? '⚪中立（免指認）'
            : '未設'
        }`,
    );
    const text =
      `《聖誕極地山村》陣營對照名單（共 ${activePlayerCount} 人｜藍 ${blues.length}：紅 ${reds.length}${neutrals.length > 0 ? `：中立 ${neutrals.length}` : ''}）\n` +
      `🔵 藍隊 (${blues.length})：${blues.join(', ') || '無'}\n` +
      `🔴 紅隊 (${reds.length})：${reds.join(', ') || '無'}\n` +
      (neutrals.length > 0 ? `⚪ 中立免指認 (${neutrals.length})：${neutrals.join(', ')}\n` : '') +
      `\n` +
      lines.join('\n');
    try {
      await navigator.clipboard.writeText(text);
      onToast?.('已複製陣營對照名單！');
      setFeedback({ ok: true, message: '已複製陣營對照名單，可直接貼到群組或對照實體卡。' });
    } catch {
      setFeedback({ ok: true, message: text });
    }
    audioFX.playTick();
  };

  const handleSetPlayerFaction = async (cardSerial: string, nextFaction: GmStoredFaction) => {
    if (!isCommand || busyKey) return;
    if (nextFaction === 'neutral' && cardSerial !== robinCardSerial) {
      audioFX.playError();
      setFeedback({ ok: false, message: '僅限已指派的「紅毛羅賓」可設為中立（免被指認）。' });
      return;
    }
    setBusyKey(`fac:${cardSerial}`);
    const res = await savePlayerFactionInCloud(
      cardSerial,
      resolveName(cardSerial),
      nextFaction,
      Date.now() + serverTimeOffsetRef.current,
    );
    setBusyKey(null);
    if (!res.ok) {
      audioFX.playError();
      setFeedback({ ok: false, message: res.error });
      return;
    }
    audioFX.playTick();
    const label =
      nextFaction === 'red'
        ? '🔴 紅隊'
        : nextFaction === 'blue'
        ? '🔵 藍隊'
        : '⚪ 中立（免被指認）';
    onToast?.(`${formatPlayerLabel(cardSerial)} 已設為${label}`);
  };

  const handleToggleFaction = async (entry: GmFactionEntry) => {
    await handleSetPlayerFaction(
      entry.cardSerial,
      cycleNextGmFaction(entry.faction, entry.cardSerial === robinCardSerial),
    );
  };

  const handleResetOne = async (cardSerial: string) => {
    if (!isCommand || busyKey) return;
    setBusyKey(`reset:${cardSerial}`);
    const res = await resetPlayerSnitchInCloud(cardSerial);
    setBusyKey(null);
    if (!res.ok) {
      audioFX.playError();
      setFeedback({ ok: false, message: res.error });
      return;
    }
    audioFX.playTick();
    setFeedback({ ok: true, message: `已重設 ${formatPlayerLabel(cardSerial)} 的陣營指認機會（可重新提交）。` });
  };

  const handleClearAll = async () => {
    if (!isCommand || busyKey) return;
    if (!confirmClearAll) {
      audioFX.playWarningTick();
      setConfirmClearAll(true);
      return;
    }
    setConfirmClearAll(false);
    setBusyKey('clear');
    const res = await clearAllSnitchSubmissionsInCloud();
    setBusyKey(null);
    if (!res.ok) {
      audioFX.playError();
      setFeedback({ ok: false, message: res.error });
      return;
    }
    audioFX.playTick();
    setFeedback({ ok: true, message: '已清空全部陣營指認提交紀錄與坐監／曝光統計。' });
  };

  return (
    <div className="space-y-3 text-xs">
      {syncConfigured && !canViewOverview && (
        <div className="rounded-2xl bg-sky-950/75 border border-sky-400/45 px-3.5 py-3 flex items-center justify-between gap-2.5">
          <div className="text-sky-100 leading-relaxed min-w-0">
            <div className="font-extrabold flex items-center gap-1.5">
              <Cloud className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>須登入總控或關主帳號方可檢視玩家狀態總覽</span>
            </div>
            <div className="text-[11px] text-sky-200/85">
              登入後可監控 {activePlayerCount} 位玩家狀態、被指證次數與執行強制坐監。
            </div>
          </div>
          {onOpenCloudLogin && (
            <button
              type="button"
              onClick={onOpenCloudLogin}
              className="min-h-[40px] px-3 py-1.5 rounded-xl pv-btn-brass text-[11px] font-extrabold shrink-0"
            >
              登入
            </button>
          )}
        </div>
      )}

      {syncError && (
        <div
          role="alert"
          className="rounded-xl bg-crimson-950/85 border border-rose-400/55 px-3 py-2 text-rose-100 font-bold"
        >
          ⚠️ {syncError}
        </div>
      )}

      {feedback && (
        <div
          role={feedback.ok ? 'status' : 'alert'}
          className={`rounded-xl px-3.5 py-2.5 font-bold border ${
            feedback.ok
              ? 'bg-emerald-950/80 border-emerald-400/50 text-emerald-100'
              : 'bg-crimson-900/80 border-rose-400/55 text-rose-100'
          }`}
        >
          {feedback.ok ? '✅ ' : '❌ '}
          {feedback.message}
        </div>
      )}

      {/* 1. Compact KPI Summary (Zero Personal Scores) */}
      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="rounded-2xl pv-well border border-rose-400/50 p-2.5">
          <div className="text-[10.5px] font-bold text-rose-200">🔒 坐監中</div>
          <div className="font-mono tabular-nums text-xl font-extrabold text-white mt-0.5">
            {jailedCount}
          </div>
        </div>
        <div className="rounded-2xl pv-well border border-amber-400/45 p-2.5">
          <div className="text-[10.5px] font-bold text-amber-200">⚠️ 高危 (3–4)</div>
          <div className="font-mono tabular-nums text-xl font-extrabold text-amber-200 mt-0.5">
            {warningOnlyCount}
          </div>
        </div>
        <div className="rounded-2xl pv-well border border-gold-400/35 p-2.5">
          <div className="text-[10.5px] font-bold text-[#bfd7cd]">已陣營指認</div>
          <div className="font-mono tabular-nums text-xl font-extrabold text-gold-200 mt-0.5">
            {submissions.length}/{activePlayerCount}
          </div>
        </div>
      </div>

      {/* 1B. Collapsible Player Count & 1:2 Randomized Faction Setup (GM ONLY) */}
      {isCommand && (
        <section className="rounded-2xl pv-well border border-gold-400/40 p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="min-w-0 space-y-0.5">
              <div className="font-serif text-xs font-extrabold text-gold-200">
                🎲 人數與陣營派發（藍:紅 = 1:2）
              </div>
              <div className="text-[10.5px] font-mono text-[#b7cfc5]">
                全場 <strong className="text-white">{activePlayerCount}</strong> 人｜🔵 藍{' '}
                <strong className="text-sky-200">{currentVaultBlue}</strong> ／ 🔴 紅{' '}
                <strong className="text-rose-200">{currentVaultRed}</strong>
                {currentVaultNeutral > 0 && (
                  <>
                    {' '}／ ⚪ 中立 <strong className="text-zinc-200">{currentVaultNeutral}</strong>
                  </>
                )}
                {activeTarget.blueCount !== currentVaultBlue || activeTarget.redCount !== currentVaultRed
                  ? `（目標 1:2 → 藍 ${activeTarget.blueCount}：紅 ${activeTarget.redCount}）`
                  : '（符合 1:2）'}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                audioFX.playTick();
                setFactionSetupOpen((v) => !v);
              }}
              aria-expanded={factionSetupOpen}
              className="min-h-[34px] px-2.5 py-1 rounded-lg pv-btn-ghost border border-gold-400/40 text-[10.5px] font-extrabold text-gold-200 shrink-0"
            >
              {factionSetupOpen ? '收合 ▴' : '調整人數／隨機派發 ▾'}
            </button>
          </div>

          {(factionSetupOpen || factions.length === 0) && (
            <div className="space-y-2.5 pt-2 border-t border-white/10">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-[#cfe3da]">
                  總人數（{MIN_PLAYER_COUNT}–{MAX_PLAYER_COUNT} 人）：
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label="總人數減 1"
                    onClick={() => setDraftPlayerCount((n) => clampPlayerCount(n - 1))}
                    className="w-8 h-8 rounded-lg pv-btn-ghost font-mono text-sm font-extrabold flex items-center justify-center"
                  >
                    −
                  </button>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={MIN_PLAYER_COUNT}
                    max={MAX_PLAYER_COUNT}
                    aria-label="調整全場總人數"
                    value={draftPlayerCount}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (Number.isFinite(val)) setDraftPlayerCount(val);
                    }}
                    onBlur={() => setDraftPlayerCount((n) => clampPlayerCount(n))}
                    className="w-14 h-8 rounded-lg bg-pine-950/95 border border-gold-500/40 text-center font-mono tabular-nums text-sm font-extrabold text-gold-200 focus:outline-none focus:border-gold-300"
                  />
                  <button
                    type="button"
                    aria-label="總人數加 1"
                    onClick={() => setDraftPlayerCount((n) => clampPlayerCount(n + 1))}
                    className="w-8 h-8 rounded-lg pv-btn-brass font-mono text-sm font-extrabold flex items-center justify-center"
                  >
                    +
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {[30, 36, 40, 45, 50].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      audioFX.playTick();
                      setDraftPlayerCount(preset);
                    }}
                    className={`px-2.5 py-1 rounded-full font-mono text-[10.5px] font-extrabold border ${
                      clampPlayerCount(draftPlayerCount) === preset
                        ? 'bg-gold-400 text-pine-950 border-gold-200'
                        : 'bg-black/25 text-[#bfd7cd] border-white/15'
                    }`}
                  >
                    {preset} 人
                  </button>
                ))}
              </div>

              <div className="rounded-lg bg-black/30 border border-gold-500/25 px-3 py-2 text-[11px] font-mono text-[#dceae3]">
                目標比例（藍:紅 = 1:2）：共{' '}
                <strong className="text-gold-200">{draftTarget.totalPlayers}</strong> 人 → 🔵 藍隊{' '}
                <strong className="text-sky-200">{draftTarget.blueCount}</strong> 人 ／ 🔴 紅隊{' '}
                <strong className="text-rose-200">{draftTarget.redCount}</strong> 人
              </div>

              <button
                type="button"
                disabled={busyKey !== null}
                onClick={() => void handleRandomizeFactions()}
                className={`w-full min-h-[42px] rounded-xl font-extrabold text-xs border flex items-center justify-center gap-1.5 disabled:opacity-50 ${
                  confirmRandomize
                    ? 'bg-amber-400 border-amber-200 text-pine-950'
                    : 'pv-btn-brass'
                }`}
              >
                <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  {busyKey === 'sync'
                    ? '派發同步中…'
                    : confirmRandomize
                    ? `⚠️ 再點確認重新洗牌 ${draftTarget.totalPlayers} 人（覆寫現有陣營）`
                    : `🎲 隨機派發 ${draftTarget.totalPlayers} 人陣營（藍 ${draftTarget.blueCount}：紅 ${draftTarget.redCount}）`}
                </span>
              </button>

              <div className="flex flex-wrap gap-2">
                {clampPlayerCount(draftPlayerCount) !== activePlayerCount && (
                  <button
                    type="button"
                    disabled={busyKey !== null}
                    onClick={() => void handleResizePreservingFactions()}
                    className="flex-1 min-h-[38px] px-3 rounded-xl pv-btn-ghost border border-emerald-400/45 text-emerald-200 text-[11px] font-extrabold disabled:opacity-50"
                  >
                    {busyKey === 'resize'
                      ? '調整中…'
                      : `套用人數 ${draftTarget.totalPlayers} 人（保留既有陣營）`}
                  </button>
                )}
                {baseRows.some((r) => r.faction) && (
                  <button
                    type="button"
                    onClick={() => void handleCopyFactionRoster()}
                    className="flex-1 min-h-[38px] px-3 rounded-xl pv-btn-ghost border border-gold-400/35 text-gold-200 text-[11px] font-extrabold"
                  >
                    📋 複製陣營名單（對照實體卡）
                  </button>
                )}
              </div>
              <p className="text-[10px] text-[#9ebbb0] leading-snug">
                提示：發放實體卡後，直接點擊下方每位玩家的「紅隊／藍隊」標籤即可單筆修改陣營。
              </p>
            </div>
          )}
        </section>
      )}

      {/* 2. Unified Snitch & Player Status Table */}
      <section className="rounded-2xl pv-gold-card p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="min-w-0">
            <h3 className="font-serif text-sm font-extrabold text-gold-200 flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
              <span>陣營指認與玩家狀態總覽</span>
            </h3>
            <p className="text-[10.5px] text-[#9ebbb0] mt-0.5">
              {isCommand
                ? '點擊紅／藍標籤可直接切換玩家陣營；僅「紅毛羅賓」可設為中立（非紅非藍、免被指認）'
                : '即時查看玩家綁定、被指證次數與坐監狀態，並可執行強制坐監（陣營與放監僅限總控／獄卒）'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setTableSort((s) => (s === 'exposed_desc' ? 'card_asc' : 'exposed_desc'))}
            className="min-h-[34px] px-2.5 py-1 rounded-lg pv-well border border-gold-400/35 text-[10.5px] font-bold text-gold-200 shrink-0"
          >
            排序：{tableSort === 'exposed_desc' ? '被指證高→低' : `編號 1→${activePlayerCount}`}
          </button>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {(
            [
              { id: 'all', label: `全部 (${activePlayerCount})` },
              { id: 'jailed', label: `坐監中 (${jailedCount})` },
              { id: 'high_risk', label: `高危被指認 ≥ 3 次 (${highRiskCount})` },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => {
                audioFX.playTick();
                setTableFilter(f.id);
              }}
              className={`min-h-[34px] px-2.5 py-1 rounded-full text-[10.5px] font-extrabold border transition-colors ${
                tableFilter === f.id
                  ? 'bg-gold-400 text-pine-950 border-gold-200'
                  : 'pv-well text-[#bfd7cd] border-white/15 hover:text-white'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {isCommand && pendingTimerCount > 0 && (
          <button
            type="button"
            disabled={Boolean(busyKey)}
            onClick={() => void handleBatchStartTimers()}
            className={`w-full min-h-[44px] px-3 rounded-xl font-extrabold text-xs border flex items-center justify-center gap-1.5 shadow transition-all active:scale-[0.98] disabled:opacity-50 ${
              confirmBatchStart
                ? 'bg-amber-300 border-white text-pine-950'
                : 'bg-amber-400 hover:bg-amber-300 border-amber-100 text-pine-950'
            }`}
          >
            <Play className="w-4 h-4 shrink-0 fill-current" aria-hidden="true" />
            <span>
              {busyKey === 'batchStart'
                ? '正在啟動全部倒數…'
                : confirmBatchStart
                ? `⚠️ 再點一次確認：同時啟動 ${pendingTimerCount} 位囚犯倒數`
                : `▶ 一鍵為全部待計時囚犯啟動倒數（${pendingTimerCount} 人）`}
            </span>
          </button>
        )}

        <div className="space-y-1.5 max-h-[420px] overflow-y-auto pr-0.5">
          {filteredRows.length === 0 ? (
            <div className="py-5 text-center text-[#9ebbb0]">目前無符合條件的玩家</div>
          ) : (
            filteredRows.map((row) => {
              const badgeClass = row.isJailed
                ? 'bg-rose-700/90 border-rose-300 text-white'
                : row.exposedCount >= 3
                ? 'bg-amber-900/80 border-amber-400/65 text-amber-200'
                : row.exposedCount > 0
                ? 'bg-sky-950/80 border-sky-400/45 text-sky-200'
                : 'bg-black/25 border-white/10 text-[#89a599]';
              const isConfirmingJail = confirmForceJailCard === row.cardSerial;
              const isConfirmingRelease = confirmReleaseCard === row.cardSerial;
              const isConfirmingUnbind = confirmUnbindCard === row.cardSerial;
              const isRowBusy =
                busyKey === 'batchStart' ||
                busyKey === `jail:${row.cardSerial}` ||
                busyKey === `release:${row.cardSerial}` ||
                busyKey === `time:${row.cardSerial}` ||
                busyKey === `unbind:${row.cardSerial}`;
              const remMs =
                row.jailDisplayEndAtMs !== undefined
                  ? Math.max(0, row.jailDisplayEndAtMs - serverNowMs)
                  : 0;
              const isTimeUp = row.jailDisplayEndAtMs !== undefined && remMs <= 0;
              const missingBail =
                row.exposure?.bailPaidCoins !== undefined
                  ? Math.max(0, JAIL_BAIL_REQUIRED_COINS - row.exposure.bailPaidCoins)
                  : null;
              return (
                <div
                  key={row.cardSerial}
                  className={`rounded-xl border px-3 py-2.5 flex flex-col gap-2 ${
                    row.isJailed
                      ? 'bg-crimson-950/60 border-rose-400/55'
                      : row.exposedCount >= 3
                      ? 'bg-amber-950/35 border-amber-400/40'
                      : 'bg-black/25 border-white/10'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-mono font-extrabold text-gold-200">
                          {formatPlayerLabel(row.cardSerial)}
                        </span>
                        <span
                          className={`font-bold truncate max-w-[120px] ${
                            row.isBound ? 'text-white' : 'text-[#9ebbb0]'
                          }`}
                        >
                          {row.playerName}
                        </span>
                        {row.isBound && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-950/90 border border-emerald-400/45 text-[9.5px] font-bold text-emerald-200">
                            已綁定
                          </span>
                        )}
                        {isCommand && row.cardSerial === robinCardSerial && (
                          <span className="px-1.5 py-0.5 rounded bg-rose-950/90 border border-rose-400/60 text-[9.5px] font-extrabold text-rose-200">
                            🐦 羅賓
                          </span>
                        )}
                        {isCommand && (
                          <button
                            type="button"
                            disabled={busyKey === `fac:${row.cardSerial}`}
                            onClick={() =>
                              void handleSetPlayerFaction(
                                row.cardSerial,
                                cycleNextGmFaction(row.faction, row.cardSerial === robinCardSerial),
                              )
                            }
                            title={
                              row.cardSerial === robinCardSerial
                                ? '紅毛羅賓：點擊循環切換 紅隊 → 藍隊 → 中立（免被指認）'
                                : '點擊切換紅／藍陣營（配合實體卡）'
                            }
                            className={`px-2 py-0.5 rounded border text-[10px] font-extrabold transition-colors active:scale-95 disabled:opacity-50 ${
                              row.faction === 'red'
                                ? 'bg-crimson-800/90 border-rose-400/60 text-rose-100'
                                : row.faction === 'blue'
                                ? 'bg-sky-900/90 border-sky-400/60 text-sky-100'
                                : row.faction === 'neutral'
                                ? 'bg-zinc-800/90 border-zinc-400/70 text-zinc-100'
                                : 'bg-black/40 border-white/20 text-[#9ebbb0]'
                            }`}
                          >
                            {row.faction === 'red'
                              ? '🔴 紅隊 ⇄'
                              : row.faction === 'blue'
                              ? '🔵 藍隊 ⇄'
                              : row.faction === 'neutral'
                              ? '⚪ 中立（免指認） ⇄'
                              : '未設（點擊設定）'}
                          </button>
                        )}
                      </div>
                      <div className="flex items-center gap-2 text-[10px] font-mono text-[#a6c2b6] flex-wrap">
                        {isCommand && <span>線索 {row.cluesCount} 條</span>}
                        <span
                          className={
                            row.snitchStatus === 'used' ? 'text-emerald-300 font-bold' : 'text-[#89a599]'
                          }
                        >
                          {row.snitchStatus === 'used' ? '已陣營指認' : '未陣營指認'}
                        </span>
                        {row.isJailed && row.jailedAtMs ? (
                          <span className="text-rose-200">
                            入獄 {formatClockHMS(row.jailedAtMs).slice(0, 5)}
                          </span>
                        ) : row.releasedAtMs ? (
                          <span className="text-emerald-200">
                            曾釋放 {formatClockHMS(row.releasedAtMs).slice(0, 5)}
                          </span>
                        ) : null}
                        {isCommand && row.isBound && (
                          <button
                            type="button"
                            disabled={isRowBusy}
                            onClick={() => void handleUnbindPlayer(row.cardSerial)}
                            className={`px-2 py-0.5 rounded border text-[9.5px] font-extrabold whitespace-nowrap transition-colors active:scale-95 disabled:opacity-50 ${
                              isConfirmingUnbind
                                ? 'bg-amber-400 border-amber-200 text-pine-950'
                                : 'pv-well border-rose-400/45 text-rose-200 hover:bg-rose-950/60'
                            }`}
                          >
                            {busyKey === `unbind:${row.cardSerial}`
                              ? '解綁中…'
                              : isConfirmingUnbind
                              ? '再點確認解綁'
                              : '解除綁定'}
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-1.5 shrink-0">
                      <span className={`px-2 py-0.5 rounded-lg border font-mono text-[11px] font-extrabold ${badgeClass}`}>
                        {row.exposedCount}/{JAIL_THRESHOLD}
                      </span>
                      {row.isJailed ? (
                        isCommand ? (
                          <button
                            type="button"
                            disabled={isRowBusy}
                            onClick={() => void handleReleasePlayer(row.cardSerial)}
                            className={`min-h-[34px] px-2.5 py-1 rounded-lg text-[10.5px] font-extrabold border whitespace-nowrap inline-flex items-center gap-1 transition-all active:scale-95 disabled:opacity-50 ${
                              isConfirmingRelease
                                ? 'bg-amber-400 border-amber-200 text-pine-950 shadow'
                                : 'bg-emerald-700 hover:bg-emerald-600 border-emerald-300/80 text-white'
                            }`}
                          >
                            <Unlock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>
                              {busyKey === `release:${row.cardSerial}`
                                ? '釋放中…'
                                : isConfirmingRelease
                                ? '再點確認釋放'
                                : '解除坐監'}
                            </span>
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-950/90 border border-rose-400/55 text-[10px] font-extrabold text-rose-200 whitespace-nowrap">
                            <Lock className="w-3 h-3 shrink-0" aria-hidden="true" />
                            <span>坐監中</span>
                          </span>
                        )
                      ) : (
                        canForceJail && (
                          <button
                            type="button"
                            disabled={isRowBusy}
                            onClick={() => void handleForceJailPlayer(row.cardSerial)}
                            className={`min-h-[34px] px-2.5 py-1 rounded-lg text-[10.5px] font-extrabold border whitespace-nowrap ${
                              isConfirmingJail
                                ? 'bg-amber-400 border-amber-200 text-pine-950'
                                : 'bg-crimson-800/90 border-rose-400/60 text-rose-100'
                            }`}
                          >
                            {isConfirmingJail ? '再點確認收押' : '強制坐監'}
                          </button>
                        )
                      )}
                    </div>
                  </div>

                  {row.isJailed && canViewOverview && row.exposure && (() => {
                    const isPendingTimer = row.isPendingTimer;
                    const isManualOnly = row.isManualReleaseOnly;
                    const penaltyMinutes = Math.max(0, row.exposure.jailPenaltyMinutes ?? 0);
                    const plannedMinutes = JAIL_BASE_MINUTES + penaltyMinutes;
                    return (
                    <div className="rounded-xl bg-black/35 border border-rose-400/35 p-2.5 space-y-2 text-[11px]">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span
                          className={`inline-flex items-center gap-1 font-mono tabular-nums font-extrabold ${
                            isTimeUp && !isManualOnly ? 'text-emerald-200' : 'text-amber-200'
                          }`}
                        >
                          <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>
                            {isPendingTimer
                              ? '⏳ 等待啟動倒數'
                              : isManualOnly && isTimeUp
                              ? isCommand
                                ? '⏰ 倒數已滿（請手動按解除坐監）'
                                : '⏰ 倒數已滿（待獄卒／總控放監）'
                              : isManualOnly
                              ? `剩餘 ${formatJailRemainingMMSS(remMs)}（需手動解鎖）`
                              : isTimeUp
                              ? '刑期已滿（已自動放監）'
                              : `剩餘 ${formatJailRemainingMMSS(remMs)}`}
                          </span>
                        </span>
                        <div className="flex items-center gap-1.5 flex-wrap justify-end">
                          {isManualOnly && (
                            <span
                              className={`px-1.5 py-0.5 rounded border text-[9.5px] font-extrabold ${
                                isTimeUp
                                  ? 'bg-amber-500 border-amber-200 text-pine-950'
                                  : 'bg-rose-800/90 border-amber-300/65 text-amber-100'
                              }`}
                            >
                              {isTimeUp ? '⏰ 待放監' : '🔒 需手動解鎖'}
                            </span>
                          )}
                          <span className="font-mono text-[10px] text-rose-100/85">
                            {isPendingTimer
                              ? `預計刑期 ${plannedMinutes} 分鐘${penaltyMinutes > 0 ? `（含加罰+${penaltyMinutes}分）` : ''}`
                              : `預計 ${formatClockHMS(row.jailDisplayEndAtMs)}${penaltyMinutes > 0 ? `（加罰+${penaltyMinutes}分）` : ''}`}
                          </span>
                        </div>
                      </div>

                      {isCommand && isPendingTimer && (
                        <button
                          type="button"
                          disabled={isRowBusy}
                          onClick={() =>
                            void handleUpdateJailTime(row.cardSerial, { type: 'startTimer' })
                          }
                          className="w-full min-h-[40px] rounded-xl bg-amber-400 hover:bg-amber-300 border border-amber-100 text-pine-950 font-extrabold text-xs flex items-center justify-center gap-1.5 shadow active:scale-[0.98] disabled:opacity-45"
                        >
                          <Play className="w-3.5 h-3.5 shrink-0 fill-current" aria-hidden="true" />
                          <span>{isRowBusy ? '啟動中…' : `▶ 開始倒數（${plannedMinutes} 分鐘）`}</span>
                        </button>
                      )}

                      {isCommand && (
                        <>
                          <div className="space-y-1">
                            <div className="text-[10px] font-bold text-[#d5e3dc]">
                              結算 ${JAIL_BAIL_REQUIRED_COINS} 薑餅幣（基本 {JAIL_BASE_MINUTES} 分・每欠 $1 加罰 1 分）
                              {row.exposure.bailPaidCoins !== undefined && (
                                <span className="ml-1 font-mono text-gold-200">
                                  ｜已付 ${row.exposure.bailPaidCoins}
                                  {missingBail && missingBail > 0 ? `（欠$${missingBail}）` : '（已清）'}
                                </span>
                              )}
                            </div>
                            <div className="grid grid-cols-6 gap-1">
                              {BAIL_COIN_OPTIONS.map((coins) => {
                                const active = row.exposure?.bailPaidCoins === coins;
                                const penalty = JAIL_BAIL_REQUIRED_COINS - coins;
                                return (
                                  <button
                                    key={coins}
                                    type="button"
                                    disabled={isRowBusy}
                                    onClick={() =>
                                      void handleUpdateJailTime(row.cardSerial, {
                                        type: 'setBail',
                                        paidCoins: coins,
                                      })
                                    }
                                    className={`min-h-[34px] px-1 rounded-lg border font-mono text-[10px] font-extrabold leading-tight flex flex-col items-center justify-center active:scale-95 disabled:opacity-45 ${
                                      active
                                        ? 'bg-gold-400 text-pine-950 border-gold-200'
                                        : 'bg-pine-950/75 text-gold-100 border-gold-500/35 hover:border-gold-300/70'
                                    }`}
                                  >
                                    <span>${coins}</span>
                                    <span className={`text-[8.5px] ${active ? 'text-pine-900' : 'text-amber-300/90'}`}>
                                      {penalty === 0 ? '10分' : `+${penalty}分`}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <span className="text-[10px] font-bold text-[#c7dbd2] shrink-0">加時調整：</span>
                            {([1, 5, -1] as const).map((delta) => (
                              <button
                                key={delta}
                                type="button"
                                disabled={isRowBusy || (isPendingTimer && delta < 0 && penaltyMinutes <= 0)}
                                onClick={() =>
                                  void handleUpdateJailTime(row.cardSerial, {
                                    type: 'addMinutes',
                                    deltaMinutes: delta,
                                  })
                                }
                                className="flex-1 min-h-[32px] rounded-lg pv-well border border-white/20 hover:border-gold-400/55 font-mono text-[10.5px] font-extrabold text-white active:scale-95 disabled:opacity-45"
                              >
                                {delta > 0 ? `+${delta} 分` : `${delta} 分`}
                              </button>
                            ))}
                          </div>
                        </>
                      )}
                    </div>
                    );
                  })()}
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* 3. Collapsible Snitch Submission Audit Log (流水帳 — Command GM ONLY) */}
      {isCommand && (
      <section className="rounded-2xl pv-well border border-gold-500/25 p-3.5 space-y-2.5">
        <button
          type="button"
          onClick={() => {
            audioFX.playTick();
            setLogsExpanded((v) => !v);
          }}
          className="w-full flex items-center justify-between gap-2 text-left"
        >
          <span className="font-serif text-sm font-extrabold text-gold-200">
            📜 陣營指認紀錄流水帳（{attempts.length}）
          </span>
          <span className="inline-flex items-center gap-1 text-[10.5px] font-mono text-[#9ebbb0]">
            <span>{logsExpanded ? '收合' : '展開'}</span>
            {logsExpanded ? (
              <ChevronUp className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
            )}
          </span>
        </button>

        {logsExpanded && (
          attempts.length === 0 ? (
            <div className="rounded-xl bg-black/25 border border-white/10 p-4 text-center text-[#9ebbb0]">
              尚無玩家送出陣營指認紀錄
            </div>
          ) : (
            <div className="space-y-2 max-h-[360px] overflow-y-auto pr-0.5">
              {attempts.map((att) => {
                const evaluated = att.picks.map((p) => {
                  const actual = factionMap.get(p.targetCard)?.faction;
                  const matched = actual ? actual === p.guessedFaction : null;
                  return { ...p, actual, matched };
                });
                const hits = evaluated.filter((e) => e.matched === true).length;
                return (
                  <div
                    key={att.cardSerial}
                    className="rounded-xl bg-black/30 border border-white/10 p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="min-w-0">
                        <span className="font-mono font-extrabold text-gold-200 mr-1">
                          {formatPlayerLabel(att.cardSerial)}
                        </span>
                        <span className="font-bold text-white">{resolveName(att.cardSerial)}</span>
                        <span className="ml-2 font-mono text-[10px] text-[#9ebbb0]">
                          {formatClockHMS(att.submittedAtMs)}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded-full bg-gold-500/15 border border-gold-400/40 font-mono text-[10.5px] font-extrabold text-gold-200">
                          命中 {hits}/{evaluated.length}
                        </span>
                        {isCommand && (
                          <button
                            type="button"
                            disabled={busyKey === `reset:${att.cardSerial}`}
                            onClick={() => void handleResetOne(att.cardSerial)}
                            title="重設此玩家的陣營指認機會"
                            className="p-1.5 rounded-lg pv-well border border-white/15 text-[#cfe3da] hover:border-amber-400/55"
                          >
                            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-1.5">
                      {evaluated.map((item, idx) => (
                        <div
                          key={idx}
                          className={`rounded-lg px-2.5 py-1.5 border flex items-center justify-between gap-2 text-[11px] ${
                            item.matched === true
                              ? 'bg-emerald-950/55 border-emerald-400/40 text-emerald-100'
                              : item.matched === false
                              ? 'bg-black/30 border-white/10 text-[#b7cbc2]'
                              : 'bg-amber-950/40 border-amber-400/35 text-amber-100'
                          }`}
                        >
                          <span className="truncate">
                            {formatPlayerLabel(item.targetCard)}・{resolveName(item.targetCard)} · 猜
                            <span className="font-bold mx-0.5">
                              {item.guessedFaction === 'red' ? '紅隊' : '藍隊'}
                            </span>
                          </span>
                          <span className="font-extrabold shrink-0">
                            {item.actual === 'neutral'
                              ? '⚪ 中立免指認'
                              : item.matched === true
                              ? '✅ 命中'
                              : item.matched === false
                              ? '❌ 未中'
                              : '⚠️ 未設陣營'}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )
        )}
      </section>
      )}

      {/* 4. Optional Maintenance Section (Hidden when embedded in Tab 1 overview) */}
      {!hideMaintenanceSection && (
        <section className="rounded-2xl pv-well border border-gold-500/30 p-3.5 space-y-3">
          <button
            type="button"
            onClick={() => setSettingsExpanded((v) => !v)}
            className="w-full flex items-center justify-between gap-2 text-left"
          >
            <span className="font-serif text-sm font-extrabold text-gold-200">
              ⚙️ 參數設定與 {activePlayerCount} 位陣營保密庫（{liveStatus}）
            </span>
            {settingsExpanded ? (
              <ChevronUp className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
            )}
          </button>

          {settingsExpanded && (
            <div className="space-y-3 pt-1">
              <div className="rounded-xl bg-pine-950/70 border border-gold-400/25 px-3 py-2.5 flex items-center justify-between gap-2 text-[11px]">
                <span className="font-bold text-[#cfe3da]">
                  每次陣營指認人數：固定 {DEFAULT_SNITCH_TARGET_COUNT} 位（累計滿 {JAIL_THRESHOLD} 次成功指證觸發坐監）
                </span>
                <span className="px-2 py-0.5 rounded-full bg-gold-500/15 border border-gold-400/40 font-mono font-extrabold text-gold-200 shrink-0">
                  固定 {DEFAULT_SNITCH_TARGET_COUNT} 位
                </span>
              </div>

              {isCommand && (
                <button
                  type="button"
                  disabled={busyKey === 'sync'}
                  onClick={() => void handleRandomizeFactions()}
                  className={`w-full min-h-[44px] rounded-xl font-extrabold text-xs border flex items-center justify-center gap-1.5 disabled:opacity-50 ${
                    confirmRandomize ? 'bg-amber-400 border-amber-200 text-pine-950' : 'pv-btn-brass'
                  }`}
                >
                  <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>
                    {busyKey === 'sync'
                      ? '派發同步中…'
                      : confirmRandomize
                      ? `⚠️ 再點確認洗牌 ${draftTarget.totalPlayers} 人陣營`
                      : `🎲 隨機派發 ${draftTarget.totalPlayers} 人陣營（藍 ${draftTarget.blueCount}：紅 ${draftTarget.redCount}）`}
                  </span>
                </button>
              )}

              {factions.length > 0 && (
                <div className="grid grid-cols-2 gap-1.5 max-h-[260px] overflow-y-auto pr-0.5">
                  {factions.map((f) => (
                    <button
                      key={f.cardSerial}
                      type="button"
                      disabled={!isCommand || busyKey === `fac:${f.cardSerial}`}
                      onClick={() => void handleToggleFaction(f)}
                      className={`rounded-xl px-2.5 py-2 border flex items-center justify-between gap-1 text-left ${
                        f.faction === 'red'
                          ? 'bg-crimson-950/60 border-rose-400/40 text-rose-100'
                          : f.faction === 'blue'
                          ? 'bg-sky-950/60 border-sky-400/40 text-sky-100'
                          : 'bg-zinc-900/75 border-zinc-400/50 text-zinc-100'
                      }`}
                    >
                      <span className="truncate font-bold text-[11px]">
                        <span className="font-mono mr-1">{f.cardSerial}</span>
                        {resolveName(f.cardSerial)}
                      </span>
                      <span className="font-extrabold text-[10px] shrink-0">
                        {f.faction === 'red' ? '🔴紅' : f.faction === 'blue' ? '🔵藍' : '⚪中立'}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {isCommand && (
                <button
                  type="button"
                  disabled={busyKey === 'clear'}
                  onClick={() => void handleClearAll()}
                  className={`w-full min-h-[44px] rounded-xl font-extrabold text-xs border flex items-center justify-center gap-1.5 ${
                    confirmClearAll
                      ? 'bg-crimson-700 border-amber-300 text-white'
                      : 'bg-crimson-950/75 border-rose-400/45 text-rose-200'
                  }`}
                >
                  {confirmClearAll ? (
                    <>
                      <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>再點一次確認清空全部陣營指認與坐監紀錄</span>
                    </>
                  ) : (
                    <>
                      <Trash2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>清空全部陣營指認與坐監紀錄</span>
                    </>
                  )}
                </button>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
