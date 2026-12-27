import React, { useEffect, useMemo, useRef, useState } from 'react';
// @ts-expect-error qrcode has no bundled TypeScript declaration file
import QRCode from 'qrcode';
import { STAFF_ROLES, TIMELINE_STEPS, type StaffRoleId, type TimelineStep } from '../data/handbook';
import { useSiteCopy } from '../context/SiteCopyContext';
import {
  MAX_PLAYER_COUNT,
  MIN_PLAYER_COUNT,
  OFFICIAL_PLAYER_COUNT,
  clampPlayerCount,
  computeDynamicFactionCounts,
} from '../lib/playerConfig';
import {
  resolveCheckpoints,
  resolveOmenCards,
  resolvePhysicalPuzzle,
  resolveTimelineSteps,
  resolveWebPuzzleMeta,
} from '../lib/siteCopy';
import { verifyGmPin } from '../lib/prng';
import { buildTwistUnlockUrl } from '../lib/staffSecrets';
import {
  computeRemainingSec,
  createInitialClockState,
  getStepDurationSec,
  loadLiveClock,
  type LiveClockState,
} from '../lib/gameClock';
import { getFirebaseConfig, isLiveSyncConfigured } from '../lib/firebaseConfig';
import {
  canStaffControlLiveSync,
  clearAllDuskAuctionsInCloud,
  clearAllPlayerScoresInCloud,
  getStaffCloudRole,
  isStaffSignOutInProgress,
  publishCloudLiveState,
  signInStaffCloud,
  signOutStaffCloud,
  subscribeStaffCloudAuth,
  type LiveAuthUser,
  type LiveConnectionStatus,
} from '../lib/liveSync';
import {
  DEFAULT_PLOT_CONFIG,
  type GmPlotMission,
  type PlayerPlotRecord,
  type PlotConfig,
} from '../lib/personalPlot';
import {
  clearAllPlotUnlocksInCloud,
  subscribeGmPersonalPlot,
} from '../lib/personalPlotGm';
import { clearAllPrizeRedemptionsInCloud } from '../lib/prizeRedemptionGm';
import { clearAllRiddleClaimsInCloud } from '../lib/secretRiddles';
import { clearAllGameLedgerInCloud } from '../lib/gmEventLedger';
import { clearAllSecretScriptClaimsInCloud } from '../lib/secretScriptsGm';
import { resetCloudAreaControl } from '../lib/areaControlSync';
import { clearAllAnnouncementsInCloud } from '../lib/announcements';
import {
  LAST_RESET_EPOCH_KEY,
  clearAllLocalPlayerCaches,
  clearAllPlayerBindingsInCloud,
} from '../lib/playerIdentity';
import { resetAllItemUsageInCloud } from '../lib/itemSystemGm';
import { clearAllCoalGrantsInCloud } from '../lib/coalCardSystem';
import { clearAllPuzzleExtensionsInCloud } from '../lib/puzzleExtensions';
import { clearAllStaffCluePassesInCloud } from '../lib/staffCluePass';
import {
  DEFAULT_BASE_SYSTEM_CONFIG,
  createEmptyCooldownsByBase,
  resetBaseSystemInCloud,
  settleCoinBetLog,
  subscribeBaseSystemForGm,
  subscribeBaseSystemForStaff,
  type BaseSystemConfig,
  type CoinBetLogRecord,
  type CooldownsByBase,
  type EffectiveFaction,
  type PlayerFactionOverride,
  type PlayerJailStatus,
} from '../lib/baseSystem';
import { subscribeSnitchConfig } from '../lib/snitchSystem';
import {
  clearAllSnitchSubmissionsInCloud,
  randomizeAndSyncFactionsToCloud,
  savePlayerFactionInCloud,
  subscribeGmSnitchOverview,
  updatePlayerCountPreservingFactionsInCloud,
  type GmFactionEntry,
} from '../lib/snitchSystemGm';
import { setGmRobinCardInCloud, subscribeGmRobinCard } from '../lib/robinCapture';
import { clearPuzzleSession, formatMMSS } from '../lib/storage';
import { audioFX } from '../lib/audio';
import { OMEN_CARDS } from '../data/lore';
import { PUZZLE_REGISTRY } from '../puzzles/registry';
import { FORMAL_MISSION_COUNT, PHYSICAL_PUZZLES } from '../data/physicalPuzzles';
import { SeededAnswerPreview } from '../components/GmPinModal';
import { ChristmasGarlandDivider } from '../components/ChristmasAtmosphere';
import { AreaControlPanel } from '../components/gm/AreaControlPanel';
import { TeamCoinBetPanel } from '../components/gm/TeamCoinBetPanel';
import { ZaWarudoExtendPanel } from '../components/gm/ZaWarudoExtendPanel';
import { DuskAuctionPanel } from '../components/gm/DuskAuctionPanel';
import { GmSnitchPanel, cycleNextGmFaction } from '../components/gm/GmSnitchPanel';
import { FrontlineJailPanel } from '../components/gm/FrontlineJailPanel';
import { StaffItemQuickCheckCard } from '../components/gm/StaffItemQuickCheckCard';
import { GmBroadcastPanel } from '../components/gm/GmBroadcastPanel';
import { GmItemManagerPanel } from '../components/gm/GmItemManagerPanel';
import { GmRiddlePanel } from '../components/gm/GmRiddlePanel';
import { GmWorkspacePanel } from '../components/gm/GmWorkspacePanel';
import { GmCluesPanel } from '../components/gm/GmCluesPanel';
import { GmPrizeRedeemPanel } from '../components/gm/GmPrizeRedeemPanel';
import { GmSchedulePanel } from '../components/gm/GmSchedulePanel';
import { GmDevModePanel } from '../components/gm/GmDevModePanel';
import { StaffHandbookPanel } from '../components/gm/StaffHandbookPanel';
import { QrOverviewPanel } from '../components/gm/QrOverviewPanel';
import { CoalCardGrantPanel } from '../components/gm/CoalCardGrantPanel';
import {
  StaffUniversalScannerModal,
  type UniversalStaffScanResult,
} from '../components/gm/StaffUniversalScannerModal';
import type { CheckpointId } from '../lib/areaControlSync';
import { getOfficialVillagerSerialsByFaction } from '../data/cards';
import {
  LOCAL_SCHEDULE_FALLBACK_KEY,
  clearGameScheduleInCloud,
  type GameScheduleState,
} from '../lib/gameSchedule';
import { ensureInitialWorkspaceFileInCloud } from '../lib/secretWorkspaces';
import { BottomSheetModal } from '../components/ui/BottomSheetModal';
import {
  clearGmSession,
  isGmSessionUnlocked,
  markGmSessionUnlocked,
} from '../lib/roleSession';
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  Camera,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Cloud,
  Coins,
  Copy,
  ExternalLink,
  Flame,
  KeyRound,
  Lock,
  LogOut,
  MapPin,
  Megaphone,
  Pause,
  Pencil,
  Play,
  QrCode,
  RotateCcw,
  Settings,
  ShieldAlert,
  ShieldCheck,
  SkipBack,
  SkipForward,
  Sparkles,
  Trash2,
  Upload,
  Wrench,
  X,
} from 'lucide-react';

const GM_LOGIN_CD_UNTIL_KEY = 'polar_gm_login_cd_until_v1';
const GM_DRAWN_OMEN_KEY = 'polar_gm_drawn_omen_v1';
const GM_ACTIVE_TAB_KEY = 'polar_gm_active_tab_v1';
const STAFF_ROLE_STORAGE_KEY = 'polar_staff_selected_role_v1';
const STAFF_STATION_STORAGE_KEY = 'polar_staff_station_id_v1';
const OFFLINE_CONSOLE_ROLE_KEY = 'polar_offline_console_role_v1';
const GM_LOGIN_MAX_ATTEMPTS = 3;
const GM_LOGIN_LOCKOUT_MS = 5000;
const ANSWER_VEIL_AUTO_HIDE_SEC = 25;

const GM_BACKUP_KEYS = [
  'polar_village_live_clock_v1',
  'polar_village_twist_unlocked',
  'polar_gm_dusk_auctions_v2',
  'polar_gm_dusk_active_night_v1',
  'polar_gm_checkpoints_v1',
  'polar_gm_area_log_v1',
  'polar_gm_total_stickers_v1',
  'polar_gm_drawn_omen_v1',
  'polar_gm_area_mode_v1',
  'polar_gm_area_decree_v1',
  'polar_gm_area_decree_target_v1',
] as const;

type MainTab = 'overview' | 'rescue' | 'broadcast';
type GearTab = 'items' | 'content' | 'schedule' | 'maintenance' | 'dev';
type GearContentSub = 'riddles' | 'workspace' | 'clues' | 'redeem';
type ConsoleRole = 'gm' | 'staff' | 'jailer';
type DirectPuzzleKind = 'all' | 'web' | 'physical';
type FrontlineSectionId = 'jail' | 'coinBet' | 'itemCheck' | 'dusk' | 'answers' | 'zaWarudo' | 'areaControl' | 'qrOverview' | 'coalGrant' | 'snitchOverview' | null;
type GmModalId = 'steps' | 'omen' | 'twist' | 'puzzleQr' | 'verify' | 'settings' | 'account' | null;

const VALID_MAIN_TABS: readonly MainTab[] = ['overview', 'rescue', 'broadcast'];

interface DirectPuzzleEntry {
  key: string;
  kind: 'web' | 'physical';
  slug: string;
  code: string;
  lookupCode: string;
  stage: string;
  category: string;
  title: string;
  hashRoute: string;
  answersText: string;
  hintText: string;
  gmHints: { stuck: string; tip: string }[];
  seeded: boolean;
}

export interface GmDashboardPageProps {
  twistUnlocked: boolean;
  onUnlockTwist: () => void;
  onRelockTwist: () => void;
  liveClock: LiveClockState;
  onChangeClock: (next: LiveClockState) => void;
  liveStatus: LiveConnectionStatus;
  liveSyncError?: string;
  serverTimeOffsetMs: number;
  cloudTwistUpdatedAtMs: number;
  gameSchedule?: GameScheduleState | null;
  showT000Entry?: boolean;
  openScoresSignal?: number;
  openCluesSignal?: number;
  requestedTab?: string;
  requestedOpsSub?: string;
  routeNavTick?: number;
  onActiveTabChange?: (tab: string) => void;
  onGmLogout?: () => Promise<void> | void;
  onGmNavStateChange?: (state: {
    unlocked: boolean;
    scoresActive: boolean;
    scoresCount: number;
    cluesActive: boolean;
    cluesCount: number;
  }) => void;
  onNavigate?: (hash: string) => void;
}

interface PendingClockAction {
  key: string;
  label: string;
  run: () => void;
}

function formatStaffStepPill(step: TimelineStep): string {
  if (step.phaseKind === 'twist') return '中場反轉・真相揭曉';
  const roundMap: Record<TimelineStep['roundId'], string> = {
    r1: '第一回合',
    r2: '第二回合',
    twist: '中場反轉',
    r3: '第三回合',
    r4: '第四回合',
  };
  const phaseMap: Record<TimelineStep['phaseKind'], string> = {
    day: '日間',
    dusk: '黃昏',
    night: '夜間',
    twist: '真相揭曉',
    final1: '日間',
    final2: '最後決戰',
  };
  return `${roundMap[step.roundId]}・${phaseMap[step.phaseKind]}`;
}

function mapLegacyRouteToTab(requestedTab?: string, requestedOpsSub?: string): MainTab | null {
  if (requestedOpsSub === 'snitch') return 'overview';
  if (requestedTab === 'overview' || requestedTab === 'area' || requestedTab === 'clock') {
    return 'overview';
  }
  if (requestedTab === 'rescue' || requestedTab === 'tools' || requestedTab === 'handbook') {
    return 'rescue';
  }
  if (requestedTab === 'broadcast') return 'broadcast';
  return null;
}

function loadSavedMainTab(): MainTab {
  try {
    const saved = localStorage.getItem(GM_ACTIVE_TAB_KEY) as MainTab | null;
    if (saved && VALID_MAIN_TABS.includes(saved)) return saved;
  } catch {
    // ignore
  }
  return 'overview';
}

function loadSavedOfflineRole(): ConsoleRole {
  try {
    const saved = sessionStorage.getItem(OFFLINE_CONSOLE_ROLE_KEY) as ConsoleRole | null;
    if (saved === 'gm' || saved === 'staff' || saved === 'jailer') return saved;
  } catch {
    // ignore
  }
  return 'gm';
}

function loadSavedStaffRole(): StaffRoleId {
  try {
    const saved = localStorage.getItem(STAFF_ROLE_STORAGE_KEY) as StaffRoleId | null;
    if (saved && STAFF_ROLES.some((r) => r.id === saved)) return saved;
  } catch {
    // ignore
  }
  return 'command';
}

function loadLoginCdUntil(): number {
  try {
    const raw = localStorage.getItem(GM_LOGIN_CD_UNTIL_KEY);
    if (raw) {
      const until = Number(raw);
      if (Number.isFinite(until) && until > Date.now()) {
        return until;
      }
      localStorage.removeItem(GM_LOGIN_CD_UNTIL_KEY);
    }
  } catch {
    // ignore
  }
  return 0;
}

function loadSavedOmen(): (typeof OMEN_CARDS)[number] | null {
  try {
    const raw = localStorage.getItem(GM_DRAWN_OMEN_KEY);
    if (!raw) return null;
    const directMatch = OMEN_CARDS.find((c) => c.id === raw);
    if (directMatch) return directMatch;
    const parsed = JSON.parse(raw) as Partial<(typeof OMEN_CARDS)[number]>;
    if (parsed && typeof parsed === 'object') {
      const matched = OMEN_CARDS.find((c) => c.id === parsed.id || c.title === parsed.title);
      return matched ?? null;
    }
  } catch {
    // ignore
  }
  return null;
}

function buildBaseUrl(): string {
  if (typeof window === 'undefined') return '';
  return `${window.location.origin}${window.location.pathname}`;
}

function buildTwistBroadcast(awakenUrl: string): string {
  return [
    '【全體村民緊急召集・忘憂魔法失效】',
    '各位村民，風雪突然靜止，剛剛村內響起一陣奇怪的鐘聲……',
    '請大家立即用手機掃描以下 QR Code（或點擊連結），',
    '解除記憶封鎖，查看真正發生的事情！',
    '',
    `立即前往：${awakenUrl}`,
  ].join('\n');
}

const generateQrDataUrl = (text: string): Promise<string> =>
  QRCode.toDataURL(text, {
    width: 300,
    margin: 2,
    errorCorrectionLevel: 'H',
    color: { dark: '#04120c', light: '#f8fafc' },
  }) as Promise<string>;

export const GmDashboardPage: React.FC<GmDashboardPageProps> = ({
  twistUnlocked,
  onUnlockTwist,
  onRelockTwist,
  liveClock: clock,
  onChangeClock,
  liveStatus,
  liveSyncError = '',
  serverTimeOffsetMs,
  cloudTwistUpdatedAtMs,
  gameSchedule = null,
  showT000Entry = true,
  requestedTab,
  requestedOpsSub,
  routeNavTick = 0,
  onActiveTabChange,
  onGmLogout,
  onGmNavStateChange,
  onNavigate,
}) => {
  const [pin, setPin] = useState('');
  const [unlocked, setUnlocked] = useState<boolean>(isGmSessionUnlocked);
  const [pinErr, setPinErr] = useState(false);
  const [wrongPinCount, setWrongPinCount] = useState(0);
  const [loginCdUntil, setLoginCdUntil] = useState<number>(loadLoginCdUntil);
  const [loginNowMs, setLoginNowMs] = useState<number>(() => Date.now());

  const [tab, setTab] = useState<MainTab>(() => {
    const mapped = mapLegacyRouteToTab(requestedTab, requestedOpsSub);
    return mapped ?? loadSavedMainTab();
  });
  const [gearTab, setGearTab] = useState<GearTab>('items');
  const [gearContentSub, setGearContentSub] = useState<GearContentSub>('riddles');
  const [offlineRole, setOfflineRole] = useState<ConsoleRole>(loadSavedOfflineRole);
  const [roleId, setRoleId] = useState<StaffRoleId>(loadSavedStaffRole);
  const [frontlineHandbookOpen, setFrontlineHandbookOpen] = useState<boolean>(false);
  const [frontlineOpenSection, setFrontlineOpenSection] = useState<FrontlineSectionId>(null);
  const [staffStationId, setStaffStationId] = useState<CheckpointId | null>(() => {
    try {
      const raw = Number(localStorage.getItem(STAFF_STATION_STORAGE_KEY));
      if (raw === 1 || raw === 2 || raw === 3 || raw === 4 || raw === 5) return raw;
    } catch {
      // ignore
    }
    return null;
  });
  const [frontlineShowAllTools, setFrontlineShowAllTools] = useState<boolean>(false);
  const [frontlineMoreToolsOpen, setFrontlineMoreToolsOpen] = useState<boolean>(false);
  const [frontlineTasksTab, setFrontlineTasksTab] = useState<'single' | 'allQr'>('single');
  const [frontlineAreaOverrideOpen, setFrontlineAreaOverrideOpen] = useState<boolean>(false);
  const [universalScanOpen, setUniversalScanOpen] = useState<boolean>(false);
  const [scannedPlayerSerial, setScannedPlayerSerial] = useState<string>('');
  const [scannedPlayerTick, setScannedPlayerTick] = useState<number>(0);
  const [scannedItemCode, setScannedItemCode] = useState<string>('');
  const [scannedItemTick, setScannedItemTick] = useState<number>(0);
  const [gmQrOverviewOpen, setGmQrOverviewOpen] = useState(false);
  const [gmCoalGrantOpen, setGmCoalGrantOpen] = useState(false);
  const [activeModal, setActiveModal] = useState<GmModalId>(null);

  useEffect(() => {
    try {
      if (staffStationId) {
        localStorage.setItem(STAFF_STATION_STORAGE_KEY, String(staffStationId));
      } else {
        localStorage.removeItem(STAFF_STATION_STORAGE_KEY);
      }
    } catch {
      // ignore
    }
  }, [staffStationId]);

  const firebaseCfg = useMemo(() => getFirebaseConfig(), []);
  const defaultFieldStaffEmail = firebaseCfg.defaultFieldStaffEmail || 'staff@polar-village.hk';
  const defaultJailerEmail = firebaseCfg.defaultJailerEmail || 'jailer@polar-village.hk';
  const syncConfigured = useMemo(() => isLiveSyncConfigured(), []);

  const [cloudUser, setCloudUser] = useState<LiveAuthUser | null>(null);
  const [cloudEmail, setCloudEmail] = useState<string>(firebaseCfg.defaultStaffEmail);
  const [cloudPassword, setCloudPassword] = useState<string>('');
  const [cloudAuthBusy, setCloudAuthBusy] = useState<boolean>(false);
  const [cloudAuthError, setCloudAuthError] = useState<string>('');
  const [cloudSyncBusy, setCloudSyncBusy] = useState<boolean>(false);
  const [cloudTwistError, setCloudTwistError] = useState<string>('');
  const [confirmGlobalTwist, setConfirmGlobalTwist] = useState<'unlock' | 'relock' | null>(null);

  // Personal Plot state (Command GM only — for clue progress & Gear content manager)
  const [plotConfig, setPlotConfig] = useState<PlotConfig>({ ...DEFAULT_PLOT_CONFIG });
  const [gmPlotMissions, setGmPlotMissions] = useState<GmPlotMission[]>([]);
  const [playerPlotRecords, setPlayerPlotRecords] = useState<PlayerPlotRecord[]>([]);
  const [cloudPlotError, setCloudPlotError] = useState<string>('');

  // Faction Vault state for Gear Maintenance tab
  const [activePlayerCount, setActivePlayerCount] = useState<number>(OFFICIAL_PLAYER_COUNT);
  const [draftVaultPlayerCount, setDraftVaultPlayerCount] = useState<number>(OFFICIAL_PLAYER_COUNT);
  const [vaultFactions, setVaultFactions] = useState<GmFactionEntry[]>([]);
  const [vaultExpanded, setVaultExpanded] = useState<boolean>(false);
  const [confirmSyncFactions, setConfirmSyncFactions] = useState<boolean>(false);
  const [confirmResetAllGame, setConfirmResetAllGame] = useState<boolean>(false);
  const [maintenanceBusy, setMaintenanceBusy] = useState<boolean>(false);
  const [maintenanceNotice, setMaintenanceNotice] = useState<string>('');
  const [robinCardSerial, setRobinCardSerial] = useState<string | null>(null);
  const [robinBusy, setRobinBusy] = useState<boolean>(false);

  const cloudRole = useMemo(
    () => getStaffCloudRole(cloudUser, firebaseCfg.defaultStaffEmail),
    [cloudUser, firebaseCfg.defaultStaffEmail],
  );
  const isCloudCommand = cloudRole === 'command';
  const effectiveConsoleRole: ConsoleRole = syncConfigured
    ? cloudRole === 'command'
      ? 'gm'
      : cloudRole === 'jailer'
      ? 'jailer'
      : 'staff'
    : offlineRole;
  const isGmView = effectiveConsoleRole === 'gm';
  const isFrontlineView = !isGmView;
  const isJailerView = effectiveConsoleRole === 'jailer';

  const canControlGlobalProgress = canStaffControlLiveSync({
    syncConfigured,
    isCloudAuthenticated: isCloudCommand,
  });

  const [remainingSec, setRemainingSec] = useState<number>(() =>
    computeRemainingSec(clock, Date.now() + serverTimeOffsetMs),
  );
  const [drawnOmen, setDrawnOmen] = useState<(typeof OMEN_CARDS)[number] | null>(loadSavedOmen);
  const [copyToast, setCopyToast] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [showTwistPreview, setShowTwistPreview] = useState(false);

  // 2-tap confirmations
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [confirmClockReset, setConfirmClockReset] = useState(false);
  const [pendingClockAction, setPendingClockAction] = useState<PendingClockAction | null>(null);
  const [confirmWipe, setConfirmWipe] = useState(false);
  const [confirmRestore, setConfirmRestore] = useState(false);

  // Backup / restore JSON state
  const [backupJsonInput, setBackupJsonInput] = useState('');
  const [backupNotice, setBackupNotice] = useState('');
  const [backupError, setBackupError] = useState('');
  const [restoreRevision, setRestoreRevision] = useState(0);

  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);
  const prevRemRef = useRef<number>(remainingSec);
  const warnedStepKeyRef = useRef<string>('');
  const copyToastTimerRef = useRef<number | null>(null);

  // Puzzle answer lookup & Privacy Veil state
  const [answerSeed, setAnswerSeed] = useState('4829');
  const [wipeNotice, setWipeNotice] = useState('');
  const [directFilter, setDirectFilter] = useState<DirectPuzzleKind>('all');
  const [directKey, setDirectKey] = useState<string>(() => `web:${PUZZLE_REGISTRY[0]?.slug ?? 'tao-r1-1'}`);
  const [directQrUrl, setDirectQrUrl] = useState<string>('');
  const [answerRevealed, setAnswerRevealed] = useState(false);
  const [answerPinned, setAnswerPinned] = useState(false);
  const [answerHideLeftSec, setAnswerHideLeftSec] = useState(ANSWER_VEIL_AUTO_HIDE_SEC);

  const activeRoleShortTag = isGmView ? '總控' : isJailerView ? '獄卒' : '關主';
  const clockRef = useRef<LiveClockState>(clock);
  clockRef.current = clock;
  const isCloudCommandRef = useRef<boolean>(isCloudCommand);
  isCloudCommandRef.current = isCloudCommand;
  const twistUnlockedRef = useRef<boolean>(twistUnlocked);
  twistUnlockedRef.current = twistUnlocked;
  const cloudTwistUpdatedAtRef = useRef<number>(cloudTwistUpdatedAtMs);
  cloudTwistUpdatedAtRef.current = cloudTwistUpdatedAtMs;
  const serverTimeOffsetRef = useRef<number>(serverTimeOffsetMs);
  serverTimeOffsetRef.current = serverTimeOffsetMs;
  const roleShortTagRef = useRef<string>(activeRoleShortTag);
  roleShortTagRef.current = activeRoleShortTag;

  useEffect(() => {
    if (!unlocked || !syncConfigured || !isCloudCommand) return;
    void ensureInitialWorkspaceFileInCloud(Date.now() + serverTimeOffsetRef.current);
  }, [unlocked, syncConfigured, isCloudCommand]);

  useEffect(() => {
    try {
      sessionStorage.setItem(OFFLINE_CONSOLE_ROLE_KEY, offlineRole);
    } catch {
      // ignore
    }
  }, [offlineRole]);

  const baseUrl = useMemo(() => buildBaseUrl(), []);
  const awakenUrl = useMemo(() => buildTwistUnlockUrl(), []);
  const verifyUrl = useMemo(() => `${baseUrl}#/verify`, [baseUrl]);
  const twistBroadcastText = useMemo(() => buildTwistBroadcast(awakenUrl), [awakenUrl]);

  const { publicState, staffState, canEdit, editMode, toggleEditMode, openStudio } = useSiteCopy();
  const resolvedTimelineSteps = useMemo(() => resolveTimelineSteps(publicState), [publicState]);
  const resolvedOmenCards = useMemo(() => resolveOmenCards(publicState), [publicState]);
  const checkpointCopyMap = useMemo(() => {
    const map = new Map<number, { name: string; location: string }>();
    for (const cp of resolveCheckpoints(publicState)) {
      map.set(cp.id, { name: cp.name, location: cp.location });
    }
    return map;
  }, [publicState]);

  const [baseConfig, setBaseConfig] = useState<BaseSystemConfig>({ ...DEFAULT_BASE_SYSTEM_CONFIG });
  const [baseCooldowns, setBaseCooldowns] = useState<CooldownsByBase>(createEmptyCooldownsByBase);
  const [baseJailStatus, setBaseJailStatus] = useState<Record<string, PlayerJailStatus>>({});
  const [basePlayerNames, setBasePlayerNames] = useState<Record<string, string>>({});
  const [baseCoinLogs, setBaseCoinLogs] = useState<CoinBetLogRecord[]>([]);
  const [baseOverrides, setBaseOverrides] = useState<Record<string, PlayerFactionOverride>>({});
  const [baseGmFactions, setBaseGmFactions] = useState<Record<string, EffectiveFaction>>({});
  const settlingLogIdsRef = useRef<Set<string>>(new Set());

  const allDirectPuzzles = useMemo<DirectPuzzleEntry[]>(
    () => [
      ...PUZZLE_REGISTRY.map((p) => {
        const meta = resolveWebPuzzleMeta(p, publicState, staffState);
        return {
          key: `web:${p.slug}`,
          kind: 'web' as const,
          slug: meta.slug,
          code: meta.code,
          lookupCode: meta.lookupCode,
          stage: meta.stage,
          category: meta.category,
          title: meta.title,
          hashRoute: `#/p/${meta.slug}`,
          answersText: meta.gmQuickAnswer,
          hintText: meta.gmHints[0]?.tip ?? '',
          gmHints: meta.gmHints,
          seeded: meta.seeded,
        };
      }),
      ...PHYSICAL_PUZZLES.map((p) => {
        const phys = resolvePhysicalPuzzle(p, publicState, staffState);
        return {
          key: `phys:${phys.slug}`,
          kind: 'physical' as const,
          slug: phys.slug,
          code: phys.code,
          lookupCode: phys.lookupCode,
          stage: phys.stage,
          category: phys.category,
          title: phys.title,
          hashRoute: `#/q/${phys.slug}`,
          answersText: phys.acceptedAnswers.join(' ／ '),
          hintText: phys.hint,
          gmHints: [],
          seeded: false,
        };
      }),
    ],
    [publicState, staffState],
  );

  const filteredDirectPuzzles = useMemo(
    () =>
      directFilter === 'all'
        ? allDirectPuzzles
        : allDirectPuzzles.filter((item) => item.kind === directFilter),
    [allDirectPuzzles, directFilter],
  );

  const selectedDirectPuzzle = useMemo(
    () =>
      filteredDirectPuzzles.find((item) => item.key === directKey) ??
      filteredDirectPuzzles[0] ??
      allDirectPuzzles[0],
    [filteredDirectPuzzles, directKey, allDirectPuzzles],
  );

  const selectedDirectFullUrl = useMemo(
    () => (selectedDirectPuzzle ? `${baseUrl}${selectedDirectPuzzle.hashRoute}` : ''),
    [baseUrl, selectedDirectPuzzle],
  );

  const hideAnswerVeil = () => {
    setAnswerRevealed(false);
    setAnswerPinned(false);
    setAnswerHideLeftSec(ANSWER_VEIL_AUTO_HIDE_SEC);
  };

  const revealAnswerVeil = () => {
    audioFX.playTick();
    setAnswerRevealed(true);
    setAnswerPinned(false);
    setAnswerHideLeftSec(ANSWER_VEIL_AUTO_HIDE_SEC);
  };

  const openGearModal = (target: GearTab = 'items') => {
    if (!isGmView) return;
    audioFX.unlock();
    audioFX.playTick();
    setGearTab(target);
    setActiveModal('settings');
  };

  // Persist active tab & role
  useEffect(() => {
    if (!unlocked) return;
    try {
      localStorage.setItem(GM_ACTIVE_TAB_KEY, tab);
    } catch {
      // ignore
    }
  }, [tab, unlocked]);

  useEffect(() => {
    if (!unlocked) return;
    try {
      localStorage.setItem(STAFF_ROLE_STORAGE_KEY, roleId);
    } catch {
      // ignore
    }
  }, [roleId, unlocked]);

  // Strict frontline isolation: coerce away from overview tab and close gear modal if not GM
  useEffect(() => {
    if (!unlocked) return;
    if (isFrontlineView) {
      if (tab === 'overview') {
        setTab('rescue');
      }
      if (activeModal === 'settings' || activeModal === 'twist' || activeModal === 'steps' || activeModal === 'omen') {
        setActiveModal(null);
      }
    }
  }, [unlocked, isFrontlineView, tab, activeModal]);

  // Sync active tab / gear shortcut from route query params
  useEffect(() => {
    if (!unlocked || routeNavTick <= 0) return;
    if (isGmView && requestedOpsSub === 'items') {
      setGearTab('items');
      setActiveModal('settings');
      return;
    }
    if (isGmView && (requestedOpsSub === 'riddles' || requestedOpsSub === 'workspace' || requestedTab === 'clues')) {
      setGearTab('content');
      setGearContentSub(
        requestedOpsSub === 'workspace' ? 'workspace' : requestedTab === 'clues' ? 'clues' : 'riddles',
      );
      setActiveModal('settings');
      return;
    }
    if (isGmView && requestedOpsSub === 'redeem') {
      setGearTab('content');
      setGearContentSub('redeem');
      setActiveModal('settings');
      return;
    }
    const mapped = mapLegacyRouteToTab(requestedTab, requestedOpsSub);
    if (mapped) {
      setActiveModal(null);
      setTab(isFrontlineView && mapped === 'overview' ? 'rescue' : mapped);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [unlocked, isGmView, isFrontlineView, requestedTab, requestedOpsSub, routeNavTick]);

  // Report nav state to App
  useEffect(() => {
    if (unlocked) {
      onActiveTabChange?.(tab);
    }
    onGmNavStateChange?.({
      unlocked,
      scoresActive: false,
      scoresCount: 0,
      cluesActive: unlocked && isGmView && activeModal === 'settings' && gearTab === 'content' && gearContentSub === 'clues',
      cluesCount: 0,
    });
  }, [unlocked, tab, isGmView, activeModal, gearTab, gearContentSub, onActiveTabChange, onGmNavStateChange]);

  // Auto-re-veil answer when leaving the rescue tab
  useEffect(() => {
    if (tab !== 'rescue') {
      setAnswerRevealed(false);
      setAnswerPinned(false);
      setAnswerHideLeftSec(ANSWER_VEIL_AUTO_HIDE_SEC);
    }
  }, [tab]);

  // 25-second auto-re-veil countdown
  useEffect(() => {
    if (!answerRevealed || answerPinned) return;
    if (answerHideLeftSec <= 0) {
      setAnswerRevealed(false);
      setAnswerPinned(false);
      setAnswerHideLeftSec(ANSWER_VEIL_AUTO_HIDE_SEC);
      return;
    }
    const id = window.setTimeout(() => {
      setAnswerHideLeftSec((prev) => prev - 1);
    }, 1000);
    return () => window.clearTimeout(id);
  }, [answerRevealed, answerPinned, answerHideLeftSec]);

  // Auto-cancel 2-tap confirmations
  useEffect(() => {
    if (!confirmLogout) return;
    const id = window.setTimeout(() => setConfirmLogout(false), 4000);
    return () => window.clearTimeout(id);
  }, [confirmLogout]);
  useEffect(() => {
    if (!confirmClockReset) return;
    const id = window.setTimeout(() => setConfirmClockReset(false), 4000);
    return () => window.clearTimeout(id);
  }, [confirmClockReset]);
  useEffect(() => {
    if (!pendingClockAction) return;
    const id = window.setTimeout(() => setPendingClockAction(null), 4000);
    return () => window.clearTimeout(id);
  }, [pendingClockAction]);
  useEffect(() => {
    if (!confirmWipe) return;
    const id = window.setTimeout(() => setConfirmWipe(false), 4000);
    return () => window.clearTimeout(id);
  }, [confirmWipe]);
  useEffect(() => {
    if (!confirmRestore) return;
    const id = window.setTimeout(() => setConfirmRestore(false), 4000);
    return () => window.clearTimeout(id);
  }, [confirmRestore]);
  useEffect(() => {
    if (!confirmGlobalTwist) return;
    const id = window.setTimeout(() => setConfirmGlobalTwist(null), 4000);
    return () => window.clearTimeout(id);
  }, [confirmGlobalTwist]);
  useEffect(() => {
    if (!confirmSyncFactions) return;
    const id = window.setTimeout(() => setConfirmSyncFactions(false), 4000);
    return () => window.clearTimeout(id);
  }, [confirmSyncFactions]);
  useEffect(() => {
    if (!confirmResetAllGame) return;
    const id = window.setTimeout(() => setConfirmResetAllGame(false), 4500);
    return () => window.clearTimeout(id);
  }, [confirmResetAllGame]);

  useEffect(() => {
    return () => {
      if (copyToastTimerRef.current !== null) {
        window.clearTimeout(copyToastTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!unlocked || !syncConfigured) {
      setCloudUser(null);
      return;
    }
    return subscribeStaffCloudAuth((user) => {
      setCloudUser(user);
      if (user) {
        setCloudAuthError('');
      }
    });
  }, [unlocked, syncConfigured]);

  // Subscribe personal plot ONLY for Command GM
  useEffect(() => {
    if (!unlocked || !isGmView || (syncConfigured && !isCloudCommand)) {
      setPlotConfig({ ...DEFAULT_PLOT_CONFIG });
      setGmPlotMissions([]);
      setPlayerPlotRecords([]);
      setCloudPlotError('');
      return;
    }
    return subscribeGmPersonalPlot({
      onConfig: (cfg) => {
        setCloudPlotError('');
        setPlotConfig(cfg);
      },
      onGmMissions: (list) => {
        setCloudPlotError('');
        setGmPlotMissions(list);
      },
      onUnlocks: (records) => {
        setCloudPlotError('');
        setPlayerPlotRecords(records);
      },
      onError: (err) => {
        if (!isStaffSignOutInProgress()) setCloudPlotError(err);
      },
    });
  }, [unlocked, isGmView, syncConfigured, isCloudCommand]);

  // Subscribe public playerCount config for all unlocked roles
  useEffect(() => {
    if (!unlocked) return;
    return subscribeSnitchConfig({
      onConfig: (cfg) => {
        setActivePlayerCount(cfg.playerCount);
        setDraftVaultPlayerCount(cfg.playerCount);
      },
    });
  }, [unlocked]);

  // Subscribe confidential factions ONLY when GM Gear Maintenance tab is open
  useEffect(() => {
    if (
      !unlocked ||
      !isGmView ||
      activeModal !== 'settings' ||
      gearTab !== 'maintenance' ||
      (syncConfigured && !isCloudCommand)
    ) {
      setVaultFactions([]);
      return;
    }
    return subscribeGmSnitchOverview({
      onConfig: () => {},
      onFactions: setVaultFactions,
      onSubmissions: () => {},
      onError: (err) => {
        if (!isStaffSignOutInProgress()) setMaintenanceNotice(`⚠️ ${err}`);
      },
    });
  }, [unlocked, isGmView, activeModal, gearTab, syncConfigured, isCloudCommand]);

  // Subscribe confidential Red Robin assignment across Command GM console (shared with GmSnitchPanel & Maintenance)
  useEffect(() => {
    if (!unlocked || !isGmView || (syncConfigured && !isCloudCommand)) {
      setRobinCardSerial(null);
      return;
    }
    return subscribeGmRobinCard({
      onCard: setRobinCardSerial,
      onError: (err) => {
        if (!isStaffSignOutInProgress()) setMaintenanceNotice(`⚠️ ${err}`);
      },
    });
  }, [unlocked, isGmView, syncConfigured, isCloudCommand]);

  // Subscribe baseSystem config, cooldowns, jailStatus, and playerNames for staff & GM
  useEffect(() => {
    const canReadBaseSystem = cloudRole === 'command' || cloudRole === 'staff';
    if (!unlocked || (syncConfigured && !canReadBaseSystem)) {
      setBaseConfig({ ...DEFAULT_BASE_SYSTEM_CONFIG });
      setBaseCooldowns(createEmptyCooldownsByBase());
      setBaseJailStatus({});
      setBasePlayerNames({});
      return;
    }
    return subscribeBaseSystemForStaff({
      onConfig: setBaseConfig,
      onCooldowns: setBaseCooldowns,
      onJailStatus: setBaseJailStatus,
      onPlayerNames: setBasePlayerNames,
    });
  }, [unlocked, syncConfigured, cloudRole]);

  // Subscribe GM-only baseSystem confidential nodes (coinLogs, faction overrides, gmFactions)
  useEffect(() => {
    if (!unlocked || !isGmView || !syncConfigured || !isCloudCommand) {
      setBaseCoinLogs([]);
      setBaseOverrides({});
      setBaseGmFactions({});
      return;
    }
    return subscribeBaseSystemForGm({
      onCoinLogs: setBaseCoinLogs,
      onFactionOverrides: setBaseOverrides,
      onGmFactions: setBaseGmFactions,
    });
  }, [unlocked, isGmView, syncConfigured, isCloudCommand]);

  // Auto-settle pending frontline coin bets whenever Command GM dashboard is online
  useEffect(() => {
    if (!unlocked || !isGmView || !syncConfigured || !isCloudCommand) return;
    const pending = baseCoinLogs.filter(
      (log) => log.status === 'pending' && !settlingLogIdsRef.current.has(log.id),
    );
    if (pending.length === 0) return;

    for (const log of pending) {
      settlingLogIdsRef.current.add(log.id);
      void settleCoinBetLog({
        logId: log.id,
        serverNowMs: Date.now() + serverTimeOffsetRef.current,
        actorRoleTag: roleShortTagRef.current,
        gmFactionsMap: Object.keys(baseGmFactions).length > 0 ? baseGmFactions : undefined,
        overridesMap: undefined,
      }).finally(() => {
        window.setTimeout(() => {
          settlingLogIdsRef.current.delete(log.id);
        }, 5000);
      });
    }
  }, [unlocked, isGmView, syncConfigured, isCloudCommand, baseCoinLogs, baseGmFactions, baseOverrides]);

  // Login cooldown ticker
  useEffect(() => {
    if (loginCdUntil <= 0) return;
    const now = Date.now();
    setLoginNowMs(now);
    if (loginCdUntil <= now) {
      setLoginCdUntil(0);
      try {
        localStorage.removeItem(GM_LOGIN_CD_UNTIL_KEY);
      } catch {
        // ignore
      }
      return;
    }
    const id = window.setInterval(() => {
      const tickNow = Date.now();
      setLoginNowMs(tickNow);
      if (tickNow >= loginCdUntil) {
        setLoginCdUntil(0);
        try {
          localStorage.removeItem(GM_LOGIN_CD_UNTIL_KEY);
        } catch {
          // ignore
        }
      }
    }, 250);
    return () => window.clearInterval(id);
  }, [loginCdUntil]);

  useEffect(() => {
    if (!unlocked) return;
    try {
      if (drawnOmen) {
        localStorage.setItem(GM_DRAWN_OMEN_KEY, JSON.stringify(drawnOmen));
      } else {
        localStorage.removeItem(GM_DRAWN_OMEN_KEY);
      }
    } catch {
      // ignore
    }
  }, [drawnOmen, unlocked]);

  useEffect(() => {
    if (!unlocked) return;
    let active = true;
    generateQrDataUrl(awakenUrl)
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [awakenUrl, unlocked]);

  useEffect(() => {
    if (!unlocked || activeModal !== 'puzzleQr' || !selectedDirectFullUrl) {
      return;
    }
    let active = true;
    generateQrDataUrl(selectedDirectFullUrl)
      .then((url) => {
        if (active) setDirectQrUrl(url);
      })
      .catch(() => {
        if (active) setDirectQrUrl('');
      });
    return () => {
      active = false;
    };
  }, [unlocked, activeModal, selectedDirectFullUrl]);

  const showToast = (notice: string) => {
    setCopyToast(notice);
    if (copyToastTimerRef.current !== null) {
      window.clearTimeout(copyToastTimerRef.current);
    }
    copyToastTimerRef.current = window.setTimeout(() => {
      setCopyToast('');
      copyToastTimerRef.current = null;
    }, 2800);
  };

  const updateClock = (updater: (prev: LiveClockState) => LiveClockState, shouldSync = true) => {
    const next = updater(clockRef.current);
    clockRef.current = next;
    onChangeClock(next);
    if (
      shouldSync &&
      unlocked &&
      isGmSessionUnlocked() &&
      isCloudCommandRef.current &&
      liveStatus !== 'unconfigured'
    ) {
      const serverNow = Date.now() + serverTimeOffsetRef.current;
      void publishCloudLiveState({
        twistUnlocked: twistUnlockedRef.current,
        twistUpdatedAtMs: cloudTwistUpdatedAtRef.current,
        clock: next,
        updatedAtMs: serverNow,
        updatedBy: roleShortTagRef.current,
      }).then((res) => {
        if (!res.ok) {
          showToast(res.error);
        }
      });
    }
  };

  const handleCloudSignIn = async (e?: React.FormEvent) => {
    e?.preventDefault();
    audioFX.unlock();
    setCloudAuthBusy(true);
    setCloudAuthError('');
    const res = await signInStaffCloud(cloudEmail, cloudPassword);
    setCloudAuthBusy(false);
    if (res.ok) {
      setCloudUser(res.user);
      setCloudPassword('');
      audioFX.playTick();
      const signedRole = getStaffCloudRole(res.user, firebaseCfg.defaultStaffEmail);
      if (signedRole === 'command') {
        setTab('overview');
        showToast('已登入總控帳號，已開啟「戰況總覽」與設定選單');
      } else if (signedRole === 'jailer') {
        setTab('rescue');
        showToast('已登入獄卒帳號（具強制坐監與專屬放監權限）');
      } else {
        setTab('rescue');
        showToast('已登入前線關主帳號（具現場救援與強制坐監權限）');
      }
      if (activeModal === 'account') {
        setActiveModal(null);
      }
    } else {
      audioFX.playError();
      setCloudAuthError(res.error);
    }
  };

  const handleCloudSignOut = async () => {
    audioFX.playTick();
    setCloudPlotError('');
    setCloudAuthError('');
    setCloudTwistError('');
    await signOutStaffCloud();
    setCloudUser(null);
    setConfirmGlobalTwist(null);
    showToast('已登出雲端帳號');
  };

  const handleGlobalTwistTap = async (targetUnlock: boolean) => {
    audioFX.unlock();
    setCloudTwistError('');
    const expected = targetUnlock ? 'unlock' : 'relock';
    if (confirmGlobalTwist !== expected) {
      audioFX.playWarningTick();
      setConfirmGlobalTwist(expected);
      return;
    }
    setConfirmGlobalTwist(null);
    setCloudSyncBusy(true);
    const serverNow = Date.now() + serverTimeOffsetRef.current;
    const res = await publishCloudLiveState({
      twistUnlocked: targetUnlock,
      twistUpdatedAtMs: serverNow,
      clock: clockRef.current,
      updatedAtMs: serverNow,
      updatedBy: roleShortTagRef.current,
    });
    setCloudSyncBusy(false);
    if (res.ok) {
      cloudTwistUpdatedAtRef.current = serverNow;
      twistUnlockedRef.current = targetUnlock;
      if (targetUnlock) {
        audioFX.playTwistReveal();
        onUnlockTwist();
        showToast('已即時同步反轉至全場手機！');
      } else {
        audioFX.playTick();
        onRelockTwist();
        showToast('已即時將全場手機切回上半場！');
      }
    } else {
      audioFX.playError();
      setCloudTwistError(res.error);
      showToast(res.error);
    }
  };

  const handlePushNowToCloud = async () => {
    audioFX.unlock();
    setCloudSyncBusy(true);
    setCloudAuthError('');
    const serverNow = Date.now() + serverTimeOffsetRef.current;
    const res = await publishCloudLiveState({
      twistUnlocked: twistUnlockedRef.current,
      twistUpdatedAtMs: serverNow,
      clock: clockRef.current,
      updatedAtMs: serverNow,
      updatedBy: roleShortTagRef.current,
    });
    setCloudSyncBusy(false);
    if (res.ok) {
      cloudTwistUpdatedAtRef.current = serverNow;
      audioFX.playTick();
      showToast('已將本機進度推送到全場手機！');
    } else {
      audioFX.playError();
      setCloudAuthError(res.error);
      showToast(res.error);
    }
  };

  // Sync local countdown readout whenever clock or serverTimeOffsetMs changes
  useEffect(() => {
    if (!unlocked) return;
    const nextRem = computeRemainingSec(clock, Date.now() + serverTimeOffsetMs);
    setRemainingSec(nextRem);
    prevRemRef.current = nextRem;
    if (nextRem > 60) {
      warnedStepKeyRef.current = '';
    }
    if (!clock.running) {
      setPendingClockAction(null);
    }
  }, [clock, serverTimeOffsetMs, unlocked]);

  // Screen Wake Lock while countdown clock is running
  useEffect(() => {
    if (!unlocked || !clock.running) {
      if (wakeLockRef.current) {
        void wakeLockRef.current.release().catch(() => {});
        wakeLockRef.current = null;
      }
      return;
    }

    let cancelled = false;
    const acquireWakeLock = async () => {
      try {
        const nav = navigator as Navigator & {
          wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
        };
        if (!nav.wakeLock?.request || cancelled) return;
        const sentinel = await nav.wakeLock.request('screen');
        if (cancelled) {
          await sentinel.release().catch(() => {});
        } else {
          wakeLockRef.current = sentinel;
        }
      } catch {
        // Ignore unsupported or denied wake lock
      }
    };

    void acquireWakeLock();
    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && !cancelled) {
        void acquireWakeLock();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibility);
      if (wakeLockRef.current) {
        void wakeLockRef.current.release().catch(() => {});
        wakeLockRef.current = null;
      }
    };
  }, [unlocked, clock.running]);

  // Semi-automatic countdown tick: stops at 00:00 and NEVER auto-advances stepIdx
  useEffect(() => {
    if (!unlocked || !clock.running) return;
    const stepWarnKey = `${clock.stepIdx}:${clock.startedAtMs ?? 0}`;
    const id = window.setInterval(() => {
      const rem = computeRemainingSec(clock, Date.now() + serverTimeOffsetMs);
      setRemainingSec(rem);
      if (rem > 60) {
        warnedStepKeyRef.current = '';
      } else if (
        rem <= 60 &&
        rem > 0 &&
        prevRemRef.current > 60 &&
        warnedStepKeyRef.current !== stepWarnKey
      ) {
        warnedStepKeyRef.current = stepWarnKey;
        audioFX.playWarningTick();
      }
      prevRemRef.current = rem;

      if (rem <= 0) {
        audioFX.playVictory();
        updateClock(
          (prev) => ({
            ...prev,
            running: false,
            baseRemainingSec: 0,
            startedAtMs: null,
          }),
          isCloudCommandRef.current,
        );
      }
    }, 500);
    return () => window.clearInterval(id);
  }, [unlocked, clock, serverTimeOffsetMs]);

  const openModal = (id: Exclude<GmModalId, null>) => {
    audioFX.unlock();
    audioFX.playTick();
    setActiveModal(id);
  };

  const closeModal = () => {
    setActiveModal(null);
    setConfirmLogout(false);
    setConfirmWipe(false);
    setConfirmRestore(false);
    setConfirmGlobalTwist(null);
    setConfirmSyncFactions(false);
    setConfirmResetAllGame(false);
    setCloudAuthError('');
    setCloudTwistError('');
    setBackupError('');
  };

  const loginCdLeftSec = loginCdUntil > loginNowMs ? Math.ceil((loginCdUntil - loginNowMs) / 1000) : 0;

  const tryLogin = () => {
    audioFX.unlock();
    const now = Date.now();
    if (loginCdUntil > now) {
      setLoginNowMs(now);
      audioFX.playError();
      return;
    }
    if (verifyGmPin(pin)) {
      setPinErr(false);
      setWrongPinCount(0);
      setLoginCdUntil(0);
      setUnlocked(true);
      try {
        localStorage.removeItem(GM_LOGIN_CD_UNTIL_KEY);
      } catch {
        // ignore
      }
      markGmSessionUnlocked(now);
      audioFX.playTick();
    } else {
      const nextWrong = wrongPinCount + 1;
      setPinErr(true);
      audioFX.playError();
      if (nextWrong >= GM_LOGIN_MAX_ATTEMPTS) {
        const until = now + GM_LOGIN_LOCKOUT_MS;
        setWrongPinCount(0);
        setLoginCdUntil(until);
        setLoginNowMs(now);
        setPin('');
        try {
          localStorage.setItem(GM_LOGIN_CD_UNTIL_KEY, String(until));
        } catch {
          // ignore
        }
      } else {
        setWrongPinCount(nextWrong);
      }
    }
  };

  const handleLogoutTap = async () => {
    if (!confirmLogout) {
      audioFX.playWarningTick();
      setConfirmLogout(true);
      return;
    }
    setConfirmLogout(false);
    setActiveModal(null);
    setUnlocked(false);
    setConfirmGlobalTwist(null);
    setCloudPlotError('');
    setCloudAuthError('');
    setCloudTwistError('');
    setCloudUser(null);
    if (onGmLogout) {
      await onGmLogout();
    } else {
      await signOutStaffCloud();
      clearGmSession();
    }
  };

  const activeStep = resolvedTimelineSteps[clock.stepIdx] ?? resolvedTimelineSteps[0];
  const nextStep = resolvedTimelineSteps[clock.stepIdx + 1] ?? null;
  const fullStepSec = getStepDurationSec(activeStep, clock.extendedDay40);
  const currentStepPill = formatStaffStepPill(activeStep);
  const nextStepPill = nextStep ? formatStaffStepPill(nextStep) : null;

  const commitSelectStep = (nextIdx: number) => {
    if (!canControlGlobalProgress) return;
    const clamped = Math.max(0, Math.min(resolvedTimelineSteps.length - 1, nextIdx));
    const step = resolvedTimelineSteps[clamped];
    const sec = getStepDurationSec(step, clock.extendedDay40);
    setConfirmClockReset(false);
    setPendingClockAction(null);
    warnedStepKeyRef.current = '';
    setRemainingSec(sec);
    prevRemRef.current = sec;
    updateClock((prev) => ({
      ...prev,
      stepIdx: clamped,
      running: false,
      baseRemainingSec: sec,
      startedAtMs: null,
    }));
  };

  const commitToggleDayMode40 = (extended: boolean) => {
    if (!canControlGlobalProgress) return;
    const curStep = resolvedTimelineSteps[clock.stepIdx];
    const sec = getStepDurationSec(curStep, extended);
    setConfirmClockReset(false);
    setPendingClockAction(null);
    warnedStepKeyRef.current = '';
    setRemainingSec(sec);
    prevRemRef.current = sec;
    updateClock((prev) => ({
      ...prev,
      extendedDay40: extended,
      running: false,
      baseRemainingSec: sec,
      startedAtMs: null,
    }));
  };

  const guardWhileRunning = (key: string, label: string, run: () => void) => {
    if (!canControlGlobalProgress) return;
    if (!clock.running) {
      audioFX.playTick();
      run();
      return;
    }
    if (pendingClockAction && pendingClockAction.key === key) {
      setPendingClockAction(null);
      audioFX.playTick();
      run();
      return;
    }
    audioFX.playWarningTick();
    setPendingClockAction({ key, label, run });
  };

  const toggleClockRun = () => {
    if (!canControlGlobalProgress) return;
    audioFX.unlock();
    audioFX.playTick();
    setPendingClockAction(null);
    const now = Date.now() + serverTimeOffsetRef.current;
    if (clock.running) {
      const rem = computeRemainingSec(clock, now);
      setRemainingSec(rem);
      prevRemRef.current = rem;
      updateClock((prev) => ({
        ...prev,
        running: false,
        baseRemainingSec: rem,
        startedAtMs: null,
      }));
    } else {
      const startSec = remainingSec > 0 ? remainingSec : fullStepSec;
      setRemainingSec(startSec);
      prevRemRef.current = startSec;
      updateClock((prev) => ({
        ...prev,
        running: true,
        baseRemainingSec: startSec,
        startedAtMs: now,
      }));
    }
  };

  const adjustClockSeconds = (delta: number) => {
    if (!canControlGlobalProgress) return;
    audioFX.playTick();
    const now = Date.now() + serverTimeOffsetRef.current;
    const current = computeRemainingSec(clock, now);
    const nextSec = Math.max(0, current + delta);
    setRemainingSec(nextSec);
    prevRemRef.current = nextSec;
    if (nextSec > 60) {
      warnedStepKeyRef.current = '';
    }
    updateClock((prev) => ({
      ...prev,
      baseRemainingSec: nextSec,
      startedAtMs: prev.running ? now : null,
    }));
  };

  const handleResetStepTap = () => {
    if (!canControlGlobalProgress) return;
    if (!confirmClockReset) {
      audioFX.playWarningTick();
      setConfirmClockReset(true);
      return;
    }
    setConfirmClockReset(false);
    setPendingClockAction(null);
    audioFX.playTick();
    const sec = getStepDurationSec(resolvedTimelineSteps[clock.stepIdx], clock.extendedDay40);
    warnedStepKeyRef.current = '';
    setRemainingSec(sec);
    prevRemRef.current = sec;
    updateClock((prev) => ({
      ...prev,
      running: false,
      baseRemainingSec: sec,
      startedAtMs: null,
    }));
  };

  const drawRandomOmen = () => {
    audioFX.unlock();
    audioFX.playTick();
    const pool = resolvedOmenCards.length > 0 ? resolvedOmenCards : OMEN_CARDS;
    const idx = Math.floor(Math.random() * pool.length);
    setDrawnOmen(pool[idx]);
  };

  const copyText = async (text: string, notice: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
      } catch {
        // ignore
      }
      document.body.removeChild(ta);
    }
    audioFX.playTick();
    showToast(notice);
  };

  const handleWipeAllPuzzlesTap = () => {
    if (!confirmWipe) {
      audioFX.playWarningTick();
      setConfirmWipe(true);
      return;
    }
    setConfirmWipe(false);
    PUZZLE_REGISTRY.forEach((p) => clearPuzzleSession(p.slug));
    PHYSICAL_PUZZLES.forEach((p) => clearPuzzleSession(p.slug));
    setWipeNotice(`已清除本機 ${PUZZLE_REGISTRY.length + PHYSICAL_PUZZLES.length} 題測試紀錄`);
    audioFX.playTick();
  };

  const buildVaultExistingNames = (): Record<string, string> => {
    const existingNames: Record<string, string> = {};
    for (const [serial, name] of Object.entries(basePlayerNames)) {
      const clean = name.trim();
      if (clean) existingNames[serial] = clean;
    }
    return existingNames;
  };

  const handleSyncOfficialFactionsTap = async () => {
    if (!isGmView || maintenanceBusy) return;
    if (!confirmSyncFactions) {
      audioFX.playWarningTick();
      setConfirmSyncFactions(true);
      return;
    }
    setConfirmSyncFactions(false);
    setMaintenanceBusy(true);
    setMaintenanceNotice('');
    const res = await randomizeAndSyncFactionsToCloud({
      playerCount: draftVaultPlayerCount,
      existingNames: buildVaultExistingNames(),
      nowMs: Date.now() + serverTimeOffsetRef.current,
    });
    setMaintenanceBusy(false);
    if (!res.ok) {
      audioFX.playError();
      setMaintenanceNotice(`❌ ${res.error}`);
      return;
    }
    audioFX.playVictory();
    setMaintenanceNotice(
      `✅ 已隨機派發 ${res.count} 位玩家陣營（🔵 藍 ${res.blueCount} 人 ／ 🔴 紅 ${res.redCount} 人）並同步至保密庫！`,
    );
    showToast(`已隨機派發 ${res.count} 位陣營保密庫`);
  };

  const handleResizeVaultPlayerCount = async () => {
    if (!isGmView || maintenanceBusy) return;
    setConfirmSyncFactions(false);
    setMaintenanceBusy(true);
    setMaintenanceNotice('');
    const res = await updatePlayerCountPreservingFactionsInCloud({
      playerCount: draftVaultPlayerCount,
      existingFactions: vaultFactions,
      existingNames: buildVaultExistingNames(),
      nowMs: Date.now() + serverTimeOffsetRef.current,
    });
    setMaintenanceBusy(false);
    if (!res.ok) {
      audioFX.playError();
      setMaintenanceNotice(`❌ ${res.error}`);
      return;
    }
    audioFX.playVictory();
    setMaintenanceNotice(
      `✅ 已調整總人數至 ${res.playerCount} 人（保留既有陣營，補齊 ${res.addedCount} 人、移除 ${res.removedCount} 筆）→ 藍 ${res.blueCount} ／ 紅 ${res.redCount}。`,
    );
    showToast(`已調整總人數為 ${res.playerCount} 人`);
  };

  const handleCopyVaultFactionRoster = async () => {
    const blues = vaultFactions.filter((f) => f.faction === 'blue').map((f) => f.cardSerial);
    const reds = vaultFactions.filter((f) => f.faction === 'red').map((f) => f.cardSerial);
    const neutrals = vaultFactions.filter((f) => f.faction === 'neutral').map((f) => f.cardSerial);
    const text =
      `《聖誕極地山村》陣營對照名單（共 ${activePlayerCount} 人｜藍 ${blues.length}：紅 ${reds.length}${neutrals.length > 0 ? `：中立 ${neutrals.length}` : ''}）\n` +
      `🔵 藍隊 (${blues.length})：${blues.join(', ') || '無'}\n` +
      `🔴 紅隊 (${reds.length})：${reds.join(', ') || '無'}\n` +
      (neutrals.length > 0 ? `⚪ 中立免指認 (${neutrals.length})：${neutrals.join(', ')}\n` : '') +
      `\n` +
      vaultFactions
        .map(
          (f) =>
            `${f.cardSerial}號 ${f.playerName}：${
              f.faction === 'blue' ? '🔵藍' : f.faction === 'red' ? '🔴紅' : '⚪中立'
            }`,
        )
        .join('\n');
    await copyText(text, '已複製陣營對照名單！');
  };

  const handleToggleVaultFaction = async (entry: GmFactionEntry) => {
    if (!isGmView || maintenanceBusy) return;
    setMaintenanceBusy(true);
    const cleanName = basePlayerNames[entry.cardSerial]?.trim() || `村民 ${entry.cardSerial}`;
    const nextFaction = cycleNextGmFaction(entry.faction, entry.cardSerial === robinCardSerial);
    const res = await savePlayerFactionInCloud(
      entry.cardSerial,
      cleanName,
      nextFaction,
      Date.now() + serverTimeOffsetRef.current,
    );
    setMaintenanceBusy(false);
    if (!res.ok) {
      audioFX.playError();
      setMaintenanceNotice(`❌ ${res.error}`);
      return;
    }
    audioFX.playTick();
  };

  const handleSelectRobinCard = async (nextVal: string) => {
    if (!isGmView || robinBusy) return;
    setRobinBusy(true);
    setMaintenanceNotice('');
    const prevRobin = robinCardSerial;
    const res = await setGmRobinCardInCloud(nextVal || null);
    if (!res.ok) {
      setRobinBusy(false);
      audioFX.playError();
      setMaintenanceNotice(`❌ ${res.error}`);
      return;
    }

    let restoredNote = '';
    if (prevRobin && prevRobin !== res.cardSerial) {
      const prevEntry = vaultFactions.find((f) => f.cardSerial === prevRobin);
      if (!prevEntry || prevEntry.faction === 'neutral') {
        const restoredFaction: 'red' | 'blue' = getOfficialVillagerSerialsByFaction(
          'blue',
          MAX_PLAYER_COUNT,
        ).includes(prevRobin)
          ? 'blue'
          : 'red';
        const prevName =
          basePlayerNames[prevRobin]?.trim() || prevEntry?.playerName || `村民 ${prevRobin}`;
        const restoreRes = await savePlayerFactionInCloud(
          prevRobin,
          prevName,
          restoredFaction,
          Date.now() + serverTimeOffsetMs,
        );
        restoredNote = restoreRes.ok
          ? `；已將前任 ${prevRobin} 號還原為${restoredFaction === 'blue' ? '藍隊' : '紅隊'}`
          : `；但前任 ${prevRobin} 號還原陣營失敗：${restoreRes.error}`;
      }
    }

    if (res.cardSerial) {
      const boundName = basePlayerNames[res.cardSerial]?.trim();
      const label = boundName ? `${boundName}（${res.cardSerial} 號）` : `${res.cardSerial} 號`;
      const facRes = await savePlayerFactionInCloud(
        res.cardSerial,
        boundName || `村民 ${res.cardSerial}`,
        'neutral',
        Date.now() + serverTimeOffsetMs,
      );
      setRobinBusy(false);
      audioFX.playVictory();
      if (facRes.ok) {
        setMaintenanceNotice(
          `✅ 已指派 ${label} 為紅毛羅賓捉人權限（#/robin），並自動設為「⚪ 中立（免被陣營指認）」${restoredNote}。`,
        );
        showToast(`已指派 ${label} 為紅毛羅賓（中立免指認）`);
      } else {
        setMaintenanceNotice(
          `✅ 已指派 ${label} 為紅毛羅賓捉人權限（#/robin），但自動設為中立失敗：${facRes.error}${restoredNote}`,
        );
        showToast(`已指派 ${label} 為紅毛羅賓`);
      }
    } else {
      setRobinBusy(false);
      audioFX.playVictory();
      setMaintenanceNotice(`✅ 已停用紅毛羅賓捉人權限${restoredNote}。`);
      showToast('已停用紅毛羅賓捉人權限');
    }
  };

  const handleFullGameResetTap = async () => {
    if (!isGmView || maintenanceBusy) return;
    if (!confirmResetAllGame) {
      audioFX.playWarningTick();
      setConfirmResetAllGame(true);
      return;
    }
    setConfirmResetAllGame(false);
    setMaintenanceBusy(true);
    setMaintenanceNotice('');
    const now = Date.now() + serverTimeOffsetRef.current;
    const freshClock: LiveClockState = createInitialClockState();

    const failedDetails: string[] = [];

    // Step A: Broadcast resetEpochMs first so online player devices wipe local caches before cloud deletions run
    if (syncConfigured) {
      try {
        const liveRes = await publishCloudLiveState({
          twistUnlocked: false,
          twistUpdatedAtMs: now,
          clock: freshClock,
          updatedAtMs: now,
          updatedBy: '總控',
          resetEpochMs: now,
        });
        if (!liveRes.ok) {
          failedDetails.push(`全域狀態廣播：${liveRes.error}`);
        }
      } catch (err) {
        failedDetails.push(`全域狀態廣播：${err instanceof Error ? err.message : String(err)}`);
      }
    }

    // Step B: Run all 16 cloud cleanup tasks with labeled diagnostics
    const labeledTasks: Array<[string, Promise<unknown>]> = [
      ['玩家綁定', clearAllPlayerBindingsInCloud()],
      ['陣營指認與名單', clearAllSnitchSubmissionsInCloud()],
      ['據點結界控制', resetCloudAreaControl({ updatedAtMs: now, updatedBy: '總控' })],
      ['據點投幣冷卻與紀錄', resetBaseSystemInCloud()],
      ['煤炭卡發放紀錄', clearAllCoalGrantsInCloud()],
      ['砸瓦魯多加時', clearAllPuzzleExtensionsInCloud()],
      ['通關入庫碼', clearAllStaffCluePassesInCloud()],
      ['道具使用次數', resetAllItemUsageInCloud(now)],
      ['煙囪屋拍賣', clearAllDuskAuctionsInCloud()],
      ['公告欄', clearAllAnnouncementsInCloud()],
      ['個人線索解鎖', clearAllPlotUnlocksInCloud()],
      ['兌獎紀錄', clearAllPrizeRedemptionsInCloud()],
      ['終端暗號領取', clearAllRiddleClaimsInCloud()],
      ['現場事件總帳', clearAllGameLedgerInCloud()],
      ['玩家計分', clearAllPlayerScoresInCloud()],
      ['幕後劇本領取', clearAllSecretScriptClaimsInCloud()],
      ['多回合時間表', clearGameScheduleInCloud(now, '總控')],
    ];

    const results = await Promise.allSettled(labeledTasks.map(([, p]) => p));
    onRelockTwist();
    clockRef.current = freshClock;
    onChangeClock(freshClock);
    clearAllLocalPlayerCaches();
    try {
      localStorage.setItem(LAST_RESET_EPOCH_KEY, String(now));
      const gmKeysToRemove = [
        LOCAL_SCHEDULE_FALLBACK_KEY,
        'polar_gm_dusk_auctions_v2',
        'polar_gm_dusk_active_night_v1',
        'polar_gm_checkpoints_v1',
        'polar_gm_area_log_v1',
        'polar_gm_total_stickers_v1',
        'polar_gm_cp_stickers_v1',
        'polar_gm_area_mode_v1',
        'polar_gm_area_decree_v1',
        'polar_gm_area_decree_target_v1',
        'polar_gm_area_filter_v1',
        GM_DRAWN_OMEN_KEY,
      ];
      for (const key of gmKeysToRemove) {
        localStorage.removeItem(key);
      }
    } catch {
      // ignore
    }
    PUZZLE_REGISTRY.forEach((p) => clearPuzzleSession(p.slug));
    PHYSICAL_PUZZLES.forEach((p) => clearPuzzleSession(p.slug));
    setRestoreRevision((n) => n + 1);

    results.forEach((r, idx) => {
      const label = labeledTasks[idx][0];
      if (r.status === 'rejected') {
        const msg = r.reason instanceof Error ? r.reason.message : String(r.reason);
        failedDetails.push(`${label}：${msg}`);
      } else if (
        r.value &&
        typeof r.value === 'object' &&
        'ok' in r.value &&
        !(r.value as { ok?: boolean }).ok
      ) {
        const errText =
          'error' in r.value && typeof (r.value as { error?: unknown }).error === 'string'
            ? (r.value as { error: string }).error
            : '未知錯誤';
        failedDetails.push(`${label}：${errText}`);
      }
    });

    setMaintenanceBusy(false);
    if (failedDetails.length > 0) {
      audioFX.playError();
      setMaintenanceNotice(
        `⚠️ 已執行重設，但以下 ${failedDetails.length} 項雲端清理未完成：${failedDetails.join('；')}。請確認總控登入與安全規則。`,
      );
    } else {
      audioFX.playVictory();
      setMaintenanceNotice(
        '✅ 已完成開局前全場重設！玩家綁定、煤炭卡、砸瓦魯多加時、陣營指認／坐監、據點與投幣冷卻、拍賣、公告、兌獎、線索解鎖、暗號領取與道具使用次數均已清空／歸零，並已恢復為 R1 未反轉狀態（完整保留 296 張道具卡、陣營底牌（姓名已重置為預設村民編號）、題庫與 /workspace 檔案）。',
      );
      showToast('已完成開局前全場遊戲資料重設');
    }
  };

  const handleCopyBackupSnapshot = async () => {
    try {
      const data: Record<string, string | null> = {};
      for (const key of GM_BACKUP_KEYS) {
        data[key] = localStorage.getItem(key);
      }
      const payload = {
        app: 'polar-village-gm',
        version: 1,
        exportedAt: new Date().toISOString(),
        data,
      };
      await copyText(JSON.stringify(payload, null, 2), '已複製控場 JSON 備份快照！');
      setBackupError('');
      setBackupNotice('✅ 已複製完整控場快照！');
    } catch {
      setBackupError('無法產生備份快照，請稍後再試。');
    }
  };

  const handleRestoreBackupTap = () => {
    const raw = backupJsonInput.trim();
    if (!raw) {
      setBackupError('請先貼上先前複製的備份 JSON 快照。');
      return;
    }
    let parsed: { data?: Record<string, unknown> } | null = null;
    try {
      parsed = JSON.parse(raw) as { data?: Record<string, unknown> };
    } catch {
      setBackupError('JSON 格式有誤，請確認有完整貼上備份內容。');
      return;
    }
    if (!parsed || typeof parsed !== 'object' || !parsed.data || typeof parsed.data !== 'object') {
      setBackupError('找不到有效的備份資料欄位（data）。');
      return;
    }
    if (!confirmRestore) {
      audioFX.playWarningTick();
      setConfirmRestore(true);
      setBackupError('');
      return;
    }
    setConfirmRestore(false);
    setBackupError('');
    let restoredCount = 0;
    for (const key of GM_BACKUP_KEYS) {
      if (!(key in parsed.data)) continue;
      const val = parsed.data[key];
      if (val === null) {
        localStorage.removeItem(key);
      } else if (typeof val === 'string') {
        localStorage.setItem(key, val);
        restoredCount += 1;
      }
    }
    const nextClock = loadLiveClock();
    clockRef.current = nextClock;
    onChangeClock(nextClock);
    setRemainingSec(computeRemainingSec(nextClock, Date.now() + serverTimeOffsetRef.current));
    if (localStorage.getItem('polar_village_twist_unlocked') === '1') {
      onUnlockTwist();
    } else {
      onRelockTwist();
    }
    setDrawnOmen(loadSavedOmen());
    setRestoreRevision((n) => n + 1);
    setBackupJsonInput('');
    setBackupNotice(`✅ 已還原 ${restoredCount} 項控場資料！`);
    audioFX.playVictory();
  };

  // ==================== LOGIN GATE ====================
  if (!unlocked) {
    return (
      <div className="relative z-10 max-w-md mx-auto px-4 pt-10 pb-10">
        <div className="rounded-2xl pv-gold-card pv-hero-plaque p-6 space-y-4">
          <div className="text-center space-y-2">
            <div className="w-12 h-12 mx-auto rounded-2xl pv-well border border-gold-400/40 flex items-center justify-center text-gold-300">
              <Lock className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="text-[11px] font-mono font-bold text-gold-300/90 tracking-[0.2em]">
              工作人員專用入口
            </div>
            <h1 className="font-serif text-xl sm:text-2xl font-extrabold text-gold-200 tracking-wide whitespace-nowrap">
              工作人員控場台
            </h1>
            <ChristmasGarlandDivider />
            <p className="text-xs text-[#b8d1c6] leading-relaxed">
              僅限《聖誕極地山村》現場工作人員使用。請輸入工作人員密碼進入控場介面（登入後保留 12 小時）。
            </p>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              tryLogin();
            }}
            className="flex gap-2"
          >
            <input
              type="password"
              inputMode="numeric"
              autoComplete="current-password"
              enterKeyHint="done"
              maxLength={8}
              disabled={loginCdLeftSec > 0}
              aria-label="工作人員密碼"
              aria-invalid={pinErr ? 'true' : undefined}
              value={pin}
              onChange={(e) => {
                setPin(e.target.value);
                if (pinErr) setPinErr(false);
              }}
              placeholder={loginCdLeftSec > 0 ? `請等待 ${loginCdLeftSec} 秒…` : '請輸入工作人員密碼'}
              className="flex-1 min-w-0 min-h-[50px] px-3.5 py-2.5 rounded-xl pv-well border border-gold-500/40 font-mono text-base text-white tracking-[0.2em] placeholder:font-sans placeholder:tracking-normal placeholder:text-sm placeholder:text-[#658779] focus:outline-none focus:border-gold-300 disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={loginCdLeftSec > 0}
              className="min-h-[50px] px-5 py-2.5 rounded-xl pv-btn-brass font-extrabold text-sm whitespace-nowrap shrink-0 disabled:opacity-45"
            >
              {loginCdLeftSec > 0 ? `${loginCdLeftSec}s` : '登入'}
            </button>
          </form>
          {loginCdLeftSec > 0 ? (
            <div
              role="alert"
              className="rounded-xl bg-amber-950/75 border border-amber-400/45 px-3 py-2 text-xs font-bold text-amber-200 text-center"
            >
              ⏳ 密碼連續錯誤已達 3 次，請等待 <span className="font-mono tabular-nums">{loginCdLeftSec}</span> 秒後再試
            </div>
          ) : (
            pinErr && (
              <div
                role="alert"
                className="rounded-xl bg-crimson-900/75 border border-rose-400/50 px-3 py-2 text-xs font-semibold text-rose-200 text-center"
              >
                密碼錯誤，請向總控確認工作人員密碼
              </div>
            )
          )}
          <div className="pt-2 border-t border-white/10">
            <button
              type="button"
              onClick={() => {
                audioFX.playTick();
                if (onNavigate) {
                  onNavigate('#/jailer');
                } else {
                  window.location.hash = '#/jailer';
                }
              }}
              className="w-full min-h-[44px] px-3 py-2 rounded-xl pv-btn-ghost text-xs font-extrabold text-rose-200 border-rose-400/35"
            >
              🔒 獄卒專用放監入口（#/jailer）→
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ==================== SHARED DERIVED VALUES ====================
  const parsedSeed = Number(answerSeed.replace(/[^0-9]/g, ''));
  const formatStepBroadcast = (step: TimelineStep): string => {
    const raw = step.phaseKind === 'twist' ? twistBroadcastText : step.broadcastTemplate;
    return clock.extendedDay40 && step.phaseKind === 'day'
      ? raw.replace(/30 分鐘/g, '40 分鐘')
      : raw;
  };
  const activeBroadcastText = formatStepBroadcast(activeStep);
  const nextBroadcastText = nextStep ? formatStepBroadcast(nextStep) : null;
  const clockProgressPct =
    fullStepSec > 0 ? Math.min(100, Math.max(0, (remainingSec / fullStepSec) * 100)) : 0;

  const activeDashboardSyncError = liveSyncError || cloudPlotError;

  const cloudStatusBadge = (() => {
    if (!syncConfigured) {
      return {
        label: '單機模式',
        dot: 'bg-[#8ea99d]',
        cls: 'bg-white/[0.06] border-white/20 text-[#bdd6cb]',
      };
    }
    if (liveStatus === 'offline') {
      return {
        label: '離線重連中',
        dot: 'bg-rose-400 animate-pulse',
        cls: 'bg-crimson-950/85 border-rose-400/55 text-rose-200',
      };
    }
    if (cloudRole === 'command') {
      return {
        label: '總控已連線',
        dot: 'bg-emerald-400 pv-live-dot',
        cls: 'bg-emerald-950/80 border-emerald-400/50 text-emerald-200',
      };
    }
    if (cloudRole === 'jailer') {
      return {
        label: '獄卒已連線',
        dot: 'bg-amber-400 pv-live-dot',
        cls: 'bg-amber-950/80 border-amber-400/50 text-amber-200',
      };
    }
    if (cloudRole === 'staff') {
      return {
        label: '關主已連線',
        dot: 'bg-emerald-400 pv-live-dot',
        cls: 'bg-teal-950/80 border-emerald-400/50 text-emerald-200',
      };
    }
    return {
      label: '未登入雲端',
      dot: 'bg-sky-400 animate-pulse',
      cls: 'bg-sky-950/80 border-sky-400/50 text-sky-200',
    };
  })();

  const frontlinePhaseMode: 'day' | 'dusk' | 'night' =
    activeStep.phaseKind === 'dusk'
      ? 'dusk'
      : activeStep.phaseKind === 'night'
      ? 'night'
      : 'day';

  const frontlinePrimaryModules: readonly NonNullable<FrontlineSectionId>[] = isJailerView
    ? ['jail', 'itemCheck']
    : frontlinePhaseMode === 'dusk'
    ? ['dusk']
    : frontlinePhaseMode === 'night'
    ? ['jail', 'itemCheck']
    : ['coinBet', 'answers'];

  const frontlineAllModules: readonly NonNullable<FrontlineSectionId>[] = isJailerView
    ? ['jail', 'itemCheck', 'dusk', 'answers', 'coalGrant']
    : ['coinBet', 'answers', 'jail', 'itemCheck', 'dusk', 'coalGrant', 'snitchOverview'];

  const frontlineSecondaryModules = frontlineAllModules.filter(
    (id) => !frontlinePrimaryModules.includes(id),
  );

  const openFrontlineModule = (id: NonNullable<FrontlineSectionId>) => {
    setTab('rescue');
    setFrontlineOpenSection(id);
    if (!frontlinePrimaryModules.includes(id)) {
      setFrontlineMoreToolsOpen(true);
    }
  };

  const handleUniversalScanResult = (parsed: UniversalStaffScanResult) => {
    if (parsed.kind === 'player') {
      setScannedPlayerSerial(parsed.cardSerial);
      setScannedPlayerTick((t) => t + 1);
      openFrontlineModule('jail');
      showToast(`📷 已掃描玩家 #${parsed.cardSerial}，自動展開查詢！`);
      return;
    }
    if (parsed.kind === 'item') {
      setScannedItemCode(parsed.code);
      setScannedItemTick((t) => t + 1);
      openFrontlineModule('itemCheck');
      showToast(`📷 已掃描道具 ${parsed.code}，自動查詢狀態！`);
      return;
    }
    if (parsed.kind === 'checkpoint') {
      setStaffStationId(parsed.baseId);
      if (!isJailerView) {
        openFrontlineModule('coinBet');
      }
      showToast(`📷 已切換駐守至據點 ${parsed.baseId}！`);
      return;
    }
    if (parsed.kind === 'puzzle') {
      const needle = parsed.slugOrCode.toLowerCase();
      const hit = allDirectPuzzles.find(
        (item) =>
          item.slug.toLowerCase() === needle ||
          item.lookupCode.toLowerCase() === needle ||
          item.code.toLowerCase() === needle,
      );
      if (hit) {
        setDirectFilter('all');
        setDirectKey(hit.key);
        hideAnswerVeil();
        setFrontlineTasksTab('single');
        openFrontlineModule('answers');
        showToast(`📷 已切換至題目【${hit.code} ${hit.title}】！`);
        return;
      }
    }
    audioFX.playError();
    showToast(`無法辨識掃碼內容：${parsed.kind === 'unknown' ? parsed.raw.slice(0, 40) : ''}`);
  };

  const renderCloudLoginForm = (compact = false) => (
    <div className="space-y-2.5 text-xs">
      <div className="grid grid-cols-3 gap-1.5">
        {(
          [
            { label: '總控 GM', email: firebaseCfg.defaultStaffEmail },
            { label: '前線關主', email: defaultFieldStaffEmail },
            { label: '獄卒', email: defaultJailerEmail },
          ] as const
        ).map((acct) => {
          const active = cloudEmail.trim().toLowerCase() === acct.email.trim().toLowerCase();
          return (
            <button
              key={acct.label}
              type="button"
              onClick={() => {
                audioFX.playTick();
                setCloudEmail(acct.email);
                setCloudAuthError('');
              }}
              className={`min-h-[38px] px-2 py-1 rounded-xl border text-[11px] font-extrabold ${
                active ? 'pv-btn-brass' : 'pv-well border-white/15 text-[#cfe3da]'
              }`}
            >
              {acct.label}
            </button>
          );
        })}
      </div>
      <form onSubmit={(e) => void handleCloudSignIn(e)} className="space-y-2">
        {!compact && (
          <input
            type="email"
            autoComplete="username"
            value={cloudEmail}
            onChange={(e) => {
              setCloudEmail(e.target.value);
              setCloudAuthError('');
            }}
            placeholder="工作人員電郵"
            aria-label="雲端帳號電郵"
            className="w-full min-h-[44px] px-3 py-2 rounded-xl pv-well border border-gold-500/35 font-mono text-xs text-white"
          />
        )}
        <div className="flex gap-2">
          <input
            type="password"
            autoComplete="current-password"
            value={cloudPassword}
            onChange={(e) => {
              setCloudPassword(e.target.value);
              setCloudAuthError('');
            }}
            placeholder={`輸入 ${cloudEmail.split('@')[0]} 密碼`}
            aria-label="雲端登入密碼"
            className="flex-1 min-w-0 min-h-[44px] px-3 py-2 rounded-xl pv-well border border-gold-500/35 text-xs text-white placeholder:text-[#78978a]"
          />
          <button
            type="submit"
            disabled={cloudAuthBusy}
            className="min-h-[44px] px-4 py-2 rounded-xl pv-btn-brass font-extrabold text-xs whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            {cloudAuthBusy ? '登入中…' : '登入雲端'}
          </button>
        </div>
      </form>
      {cloudAuthError && (
        <div role="alert" className="text-rose-200 font-bold text-[11px] text-center">
          {cloudAuthError}
        </div>
      )}
    </div>
  );

  // ==================== MAIN CONSOLE ====================
  return (
    <div className="relative z-10 max-w-lg mx-auto px-3.5 pt-3.5 pb-10 space-y-3">
      {/* 1. Clean Top Header Bar */}
      <header
        className={`rounded-2xl ${twistUnlocked ? 'pv-twist-card' : 'pv-gold-card'} px-3.5 py-3 flex items-center justify-between gap-2`}
      >
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-1.5 flex-wrap">
            <h1 className="font-serif text-[15px] font-extrabold text-gold-200 leading-tight tracking-wide whitespace-nowrap">
              {isGmView ? '總控指揮台' : isJailerView ? '獄卒控場台' : '前線工作人員台'}
            </h1>
            <span className="px-2 py-0.5 rounded-full bg-gold-400/15 border border-gold-400/45 text-[10px] font-extrabold text-gold-200 whitespace-nowrap">
              {activeRoleShortTag}
            </span>
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[10px] font-extrabold ${cloudStatusBadge.cls}`}>
              <span aria-hidden="true" className={`w-1.5 h-1.5 rounded-full shrink-0 ${cloudStatusBadge.dot}`} />
              <span>{cloudStatusBadge.label}</span>
            </span>
            <span className="font-mono tabular-nums text-[10.5px] font-bold text-[#c7ddd3]">
              {currentStepPill} · {formatMMSS(remainingSec * 1000)}
            </span>
          </div>
        </div>

        {/* Right Header Action: GM Gear Menu vs Frontline Minimal Account Button */}
        {isGmView ? (
          <button
            type="button"
            onClick={() => openGearModal('items')}
            aria-label="開啟總控設定選單"
            className="min-h-[44px] px-3 py-2 rounded-xl pv-btn-ghost border border-gold-400/45 text-gold-200 text-xs font-extrabold flex items-center gap-1.5 shrink-0 active:scale-95 transition-transform"
          >
            <Settings className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>設定</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => openModal('account')}
            aria-label="帳號與登出"
            className="min-h-[44px] px-3 py-2 rounded-xl pv-btn-ghost border border-white/20 text-[#dcebe4] text-xs font-extrabold flex items-center gap-1.5 shrink-0 active:scale-95 transition-transform"
          >
            <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>登出</span>
          </button>
        )}
      </header>

      {/* Offline Role Switcher (Shown ONLY when Firebase env is unconfigured, for local preview/testing) */}
      {!syncConfigured && (
        <div className="rounded-xl pv-well border border-gold-500/25 px-2.5 py-2 flex items-center justify-between gap-2 text-[11px]">
          <span className="font-bold text-[#a7c2b6] shrink-0">單機預覽身分：</span>
          <div className="grid grid-cols-3 gap-1 flex-1">
            {(
              [
                { id: 'gm', label: '總控 GM' },
                { id: 'staff', label: '關主 staff' },
                { id: 'jailer', label: '獄卒 jailer' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={offlineRole === opt.id}
                onClick={() => {
                  audioFX.playTick();
                  setOfflineRole(opt.id);
                  if (opt.id !== 'gm') {
                    setTab((prev) => (prev === 'overview' ? 'rescue' : prev));
                    if (activeModal === 'settings') setActiveModal(null);
                  }
                }}
                className={`min-h-[32px] px-1.5 py-1 rounded-lg border text-[10.5px] font-extrabold ${
                  offlineRole === opt.id
                    ? 'bg-gold-400 text-pine-950 border-gold-200'
                    : 'bg-transparent border-white/15 text-[#bfd7cd]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Prominent Cloud Login Card when Firebase is configured but no staff account is signed in */}
      {syncConfigured && cloudRole === 'none' && (
        <section className="rounded-2xl pv-gold-card border border-sky-400/50 p-4 space-y-2.5">
          <div className="flex items-center gap-2 font-serif text-sm font-extrabold text-gold-200">
            <Cloud className="w-4 h-4 text-sky-300 shrink-0" aria-hidden="true" />
            <span>登入雲端工作人員帳號</span>
          </div>
          <p className="text-[11px] text-[#bfd7cd] leading-relaxed">
            請依您的崗位登入（總控 / 前線關主 / 獄卒）。未登入時僅提供唯讀救援工具與廣播稿。
          </p>
          {renderCloudLoginForm(true)}
        </section>
      )}

      {syncConfigured && activeDashboardSyncError && (
        <div
          role="alert"
          className="rounded-2xl border bg-crimson-950/85 border-rose-400/55 text-rose-100 px-3.5 py-2.5 text-xs font-bold leading-relaxed"
        >
          ⚠️ {activeDashboardSyncError}
        </div>
      )}

      {/* 2. Simplified Role-Scoped Navigation Tabs (GM: 3 tabs | Frontline: 2 tabs) */}
      <nav
        aria-label="控場主要分頁"
        className={`grid gap-1.5 p-1 rounded-2xl ${twistUnlocked ? 'pv-twist-well' : 'pv-well'} ${
          isGmView ? 'grid-cols-3' : 'grid-cols-2'
        }`}
      >
        {isGmView && (
          <button
            type="button"
            aria-current={tab === 'overview' ? 'page' : undefined}
            onClick={() => {
              audioFX.playTick();
              setTab('overview');
            }}
            className={`min-h-[48px] px-2 py-1.5 rounded-xl border text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all active:scale-95 ${
              tab === 'overview'
                ? 'bg-gold-400 text-pine-950 border-gold-200 shadow-sm'
                : 'border-transparent text-[#bdd6cb] hover:text-white hover:bg-white/[0.04]'
            }`}
          >
            <BarChart3 className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="whitespace-nowrap">戰況總覽</span>
          </button>
        )}
        <button
          type="button"
          aria-current={tab === 'rescue' ? 'page' : undefined}
          onClick={() => {
            audioFX.playTick();
            setTab('rescue');
          }}
          className={`min-h-[48px] px-2 py-1.5 rounded-xl border text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all active:scale-95 ${
            tab === 'rescue'
              ? 'bg-gold-400 text-pine-950 border-gold-200 shadow-sm'
              : 'border-transparent text-[#bdd6cb] hover:text-white hover:bg-white/[0.04]'
          }`}
        >
          <Wrench className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span className="whitespace-nowrap">現場救援與查驗</span>
        </button>
        <button
          type="button"
          aria-current={tab === 'broadcast' ? 'page' : undefined}
          onClick={() => {
            audioFX.playTick();
            setTab('broadcast');
          }}
          className={`min-h-[48px] px-2 py-1.5 rounded-xl border text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all active:scale-95 ${
            tab === 'broadcast'
              ? 'bg-gold-400 text-pine-950 border-gold-200 shadow-sm'
              : 'border-transparent text-[#bdd6cb] hover:text-white hover:bg-white/[0.04]'
          }`}
        >
          <Megaphone className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span className="whitespace-nowrap">公告與廣播</span>
        </button>
      </nav>

      {/* Global Toast */}
      {copyToast && (
        <div
          role="status"
          className="rounded-xl bg-emerald-950/95 border border-emerald-400/65 px-3.5 py-2.5 text-xs font-extrabold text-emerald-100 text-center shadow-lg pv-pop-in"
        >
          ✓ {copyToast}
        </div>
      )}

      {/* ==================== TAB 1 (GM ONLY): 戰況總覽 ==================== */}
      {isGmView && tab === 'overview' && (
        <section className="space-y-4">
          {/* 1A. Semi-Automatic Multi-Round Countdown Banner */}
          <div className="rounded-2xl pv-gold-card pv-hero-plaque p-4 space-y-3 text-center">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="font-bold text-gold-300 truncate">
                {activeStep.roundLabel}・第 {clock.stepIdx + 1}/{resolvedTimelineSteps.length} 步
              </span>
              <span
                className={`px-2 py-0.5 rounded-full border font-extrabold shrink-0 ${
                  twistUnlocked
                    ? 'bg-emerald-950/85 border-emerald-400/60 text-emerald-200'
                    : 'bg-black/40 border-amber-400/45 text-amber-200'
                }`}
              >
                {twistUnlocked ? '下半場已開啟' : '上半場'}
              </span>
            </div>

            <div className="font-serif text-lg font-extrabold text-gold-200 leading-tight">
              {activeStep.phaseLabel}
            </div>

            <div className="rounded-2xl pv-well px-4 py-3 space-y-2.5">
              <div
                className={`font-mono text-[48px] leading-none font-extrabold tabular-nums tracking-wider ${
                  remainingSec <= 60 && clock.running
                    ? 'text-rose-400 pv-urgent'
                    : remainingSec === 0
                    ? 'text-amber-300'
                    : 'text-[#f5f3ea]'
                }`}
              >
                {formatMMSS(remainingSec * 1000)}
              </div>
              <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                <div
                  className={`h-full transition-[width] duration-500 ease-linear ${
                    remainingSec <= 60
                      ? 'bg-gradient-to-r from-rose-500 to-amber-400'
                      : clock.running
                      ? 'bg-gradient-to-r from-emerald-400 to-gold-300'
                      : 'bg-gold-400/75'
                  }`}
                  style={{ width: `${clockProgressPct}%` }}
                />
              </div>
              {remainingSec === 0 && (
                <div className="text-[11px] font-bold text-amber-200">
                  ⏰ 時間已歸零（維持停住不自動跳轉，請確認後手動進入下一回合）
                </div>
              )}
            </div>

            {/* Running-clock 2-tap guard */}
            {pendingClockAction && (
              <div
                role="alert"
                className="rounded-xl bg-amber-950/90 border border-amber-400/70 px-3 py-2 text-left space-y-2 pv-pop-in"
              >
                <div className="flex items-start gap-1.5 text-xs font-bold text-amber-100">
                  <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>倒數進行中，再點一次確認切換（{pendingClockAction.label}）</span>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const action = pendingClockAction;
                      setPendingClockAction(null);
                      action.run();
                    }}
                    className="flex-1 min-h-[42px] rounded-xl bg-amber-400 text-pine-950 text-xs font-extrabold"
                  >
                    確認切換
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingClockAction(null)}
                    className="min-h-[42px] px-3.5 rounded-xl pv-btn-ghost text-xs font-bold"
                  >
                    取消
                  </button>
                </div>
              </div>
            )}

            {/* Primary Controls: -5m / Pause-Resume / +5m */}
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                disabled={!canControlGlobalProgress}
                onClick={() => adjustClockSeconds(-300)}
                className="min-h-[46px] px-2 rounded-xl pv-btn-ghost border border-gold-500/35 font-mono text-xs font-extrabold text-[#dceae3] disabled:opacity-40"
              >
                −5 分鐘
              </button>
              <button
                type="button"
                disabled={!canControlGlobalProgress}
                onClick={toggleClockRun}
                className={`min-h-[46px] px-2 rounded-xl font-extrabold text-xs flex items-center justify-center gap-1 disabled:opacity-40 ${
                  clock.running
                    ? 'bg-crimson-700 border border-rose-300 text-white'
                    : 'pv-btn-brass'
                }`}
              >
                {clock.running ? (
                  <>
                    <Pause className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>暫停計時</span>
                  </>
                ) : (
                  <>
                    <Play className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>恢復計時</span>
                  </>
                )}
              </button>
              <button
                type="button"
                disabled={!canControlGlobalProgress}
                onClick={() => adjustClockSeconds(300)}
                className="min-h-[46px] px-2 rounded-xl pv-btn-ghost border border-gold-500/35 font-mono text-xs font-extrabold text-[#dceae3] disabled:opacity-40"
              >
                +5 分鐘
              </button>
            </div>

            {/* Next Round + Compact Utilities */}
            <div className="flex gap-2">
              <button
                type="button"
                disabled={!canControlGlobalProgress || clock.stepIdx === 0}
                onClick={() =>
                  guardWhileRunning('prev', '切回上一段', () => commitSelectStep(clock.stepIdx - 1))
                }
                aria-label="上一段"
                className="min-h-[46px] w-12 rounded-xl pv-btn-ghost border border-white/15 flex items-center justify-center disabled:opacity-35 shrink-0"
              >
                <SkipBack className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                disabled={!canControlGlobalProgress || clock.stepIdx >= resolvedTimelineSteps.length - 1}
                onClick={() =>
                  guardWhileRunning('next', '進入下一回合', () => commitSelectStep(clock.stepIdx + 1))
                }
                className="flex-1 min-h-[46px] px-3 rounded-xl pv-btn-brass font-extrabold text-xs flex items-center justify-center gap-1.5 disabled:opacity-40"
              >
                <span>進入下一回合</span>
                <SkipForward className="w-4 h-4 shrink-0" aria-hidden="true" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1.5 text-[10.5px]">
              <button
                type="button"
                disabled={!canControlGlobalProgress}
                onClick={handleResetStepTap}
                className={`min-h-[38px] px-1 rounded-lg border font-bold flex items-center justify-center gap-1 disabled:opacity-40 ${
                  confirmClockReset
                    ? 'bg-crimson-700 border-amber-300 text-white'
                    : 'pv-btn-ghost text-gold-200'
                }`}
              >
                <RotateCcw className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span>{confirmClockReset ? '確認?' : '重設'}</span>
              </button>
              <button
                type="button"
                onClick={() => openModal('steps')}
                className="min-h-[38px] px-1 rounded-lg pv-btn-ghost text-[#cfe3da] font-bold"
              >
                📋 時段
              </button>
              <button
                type="button"
                onClick={() => openModal('omen')}
                className="min-h-[38px] px-1 rounded-lg pv-btn-ghost text-[#cfe3da] font-bold"
              >
                🌠 事件卡
              </button>
            </div>
          </div>

          {/* 1A-2. Prominent Mid-Game Twist Control Card (GM ONLY) */}
          <div className="rounded-2xl pv-gold-card border border-amber-400/55 p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="font-serif text-base font-extrabold text-gold-200 flex items-center gap-1.5">
                <span aria-hidden="true">⚡</span>
                <span>中場反轉・一鍵切換</span>
              </div>
              <span
                className={`px-2.5 py-0.5 rounded-full border text-[11px] font-extrabold shrink-0 ${
                  twistUnlocked
                    ? 'bg-emerald-950/85 border-emerald-400/60 text-emerald-200'
                    : 'bg-amber-950/85 border-amber-400/55 text-amber-200'
                }`}
              >
                {twistUnlocked ? '下半場已開啟' : '上半場・尚未反轉'}
              </span>
            </div>
            <p className="text-[11px] text-[#c7ddd3] leading-relaxed">
              開啟後將立即解鎖全場玩家手機的下半場劇情與「據點現況」，內建二次確認防誤觸（一般工作人員不可見）。
            </p>
            <button
              type="button"
              disabled={cloudSyncBusy || !canControlGlobalProgress}
              onClick={() => void handleGlobalTwistTap(!twistUnlocked)}
              className={`w-full min-h-[48px] px-4 py-2.5 rounded-xl font-extrabold text-sm border transition-colors active:scale-[0.98] disabled:opacity-45 ${
                confirmGlobalTwist
                  ? 'bg-amber-400 border-amber-200 text-pine-950 shadow-lg'
                  : twistUnlocked
                  ? 'bg-crimson-800 border-rose-400/65 text-white'
                  : 'pv-btn-brass'
              }`}
            >
              {confirmGlobalTwist
                ? '⚠️ 再點一次確認同步全場反轉'
                : twistUnlocked
                ? '🔒 切回上半場（鎖定據點現況）'
                : '⚡ 一鍵反轉（開啟下半場）'}
            </button>
            <button
              type="button"
              onClick={() => openModal('twist')}
              className="w-full min-h-[40px] px-3 py-1.5 rounded-xl pv-btn-ghost border border-gold-400/35 text-gold-200 text-xs font-extrabold flex items-center justify-center gap-1.5"
            >
              <QrCode className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>顯示反轉 QR 與廣播稿</span>
            </button>
            {cloudTwistError && (
              <div role="alert" className="rounded-xl bg-crimson-950/85 border border-rose-400/50 px-3 py-2 text-[11px] font-bold text-rose-100 text-center">
                {cloudTwistError}
              </div>
            )}
          </div>

          {/* 1B. Live Area Control Panel */}
          <AreaControlPanel
            key={restoreRevision}
            syncConfigured={syncConfigured}
            liveStatus={liveStatus}
            cloudRole={cloudRole}
            roleId="command"
            roleShortTag="總控"
            actorEmail={cloudUser?.email || cloudEmail}
            totalPlayers={activePlayerCount}
            serverTimeOffsetMs={serverTimeOffsetMs}
            onOpenCloudLogin={() => openGearModal('maintenance')}
            onToast={showToast}
          />

          {/* 1B-2. Chimney House Bed Overview, Statistics & Min-Bid Table (GM) */}
          <DuskAuctionPanel
            key={`dusk-${restoreRevision}`}
            syncConfigured={syncConfigured}
            liveStatus={liveStatus}
            cloudRole={cloudRole}
            roleId="command"
            roleShortTag="總控"
            totalPlayers={activePlayerCount}
            defaultEditorExpanded={false}
            serverTimeOffsetMs={serverTimeOffsetMs}
            onOpenCloudLogin={() => openGearModal('maintenance')}
            onToast={showToast}
          />

          {/* 1C. Snitch & Player Jail Status Overview (NO personal scores; Command GM can force-jail & release) */}
          <GmSnitchPanel
            syncConfigured={syncConfigured}
            liveStatus={liveStatus}
            cloudRole={cloudRole}
            roleShortTag="總控"
            serverTimeOffsetMs={serverTimeOffsetMs}
            playerPlotRecords={playerPlotRecords}
            robinCardSerial={robinCardSerial}
            hideMaintenanceSection
            onOpenCloudLogin={() => openGearModal('maintenance')}
            onNavigate={onNavigate}
            onToast={showToast}
          />
        </section>
      )}

      {/* ==================== TAB 2 (ALL ROLES): 現場救援與查驗 ==================== */}
      {tab === 'rescue' && (
        <section className="space-y-3.5">
          {isFrontlineView ? (
            <div className="space-y-3">
              {/* Sticky One-Handed Thumb Bar + Universal Scanner */}
              <div className="sticky top-1 z-20 rounded-2xl bg-[#071a13]/95 backdrop-blur-md border border-gold-400/45 p-2 shadow-xl space-y-2">
                <div className={`grid ${isJailerView ? 'grid-cols-4' : 'grid-cols-5'} gap-1.5`}>
                  <button
                    type="button"
                    onClick={() => {
                      audioFX.playTick();
                      setUniversalScanOpen(true);
                    }}
                    className="min-h-[48px] px-1 py-1.5 rounded-xl pv-btn-brass flex flex-col items-center justify-center gap-0.5 text-[10.5px] font-extrabold active:scale-95 transition-transform"
                  >
                    <Camera className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>掃碼</span>
                  </button>
                  {!isJailerView && (
                    <button
                      type="button"
                      onClick={() => {
                        audioFX.playTick();
                        openFrontlineModule('coinBet');
                      }}
                      className={`min-h-[48px] px-1 py-1.5 rounded-xl border flex flex-col items-center justify-center gap-0.5 text-[10.5px] font-extrabold active:scale-95 transition-transform ${
                        frontlineOpenSection === 'coinBet'
                          ? 'bg-gold-400/25 border-gold-300 text-gold-100'
                          : 'pv-well border-white/15 text-[#d7e9e1]'
                      }`}
                    >
                      <Coins className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
                      <span>投幣</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      audioFX.playTick();
                      openFrontlineModule('answers');
                    }}
                    className={`min-h-[48px] px-1 py-1.5 rounded-xl border flex flex-col items-center justify-center gap-0.5 text-[10.5px] font-extrabold active:scale-95 transition-transform ${
                      frontlineOpenSection === 'answers'
                        ? 'bg-gold-400/25 border-gold-300 text-gold-100'
                        : 'pv-well border-white/15 text-[#d7e9e1]'
                    }`}
                  >
                    <QrCode className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
                    <span>查題/QR</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      audioFX.playTick();
                      openFrontlineModule('jail');
                    }}
                    className={`min-h-[48px] px-1 py-1.5 rounded-xl border flex flex-col items-center justify-center gap-0.5 text-[10.5px] font-extrabold active:scale-95 transition-transform ${
                      frontlineOpenSection === 'jail'
                        ? 'bg-crimson-900/80 border-rose-300 text-rose-100'
                        : 'pv-well border-white/15 text-[#d7e9e1]'
                    }`}
                  >
                    <Lock className="w-4 h-4 text-rose-300 shrink-0" aria-hidden="true" />
                    <span>{isJailerView ? '放監' : '捉人'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      audioFX.playTick();
                      openFrontlineModule('dusk');
                    }}
                    className={`min-h-[48px] px-1 py-1.5 rounded-xl border flex flex-col items-center justify-center gap-0.5 text-[10.5px] font-extrabold active:scale-95 transition-transform ${
                      frontlineOpenSection === 'dusk'
                        ? 'bg-gold-400/25 border-gold-300 text-gold-100'
                        : 'pv-well border-white/15 text-[#d7e9e1]'
                    }`}
                  >
                    <span className="text-sm leading-none" aria-hidden="true">🏠</span>
                    <span>床位</span>
                  </button>
                </div>

                {/* Station Binding + Phase-Aware Mode Toggle */}
                <div className="flex items-center justify-between gap-2 flex-wrap pt-1 border-t border-white/10">
                  <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-gold-300 shrink-0 mr-0.5">
                      <MapPin className="w-3 h-3" aria-hidden="true" />
                      駐守：
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        audioFX.playTick();
                        setStaffStationId(null);
                      }}
                      className={`min-h-[28px] px-2 rounded-lg text-[10.5px] font-extrabold border shrink-0 ${
                        staffStationId === null
                          ? 'bg-gold-400 text-pine-950 border-gold-200'
                          : 'bg-pine-950/70 text-[#b7cfc4] border-white/15'
                      }`}
                    >
                      機動
                    </button>
                    {([1, 2, 3, 4, 5] as const).map((bid) => (
                      <button
                        key={bid}
                        type="button"
                        onClick={() => {
                          audioFX.playTick();
                          setStaffStationId(bid);
                        }}
                        className={`min-h-[28px] px-2 rounded-lg font-mono text-[10.5px] font-extrabold border shrink-0 ${
                          staffStationId === bid
                            ? 'bg-gold-400 text-pine-950 border-gold-200'
                            : 'bg-pine-950/70 text-[#b7cfc4] border-white/15'
                        }`}
                      >
                        #{bid}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      audioFX.playTick();
                      setFrontlineShowAllTools((v) => !v);
                    }}
                    className="min-h-[28px] px-2 rounded-lg pv-well border border-emerald-400/40 text-[10px] font-extrabold text-emerald-200 shrink-0"
                  >
                    {frontlineShowAllTools
                      ? '📂 全部展開中（切換精簡）'
                      : `${
                          frontlinePhaseMode === 'dusk'
                            ? '🌆 黃昏精簡'
                            : frontlinePhaseMode === 'night'
                            ? '🌙 夜間精簡'
                            : '☀️ 日間精簡'
                        }（點看全部）`}
                  </button>
                </div>
              </div>

              {/* Consolidated Frontline Module Renderer */}
              {(() => {
                const renderFrontlineCard = (moduleId: NonNullable<FrontlineSectionId>) => {
                  const isOpen = frontlineOpenSection === moduleId;
                  const toggle = () => {
                    audioFX.playTick();
                    if (moduleId === 'answers' && isOpen) {
                      hideAnswerVeil();
                    }
                    setFrontlineOpenSection((prev) => (prev === moduleId ? null : moduleId));
                  };

                  if (moduleId === 'coinBet' && !isJailerView) {
                    return (
                      <div key="coinBet" className="rounded-2xl pv-gold-card overflow-hidden">
                        <button
                          type="button"
                          aria-expanded={isOpen}
                          onClick={toggle}
                          className="w-full min-h-[56px] px-4 py-3 flex items-center justify-between gap-2 text-left active:bg-white/[0.04] transition-colors"
                        >
                          <div className="min-w-0">
                            <div className="font-serif text-[15px] font-extrabold text-gold-200 flex items-center gap-2">
                              <Coins className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
                              <span>
                                組隊投幣與據點結界
                                {staffStationId ? `（駐守據點 #${staffStationId}）` : ''}
                              </span>
                            </div>
                            <div className="text-[11px] text-[#b7cfc4] mt-0.5 truncate">
                              玩家自助排隊一鍵確認、單手九宮格投幣、底部折疊據點微調
                            </div>
                          </div>
                          {isOpen ? (
                            <ChevronUp className="w-5 h-5 text-gold-300 shrink-0" aria-hidden="true" />
                          ) : (
                            <ChevronDown className="w-5 h-5 text-gold-300 shrink-0" aria-hidden="true" />
                          )}
                        </button>
                        {isOpen && (
                          <div className="px-2.5 pb-3 pt-1 border-t border-white/10 pv-pop-in space-y-2.5">
                            <TeamCoinBetPanel
                              syncConfigured={syncConfigured}
                              cloudRole={cloudRole}
                              roleShortTag={activeRoleShortTag}
                              actorEmail={cloudUser?.email || cloudEmail}
                              serverTimeOffsetMs={serverTimeOffsetMs}
                              totalPlayers={activePlayerCount}
                              config={baseConfig}
                              cooldowns={baseCooldowns}
                              jailStatusMap={baseJailStatus}
                              playerNamesMap={basePlayerNames}
                              checkpointNamesMap={checkpointCopyMap}
                              preferredBaseId={staffStationId}
                              onToast={showToast}
                            />
                            <div className="rounded-xl pv-well border border-gold-500/30 overflow-hidden">
                              <button
                                type="button"
                                aria-expanded={frontlineAreaOverrideOpen}
                                onClick={() => {
                                  audioFX.playTick();
                                  setFrontlineAreaOverrideOpen((v) => !v);
                                }}
                                className="w-full min-h-[44px] px-3 py-2 flex items-center justify-between gap-2 text-left text-xs font-extrabold text-gold-200"
                              >
                                <span>📍 據點結界即時總覽與微調（異常修正）</span>
                                {frontlineAreaOverrideOpen ? (
                                  <ChevronUp className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
                                ) : (
                                  <ChevronDown className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
                                )}
                              </button>
                              {frontlineAreaOverrideOpen && (
                                <div className="px-2.5 pb-2.5 pt-1 border-t border-white/10">
                                  <AreaControlPanel
                                    key={`area-front-${restoreRevision}`}
                                    syncConfigured={syncConfigured}
                                    liveStatus={liveStatus}
                                    cloudRole={cloudRole}
                                    roleId={roleId}
                                    roleShortTag={activeRoleShortTag}
                                    actorEmail={cloudUser?.email || cloudEmail}
                                    totalPlayers={activePlayerCount}
                                    serverTimeOffsetMs={serverTimeOffsetMs}
                                    frontlineSafeMode
                                    onOpenCloudLogin={() => openModal('account')}
                                    onToast={showToast}
                                  />
                                </div>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  }

                  if (moduleId === 'answers' && selectedDirectPuzzle) {
                    return (
                      <div key="answers" className="rounded-2xl pv-gold-card overflow-hidden">
                        <button
                          type="button"
                          aria-expanded={isOpen}
                          onClick={toggle}
                          className="w-full min-h-[56px] px-4 py-3 flex items-center justify-between gap-2 text-left active:bg-white/[0.04] transition-colors"
                        >
                          <div className="min-w-0">
                            <div className="font-serif text-[15px] font-extrabold text-gold-200 flex items-center gap-2">
                              <span aria-hidden="true">🔍</span>
                              <span>題目答案與 QR 速查</span>
                            </div>
                            <div className="text-[11px] text-[#b7cfc4] mt-0.5 truncate">
                              共 {allDirectPuzzles.length} 題（單題防偷看答案、大圖 QR 與全部題目列印總表合一）
                            </div>
                          </div>
                          {isOpen ? (
                            <ChevronUp className="w-5 h-5 text-gold-300 shrink-0" aria-hidden="true" />
                          ) : (
                            <ChevronDown className="w-5 h-5 text-gold-300 shrink-0" aria-hidden="true" />
                          )}
                        </button>
                        {isOpen && (
                          <div className="px-3 pb-3 pt-2 border-t border-white/10 pv-pop-in space-y-2.5">
                            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl pv-well">
                              <button
                                type="button"
                                onClick={() => {
                                  audioFX.playTick();
                                  setFrontlineTasksTab('single');
                                }}
                                className={`min-h-[38px] rounded-lg text-xs font-extrabold transition-colors ${
                                  frontlineTasksTab === 'single'
                                    ? 'bg-gold-400 text-pine-950'
                                    : 'text-[#c2dad0]'
                                }`}
                              >
                                🔍 單題答案＋大圖 QR
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  audioFX.playTick();
                                  setFrontlineTasksTab('allQr');
                                }}
                                className={`min-h-[38px] rounded-lg text-xs font-extrabold transition-colors ${
                                  frontlineTasksTab === 'allQr'
                                    ? 'bg-gold-400 text-pine-950'
                                    : 'text-[#c2dad0]'
                                }`}
                              >
                                📱 全部 QR 總表與列印
                              </button>
                            </div>
                            {frontlineTasksTab === 'allQr' && (
                              <QrOverviewPanel
                                actorLabel={activeRoleShortTag || '關主'}
                                serverTimeOffsetMs={serverTimeOffsetMs}
                                onToast={showToast}
                              />
                            )}
                          </div>
                        )}
                      </div>
                    );
                  }

                  if (moduleId === 'jail') {
                    return (
                      <div key="jail" className="rounded-2xl pv-gold-card overflow-hidden">
                        <button
                          type="button"
                          aria-expanded={isOpen}
                          onClick={toggle}
                          className="w-full min-h-[56px] px-4 py-3 flex items-center justify-between gap-2 text-left active:bg-white/[0.04] transition-colors"
                        >
                          <div className="min-w-0">
                            <div className="font-serif text-[15px] font-extrabold text-gold-200 flex items-center gap-2">
                              <span aria-hidden="true">🔒</span>
                              <span>玩家編號查詢與強制坐監</span>
                            </div>
                            <div className="text-[11px] text-[#b7cfc4] mt-0.5 truncate">
                              {isJailerView
                                ? '支援掃碼／單手九宮格查玩家、強制坐監與專屬放監'
                                : '支援掃碼／單手九宮格查詢玩家編號與強制坐監'}
                            </div>
                          </div>
                          {isOpen ? (
                            <ChevronUp className="w-5 h-5 text-gold-300 shrink-0" aria-hidden="true" />
                          ) : (
                            <ChevronDown className="w-5 h-5 text-gold-300 shrink-0" aria-hidden="true" />
                          )}
                        </button>
                        {isOpen && (
                          <div className="px-2.5 pb-3 pt-1 border-t border-white/10 pv-pop-in">
                            <FrontlineJailPanel
                              syncConfigured={syncConfigured}
                              liveStatus={liveStatus}
                              cloudRole={cloudRole}
                              canRelease={isJailerView}
                              canForceJail={!syncConfigured || cloudRole === 'staff' || cloudRole === 'jailer' || cloudRole === 'command'}
                              actorLabel={isJailerView ? '獄卒強制收押' : '關主強制收押'}
                              serverTimeOffsetMs={serverTimeOffsetMs}
                              externalSerial={scannedPlayerSerial}
                              externalScanTick={scannedPlayerTick}
                              onOpenCloudLogin={() => openModal('account')}
                              onToast={showToast}
                            />
                          </div>
                        )}
                      </div>
                    );
                  }

                  if (moduleId === 'itemCheck') {
                    return (
                      <div key="itemCheck" className="rounded-2xl pv-gold-card overflow-hidden">
                        <button
                          type="button"
                          aria-expanded={isOpen}
                          onClick={toggle}
                          className="w-full min-h-[56px] px-4 py-3 flex items-center justify-between gap-2 text-left active:bg-white/[0.04] transition-colors"
                        >
                          <div className="min-w-0">
                            <div className="font-serif text-[15px] font-extrabold text-gold-200 flex items-center gap-2">
                              <span aria-hidden="true">🧪</span>
                              <span>道具真偽快查與核銷</span>
                            </div>
                            <div className="text-[11px] text-[#b7cfc4] mt-0.5 truncate">
                              公開碼快查與作廢（內嵌 N-30 砸瓦魯多手動補發備援）
                            </div>
                          </div>
                          {isOpen ? (
                            <ChevronUp className="w-5 h-5 text-gold-300 shrink-0" aria-hidden="true" />
                          ) : (
                            <ChevronDown className="w-5 h-5 text-gold-300 shrink-0" aria-hidden="true" />
                          )}
                        </button>
                        {isOpen && (
                          <div className="px-2.5 pb-3 pt-1 border-t border-white/10 pv-pop-in">
                            <StaffItemQuickCheckCard
                              syncConfigured={syncConfigured}
                              canOperate={!syncConfigured || cloudRole === 'command' || cloudRole === 'staff' || cloudRole === 'jailer'}
                              serverTimeOffsetMs={serverTimeOffsetMs}
                              externalCode={scannedItemCode}
                              externalScanTick={scannedItemTick}
                              grantedByLabel={activeRoleShortTag || '關主'}
                              showEmbeddedZaWarudo
                              onToast={showToast}
                            />
                          </div>
                        )}
                      </div>
                    );
                  }

                  if (moduleId === 'dusk') {
                    return (
                      <div key="dusk" className="rounded-2xl pv-gold-card overflow-hidden">
                        <button
                          type="button"
                          aria-expanded={isOpen}
                          onClick={toggle}
                          className="w-full min-h-[56px] px-4 py-3 flex items-center justify-between gap-2 text-left active:bg-white/[0.04] transition-colors"
                        >
                          <div className="min-w-0">
                            <div className="font-serif text-[15px] font-extrabold text-gold-200 flex items-center gap-2">
                              <span aria-hidden="true">🏠</span>
                              <span>
                                煙囪屋床位總覽與最低價
                                {staffStationId ? `（置頂據點 #${staffStationId}）` : ''}
                              </span>
                            </div>
                            <div className="text-[11px] text-[#b7cfc4] mt-0.5 truncate">
                              檢視與登記各煙囪屋床位、到場人數及最低價
                            </div>
                          </div>
                          {isOpen ? (
                            <ChevronUp className="w-5 h-5 text-gold-300 shrink-0" aria-hidden="true" />
                          ) : (
                            <ChevronDown className="w-5 h-5 text-gold-300 shrink-0" aria-hidden="true" />
                          )}
                        </button>
                        {isOpen && (
                          <div className="px-2.5 pb-3 pt-1 border-t border-white/10 pv-pop-in">
                            <DuskAuctionPanel
                              key={`dusk-front-${restoreRevision}`}
                              syncConfigured={syncConfigured}
                              liveStatus={liveStatus}
                              cloudRole={cloudRole}
                              roleId={roleId}
                              roleShortTag={activeRoleShortTag}
                              totalPlayers={activePlayerCount}
                              defaultEditorExpanded={false}
                              preferredBaseId={staffStationId}
                              serverTimeOffsetMs={serverTimeOffsetMs}
                              onOpenCloudLogin={() => openModal('account')}
                              onToast={showToast}
                            />
                          </div>
                        )}
                      </div>
                    );
                  }

                  if (moduleId === 'coalGrant') {
                    return (
                      <div key="coalGrant" className="rounded-2xl pv-gold-card overflow-hidden">
                        <button
                          type="button"
                          aria-expanded={isOpen}
                          onClick={toggle}
                          className="w-full min-h-[56px] px-4 py-3 flex items-center justify-between gap-2 text-left active:bg-white/[0.04] transition-colors"
                        >
                          <div className="min-w-0">
                            <div className="font-serif text-[15px] font-extrabold text-gold-200 flex items-center gap-2">
                              <Flame className="w-4 h-4 text-rose-300 shrink-0" aria-hidden="true" />
                              <span>煤炭卡發放與紀錄</span>
                            </div>
                            <div className="text-[11px] text-[#b7cfc4] mt-0.5 truncate">
                              發放 (+1)／棄卡銷毀 (−1)、淨持有總覽與作廢稽核（純後台）
                            </div>
                          </div>
                          {isOpen ? (
                            <ChevronUp className="w-5 h-5 text-gold-300 shrink-0" aria-hidden="true" />
                          ) : (
                            <ChevronDown className="w-5 h-5 text-gold-300 shrink-0" aria-hidden="true" />
                          )}
                        </button>
                        {isOpen && (
                          <div className="px-3 pb-3 pt-2 border-t border-white/10 pv-pop-in">
                            <CoalCardGrantPanel
                              canOperate={!syncConfigured || cloudRole === 'command' || cloudRole === 'staff' || cloudRole === 'jailer'}
                              actorLabel={activeRoleShortTag || '工作人員'}
                              actorEmail={cloudUser?.email || cloudEmail}
                              totalPlayers={activePlayerCount}
                              serverTimeOffsetMs={serverTimeOffsetMs}
                              onToast={showToast}
                            />
                          </div>
                        )}
                      </div>
                    );
                  }

                  if (moduleId === 'snitchOverview' && !isJailerView) {
                    return (
                      <div key="snitchOverview" className="rounded-2xl pv-gold-card overflow-hidden">
                        <button
                          type="button"
                          aria-expanded={isOpen}
                          onClick={toggle}
                          className="w-full min-h-[56px] px-4 py-3 flex items-center justify-between gap-2 text-left active:bg-white/[0.04] transition-colors"
                        >
                          <div className="min-w-0">
                            <div className="font-serif text-[15px] font-extrabold text-gold-200 flex items-center gap-2">
                              <ShieldAlert className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
                              <span>陣營指認與玩家狀態總覽</span>
                            </div>
                            <div className="text-[11px] text-[#b7cfc4] mt-0.5 truncate">
                              即時查看玩家綁定、被指證次數、坐監倒數與強制坐監（隱藏陣營）
                            </div>
                          </div>
                          {isOpen ? (
                            <ChevronUp className="w-5 h-5 text-gold-300 shrink-0" aria-hidden="true" />
                          ) : (
                            <ChevronDown className="w-5 h-5 text-gold-300 shrink-0" aria-hidden="true" />
                          )}
                        </button>
                        {isOpen && (
                          <div className="px-3 pb-3 pt-2 border-t border-white/10 pv-pop-in">
                            <GmSnitchPanel
                              syncConfigured={syncConfigured}
                              liveStatus={liveStatus}
                              cloudRole={cloudRole}
                              roleShortTag={activeRoleShortTag || '關主'}
                              serverTimeOffsetMs={serverTimeOffsetMs}
                              hideMaintenanceSection
                              onToast={showToast}
                            />
                          </div>
                        )}
                      </div>
                    );
                  }

                  return null;
                };

                return (
                  <div className="space-y-2.5">
                    {frontlinePrimaryModules.map((id) => renderFrontlineCard(id))}

                    {frontlineSecondaryModules.length > 0 && (
                      frontlineShowAllTools ? (
                        <div className="space-y-2.5 pt-1">
                          <div className="text-[11px] font-bold text-[#9bb8ab] px-1">
                            📂 其他現場工具
                          </div>
                          {frontlineSecondaryModules.map((id) => renderFrontlineCard(id))}
                        </div>
                      ) : (
                        <div className="rounded-2xl pv-well border border-white/15 overflow-hidden">
                          <button
                            type="button"
                            aria-expanded={frontlineMoreToolsOpen}
                            onClick={() => {
                              audioFX.playTick();
                              setFrontlineMoreToolsOpen((v) => !v);
                            }}
                            className="w-full min-h-[48px] px-4 py-2.5 flex items-center justify-between gap-2 text-left text-xs font-extrabold text-[#cfe2d9]"
                          >
                            <span>
                              📂 更多現場工具（尚有 {frontlineSecondaryModules.length} 項：
                              {frontlineSecondaryModules
                                .map((id) =>
                                  id === 'jail'
                                    ? '坐監'
                                    : id === 'coinBet'
                                    ? '投幣'
                                    : id === 'itemCheck'
                                    ? '道具'
                                    : id === 'dusk'
                                    ? '床位'
                                    : id === 'answers'
                                    ? '查題'
                                    : id === 'coalGrant'
                                    ? '煤炭'
                                    : '狀態總覽',
                                )
                                .join('・')}
                              ）
                            </span>
                            {frontlineMoreToolsOpen ? (
                              <ChevronUp className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
                            ) : (
                              <ChevronDown className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
                            )}
                          </button>
                          {frontlineMoreToolsOpen && (
                            <div className="px-2 pb-2.5 pt-1 border-t border-white/10 space-y-2.5">
                              {frontlineSecondaryModules.map((id) => renderFrontlineCard(id))}
                            </div>
                          )}
                        </div>
                      )
                    )}
                  </div>
                );
              })()}
            </div>
          ) : (
            <div className="space-y-3">
              {/* Shared Item Quick Check & Void (GM View) */}
              <StaffItemQuickCheckCard
                syncConfigured={syncConfigured}
                canOperate={!syncConfigured || cloudRole === 'command' || cloudRole === 'staff' || cloudRole === 'jailer'}
                serverTimeOffsetMs={serverTimeOffsetMs}
                onToast={showToast}
              />
              {/* GM Direct Za Warudo +3m Remote Extend */}
              <div className="rounded-2xl pv-gold-card p-3 space-y-2">
                <div className="font-serif text-base font-extrabold text-gold-200 px-1 flex items-center gap-2">
                  <span aria-hidden="true">⏱️</span>
                  <span>砸瓦魯多遠端加時 (+3 分鐘)</span>
                </div>
                <ZaWarudoExtendPanel
                  grantedByLabel={activeRoleShortTag || 'GM'}
                  serverTimeOffsetMs={serverTimeOffsetMs}
                  canOperate={!syncConfigured || cloudRole === 'command' || cloudRole === 'staff' || cloudRole === 'jailer'}
                />
              </div>
            </div>
          )}

          {/* Shared Task Answer Lookup (shown in GM view, or when Frontline opens 題目答案與 QR 速查 → 單題答案) */}
          {selectedDirectPuzzle && (!isFrontlineView || (frontlineOpenSection === 'answers' && frontlineTasksTab === 'single')) && (
            <div className={`rounded-2xl pv-gold-card p-4 space-y-3.5 text-xs${isFrontlineView ? ' -mt-1.5 pv-pop-in' : ''}`}>
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-serif font-extrabold text-gold-200 text-base tracking-wide">
                  🔍 任務答案備查
                </h2>
                <span className="px-2.5 py-0.5 rounded-full pv-well font-mono tabular-nums text-[11px] font-bold text-gold-300 shrink-0 whitespace-nowrap">
                  共 {allDirectPuzzles.length} 題
                </span>
              </div>

              <div className="grid grid-cols-3 gap-1 p-1 rounded-xl pv-well">
                {(
                  [
                    { id: 'all', label: `全部 (${allDirectPuzzles.length})` },
                    { id: 'web', label: `🌐 網頁 (${PUZZLE_REGISTRY.length})` },
                    { id: 'physical', label: `📄 實體 (${PHYSICAL_PUZZLES.length})` },
                  ] as const
                ).map((flt) => (
                  <button
                    key={flt.id}
                    type="button"
                    aria-pressed={directFilter === flt.id}
                    onClick={() => {
                      audioFX.playTick();
                      hideAnswerVeil();
                      setDirectFilter(flt.id);
                      const nextList =
                        flt.id === 'all'
                          ? allDirectPuzzles
                          : allDirectPuzzles.filter((item) => item.kind === flt.id);
                      if (!nextList.some((item) => item.key === directKey) && nextList[0]) {
                        setDirectKey(nextList[0].key);
                      }
                    }}
                    className={`min-h-[42px] py-1.5 px-2 rounded-lg text-[11px] font-extrabold border whitespace-nowrap transition-colors ${
                      directFilter === flt.id
                        ? 'bg-gold-400 text-pine-950 border-gold-200 shadow-sm'
                        : 'bg-transparent text-[#c2dad0] border-transparent hover:text-white'
                    }`}
                  >
                    {flt.label}
                  </button>
                ))}
              </div>

              <select
                id="gm-puzzle-picker"
                aria-label="選擇題目"
                value={selectedDirectPuzzle.key}
                onChange={(e) => {
                  audioFX.playTick();
                  hideAnswerVeil();
                  setDirectKey(e.target.value);
                }}
                className="w-full min-h-[46px] px-3 py-2.5 rounded-xl pv-well border border-gold-500/40 text-xs font-bold text-[#f5f3ea] focus:border-gold-300"
              >
                {filteredDirectPuzzles.map((item) => (
                  <option key={item.key} value={item.key}>
                    [{item.kind === 'web' ? '網頁' : '實體'}] {item.code}・{item.title}
                    {item.seeded ? '（輸入4位題號查答案）' : `（題碼 ${item.lookupCode}）`}
                  </option>
                ))}
              </select>

              <div className="rounded-2xl pv-well border border-gold-500/30 p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="px-2 py-0.5 rounded-md bg-pine-950/90 border border-white/15 text-[11px] font-bold text-[#cfe2d9]">
                    {selectedDirectPuzzle.stage}・{selectedDirectPuzzle.category}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      void copyText(
                        selectedDirectPuzzle.lookupCode,
                        `已複製題碼 ${selectedDirectPuzzle.lookupCode}！`,
                      )
                    }
                    className="min-h-[38px] px-2.5 py-1 rounded-xl pv-btn-ghost text-[11px] font-mono tabular-nums font-extrabold text-gold-200 shrink-0"
                  >
                    題碼 {selectedDirectPuzzle.lookupCode} 📋
                  </button>
                </div>

                {!answerRevealed ? (
                  <button
                    type="button"
                    onClick={revealAnswerVeil}
                    className="w-full min-h-[50px] px-3.5 py-3 rounded-xl bg-pine-950/95 border-2 border-dashed border-amber-400/75 text-amber-200 font-extrabold text-xs flex items-center justify-center gap-1.5 shadow active:scale-[0.98]"
                  >
                    <span>👁️ 點擊顯示正解與提示（防旁人偷看）</span>
                  </button>
                ) : (
                  <div className="space-y-2.5 pv-pop-in">
                    <div className="rounded-xl bg-amber-950/75 border border-amber-400/55 px-3 py-2.5 space-y-2">
                      <div className="text-[11px] font-extrabold text-amber-200 leading-snug tabular-nums">
                        {answerPinned
                          ? '📌 已保持顯示（已暫停自動遮蔽）'
                          : `已顯示（${answerHideLeftSec}秒後自動遮蔽）`}
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          aria-pressed={answerPinned}
                          onClick={() => {
                            audioFX.playTick();
                            setAnswerPinned((v) => !v);
                          }}
                          className={`min-h-[42px] px-3 py-1.5 rounded-xl border text-[11px] font-extrabold whitespace-nowrap active:scale-95 transition-colors ${
                            answerPinned
                              ? 'bg-gold-400 text-pine-950 border-gold-200 shadow-sm'
                              : 'pv-btn-ghost text-gold-200'
                          }`}
                        >
                          📌 保持顯示
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            audioFX.playTick();
                            hideAnswerVeil();
                          }}
                          className="min-h-[42px] px-3 py-1.5 rounded-xl bg-crimson-800 border border-rose-400/60 text-rose-100 text-[11px] font-extrabold whitespace-nowrap active:scale-95"
                        >
                          🙈 立即遮蔽
                        </button>
                      </div>
                    </div>

                    {selectedDirectPuzzle.seeded ? (
                      <div className="rounded-xl bg-pine-950/90 border border-emerald-500/40 p-3 space-y-2">
                        <div className="text-xs font-extrabold text-emerald-300">
                          🔑 輸入玩家畫面 4 位題號查答案
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs text-gold-300 font-bold shrink-0">題號 #</span>
                          <input
                            type="text"
                            inputMode="numeric"
                            maxLength={4}
                            aria-label="玩家畫面 4 位題號"
                            value={answerSeed}
                            onChange={(e) => setAnswerSeed(e.target.value.replace(/[^0-9]/g, '').slice(0, 4))}
                            placeholder="輸入 4 位數字"
                            className="flex-1 min-w-0 min-h-[44px] px-3 py-1.5 rounded-xl pv-well border border-gold-500/45 font-mono tabular-nums text-base font-bold text-gold-200 tracking-widest focus:outline-none focus:border-gold-300"
                          />
                          {answerSeed.length > 0 && (
                            <button
                              type="button"
                              aria-label="清除 4 位題號"
                              onClick={() => {
                                audioFX.playTick();
                                setAnswerSeed('');
                              }}
                              className="w-11 h-11 shrink-0 rounded-xl pv-btn-ghost text-[#cfe2d9] flex items-center justify-center"
                            >
                              <X className="w-4 h-4" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                        {parsedSeed >= 1000 && parsedSeed <= 9999 ? (
                          <SeededAnswerPreview slug={selectedDirectPuzzle.slug} seed={parsedSeed} />
                        ) : (
                          <div className="text-xs text-rose-300 font-semibold">
                            請輸入玩家畫面上的 4 位數字（1000–9999）
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="rounded-xl bg-pine-950/85 border border-emerald-500/35 p-3 space-y-1">
                        <div className="text-[11px] font-extrabold text-emerald-300">
                          {selectedDirectPuzzle.kind === 'physical' ? '✅ 接受答案（不分大小寫）' : '🔑 標準答案'}
                        </div>
                        <div className="text-sm font-extrabold text-[#f5f3ea] leading-relaxed break-words">
                          {selectedDirectPuzzle.answersText}
                        </div>
                      </div>
                    )}

                    {selectedDirectPuzzle.gmHints.length > 0 ? (
                      <div className="rounded-xl bg-pine-950/75 border border-white/10 p-3 space-y-1.5 text-xs">
                        <div className="font-bold text-gold-300">💡 玩家卡關時可給的提示</div>
                        {selectedDirectPuzzle.gmHints.map((h, i) => (
                          <div key={i} className="text-[#c5dcd2] leading-snug">
                            <span className="text-[#9bb8ab]">{h.stuck} ➔ </span>
                            <span className="text-[#f5f3ea]">{h.tip}</span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      selectedDirectPuzzle.hintText && (
                        <div className="rounded-xl bg-pine-950/75 border border-white/10 p-3 text-xs text-[#c5dcd2] leading-snug">
                          <span className="font-bold text-gold-300">💡 提示：</span>
                          <span className="text-[#f5f3ea]">{selectedDirectPuzzle.hintText}</span>
                        </div>
                      )
                    )}
                  </div>
                )}

                <div className="pv-gold-divider" />

                <button
                  type="button"
                  onClick={() => {
                    hideAnswerVeil();
                    openModal('puzzleQr');
                  }}
                  className="w-full min-h-[48px] py-2.5 px-3 rounded-xl pv-btn-brass font-extrabold text-xs flex items-center justify-center gap-1.5"
                >
                  <QrCode className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>📱 顯示此題 QR（大圖給玩家掃）</span>
                </button>

                <div className="grid grid-cols-2 gap-2">
                  <a
                    href={selectedDirectPuzzle.hashRoute}
                    className="min-h-[44px] py-2 px-3 rounded-xl pv-btn-ghost font-extrabold text-xs flex items-center justify-center gap-1.5"
                  >
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>直接開啟題目</span>
                  </a>
                  <button
                    type="button"
                    onClick={() =>
                      void copyText(
                        selectedDirectFullUrl,
                        `已複製【${selectedDirectPuzzle.code} ${selectedDirectPuzzle.title}】連結！`,
                      )
                    }
                    className="min-h-[44px] py-2 px-3 rounded-xl pv-btn-ghost font-bold text-xs flex items-center justify-center gap-1.5"
                  >
                    <Copy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>複製題目連結</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {isGmView && (
            <div className="space-y-3">
              <div className="rounded-2xl pv-gold-card overflow-hidden">
                <button
                  type="button"
                  aria-expanded={gmQrOverviewOpen}
                  onClick={() => {
                    audioFX.playTick();
                    setGmQrOverviewOpen((v) => !v);
                  }}
                  className="w-full min-h-[56px] px-4 py-3 flex items-center justify-between gap-2 text-left active:bg-white/[0.04] transition-colors"
                >
                  <div className="min-w-0">
                    <div className="font-serif text-[15px] font-extrabold text-gold-200 flex items-center gap-2">
                      <QrCode className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
                      <span>全部題目 QR Code 總覽</span>
                    </div>
                    <div className="text-[11px] text-[#b7cfc4] mt-0.5 truncate">
                      搜尋篩選 38 題 QR、大圖掃碼、複製連結、下載 PNG／列印
                    </div>
                  </div>
                  {gmQrOverviewOpen ? (
                    <ChevronUp className="w-5 h-5 text-gold-300 shrink-0" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="w-5 h-5 text-gold-300 shrink-0" aria-hidden="true" />
                  )}
                </button>
                {gmQrOverviewOpen && (
                  <div className="px-3 pb-3 pt-2 border-t border-white/10 pv-pop-in">
                    <QrOverviewPanel
                      actorLabel={activeRoleShortTag || 'GM'}
                      serverTimeOffsetMs={serverTimeOffsetMs}
                      onToast={showToast}
                    />
                  </div>
                )}
              </div>

              <div className="rounded-2xl pv-gold-card overflow-hidden">
                <button
                  type="button"
                  aria-expanded={gmCoalGrantOpen}
                  onClick={() => {
                    audioFX.playTick();
                    setGmCoalGrantOpen((v) => !v);
                  }}
                  className="w-full min-h-[56px] px-4 py-3 flex items-center justify-between gap-2 text-left active:bg-white/[0.04] transition-colors"
                >
                  <div className="min-w-0">
                    <div className="font-serif text-[15px] font-extrabold text-gold-200 flex items-center gap-2">
                      <Flame className="w-4 h-4 text-rose-300 shrink-0" aria-hidden="true" />
                      <span>煤炭卡發放與紀錄</span>
                    </div>
                    <div className="text-[11px] text-[#b7cfc4] mt-0.5 truncate">
                      發放 (+1)／棄卡銷毀 (−1)、淨持有總覽與作廢稽核（純後台）
                    </div>
                  </div>
                  {gmCoalGrantOpen ? (
                    <ChevronUp className="w-5 h-5 text-gold-300 shrink-0" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="w-5 h-5 text-gold-300 shrink-0" aria-hidden="true" />
                  )}
                </button>
                {gmCoalGrantOpen && (
                  <div className="px-3 pb-3 pt-2 border-t border-white/10 pv-pop-in">
                    <CoalCardGrantPanel
                      canOperate={!syncConfigured || cloudRole === 'command' || cloudRole === 'staff' || cloudRole === 'jailer'}
                      actorLabel={activeRoleShortTag || 'GM'}
                      actorEmail={cloudUser?.email || cloudEmail}
                      totalPlayers={activePlayerCount}
                      serverTimeOffsetMs={serverTimeOffsetMs}
                      onToast={showToast}
                    />
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      )}

      {/* ==================== TAB 3 (ALL ROLES): 公告與廣播 ==================== */}
      {tab === 'broadcast' && (
        <section className="space-y-3.5">
          <GmBroadcastPanel
            mode={isGmView ? 'gm' : 'readonly'}
            canPublish={isGmView && (!syncConfigured || isCloudCommand)}
            authorTag={activeRoleShortTag}
            currentStepPill={currentStepPill}
            activeBroadcastText={activeBroadcastText}
            nextStepPill={nextStepPill}
            nextBroadcastText={nextBroadcastText}
            isTwistActiveStep={activeStep.phaseKind === 'twist'}
            serverTimeOffsetMs={serverTimeOffsetMs}
            onCopy={(text, msg) => void copyText(text, msg)}
            onToast={showToast}
          />

          {/* Frontline Read-Only Rules Handbook Reference */}
          {isFrontlineView && (
            <section className="rounded-2xl pv-gold-card p-4 space-y-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-serif text-base font-extrabold text-gold-200 flex items-center gap-1.5">
                  <BookOpen className="w-4 h-4 text-emerald-300 shrink-0" aria-hidden="true" />
                  <span>規則手冊與工作人員指南（唯讀）</span>
                </h2>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    audioFX.playTick();
                    if (onNavigate) onNavigate('#/');
                    else window.location.hash = '#/';
                  }}
                  className="min-h-[44px] px-3 py-2 rounded-xl pv-btn-ghost font-extrabold text-xs text-gold-200"
                >
                  📖 打開玩家規則手冊
                </button>
                <button
                  type="button"
                  onClick={() => {
                    audioFX.playTick();
                    setFrontlineHandbookOpen((v) => !v);
                  }}
                  className="min-h-[44px] px-3 py-2 rounded-xl pv-btn-ghost font-extrabold text-xs text-[#cfe3da] flex items-center justify-center gap-1"
                >
                  <span>{frontlineHandbookOpen ? '收合崗位手冊' : '展開崗位手冊'}</span>
                  {frontlineHandbookOpen ? (
                    <ChevronUp className="w-4 h-4 shrink-0" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="w-4 h-4 shrink-0" aria-hidden="true" />
                  )}
                </button>
              </div>
              {frontlineHandbookOpen && (
                <StaffHandbookPanel
                  roleId={isJailerView ? 'jailer' : roleId}
                  onChangeRole={setRoleId}
                  liveStepIdx={clock.stepIdx}
                  liveRemainingSec={remainingSec}
                  liveClockRunning={clock.running}
                  onJumpToClock={() => {}}
                  twistBroadcastText={twistBroadcastText}
                />
              )}
            </section>
          )}
        </section>
      )}

      {/* ==================== MODALS ==================== */}

      {/* Frontline Minimal Account Modal (NO GM settings!) */}
      <BottomSheetModal
        open={activeModal === 'account'}
        onClose={closeModal}
        emoji="👤"
        title="工作人員帳號與登出"
        subtitle={cloudUser ? `目前登入：${cloudUser.email}` : '管理工作人員登入狀態'}
      >
        <div className="space-y-3.5 text-xs">
          {syncConfigured && (
            <div className="rounded-2xl pv-well border-gold-500/25 p-3.5 space-y-2.5">
              <div className="font-extrabold text-gold-200">☁️ 切換雲端帳號</div>
              {cloudUser ? (
                <>
                  <div className="font-mono text-[11px] text-[#cfe3da] truncate">
                    {cloudUser.email}（{activeRoleShortTag}）
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCloudSignOut()}
                    className="w-full min-h-[44px] rounded-xl pv-btn-ghost text-xs font-bold text-[#cfe2d9]"
                  >
                    登出目前雲端帳號
                  </button>
                </>
              ) : (
                renderCloudLoginForm(false)
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => void handleLogoutTap()}
            className={`w-full min-h-[48px] px-3 rounded-xl font-extrabold border flex items-center justify-center gap-1.5 transition-colors active:scale-[0.98] ${
              confirmLogout
                ? 'bg-crimson-700 border-amber-300 text-white shadow'
                : 'pv-btn-ghost text-rose-200 border-rose-400/40'
            }`}
          >
            <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>
              {confirmLogout ? '⚠️ 再點一次確認切換回玩家身份' : '切換回玩家身份（登出工作人員模式）'}
            </span>
          </button>
        </div>
      </BottomSheetModal>

      {/* GM Gear Settings Menu (Collapsible Hub for Low-Frequency & High-Risk Controls) */}
      <BottomSheetModal
        open={isGmView && activeModal === 'settings'}
        onClose={closeModal}
        emoji="⚙️"
        title="總控設定與維護"
        subtitle="道具庫・題庫暗號・回合時長・系統維護・開發者模式"
      >
        <div className="space-y-3.5 text-xs">
          {/* 5-Tab Internal Switcher */}
          <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5 p-1 rounded-xl pv-well">
            {(
              [
                { id: 'items', label: '🎒 道具庫' },
                { id: 'content', label: '🗝️ 題庫暗號' },
                { id: 'schedule', label: '⏱️ 回合時長' },
                { id: 'maintenance', label: '🛠️ 系統維護' },
                { id: 'dev', label: '⚡ 開發者' },
              ] as const
            ).map((gt) => (
              <button
                key={gt.id}
                type="button"
                aria-pressed={gearTab === gt.id}
                onClick={() => {
                  audioFX.playTick();
                  setGearTab(gt.id);
                }}
                className={`min-h-[40px] px-1.5 py-1.5 rounded-lg text-[10.5px] font-extrabold border whitespace-nowrap ${
                  gearTab === gt.id
                    ? gt.id === 'dev'
                      ? 'bg-amber-400 text-pine-950 border-amber-200'
                      : 'bg-gold-400 text-pine-950 border-gold-200'
                    : gt.id === 'dev'
                    ? 'border-amber-400/35 text-amber-200 hover:text-amber-100'
                    : 'border-transparent text-[#bfd7cd] hover:text-white'
                }`}
              >
                {gt.label}
              </button>
            ))}
          </div>

          {/* Gear 1: 道具庫管理 */}
          {gearTab === 'items' && (
            <GmItemManagerPanel
              syncConfigured={syncConfigured}
              liveStatus={liveStatus}
              cloudRole={cloudRole}
              serverTimeOffsetMs={serverTimeOffsetMs}
              onOpenCloudLogin={() => setGearTab('maintenance')}
              onToast={showToast}
            />
          )}

          {/* Gear 2: 題庫與暗號管理 */}
          {gearTab === 'content' && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { id: 'riddles', label: '◈ 暗號題目' },
                    { id: 'workspace', label: '異空間檔案' },
                    { id: 'clues', label: '📜 線索與劇情' },
                    { id: 'redeem', label: '🎁 兌獎核銷' },
                  ] as const
                ).map((sub) => (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => {
                      audioFX.playTick();
                      setGearContentSub(sub.id);
                    }}
                    className={`min-h-[38px] px-2.5 py-1 rounded-xl border text-[11px] font-extrabold ${
                      gearContentSub === sub.id
                        ? 'pv-btn-brass'
                        : 'pv-well border-white/15 text-[#cfe3da]'
                    }`}
                  >
                    {sub.label}
                  </button>
                ))}
              </div>

              {gearContentSub === 'riddles' && (
                <GmRiddlePanel
                  syncConfigured={syncConfigured}
                  liveStatus={liveStatus}
                  cloudRole={cloudRole}
                  serverTimeOffsetMs={serverTimeOffsetMs}
                  onOpenCloudLogin={() => setGearTab('maintenance')}
                  onToast={showToast}
                />
              )}

              {gearContentSub === 'workspace' && (
                <GmWorkspacePanel
                  syncConfigured={syncConfigured}
                  liveStatus={liveStatus}
                  cloudRole={cloudRole}
                  serverTimeOffsetMs={serverTimeOffsetMs}
                  onOpenCloudLogin={() => setGearTab('maintenance')}
                  onNavigate={onNavigate}
                  onToast={showToast}
                />
              )}

              {gearContentSub === 'clues' && (
                <GmCluesPanel
                  syncConfigured={syncConfigured}
                  liveStatus={liveStatus}
                  cloudRole={cloudRole}
                  roleShortTag={activeRoleShortTag}
                  serverTimeOffsetMs={serverTimeOffsetMs}
                  twistUnlocked={twistUnlocked}
                  clock={clock}
                  config={plotConfig}
                  gmMissions={gmPlotMissions}
                  playerRecords={playerPlotRecords}
                  syncError={cloudPlotError}
                  onOpenCloudLogin={() => setGearTab('maintenance')}
                  onToast={showToast}
                />
              )}

              {gearContentSub === 'redeem' && (
                <GmPrizeRedeemPanel
                  syncConfigured={syncConfigured}
                  cloudRole={cloudRole}
                  roleShortTag={activeRoleShortTag}
                  actorEmail={cloudUser?.email || cloudEmail}
                  serverTimeOffsetMs={serverTimeOffsetMs}
                  onOpenCloudLogin={() => setGearTab('maintenance')}
                  onToast={showToast}
                />
              )}

              {/* Site Copy & 36-Mission Studio Shortcut */}
              <div className="rounded-2xl pv-well border border-gold-400/35 p-3 space-y-2">
                <div className="font-extrabold text-gold-200 flex items-center gap-1.5">
                  <Pencil className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
                  <span>全站文案與 {FORMAL_MISSION_COUNT} 題編輯器</span>
                </div>
                {canEdit ? (
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        closeModal();
                        toggleEditMode();
                      }}
                      className="min-h-[40px] px-2 rounded-xl pv-btn-ghost text-[11px] font-extrabold text-gold-200"
                    >
                      {editMode ? '關閉直編' : '點字直編'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        closeModal();
                        openStudio('missions');
                      }}
                      className="min-h-[40px] px-2 rounded-xl pv-btn-brass text-[11px] font-extrabold"
                    >
                      {FORMAL_MISSION_COUNT} 題題庫
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        closeModal();
                        openStudio('csv');
                      }}
                      className="min-h-[40px] px-2 rounded-xl pv-btn-ghost text-[11px] font-extrabold text-gold-200"
                    >
                      CSV 匯入出
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      closeModal();
                      window.location.hash = '#/editor';
                    }}
                    className="w-full min-h-[40px] rounded-xl pv-btn-ghost text-[11px] font-extrabold text-gold-200"
                  >
                    前往 #/editor 文案編輯室 ↗
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Gear 3: 回合預設時長設定 */}
          {gearTab === 'schedule' && (
            <div className="space-y-3">
              <div className="rounded-2xl pv-well border border-gold-400/35 p-3 space-y-2">
                <div className="font-extrabold text-gold-200">日間回合預設長度</div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={!canControlGlobalProgress}
                    onClick={() =>
                      guardWhileRunning('day30', '切換為日間 30 分鐘', () => commitToggleDayMode40(false))
                    }
                    className={`min-h-[42px] rounded-xl border text-xs font-extrabold ${
                      !clock.extendedDay40 ? 'pv-btn-brass' : 'pv-btn-ghost text-[#bfd7cd]'
                    }`}
                  >
                    日間 30 分鐘
                  </button>
                  <button
                    type="button"
                    disabled={!canControlGlobalProgress}
                    onClick={() =>
                      guardWhileRunning('day40', '切換為日間 40 分鐘', () => commitToggleDayMode40(true))
                    }
                    className={`min-h-[42px] rounded-xl border text-xs font-extrabold ${
                      clock.extendedDay40 ? 'pv-btn-brass' : 'pv-btn-ghost text-[#bfd7cd]'
                    }`}
                  >
                    日間 40 分鐘
                  </button>
                </div>
              </div>

              <GmSchedulePanel
                schedule={gameSchedule}
                syncConfigured={syncConfigured}
                liveStatus={liveStatus}
                cloudRole={cloudRole}
                serverTimeOffsetMs={serverTimeOffsetMs}
                onOpenCloudLogin={() => setGearTab('maintenance')}
                onToast={showToast}
              />
            </div>
          )}

          {/* Gear 4: 系統維護與重設 */}
          {gearTab === 'maintenance' && (
            <div className="space-y-3">
              {/* Cloud Auth Card */}
              <div className="rounded-2xl pv-well border border-emerald-400/35 p-3.5 space-y-2.5">
                <div className="font-extrabold text-emerald-200 flex items-center gap-1.5">
                  <Cloud className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Firebase 雲端主控連線</span>
                </div>
                {!syncConfigured ? (
                  <p className="text-[11px] text-[#bfd8ce]">
                    目前為單機模式（尚未填入 Firebase 設定）。
                  </p>
                ) : cloudUser ? (
                  <div className="space-y-2">
                    <div className="font-mono text-[11px] text-gold-200 truncate">
                      已登入：{cloudUser.email}
                    </div>
                    <button
                      type="button"
                      disabled={cloudSyncBusy}
                      onClick={() => void handlePushNowToCloud()}
                      className="w-full min-h-[44px] rounded-xl pv-btn-brass font-extrabold text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
                    >
                      <Upload className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>{cloudSyncBusy ? '推送中…' : '立即推送本機時鐘至全場'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCloudSignOut()}
                      className="w-full min-h-[42px] rounded-xl pv-btn-ghost text-xs font-bold text-[#cfe2d9]"
                    >
                      登出雲端帳號
                    </button>
                  </div>
                ) : (
                  renderCloudLoginForm(false)
                )}
              </div>

              {/* Dynamic 30–50 Villager Faction Vault Sync */}
              <div className="rounded-2xl pv-well border border-gold-400/35 p-3.5 space-y-2.5">
                {(() => {
                  const vaultBlueCount = vaultFactions.filter((f) => f.faction === 'blue').length;
                  const vaultRedCount = vaultFactions.filter((f) => f.faction === 'red').length;
                  const safeDraftCount = clampPlayerCount(draftVaultPlayerCount);
                  const draftRatio = computeDynamicFactionCounts(safeDraftCount);
                  return (
                    <>
                      <div className="font-extrabold text-gold-200 flex items-center justify-between gap-2 flex-wrap">
                        <span>
                          ✨ 保密陣營庫（{vaultFactions.length}/{activePlayerCount} 人｜🔵藍 {vaultBlueCount} / 🔴紅 {vaultRedCount}）
                        </span>
                        <button
                          type="button"
                          onClick={() => setVaultExpanded((v) => !v)}
                          className="text-[10.5px] font-bold text-[#a7c2b6]"
                        >
                          {vaultExpanded ? '收合' : '檢視'}
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <span className="font-bold text-[#cfe3da]">
                          總人數（{MIN_PLAYER_COUNT}–{MAX_PLAYER_COUNT}）：
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            aria-label="保密庫總人數減 1"
                            onClick={() => setDraftVaultPlayerCount((n) => clampPlayerCount(n - 1))}
                            className="w-8 h-8 rounded-lg pv-btn-ghost font-mono text-sm font-extrabold flex items-center justify-center"
                          >
                            −
                          </button>
                          <input
                            type="number"
                            inputMode="numeric"
                            min={MIN_PLAYER_COUNT}
                            max={MAX_PLAYER_COUNT}
                            aria-label="保密庫全場總人數"
                            value={draftVaultPlayerCount}
                            onChange={(e) => {
                              const val = Number(e.target.value);
                              if (Number.isFinite(val)) setDraftVaultPlayerCount(val);
                            }}
                            onBlur={() => setDraftVaultPlayerCount((n) => clampPlayerCount(n))}
                            className="w-14 h-8 rounded-lg bg-pine-950/95 border border-gold-500/40 text-center font-mono tabular-nums text-sm font-extrabold text-gold-200"
                          />
                          <button
                            type="button"
                            aria-label="保密庫總人數加 1"
                            onClick={() => setDraftVaultPlayerCount((n) => clampPlayerCount(n + 1))}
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
                              setDraftVaultPlayerCount(preset);
                            }}
                            className={`px-2 py-0.5 rounded-full font-mono text-[10px] font-extrabold border ${
                              safeDraftCount === preset
                                ? 'bg-gold-400 text-pine-950 border-gold-200'
                                : 'bg-black/25 text-[#bfd7cd] border-white/15'
                            }`}
                          >
                            {preset} 人
                          </button>
                        ))}
                      </div>

                      <div className="rounded-lg bg-black/30 border border-gold-500/25 px-2.5 py-1.5 text-[10.5px] font-mono text-[#dceae3]">
                        目標比例（藍:紅 = 1:2）：🔵 藍 <strong className="text-sky-200">{draftRatio.blueCount}</strong> 人 ／ 🔴 紅 <strong className="text-rose-200">{draftRatio.redCount}</strong> 人
                      </div>

                      <button
                        type="button"
                        disabled={maintenanceBusy}
                        onClick={() => void handleSyncOfficialFactionsTap()}
                        className={`w-full min-h-[44px] rounded-xl font-extrabold text-xs border flex items-center justify-center gap-1.5 disabled:opacity-50 ${
                          confirmSyncFactions
                            ? 'bg-amber-400 border-amber-200 text-pine-950'
                            : 'pv-btn-brass'
                        }`}
                      >
                        <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>
                          {confirmSyncFactions
                            ? `⚠️ 再點一次確認隨機洗牌 ${draftRatio.totalPlayers} 人陣營`
                            : `🎲 隨機派發 ${draftRatio.totalPlayers} 人陣營並同步保密庫`}
                        </span>
                      </button>

                      <div className="flex flex-wrap gap-2">
                        {safeDraftCount !== activePlayerCount && (
                          <button
                            type="button"
                            disabled={maintenanceBusy}
                            onClick={() => void handleResizeVaultPlayerCount()}
                            className="flex-1 min-h-[38px] px-2.5 rounded-xl pv-btn-ghost border border-emerald-400/45 text-emerald-200 text-[10.5px] font-extrabold disabled:opacity-50"
                          >
                            套用 {draftRatio.totalPlayers} 人（保留既有陣營）
                          </button>
                        )}
                        {vaultFactions.length > 0 && (
                          <button
                            type="button"
                            onClick={() => void handleCopyVaultFactionRoster()}
                            className="flex-1 min-h-[38px] px-2.5 rounded-xl pv-btn-ghost border border-gold-400/35 text-gold-200 text-[10.5px] font-extrabold"
                          >
                            📋 複製陣營名單
                          </button>
                        )}
                      </div>
                    </>
                  );
                })()}
                {vaultExpanded && vaultFactions.length > 0 && (
                  <div className="grid grid-cols-2 gap-1.5 max-h-52 overflow-y-auto pr-0.5">
                    {vaultFactions.map((f) => (
                      <button
                        key={f.cardSerial}
                        type="button"
                        disabled={maintenanceBusy}
                        onClick={() => void handleToggleVaultFaction(f)}
                        className={`rounded-xl px-2 py-1.5 border flex items-center justify-between text-[11px] ${
                          f.faction === 'red'
                            ? 'bg-crimson-950/60 border-rose-400/40 text-rose-100'
                            : f.faction === 'blue'
                            ? 'bg-sky-950/60 border-sky-400/40 text-sky-100'
                            : 'bg-zinc-900/75 border-zinc-400/50 text-zinc-100'
                        }`}
                      >
                        <span className="truncate font-bold">
                          {f.cardSerial} {f.playerName}
                          {f.cardSerial === robinCardSerial ? ' 🐦' : ''}
                        </span>
                        <span className="shrink-0 font-extrabold">
                          {f.faction === 'red' ? '紅' : f.faction === 'blue' ? '藍' : '中立'}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Red Robin (紅毛羅賓) Capture Permission Assignment */}
              <div className="rounded-2xl pv-well border border-crimson-500/45 p-3.5 space-y-2.5">
                <div className="font-extrabold text-rose-200 flex items-center gap-1.5 text-xs">
                  <span aria-hidden="true">🐦</span>
                  <span>紅毛羅賓捉人權限（僅總控可見）</span>
                </div>
                <p className="text-[11px] text-[#c5dcd2] leading-relaxed">
                  指定哪個玩家編號擁有隱藏頁 <code className="font-mono text-gold-200">#/robin</code> 的捉人（強制坐監）權限；對方無須登出玩家帳號即可操作，且無法放監或查看陣營／答案。
                </p>
                <div className="space-y-1.5">
                  <label htmlFor="gm-robin-card-select" className="block text-[10.5px] font-bold text-gold-200">
                    指派玩家（全場重設時會保留此指派）
                  </label>
                  <select
                    id="gm-robin-card-select"
                    disabled={robinBusy}
                    value={robinCardSerial ?? ''}
                    onChange={(e) => void handleSelectRobinCard(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-black/40 border border-gold-500/40 text-xs font-bold text-white focus:outline-none focus:border-gold-300 disabled:opacity-50"
                  >
                    <option value="">— 尚未指派（停用） —</option>
                    {Array.from({ length: activePlayerCount }, (_, idx) => {
                      const s = String(idx + 1);
                      const liveName = basePlayerNames[s]?.trim();
                      return (
                        <option key={s} value={s}>
                          {liveName ? `${liveName}（${s} 號）` : `${s} 號（尚未綁定姓名）`}
                        </option>
                      );
                    })}
                  </select>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const url = `${window.location.origin}${window.location.pathname}#/robin`;
                    void copyText(url, '已複製紅毛羅賓隱藏捉人連結（#/robin）！');
                  }}
                  className="w-full min-h-[40px] px-3 rounded-xl pv-btn-ghost border border-gold-400/35 text-gold-200 text-[11px] font-extrabold"
                >
                  📋 複製羅賓隱藏捉人連結（#/robin）
                </button>
              </div>

              {/* High-Risk Full Game Reset */}
              <div className="rounded-2xl pv-well border border-rose-500/45 p-3.5 space-y-2.5">
                <div className="font-extrabold text-rose-200 flex items-center gap-1.5">
                  <Trash2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>高風險：全場遊戲資料重設</span>
                </div>
                <p className="text-[11px] text-[#c5dcd2] leading-relaxed">
                  <strong>清空項目：</strong>玩家編號綁定、煤炭卡、砸瓦魯多加時、陣營指認／坐監、據點與投幣冷卻、拍賣、公告欄、線索解鎖、兌獎、暗號領取、道具使用紀錄與次數歸零，並恢復為 R1 未反轉狀態。<br />
                  <span className="text-emerald-200"><strong>完整保留：</strong>已匯入的道具卡庫、陣營底牌、題庫／暗號庫／幕後劇本庫、/workspace 檔案與文案設定。</span>
                </p>
                <button
                  type="button"
                  disabled={maintenanceBusy}
                  onClick={() => void handleFullGameResetTap()}
                  className={`w-full min-h-[46px] rounded-xl font-extrabold text-xs border disabled:opacity-50 ${
                    confirmResetAllGame
                      ? 'bg-crimson-700 border-amber-300 text-white shadow'
                      : 'bg-crimson-950/85 border-rose-400/55 text-rose-100'
                  }`}
                >
                  {confirmResetAllGame
                    ? '⚠️ 再點一次確認清空全場遊戲資料（不可復原）'
                    : '一鍵重設全場遊戲資料（雙擊確認）'}
                </button>
                <button
                  type="button"
                  onClick={handleWipeAllPuzzlesTap}
                  className={`w-full min-h-[42px] rounded-xl font-bold text-xs border ${
                    confirmWipe
                      ? 'bg-amber-500 border-amber-200 text-pine-950'
                      : 'pv-btn-ghost text-rose-200 border-rose-400/35'
                  }`}
                >
                  {confirmWipe ? '⚠️ 再點一次確認重設本機測試紀錄' : '僅重設這部手機的測試紀錄'}
                </button>
                {wipeNotice && (
                  <div role="status" className="text-emerald-300 font-bold text-center text-[11px]">
                    {wipeNotice}
                  </div>
                )}
                {maintenanceNotice && (
                  <div role="status" className="text-[11px] font-bold text-gold-200 leading-relaxed">
                    {maintenanceNotice}
                  </div>
                )}
              </div>

              {/* JSON Backup & Restore */}
              <div className="rounded-2xl pv-well border border-sky-400/35 p-3.5 space-y-2">
                <div className="font-extrabold text-sky-200">💾 備份／還原控場資料 (JSON)</div>
                <button
                  type="button"
                  onClick={() => void handleCopyBackupSnapshot()}
                  className="w-full min-h-[42px] rounded-xl pv-btn-ghost border border-sky-400/40 text-sky-200 font-extrabold text-xs flex items-center justify-center gap-1.5"
                >
                  <Copy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>一鍵複製控場 JSON 快照</span>
                </button>
                <textarea
                  rows={2}
                  value={backupJsonInput}
                  onChange={(e) => {
                    setBackupJsonInput(e.target.value);
                    setBackupError('');
                    setConfirmRestore(false);
                  }}
                  placeholder="貼上備份 JSON 快照…"
                  aria-label="備份 JSON 快照"
                  className="w-full px-3 py-2 rounded-xl bg-pine-950/95 border border-white/15 font-mono text-[11px] text-[#e4f2eb]"
                />
                <button
                  type="button"
                  onClick={handleRestoreBackupTap}
                  className={`w-full min-h-[42px] rounded-xl font-extrabold border text-xs ${
                    confirmRestore
                      ? 'bg-amber-500 border-amber-200 text-pine-950'
                      : 'pv-btn-ghost border-sky-400/40 text-sky-200'
                  }`}
                >
                  {confirmRestore ? '⚠️ 再點一次確認覆寫還原' : '還原貼上的 JSON 快照'}
                </button>
                {backupError && <div role="alert" className="text-rose-300 font-bold text-center">{backupError}</div>}
                {backupNotice && <div role="status" className="text-emerald-300 font-bold text-center">{backupNotice}</div>}
              </div>

              {/* Secret Entry Reminder (ZERO PIN!) */}
              <div className="rounded-2xl pv-well border-white/15 p-3 space-y-1 text-[#cfe2d9] text-[11px]">
                <div className="font-extrabold text-gold-300 flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>入口備忘</span>
                </div>
                <div>• 總控／前線：<span className="font-mono text-gold-200">#/gm</span> 或 <span className="font-mono text-gold-200">#/staff</span></div>
                <div>• 獄卒專屬放監：<span className="font-mono text-gold-200">#/jailer</span></div>
              </div>

              {/* 2-Tap Logout */}
              <button
                type="button"
                onClick={() => void handleLogoutTap()}
                className={`w-full min-h-[46px] py-2.5 px-3 rounded-xl font-extrabold border flex items-center justify-center gap-1.5 ${
                  confirmLogout
                    ? 'bg-crimson-700 border-amber-300 text-white'
                    : 'pv-btn-ghost text-[#cfe2d9]'
                }`}
              >
                <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  {confirmLogout
                    ? '⚠️ 再點一次確認切換回玩家身份'
                    : '切換回玩家身份（登出工作人員模式）'}
                </span>
              </button>
            </div>
          )}

          {/* Gear 5: 總控開發者救援模式（God Mode — GM 專用） */}
          {isGmView && gearTab === 'dev' && (
            <GmDevModePanel
              syncConfigured={syncConfigured}
              liveStatus={liveStatus}
              cloudRole={cloudRole}
              cloudEmail={cloudUser?.email || ''}
              serverTimeOffsetMs={serverTimeOffsetMs}
              showT000Entry={showT000Entry}
              gmPlotMissions={gmPlotMissions}
              onToast={showToast}
            />
          )}
        </div>
      </BottomSheetModal>

      {/* Timeline Step Picker Modal (GM Only) */}
      <BottomSheetModal
        open={isGmView && activeModal === 'steps'}
        onClose={closeModal}
        emoji="📋"
        title={`切換時段（${TIMELINE_STEPS.length} 步總表）`}
        subtitle="點擊即可手動跳轉並停止倒數"
      >
        <div className="space-y-1.5 text-xs">
          {resolvedTimelineSteps.map((step, idx) => {
            const active = idx === clock.stepIdx;
            const mins =
              clock.extendedDay40 && step.extendedDayMinutes
                ? step.extendedDayMinutes
                : step.defaultMinutes;
            return (
              <button
                key={`${step.roundId}-${step.phaseKind}-${idx}`}
                type="button"
                onClick={() => {
                  guardWhileRunning(`step-${idx}`, step.phaseLabel, () => {
                    commitSelectStep(idx);
                    closeModal();
                  });
                }}
                className={`w-full rounded-xl p-3 border text-left flex items-center justify-between gap-2 ${
                  active
                    ? 'bg-gold-400/20 border-gold-300 text-gold-200'
                    : 'pv-well border-white/10 text-[#dcebe4]'
                }`}
              >
                <div className="min-w-0">
                  <div className="font-bold truncate">
                    #{idx + 1} {step.roundLabel}・{step.phaseLabel}
                  </div>
                  <div className="text-[10.5px] font-mono text-[#9ebbb0]">
                    預計 {step.meetingClock} · {mins} 分鐘
                  </div>
                </div>
                {active && (
                  <span className="px-2 py-0.5 rounded-full bg-gold-400 text-pine-950 text-[10px] font-extrabold shrink-0">
                    目前
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </BottomSheetModal>

      {/* Omen Card Drawer Modal (GM Only) */}
      <BottomSheetModal
        open={isGmView && activeModal === 'omen'}
        onClose={closeModal}
        emoji="🌠"
        title="抽本輪事件卡（異星噩兆）"
        subtitle="回合交接時隨機抽出並複製廣播"
      >
        <div className="space-y-3 text-xs">
          <button
            type="button"
            onClick={drawRandomOmen}
            className="w-full min-h-[46px] rounded-xl pv-btn-brass font-extrabold text-xs"
          >
            🎲 隨機抽取一張事件卡
          </button>
          {drawnOmen ? (
            <div className="rounded-2xl pv-well border border-gold-400/45 p-4 space-y-2">
              <div className="font-serif text-base font-extrabold text-gold-200">
                {drawnOmen.title}
              </div>
              <p className="text-[#dceae3] leading-relaxed whitespace-pre-wrap">{drawnOmen.effect}</p>
              <button
                type="button"
                onClick={() =>
                  void copyText(`【異星噩兆】${drawnOmen.title}\n${drawnOmen.effect}`, '已複製事件卡廣播內容！')
                }
                className="w-full min-h-[42px] rounded-xl pv-btn-ghost text-gold-200 font-extrabold text-xs flex items-center justify-center gap-1.5"
              >
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                <span>複製事件卡廣播</span>
              </button>
            </div>
          ) : (
            <div className="text-center text-[#9ebbb0] py-4">尚未抽出事件卡</div>
          )}
        </div>
      </BottomSheetModal>

      {/* Mid-Game Twist Modal (GM Only) */}
      <BottomSheetModal
        open={isGmView && activeModal === 'twist'}
        onClose={closeModal}
        emoji="⚡"
        title="第三回合反轉總控"
        subtitle="解鎖全場下半場與據點現況"
      >
        <div className="space-y-3 text-xs">
          <div className="rounded-2xl pv-well border border-amber-400/45 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-extrabold text-gold-200">目前狀態</span>
              <span
                className={`px-2.5 py-0.5 rounded-full border font-extrabold ${
                  twistUnlocked
                    ? 'bg-emerald-950/85 border-emerald-400/60 text-emerald-200'
                    : 'bg-black/45 border-amber-400/50 text-amber-200'
                }`}
              >
                {twistUnlocked ? '已開啟下半場' : '尚未開啟'}
              </span>
            </div>
            <button
              type="button"
              disabled={cloudSyncBusy || !canControlGlobalProgress}
              onClick={() => void handleGlobalTwistTap(!twistUnlocked)}
              className={`w-full min-h-[48px] rounded-xl font-extrabold text-xs border disabled:opacity-50 ${
                confirmGlobalTwist
                  ? 'bg-amber-400 border-amber-200 text-pine-950'
                  : twistUnlocked
                  ? 'bg-crimson-800 border-rose-400/65 text-white'
                  : 'pv-btn-brass'
              }`}
            >
              {confirmGlobalTwist
                ? '⚠️ 再點一次確認同步至全場手機'
                : twistUnlocked
                ? '🔒 切回上半場（鎖定據點現況）'
                : '⚡ 一鍵開啟下半場反轉（同步全場）'}
            </button>
            {cloudTwistError && (
              <div role="alert" className="text-rose-200 font-bold text-center">{cloudTwistError}</div>
            )}
          </div>

          {qrDataUrl && (
            <div className="rounded-2xl pv-well p-3.5 text-center space-y-2">
              <img src={qrDataUrl} alt="中場反轉解鎖 QR Code" className="w-48 h-48 mx-auto rounded-xl bg-white p-1.5" />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => void copyText(twistBroadcastText, '已複製反轉廣播稿！')}
                  className="flex-1 min-h-[42px] rounded-xl pv-btn-ghost font-extrabold text-gold-200"
                >
                  複製廣播稿
                </button>
                <button
                  type="button"
                  onClick={() => setShowTwistPreview((v) => !v)}
                  className="min-h-[42px] px-3 rounded-xl pv-btn-ghost font-bold"
                >
                  {showTwistPreview ? '收合' : '預覽'}
                </button>
              </div>
              {showTwistPreview && (
                <pre className="text-left whitespace-pre-wrap font-sans text-[11px] text-[#dceae3] bg-black/30 p-3 rounded-xl">
                  {twistBroadcastText}
                </pre>
              )}
            </div>
          )}
        </div>
      </BottomSheetModal>

      {/* Big Puzzle QR Modal (All Roles) */}
      <BottomSheetModal
        open={activeModal === 'puzzleQr' && Boolean(selectedDirectPuzzle)}
        onClose={closeModal}
        emoji="📱"
        title={selectedDirectPuzzle ? `${selectedDirectPuzzle.code}・${selectedDirectPuzzle.title}` : '題目 QR'}
        subtitle="請讓玩家直接掃描此 QR Code 開啟題目"
      >
        {selectedDirectPuzzle && (
          <div className="space-y-3 text-center text-xs">
            {directQrUrl ? (
              <img
                src={directQrUrl}
                alt={`${selectedDirectPuzzle.title} QR Code`}
                className="w-60 h-60 mx-auto rounded-2xl bg-white p-2 shadow-xl"
              />
            ) : (
              <div className="py-12 text-[#9ebbb0]">正在產生 QR Code…</div>
            )}
            <div className="font-mono text-[11px] text-gold-200 break-all px-2">
              {selectedDirectFullUrl}
            </div>
            <button
              type="button"
              onClick={() => void copyText(selectedDirectFullUrl, '已複製題目連結！')}
              className="w-full min-h-[44px] rounded-xl pv-btn-brass font-extrabold text-xs"
            >
              複製題目連結
            </button>
          </div>
        )}
      </BottomSheetModal>

      {/* Legacy Verifier Shortcut Modal */}
      <BottomSheetModal
        open={activeModal === 'verify'}
        onClose={closeModal}
        emoji="🛡️"
        title="防偽檢測器"
        subtitle="打開防偽頁面或複製連結"
      >
        <div className="space-y-2.5 text-xs">
          <a
            href="#/verify"
            className="w-full min-h-[46px] rounded-xl pv-btn-brass font-extrabold flex items-center justify-center gap-1.5"
          >
            <ShieldCheck className="w-4 h-4" aria-hidden="true" />
            <span>前往 #/verify 防偽檢測器</span>
          </a>
          <button
            type="button"
            onClick={() => void copyText(verifyUrl, '已複製防偽檢測器連結！')}
            className="w-full min-h-[42px] rounded-xl pv-btn-ghost font-bold"
          >
            複製連結
          </button>
        </div>
      </BottomSheetModal>

      <StaffUniversalScannerModal
        open={universalScanOpen}
        onClose={() => setUniversalScanOpen(false)}
        onParsedResult={handleUniversalScanResult}
      />
    </div>
  );
};
